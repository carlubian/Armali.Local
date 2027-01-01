import type { Element } from '@xmldom/xmldom';
import {
  RESOURCE_WARE_IDS,
  createEmptySectorResources,
  type ResourceWareId,
  type SectorResources,
} from '../../shared/universe.js';
import type { X4VfsWarning } from '../../shared/vfs.js';
import type { X4VirtualFileSystem } from './vfs.js';
import {
  findFirstChildByTag,
  getAllElementsByTag,
  getAttr,
  getChildElementsByTag,
  getNumberAttr,
} from './xml-utils.js';

const VALID_WARES = new Set<string>(RESOURCE_WARE_IDS);

const FALLBACK_YIELD_DENSITIES: Record<string, number> = {
  lowest: 0.005,
  verylow: 0.02,
  low: 0.1,
  medlow: 0.3,
  medium: 0.5,
  medhigh: 1.0,
  high: 2.0,
  veryhigh: 5.0,
  highest: 10.0,
};

export interface RegionResourceCatalog {
  getRegionResources(regionRef: string): Partial<Record<ResourceWareId, number>> | null;
  regionCount(): number;
}

function estimateBoundaryVolumeKm3(regionEl: Element): number {
  const boundaryEl = findFirstChildByTag(regionEl, 'boundary');
  if (!boundaryEl) {
    return 1000; // Default 1000 km³ when no explicit boundary is provided
  }

  const boundaryClass = (getAttr(boundaryEl, 'class') ?? '').toLowerCase();
  const sizeEl = findFirstChildByTag(boundaryEl, 'size');
  if (!sizeEl) {
    return 1000;
  }

  const r = getNumberAttr(sizeEl, 'r', 0);
  const linear = getNumberAttr(sizeEl, 'linear', 0);
  const x = getNumberAttr(sizeEl, 'x', 0);
  const y = getNumberAttr(sizeEl, 'y', 0);
  const z = getNumberAttr(sizeEl, 'z', 0);

  let volumeM3 = 0;

  if (boundaryClass === 'cylinder') {
    const height = linear > 0 ? linear : r * 2;
    volumeM3 = Math.PI * r * r * height;
  } else if (boundaryClass === 'sphere') {
    volumeM3 = (4 / 3) * Math.PI * r * r * r;
  } else if (boundaryClass === 'box') {
    volumeM3 = x * y * z;
  } else if (boundaryClass === 'splinetube') {
    // Approximate spline tube length using spline positions if present
    const splinePositions = getChildElementsByTag(boundaryEl, 'splineposition');
    let length = 0;
    for (let i = 1; i < splinePositions.length; i++) {
      const prev = splinePositions[i - 1]!;
      const curr = splinePositions[i]!;
      const dx = getNumberAttr(curr, 'x', 0) - getNumberAttr(prev, 'x', 0);
      const dy = getNumberAttr(curr, 'y', 0) - getNumberAttr(prev, 'y', 0);
      const dz = getNumberAttr(curr, 'z', 0) - getNumberAttr(prev, 'z', 0);
      length += Math.hypot(dx, dy, dz);
    }
    if (length <= 0) {
      length = Math.max(linear, r * 4, 20_000);
    }
    volumeM3 = Math.PI * r * r * length;
  } else if (r > 0) {
    volumeM3 = (4 / 3) * Math.PI * r * r * r;
  }

  if (volumeM3 <= 0) {
    return 1000;
  }

  // Convert cubic meters to cubic kilometers (1 km³ = 1e9 m³)
  return Math.max(1, volumeM3 / 1e9);
}

/**
 * Loads `libraries/regionyields.xml` and `libraries/region_definitions.xml` to
 * compute aggregated resource quantities per region definition.
 */
export async function loadX4RegionResources(
  vfs: X4VirtualFileSystem,
): Promise<{ catalog: RegionResourceCatalog; warnings: X4VfsWarning[] }> {
  const warnings: X4VfsWarning[] = [];

  // 1. Parse yield densities: ware -> yieldName -> resourcedensity
  const yieldsByWare = new Map<string, Map<string, number>>();
  const yieldsXml = await vfs.readXml('libraries/regionyields.xml');
  if (yieldsXml) {
    warnings.push(...yieldsXml.warnings);
    for (const resourceEl of getAllElementsByTag(yieldsXml.document, 'resource')) {
      const ware = getAttr(resourceEl, 'ware')?.trim().toLowerCase();
      if (!ware || !VALID_WARES.has(ware)) continue;

      let yieldMap = yieldsByWare.get(ware);
      if (!yieldMap) {
        yieldMap = new Map<string, number>();
        yieldsByWare.set(ware, yieldMap);
      }

      for (const yieldEl of getChildElementsByTag(resourceEl, 'yield')) {
        const name = getAttr(yieldEl, 'name')?.trim().toLowerCase();
        if (!name) continue;
        const density = getNumberAttr(
          yieldEl,
          'resourcedensity',
          getNumberAttr(yieldEl, 'density', 0),
        );
        if (density > 0) {
          yieldMap.set(name, density);
        }
      }
    }
  }

  // 2. Parse region definitions: regionName -> aggregated resources
  const resourcesByRegion = new Map<string, Partial<Record<ResourceWareId, number>>>();
  const defsXml = await vfs.readXml('libraries/region_definitions.xml');
  if (defsXml) {
    warnings.push(...defsXml.warnings);
    for (const regionEl of getAllElementsByTag(defsXml.document, 'region')) {
      const name = getAttr(regionEl, 'name')?.trim().toLowerCase();
      if (!name) continue;

      const resourcesEl = findFirstChildByTag(regionEl, 'resources');
      if (!resourcesEl) continue;

      const volumeKm3 = estimateBoundaryVolumeKm3(regionEl);
      const regionResources: Partial<Record<ResourceWareId, number>> = {};

      for (const resEl of getChildElementsByTag(resourcesEl, 'resource')) {
        const ware = getAttr(resEl, 'ware')?.trim().toLowerCase();
        if (!ware || !VALID_WARES.has(ware)) continue;

        const yieldName = getAttr(resEl, 'yield')?.trim().toLowerCase() ?? 'medium';
        const numericYield = Number(yieldName);
        const density = Number.isFinite(numericYield) && numericYield > 0
          ? numericYield
          : (yieldsByWare.get(ware)?.get(yieldName) ??
            FALLBACK_YIELD_DENSITIES[yieldName] ??
            0.5);

        const amount = Math.max(1, Math.round(volumeKm3 * density));
        const wareId = ware as ResourceWareId;
        regionResources[wareId] = (regionResources[wareId] ?? 0) + amount;
      }

      if (Object.keys(regionResources).length > 0) {
        resourcesByRegion.set(name, regionResources);
      }
    }
  }

  const catalog: RegionResourceCatalog = {
    getRegionResources(regionRef: string) {
      return resourcesByRegion.get(regionRef.trim().toLowerCase()) ?? null;
    },
    regionCount() {
      return resourcesByRegion.size;
    },
  };

  return { catalog, warnings };
}

export function accumulateSectorResources(
  regionRefs: Iterable<string>,
  catalog: RegionResourceCatalog,
): SectorResources {
  const totals = createEmptySectorResources();
  for (const ref of regionRefs) {
    const regionRes = catalog.getRegionResources(ref);
    if (!regionRes) continue;
    for (const ware of RESOURCE_WARE_IDS) {
      const val = regionRes[ware];
      if (val && val > 0) {
        totals[ware] += val;
      }
    }
  }
  return totals;
}
