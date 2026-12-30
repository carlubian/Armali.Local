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
  createProject,
  deleteAxis,
  deleteProgram,
  deleteProject,
  ensureCatalogFile,
  getCatalogSnapshot,
  migrateProject,
  updateAxis,
  updateProgram,
  updateProject,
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

  it('creates projects with auto-incrementing 6-digit IDs and full folder scaffold', async () => {
    await createProgram(tmpDir, { id: 'FOOD', name: 'Alimentación' });
    await createAxis(tmpDir, { id: 'DSRT', name: 'Postres', programId: 'FOOD' });

    const first = await createProject(tmpDir, {
      programId: 'FOOD',
      axisId: 'DSRT',
      name: 'Tarta: de/queso?',
    });
    assert.equal(first.project.numericId, 1);
    assert.equal(first.project.canonicalId, 'FOODDSRT-000001');
    assert.equal(first.project.folderName, '000001 Tarta de queso');
    assert.equal(first.project.relativePath, 'FOOD/DSRT/000001 Tarta de queso');
    assert.equal(first.project.status, 'planeando');
    assert.equal(first.snapshot.catalog.lastProjectId, 1);

    const projectRoot = path.join(tmpDir, 'FOOD', 'DSRT', '000001 Tarta de queso');
    await fs.access(path.join(projectRoot, 'project.yaml'));
    await fs.access(path.join(projectRoot, 'risks.yaml'));
    await fs.access(path.join(projectRoot, 'docs'));
    await fs.access(path.join(projectRoot, '_agent'));

    const second = await createProject(tmpDir, {
      programId: 'FOOD',
      axisId: 'DSRT',
      name: 'Flan casero',
      status: 'activo',
    });
    assert.equal(second.project.numericId, 2);
    assert.equal(second.project.canonicalId, 'FOODDSRT-000002');
    assert.equal(second.project.status, 'activo');
    assert.equal(second.snapshot.catalog.lastProjectId, 2);
  });

  it('updates project name and status, migrates across axes, and deletes permanently without reusing IDs', async () => {
    await createProgram(tmpDir, { id: 'FOOD', name: 'Alimentación' });
    await createProgram(tmpDir, { id: 'TECH', name: 'Tecnología' });
    await createAxis(tmpDir, { id: 'DSRT', name: 'Postres', programId: 'FOOD' });
    await createAxis(tmpDir, { id: 'APPS', name: 'Aplicaciones', programId: 'TECH' });

    const created = await createProject(tmpDir, {
      programId: 'FOOD',
      axisId: 'DSRT',
      name: 'Tarta inicial',
    });
    await fs.writeFile(
      path.join(tmpDir, 'FOOD', 'DSRT', created.project.folderName, 'docs', 'receta.md'),
      '# Receta\n',
      'utf8',
    );

    const updated = await updateProject(tmpDir, {
      programId: 'FOOD',
      axisId: 'DSRT',
      folderName: created.project.folderName,
      name: 'Tarta de queso',
      status: 'en pausa',
    });
    assert.equal(updated.project.folderName, '000001 Tarta de queso');
    assert.equal(updated.project.status, 'en pausa');
    await fs.access(
      path.join(tmpDir, 'FOOD', 'DSRT', '000001 Tarta de queso', 'docs', 'receta.md'),
    );

    await assert.rejects(
      () =>
        migrateProject(tmpDir, {
          programId: 'FOOD',
          axisId: 'DSRT',
          folderName: updated.project.folderName,
          targetAxisId: 'DSRT',
        }),
      /ya pertenece al eje/,
    );

    const migrated = await migrateProject(tmpDir, {
      programId: 'FOOD',
      axisId: 'DSRT',
      folderName: updated.project.folderName,
      targetAxisId: 'APPS',
    });
    assert.equal(migrated.project.programId, 'TECH');
    assert.equal(migrated.project.axisId, 'APPS');
    assert.equal(migrated.project.canonicalId, 'TECHAPPS-000001');
    assert.equal(migrated.project.relativePath, 'TECH/APPS/000001 Tarta de queso');
    await fs.access(
      path.join(tmpDir, 'TECH', 'APPS', '000001 Tarta de queso', 'docs', 'receta.md'),
    );

    const afterDelete = await deleteProject(tmpDir, {
      programId: 'TECH',
      axisId: 'APPS',
      folderName: migrated.project.folderName,
    });
    assert.equal(afterDelete.axisProjects['APPS']?.length, 0);
    assert.equal(afterDelete.catalog.lastProjectId, 1);

    // Next created project must still increment to 000002.
    const nextProj = await createProject(tmpDir, {
      programId: 'TECH',
      axisId: 'APPS',
      name: 'Antea',
    });
    assert.equal(nextProj.project.numericId, 2);
    assert.equal(nextProj.project.canonicalId, 'TECHAPPS-000002');
  });
});
