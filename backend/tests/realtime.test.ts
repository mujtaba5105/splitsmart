import http from "node:http";
import type { AddressInfo } from "node:net";
import request from "supertest";
import { io as connect, type Socket } from "socket.io-client";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { initRealtime } from "../src/realtime";
import { closeRedis } from "../src/redis";

const suffix = `rt${Date.now()}`;
const server = http.createServer(createApp());
const sockets: Socket[] = [];

beforeAll((done) => {
  initRealtime(server);
  server.listen(0, done);
});

afterAll(async () => {
  sockets.forEach((s) => s.close());
  const mine = { email: { endsWith: `${suffix}@example.com` } };
  await prisma.group.deleteMany({ where: { createdBy: mine } });
  await prisma.user.deleteMany({ where: mine });
  await Promise.all([prisma.$disconnect(), closeRedis()]);
  await new Promise((resolve) => server.close(resolve));
});

const signUp = async (name: string) => {
  const res = await request(server).post("/api/auth/register").send({ name, email: `${name}.${suffix}@example.com`, password: "password123" });
  return { token: res.body.accessToken as string, id: res.body.user.id as string };
};

const open = (token: string) => {
  const url = `http://localhost:${(server.address() as AddressInfo).port}`;
  const socket = connect(url, { auth: { token }, transports: ["websocket"] });
  sockets.push(socket);
  return socket;
};

describe("realtime", () => {
  it("rejects sockets without a valid token", async () => {
    const socket = open("not-a-token");
    const message = await new Promise<string>((resolve) => socket.on("connect_error", (e) => resolve(e.message)));
    expect(message).toBe("unauthorized");
  });

  it("pushes a group update to members when an expense is added", async () => {
    const alice = await signUp("alice");
    const bob = await signUp("bob");
    const { body } = await request(server).post("/api/groups").set("Authorization", `Bearer ${alice.token}`).send({ name: "Live" });
    const groupId = body.group.id as string;
    await request(server).post("/api/groups/join").set("Authorization", `Bearer ${bob.token}`).send({ inviteCode: body.group.inviteCode });

    const watcher = open(bob.token);
    await new Promise<void>((resolve) => watcher.on("connect", () => resolve()));
    const joined = await watcher.emitWithAck("group:join", groupId);
    expect(joined.ok).toBe(true);

    const update = new Promise<{ event: string; groupId: string }>((resolve) => watcher.on("group:updated", resolve));
    await request(server).post(`/api/groups/${groupId}/expenses`).set("Authorization", `Bearer ${alice.token}`).send({
      description: "Tea", amountCents: 500, paidById: alice.id, participants: [{ userId: alice.id }, { userId: bob.id }],
    });
    expect(await update).toMatchObject({ event: "expense:created", groupId });
  });

  it("does not let non-members join a group's room", async () => {
    const owner = await signUp("owner");
    const stranger = await signUp("stranger");
    const { body } = await request(server).post("/api/groups").set("Authorization", `Bearer ${owner.token}`).send({ name: "Private" });
    const socket = open(stranger.token);
    await new Promise<void>((resolve) => socket.on("connect", () => resolve()));
    expect((await socket.emitWithAck("group:join", body.group.id)).ok).toBe(false);
  });
});
