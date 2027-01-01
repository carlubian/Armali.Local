import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  buildFenrirDirs,
  initFenrirWorkspace,
  readFenrirWorkspaceStatus,
  saveFenrirWorkspaceConfig,
} from './workspace-fs.js';

async function withTempDir(run: (dir: string) => Promise<void>): Promise<void> {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fenrir-workspace-test-'));
  try {
    await run(tempDir);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

describe('fenrir workspace-fs service', () => {
  it('initializes fenrir/config.yaml and fenrir/saves/ cleanly', async () => {
    await withTempDir(async (workspaceRoot) => {
      const dirs = buildFenrirDirs(workspaceRoot);
      const before = await readFenrirWorkspaceStatus(dirs);
      assert.equal(before.initialized, false);
      assert.equal(before.configExists, false);
      assert.equal(before.savesDirExists, false);

      const after = await initFenrirWorkspace(dirs);
      assert.equal(after.initialized, true);
      assert.equal(after.configExists, true);
      assert.equal(after.savesDirExists, true);
      assert.equal(after.validationError, null);
      assert.equal(after.config.version, 1);
      assert.equal(after.config.map.differentiateConnectionTypes, true);
      assert.equal(after.config.map.defaultHighlight, 'none');
    });
  });

  it('persists updated portable map preferences to config.yaml', async () => {
    await withTempDir(async (workspaceRoot) => {
      const dirs = buildFenrirDirs(workspaceRoot);
      await initFenrirWorkspace(dirs);

      const updated = await saveFenrirWorkspaceConfig(dirs, {
        version: 1,
        map: {
          differentiateConnectionTypes: false,
          showInactiveConnections: true,
          defaultHighlight: 'sunlight',
        },
      });

      assert.equal(updated.config.map.differentiateConnectionTypes, false);
      assert.equal(updated.config.map.defaultHighlight, 'sunlight');
      assert.equal(updated.validationError, null);

      const reloaded = await readFenrirWorkspaceStatus(dirs);
      assert.equal(reloaded.config.map.differentiateConnectionTypes, false);
      assert.equal(reloaded.config.map.defaultHighlight, 'sunlight');
    });
  });

  it('reports validationError without overwriting a manually broken config.yaml', async () => {
    await withTempDir(async (workspaceRoot) => {
      const dirs = buildFenrirDirs(workspaceRoot);
      await initFenrirWorkspace(dirs);
      await fs.writeFile(dirs.configPath, 'version: 999\nmap:\n  defaultHighlight: invalid\n', 'utf8');

      const status = await initFenrirWorkspace(dirs);
      assert.equal(status.initialized, true);
      assert.ok(status.validationError);

      // Must not overwrite user's edited file
      const raw = await fs.readFile(dirs.configPath, 'utf8');
      assert.match(raw, /version: 999/);
    });
  });
});
