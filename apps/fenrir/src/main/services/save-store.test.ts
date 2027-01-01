import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import type { SaveSummary } from '../../shared/saves.js';
import {
  buildSaveCatalog,
  deleteSaveSummary,
  deriveSaveKey,
  getSaveIndexPath,
  getSaveSummaryPath,
  readSaveIndex,
  readSaveSummary,
  writeSaveSummary,
} from './save-store.js';
import { buildFenrirDirs } from './workspace-fs.js';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'fenrir-save-store-'));
  tempDirs.push(dir);
  return dir;
}

function makeSummary(
  saveKey: string,
  fileName: string,
  size: number,
  mtimeMs: number,
): SaveSummary {
  return {
    schemaVersion: 1,
    saveKey,
    analyzedAt: '2027-01-01T12:00:00.000Z',
    source: {
      sourceFileName: fileName,
      sourceSize: size,
      sourceMtimeMs: mtimeMs,
    },
    metadata: {
      saveName: '#001',
      saveDate: 1798821327,
      gameVersion: '900',
      gameBuild: '611726',
      modified: false,
      timePlayedSeconds: 120,
      gameStart: 'x4ep1_gamestart_terran1',
      guid: 'GUID-1',
      playerName: 'Pilot',
      playerMoney: 15000,
      patches: [{ extension: 'ego_dlc_terran', version: '900', name: 'Cradle of Humanity' }],
    },
    sectors: {
      cluster_01_sector001_macro: { ownerFactionId: 'argon', contested: false },
    },
    relations: {
      player: { argon: 0.1 },
    },
  };
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

describe('save-store persistence and catalog', () => {
  it('derives clean deterministic save keys from filenames', () => {
    assert.equal(deriveSaveKey('save_001.xml.gz'), 'save_001');
    assert.equal(deriveSaveKey('AutoSave 02.XML'), 'autosave_02');
    assert.equal(deriveSaveKey('C:\\path\\to\\quicksave.xml.gz'), 'quicksave');
  });

  it('writes and reads summaries + index atomically without leaking absolute paths', async () => {
    const root = await makeTempDir();
    const dirs = buildFenrirDirs(root);

    const summary = makeSummary('save_001', 'save_001.xml.gz', 4096, 1700000000000);
    await writeSaveSummary(dirs, summary);

    const loaded = await readSaveSummary(dirs, 'save_001');
    assert.equal(loaded.validationError, null);
    assert.deepEqual(loaded.summary, summary);

    const indexRes = await readSaveIndex(dirs);
    assert.equal(indexRes.validationError, null);
    assert.equal(indexRes.index.entries.length, 1);
    assert.equal(indexRes.index.entries[0]?.saveKey, 'save_001');
    assert.equal(indexRes.index.entries[0]?.metadata.patchCount, 1);

    // Ensure no Windows absolute path appears in persisted OneDrive files
    const rawSummary = await fsp.readFile(getSaveSummaryPath(dirs, 'save_001'), 'utf8');
    const rawIndex = await fsp.readFile(getSaveIndexPath(dirs), 'utf8');
    assert.equal(rawSummary.includes(':\\'), false);
    assert.equal(rawIndex.includes(':\\'), false);

    // Delete summary cleanly
    const del = await deleteSaveSummary(dirs, 'save_001');
    assert.equal(del.deleted, true);
    assert.equal((await readSaveSummary(dirs, 'save_001')).summary, null);
    assert.equal((await readSaveIndex(dirs)).index.entries.length, 0);
  });

  it('merges local saves and OneDrive summaries with fresh/stale/unanalyzed/summary-only status', async () => {
    const root = await makeTempDir();
    const dirs = buildFenrirDirs(root);
    const userDataDir = path.join(root, 'x4-user');
    const saveDir = path.join(userDataDir, 'save');
    await fsp.mkdir(saveDir, { recursive: true });

    const freshPath = path.join(saveDir, 'save_001.xml.gz');
    const stalePath = path.join(saveDir, 'save_002.xml.gz');
    const unanalyzedPath = path.join(saveDir, 'autosave_01.xml');

    await fsp.writeFile(freshPath, 'fresh-bytes');
    await fsp.writeFile(stalePath, 'modified-bytes-longer');
    await fsp.writeFile(unanalyzedPath, '<savegame/>');

    const freshStat = await fsp.stat(freshPath);
    const staleStat = await fsp.stat(stalePath);

    await writeSaveSummary(
      dirs,
      makeSummary('save_001', 'save_001.xml.gz', freshStat.size, Math.round(freshStat.mtimeMs)),
    );
    await writeSaveSummary(
      dirs,
      makeSummary('save_002', 'save_002.xml.gz', staleStat.size - 5, Math.round(staleStat.mtimeMs)),
    );
    await writeSaveSummary(
      dirs,
      makeSummary('old_cloud_save', 'old_cloud_save.xml.gz', 1234, 1700000000000),
    );

    const catalog = await buildSaveCatalog(dirs, userDataDir);
    assert.equal(catalog.saveDirExists, true);
    const byKey = new Map(catalog.items.map((item) => [item.saveKey, item.status]));

    assert.equal(byKey.get('save_001'), 'fresh');
    assert.equal(byKey.get('save_002'), 'stale');
    assert.equal(byKey.get('autosave_01'), 'unanalyzed');
    assert.equal(byKey.get('old_cloud_save'), 'summary-only');
  });

  it('reports validationError without overwriting a corrupted summary file', async () => {
    const root = await makeTempDir();
    const dirs = buildFenrirDirs(root);
    await fsp.mkdir(dirs.savesDir, { recursive: true });
    const badPath = getSaveSummaryPath(dirs, 'corrupt');
    await fsp.writeFile(badPath, '{ "schemaVersion": 999 }', 'utf8');

    const res = await readSaveSummary(dirs, 'corrupt');
    assert.equal(res.summary, null);
    assert.ok(res.validationError);
    assert.equal(await fsp.readFile(badPath, 'utf8'), '{ "schemaVersion": 999 }');
  });
});
