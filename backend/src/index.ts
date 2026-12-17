import http from "node:http";
import { createApp } from "./app";
import { config } from "./config";
import { prisma } from "./db";
import { initRealtime } from "./realtime";
import { closeRedis } from "./redis";

const server = http.createServer(createApp());
initRealtime(server);

server.listen(config.port, () => console.log(`SplitSmart API listening on :${config.port}`));

async function shutdown() {
  server.close();
  await Promise.allSettled([prisma.$disconnect(), closeRedis()]);
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
