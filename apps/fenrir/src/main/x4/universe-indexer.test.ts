import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { StaticUniverseSchema, type FenrirIndexProgressEvent } from '../../shared/universe.js';
import { indexStaticUniverse } from './universe-indexer.js';
import { createX4VirtualFileSystem } from './vfs.js';

async function withTempDir(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fenrir-universe-test-'));
  try {
    await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function writeCatalog(
  dir: string,
  baseName: string,
  files: Record<string, string>,
): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
  const catLines: string[] = [];
  const datChunks: Buffer[] = [];

  for (const [virtualPath, content] of Object.entries(files)) {
    const buf = Buffer.from(content, 'utf8');
    const md5 = crypto.createHash('md5').update(buf).digest('hex');
    catLines.push(`${virtualPath} ${buf.length} 1700000000 ${md5}`);
    datChunks.push(buf);
  }

  await fs.writeFile(path.join(dir, `${baseName}.cat`), `${catLines.join('\n')}\n`, 'utf8');
  await fs.writeFile(path.join(dir, `${baseName}.dat`), Buffer.concat(datChunks));
}

async function writeText(filePath: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, 'utf8');
}

describe('indexStaticUniverse integration', () => {
  it('extracts clusters, multi-sectors, connections (including inactive), factions, sunlight, resources, and mod diffs', async () => {
    await withTempDir(async (root) => {
      const installDir = path.join(root, 'x4');

      // Base game catalog (01.cat / 01.dat)
      await writeCatalog(installDir, '01', {
        't/0001-l044.xml': `<?xml version="1.0" encoding="utf-8"?>
<language id="44">
  <page id="20003">
    <t id="101">Argon Prime (core)</t>
    <t id="201">Grand Exchange</t>
    <t id="202">Grand Exchange I</t>
    <t id="203">Grand Exchange III</t>
    <t id="301">Frontier Reach</t>
  </page>
  <page id="20203">
    <t id="101">Argon Federation</t>
    <t id="102">ARG</t>
    <t id="201">Teladi Company</t>
    <t id="202">TEL</t>
  </page>
</language>`,

        'index/macros.xml': `<?xml version="1.0" encoding="utf-8"?>
<index>
  <entry name="xu_ep2_universe_macro" value="maps\\xu_ep2_universe\\galaxy" />
  <entry name="cluster_01_macro" value="maps\\xu_ep2_universe\\clusters" />
  <entry name="cluster_02_macro" value="maps\\xu_ep2_universe\\clusters" />
  <entry name="cluster_01_sector001_macro" value="maps\\xu_ep2_universe\\sectors" />
  <entry name="cluster_02_sector001_macro" value="maps\\xu_ep2_universe\\sectors" />
  <entry name="cluster_02_sector002_macro" value="maps\\xu_ep2_universe\\sectors" />
  <entry name="zone001_c01_s001_macro" value="maps\\xu_ep2_universe\\zones" />
  <entry name="zone001_c02_s001_macro" value="maps\\xu_ep2_universe\\zones" />
  <entry name="shw_c02_s1_to_s2_macro" value="maps\\xu_ep2_universe\\sechighways" />
</index>`,

        'libraries/colors.xml': `<?xml version="1.0" encoding="utf-8"?>
<colors>
  <color id="argon_blue" r="30" g="144" b="255" a="255" />
  <color id="teladi_yellow" r="245" g="200" b="50" a="255" />
  <mappings>
    <mapping id="faction_argon" ref="argon_blue" />
    <mapping id="faction_teladi" ref="teladi_yellow" />
  </mappings>
</colors>`,

        'libraries/factions.xml': `<?xml version="1.0" encoding="utf-8"?>
<factions>
  <faction id="argon" name="{20203,101}" shortname="{20203,102}">
    <color ref="faction_argon" />
    <relations>
      <relation faction="teladi" relation="0.15" />
    </relations>
  </faction>
  <faction id="teladi" name="{20203,201}" shortname="{20203,202}">
    <color ref="faction_teladi" />
    <relations>
      <relation faction="argon" relation="0.15" />
    </relations>
  </faction>
</factions>`,

        'maps/xu_ep2_universe/galaxy.xml': `<?xml version="1.0" encoding="utf-8"?>
<macros>
  <macro name="xu_ep2_universe_macro" class="galaxy">
    <connections>
      <connection name="Cluster_01_connection" ref="clusters">
        <offset><position x="0" y="0" z="0" /></offset>
        <macro ref="cluster_01_macro" connection="galaxy" />
      </connection>
      <connection name="Cluster_02_connection" ref="clusters">
        <offset><position x="15000000" y="0" z="-8660254" /></offset>
        <macro ref="cluster_02_macro" connection="galaxy" />
      </connection>
      <connection name="Gate_C01_to_C02" ref="destination" path="../Cluster_01_connection/Cluster_01_Sector001_connection/Zone001_C01_S001_conn/conn_gate_01_02">
        <macro path="../Cluster_02_connection/Cluster_02_Sector001_connection/Zone001_C02_S001_conn/conn_gate_02_01" connection="destination" />
      </connection>
      <connection name="Inactive_Accel_C01_to_C02S2" ref="destination" path="../Cluster_01_connection/Cluster_01_Sector001_connection/Zone001_C01_S001_conn/conn_accel_inactive">
        <macro path="../Cluster_02_connection/Cluster_02_Sector002_connection" connection="destination" />
      </connection>
    </connections>
  </macro>
</macros>`,

        'maps/xu_ep2_universe/clusters.xml': `<?xml version="1.0" encoding="utf-8"?>
<macros>
  <macro name="cluster_01_macro" class="cluster">
    <connections>
      <connection name="Cluster_01_Sector001_connection" ref="sectors">
        <offset><position x="0" y="0" z="0" /></offset>
        <macro ref="cluster_01_sector001_macro" connection="cluster" />
      </connection>
    </connections>
  </macro>
  <macro name="cluster_02_macro" class="cluster">
    <connections>
      <connection name="Cluster_02_Sector001_connection" ref="sectors">
        <offset><position x="-500000" y="0" z="200000" /></offset>
        <macro ref="cluster_02_sector001_macro" connection="cluster" />
      </connection>
      <connection name="Cluster_02_Sector002_connection" ref="sectors">
        <offset><position x="500000" y="0" z="-200000" /></offset>
        <macro ref="cluster_02_sector002_macro" connection="cluster" />
      </connection>
      <connection name="SHW_C02_conn" ref="superhighways">
        <macro ref="shw_c02_s1_to_s2_macro" connection="cluster" />
      </connection>
    </connections>
  </macro>
</macros>`,

        'maps/xu_ep2_universe/sechighways.xml': `<?xml version="1.0" encoding="utf-8"?>
<macros>
  <macro name="shw_c02_s1_to_s2_macro" class="highway">
    <connections>
      <connection ref="entrypoint">
        <macro path="../Cluster_02_Sector001_connection" />
      </connection>
      <connection ref="exitpoint">
        <macro path="../Cluster_02_Sector002_connection" />
      </connection>
    </connections>
  </macro>
</macros>`,

        'maps/xu_ep2_universe/sectors.xml': `<?xml version="1.0" encoding="utf-8"?>
<macros>
  <macro name="cluster_01_sector001_macro" class="sector">
    <connections>
      <connection name="Zone001_C01_S001_conn" ref="zones">
        <macro ref="zone001_c01_s001_macro" connection="sector" />
      </connection>
      <connection name="Region_Ore_Conn" ref="regions">
        <macro ref="region_ore_field_01" />
      </connection>
    </connections>
  </macro>
  <macro name="cluster_02_sector001_macro" class="sector">
    <connections>
      <connection name="Zone001_C02_S001_conn" ref="zones">
        <macro ref="zone001_c02_s001_macro" connection="sector" />
      </connection>
    </connections>
  </macro>
  <macro name="cluster_02_sector002_macro" class="sector">
    <connections />
  </macro>
</macros>`,

        'maps/xu_ep2_universe/zones.xml': `<?xml version="1.0" encoding="utf-8"?>
<macros>
  <macro name="zone001_c01_s001_macro" class="zone">
    <connections>
      <connection name="conn_gate_01_02" ref="gates">
        <macro ref="props_gates_anc_gate_macro" />
      </connection>
      <connection name="conn_accel_inactive" ref="accelerators">
        <macro ref="props_gates_orb_accelerator_01_macro">
          <properties><gate active="false" /></properties>
        </macro>
      </connection>
    </connections>
  </macro>
  <macro name="zone001_c02_s001_macro" class="zone">
    <connections>
      <connection name="conn_gate_02_01" ref="gates">
        <macro ref="props_gates_anc_gate_macro" />
      </connection>
    </connections>
  </macro>
</macros>`,

        'libraries/mapdefaults.xml': `<?xml version="1.0" encoding="utf-8"?>
<defaults>
  <dataset macro="cluster_01_sector001_macro">
    <properties>
      <identification name="{20003,101}" />
      <area sunlight="1.5" />
      <owner faction="argon" />
    </properties>
  </dataset>
  <dataset macro="cluster_02_macro">
    <properties>
      <identification name="{20003,201}" />
      <area sunlight="0.8" />
    </properties>
  </dataset>
  <dataset macro="cluster_02_sector001_macro">
    <properties>
      <identification name="{20003,202}" />
    </properties>
  </dataset>
  <dataset macro="cluster_02_sector002_macro">
    <properties>
      <identification name="{20003,203}" />
    </properties>
  </dataset>
</defaults>`,

        'libraries/god.xml': `<?xml version="1.0" encoding="utf-8"?>
<god>
  <stations>
    <station id="tel_defence_c02_s001" owner="teladi" type="defence">
      <location class="sector" macro="cluster_02_sector001_macro" />
    </station>
  </stations>
</god>`,

        'libraries/regionyields.xml': `<?xml version="1.0" encoding="utf-8"?>
<regionyields>
  <resource ware="ore">
    <yield name="high" resourcedensity="2.5" />
  </resource>
  <resource ware="silicon">
    <yield name="medium" resourcedensity="1.0" />
  </resource>
</regionyields>`,

        'libraries/region_definitions.xml': `<?xml version="1.0" encoding="utf-8"?>
<regions>
  <region name="region_ore_field_01">
    <boundary class="box">
      <size x="10000" y="10000" z="10000" />
    </boundary>
    <resources>
      <resource ware="ore" yield="high" />
      <resource ware="silicon" yield="medium" />
    </resources>
  </region>
</regions>`,
      });

      // Loose mod adding Cluster 03 and moving Cluster 02 via <diff>
      const modDir = path.join(installDir, 'extensions', 'mod_frontier');
      await writeText(
        path.join(modDir, 'content.xml'),
        `<content id="mod_frontier" name="Frontier Expansion" version="100" enabled="true" />`,
      );
      await writeText(
        path.join(modDir, 'index', 'macros.xml'),
        `<?xml version="1.0" encoding="utf-8"?>
<index>
  <entry name="cluster_03_macro" value="maps\\mod_frontier\\clusters" />
  <entry name="cluster_03_sector001_macro" value="maps\\mod_frontier\\sectors" />
</index>`,
      );
      await writeText(
        path.join(modDir, 'maps', 'xu_ep2_universe', 'galaxy.xml'),
        `<?xml version="1.0" encoding="utf-8"?>
<diff>
  <replace sel="/macros/macro[@name='xu_ep2_universe_macro']/connections/connection[@name='Cluster_02_connection']/offset/position/@x">16000000</replace>
  <add sel="/macros/macro[@name='xu_ep2_universe_macro']/connections">
    <connection name="Cluster_03_connection" ref="clusters">
      <offset><position x="-15000000" y="0" z="0" /></offset>
      <macro ref="cluster_03_macro" connection="galaxy" />
    </connection>
    <connection name="Gate_C01_to_C03" ref="destination" path="../Cluster_01_connection/Cluster_01_Sector001_connection">
      <macro path="../Cluster_03_connection/Cluster_03_Sector001_connection" connection="destination" />
    </connection>
  </add>
</diff>`,
      );
      await writeText(
        path.join(modDir, 'maps', 'mod_frontier', 'clusters.xml'),
        `<?xml version="1.0" encoding="utf-8"?>
<macros>
  <macro name="cluster_03_macro" class="cluster">
    <connections>
      <connection name="Cluster_03_Sector001_connection" ref="sectors">
        <offset><position x="0" y="0" z="0" /></offset>
        <macro ref="cluster_03_sector001_macro" connection="cluster" />
      </connection>
    </connections>
  </macro>
</macros>`,
      );
      await writeText(
        path.join(modDir, 'maps', 'mod_frontier', 'sectors.xml'),
        `<?xml version="1.0" encoding="utf-8"?>
<macros>
  <macro name="cluster_03_sector001_macro" class="sector">
    <connections />
  </macro>
</macros>`,
      );
      await writeText(
        path.join(modDir, 'libraries', 'mapdefaults.xml'),
        `<?xml version="1.0" encoding="utf-8"?>
<diff>
  <add sel="/defaults">
    <dataset macro="cluster_03_sector001_macro">
      <properties>
        <identification name="{20003,301}" />
        <area sunlight="2.25" />
      </properties>
    </dataset>
  </add>
</diff>`,
      );

      const progressEvents: FenrirIndexProgressEvent[] = [];
      const vfs = await createX4VirtualFileSystem({ x4InstallPath: installDir });
      try {
        const universe = await indexStaticUniverse(vfs, {
          onProgress: (ev) => progressEvents.push(ev),
        });

        // Schema validation
        StaticUniverseSchema.parse(universe);
        assert.ok(progressEvents.length >= 5);

        // Extensions
        assert.equal(universe.extensions.length, 1);
        assert.equal(universe.extensions[0]?.id, 'mod_frontier');

        // Factions & colors
        assert.equal(universe.factions.length, 2);
        const argon = universe.factions.find((f) => f.id === 'argon');
        assert.ok(argon);
        assert.equal(argon.name, 'Argon Federation');
        assert.equal(argon.shortName, 'ARG');
        assert.equal(argon.color.hex, '#1E90FF');
        assert.equal(argon.relations['teladi'], 0.15);

        // Clusters (including moved Cluster 02 and mod-added Cluster 03)
        assert.equal(universe.clusters.length, 3);
        const c2 = universe.clusters.find((c) => c.id === 'cluster_02_macro');
        assert.ok(c2);
        assert.equal(c2.x, 16_000_000);
        assert.equal(c2.y, 8_660_254); // projected -z
        assert.deepEqual(c2.sectorIds, [
          'cluster_02_sector001_macro',
          'cluster_02_sector002_macro',
        ]);

        // Sectors
        assert.equal(universe.sectors.length, 4);
        const argonPrime = universe.sectors.find((s) => s.id === 'cluster_01_sector001_macro');
        assert.ok(argonPrime);
        assert.equal(argonPrime.name, 'Argon Prime');
        assert.equal(argonPrime.ownerFactionId, 'argon');
        assert.equal(argonPrime.ownerSource, 'mapdefaults');
        assert.equal(argonPrime.sunlight, 150);
        // Box 10km x 10km x 10km = 1000 km³; ore density 2.5 -> 2500, silicon density 1.0 -> 1000
        assert.equal(argonPrime.resources.ore, 2500);
        assert.equal(argonPrime.resources.silicon, 1000);
        assert.equal(argonPrime.resources.ice, 0);

        const ge1 = universe.sectors.find((s) => s.id === 'cluster_02_sector001_macro');
        assert.ok(ge1);
        assert.equal(ge1.name, 'Grand Exchange I');
        assert.equal(ge1.ownerFactionId, 'teladi');
        assert.equal(ge1.ownerSource, 'god');
        assert.equal(ge1.sunlight, 80); // inherited from cluster_02_macro
        assert.equal(ge1.offsetX, -500_000);
        assert.equal(ge1.offsetY, -200_000);

        const ge3 = universe.sectors.find((s) => s.id === 'cluster_02_sector002_macro');
        assert.ok(ge3);
        assert.equal(ge3.ownerFactionId, null);
        assert.equal(ge3.ownerSource, 'none');

        const frontier = universe.sectors.find((s) => s.id === 'cluster_03_sector001_macro');
        assert.ok(frontier);
        assert.equal(frontier.name, 'Frontier Reach');
        assert.equal(frontier.sunlight, 225);

        // Connections: JumpGate active, Accelerator inactive, Superhighway intra-cluster, Mod JumpGate
        assert.equal(universe.connections.length, 4);

        const activeGate = universe.connections.find(
          (c) =>
            c.type === 'jumpgate' &&
            c.fromSectorId === 'cluster_01_sector001_macro' &&
            c.toSectorId === 'cluster_02_sector001_macro',
        );
        assert.ok(activeGate);
        assert.equal(activeGate.initiallyActive, true);
        assert.equal(activeGate.intraCluster, false);

        const inactiveAccel = universe.connections.find((c) => c.type === 'accelerator');
        assert.ok(inactiveAccel);
        assert.equal(inactiveAccel.initiallyActive, false);

        const intraShw = universe.connections.find((c) => c.type === 'superhighway');
        assert.ok(intraShw);
        assert.equal(intraShw.intraCluster, true);

        const modGate = universe.connections.find(
          (c) =>
            c.fromSectorId === 'cluster_01_sector001_macro' &&
            c.toSectorId === 'cluster_03_sector001_macro',
        );
        assert.ok(modGate);

        // Hex metrics
        assert.equal(universe.hexMetrics.clusterSpacing, 15_000_000);
        assert.ok(universe.hexMetrics.hexRadius > 8_600_000);
      } finally {
        await vfs.close();
      }
    });
  });

  it('supports X4 9.00 resourceareas, god.xml zone locations, gamestart filtering, and <state active="false"/> gates', async () => {
    await withTempDir(async (root) => {
      const installDir = path.join(root, 'x4-900');

      await writeCatalog(installDir, '01', {
        't/0001-l044.xml': `<?xml version="1.0" encoding="utf-8"?>
<language id="44">
  <page id="20004">
    <t id="10011">Grand Exchange I</t>
    <t id="60011">Black Hole Sun IV</t>
  </page>
  <page id="20203">
    <t id="101">Argon Federation</t>
    <t id="102">ARG</t>
    <t id="201">Teladi Company</t>
    <t id="202">TEL</t>
  </page>
</language>`,

        'index/macros.xml': `<?xml version="1.0" encoding="utf-8"?>
<index>
  <entry name="xu_ep2_universe_macro" value="maps\\xu_ep2_universe\\galaxy" />
  <entry name="cluster_01_macro" value="maps\\xu_ep2_universe\\clusters" />
  <entry name="cluster_06_macro" value="maps\\xu_ep2_universe\\clusters" />
  <entry name="cluster_01_sector001_macro" value="maps\\xu_ep2_universe\\sectors" />
  <entry name="cluster_06_sector001_macro" value="maps\\xu_ep2_universe\\sectors" />
  <entry name="zone001_cluster_01_sector001_macro" value="maps\\xu_ep2_universe\\zones" />
  <entry name="zone001_cluster_06_sector001_macro" value="maps\\xu_ep2_universe\\zones" />
</index>`,

        'libraries/colors.xml': `<?xml version="1.0" encoding="utf-8"?>
<colors>
  <color id="argon_blue" r="30" g="144" b="255" a="255" />
  <color id="teladi_yellow" r="245" g="200" b="50" a="255" />
</colors>`,

        'libraries/factions.xml': `<?xml version="1.0" encoding="utf-8"?>
<factions>
  <faction id="argon" name="{20203,101}" shortname="{20203,102}"><color ref="argon_blue" /></faction>
  <faction id="teladi" name="{20203,201}" shortname="{20203,202}"><color ref="teladi_yellow" /></faction>
</factions>`,

        'maps/xu_ep2_universe/galaxy.xml': `<?xml version="1.0" encoding="utf-8"?>
<macros>
  <macro name="xu_ep2_universe_macro" class="galaxy">
    <connections>
      <connection name="Cluster_01_connection" ref="clusters">
        <offset><position x="0" y="0" z="0" /></offset>
        <macro ref="cluster_01_macro" connection="galaxy" />
      </connection>
      <connection name="Cluster_06_connection" ref="clusters">
        <offset><position x="15000000" y="0" z="0" /></offset>
        <macro ref="cluster_06_macro" connection="galaxy" />
      </connection>
      <connection name="Gate_01_06" ref="destination" path="../Cluster_01_connection/Cluster_01_Sector001_connection/Zone001_C01_conn/conn_gate_inactive">
        <macro path="../Cluster_06_connection/Cluster_06_Sector001_connection/Zone001_C06_conn/conn_gate_active" connection="destination" />
      </connection>
    </connections>
  </macro>
</macros>`,

        'maps/xu_ep2_universe/clusters.xml': `<?xml version="1.0" encoding="utf-8"?>
<macros>
  <macro name="cluster_01_macro" class="cluster">
    <connections>
      <connection name="Cluster_01_Sector001_connection" ref="sectors">
        <offset><position x="0" y="0" z="0" /></offset>
        <macro ref="cluster_01_sector001_macro" connection="cluster" />
      </connection>
    </connections>
  </macro>
  <macro name="cluster_06_macro" class="cluster">
    <connections>
      <connection name="Cluster_06_Sector001_connection" ref="sectors">
        <offset><position x="0" y="0" z="0" /></offset>
        <macro ref="cluster_06_sector001_macro" connection="cluster" />
      </connection>
    </connections>
  </macro>
</macros>`,

        'maps/xu_ep2_universe/sectors.xml': `<?xml version="1.0" encoding="utf-8"?>
<macros>
  <macro name="cluster_01_sector001_macro" class="sector">
    <connections>
      <connection name="Zone001_C01_conn" ref="zones">
        <macro ref="zone001_cluster_01_sector001_macro" connection="sector" />
      </connection>
    </connections>
  </macro>
  <macro name="cluster_06_sector001_macro" class="sector">
    <connections>
      <connection name="Zone001_C06_conn" ref="zones">
        <macro ref="zone001_cluster_06_sector001_macro" connection="sector" />
      </connection>
    </connections>
  </macro>
</macros>`,

        'maps/xu_ep2_universe/zones.xml': `<?xml version="1.0" encoding="utf-8"?>
<macros>
  <macro name="zone001_cluster_01_sector001_macro" class="zone">
    <connections>
      <connection name="conn_gate_inactive" ref="gates">
        <macro ref="props_gates_anc_gate_anim_macro" connection="space">
          <properties>
            <state active="false" />
          </properties>
        </macro>
      </connection>
    </connections>
  </macro>
  <macro name="zone001_cluster_06_sector001_macro" class="zone">
    <connections>
      <connection name="conn_gate_active" ref="gates">
        <macro ref="props_gates_anc_gate_anim_macro" connection="space" />
      </connection>
    </connections>
  </macro>
</macros>`,

        'libraries/mapdefaults.xml': `<?xml version="1.0" encoding="utf-8"?>
<defaults>
  <dataset macro="Cluster_01_Sector001_macro">
    <properties>
      <identification name="{20004,10011}" />
      <resourceareas>
        <resourcearea amount="3" ref="sphere_large_hydrogen_high_slow" />
        <resourcearea amount="2" ref="sphere_small_ore_low_fast" />
      </resourceareas>
      <area sunlight="1.23" />
    </properties>
  </dataset>
  <dataset macro="Cluster_06_Sector001_macro">
    <properties>
      <identification name="{20004,60011}" />
      <area sunlight="1.16" />
    </properties>
  </dataset>
</defaults>`,

        'libraries/regionyields.xml': `<?xml version="1.0" encoding="utf-8"?>
<regionyields>
  <yields>
    <yield id="low">
      <ware id="ore" yield="250000" />
    </yield>
    <yield id="high">
      <ware id="hydrogen" yield="5000000" />
    </yield>
  </yields>
</regionyields>`,

        'libraries/god.xml': `<?xml version="1.0" encoding="utf-8"?>
<god>
  <stations>
    <station id="x4ep1_gamestart_scientist_hq" owner="player" type="headquarters">
      <quotas><quota galaxy="1" zone="1" gamestart="x4ep1_gamestart_scientist" /></quotas>
      <location class="sector" macro="cluster_01_sector001_macro" />
    </station>
    <station id="tel_defence_cluster_01_sector001" owner="teladi" type="factory">
      <quotas><quota galaxy="1" zone="1" /></quotas>
      <location class="zone" macro="zone001_cluster_01_sector001_macro" />
      <station><select faction="teladi" tags="[defence]" /></station>
    </station>
    <station id="arg_defence_cluster_06_sector001" owner="argon" type="factory">
      <quotas><quota galaxy="1" zone="1" /></quotas>
      <location class="zone" macro="zone001_cluster_06_sector001_macro" />
      <station><select faction="argon" tags="[defence]" /></station>
    </station>
  </stations>
</god>`,
      });

      const vfs = await createX4VirtualFileSystem({ x4InstallPath: installDir });
      try {
        const universe = await indexStaticUniverse(vfs);
        StaticUniverseSchema.parse(universe);

        const ge1 = universe.sectors.find((s) => s.id === 'cluster_01_sector001_macro');
        assert.ok(ge1);
        assert.equal(ge1.ownerFactionId, 'teladi');
        assert.equal(ge1.ownerSource, 'god');
        assert.equal(ge1.resources.hydrogen, 15_000_000);
        assert.equal(ge1.resources.ore, 500_000);

        const bhs = universe.sectors.find((s) => s.id === 'cluster_06_sector001_macro');
        assert.ok(bhs);
        assert.equal(bhs.ownerFactionId, 'argon');

        assert.equal(universe.connections.length, 1);
        assert.equal(universe.connections[0]?.initiallyActive, false);
      } finally {
        await vfs.close();
      }
    });
  });
});
