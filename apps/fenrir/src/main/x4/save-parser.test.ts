import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import zlib from 'node:zlib';
import { parseX4SaveFile } from './save-parser.js';

const SAMPLE_SAVE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<savegame>
  <info>
    <save name="Test Campaign #01" date="1798821327"/>
    <game id="X4" version="900" build="611726" modified="1" time="7325.5" start="x4ep1_gamestart_terran1" guid="ABCD-1234"/>
    <player name="Raibu Hariken" location="{20004,1010011}" money="150000"/>
    <patches>
      <patch extension="ego_dlc_terran" version="900" name="Cradle of Humanity"/>
      <patch extension="forgotten_sectors" version="100" name="Forgotten Sectors"/>
      <history>
        <patch extension="ego_dlc_terran" version="900" name="Cradle of Humanity"/>
        <patch extension="removed_old_mod" version="50" name="Old Mod"/>
      </history>
    </patches>
  </info>
  <universe>
    <factions>
      <faction id="player">
        <relations>
          <relation faction="Argon" relation="0.1"/>
          <relation faction="xenon" relation="-1"/>
          <relation faction="visitor001" relation="-1"/>
        </relations>
      </faction>
      <faction id="visitor001">
        <relations>
          <relation faction="player" relation="-1"/>
        </relations>
      </faction>
      <faction id="xenon">
        <relations locked="1">
          <relation faction="argon" relation="-1"/>
          <relation faction="player" relation="-1"/>
        </relations>
      </faction>
    </factions>
    <component class="galaxy" macro="xu_ep2_universe_macro" id="[0x1]">
      <connections>
        <connection connection="clusters">
          <component class="cluster" macro="cluster_01_macro" id="[0x2]">
            <connections>
              <connection connection="sectors">
                <component class="sector" macro="Cluster_01_Sector001_Macro" owner="Argon" id="[0x3]"/>
              </connection>
              <connection connection="sectors">
                <component class="sector" macro="cluster_01_sector002_macro" owner="freesplit" contested="1" id="[0x4]"/>
              </connection>
              <connection connection="sectors">
                <component class="sector" macro="cluster_01_sector003_macro" owner="ownerless" id="[0x5]"/>
              </connection>
            </connections>
          </component>
        </connection>
      </connections>
    </component>
  </universe>
  <script>
    <component class="sector" macro="ignored_outside_universe_macro" owner="xenon" id="[0x99]"/>
  </script>
</savegame>
`;

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'fenrir-save-parser-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

describe('parseX4SaveFile streaming parser', () => {
  it('parses uncompressed .xml saves extracting info, factions, and universe sectors', async () => {
    const dir = await makeTempDir();
    const xmlPath = path.join(dir, 'save_001.xml');
    await fsp.writeFile(xmlPath, SAMPLE_SAVE_XML, 'utf8');

    const progressStages: string[] = [];
    const summary = await parseX4SaveFile(xmlPath, {
      saveKey: 'save_001',
      onProgress: (ev) => progressStages.push(ev.stage),
    });

    assert.equal(summary.schemaVersion, 1);
    assert.equal(summary.saveKey, 'save_001');
    assert.equal(summary.source.sourceFileName, 'save_001.xml');
    assert.equal(summary.metadata.saveName, 'Test Campaign #01');
    assert.equal(summary.metadata.saveDate, 1798821327);
    assert.equal(summary.metadata.gameVersion, '900');
    assert.equal(summary.metadata.gameBuild, '611726');
    assert.equal(summary.metadata.modified, true);
    assert.equal(summary.metadata.timePlayedSeconds, 7325.5);
    assert.equal(summary.metadata.playerName, 'Raibu Hariken');
    assert.equal(summary.metadata.playerMoney, 150000);

    // Ignores <history> patches
    assert.equal(summary.metadata.patches.length, 2);
    assert.deepEqual(
      summary.metadata.patches.map((p) => p.extension),
      ['ego_dlc_terran', 'forgotten_sectors'],
    );

    // Factions normalized to lowercase and visitor001 filtered out
    assert.equal(summary.relations.player?.argon, 0.1);
    assert.equal(summary.relations.player?.xenon, -1);
    assert.equal(summary.relations.player?.visitor001, undefined);
    assert.equal(summary.relations.visitor001, undefined);
    assert.equal(summary.relations.xenon?.argon, -1);

    // Universe sectors
    assert.deepEqual(summary.sectors['cluster_01_sector001_macro'], {
      ownerFactionId: 'argon',
      contested: false,
    });
    assert.deepEqual(summary.sectors['cluster_01_sector002_macro'], {
      ownerFactionId: 'freesplit',
      contested: true,
    });
    assert.deepEqual(summary.sectors['cluster_01_sector003_macro'], {
      ownerFactionId: null,
      contested: false,
    });
    assert.equal(summary.sectors['ignored_outside_universe_macro'], undefined);

    assert.ok(progressStages.includes('opening'));
    assert.ok(progressStages.includes('parsing'));
  });

  it('parses gzipped .xml.gz saves identically', async () => {
    const dir = await makeTempDir();
    const gzPath = path.join(dir, 'autosave_01.xml.gz');
    const compressed = zlib.gzipSync(Buffer.from(SAMPLE_SAVE_XML, 'utf8'));
    await fsp.writeFile(gzPath, compressed);

    const summary = await parseX4SaveFile(gzPath, { saveKey: 'autosave_01' });

    assert.equal(summary.source.sourceFileName, 'autosave_01.xml.gz');
    assert.equal(summary.source.sourceSize, compressed.length);
    assert.equal(summary.metadata.saveName, 'Test Campaign #01');
    assert.equal(Object.keys(summary.sectors).length, 3);
    assert.equal(summary.sectors['cluster_01_sector002_macro']?.contested, true);
  });
});
