export interface ExpenseLike {
  paidById: string;
  amountCents: number;
  splits: { userId: string; shareCents: number }[];
}

export interface SettlementLike {
  fromUserId: string;
  toUserId: string;
  amountCents: number;
}

/**
 * Net balance per member in cents. Positive = the group owes them, negative = they owe the group.
 * An expense credits the payer with the full amount and debits each participant their share;
 * a settlement credits the sender and debits the receiver.
 */
export function netBalances(memberIds: string[], expenses: ExpenseLike[], settlements: SettlementLike[]): Record<string, number> {
  const net: Record<string, number> = Object.fromEntries(memberIds.map((id) => [id, 0]));
  const add = (id: string, delta: number) => {
    net[id] = (net[id] ?? 0) + delta;
  };
  for (const e of expenses) {
    add(e.paidById, e.amountCents);
    for (const s of e.splits) add(s.userId, -s.shareCents);
  }
  for (const s of settlements) {
    add(s.fromUserId, s.amountCents);
    add(s.toUserId, -s.amountCents);
  }
  return net;
}
