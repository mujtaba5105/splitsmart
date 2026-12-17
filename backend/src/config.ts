import "dotenv/config";

const isProd = process.env.NODE_ENV === "production";

function secret(): string {
  const value = process.env.JWT_SECRET;
  if (value) return value;
  if (isProd) throw new Error("JWT_SECRET must be set in production");
  return "dev-only-secret-change-me";
}

export const config = {
  isProd,
  isTest: process.env.NODE_ENV === "test",
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: process.env.DATABASE_URL ?? "",
  redisUrl: process.env.REDIS_URL,
  jwtSecret: secret(),
  clientOrigin: process.env.CLIENT_ORIGIN ?? "http://localhost:3000",
  googleClientId: process.env.GOOGLE_CLIENT_ID,
  uploadDir: process.env.UPLOAD_DIR ?? "uploads",
  accessTokenTtl: "15m",
  refreshTokenDays: 30,
};
