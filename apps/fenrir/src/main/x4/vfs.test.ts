import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import xpath from 'xpath';
import { createX4VirtualFileSystem } from './vfs.js';

async function writeCatalog(
  dir: string,
  baseName: string,
  files: Array<{ relPath: string; content: string }>,
): Promise<void> {
  const buffers = files.map((f) => Buffer.from(f.content, 'utf8'));
  const catLines = files.map(
    (f, idx) => `${f.relPath} ${buffers[idx]!.length} 170000000${idx} ${'a'.repeat(32)}`,
  );
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${baseName}.cat`), `${catLines.join('\n')}\n`, 'utf8');
  await fs.writeFile(path.join(dir, `${baseName}.dat`), Buffer.concat(buffers));
}

describe('X4VirtualFileSystem integration with synthetic fixtures', () => {
  const tempDirs: string[] = [];

  after(async () => {
    await Promise.all(tempDirs.map((dir) => fs.rm(dir, { recursive: true, force: true })));
  });

  async function makeTempDir(): Promise<string> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fenrir-vfs-test-'));
    tempDirs.push(dir);
    return dir;
  }

  it('unifies base .cat/.dat, loose files, subst_##, ext_##, dependency order, and chained <diff>', async () => {
    const installDir = await makeTempDir();
    const userDir = await makeTempDir();

    // Base 01.cat + 02.cat (overrides 01) + ignored 01_sig.cat
    await writeCatalog(installDir, '01', [
      {
        relPath: 'libraries/factions.xml',
        content: `<factions><faction id="argon" name="Argon Old"/></factions>`,
      },
      {
        relPath: 'maps/xu_ep2_universe/galaxy.xml',
        content: `<macros><macro name="xu_ep2_universe_macro"><connections><connection ref="cluster_01"/></connections></macro></macros>`,
      },
      {
        relPath: 't/0001-l044.xml',
        content: `<language id="44"><page id="20003"><t id="1">Argon Prime</t></page></language>`,
      },
    ]);
    await writeCatalog(installDir, '02', [
      {
        relPath: 'libraries/factions.xml',
        content: `<factions><faction id="argon" name="Argon Federation"/></factions>`,
      },
    ]);
    await fs.writeFile(path.join(installDir, '01_sig.cat'), 'signature-data', 'utf8');

    // Extension 1: Official DLC (packed in ext_01.cat)
    const dlcDir = path.join(installDir, 'extensions', 'ego_dlc_terran');
    await fs.mkdir(dlcDir, { recursive: true });
    await fs.writeFile(
      path.join(dlcDir, 'content.xml'),
      `<content id="ego_dlc_terran" name="Cradle of Humanity" version="700"/>`,
      'utf8',
    );
    await writeCatalog(dlcDir, 'ext_01', [
      {
        relPath: 'libraries/factions.xml',
        content: `<diff><add sel="/factions"><faction id="terran" name="Terran Protectorate"/></add></diff>`,
      },
      {
        relPath: 'maps/terran/sectors.xml',
        content: `<sectors><sector id="sol_earth"/></sectors>`,
      },
    ]);

    // Extension 2: Community Mod A (loose extracted files, depends on ego_dlc_terran)
    const modADir = path.join(installDir, 'extensions', 'mod_a_folder');
    await fs.mkdir(path.join(modADir, 'libraries'), { recursive: true });
    await fs.mkdir(path.join(modADir, 't'), { recursive: true });
    await fs.writeFile(
      path.join(modADir, 'content.xml'),
      `<content id="mod_a" name="Mod A" version="100"><dependency id="ego_dlc_terran"/></content>`,
      'utf8',
    );
    await fs.writeFile(
      path.join(modADir, 'libraries', 'factions.xml'),
      `<diff>
        <replace sel="//faction[@id='terran']/@name">Terran Empire</replace>
        <add sel="/factions"><faction id="mod_faction" name="Mod Faction"/></add>
      </diff>`,
      'utf8',
    );
    await fs.writeFile(
      path.join(modADir, 't', '0001-l044.xml'),
      `<language id="44"><page id="20003"><t id="9001">Mod Sector</t></page></language>`,
      'utf8',
    );

    // Extension 3: Total-conversion-style Mod B (subst_01 replaces galaxy.xml, then ext_01 diffs it)
    const modBDir = path.join(installDir, 'extensions', 'mod_b');
    await fs.mkdir(modBDir, { recursive: true });
    await fs.writeFile(
      path.join(modBDir, 'content.xml'),
      `<content id="mod_b" name="Total Conversion B" version="100"><dependency id="mod_a"/></content>`,
      'utf8',
    );
    await writeCatalog(modBDir, 'subst_01', [
      {
        relPath: 'maps/xu_ep2_universe/galaxy.xml',
        content: `<macros><macro name="swi_galaxy_macro"><connections><connection ref="coruscant"/></connections></macro></macros>`,
      },
    ]);
    await writeCatalog(modBDir, 'ext_01', [
      {
        relPath: 'maps/xu_ep2_universe/galaxy.xml',
        content: `<diff><add sel="//connections"><connection ref="tatooine"/></add></diff>`,
      },
    ]);

    // Extension 4: Disabled Mod (must be ignored completely)
    const modDisabledDir = path.join(installDir, 'extensions', 'mod_disabled');
    await fs.mkdir(path.join(modDisabledDir, 'libraries'), { recursive: true });
    await fs.writeFile(
      path.join(modDisabledDir, 'content.xml'),
      `<content id="mod_disabled" name="Disabled Mod" enabled="true"/>`,
      'utf8',
    );
    await fs.writeFile(
      path.join(modDisabledDir, 'libraries', 'factions.xml'),
      `<diff><remove sel="//faction[@id='argon']"/></diff>`,
      'utf8',
    );

    await fs.writeFile(
      path.join(userDir, 'content.xml'),
      `<content><extension id="mod_disabled" enabled="false"/></content>`,
      'utf8',
    );

    const vfs = await createX4VirtualFileSystem({
      x4InstallPath: installDir,
      x4UserDataPath: userDir,
    });

    try {
      const summary = vfs.getSummary();
      assert.equal(summary.baseCatalogCount, 2);
      assert.deepEqual(
        summary.enabledExtensions.map((e) => e.id),
        ['ego_dlc_terran', 'mod_a', 'mod_b'],
      );
      assert.deepEqual(
        summary.disabledExtensions.map((e) => e.id),
        ['mod_disabled'],
      );

      // 1. Chained <diff> across 02.cat -> ego_dlc_terran (ext_01) -> mod_a (loose), ignoring mod_disabled
      const factionsRes = await vfs.readXml('libraries/factions.xml');
      assert.ok(factionsRes);
      assert.equal(factionsRes.warnings.length, 0);
      assert.equal(
        xpath.select1(
          'string(//faction[@id="argon"]/@name)',
          factionsRes.document as unknown as globalThis.Node,
        ),
        'Argon Federation',
      );
      assert.equal(
        xpath.select1(
          'string(//faction[@id="terran"]/@name)',
          factionsRes.document as unknown as globalThis.Node,
        ),
        'Terran Empire',
      );
      assert.equal(
        xpath.select1(
          'string(//faction[@id="mod_faction"]/@name)',
          factionsRes.document as unknown as globalThis.Node,
        ),
        'Mod Faction',
      );

      // 2. Extension-owned file accessible via both relative path and extensions/<dirName>/...
      assert.equal(vfs.hasFile('maps/terran/sectors.xml'), true);
      assert.equal(vfs.hasFile('extensions/ego_dlc_terran/maps/terran/sectors.xml'), true);
      const terranSectors = await vfs.readXml('extensions/ego_dlc_terran/maps/terran/sectors.xml');
      assert.ok(terranSectors);
      assert.equal(
        xpath.select1(
          'string(//sector/@id)',
          terranSectors.document as unknown as globalThis.Node,
        ),
        'sol_earth',
      );

      // 3. subst_01.cat completely replaces base galaxy.xml, then ext_01.cat patches the replacement
      const galaxyRes = await vfs.readXml('maps/xu_ep2_universe/galaxy.xml');
      assert.ok(galaxyRes);
      assert.equal(galaxyRes.warnings.length, 0);
      assert.equal(
        xpath.select1(
          'string(//macro/@name)',
          galaxyRes.document as unknown as globalThis.Node,
        ),
        'swi_galaxy_macro',
      );
      const connRefs = (
        xpath.select(
          '//connection/@ref',
          galaxyRes.document as unknown as globalThis.Node,
        ) as unknown as Array<{ value: string }>
      ).map((a) => a.value);
      assert.deepEqual(connRefs, ['coruscant', 'tatooine']);

      // 4. Additive localization layers via readAllXmlLayers
      const langLayers = await vfs.readAllXmlLayers('t/0001-l044.xml');
      assert.equal(langLayers.length, 2);
      assert.equal(langLayers[0]!.layerKind, 'base');
      assert.equal(langLayers[1]!.extensionId, 'mod_a');
    } finally {
      await vfs.close();
    }
  });

  it('merges non-diff additive XML files from ext_## catalogs onto base documents (e.g. DLC mapdefaults.xml)', async () => {
    const installDir = await makeTempDir();
    const userDir = await makeTempDir();

    await writeCatalog(installDir, '01', [
      {
        relPath: 'libraries/mapdefaults.xml',
        content: `<defaults><dataset macro="cluster_01_sector001_macro"><properties><identification name="Grand Exchange I"/></properties></dataset></defaults>`,
      },
    ]);

    const dlc1Dir = path.join(installDir, 'extensions', 'ego_dlc_terran');
    await fs.mkdir(dlc1Dir, { recursive: true });
    await fs.writeFile(
      path.join(dlc1Dir, 'content.xml'),
      `<content id="ego_dlc_terran" name="Cradle of Humanity" version="700"/>`,
      'utf8',
    );
    await writeCatalog(dlc1Dir, 'ext_01', [
      {
        relPath: 'libraries/mapdefaults.xml',
        content: `<defaults><dataset macro="cluster_108_sector001_macro"><properties><identification name="Saturn 1"/></properties></dataset></defaults>`,
      },
    ]);

    const dlc2Dir = path.join(installDir, 'extensions', 'ego_dlc_mini_02');
    await fs.mkdir(dlc2Dir, { recursive: true });
    await fs.writeFile(
      path.join(dlc2Dir, 'content.xml'),
      `<content id="ego_dlc_mini_02" name="Mini DLC 2" version="700"/>`,
      'utf8',
    );
    await writeCatalog(dlc2Dir, 'ext_01', [
      {
        relPath: 'libraries/mapdefaults.xml',
        content: `<defaults><dataset macro="cluster_900_sector001_macro"><properties><identification name="Bonus Sector"/></properties></dataset></defaults>`,
      },
    ]);

    const vfs = await createX4VirtualFileSystem({
      x4InstallPath: installDir,
      x4UserDataPath: userDir,
    });

    try {
      const merged = await vfs.readXml('libraries/mapdefaults.xml');
      assert.ok(merged);
      const macros = (
        xpath.select(
          '//dataset/@macro',
          merged.document as unknown as globalThis.Node,
        ) as unknown as Array<{ value: string }>
      ).map((a) => a.value);
      assert.deepEqual(macros.sort(), [
        'cluster_01_sector001_macro',
        'cluster_108_sector001_macro',
        'cluster_900_sector001_macro',
      ]);
    } finally {
      await vfs.close();
    }
  });
});
