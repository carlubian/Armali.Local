import { z } from 'zod';

export const CALENDAR_SCHEMA_VERSION = 1 as const;
export const CALENDAR_NOTE_MAX_LENGTH = 20000;

const DAY_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_KEY_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isValidDayKey(value: string): boolean {
  if (!DAY_KEY_REGEX.test(value)) {
    return false;
  }

  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export const DayKeySchema = z.string().refine(isValidDayKey, {
  message: 'La fecha debe tener formato YYYY-MM-DD y corresponder a un día real del calendario.',
});
export type DayKey = z.infer<typeof DayKeySchema>;

export const MonthKeySchema = z
  .string()
  .regex(MONTH_KEY_REGEX, 'El mes debe tener formato YYYY-MM válido.');
export type MonthKey = z.infer<typeof MonthKeySchema>;

export const WeekStartSchema = z.union([z.literal(0), z.literal(1)]);
export type WeekStart = z.infer<typeof WeekStartSchema>;

export const CalendarDayNoteSchema = z
  .string()
  .max(
    CALENDAR_NOTE_MAX_LENGTH,
    `La nota diaria no puede superar los ${CALENDAR_NOTE_MAX_LENGTH.toLocaleString('es-ES')} caracteres.`,
  );

export const CalendarDayModifiersSchema = z
  .object({
    rest: z.boolean().optional(),
    remote: z.boolean().optional(),
    away: z.boolean().optional(),
  })
  .strict();
export type CalendarDayModifiers = z.infer<typeof CalendarDayModifiersSchema>;

export const CalendarDayEntrySchema = CalendarDayModifiersSchema.extend({
  note: CalendarDayNoteSchema.optional(),
}).strict();
export type CalendarDayEntry = z.infer<typeof CalendarDayEntrySchema>;

export const CalendarDayChangeSchema = CalendarDayEntrySchema;
export type CalendarDayChange = z.infer<typeof CalendarDayChangeSchema>;

export function parseDayKey(day: DayKey): { year: number; month: number; date: number } {
  return {
    year: Number(day.slice(0, 4)),
    month: Number(day.slice(5, 7)),
    date: Number(day.slice(8, 10)),
  };
}

export function getYearFromDayKey(day: DayKey): number {
  return Number(day.slice(0, 4));
}

export const CalendarYearFileSchema = z
  .object({
    schemaVersion: z.literal(CALENDAR_SCHEMA_VERSION),
    year: z
      .number()
      .int('El año debe ser un número entero.')
      .min(1900, 'El año mínimo admitido es 1900.')
      .max(2999, 'El año máximo admitido es 2999.'),
    days: z.record(DayKeySchema, CalendarDayModifiersSchema).default({}),
  })
  .strict()
  .superRefine((file, ctx) => {
    for (const dayKey of Object.keys(file.days)) {
      if (getYearFromDayKey(dayKey) !== file.year) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['days', dayKey],
          message: `La fecha "${dayKey}" no pertenece al año ${file.year}.`,
        });
      }
    }
  });
export type CalendarYearFile = z.infer<typeof CalendarYearFileSchema>;

// --- Pure date & normalization helpers ---

function formatUtcDayKey(date: Date): DayKey {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysToDayKey(day: DayKey, deltaDays: number): DayKey {
  const { year, month, date } = parseDayKey(day);
  return formatUtcDayKey(new Date(Date.UTC(year, month - 1, date + deltaDays)));
}

export function isWeekendDay(day: DayKey): boolean {
  const { year, month, date } = parseDayKey(day);
  const weekday = new Date(Date.UTC(year, month - 1, date)).getUTCDay();
  return weekday === 0 || weekday === 6;
}

export function getDefaultDayRest(day: DayKey): boolean {
  return isWeekendDay(day);
}

/**
 * Returns the full weeks grid displayed for a month (`YYYY-MM`), matching
 * Nacre's `Calendar` grid calculation (`weekStart = 1` for Monday, `0` for Sunday).
 */
export function getMonthGridWeeks(month: MonthKey, weekStart: WeekStart = 1): DayKey[][] {
  const year = Number(month.slice(0, 4));
  const monthIndex = Number(month.slice(5, 7));
  const firstDayOfMonth = new Date(Date.UTC(year, monthIndex - 1, 1));
  const lead = (firstDayOfMonth.getUTCDay() - weekStart + 7) % 7;
  const daysInMonth = new Date(Date.UTC(year, monthIndex, 0)).getUTCDate();
  const weekCount = Math.ceil((lead + daysInMonth) / 7);
  const firstDayKey: DayKey = `${month}-01`;

  return Array.from({ length: weekCount }, (_, weekIndex) =>
    Array.from({ length: 7 }, (_, dayOffset) =>
      addDaysToDayKey(firstDayKey, weekIndex * 7 + dayOffset - lead),
    ),
  );
}

export function getMonthVisibleYears(month: MonthKey, weekStart: WeekStart = 1): number[] {
  const years = new Set<number>();
  for (const week of getMonthGridWeeks(month, weekStart)) {
    for (const day of week) {
      years.add(getYearFromDayKey(day));
    }
  }
  return Array.from(years).sort((a, b) => a - b);
}

export function getMonthVisibleMonths(month: MonthKey, weekStart: WeekStart = 1): MonthKey[] {
  const months = new Set<MonthKey>();
  for (const week of getMonthGridWeeks(month, weekStart)) {
    for (const day of week) {
      months.add(day.slice(0, 7));
    }
  }
  return Array.from(months).sort((a, b) => a.localeCompare(b));
}

export function createEmptyCalendarYearFile(year: number): CalendarYearFile {
  return {
    schemaVersion: CALENDAR_SCHEMA_VERSION,
    year,
    days: {},
  };
}

/**
 * Normalizes day modifiers against domain defaults so only sparse differences
 * are persisted in the annual YAML file. Returns `null` if the day has no
 * overrides.
 */
export function normalizeCalendarDayModifiers(
  day: DayKey,
  entry: CalendarDayModifiers,
): CalendarDayModifiers | null {
  const normalized: CalendarDayModifiers = {};
  const defaultRest = getDefaultDayRest(day);

  if (entry.rest !== undefined && entry.rest !== defaultRest) {
    normalized.rest = entry.rest;
  }
  if (entry.remote === true) {
    normalized.remote = true;
  }
  if (entry.away === true) {
    normalized.away = true;
  }

  return Object.keys(normalized).length > 0 ? normalized : null;
}

/**
 * Normalizes a daily Markdown note (normalizing line endings and trimming
 * outer whitespace). Returns `null` if the note is empty.
 */
export function normalizeCalendarDayNote(note: string | undefined): string | null {
  if (note === undefined) {
    return null;
  }
  const normalized = note.replace(/\r\n/g, '\n').trim();
  return normalized.length > 0 ? normalized : null;
}

/**
 * Normalizes a combined day entry (modifiers + optional note) against domain
 * defaults. Returns `null` if the day has no overrides and no note.
 */
export function normalizeCalendarDayEntry(
  day: DayKey,
  entry: CalendarDayEntry,
): CalendarDayEntry | null {
  const modifiers = normalizeCalendarDayModifiers(day, entry);
  const note = normalizeCalendarDayNote(entry.note);

  if (!modifiers && note === null) {
    return null;
  }

  return {
    ...(modifiers ?? {}),
    ...(note !== null ? { note } : {}),
  };
}

export function applyCalendarDayChange(
  day: DayKey,
  current: CalendarDayEntry | undefined,
  change: CalendarDayChange,
): CalendarDayEntry | null {
  const merged: CalendarDayEntry = {
    ...(current ?? {}),
  };

  if (change.rest !== undefined) {
    merged.rest = change.rest;
  }
  if (change.remote !== undefined) {
    merged.remote = change.remote;
  }
  if (change.away !== undefined) {
    merged.away = change.away;
  }
  if (change.note !== undefined) {
    merged.note = change.note;
  }

  return normalizeCalendarDayEntry(day, merged);
}

export function sortCalendarDays<T>(days: Record<DayKey, T>): Record<DayKey, T> {
  const sorted: Record<DayKey, T> = {};
  for (const key of Object.keys(days).sort((a, b) => a.localeCompare(b))) {
    const entry = days[key];
    if (entry !== undefined) {
      sorted[key] = entry;
    }
  }
  return sorted;
}

// --- RPC Contracts ---

export const GetCalendarMonthInputSchema = z
  .object({
    month: MonthKeySchema,
    weekStart: WeekStartSchema.default(1),
  })
  .strict();
export type GetCalendarMonthInput = z.input<typeof GetCalendarMonthInputSchema>;

export const GetCalendarMonthResultSchema = z
  .object({
    month: MonthKeySchema,
    years: z.array(z.number().int()),
    days: z.record(DayKeySchema, CalendarDayEntrySchema),
  })
  .strict();
export type GetCalendarMonthResult = z.infer<typeof GetCalendarMonthResultSchema>;

export const UpdateCalendarDayInputSchema = z
  .object({
    day: DayKeySchema,
    change: CalendarDayChangeSchema,
  })
  .strict();
export type UpdateCalendarDayInput = z.input<typeof UpdateCalendarDayInputSchema>;

export const UpdateCalendarDayResultSchema = z
  .object({
    day: DayKeySchema,
    year: z.number().int(),
    entry: CalendarDayEntrySchema.nullable(),
  })
  .strict();
export type UpdateCalendarDayResult = z.infer<typeof UpdateCalendarDayResultSchema>;
