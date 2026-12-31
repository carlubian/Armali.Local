import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  createAgentDocFile,
  createAgentDocFolder,
  deleteAgentDocEntry,
  getProjectInstructionsOverview,
  pasteAgentDocEntry,
  readAgentDoc,
  readInstructionScope,
  renameAgentDocEntry,
  writeAgentDoc,
  writeInstructionScope,
} from './instructions-fs.js';

describe('instructions filesystem service', () => {
  let tmpDir: string;
  const projectRef = {
    programId: 'FOOD',
    axisId: 'DSRT',
    folderName: '000001 Tarta de queso',
  };

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'antea-ai-'));
    await fs.mkdir(
      path.join(tmpDir, projectRef.programId, projectRef.axisId, projectRef.folderName),
      { recursive: true },
    );
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('reports non-existent instructions.md scopes without creating them on disk', async () => {
    const overview = await getProjectInstructionsOverview(tmpDir, projectRef);

    assert.equal(overview.scopes.global.exists, false);
    assert.equal(overview.scopes.global.relativePath, 'instructions.md');
    assert.equal(overview.scopes.program.exists, false);
    assert.equal(overview.scopes.program.relativePath, 'FOOD/instructions.md');
    assert.equal(overview.scopes.axis.exists, false);
    assert.equal(overview.scopes.axis.relativePath, 'FOOD/DSRT/instructions.md');
    assert.deepEqual(overview.agentTree, []);

    const globalRead = await readInstructionScope(tmpDir, { ...projectRef, scope: 'global' });
    assert.equal(globalRead.exists, false);
    assert.equal(globalRead.content, '');

    // Verify no instructions.md files were created on read/overview
    await assert.rejects(() => fs.access(path.join(tmpDir, 'instructions.md')));
    await assert.rejects(() => fs.access(path.join(tmpDir, 'FOOD', 'instructions.md')));
    await assert.rejects(() => fs.access(path.join(tmpDir, 'FOOD', 'DSRT', 'instructions.md')));
  });

  it('creates instructions.md on demand for global, program, and axis scopes when written', async () => {
    const writtenGlobal = await writeInstructionScope(tmpDir, {
      ...projectRef,
      scope: 'global',
      content: '# Globales\nReglas generales.',
    });
    assert.equal(writtenGlobal.exists, true);
    assert.equal(writtenGlobal.relativePath, 'instructions.md');

    const writtenProgram = await writeInstructionScope(tmpDir, {
      ...projectRef,
      scope: 'program',
      content: '# Programa FOOD\nGuías del programa.',
    });
    assert.equal(writtenProgram.exists, true);
    assert.equal(writtenProgram.relativePath, 'FOOD/instructions.md');

    const writtenAxis = await writeInstructionScope(tmpDir, {
      ...projectRef,
      scope: 'axis',
      content: '# Eje DSRT\nGuías de postres.',
    });
    assert.equal(writtenAxis.exists, true);
    assert.equal(writtenAxis.relativePath, 'FOOD/DSRT/instructions.md');

    const overview = await getProjectInstructionsOverview(tmpDir, projectRef);
    assert.equal(overview.scopes.global.exists, true);
    assert.equal(overview.scopes.program.exists, true);
    assert.equal(overview.scopes.axis.exists, true);

    const readProgram = await readInstructionScope(tmpDir, { ...projectRef, scope: 'program' });
    assert.equal(readProgram.exists, true);
    assert.equal(readProgram.content, '# Programa FOOD\nGuías del programa.');
  });

  it('supports full tree CRUD and copy/cut/paste inside _agent/ memory', async () => {
    const folder = await createAgentDocFolder(tmpDir, {
      ...projectRef,
      parentPath: '',
      name: 'Contexto',
    });
    assert.equal(folder.relativePath, 'Contexto');

    const created = await createAgentDocFile(tmpDir, {
      ...projectRef,
      parentPath: 'Contexto',
      name: 'Decisiones',
    });
    assert.equal(created.file.relativePath, 'Contexto/Decisiones.md');

    await writeAgentDoc(tmpDir, {
      ...projectRef,
      relativePath: 'Contexto/Decisiones.md',
      content: '# Decisiones\nUsar queso crema.',
    });

    const readBack = await readAgentDoc(tmpDir, {
      ...projectRef,
      relativePath: 'Contexto/Decisiones.md',
    });
    assert.equal(readBack.content, '# Decisiones\nUsar queso crema.');

    const copied = await pasteAgentDocEntry(tmpDir, {
      ...projectRef,
      sourcePath: 'Contexto/Decisiones.md',
      targetFolderPath: '',
      mode: 'copy',
    });
    assert.equal(copied.newPath, 'Decisiones.md');

    const renamed = await renameAgentDocEntry(tmpDir, {
      ...projectRef,
      relativePath: 'Decisiones.md',
      newName: 'Resumen IA',
    });
    assert.equal(renamed.newPath, 'Resumen IA.md');

    const moved = await pasteAgentDocEntry(tmpDir, {
      ...projectRef,
      sourcePath: 'Resumen IA.md',
      targetFolderPath: 'Contexto',
      mode: 'cut',
    });
    assert.equal(moved.newPath, 'Contexto/Resumen IA.md');

    await deleteAgentDocEntry(tmpDir, {
      ...projectRef,
      relativePath: 'Contexto/Resumen IA.md',
    });

    const overview = await getProjectInstructionsOverview(tmpDir, projectRef);
    assert.equal(overview.agentTree.length, 1);
    assert.equal(overview.agentTree[0]?.name, 'Contexto');
    assert.equal(overview.agentTree[0]?.children?.length, 1);
    assert.equal(overview.agentTree[0]?.children?.[0]?.name, 'Decisiones.md');
  });
});
