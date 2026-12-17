import Redis from "ioredis";
import { config } from "./config";

// Redis is an optimisation, never a dependency: if it is missing or down, every
// helper degrades to "cache miss" and the API keeps working off Postgres.
let client: Redis | null = null;
if (config.redisUrl) {
  client = new Redis(config.redisUrl, { maxRetriesPerRequest: 1 });
  client.on("error", () => undefined);
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  if (!client) return null;
  try {
    const raw = await client.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function cacheSet(key: string, value: unknown, ttlSeconds = 60): Promise<void> {
  if (!client) return;
  try {
    await client.set(key, JSON.stringify(value), "EX", ttlSeconds);
  } catch {
    /* ignore */
  }
}

export async function cacheDel(key: string): Promise<void> {
  if (!client) return;
  try {
    await client.del(key);
  } catch {
    /* ignore */
  }
}

export async function closeRedis(): Promise<void> {
  if (client) await client.quit().catch(() => undefined);
}
