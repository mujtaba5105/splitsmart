import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db";
import { asyncHandler, HttpError } from "../lib/errors";
import { requireMember } from "../lib/access";
import { invalidateBalances } from "../lib/groupBalances";
import { emitGroupEvent } from "../realtime";

export const settlementsRouter = Router({ mergeParams: true });

settlementsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const groupId = String(req.params.groupId);
    await requireMember(groupId, req.userId!);
    const settlements = await prisma.settlement.findMany({
      where: { groupId },
      orderBy: { createdAt: "desc" },
      include: { from: { select: { id: true, name: true } }, to: { select: { id: true, name: true } } },
    });
    res.json({
      settlements: settlements.map((s) => ({ id: s.id, amountCents: s.amountCents, createdAt: s.createdAt, from: s.from, to: s.to })),
    });
  }),
);

// The signed-in user records a payment they made to another member.
settlementsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const groupId = String(req.params.groupId);
    await requireMember(groupId, req.userId!);
    const body = z.object({ toUserId: z.string().min(1), amountCents: z.number().int().positive().max(1_000_000_000) }).parse(req.body);
    if (body.toUserId === req.userId) throw new HttpError(400, "You can't pay yourself");
    await requireMember(groupId, body.toUserId).catch(() => {
      throw new HttpError(400, "That person is not in this group");
    });
    const settlement = await prisma.settlement.create({
      data: { groupId, fromUserId: req.userId!, toUserId: body.toUserId, amountCents: body.amountCents },
    });
    await invalidateBalances(groupId);
    emitGroupEvent(groupId, "settlement:created", { settlementId: settlement.id });
    res.status(201).json({ settlement: { id: settlement.id, amountCents: settlement.amountCents } });
  }),
);
