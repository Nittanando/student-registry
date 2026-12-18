/**
 * Money is handled as integer minor units (pence) so sums never pick up floating point
 * error (0.1 + 0.2 !== 0.3). Convert at the edges only: DB Decimal/string in, string out.
 */

type DecimalLike = number | string | { toString(): string };

/** "9250", "9250.5" or "9250.50" -> 925000 / 925050 / 925050. Throws on more than 2 decimals. */
export function toMinor(value: DecimalLike): number {
  const s = value.toString().trim();
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) throw new RangeError(`not a decimal amount: ${JSON.stringify(s)}`);
  const [, sign, whole, frac = ""] = m;
  if (frac.length > 2 && /[1-9]/.test(frac.slice(2))) {
    throw new RangeError(`more than 2 decimal places: ${s}`);
  }
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, "0").slice(0, 2));
  if (!Number.isSafeInteger(minor)) throw new RangeError(`amount out of range: ${s}`);
  return sign === "-" ? -minor : minor;
}

/** 925000 -> "9250.00" (the form Prisma accepts for Decimal(10,2)). */
export function fromMinor(minor: number): string {
  if (!Number.isInteger(minor)) throw new RangeError(`minor units must be an integer: ${minor}`);
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export function sumMinor(values: DecimalLike[]): number {
  return values.reduce<number>((total, v) => total + toMinor(v), 0);
}
