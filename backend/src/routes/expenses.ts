import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { config } from "../config";
import { prisma } from "../db";
import { asyncHandler, HttpError } from "../lib/errors";
import { requireMember } from "../lib/access";
import { invalidateBalances } from "../lib/groupBalances";
import { computeSplits } from "../lib/splits";
import { emitGroupEvent } from "../realtime";

export const expensesRouter = Router({ mergeParams: true });

const serialize = (e: {
  id: string; description: string; amountCents: number; category: string; splitType: string;
  receiptUrl: string | null; createdAt: Date; paidBy: { id: string; name: string };
  splits: { userId: string; shareCents: number }[];
}) => ({
  id: e.id,
  description: e.description,
  amountCents: e.amountCents,
  category: e.category,
  splitType: e.splitType,
  receiptUrl: e.receiptUrl,
  createdAt: e.createdAt,
  paidBy: e.paidBy,
  splits: e.splits,
});

const include = { paidBy: { select: { id: true, name: true } }, splits: { select: { userId: true, shareCents: true } } } as const;

expensesRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const groupId = String(req.params.groupId);
    await requireMember(groupId, req.userId!);
    const expenses = await prisma.expense.findMany({ where: { groupId, deletedAt: null }, orderBy: { createdAt: "desc" }, include });
    res.json({ expenses: expenses.map(serialize) });
  }),
);

const createSchema = z.object({
  description: z.string().trim().min(1).max(200),
  amountCents: z.number().int().positive().max(1_000_000_000),
  paidById: z.string().min(1),
  category: z.string().trim().min(1).max(40).default("General"),
  splitType: z.enum(["EQUAL", "PERCENT", "EXACT"]).default("EQUAL"),
  participants: z.array(z.object({ userId: z.string().min(1), value: z.number().optional() })).min(1).max(50),
});

expensesRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const groupId = String(req.params.groupId);
    await requireMember(groupId, req.userId!);
    const body = createSchema.parse(req.body);

    const memberIds = new Set((await prisma.groupMember.findMany({ where: { groupId }, select: { userId: true } })).map((m) => m.userId));
    if (!memberIds.has(body.paidById) || !body.participants.every((p) => memberIds.has(p.userId))) {
      throw new HttpError(400, "Everyone on an expense must be a member of the group");
    }

    const shares = computeSplits(body.amountCents, body.splitType, body.participants);
    const expense = await prisma.expense.create({
      data: {
        groupId,
        paidById: body.paidById,
        description: body.description,
        amountCents: body.amountCents,
        category: body.category,
        splitType: body.splitType,
        splits: { create: shares },
      },
      include,
    });
    await invalidateBalances(groupId);
    emitGroupEvent(groupId, "expense:created", { expenseId: expense.id });
    res.status(201).json({ expense: serialize(expense) });
  }),
);

// Expenses are soft-deleted so history and audit trails survive; balances ignore them.
expensesRouter.delete(
  "/:expenseId",
  asyncHandler(async (req, res) => {
    const groupId = String(req.params.groupId);
    await requireMember(groupId, req.userId!);
    const expense = await prisma.expense.findFirst({ where: { id: String(req.params.expenseId), groupId, deletedAt: null } });
    if (!expense) throw new HttpError(404, "Expense not found");
    if (expense.paidById !== req.userId) throw new HttpError(403, "Only the person who paid can delete this expense");
    await prisma.expense.update({ where: { id: expense.id }, data: { deletedAt: new Date() } });
    await invalidateBalances(groupId);
    emitGroupEvent(groupId, "expense:deleted", { expenseId: expense.id });
    res.status(204).end();
  }),
);

// Receipts are stored on local disk. To use S3/Cloudinary, replace `storage` and keep the route.
const uploadDir = path.resolve(config.uploadDir);
const ALLOWED = new Map([["image/jpeg", ".jpg"], ["image/png", ".png"], ["image/webp", ".webp"], ["application/pdf", ".pdf"]]);
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(uploadDir, { recursive: true });
      cb(null, uploadDir);
    },
    filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${ALLOWED.get(file.mimetype) ?? ""}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, ALLOWED.has(file.mimetype)),
});

expensesRouter.post(
  "/:expenseId/receipt",
  upload.single("receipt"),
  asyncHandler(async (req, res) => {
    const groupId = String(req.params.groupId);
    await requireMember(groupId, req.userId!);
    if (!req.file) throw new HttpError(400, "Attach a JPG, PNG, WebP or PDF under 5 MB");
    const expense = await prisma.expense.findFirst({ where: { id: String(req.params.expenseId), groupId, deletedAt: null } });
    if (!expense) {
      fs.rmSync(req.file.path, { force: true });
      throw new HttpError(404, "Expense not found");
    }
    const receiptUrl = `/uploads/${req.file.filename}`;
    await prisma.expense.update({ where: { id: expense.id }, data: { receiptUrl } });
    emitGroupEvent(groupId, "expense:created", { expenseId: expense.id });
    res.json({ receiptUrl });
  }),
);

// Spreadsheet apps run cells starting with = + - @ as formulas, so those are neutralised.
const csvCell = (value: string | number): string => {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

expensesRouter.get(
  "/export.csv",
  asyncHandler(async (req, res) => {
    const groupId = String(req.params.groupId);
    await requireMember(groupId, req.userId!);
    const expenses = await prisma.expense.findMany({ where: { groupId, deletedAt: null }, orderBy: { createdAt: "asc" }, include });
    const rows = [
      ["Date", "Description", "Category", "Paid by", "Amount", "Split type"],
      ...expenses.map((e) => [e.createdAt.toISOString().slice(0, 10), e.description, e.category, e.paidBy.name, (e.amountCents / 100).toFixed(2), e.splitType]),
    ];
    res.type("text/csv").attachment("splitsmart-expenses.csv").send(rows.map((r) => r.map(csvCell).join(",")).join("\n"));
  }),
);
