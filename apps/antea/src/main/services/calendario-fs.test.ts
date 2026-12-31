import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  CalendarYearFileSchema,
  DayKeySchema,
  MonthKeySchema,
  applyCalendarDayChange,
  getMonthGridWeeks,
  getMonthVisibleYears,
  isWeekendDay,
  normalizeCalendarDayEntry,
} from '../../shared/calendario.js';
import {
  getCalendarMonth,
  getCalendarNoteFilePath,
  getCalendarNoteMonthDir,
  getCalendarNoteYearDir,
  getCalendarYearFilePath,
  readCalendarYearFile,
  updateCalendarDay,
} from './calendario-fs.js';

describe('calendario domain helpers and schemas', () => {
  it('validates real calendar day keys and month keys', () => {
    assert.equal(DayKeySchema.parse('2026-12-31'), '2026-12-31');
    assert.equal(DayKeySchema.parse('2028-02-29'), '2028-02-29'); // leap year
    assert.equal(MonthKeySchema.parse('2026-01'), '2026-01');
    assert.equal(MonthKeySchema.parse('2026-12'), '2026-12');

    assert.throws(() => DayKeySchema.parse('2026-02-29'));
    assert.throws(() => DayKeySchema.parse('2026-02-30'));
    assert.throws(() => DayKeySchema.parse('2026-13-01'));
    assert.throws(() => DayKeySchema.parse('2026-1-5'));
    assert.throws(() => MonthKeySchema.parse('2026-00'));
    assert.throws(() => MonthKeySchema.parse('2026-13'));
  });

  it('detects weekends and computes visible weeks and years across year boundaries', () => {
    // 2026-12-24 is Thursday, 2026-12-26 is Saturday, 2026-12-27 is Sunday
    assert.equal(isWeekendDay('2026-12-24'), false);
    assert.equal(isWeekendDay('2026-12-26'), true);
    assert.equal(isWeekendDay('2026-12-27'), true);

    assert.deepEqual(getMonthVisibleYears('2026-06', 1), [2026]);
    // Dec 2026 starts on Tuesday (2026-11-30 Monday) and ends on Thursday (2027-01-03 Sunday)
    assert.deepEqual(getMonthVisibleYears('2026-12', 1), [2026, 2027]);
    // Jan 2027 starts on Friday (2026-12-28 Monday)
    assert.deepEqual(getMonthVisibleYears('2027-01', 1), [2026, 2027]);

    const dec2026Weeks = getMonthGridWeeks('2026-12', 1);
    assert.equal(dec2026Weeks[0]?.[0], '2026-11-30');
    assert.equal(dec2026Weeks[dec2026Weeks.length - 1]?.[6], '2027-01-03');
  });

  it('normalizes entries sparsely against weekend/weekday defaults', () => {
    // Weekday defaults: rest=false, remote=false, away=false
    assert.equal(
      normalizeCalendarDayEntry('2026-12-24', { rest: false, remote: false, away: false, note: '   ' }),
      null,
    );
    assert.deepEqual(
      normalizeCalendarDayEntry('2026-12-24', {
        rest: true,
        remote: false,
        away: true,
        note: '  Cena familiar  ',
      }),
      { rest: true, away: true, note: 'Cena familiar' },
    );

    // Weekend defaults: rest=true, remote=false, away=false
    assert.equal(normalizeCalendarDayEntry('2026-12-26', { rest: true }), null);
    assert.deepEqual(normalizeCalendarDayEntry('2026-12-26', { rest: false, remote: true }), {
      rest: false,
      remote: true,
    });

    // Partial changes preserve unrelated fields
    const afterNote = applyCalendarDayChange(
      '2026-12-24',
      { rest: true },
      { note: 'Línea 1\nLínea 2' },
    );
    assert.deepEqual(afterNote, { rest: true, note: 'Línea 1\nLínea 2' });
  });

  it('rejects calendar year files with mismatched day years or unknown fields', () => {
    assert.throws(() =>
      CalendarYearFileSchema.parse({
        schemaVersion: 1,
        year: 2026,
        days: {
          '2027-01-01': { away: true },
        },
      }),
    );

    assert.throws(() =>
      CalendarYearFileSchema.parse({
        schemaVersion: 1,
        year: 2026,
        days: {
          '2026-05-01': { unknownFlag: true },
        },
      }),
    );

    assert.throws(() =>
      CalendarYearFileSchema.parse({
        schemaVersion: 1,
        year: 2026,
        days: {
          '2026-05-01': { note: 'Inline note no longer allowed in YAML' },
        },
      }),
    );
  });
});

describe('calendario filesystem service', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'antea-calendario-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('reads a missing year without creating any YAML file on disk', async () => {
    const result = await getCalendarMonth(tmpDir, { month: '2026-06' });
    assert.deepEqual(result, {
      month: '2026-06',
      years: [2026],
      days: {},
    });

    const entries = await fs.readdir(tmpDir);
    assert.deepEqual(entries, []);
  });

  it('persists sparse overrides and automatically removes days reverted to defaults', async () => {
    // Weekday with rest: true
    const weekdaySet = await updateCalendarDay(tmpDir, {
      day: '2026-12-24',
      change: { rest: true },
    });
    assert.deepEqual(weekdaySet, {
      day: '2026-12-24',
      year: 2026,
      entry: { rest: true },
    });

    // Weekend with rest: false and remote: true
    const weekendSet = await updateCalendarDay(tmpDir, {
      day: '2026-12-26',
      change: { rest: false, remote: true },
    });
    assert.deepEqual(weekendSet, {
      day: '2026-12-26',
      year: 2026,
      entry: { rest: false, remote: true },
    });

    // Revert weekday rest back to default (false) -> entry removed
    const weekdayReverted = await updateCalendarDay(tmpDir, {
      day: '2026-12-24',
      change: { rest: false },
    });
    assert.deepEqual(weekdayReverted, {
      day: '2026-12-24',
      year: 2026,
      entry: null,
    });

    // Revert weekend back to defaults (rest: true, remote: false) -> entry removed
    await updateCalendarDay(tmpDir, {
      day: '2026-12-26',
      change: { rest: true },
    });
    const weekendReverted = await updateCalendarDay(tmpDir, {
      day: '2026-12-26',
      change: { remote: false },
    });
    assert.deepEqual(weekendReverted, {
      day: '2026-12-26',
      year: 2026,
      entry: null,
    });

    const yearFile = await readCalendarYearFile(tmpDir, 2026);
    assert.deepEqual(yearFile, {
      schemaVersion: 1,
      year: 2026,
      days: {},
    });
  });

  it('saves multiline notes in YYYY/MM/YYYY-MM-DD.md, preserves them across toggle edits, and cleans up empty folders', async () => {
    const multilineNote = '  Cena de Nochebuena en familia.\nRecordar llevar postre.  ';
    const saved = await updateCalendarDay(tmpDir, {
      day: '2026-12-24',
      change: { note: multilineNote },
    });
    assert.deepEqual(saved.entry, {
      note: 'Cena de Nochebuena en familia.\nRecordar llevar postre.',
    });

    // Note is stored in 2026/12/2026-12-24.md and 2026.yaml is NOT created for note-only edits
    const notePath = getCalendarNoteFilePath(tmpDir, '2026-12-24');
    assert.equal(
      await fs.readFile(notePath, 'utf8'),
      'Cena de Nochebuena en familia.\nRecordar llevar postre.\n',
    );
    await assert.rejects(() => fs.access(getCalendarYearFilePath(tmpDir, 2026)));

    const toggled = await updateCalendarDay(tmpDir, {
      day: '2026-12-24',
      change: { away: true },
    });
    assert.deepEqual(toggled.entry, {
      away: true,
      note: 'Cena de Nochebuena en familia.\nRecordar llevar postre.',
    });

    // YAML contains only modifiers, never the note
    const raw2026 = await fs.readFile(getCalendarYearFilePath(tmpDir, 2026), 'utf8');
    assert.equal(raw2026.includes('note:'), false);
    assert.equal(raw2026.includes('Cena de Nochebuena'), false);

    // Clearing note with whitespace deletes the .md file, cleans up empty month/year dirs, and leaves `away: true`
    const clearedNote = await updateCalendarDay(tmpDir, {
      day: '2026-12-24',
      change: { note: '   \n\t  ' },
    });
    assert.deepEqual(clearedNote.entry, { away: true });
    await assert.rejects(() => fs.access(notePath));
    await assert.rejects(() => fs.access(getCalendarNoteMonthDir(tmpDir, '2026', '12')));
    await assert.rejects(() => fs.access(getCalendarNoteYearDir(tmpDir, '2026')));

    // Turning off `away` removes the day completely
    const clearedDay = await updateCalendarDay(tmpDir, {
      day: '2026-12-24',
      change: { away: false },
    });
    assert.equal(clearedDay.entry, null);
  });

  it('keeps non-empty month and year folders when deleting one of multiple notes', async () => {
    await updateCalendarDay(tmpDir, { day: '2026-12-24', change: { note: 'Nota 24' } });
    await updateCalendarDay(tmpDir, { day: '2026-12-25', change: { note: 'Nota 25' } });
    await updateCalendarDay(tmpDir, { day: '2026-11-10', change: { note: 'Nota Nov' } });

    // Deleting 2026-12-24 keeps 2026/12 because 2026-12-25.md still exists
    await updateCalendarDay(tmpDir, { day: '2026-12-24', change: { note: '' } });
    await assert.rejects(() => fs.access(getCalendarNoteFilePath(tmpDir, '2026-12-24')));
    assert.equal(
      await fs.readFile(getCalendarNoteFilePath(tmpDir, '2026-12-25'), 'utf8'),
      'Nota 25\n',
    );

    // Deleting 2026-12-25 removes 2026/12, but keeps 2026 because 2026/11 still exists
    await updateCalendarDay(tmpDir, { day: '2026-12-25', change: { note: '' } });
    await assert.rejects(() => fs.access(getCalendarNoteMonthDir(tmpDir, '2026', '12')));
    assert.equal(
      await fs.readFile(getCalendarNoteFilePath(tmpDir, '2026-11-10'), 'utf8'),
      'Nota Nov\n',
    );

    // Deleting the last note in 2026 removes both 2026/11 and 2026
    await updateCalendarDay(tmpDir, { day: '2026-11-10', change: { note: '' } });
    await assert.rejects(() => fs.access(getCalendarNoteMonthDir(tmpDir, '2026', '11')));
    await assert.rejects(() => fs.access(getCalendarNoteYearDir(tmpDir, '2026')));
  });

  it('sorts day keys chronologically on disk and loads year-crossing months seamlessly', async () => {
    await updateCalendarDay(tmpDir, {
      day: '2026-12-31',
      change: { away: true, note: 'Fin de año' },
    });
    await updateCalendarDay(tmpDir, {
      day: '2026-06-15',
      change: { remote: true },
    });
    await updateCalendarDay(tmpDir, {
      day: '2026-12-01',
      change: { rest: true },
    });
    await updateCalendarDay(tmpDir, {
      day: '2027-01-01',
      change: { rest: true, note: 'Año nuevo' },
    });
    await updateCalendarDay(tmpDir, {
      day: '2027-05-01',
      change: { away: true },
    });

    // Verify chronological ordering in 2026.yaml
    const raw2026 = await fs.readFile(getCalendarYearFilePath(tmpDir, 2026), 'utf8');
    const idxJun = raw2026.indexOf('2026-06-15');
    const idxDec01 = raw2026.indexOf('2026-12-01');
    const idxDec31 = raw2026.indexOf('2026-12-31');
    assert.ok(idxJun > 0 && idxDec01 > idxJun && idxDec31 > idxDec01);

    // December 2026 grid includes 2027-01-01..2027-01-03 and excludes 2026-06-15 & 2027-05-01
    const dec2026 = await getCalendarMonth(tmpDir, { month: '2026-12' });
    assert.deepEqual(dec2026.years, [2026, 2027]);
    assert.deepEqual(Object.keys(dec2026.days), ['2026-12-01', '2026-12-31', '2027-01-01']);
    assert.deepEqual(dec2026.days['2027-01-01'], { rest: true, note: 'Año nuevo' });

    // January 2027 grid includes 2026-12-28..2026-12-31 and 2027-01-01
    const jan2027 = await getCalendarMonth(tmpDir, { month: '2027-01' });
    assert.deepEqual(jan2027.years, [2026, 2027]);
    assert.deepEqual(Object.keys(jan2027.days), ['2026-12-31', '2027-01-01']);
  });

  it('reports descriptive errors for manually corrupted YAML files without overwriting them', async () => {
    const filePath = getCalendarYearFilePath(tmpDir, 2026);

    // 1. Zod validation error (invalid boolean type)
    const invalidSchemaYaml = 'schemaVersion: 1\nyear: 2026\ndays:\n  "2026-03-10":\n    remote: "si"\n';
    await fs.writeFile(filePath, invalidSchemaYaml, 'utf8');

    await assert.rejects(
      () => getCalendarMonth(tmpDir, { month: '2026-03' }),
      /El archivo de calendario "2026\.yaml" tiene un formato inválido/,
    );
    await assert.rejects(
      () => updateCalendarDay(tmpDir, { day: '2026-03-11', change: { away: true } }),
      /El archivo de calendario "2026\.yaml" tiene un formato inválido/,
    );
    assert.equal(await fs.readFile(filePath, 'utf8'), invalidSchemaYaml);

    // 2. Year mismatch between filename and content
    const mismatchedYearYaml = 'schemaVersion: 1\nyear: 2025\ndays: {}\n';
    await fs.writeFile(filePath, mismatchedYearYaml, 'utf8');
    await assert.rejects(
      () => getCalendarMonth(tmpDir, { month: '2026-03' }),
      /declara el año 2025 en lugar de 2026/,
    );

    // 3. Broken YAML syntax
    const brokenSyntaxYaml = 'schemaVersion: 1\nyear: 2026\ndays: [unclosed\n';
    await fs.writeFile(filePath, brokenSyntaxYaml, 'utf8');
    await assert.rejects(
      () => getCalendarMonth(tmpDir, { month: '2026-03' }),
      /No se pudo leer el archivo de calendario "2026\.yaml"/,
    );
  });
});
