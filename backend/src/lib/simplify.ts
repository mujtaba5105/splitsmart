export interface Transfer {
  from: string;
  to: string;
  amountCents: number;
}

/** Above this many people with a non-zero balance we fall back to the greedy heuristic. */
const MAX_EXACT = 16;

/**
 * Turns net balances into a small set of payments.
 *
 * `net[user]` is positive when the user is owed money and negative when they owe.
 * Balances must sum to zero.
 *
 * Minimising the number of payments is NP-hard in general. The minimum is
 * `people - (max number of disjoint zero-sum groups)`, because each zero-sum group
 * of k people can be settled internally with k-1 payments. For up to 16 people we
 * find that partition exactly with a bitmask DP (O(2^n * n)); beyond that we settle
 * everyone as a single group with a greedy largest-debtor-to-largest-creditor
 * pass, which is still guaranteed to need at most n-1 payments.
 */
export function simplifyDebts(net: Record<string, number>): Transfer[] {
  const entries = Object.entries(net)
    .filter(([, v]) => v !== 0)
    .sort(([a], [b]) => (a < b ? -1 : 1));

  if (entries.reduce((s, [, v]) => s + v, 0) !== 0) throw new Error("Balances must sum to zero");
  if (entries.length === 0) return [];

  const groups =
    entries.length <= MAX_EXACT ? partitionZeroSum(entries.map(([, v]) => v)) : [entries.map((_, i) => i)];

  return groups.flatMap((group) => settleGroup(group.map((i) => entries[i])));
}

/** Largest possible set of disjoint zero-sum groups, as lists of indices into `values`. */
export function partitionZeroSum(values: number[]): number[][] {
  const n = values.length;
  const size = 1 << n;
  const full = size - 1;

  const sum = new Float64Array(size);
  const best = new Int16Array(size); // best[mask] = max zero-sum groups inside mask

  for (let mask = 1; mask < size; mask++) {
    const low = mask & -mask;
    sum[mask] = sum[mask ^ low] + values[31 - Math.clz32(low)];
    let top = 0;
    for (let m = mask; m; m &= m - 1) {
      const bit = m & -m;
      if (best[mask ^ bit] > top) top = best[mask ^ bit];
    }
    best[mask] = top + (sum[mask] === 0 ? 1 : 0);
  }

  // Walk down from the full set removing one person at a time along the optimal path.
  // Every zero-sum mask on that path is a cut point; the difference between
  // consecutive cut points is one zero-sum group.
  const cuts: number[] = [full];
  let current = full;
  while (current) {
    let pick = 0;
    let pickScore = -1;
    for (let m = current; m; m &= m - 1) {
      const bit = m & -m;
      if (best[current ^ bit] > pickScore) {
        pickScore = best[current ^ bit];
        pick = bit;
      }
    }
    current ^= pick;
    if (sum[current] === 0 && current !== full) cuts.push(current);
  }
  if (cuts[cuts.length - 1] !== 0) cuts.push(0);

  const groups: number[][] = [];
  for (let k = 0; k < cuts.length - 1; k++) {
    const groupMask = cuts[k] & ~cuts[k + 1];
    const members: number[] = [];
    for (let i = 0; i < n; i++) if (groupMask & (1 << i)) members.push(i);
    if (members.length) groups.push(members);
  }
  return groups;
}

/** Settles one zero-sum group with at most (size - 1) payments. */
function settleGroup(entries: [string, number][]): Transfer[] {
  const byAmountThenId = (a: { id: string; amt: number }, b: { id: string; amt: number }) =>
    b.amt - a.amt || (a.id < b.id ? -1 : 1);
  const debtors = entries.filter(([, v]) => v < 0).map(([id, v]) => ({ id, amt: -v })).sort(byAmountThenId);
  const creditors = entries.filter(([, v]) => v > 0).map(([id, v]) => ({ id, amt: v })).sort(byAmountThenId);

  const transfers: Transfer[] = [];
  let d = 0;
  let c = 0;
  while (d < debtors.length && c < creditors.length) {
    const amount = Math.min(debtors[d].amt, creditors[c].amt);
    transfers.push({ from: debtors[d].id, to: creditors[c].id, amountCents: amount });
    debtors[d].amt -= amount;
    creditors[c].amt -= amount;
    if (debtors[d].amt === 0) d++;
    if (creditors[c].amt === 0) c++;
  }
  return transfers;
}
