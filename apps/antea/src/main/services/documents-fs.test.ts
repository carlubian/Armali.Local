import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  normalizeRelativeDocPath,
  sanitizeDocFolderName,
  sanitizeMarkdownFileName,
} from '../../shared/documents.js';
import {
  createDocFile,
  createDocFolder,
  deleteDocEntry,
  listDocTree,
  pasteDocEntry,
  readDocFile,
  renameDocEntry,
  writeDocFile,
} from './documents-fs.js';

describe('documents domain helpers', () => {
  it('normalizes relative paths and rejects path traversal', () => {
    assert.equal(normalizeRelativeDocPath(''), '');
    assert.equal(normalizeRelativeDocPath('  /arquitectura\\diseno.md/ '), 'arquitectura/diseno.md');
    assert.throws(() => normalizeRelativeDocPath('../secreto.md'), /no puede contener "\.\."/);
  });

  it('sanitizes folder and markdown filenames', () => {
    assert.equal(sanitizeMarkdownFileName('Notas: v1'), 'Notas v1.md');
    assert.equal(sanitizeMarkdownFileName('guia.MD'), 'guia.md');
    assert.equal(sanitizeDocFolderName('Diseño / UX?'), 'Diseño UX');
  });
});

describe('documents filesystem service', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'antea-docs-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('creates folders and markdown files, lists folders first, and ignores non-md/tmp files', async () => {
    await createDocFolder(tmpDir, '', 'Zeta');
    await createDocFolder(tmpDir, '', 'Alfa');
    const created = await createDocFile(tmpDir, '', 'Resumen');
    assert.equal(created.file.relativePath, 'Resumen.md');
    assert.equal(created.file.content, '# Resumen\n\n');

    await createDocFile(tmpDir, 'Alfa', 'Notas.md', '# Notas\nHola');
    await fs.writeFile(path.join(tmpDir, 'ignore.txt'), 'not md', 'utf8');
    await fs.writeFile(path.join(tmpDir, 'temp.md.tmp'), 'temp', 'utf8');

    const tree = await listDocTree(tmpDir);
    assert.deepEqual(
      tree.map((n) => ({ name: n.name, kind: n.kind })),
      [
        { name: 'Alfa', kind: 'folder' },
        { name: 'Zeta', kind: 'folder' },
        { name: 'Resumen.md', kind: 'file' },
      ],
    );
    assert.equal(tree[0]?.children?.[0]?.relativePath, 'Alfa/Notas.md');
  });

  it('reads, writes, renames (including case-only), and deletes entries', async () => {
    await createDocFile(tmpDir, '', 'Guia');
    const written = await writeDocFile(tmpDir, 'Guia.md', '# Guía\nContenido actualizado');
    assert.equal(written.exists, true);

    const readBack = await readDocFile(tmpDir, 'Guia.md');
    assert.equal(readBack.content, '# Guía\nContenido actualizado');

    const renamedCase = await renameDocEntry(tmpDir, 'Guia.md', 'guia');
    assert.equal(renamedCase.newPath, 'guia.md');

    const renamed = await renameDocEntry(tmpDir, 'guia.md', 'Manual final');
    assert.equal(renamed.newPath, 'Manual final.md');

    await deleteDocEntry(tmpDir, 'Manual final.md');
    const missing = await readDocFile(tmpDir, 'Manual final.md');
    assert.equal(missing.exists, false);
  });

  it('copies with auto-suffix on collision, cuts/moves, and blocks pasting a folder into itself', async () => {
    await createDocFolder(tmpDir, '', 'Origen');
    await createDocFolder(tmpDir, 'Origen', 'Sub');
    await createDocFolder(tmpDir, '', 'Destino');
    await createDocFile(tmpDir, 'Origen', 'Doc', '# Doc');

    // Duplicate file inside same folder
    const copy1 = await pasteDocEntry(tmpDir, 'Origen/Doc.md', 'Origen', 'copy');
    assert.equal(copy1.newPath, 'Origen/Doc (copia).md');

    const copy2 = await pasteDocEntry(tmpDir, 'Origen/Doc.md', 'Origen', 'copy');
    assert.equal(copy2.newPath, 'Origen/Doc (copia 2).md');

    // Cannot paste folder into itself or descendant
    await assert.rejects(
      () => pasteDocEntry(tmpDir, 'Origen', 'Origen', 'copy'),
      /dentro de sí misma/,
    );
    await assert.rejects(
      () => pasteDocEntry(tmpDir, 'Origen', 'Origen/Sub', 'cut'),
      /dentro de sí misma/,
    );

    // Cut & move file to Destino
    const moved = await pasteDocEntry(tmpDir, 'Origen/Doc (copia 2).md', 'Destino', 'cut');
    assert.equal(moved.newPath, 'Destino/Doc (copia 2).md');
    const oldMissing = await readDocFile(tmpDir, 'Origen/Doc (copia 2).md');
    assert.equal(oldMissing.exists, false);

    // Copy entire folder recursively into Destino
    const copiedFolder = await pasteDocEntry(tmpDir, 'Origen', 'Destino', 'copy');
    assert.equal(copiedFolder.newPath, 'Destino/Origen');
    const copiedNested = await readDocFile(tmpDir, 'Destino/Origen/Doc.md');
    assert.equal(copiedNested.exists, true);
    assert.equal(copiedNested.content, '# Doc');
  });
});
