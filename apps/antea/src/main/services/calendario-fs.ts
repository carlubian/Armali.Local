import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import {
  atomicWriteFile,
  ensureDir,
  fileExists,
  readTextFile,
  resolveWorkspacePath,
} from '@armali/workspace';
import { StorageValidationError, readYamlFile, writeYamlFile } from '@armali/storage';
import {
  CALENDAR_SCHEMA_VERSION,
  CalendarDayNoteSchema,
  CalendarYearFileSchema,
  GetCalendarMonthInputSchema,
  GetCalendarMonthResultSchema,
  UpdateCalendarDayInputSchema,
  UpdateCalendarDayResultSchema,
  createEmptyCalendarYearFile,
  getMonthGridWeeks,
  getMonthVisibleMonths,
  getMonthVisibleYears,
  getYearFromDayKey,
  normalizeCalendarDayEntry,
  normalizeCalendarDayModifiers,
  normalizeCalendarDayNote,
  sortCalendarDays,
  type CalendarDayEntry,
  type CalendarDayModifiers,
  type CalendarYearFile,
  type DayKey,
  type GetCalendarMonthResult,
  type MonthKey,
  type UpdateCalendarDayResult,
} from '../../shared/calendario.js';
import { removePathWithRetry } from './proyectos-fs.js';

const MARKDOWN_EXT = '.md';

export function getCalendarYearFileName(year: number): string {
  return `${year}.yaml`;
}

export function getCalendarYearFilePath(calendarDir: string, year: number): string {
  return resolveWorkspacePath(calendarDir, getCalendarYearFileName(year));
}

export function getCalendarNoteFileName(day: DayKey): string {
  return `${day}${MARKDOWN_EXT}`;
}

export function getCalendarNoteYearDir(calendarDir: string, year: string): string {
  return resolveWorkspacePath(calendarDir, year);
}

export function getCalendarNoteMonthDir(
  calendarDir: string,
  year: string,
  month: string,
): string {
  return resolveWorkspacePath(calendarDir, year, month);
}

export function getCalendarNoteFilePath(calendarDir: string, day: DayKey): string {
  const year = day.slice(0, 4);
  const month = day.slice(5, 7);
  return resolveWorkspacePath(calendarDir, year, month, getCalendarNoteFileName(day));
}

function validateCalendarDayNote(fileName: string, note: string): string {
  const parsed = CalendarDayNoteSchema.safeParse(note);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => issue.message).join('; ');
    throw new Error(`La nota diaria "${fileName}" no es válida (${details}).`);
  }
  return parsed.data;
}

export async function readCalendarDayNote(
  calendarDir: string,
  day: DayKey,
): Promise<string | undefined> {
  const filePath = getCalendarNoteFilePath(calendarDir, day);
  if (!(await fileExists(filePath))) {
    return undefined;
  }

  const fileName = `${day.slice(0, 4)}/${day.slice(5, 7)}/${getCalendarNoteFileName(day)}`;
  let raw: string;
  try {
    raw = await readTextFile(filePath);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`No se pudo leer la nota diaria "${fileName}": ${detail}`, { cause: error });
  }

  const normalized = normalizeCalendarDayNote(raw);
  if (normalized === null) {
    return undefined;
  }

  return validateCalendarDayNote(fileName, normalized);
}

async function readCalendarNotesForVisibleDays(
  calendarDir: string,
  visibleDays: Set<DayKey>,
  visibleMonths: MonthKey[],
): Promise<Record<DayKey, string>> {
  const notes: Record<DayKey, string> = {};

  await Promise.all(
    visibleMonths.map(async (monthKey) => {
      const year = monthKey.slice(0, 4);
      const month = monthKey.slice(5, 7);
      const monthDir = getCalendarNoteMonthDir(calendarDir, year, month);

      let entries: string[];
      try {
        entries = await fs.readdir(monthDir);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          return;
        }
        throw error;
      }

      const matchingDays: DayKey[] = [];
      for (const entryName of entries) {
        if (!entryName.endsWith(MARKDOWN_EXT)) continue;
        const dayKey = entryName.slice(0, -MARKDOWN_EXT.length);
        if (visibleDays.has(dayKey)) {
          matchingDays.push(dayKey);
        }
      }

      await Promise.all(
        matchingDays.map(async (dayKey) => {
          const note = await readCalendarDayNote(calendarDir, dayKey);
          if (note !== undefined) {
            notes[dayKey] = note;
          }
        }),
      );
    }),
  );

  return notes;
}

async function removeDirIfEmpty(dirPath: string): Promise<void> {
  try {
    const entries = await fs.readdir(dirPath);
    if (entries.length === 0) {
      await fs.rmdir(dirPath);
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || code === 'ENOTEMPTY' || code === 'EEXIST') {
      return;
    }
    throw error;
  }
}

export async function writeCalendarDayNote(
  calendarDir: string,
  day: DayKey,
  rawNote: string | null,
): Promise<string | null> {
  const normalized = normalizeCalendarDayNote(rawNote ?? undefined);
  const filePath = getCalendarNoteFilePath(calendarDir, day);

  if (normalized === null) {
    if (await fileExists(filePath)) {
      await removePathWithRetry(filePath);
    }
    const year = day.slice(0, 4);
    const month = day.slice(5, 7);
    await removeDirIfEmpty(getCalendarNoteMonthDir(calendarDir, year, month));
    await removeDirIfEmpty(getCalendarNoteYearDir(calendarDir, year));
    return null;
  }

  const fileName = `${day.slice(0, 4)}/${day.slice(5, 7)}/${getCalendarNoteFileName(day)}`;
  const validated = validateCalendarDayNote(fileName, normalized);
  await atomicWriteFile(filePath, `${validated}\n`);
  return validated;
}

export async function readCalendarYearFile(
  calendarDir: string,
  year: number,
): Promise<CalendarYearFile> {
  const fileName = getCalendarYearFileName(year);
  const filePath = getCalendarYearFilePath(calendarDir, year);

  if (!(await fileExists(filePath))) {
    return createEmptyCalendarYearFile(year);
  }

  let file: CalendarYearFile;
  try {
    file = await readYamlFile(filePath, CalendarYearFileSchema);
  } catch (error) {
    if (error instanceof StorageValidationError) {
      const details = error.issues
        .map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`)
        .join('; ');
      throw new Error(
        `El archivo de calendario "${fileName}" tiene un formato inválido (${details}). Corrige el archivo manualmente para continuar.`,
        { cause: error },
      );
    }

    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `No se pudo leer el archivo de calendario "${fileName}": ${detail}`,
      { cause: error },
    );
  }

  if (file.year !== year) {
    throw new Error(
      `El archivo de calendario "${fileName}" declara el año ${file.year} en lugar de ${year}.`,
    );
  }

  return file;
}

export async function writeCalendarYearFile(
  calendarDir: string,
  file: CalendarYearFile,
): Promise<void> {
  await ensureDir(calendarDir);
  const filePath = getCalendarYearFilePath(calendarDir, file.year);
  const normalizedFile: CalendarYearFile = {
    schemaVersion: CALENDAR_SCHEMA_VERSION,
    year: file.year,
    days: sortCalendarDays(file.days),
  };
  await writeYamlFile(filePath, normalizedFile, CalendarYearFileSchema);
}

export async function getCalendarMonth(
  calendarDir: string,
  rawInput: unknown,
): Promise<GetCalendarMonthResult> {
  const input = GetCalendarMonthInputSchema.parse(rawInput);
  const weeks = getMonthGridWeeks(input.month, input.weekStart);
  const visibleDays = new Set<DayKey>(weeks.flat());
  const years = getMonthVisibleYears(input.month, input.weekStart);
  const visibleMonths = getMonthVisibleMonths(input.month, input.weekStart);

  const [yearFiles, visibleNotes] = await Promise.all([
    Promise.all(years.map((year) => readCalendarYearFile(calendarDir, year))),
    readCalendarNotesForVisibleDays(calendarDir, visibleDays, visibleMonths),
  ]);

  const mergedDays: Record<DayKey, CalendarDayEntry> = {};
  for (const yearFile of yearFiles) {
    for (const [dayKey, modifiers] of Object.entries(yearFile.days)) {
      if (visibleDays.has(dayKey)) {
        mergedDays[dayKey] = { ...modifiers };
      }
    }
  }

  for (const [dayKey, note] of Object.entries(visibleNotes)) {
    mergedDays[dayKey] = {
      ...(mergedDays[dayKey] ?? {}),
      note,
    };
  }

  return GetCalendarMonthResultSchema.parse({
    month: input.month,
    years,
    days: sortCalendarDays(mergedDays),
  });
}

export async function updateCalendarDay(
  calendarDir: string,
  rawInput: unknown,
): Promise<UpdateCalendarDayResult> {
  const input = UpdateCalendarDayInputSchema.parse(rawInput);
  const year = getYearFromDayKey(input.day);
  const hasModifierChange =
    input.change.rest !== undefined ||
    input.change.remote !== undefined ||
    input.change.away !== undefined;
  const hasNoteChange = input.change.note !== undefined;

  const [currentFile, currentNote] = await Promise.all([
    readCalendarYearFile(calendarDir, year),
    hasNoteChange ? Promise.resolve(undefined) : readCalendarDayNote(calendarDir, input.day),
  ]);

  let nextModifiers: CalendarDayModifiers | null = currentFile.days[input.day] ?? null;

  if (hasModifierChange) {
    const mergedModifiers: CalendarDayModifiers = {
      ...(currentFile.days[input.day] ?? {}),
    };
    if (input.change.rest !== undefined) mergedModifiers.rest = input.change.rest;
    if (input.change.remote !== undefined) mergedModifiers.remote = input.change.remote;
    if (input.change.away !== undefined) mergedModifiers.away = input.change.away;

    nextModifiers = normalizeCalendarDayModifiers(input.day, mergedModifiers);

    const nextDays: Record<DayKey, CalendarDayModifiers> = { ...currentFile.days };
    if (nextModifiers === null) {
      delete nextDays[input.day];
    } else {
      nextDays[input.day] = nextModifiers;
    }

    await writeCalendarYearFile(calendarDir, {
      schemaVersion: CALENDAR_SCHEMA_VERSION,
      year,
      days: nextDays,
    });
  }

  let nextNote: string | null = currentNote ?? null;
  if (hasNoteChange) {
    nextNote = await writeCalendarDayNote(calendarDir, input.day, input.change.note ?? null);
  }

  const nextEntry = normalizeCalendarDayEntry(input.day, {
    ...(nextModifiers ?? {}),
    ...(nextNote !== null ? { note: nextNote } : {}),
  });

  return UpdateCalendarDayResultSchema.parse({
    day: input.day,
    year,
    entry: nextEntry,
  });
}

export async function openCalendarFolderInExplorer(
  calendarDir: string,
): Promise<{ path: string }> {
  await ensureDir(calendarDir);

  const command =
    process.platform === 'win32'
      ? 'explorer.exe'
      : process.platform === 'darwin'
        ? 'open'
        : 'xdg-open';

  const child = spawn(command, [calendarDir], {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();

  return { path: calendarDir };
}
