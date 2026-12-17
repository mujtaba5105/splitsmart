export type SplitType = "EQUAL" | "PERCENT" | "EXACT";

export interface SplitInput {
  userId: string;
  /** PERCENT: percentage (e.g. 33.33). EXACT: amount in cents. Ignored for EQUAL. */
  value?: number;
}

export interface Share {
  userId: string;
  shareCents: number;
}

export class SplitError extends Error {}

/**
 * Splits `totalCents` between participants. All money is integer cents, and the
 * returned shares always sum to exactly `totalCents` (no lost or invented pennies).
 */
export function computeSplits(totalCents: number, type: SplitType, participants: SplitInput[]): Share[] {
  if (!Number.isInteger(totalCents) || totalCents <= 0) throw new SplitError("Amount must be a positive whole number of cents");
  if (participants.length === 0) throw new SplitError("At least one participant is required");
  if (new Set(participants.map((p) => p.userId)).size !== participants.length) {
    throw new SplitError("A participant can only appear once");
  }

  // Deterministic ordering so the same input always yields the same split.
  const people = [...participants].sort((a, b) => (a.userId < b.userId ? -1 : 1));

  switch (type) {
    case "EQUAL": {
      const base = Math.floor(totalCents / people.length);
      const extra = totalCents - base * people.length;
      return people.map((p, i) => ({ userId: p.userId, shareCents: base + (i < extra ? 1 : 0) }));
    }

    case "PERCENT": {
      // Work in basis points (1% = 100) so decimals like 33.33 stay exact.
      const bps = people.map((p) => {
        if (p.value === undefined || p.value < 0) throw new SplitError("Each participant needs a percentage of 0 or more");
        return Math.round(p.value * 100);
      });
      if (bps.reduce((s, v) => s + v, 0) !== 10000) throw new SplitError("Percentages must add up to 100");

      // Largest-remainder method: floor everyone, hand leftover cents to the biggest fractions.
      const floors = bps.map((bp) => Math.floor((totalCents * bp) / 10000));
      const remainders = bps.map((bp, i) => ({ i, rem: (totalCents * bp) % 10000 }));
      let leftover = totalCents - floors.reduce((s, v) => s + v, 0);
      remainders.sort((a, b) => b.rem - a.rem || a.i - b.i);
      for (const { i } of remainders) {
        if (leftover === 0) break;
        floors[i] += 1;
        leftover -= 1;
      }
      return people.map((p, i) => ({ userId: p.userId, shareCents: floors[i] }));
    }

    case "EXACT": {
      const shares = people.map((p) => {
        if (p.value === undefined || !Number.isInteger(p.value) || p.value < 0) {
          throw new SplitError("Each participant needs an exact amount in whole cents");
        }
        return { userId: p.userId, shareCents: p.value };
      });
      if (shares.reduce((s, v) => s + v.shareCents, 0) !== totalCents) throw new SplitError("Exact amounts must add up to the total");
      return shares;
    }

    default:
      throw new SplitError("Unknown split type");
  }
}
