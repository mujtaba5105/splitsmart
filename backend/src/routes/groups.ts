import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db";
import { asyncHandler, HttpError } from "../lib/errors";
import { requireMember } from "../lib/access";
import { getGroupBalances } from "../lib/groupBalances";
import { requireAuth } from "../middleware/auth";
import { emitGroupEvent } from "../realtime";
import { expensesRouter } from "./expenses";
import { settlementsRouter } from "./settlements";

export const groupsRouter = Router();
groupsRouter.use(requireAuth);

const newInviteCode = () => crypto.randomBytes(6).toString("base64url");

groupsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const groups = await prisma.group.findMany({
      where: { members: { some: { userId: req.userId } } },
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { members: true, expenses: { where: { deletedAt: null } } } } },
    });
    res.json({
      groups: groups.map((g) => ({
        id: g.id,
        name: g.name,
        memberCount: g._count.members,
        expenseCount: g._count.expenses,
      })),
    });
  }),
);

groupsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const { name } = z.object({ name: z.string().trim().min(1).max(60) }).parse(req.body);
    const group = await prisma.group.create({
      data: {
        name,
        inviteCode: newInviteCode(),
        createdById: req.userId!,
        members: { create: { userId: req.userId! } },
      },
    });
    res.status(201).json({ group: { id: group.id, name: group.name, inviteCode: group.inviteCode } });
  }),
);

// Joining happens through the invite link, so this route comes before /:groupId.
groupsRouter.post(
  "/join",
  asyncHandler(async (req, res) => {
    const { inviteCode } = z.object({ inviteCode: z.string().trim().min(1) }).parse(req.body);
    const group = await prisma.group.findUnique({ where: { inviteCode } });
    if (!group) throw new HttpError(404, "That invite link is not valid");
    await prisma.groupMember.upsert({
      where: { groupId_userId: { groupId: group.id, userId: req.userId! } },
      create: { groupId: group.id, userId: req.userId! },
      update: {},
    });
    emitGroupEvent(group.id, "member:joined", { userId: req.userId });
    res.json({ group: { id: group.id, name: group.name } });
  }),
);

groupsRouter.get(
  "/:groupId",
  asyncHandler(async (req, res) => {
    const groupId = String(req.params.groupId);
    await requireMember(groupId, req.userId!);
    const group = await prisma.group.findUniqueOrThrow({
      where: { id: groupId },
      include: { members: { include: { user: { select: { id: true, name: true, avatarUrl: true } } }, orderBy: { joinedAt: "asc" } } },
    });
    res.json({
      group: {
        id: group.id,
        name: group.name,
        inviteCode: group.inviteCode,
        members: group.members.map((m) => ({ id: m.user.id, name: m.user.name, avatarUrl: m.user.avatarUrl })),
      },
    });
  }),
);

groupsRouter.get(
  "/:groupId/balances",
  asyncHandler(async (req, res) => {
    const groupId = String(req.params.groupId);
    await requireMember(groupId, req.userId!);
    res.json(await getGroupBalances(groupId));
  }),
);

groupsRouter.get(
  "/:groupId/stats",
  asyncHandler(async (req, res) => {
    const groupId = String(req.params.groupId);
    await requireMember(groupId, req.userId!);
    const expenses = await prisma.expense.findMany({
      where: { groupId, deletedAt: null },
      select: { amountCents: true, category: true, createdAt: true },
    });
    const byCategory = new Map<string, number>();
    const byMonth = new Map<string, number>();
    for (const e of expenses) {
      byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amountCents);
      const month = e.createdAt.toISOString().slice(0, 7);
      byMonth.set(month, (byMonth.get(month) ?? 0) + e.amountCents);
    }
    res.json({
      totalCents: expenses.reduce((s, e) => s + e.amountCents, 0),
      byCategory: [...byCategory].map(([category, totalCents]) => ({ category, totalCents })).sort((a, b) => b.totalCents - a.totalCents),
      byMonth: [...byMonth].map(([month, totalCents]) => ({ month, totalCents })).sort((a, b) => (a.month < b.month ? -1 : 1)),
    });
  }),
);

groupsRouter.use("/:groupId/expenses", expensesRouter);
groupsRouter.use("/:groupId/settlements", settlementsRouter);
