const currency = process.env.NEXT_PUBLIC_CURRENCY ?? "INR";
const formatter = new Intl.NumberFormat(undefined, { style: "currency", currency });

export const formatMoney = (cents: number) => formatter.format(cents / 100);

/** "12.5" -> 1250. Returns null for anything that isn't a valid amount. */
export function parseMoney(input: string): number | null {
  const text = input.trim().replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
