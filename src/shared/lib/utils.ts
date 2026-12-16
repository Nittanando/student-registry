import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const currency = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
});

/** Formats a Decimal-like value (number, string or Prisma Decimal) as GBP. */
export function formatCurrency(value: number | string | { toString(): string }): string {
  return currency.format(Number(value.toString()));
}

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const dateTimeFmt = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "UTC",
});

/** e.g. "15 Jan 2026" (UTC, so server and client render identically). */
export function formatDate(value: Date | string | number): string {
  return dateFmt.format(new Date(value));
}

/** e.g. "15 Jan 2026, 14:30" (UTC). */
export function formatDateTime(value: Date | string | number): string {
  return dateTimeFmt.format(new Date(value));
}
