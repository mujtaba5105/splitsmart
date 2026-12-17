import { prisma } from "../db";
import { cacheDel, cacheGet, cacheSet } from "../redis";
import { netBalances } from "./balances";
import { simplifyDebts, type Transfer } from "./simplify";

export interface BalanceSummary {
  balances: { userId: string; name: string; netCents: number }[];
  transfers: Transfer[];
}

const key = (groupId: string) => `balances:${groupId}`;

export async function getGroupBalances(groupId: string): Promise<BalanceSummary> {
  const cached = await cacheGet<BalanceSummary>(key(groupId));
  if (cached) return cached;

  const [members, expenses, settlements] = await Promise.all([
    prisma.groupMember.findMany({ where: { groupId }, include: { user: { select: { id: true, name: true } } } }),
    prisma.expense.findMany({
      where: { groupId, deletedAt: null },
      select: { paidById: true, amountCents: true, splits: { select: { userId: true, shareCents: true } } },
    }),
    prisma.settlement.findMany({ where: { groupId }, select: { fromUserId: true, toUserId: true, amountCents: true } }),
  ]);

  const net = netBalances(members.map((m) => m.userId), expenses, settlements);
  const summary: BalanceSummary = {
    balances: members.map((m) => ({ userId: m.userId, name: m.user.name, netCents: net[m.userId] ?? 0 })),
    transfers: simplifyDebts(net),
  };
  await cacheSet(key(groupId), summary, 60);
  return summary;
}

export const invalidateBalances = (groupId: string) => cacheDel(key(groupId));
