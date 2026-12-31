import { spawn } from 'node:child_process';
import { ensureDir, fileExists, resolveWorkspacePath } from '@armali/workspace';
import { StorageValidationError, readYamlFile, writeYamlFile } from '@armali/storage';
import {
  CALENDAR_SCHEMA_VERSION,
  CalendarYearFileSchema,
  GetCalendarMonthInputSchema,
  GetCalendarMonthResultSchema,
  UpdateCalendarDayInputSchema,
  UpdateCalendarDayResultSchema,
  applyCalendarDayChange,
  createEmptyCalendarYearFile,
  getMonthGridWeeks,
  getMonthVisibleYears,
  getYearFromDayKey,
  sortCalendarDays,
  type CalendarDayEntry,
  type CalendarYearFile,
  type DayKey,
  type GetCalendarMonthResult,
  type UpdateCalendarDayResult,
} from '../../shared/calendario.js';

export function getCalendarYearFileName(year: number): string {
  return `${year}.yaml`;
}

export function getCalendarYearFilePath(calendarDir: string, year: number): string {
  return resolveWorkspacePath(calendarDir, getCalendarYearFileName(year));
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

  const yearFiles = await Promise.all(
    years.map((year) => readCalendarYearFile(calendarDir, year)),
  );

  const mergedDays: Record<DayKey, CalendarDayEntry> = {};
  for (const yearFile of yearFiles) {
    for (const [dayKey, entry] of Object.entries(yearFile.days)) {
      if (visibleDays.has(dayKey)) {
        mergedDays[dayKey] = entry;
      }
    }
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
  const currentFile = await readCalendarYearFile(calendarDir, year);
  const nextEntry = applyCalendarDayChange(input.day, currentFile.days[input.day], input.change);

  const nextDays: Record<DayKey, CalendarDayEntry> = { ...currentFile.days };
  if (nextEntry === null) {
    delete nextDays[input.day];
  } else {
    nextDays[input.day] = nextEntry;
  }

  await writeCalendarYearFile(calendarDir, {
    schemaVersion: CALENDAR_SCHEMA_VERSION,
    year,
    days: nextDays,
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
