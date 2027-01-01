import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { DatHandlePool, parseCatContent, readCatEntryBuffer, readCatFile } from './cat-reader.js';
import { normalizeVirtualPath, parseCatalogSequence } from './paths.js';

describe('x4 paths & cat-reader', () => {
  const tempDirs: string[] = [];

  after(async () => {
    await Promise.all(tempDirs.map((dir) => fs.rm(dir, { recursive: true, force: true })));
  });

  async function makeTempDir(): Promise<string> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fenrir-cat-test-'));
    tempDirs.push(dir);
    return dir;
  }

  it('normalizes virtual paths and ignores *_sig.cat catalogs', () => {
    assert.equal(normalizeVirtualPath('Libraries\\Factions.XML'), 'libraries/factions.xml');
    assert.equal(normalizeVirtualPath('./maps//xu_ep2_universe/galaxy.xml'), 'maps/xu_ep2_universe/galaxy.xml');

    assert.equal(parseCatalogSequence('01.cat', ''), 1);
    assert.equal(parseCatalogSequence('12.cat', ''), 12);
    assert.equal(parseCatalogSequence('01_sig.cat', ''), null);
    assert.equal(parseCatalogSequence('subst_03.cat', 'subst_'), 3);
    assert.equal(parseCatalogSequence('subst_03_sig.cat', 'subst_'), null);
    assert.equal(parseCatalogSequence('ext_02.cat', 'ext_'), 2);
    assert.equal(parseCatalogSequence('ext_02_sig.cat', 'ext_'), null);
    assert.equal(parseCatalogSequence('ext_01.cat', ''), null);
  });

  it('parses .cat entries from the right, supporting spaces in paths and zero-byte files', () => {
    const catText = [
      'libraries/factions.xml 15 1700000000 aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      'assets/my custom folder/ship info.xml 22 1700000001 bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      'empty/placeholder.txt 0 1700000002 cccccccccccccccccccccccccccccccc',
      't/0001-l044.xml 9 1700000003 dddddddddddddddddddddddddddddddd',
    ].join('\r\n');

    const entries = parseCatContent(catText, 'C:\\x4\\01.dat', 'base:01.cat');
    assert.equal(entries.length, 4);

    assert.equal(entries[0]!.virtualPath, 'libraries/factions.xml');
    assert.equal(entries[0]!.offset, 0);
    assert.equal(entries[0]!.size, 15);

    assert.equal(entries[1]!.virtualPath, 'assets/my custom folder/ship info.xml');
    assert.equal(entries[1]!.offset, 15);
    assert.equal(entries[1]!.size, 22);

    assert.equal(entries[2]!.virtualPath, 'empty/placeholder.txt');
    assert.equal(entries[2]!.offset, 37);
    assert.equal(entries[2]!.size, 0);

    assert.equal(entries[3]!.virtualPath, 't/0001-l044.xml');
    assert.equal(entries[3]!.offset, 37);
    assert.equal(entries[3]!.size, 9);
  });

  it('reads exact byte ranges from .cat/.dat via readCatEntryBuffer and DatHandlePool', async () => {
    const dir = await makeTempDir();
    const files = [
      { relPath: 'libraries/a.xml', content: Buffer.from('<a value="1"/>', 'utf8') },
      { relPath: 'folder with spaces/b.xml', content: Buffer.from('<b name="Argon Prime"/>', 'utf8') },
      { relPath: 'empty.txt', content: Buffer.alloc(0) },
    ];

    const catLines = files.map(
      (f, idx) => `${f.relPath} ${f.content.length} 170000000${idx} ${'0'.repeat(32)}`,
    );
    await fs.writeFile(path.join(dir, '01.cat'), `${catLines.join('\n')}\n`, 'utf8');
    await fs.writeFile(path.join(dir, '01.dat'), Buffer.concat(files.map((f) => f.content)));

    const entries = await readCatFile(path.join(dir, '01.cat'));
    assert.equal(entries.length, 3);

    const buf0 = await readCatEntryBuffer(entries[0]!);
    assert.equal(buf0.toString('utf8'), '<a value="1"/>');

    const pool = new DatHandlePool();
    try {
      const buf1 = await pool.readEntry(entries[1]!);
      const buf2 = await pool.readEntry(entries[2]!);
      assert.equal(buf1.toString('utf8'), '<b name="Argon Prime"/>');
      assert.equal(buf2.length, 0);
    } finally {
      await pool.close();
    }
  });
});
