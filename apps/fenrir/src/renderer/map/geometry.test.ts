import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  STATIC_UNIVERSE_SCHEMA_VERSION,
  createEmptySectorResources,
  type StaticUniverse,
} from '../../shared/universe.js';
import {
  buildGalaxyMapLayout,
  computeFitCamera,
  computeFocusSectorCamera,
  getFlatTopHexVertices,
  hitTestSector,
  pointInFlatTopHex,
  screenToWorld,
  worldToScreen,
  zoomCameraAtPoint,
} from './geometry.js';

function createSampleUniverse(): StaticUniverse {
  const spacing = 15_000_000;
  const hexRadius = spacing / Math.sqrt(3);

  return {
    schemaVersion: STATIC_UNIVERSE_SCHEMA_VERSION,
    generatedAt: '2027-01-01T00:00:00.000Z',
    galaxyMacro: 'xu_ep2_universe_macro',
    extensions: [],
    hexMetrics: {
      clusterSpacing: spacing,
      hexRadius,
      bounds: {
        minX: -hexRadius,
        maxX: spacing + hexRadius,
        minY: -hexRadius,
        maxY: spacing + hexRadius,
      },
    },
    factions: [],
    clusters: [
      {
        id: 'cluster_single',
        name: 'Argon Prime',
        x: 0,
        y: 0,
        sectorIds: ['sector_argon_prime'],
      },
      {
        id: 'cluster_multi',
        name: 'Grand Exchange',
        x: spacing,
        y: 0,
        sectorIds: ['sector_ge_1', 'sector_ge_3', 'sector_ge_4'],
      },
    ],
    sectors: [
      {
        id: 'sector_argon_prime',
        clusterId: 'cluster_single',
        name: 'Argon Prime',
        offsetX: 0,
        offsetY: 0,
        ownerFactionId: 'argon',
        ownerSource: 'mapdefaults',
        sunlight: 100,
        resources: createEmptySectorResources(),
      },
      {
        id: 'sector_ge_1',
        clusterId: 'cluster_multi',
        name: 'Grand Exchange I',
        offsetX: -100_000,
        offsetY: -50_000,
        ownerFactionId: 'teladi',
        ownerSource: 'mapdefaults',
        sunlight: 120,
        resources: createEmptySectorResources(),
      },
      {
        id: 'sector_ge_3',
        clusterId: 'cluster_multi',
        name: 'Grand Exchange III',
        offsetX: 100_000,
        offsetY: -50_000,
        ownerFactionId: 'teladi',
        ownerSource: 'mapdefaults',
        sunlight: 120,
        resources: createEmptySectorResources(),
      },
      {
        id: 'sector_ge_4',
        clusterId: 'cluster_multi',
        name: 'Grand Exchange IV',
        offsetX: 0,
        offsetY: 100_000,
        ownerFactionId: 'teladi',
        ownerSource: 'mapdefaults',
        sunlight: 120,
        resources: createEmptySectorResources(),
      },
    ],
    connections: [],
    warnings: [],
  };
}

describe('map/geometry', () => {
  it('generates 6 vertices for a flat-top hexagon and hit-tests accurately', () => {
    const r = 100;
    const verts = getFlatTopHexVertices(0, 0, r);
    assert.equal(verts.length, 6);
    assert.ok(Math.abs(verts[0]!.x - 100) < 1e-6);
    assert.ok(Math.abs(verts[0]!.y) < 1e-6);

    // Center & inner points are inside
    assert.equal(pointInFlatTopHex(0, 0, 0, 0, r), true);
    assert.equal(pointInFlatTopHex(99, 0, 0, 0, r), true);
    assert.equal(pointInFlatTopHex(0, 86, 0, 0, r), true);

    // Outside corner bounding box but outside sloped hex edge
    assert.equal(pointInFlatTopHex(95, 80, 0, 0, r), false);
    assert.equal(pointInFlatTopHex(101, 0, 0, 0, r), false);
    assert.equal(pointInFlatTopHex(0, 88, 0, 0, r), false);
  });

  it('builds single-sector and non-overlapping multi-sector sub-hex layouts', () => {
    const universe = createSampleUniverse();
    const layout = buildGalaxyMapLayout(universe);

    assert.equal(layout.clusters.length, 2);
    assert.equal(layout.sectors.length, 4);

    const argon = layout.sectorById.get('sector_argon_prime')!;
    assert.equal(argon.isSubSector, false);
    assert.equal(argon.x, 0);
    assert.equal(argon.y, 0);

    const multiCluster = layout.clusterById.get('cluster_multi')!;
    assert.equal(multiCluster.isMultiSector, true);

    const subSectors = ['sector_ge_1', 'sector_ge_3', 'sector_ge_4'].map(
      (id) => layout.sectorById.get(id)!,
    );

    // All sub-sectors must be inside the parent cluster hex and not overlap each other
    for (const sub of subSectors) {
      assert.equal(sub.isSubSector, true);
      assert.ok(sub.radius < multiCluster.radius * 0.5);
      for (const v of sub.vertices) {
        assert.equal(
          pointInFlatTopHex(v.x, v.y, multiCluster.x, multiCluster.y, multiCluster.radius * 1.02),
          true,
          `Sub-sector ${sub.id} vertex must remain inside parent cluster hex`,
        );
      }
    }

    for (let i = 0; i < subSectors.length; i++) {
      for (let j = i + 1; j < subSectors.length; j++) {
        const a = subSectors[i]!;
        const b = subSectors[j]!;
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        assert.ok(
          dist > a.radius + b.radius,
          `Sub-sectors ${a.id} and ${b.id} must not overlap`,
        );
      }
    }

    // Hit-testing each sub-sector center returns that exact sub-sector
    for (const sub of subSectors) {
      const hit = hitTestSector(layout, sub.x, sub.y);
      assert.equal(hit?.id, sub.id);
    }

    // Hit-testing far away returns null
    assert.equal(hitTestSector(layout, -99_000_000, -99_000_000), null);
  });

  it('converts world/screen coordinates and keeps cursor point fixed when zooming', () => {
    const universe = createSampleUniverse();
    const layout = buildGalaxyMapLayout(universe);
    const cam = computeFitCamera(layout.bounds, 1000, 700, 40);

    const screenPt = { x: 320, y: 240 };
    const worldBefore = screenToWorld(screenPt.x, screenPt.y, cam, 1000, 700);
    const roundTrip = worldToScreen(worldBefore.x, worldBefore.y, cam, 1000, 700);
    assert.ok(Math.abs(roundTrip.x - screenPt.x) < 1e-6);
    assert.ok(Math.abs(roundTrip.y - screenPt.y) < 1e-6);

    const zoomed = zoomCameraAtPoint(
      cam,
      screenPt.x,
      screenPt.y,
      1000,
      700,
      1.5,
      cam.scale * 0.2,
      cam.scale * 10,
    );
    assert.ok(zoomed.scale > cam.scale);

    const worldAfter = screenToWorld(screenPt.x, screenPt.y, zoomed, 1000, 700);
    assert.ok(Math.abs(worldAfter.x - worldBefore.x) < 1e-3);
    assert.ok(Math.abs(worldAfter.y - worldBefore.y) < 1e-3);

    const target = layout.sectorById.get('sector_ge_1')!;
    const focused = computeFocusSectorCamera(
      cam,
      target,
      layout.hexRadius,
      cam.scale * 0.2,
      cam.scale * 20,
    );
    assert.equal(focused.x, target.x);
    assert.equal(focused.y, target.y);
    assert.ok(focused.scale >= cam.scale);
  });
});
