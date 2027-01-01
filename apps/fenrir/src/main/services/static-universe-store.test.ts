import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  STATIC_UNIVERSE_SCHEMA_VERSION,
  createEmptySectorResources,
  type StaticUniverse,
} from '../../shared/universe.js';
import { readStaticUniverse, writeStaticUniverse } from './static-universe-store.js';
import { buildFenrirDirs } from './workspace-fs.js';

async function withTempDir(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fenrir-universe-store-'));
  try {
    await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

const SAMPLE_UNIVERSE: StaticUniverse = {
  schemaVersion: STATIC_UNIVERSE_SCHEMA_VERSION,
  generatedAt: '2027-01-01T10:00:00.000Z',
  galaxyMacro: 'xu_ep2_universe_macro',
  extensions: [],
  hexMetrics: {
    clusterSpacing: 15_000_000,
    hexRadius: 8_660_254,
    bounds: { minX: -10_000_000, maxX: 10_000_000, minY: -10_000_000, maxY: 10_000_000 },
  },
  factions: [],
  clusters: [
    {
      id: 'cluster_01_macro',
      name: 'Argon Prime',
      x: 0,
      y: 0,
      sectorIds: ['cluster_01_sector001_macro'],
    },
  ],
  sectors: [
    {
      id: 'cluster_01_sector001_macro',
      clusterId: 'cluster_01_macro',
      name: 'Argon Prime',
      offsetX: 0,
      offsetY: 0,
      ownerFactionId: null,
      ownerSource: 'none',
      sunlight: 100,
      resources: createEmptySectorResources(),
    },
  ],
  connections: [],
  warnings: [],
};

describe('static-universe-store', () => {
  it('returns null without error when static-universe.json does not exist', async () => {
    await withTempDir(async (workspaceDir) => {
      const dirs = buildFenrirDirs(workspaceDir);
      const result = await readStaticUniverse(dirs);
      assert.equal(result.universe, null);
      assert.equal(result.validationError, null);
    });
  });

  it('writes and reads static-universe.json atomically with Zod validation', async () => {
    await withTempDir(async (workspaceDir) => {
      const dirs = buildFenrirDirs(workspaceDir);
      await writeStaticUniverse(dirs, SAMPLE_UNIVERSE);

      const loaded = await readStaticUniverse(dirs);
      assert.equal(loaded.validationError, null);
      assert.deepEqual(loaded.universe, SAMPLE_UNIVERSE);
    });
  });

  it('reports validationError without overwriting a corrupted static-universe.json', async () => {
    await withTempDir(async (workspaceDir) => {
      const dirs = buildFenrirDirs(workspaceDir);
      await fs.mkdir(dirs.rootDir, { recursive: true });
      const broken = JSON.stringify({ schemaVersion: 999, sectors: 'invalid' });
      await fs.writeFile(dirs.staticUniversePath, broken, 'utf8');

      const loaded = await readStaticUniverse(dirs);
      assert.equal(loaded.universe, null);
      assert.ok(loaded.validationError && loaded.validationError.length > 0);

      const onDisk = await fs.readFile(dirs.staticUniversePath, 'utf8');
      assert.equal(onDisk, broken);
    });
  });
});
