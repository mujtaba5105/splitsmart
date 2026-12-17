import request from "supertest";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { closeRedis } from "../src/redis";

const app = createApp();
const suffix = Date.now();
const email = (n: string) => `${n}.${suffix}@example.com`;

async function signUp(name: string) {
  const res = await request(app).post("/api/auth/register").send({ name, email: email(name), password: "password123" });
  expect(res.status).toBe(201);
  return { token: res.body.accessToken as string, id: res.body.user.id as string, cookie: res.headers["set-cookie"] as unknown as string[] };
}
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

afterAll(async () => {
  const mine = { email: { endsWith: `${suffix}@example.com` } };
  // Groups cascade to members, expenses and settlements; users can only be deleted afterwards.
  await prisma.group.deleteMany({ where: { createdBy: mine } });
  await prisma.user.deleteMany({ where: mine });
  await Promise.all([prisma.$disconnect(), closeRedis()]);
});

describe("auth", () => {
  it("registers, logs in, rotates refresh tokens and detects reuse", async () => {
    const user = await signUp("auth");
    expect((await request(app).post("/api/auth/register").send({ name: "dup", email: email("auth"), password: "password123" })).status).toBe(409);
    expect((await request(app).post("/api/auth/login").send({ email: email("auth"), password: "wrong-password" })).status).toBe(401);
    expect((await request(app).get("/api/auth/me").set(auth(user.token))).body.user.email).toBe(email("auth"));
    expect((await request(app).get("/api/groups")).status).toBe(401);

    const first = await request(app).post("/api/auth/refresh").set("Cookie", user.cookie);
    expect(first.status).toBe(200);
    // The old refresh token is now spent: reusing it revokes the whole family.
    expect((await request(app).post("/api/auth/refresh").set("Cookie", user.cookie)).status).toBe(401);
    expect((await request(app).post("/api/auth/refresh").set("Cookie", first.headers["set-cookie"] as unknown as string[])).status).toBe(401);
  });
});

describe("groups, expenses and settling up", () => {
  it("tracks balances end to end", async () => {
    const [alice, bob, carol, outsider] = await Promise.all(["alice", "bob", "carol", "outsider"].map(signUp));

    const created = await request(app).post("/api/groups").set(auth(alice.token)).send({ name: "Goa trip" });
    expect(created.status).toBe(201);
    const { id: groupId, inviteCode } = created.body.group;
    for (const u of [bob, carol]) expect((await request(app).post("/api/groups/join").set(auth(u.token)).send({ inviteCode })).status).toBe(200);

    // Non-members can't see the group.
    expect((await request(app).get(`/api/groups/${groupId}`).set(auth(outsider.token))).status).toBe(404);

    // Alice pays 90.00 for dinner split equally three ways.
    const dinner = await request(app).post(`/api/groups/${groupId}/expenses`).set(auth(alice.token)).send({
      description: "Dinner", amountCents: 9000, paidById: alice.id, category: "Food", splitType: "EQUAL",
      participants: [alice, bob, carol].map((u) => ({ userId: u.id })),
    });
    expect(dinner.status).toBe(201);

    // Bob pays 30.00 for a cab, split exactly: Alice 10, Carol 20.
    const cab = await request(app).post(`/api/groups/${groupId}/expenses`).set(auth(bob.token)).send({
      description: "=Cab", amountCents: 3000, paidById: bob.id, category: "Transport", splitType: "EXACT",
      participants: [{ userId: alice.id, value: 1000 }, { userId: carol.id, value: 2000 }],
    });
    expect(cab.status).toBe(201);

    // Validation: bad exact total, non-member participant.
    const bad = await request(app).post(`/api/groups/${groupId}/expenses`).set(auth(alice.token)).send({
      description: "Bad", amountCents: 1000, paidById: alice.id, splitType: "EXACT",
      participants: [{ userId: alice.id, value: 100 }, { userId: bob.id, value: 100 }],
    });
    expect(bad.status).toBe(400);
    const notMember = await request(app).post(`/api/groups/${groupId}/expenses`).set(auth(alice.token)).send({
      description: "Ghost", amountCents: 1000, paidById: alice.id, participants: [{ userId: outsider.id }],
    });
    expect(notMember.status).toBe(400);

    // Alice: +9000 -3000 -1000 = +5000. Bob: -3000 +3000 = 0. Carol: -3000 -2000 = -5000.
    const balances = await request(app).get(`/api/groups/${groupId}/balances`).set(auth(carol.token));
    const net = Object.fromEntries(balances.body.balances.map((b: { userId: string; netCents: number }) => [b.userId, b.netCents]));
    expect(net).toEqual({ [alice.id]: 5000, [bob.id]: 0, [carol.id]: -5000 });
    expect(balances.body.transfers).toEqual([{ from: carol.id, to: alice.id, amountCents: 5000 }]);

    // Stats and CSV (formula-looking text is neutralised).
    const stats = await request(app).get(`/api/groups/${groupId}/stats`).set(auth(alice.token));
    expect(stats.body.totalCents).toBe(12000);
    expect(stats.body.byCategory[0]).toEqual({ category: "Food", totalCents: 9000 });
    const csv = await request(app).get(`/api/groups/${groupId}/expenses/export.csv`).set(auth(alice.token));
    expect(csv.text).toContain("'=Cab");

    // Carol pays Alice back; everything is settled.
    expect((await request(app).post(`/api/groups/${groupId}/settlements`).set(auth(carol.token)).send({ toUserId: alice.id, amountCents: 5000 })).status).toBe(201);
    const after = await request(app).get(`/api/groups/${groupId}/balances`).set(auth(alice.token));
    expect(after.body.transfers).toEqual([]);

    // Only the payer can delete; deleting changes balances.
    expect((await request(app).delete(`/api/groups/${groupId}/expenses/${dinner.body.expense.id}`).set(auth(bob.token))).status).toBe(403);
    expect((await request(app).delete(`/api/groups/${groupId}/expenses/${dinner.body.expense.id}`).set(auth(alice.token))).status).toBe(204);
    const list = await request(app).get(`/api/groups/${groupId}/expenses`).set(auth(alice.token));
    expect(list.body.expenses).toHaveLength(1);
  });
});
