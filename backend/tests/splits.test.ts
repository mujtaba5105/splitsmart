import { computeSplits, SplitError } from "../src/lib/splits";

const total = (shares: { shareCents: number }[]) => shares.reduce((s, x) => s + x.shareCents, 0);

describe("computeSplits", () => {
  it("splits equally and gives leftover cents to the first people", () => {
    const shares = computeSplits(1000, "EQUAL", [{ userId: "a" }, { userId: "b" }, { userId: "c" }]);
    expect(shares.map((s) => s.shareCents)).toEqual([334, 333, 333]);
  });

  it("splits by percentage using the largest-remainder method", () => {
    const shares = computeSplits(10001, "PERCENT", [
      { userId: "a", value: 33.33 },
      { userId: "b", value: 33.33 },
      { userId: "c", value: 33.34 },
    ]);
    expect(total(shares)).toBe(10001);
  });

  it("accepts exact amounts that add up", () => {
    const shares = computeSplits(900, "EXACT", [{ userId: "a", value: 500 }, { userId: "b", value: 400 }]);
    expect(shares).toEqual([{ userId: "a", shareCents: 500 }, { userId: "b", shareCents: 400 }]);
  });

  it("rejects bad input", () => {
    expect(() => computeSplits(900, "EXACT", [{ userId: "a", value: 500 }, { userId: "b", value: 300 }])).toThrow(SplitError);
    expect(() => computeSplits(900, "PERCENT", [{ userId: "a", value: 60 }, { userId: "b", value: 30 }])).toThrow(SplitError);
    expect(() => computeSplits(0, "EQUAL", [{ userId: "a" }])).toThrow(SplitError);
    expect(() => computeSplits(100, "EQUAL", [{ userId: "a" }, { userId: "a" }])).toThrow(SplitError);
    expect(() => computeSplits(100, "EQUAL", [])).toThrow(SplitError);
  });

  it("never loses or invents a cent (randomised)", () => {
    for (let run = 0; run < 500; run++) {
      const n = 1 + Math.floor(Math.random() * 9);
      const cents = 1 + Math.floor(Math.random() * 1_000_000);
      const people = Array.from({ length: n }, (_, i) => ({ userId: `u${i}` }));
      expect(total(computeSplits(cents, "EQUAL", people))).toBe(cents);

      // Random percentages in basis points that sum to exactly 100%.
      const cuts = Array.from({ length: n - 1 }, () => Math.floor(Math.random() * 10001)).sort((a, b) => a - b);
      const bps = [...cuts, 10000].map((c, i) => c - (i ? [...cuts, 10000][i - 1] : 0));
      const shares = computeSplits(cents, "PERCENT", people.map((p, i) => ({ ...p, value: bps[i] / 100 })));
      expect(total(shares)).toBe(cents);
      expect(shares.every((s) => s.shareCents >= 0)).toBe(true);
    }
  });
});
