import { Router, type Response } from "express";
import bcrypt from "bcryptjs";
import { rateLimit } from "express-rate-limit";
import { OAuth2Client } from "google-auth-library";
import { z } from "zod";
import { config } from "../config";
import { prisma } from "../db";
import { asyncHandler, HttpError } from "../lib/errors";
import { hashToken, newRefreshToken, signAccessToken } from "../lib/tokens";
import { requireAuth } from "../middleware/auth";

export const authRouter = Router();

const COOKIE = "refresh_token";
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 50, skip: () => config.isTest });

const publicUser = (u: { id: string; email: string; name: string; avatarUrl: string | null }) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  avatarUrl: u.avatarUrl,
});

async function startSession(res: Response, user: { id: string; email: string; name: string; avatarUrl: string | null }) {
  const token = newRefreshToken();
  const maxAge = config.refreshTokenDays * 24 * 60 * 60 * 1000;
  await prisma.refreshToken.create({
    data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + maxAge) },
  });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.isProd,
    path: "/api/auth",
    maxAge,
  });
  return { accessToken: signAccessToken(user.id), user: publicUser(user) };
}

const registerSchema = z.object({
  name: z.string().trim().min(1).max(60),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(100),
});

authRouter.post(
  "/register",
  limiter,
  asyncHandler(async (req, res) => {
    const body = registerSchema.parse(req.body);
    if (await prisma.user.findUnique({ where: { email: body.email } })) throw new HttpError(409, "That email is already registered");
    const user = await prisma.user.create({
      data: { name: body.name, email: body.email, passwordHash: await bcrypt.hash(body.password, 10) },
    });
    res.status(201).json(await startSession(res, user));
  }),
);

const loginSchema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1) });

authRouter.post(
  "/login",
  limiter,
  asyncHandler(async (req, res) => {
    const body = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: body.email } });
    const ok = user?.passwordHash ? await bcrypt.compare(body.password, user.passwordHash) : false;
    if (!user || !ok) throw new HttpError(401, "Email or password is incorrect");
    res.json(await startSession(res, user));
  }),
);

// Google sign-in: the browser obtains a Google ID token; we verify it server-side.
authRouter.post(
  "/google",
  limiter,
  asyncHandler(async (req, res) => {
    if (!config.googleClientId) throw new HttpError(501, "Google sign-in is not configured");
    const { idToken } = z.object({ idToken: z.string().min(1) }).parse(req.body);
    const ticket = await new OAuth2Client(config.googleClientId)
      .verifyIdToken({ idToken, audience: config.googleClientId })
      .catch(() => null);
    const profile = ticket?.getPayload();
    if (!profile?.sub || !profile.email || !profile.email_verified) throw new HttpError(401, "Google sign-in failed");

    const existing =
      (await prisma.user.findUnique({ where: { googleId: profile.sub } })) ??
      (await prisma.user.findUnique({ where: { email: profile.email.toLowerCase() } }));
    const user = existing
      ? await prisma.user.update({
          where: { id: existing.id },
          data: { googleId: profile.sub, avatarUrl: existing.avatarUrl ?? profile.picture ?? null },
        })
      : await prisma.user.create({
          data: {
            email: profile.email.toLowerCase(),
            name: profile.name ?? profile.email,
            googleId: profile.sub,
            avatarUrl: profile.picture ?? null,
          },
        });
    res.json(await startSession(res, user));
  }),
);

// Rotates the refresh token. Presenting an already-used token means it may have been
// stolen, so every session for that user is revoked.
authRouter.post(
  "/refresh",
  asyncHandler(async (req, res) => {
    const token: string | undefined = req.cookies?.[COOKIE];
    if (!token) throw new HttpError(401, "Please sign in");
    const record = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
    if (!record) throw new HttpError(401, "Please sign in");
    if (record.revokedAt) {
      await prisma.refreshToken.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      throw new HttpError(401, "Session expired, please sign in again");
    }
    if (record.expiresAt < new Date()) throw new HttpError(401, "Session expired, please sign in again");
    await prisma.refreshToken.update({ where: { id: record.id }, data: { revokedAt: new Date() } });
    res.json(await startSession(res, record.user));
  }),
);

authRouter.post(
  "/logout",
  asyncHandler(async (req, res) => {
    const token: string | undefined = req.cookies?.[COOKIE];
    if (token) {
      await prisma.refreshToken.updateMany({ where: { tokenHash: hashToken(token), revokedAt: null }, data: { revokedAt: new Date() } });
    }
    res.clearCookie(COOKIE, { path: "/api/auth" });
    res.status(204).end();
  }),
);

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user) throw new HttpError(401, "Please sign in");
    res.json({ user: publicUser(user) });
  }),
);
