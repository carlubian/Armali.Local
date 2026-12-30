import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  formatCanonicalProjectId,
  formatProjectFolderName,
  sanitizeWindowsSegment,
} from '../../shared/proyectos.js';
import {
  createAxis,
  createProgram,
  deleteAxis,
  deleteProgram,
  ensureCatalogFile,
  getCatalogSnapshot,
  updateAxis,
  updateProgram,
} from './proyectos-fs.js';

describe('proyectos domain helpers', () => {
  it('formats canonical project IDs and sanitizes Windows folder names', () => {
    assert.equal(formatCanonicalProjectId('food', 'dsrt', 42), 'FOODDSRT-000042');
    assert.equal(sanitizeWindowsSegment('Tarta: de/queso? *v1*.'), 'Tarta de queso v1');
    assert.equal(sanitizeWindowsSegment('CON'), 'CON_');
    assert.equal(formatProjectFolderName(7, 'Mi <proyecto>'), '000007 Mi proyecto');
  });
});

describe('proyectos filesystem service', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'antea-proyectos-'));
    await ensureCatalogFile(tmpDir);
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('enforces global 4-letter code uniqueness and name uniqueness', async () => {
    let snap = await createProgram(tmpDir, { id: 'food', name: 'Alimentación' });
    assert.equal(snap.catalog.programs[0]?.id, 'FOOD');

    await assert.rejects(
      () => createProgram(tmpDir, { id: 'FOOD', name: 'Otro' }),
      /ya está en uso/,
    );
    await assert.rejects(
      () => createProgram(tmpDir, { id: 'OTRO', name: 'alimentación' }),
      /Ya existe un programa/,
    );

    snap = await createAxis(tmpDir, { id: 'dsrt', name: 'Postres', programId: 'FOOD' });
    assert.equal(snap.catalog.axes[0]?.id, 'DSRT');

    await assert.rejects(
      () => createProgram(tmpDir, { id: 'DSRT', name: 'Duplicado con eje' }),
      /ya está en uso/,
    );
    await assert.rejects(
      () => createAxis(tmpDir, { id: 'FOOD', name: 'Duplicado con programa', programId: 'FOOD' }),
      /ya está en uso/,
    );
  });

  it('renames folders atomically on program and axis updates and cascades programId', async () => {
    await createProgram(tmpDir, { id: 'FOOD', name: 'Alimentación' });
    await createAxis(tmpDir, { id: 'DSRT', name: 'Postres', programId: 'FOOD' });

    const projFolder = path.join(tmpDir, 'FOOD', 'DSRT', '000001 Tarta de queso');
    await fs.mkdir(projFolder, { recursive: true });
    await fs.writeFile(
      path.join(projFolder, 'project.yaml'),
      [
        'version: 1',
        'numericId: 1',
        'name: Tarta de queso',
        'status: activo',
        'createdAt: "2026-01-01T00:00:00Z"',
        'updatedAt: "2026-01-01T00:00:00Z"',
        '',
      ].join('\n'),
      'utf8',
    );

    let snap = await updateProgram(tmpDir, {
      currentId: 'FOOD',
      id: 'GAST',
      name: 'Gastronomía',
    });
    assert.equal(snap.catalog.programs[0]?.id, 'GAST');
    assert.equal(snap.catalog.axes[0]?.programId, 'GAST');
    assert.equal(snap.axisProjects['DSRT']?.length, 1);
    assert.equal(snap.axisProjects['DSRT']?.[0]?.name, 'Tarta de queso');
    await fs.access(path.join(tmpDir, 'GAST', 'DSRT', '000001 Tarta de queso', 'project.yaml'));

    snap = await updateAxis(tmpDir, {
      currentId: 'DSRT',
      id: 'PSTR',
      name: 'Repostería',
    });
    assert.equal(snap.catalog.axes[0]?.id, 'PSTR');
    await fs.access(path.join(tmpDir, 'GAST', 'PSTR', '000001 Tarta de queso', 'project.yaml'));
  });

  it('blocks program deletion with axes and migrates projects when deleting a non-empty axis', async () => {
    await createProgram(tmpDir, { id: 'GAST', name: 'Gastronomía' });
    await createAxis(tmpDir, { id: 'PSTR', name: 'Repostería', programId: 'GAST' });
    await createAxis(tmpDir, { id: 'MAIN', name: 'Principales', programId: 'GAST' });

    await assert.rejects(() => deleteProgram(tmpDir, { id: 'GAST' }), /contiene 2 eje/);

    const projFolder = path.join(tmpDir, 'GAST', 'PSTR', '000001 Tarta de queso');
    await fs.mkdir(projFolder, { recursive: true });
    await fs.writeFile(path.join(projFolder, 'notes.md'), '# Hola\n', 'utf8');

    await assert.rejects(() => deleteAxis(tmpDir, { id: 'PSTR' }), /contiene 1 proyecto/);

    const snap = await deleteAxis(tmpDir, { id: 'PSTR', migrateToAxisId: 'MAIN' });
    assert.equal(snap.catalog.axes.length, 1);
    assert.equal(snap.catalog.axes[0]?.id, 'MAIN');
    assert.equal(snap.axisProjects['MAIN']?.length, 1);
    await fs.access(path.join(tmpDir, 'GAST', 'MAIN', '000001 Tarta de queso', 'notes.md'));

    await createProgram(tmpDir, { id: 'TEMP', name: 'Temporal' });
    const afterDelete = await deleteProgram(tmpDir, { id: 'TEMP' });
    assert.equal(
      afterDelete.catalog.programs.some((p) => p.id === 'TEMP'),
      false,
    );

    const freshSnap = await getCatalogSnapshot(tmpDir);
    assert.equal(freshSnap.catalog.programs.length, 1);
  });
});
