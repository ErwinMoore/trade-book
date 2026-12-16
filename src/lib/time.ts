export type NyParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function nyParts(instant: Date): NyParts {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const bag: Record<string, string> = {};
  for (const part of fmt.formatToParts(instant)) {
    if (part.type !== "literal") bag[part.type] = part.value;
  }
  let hour = Number(bag.hour);
  if (hour === 24) hour = 0;
  return {
    year: Number(bag.year),
    month: Number(bag.month),
    day: Number(bag.day),
    hour,
    minute: Number(bag.minute),
    second: Number(bag.second),
  };
}

/** Interpret a New York wall-clock time as a UTC instant. */
export function nyToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
): Date {
  let utc = Date.UTC(year, month - 1, day, hour, minute, second);
  const wanted = utc;
  for (let i = 0; i < 4; i++) {
    const parts = nyParts(new Date(utc));
    const shown = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    const diff = wanted - shown;
    if (diff === 0) return new Date(utc);
    utc += diff;
  }
  return new Date(utc);
}

export function nyDateString(instant: Date): string {
  const parts = nyParts(instant);
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

export function nyStamp(instant: Date): string {
  const parts = nyParts(instant);
  return `${nyDateString(instant)} ${pad(parts.hour)}:${pad(parts.minute)}`;
}

export function nyInputValue(instant: Date): string {
  const parts = nyParts(instant);
  return `${nyDateString(instant)}T${pad(parts.hour)}:${pad(parts.minute)}`;
}

export function parseNyInput(value: string): Date | null {
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  const date = nyToUtc(+match[1], +match[2], +match[3], +match[4], +match[5], +(match[6] ?? 0));
  return Number.isNaN(date.getTime()) ? null : date;
}

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

function zoned(year: number, month: number, day: number, hour: number, minute: number, second: number, zone?: string): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return null;
  const name = (zone ?? "ET").toUpperCase();
  if (name === "EST") return new Date(Date.UTC(year, month - 1, day, hour + 5, minute, second)).toISOString();
  if (name === "EDT") return new Date(Date.UTC(year, month - 1, day, hour + 4, minute, second)).toISOString();
  return nyToUtc(year, month, day, hour, minute, second).toISOString();
}

function withMeridiem(hour: number, meridiem?: string): number | null {
  if (!meridiem) return hour;
  const flag = meridiem.toUpperCase();
  if (flag === "PM" && hour < 12) return hour + 12;
  if (flag === "AM" && hour === 12) return 0;
  if (flag === "AM" || flag === "PM") return hour;
  return null;
}

/**
 * Broker timestamps. An explicit EST or EDT suffix is honored as written.
 * ET, or a time with no zone, is read as America/New_York.
 */
export function parseBrokerTimestamp(raw: string): string | null {
  const text = raw.trim().replace(/\s+/g, " ");
  if (!text) return null;

  let match = text.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\s*(EST|EDT|ET))?$/i);
  if (match) return zoned(+match[1], +match[2], +match[3], +match[4], +match[5], +(match[6] ?? 0), match[7]);

  match = text.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?(?:\s*(EST|EDT|ET))?$/i,
  );
  if (match) {
    const hour = withMeridiem(+match[4], match[7]);
    if (hour == null) return null;
    return zoned(+match[3], +match[1], +match[2], hour, +match[5], +(match[6] ?? 0), match[8]);
  }

  match = text.match(
    /^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?(?:\s*(EST|EDT|ET))?$/i,
  );
  if (match) {
    const month = MONTHS[match[1].slice(0, 3).toLowerCase()];
    if (!month) return null;
    const hour = withMeridiem(+match[4], match[7]);
    if (hour == null) return null;
    return zoned(+match[3], month, +match[2], hour, +match[5], +(match[6] ?? 0), match[8]);
  }

  match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) return zoned(+match[1], +match[2], +match[3], 12, 0, 0, "ET");
  match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (match) return zoned(+match[3], +match[1], +match[2], 12, 0, 0, "ET");
  return null;
}

export function sessionOf(instant: Date): "premarket" | "open" | "later" {
  const parts = nyParts(instant);
  const minutes = parts.hour * 60 + parts.minute;
  if (minutes >= 4 * 60 && minutes < 9 * 60 + 30) return "premarket";
  if (minutes >= 9 * 60 + 30 && minutes < 10 * 60) return "open";
  return "later";
}

export const SESSION_LABELS: Record<"premarket" | "open" | "later", string> = {
  premarket: "Premarket (4:00–9:30)",
  open: "Open (9:30–10:00)",
  later: "Later",
};

function utcDate(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

export function formatUtcDate(date: Date): string {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function parseIsoDate(value: string): Date | null {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = utcDate(+match[1], +match[2], +match[3]);
  if (formatUtcDate(date) !== value) return null;
  return date;
}

/** Monday–Sunday week, named by the Friday inside it. */
export function weekEndingFriday(nyDate: string): string | null {
  const date = parseIsoDate(nyDate);
  if (!date) return null;
  const dow = date.getUTCDay();
  const sinceMonday = dow === 0 ? 6 : dow - 1;
  const monday = new Date(date);
  monday.setUTCDate(date.getUTCDate() - sinceMonday);
  const friday = new Date(monday);
  friday.setUTCDate(monday.getUTCDate() + 4);
  return formatUtcDate(friday);
}

export function isFriday(nyDate: string): boolean {
  const date = parseIsoDate(nyDate);
  return date != null && date.getUTCDay() === 5;
}

export function weekRange(nyDate: string): { from: string; to: string } | null {
  const date = parseIsoDate(nyDate);
  if (!date) return null;
  const dow = date.getUTCDay();
  const sinceMonday = dow === 0 ? 6 : dow - 1;
  const monday = new Date(date);
  monday.setUTCDate(date.getUTCDate() - sinceMonday);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  return { from: formatUtcDate(monday), to: formatUtcDate(sunday) };
}

export function monthRange(nyDate: string): { from: string; to: string } | null {
  const date = parseIsoDate(nyDate);
  if (!date) return null;
  const start = utcDate(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
  const end = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
  return { from: formatUtcDate(start), to: formatUtcDate(end) };
}

export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const date = new Date(Date.UTC(year, month - 1 + delta, 1));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
}

export function monthCells(year: number, month: number): Array<string | null> {
  const firstDow = utcDate(year, month, 1).getUTCDay();
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: Array<string | null> = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let day = 1; day <= days; day++) cells.push(formatUtcDate(utcDate(year, month, day)));
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function addDays(nyDate: string, days: number): string | null {
  const date = parseIsoDate(nyDate);
  if (!date) return null;
  date.setUTCDate(date.getUTCDate() + days);
  return formatUtcDate(date);
}

export function monthLabel(year: number, month: number): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(utcDate(year, month, 1));
}

export function dayLabel(nyDate: string): string {
  const date = parseIsoDate(nyDate);
  if (!date) return nyDate;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "short",
    day: "numeric",
  }).format(date);
}
