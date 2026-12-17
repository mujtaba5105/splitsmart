import type { NextFunction, Request, Response } from "express";
import { verifyAccessToken } from "../lib/tokens";

declare module "express-serve-static-core" {
  interface Request {
    userId?: string;
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null;
  const userId = token ? verifyAccessToken(token) : null;
  if (!userId) return res.status(401).json({ error: "Please sign in" });
  req.userId = userId;
  next();
}
