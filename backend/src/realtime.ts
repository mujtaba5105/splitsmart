import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { config } from "./config";
import { prisma } from "./db";
import { verifyAccessToken } from "./lib/tokens";

let io: Server | null = null;

const room = (groupId: string) => `group:${groupId}`;

export function initRealtime(server: HttpServer): Server {
  io = new Server(server, { cors: { origin: config.clientOrigin, credentials: true } });

  io.use((socket, next) => {
    const userId = verifyAccessToken(String(socket.handshake.auth?.token ?? ""));
    if (!userId) return next(new Error("unauthorized"));
    socket.data.userId = userId;
    next();
  });

  io.on("connection", (socket) => {
    // Clients may only join the rooms of groups they belong to.
    socket.on("group:join", async (groupId: string, ack?: (r: { ok: boolean }) => void) => {
      const member = await prisma.groupMember.findUnique({
        where: { groupId_userId: { groupId: String(groupId), userId: socket.data.userId } },
      });
      if (member) await socket.join(room(groupId));
      ack?.({ ok: Boolean(member) });
    });
    socket.on("group:leave", (groupId: string) => socket.leave(room(String(groupId))));
  });

  return io;
}

export type GroupEvent = "expense:created" | "expense:deleted" | "settlement:created" | "member:joined";

/** Tells everyone viewing the group that something changed; clients refetch what they show. */
export function emitGroupEvent(groupId: string, event: GroupEvent, payload: Record<string, unknown> = {}) {
  io?.to(room(groupId)).emit("group:updated", { groupId, event, ...payload });
}
