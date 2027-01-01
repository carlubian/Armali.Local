import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  detectX4Paths,
  getFenrirLocalConfigStatus,
  parseSteamLibraryFoldersVdf,
  readFenrirLocalConfig,
  saveFenrirLocalConfig,
} from './local-config.js';

async function withTempDir(run: (dir: string) => Promise<void>): Promise<void> {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fenrir-local-test-'));
  try {
    await run(tempDir);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

describe('fenrir local-config service', () => {
  it('returns default config when fenrir.local.json does not exist', async () => {
    await withTempDir(async (dir) => {
      const status = await getFenrirLocalConfigStatus(dir);
      assert.equal(status.config.version, 1);
      assert.equal(status.config.x4InstallPath, null);
      assert.equal(status.config.x4UserDataPath, null);
      assert.equal(status.installCheck.exists, false);
      assert.equal(status.userDataCheck.exists, false);
      assert.equal(status.validationError, null);
    });
  });

  it('saves and validates x4InstallPath and x4UserDataPath atomically', async () => {
    await withTempDir(async (dir) => {
      const configDir = path.join(dir, 'appdata');
      const installDir = path.join(dir, 'X4 Foundations');
      const userDataDir = path.join(dir, 'Egosoft', 'X4', '12345678');

      await fs.mkdir(path.join(installDir, 'extensions'), { recursive: true });
      await fs.writeFile(path.join(installDir, '01.cat'), '', 'utf8');
      await fs.mkdir(path.join(userDataDir, 'save'), { recursive: true });
      await fs.writeFile(path.join(userDataDir, 'content.xml'), '<content />', 'utf8');

      const saved = await saveFenrirLocalConfig(
        {
          x4InstallPath: installDir,
          x4UserDataPath: userDataDir,
        },
        configDir,
      );

      assert.equal(saved.config.x4InstallPath, path.resolve(installDir));
      assert.equal(saved.config.x4UserDataPath, path.resolve(userDataDir));
      assert.equal(saved.installCheck.exists, true);
      assert.equal(saved.installCheck.hasBaseCatalogs, true);
      assert.equal(saved.installCheck.hasExtensionsDir, true);
      assert.equal(saved.userDataCheck.exists, true);
      assert.equal(saved.userDataCheck.hasContentXml, true);
      assert.equal(saved.userDataCheck.hasSaveDir, true);
      assert.equal(saved.validationError, null);
    });
  });

  it('handles malformed fenrir.local.json without crashing or overwriting', async () => {
    await withTempDir(async (dir) => {
      const configPath = path.join(dir, 'fenrir.local.json');
      await fs.writeFile(configPath, '{ invalid json', 'utf8');

      const result = await readFenrirLocalConfig(dir);
      assert.equal(result.config.x4InstallPath, null);
      assert.ok(result.validationError);

      // File must remain untouched so user can inspect or fix it
      const raw = await fs.readFile(configPath, 'utf8');
      assert.equal(raw, '{ invalid json');
    });
  });

  it('parses Steam libraryfolders.vdf paths accurately', () => {
    const vdf = `
"libraryfolders"
{
  "0"
  {
    "path"    "C:\\\\Program Files (x86)\\\\Steam"
  }
  "1"
  {
    "path"    "D:\\\\SteamLibrary"
  }
}`;
    const paths = parseSteamLibraryFoldersVdf(vdf);
    assert.deepEqual(paths, ['C:\\Program Files (x86)\\Steam', 'D:\\SteamLibrary']);
  });

  it('auto-detects X4 install and Steam user data directories from fixtures', async () => {
    await withTempDir(async (dir) => {
      const fakeSteamLib = path.join(dir, 'SteamLib');
      const fakeInstall = path.join(fakeSteamLib, 'steamapps', 'common', 'X4 Foundations');
      const fakeHome = path.join(dir, 'home');
      const fakeUserData = path.join(fakeHome, 'Documents', 'Egosoft', 'X4', '76561198000000000');
      const fakeVdf = path.join(dir, 'libraryfolders.vdf');

      await fs.mkdir(fakeInstall, { recursive: true });
      await fs.writeFile(path.join(fakeInstall, '01.cat'), '', 'utf8');
      await fs.mkdir(path.join(fakeUserData, 'save'), { recursive: true });
      await fs.writeFile(
        fakeVdf,
        `"libraryfolders" { "0" { "path" "${fakeSteamLib.replace(/\\/g, '\\\\')}" } }`,
        'utf8',
      );

      const detected = await detectX4Paths({
        homeDir: fakeHome,
        steamVdfPaths: [fakeVdf],
      });

      assert.equal(detected.x4InstallPath, path.resolve(fakeInstall));
      assert.equal(detected.x4UserDataPath, path.resolve(fakeUserData));
    });
  });
});
