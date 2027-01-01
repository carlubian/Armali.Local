import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import {
  discoverExtensions,
  parseExtensionContentXml,
  parseUserContentXml,
  sortExtensionsByDependencies,
} from './extensions.js';
import type { X4ExtensionInfo } from '../../shared/vfs.js';

function makeExt(
  id: string,
  deps: Array<{ id?: string; version?: string; optional?: boolean }> = [],
): X4ExtensionInfo {
  return {
    id,
    name: id,
    version: '100',
    dirName: id,
    dirPath: `/fake/${id}`,
    defaultEnabled: true,
    enabled: true,
    isOfficialDlc: id.startsWith('ego_dlc_'),
    dependencies: deps.map((d) => ({
      id: d.id,
      version: d.version,
      optional: d.optional ?? false,
    })),
    substCatalogCount: 0,
    extCatalogCount: 0,
    looseFileCount: 0,
  };
}

describe('x4 extension discovery & topological sort', () => {
  const tempDirs: string[] = [];

  after(async () => {
    await Promise.all(tempDirs.map((dir) => fs.rm(dir, { recursive: true, force: true })));
  });

  async function makeTempDir(): Promise<string> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fenrir-ext-test-'));
    tempDirs.push(dir);
    return dir;
  }

  it('parses extension content.xml manifests and user content.xml overrides', () => {
    const manifest = parseExtensionContentXml(
      `<?xml version="1.0" encoding="utf-8"?>
      <content id="mod_sectors" name="Extra Sectors" version="120" enabled="1">
        <dependency version="700"/>
        <dependency id="ego_dlc_terran" optional="false"/>
        <dependency id="mod_optional" optional="true"/>
      </content>`,
      'mod_sectors_folder',
    );

    assert.equal(manifest.id, 'mod_sectors');
    assert.equal(manifest.name, 'Extra Sectors');
    assert.equal(manifest.version, '120');
    assert.equal(manifest.defaultEnabled, true);
    assert.equal(manifest.isOfficialDlc, false);
    assert.equal(manifest.dependencies.length, 3);
    assert.equal(manifest.dependencies[0]!.id, undefined);
    assert.equal(manifest.dependencies[0]!.version, '700');
    assert.equal(manifest.dependencies[1]!.id, 'ego_dlc_terran');
    assert.equal(manifest.dependencies[1]!.optional, false);
    assert.equal(manifest.dependencies[2]!.optional, true);

    const overrides = parseUserContentXml(
      `<?xml version="1.0" encoding="utf-8"?>
      <content>
        <extension id="ego_dlc_terran" enabled="true"/>
        <extension id="mod_disabled" enabled="false"/>
      </content>`,
    );

    assert.equal(overrides.get('ego_dlc_terran'), true);
    assert.equal(overrides.get('mod_disabled'), false);
  });

  it('sorts DLCs and dependencies before dependents and warns on missing deps or cycles', () => {
    const { sorted, warnings } = sortExtensionsByDependencies([
      makeExt('mod_b', [{ id: 'mod_a' }]),
      makeExt('mod_a', [{ id: 'ego_dlc_terran' }, { version: '700' }]),
      makeExt('ego_dlc_terran'),
      makeExt('ego_dlc_boron'),
      makeExt('mod_missing', [{ id: 'nonexistent_dep', optional: false }]),
    ]);

    const ids = sorted.map((e) => e.id);
    assert.ok(ids.indexOf('ego_dlc_boron') < ids.indexOf('mod_a'));
    assert.ok(ids.indexOf('ego_dlc_terran') < ids.indexOf('mod_a'));
    assert.ok(ids.indexOf('mod_a') < ids.indexOf('mod_b'));
    assert.ok(warnings.some((w) => w.code === 'MISSING_DEPENDENCY'));

    const cyclic = sortExtensionsByDependencies([
      makeExt('cycle_a', [{ id: 'cycle_b' }]),
      makeExt('cycle_b', [{ id: 'cycle_a' }]),
    ]);
    assert.equal(cyclic.sorted.length, 2);
    assert.ok(cyclic.warnings.some((w) => w.code === 'DEPENDENCY_CYCLE'));
  });

  it('discovers extensions from disk and respects user content.xml enabled state', async () => {
    const installDir = await makeTempDir();
    const userDir = await makeTempDir();

    const makeExtFolder = async (folder: string, contentXml: string) => {
      const extDir = path.join(installDir, 'extensions', folder);
      await fs.mkdir(extDir, { recursive: true });
      await fs.writeFile(path.join(extDir, 'content.xml'), contentXml, 'utf8');
    };

    await makeExtFolder(
      'ego_dlc_split',
      `<content id="ego_dlc_split" name="Split Vendetta" version="700"/>`,
    );
    await makeExtFolder(
      'mod_off_by_user',
      `<content id="mod_off_by_user" name="Disabled By User" enabled="true"/>`,
    );
    await makeExtFolder(
      'mod_on_by_user',
      `<content id="mod_on_by_user" name="Enabled By User" enabled="false"><dependency id="ego_dlc_split"/></content>`,
    );

    await fs.writeFile(
      path.join(userDir, 'content.xml'),
      `<content>
        <extension id="mod_off_by_user" enabled="false"/>
        <extension id="mod_on_by_user" enabled="true"/>
      </content>`,
      'utf8',
    );

    const result = await discoverExtensions(installDir, userDir);
    assert.deepEqual(
      result.enabled.map((e) => e.id),
      ['ego_dlc_split', 'mod_on_by_user'],
    );
    assert.deepEqual(
      result.disabled.map((e) => e.id),
      ['mod_off_by_user'],
    );
  });
});
