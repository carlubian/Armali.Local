import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { loadX4MacroIndex } from './macros.js';
import { createX4VirtualFileSystem } from './vfs.js';

describe('x4 macro index (exact + wildcard patterns)', () => {
  const tempDirs: string[] = [];

  after(async () => {
    await Promise.all(tempDirs.map((dir) => fs.rm(dir, { recursive: true, force: true })));
  });

  it('resolves exact entries and wildcard entries pointing to multi-macro files (like ApolloSectors as_CL_*)', async () => {
    const installDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fenrir-macros-test-'));
    const userDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fenrir-macros-user-'));
    tempDirs.push(installDir, userDir);

    const modDir = path.join(installDir, 'extensions', 'ApolloSectors');
    await fs.mkdir(path.join(modDir, 'index'), { recursive: true });
    await fs.mkdir(path.join(modDir, 'maps', 'xu_ep2_universe'), { recursive: true });

    await fs.writeFile(
      path.join(modDir, 'content.xml'),
      `<content id="ws_3746709781" name="ApolloSectors" version="100"/>`,
      'utf8',
    );
    await fs.writeFile(
      path.join(modDir, 'index', 'macros.xml'),
      `<index>
        <entry name="as_CL_*" value="extensions\\ApolloSectors\\maps\\xu_ep2_universe\\as_clusters" />
        <entry name="as_SE_*" value="extensions\\ApolloSectors\\maps\\xu_ep2_universe\\as_sectors" />
        <entry name="as_CL_special_macro" value="extensions\\ApolloSectors\\maps\\xu_ep2_universe\\as_special" />
      </index>`,
      'utf8',
    );
    await fs.writeFile(
      path.join(modDir, 'maps', 'xu_ep2_universe', 'as_clusters.xml'),
      `<macros><macro name="as_CL_c001_macro"/></macros>`,
      'utf8',
    );
    await fs.writeFile(
      path.join(modDir, 'maps', 'xu_ep2_universe', 'as_sectors.xml'),
      `<macros><macro name="as_SE_c001_s001_macro"/></macros>`,
      'utf8',
    );
    await fs.writeFile(
      path.join(modDir, 'maps', 'xu_ep2_universe', 'as_special.xml'),
      `<macros><macro name="as_CL_special_macro"/></macros>`,
      'utf8',
    );

    const vfs = await createX4VirtualFileSystem({
      x4InstallPath: installDir,
      x4UserDataPath: userDir,
    });

    try {
      const { macroIndex } = await loadX4MacroIndex(vfs);
      assert.equal(
        macroIndex.getPath('as_cl_c001_macro'),
        'extensions/apollosectors/maps/xu_ep2_universe/as_clusters.xml',
      );
      assert.equal(
        macroIndex.getPath('as_se_c001_s001_macro'),
        'extensions/apollosectors/maps/xu_ep2_universe/as_sectors.xml',
      );
      // Exact entry takes precedence over wildcard
      assert.equal(
        macroIndex.getPath('as_cl_special_macro'),
        'extensions/apollosectors/maps/xu_ep2_universe/as_special.xml',
      );
      assert.equal(macroIndex.getPath('unknown_macro'), null);
    } finally {
      await vfs.close();
    }
  });
});
