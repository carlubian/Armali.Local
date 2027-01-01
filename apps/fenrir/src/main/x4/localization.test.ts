import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { loadX4Localization, stripEgosoftComments } from './localization.js';
import { createX4VirtualFileSystem } from './vfs.js';

async function withTempDir(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fenrir-loc-test-'));
  try {
    await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function writeText(filePath: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, 'utf8');
}

describe('x4 localization resolver', () => {
  it('strips unescaped Egosoft comments while preserving escaped parentheses', () => {
    assert.equal(stripEgosoftComments('Argon Prime (sector comment)'), 'Argon Prime');
    assert.equal(
      stripEgosoftComments('Grand Exchange \\(I\\) (internal note)'),
      'Grand Exchange (I)',
    );
    assert.equal(stripEgosoftComments('(prefix) Teladi (nested (comment)) Company'), 'Teladi Company');
  });

  it('merges t/0001.xml fallback, t/0001-l044.xml, extension overrides, recursive tokens, and cycle protection', async () => {
    await withTempDir(async (root) => {
      const installDir = path.join(root, 'x4');
      await writeText(
        path.join(installDir, 't', '0001.xml'),
        `<?xml version="1.0" encoding="utf-8"?>
<language>
  <page id="20003">
    <t id="1">Fallback Sector</t>
    <t id="2">Shared Suffix</t>
  </page>
</language>`,
      );

      await writeText(
        path.join(installDir, 't', '0001-l044.xml'),
        `<?xml version="1.0" encoding="utf-8"?>
<language id="44">
  <page id="20003">
    <t id="10">{20003,11} Prime (comment)</t>
    <t id="11">Argon</t>
    <t id="90">{20003,91}</t>
    <t id="91">{20003,90}</t>
  </page>
</language>`,
      );

      await writeText(
        path.join(installDir, 'extensions', 'mod_names', 'content.xml'),
        `<content id="mod_names" name="Custom Names" enabled="true" />`,
      );
      await writeText(
        path.join(installDir, 'extensions', 'mod_names', 't', '0001-l044.xml'),
        `<?xml version="1.0" encoding="utf-8"?>
<language id="44">
  <page id="20003">
    <t id="11">New Argon</t>
    <t id="20">{20003,10} \\(Core\\)</t>
  </page>
</language>`,
      );

      const vfs = await createX4VirtualFileSystem({ x4InstallPath: installDir });
      try {
        const { localization, warnings } = await loadX4Localization(vfs);
        assert.equal(warnings.length, 0);
        assert.equal(localization.resolve('{20003,1}'), 'Fallback Sector');
        assert.equal(localization.resolve('{20003,10}'), 'New Argon Prime');
        assert.equal(localization.resolve('{20003,20}'), 'New Argon Prime (Core)');
        // Cycle does not crash or infinite loop
        assert.equal(localization.resolve('{20003,90}'), '{20003,90}');
      } finally {
        await vfs.close();
      }
    });
  });
});
