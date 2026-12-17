import { netBalances } from "../src/lib/balances";
import { simplifyDebts, type Transfer } from "../src/lib/simplify";

function applyTransfers(net: Record<string, number>, transfers: Transfer[]) {
  const result = { ...net };
  for (const t of transfers) {
    result[t.from] += t.amountCents;
    result[t.to] -= t.amountCents;
  }
  return result;
}

describe("simplifyDebts", () => {
  it("returns nothing when everyone is settled", () => {
    expect(simplifyDebts({ a: 0, b: 0 })).toEqual([]);
  });

  it("collapses a chain of debts: A owes B, B owes C", () => {
    // A owes B 10, B owes C 10  =>  A owes C 10
    const net = { a: -1000, b: 0, c: 1000 };
    expect(simplifyDebts(net)).toEqual([{ from: "a", to: "c", amountCents: 1000 }]);
  });

  it("finds the true minimum, which a plain greedy pass misses", () => {
    // Two independent settlements hide inside this group: {e:+5, f:-5} and {a:+7, b:-3, c:-4}...
    const net = { a: 700, b: -300, c: -400, d: 500, e: -500 };
    const transfers = simplifyDebts(net);
    // 5 people, 2 zero-sum groups => 3 payments (plain greedy would need 4).
    expect(transfers).toHaveLength(3);
    expect(Object.values(applyTransfers(net, transfers)).every((v) => v === 0)).toBe(true);
  });

  it("throws if balances do not sum to zero", () => {
    expect(() => simplifyDebts({ a: 100, b: -50 })).toThrow();
  });

  it("always settles everyone with at most n-1 payments (randomised)", () => {
    for (let run = 0; run < 300; run++) {
      const n = 2 + Math.floor(Math.random() * 9);
      const net: Record<string, number> = {};
      let sum = 0;
      for (let i = 0; i < n - 1; i++) {
        net[`u${i}`] = Math.floor(Math.random() * 20001) - 10000;
        sum += net[`u${i}`];
      }
      net[`u${n - 1}`] = -sum;
      const transfers = simplifyDebts(net);
      expect(transfers.length).toBeLessThanOrEqual(n - 1);
      expect(Object.values(applyTransfers(net, transfers)).every((v) => v === 0)).toBe(true);
      expect(transfers.every((t) => t.amountCents > 0 && t.from !== t.to)).toBe(true);
    }
  });

  it("handles groups beyond the exact-search limit", () => {
    const net: Record<string, number> = {};
    for (let i = 0; i < 20; i++) net[`u${i}`] = i % 2 === 0 ? 100 : -100;
    const transfers = simplifyDebts(net);
    expect(transfers.length).toBeLessThanOrEqual(19);
    expect(Object.values(applyTransfers(net, transfers)).every((v) => v === 0)).toBe(true);
  });
});

describe("netBalances", () => {
  it("credits the payer, debits participants and applies settlements", () => {
    const net = netBalances(
      ["a", "b", "c"],
      [{ paidById: "a", amountCents: 900, splits: [{ userId: "a", shareCents: 300 }, { userId: "b", shareCents: 300 }, { userId: "c", shareCents: 300 }] }],
      [{ fromUserId: "b", toUserId: "a", amountCents: 300 }],
    );
    expect(net).toEqual({ a: 300, b: 0, c: -300 });
  });
});
