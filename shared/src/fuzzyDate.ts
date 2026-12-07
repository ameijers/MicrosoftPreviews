// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import type { DatePrecision, FuzzyDate } from './types.js';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const pad = (n: number) => String(n).padStart(2, '0');
const validYear = (y: number) => Number.isInteger(y) && y >= 2000 && y <= 2100;

/** Month name (full or 3+ letter abbreviation, any case) → 1..12, or undefined. */
export function monthNumber(name: string): number | undefined {
  const n = name.trim().toLowerCase();
  if (n.length < 3) return undefined;
  const i = MONTHS.findIndex((m) => m.toLowerCase().startsWith(n) || n.startsWith(m.toLowerCase()));
  return i >= 0 ? i + 1 : undefined;
}

export function dayDate(year: number, month: number, day: number): FuzzyDate | undefined {
  if (!validYear(year) || month < 1 || month > 12 || day < 1) return undefined;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCMonth() !== month - 1) return undefined; // e.g. 31 February
  return {
    value: `${year}-${pad(month)}-${pad(day)}`,
    precision: 'day',
    label: `${day} ${MONTHS[month - 1]!.slice(0, 3)} ${year}`,
  };
}

export function monthDate(year: number, month: number): FuzzyDate | undefined {
  if (!validYear(year) || !Number.isInteger(month) || month < 1 || month > 12) return undefined;
  return { value: `${year}-${pad(month)}-01`, precision: 'month', label: `${MONTHS[month - 1]} ${year}` };
}

export function quarterDate(year: number, quarter: number): FuzzyDate | undefined {
  if (!validYear(year) || !Number.isInteger(quarter) || quarter < 1 || quarter > 4) return undefined;
  return {
    value: `${year}-${pad((quarter - 1) * 3 + 1)}-01`,
    precision: 'quarter',
    label: `Q${quarter} ${year}`,
  };
}

export function halfDate(year: number, half: number): FuzzyDate | undefined {
  if (!validYear(year) || (half !== 1 && half !== 2)) return undefined;
  return { value: `${year}-${half === 1 ? '01' : '07'}-01`, precision: 'half', label: `H${half} ${year}` };
}

export function yearDate(year: number): FuzzyDate | undefined {
  if (!validYear(year)) return undefined;
  return { value: `${year}-01-01`, precision: 'year', label: String(year) };
}

/**
 * Parses the date shapes Microsoft sources use. Returns `undefined` for anything it does not
 * recognise (empty, "TBD", …). It never guesses a more precise date than the input gives.
 *
 * Accepted: "April CY2027", "April 2027", "Apr 2027", "2027-04", "2027-04-12", ISO date-times,
 * "Q2 2027", "Q2 CY2027", "CY2027 Q2", "H1 2027", "2027", "CY2027".
 */
export function parseFuzzyDate(input: string | null | undefined): FuzzyDate | undefined {
  if (input == null) return undefined;
  const s = input.trim().replace(/\s+/g, ' ');
  if (!s) return undefined;
  let m: RegExpMatchArray | null;

  // ISO day or date-time: 2027-04-12, 2027-04-12T10:00:00Z
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/))) return dayDate(+m[1]!, +m[2]!, +m[3]!);
  // Year-month: 2027-04
  if ((m = s.match(/^(\d{4})-(\d{1,2})$/))) return monthDate(+m[1]!, +m[2]!);
  // Quarter: Q2 2027, Q2 CY2027, Q2-2027, CY2027 Q2
  if ((m = s.match(/^Q([1-4])[\s-]*(?:CY)?\s*(\d{4})$/i))) return quarterDate(+m[2]!, +m[1]!);
  if ((m = s.match(/^(?:CY)?\s*(\d{4})[\s-]*Q([1-4])$/i))) return quarterDate(+m[1]!, +m[2]!);
  // Half: H1 2027, H2 CY2027
  if ((m = s.match(/^H([12])[\s-]*(?:CY)?\s*(\d{4})$/i))) return halfDate(+m[2]!, +m[1]!);
  // Month name + year: April CY2027, April 2027, Apr 2027
  if ((m = s.match(/^([A-Za-z]{3,9})\.?\s+(?:CY)?\s*(\d{4})$/i))) {
    const month = monthNumber(m[1]!);
    return month ? monthDate(+m[2]!, month) : undefined;
  }
  // Year: 2027, CY2027
  if ((m = s.match(/^(?:CY)?\s*(\d{4})$/i))) return yearDate(+m[1]!);
  return undefined;
}

const MONTHS_IN: Record<Exclude<DatePrecision, 'day'>, number> = { month: 1, quarter: 3, half: 6, year: 12 };

/** Exclusive end of the period a fuzzy date covers, as ISO `YYYY-MM-DD`. */
export function fuzzyDateEnd(d: FuzzyDate): string {
  const [y, m, day] = d.value.split('-').map(Number) as [number, number, number];
  const end =
    d.precision === 'day'
      ? new Date(Date.UTC(y, m - 1, day + 1))
      : new Date(Date.UTC(y, m - 1 + MONTHS_IN[d.precision], 1));
  return end.toISOString().slice(0, 10);
}

/** True when the period has started on or before `now`. */
export function fuzzyDateHasStarted(d: FuzzyDate, now: Date): boolean {
  return d.value <= now.toISOString().slice(0, 10);
}

/** True when the whole period lies before `now`. */
export function fuzzyDateHasPassed(d: FuzzyDate, now: Date): boolean {
  return fuzzyDateEnd(d) <= now.toISOString().slice(0, 10);
}

const PRECISION_RANK: Record<DatePrecision, number> = { day: 0, month: 1, quarter: 2, half: 3, year: 4 };

/** Sort by start, then by precision (more precise first). */
export function compareFuzzyDates(a: FuzzyDate, b: FuzzyDate): number {
  return a.value < b.value
    ? -1
    : a.value > b.value
      ? 1
      : PRECISION_RANK[a.precision] - PRECISION_RANK[b.precision];
}

export function sameFuzzyDate(a: FuzzyDate | undefined, b: FuzzyDate | undefined): boolean {
  if (!a || !b) return a === b;
  return a.value === b.value && a.precision === b.precision;
}
