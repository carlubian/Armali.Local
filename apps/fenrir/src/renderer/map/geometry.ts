import type {
  ClusterDefinition,
  HexBoundsSchema,
  SectorDefinition,
  StaticUniverse,
} from '../../shared/universe.js';
import type { z } from 'zod';

export type HexBounds = z.infer<typeof HexBoundsSchema>;

export interface Point2D {
  x: number;
  y: number;
}

export interface CameraState {
  /** World X coordinate at the center of the viewport */
  x: number;
  /** World Y coordinate at the center of the viewport */
  y: number;
  /** CSS pixels per world unit */
  scale: number;
}

export interface ClusterLayout {
  id: string;
  cluster: ClusterDefinition;
  x: number;
  y: number;
  radius: number;
  isMultiSector: boolean;
  vertices: Point2D[];
}

export interface SectorLayout {
  id: string;
  sector: SectorDefinition;
  cluster: ClusterDefinition;
  x: number;
  y: number;
  radius: number;
  isSubSector: boolean;
  vertices: Point2D[];
}

export interface GalaxyMapLayout {
  clusters: ClusterLayout[];
  sectors: SectorLayout[];
  clusterById: Map<string, ClusterLayout>;
  sectorById: Map<string, SectorLayout>;
  bounds: HexBounds;
  hexRadius: number;
  clusterSpacing: number;
}

const SQRT3 = Math.sqrt(3);
const HEX_ANGLES = [0, 1, 2, 3, 4, 5].map((i) => (Math.PI / 3) * i);

/**
 * Generates the 6 vertices of a flat-top hexagon centered at (cx, cy).
 */
export function getFlatTopHexVertices(cx: number, cy: number, radius: number): Point2D[] {
  return HEX_ANGLES.map((angle) => ({
    x: cx + radius * Math.cos(angle),
    y: cy + radius * Math.sin(angle),
  }));
}

/**
 * Exact O(1) point-in-polygon check for a flat-top regular hexagon.
 */
export function pointInFlatTopHex(
  px: number,
  py: number,
  cx: number,
  cy: number,
  radius: number,
): boolean {
  if (radius <= 0) return false;
  const dx = Math.abs(px - cx);
  const dy = Math.abs(py - cy);
  if (dx > radius) return false;
  if (dy > (SQRT3 / 2) * radius) return false;
  return SQRT3 * dx + dy <= SQRT3 * radius;
}

/**
 * Computes the complete 2D flat-top hexagonal layout for all clusters and sectors.
 */
export function buildGalaxyMapLayout(universe: StaticUniverse): GalaxyMapLayout {
  const { hexRadius, clusterSpacing } = universe.hexMetrics;
  const outerRadius = hexRadius * 0.94;

  const sectorsByCluster = new Map<string, SectorDefinition[]>();
  const seenSectorIds = new Set<string>();
  for (const sector of universe.sectors) {
    if (seenSectorIds.has(sector.id)) continue;
    seenSectorIds.add(sector.id);
    let list = sectorsByCluster.get(sector.clusterId);
    if (!list) {
      list = [];
      sectorsByCluster.set(sector.clusterId, list);
    }
    list.push(sector);
  }

  const clusters: ClusterLayout[] = [];
  const sectors: SectorLayout[] = [];
  const clusterById = new Map<string, ClusterLayout>();
  const sectorById = new Map<string, SectorLayout>();

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const cluster of universe.clusters) {
    if (clusterById.has(cluster.id)) continue;
    const clusterSectors = sectorsByCluster.get(cluster.id) ?? [];
    const isMultiSector = clusterSectors.length > 1;

    const clusterLayout: ClusterLayout = {
      id: cluster.id,
      cluster,
      x: cluster.x,
      y: cluster.y,
      radius: outerRadius,
      isMultiSector,
      vertices: getFlatTopHexVertices(cluster.x, cluster.y, outerRadius),
    };
    clusters.push(clusterLayout);
    clusterById.set(cluster.id, clusterLayout);

    minX = Math.min(minX, cluster.x - outerRadius);
    maxX = Math.max(maxX, cluster.x + outerRadius);
    minY = Math.min(minY, cluster.y - outerRadius);
    maxY = Math.max(maxY, cluster.y + outerRadius);

    if (clusterSectors.length === 0) {
      continue;
    }

    if (clusterSectors.length === 1) {
      const sector = clusterSectors[0]!;
      const layout: SectorLayout = {
        id: sector.id,
        sector,
        cluster,
        x: cluster.x,
        y: cluster.y,
        radius: outerRadius,
        isSubSector: false,
        vertices: clusterLayout.vertices,
      };
      sectors.push(layout);
      sectorById.set(sector.id, layout);
      continue;
    }

    // Multi-sector cluster: snap sub-hexagons into clean canonical symmetric slots
    // while preserving the closest directional arrangement to X4's real offsets.
    const { placedOffsets, subRadius } = computeCanonicalSubSectorLayout(
      clusterSectors,
      outerRadius,
    );

    for (let i = 0; i < clusterSectors.length; i++) {
      const sector = clusterSectors[i]!;
      const offset = placedOffsets[i]!;
      const sx = cluster.x + offset.x;
      const sy = cluster.y + offset.y;
      const layout: SectorLayout = {
        id: sector.id,
        sector,
        cluster,
        x: sx,
        y: sy,
        radius: subRadius,
        isSubSector: true,
        vertices: getFlatTopHexVertices(sx, sy, subRadius),
      };
      sectors.push(layout);
      sectorById.set(sector.id, layout);
    }
  }

  const bounds: HexBounds =
    Number.isFinite(minX) && Number.isFinite(maxX)
      ? { minX, maxX, minY, maxY }
      : universe.hexMetrics.bounds;

  return {
    clusters,
    sectors,
    clusterById,
    sectorById,
    bounds,
    hexRadius,
    clusterSpacing,
  };
}

interface CanonicalSlotSet {
  slots: Point2D[];
  subRadius: number;
}

function generatePermutations(n: number): number[][] {
  const result: number[][] = [];
  const arr = Array.from({ length: n }, (_, i) => i);

  function permute(start: number): void {
    if (start === n) {
      result.push(arr.slice());
      return;
    }
    for (let i = start; i < n; i++) {
      const tmp = arr[start]!;
      arr[start] = arr[i]!;
      arr[i] = tmp;
      permute(start + 1);
      arr[i] = arr[start]!;
      arr[start] = tmp;
    }
  }

  permute(0);
  return result;
}

function ringSlots(anglesDeg: number[], dist: number): Point2D[] {
  return anglesDeg.map((deg) => {
    const rad = (deg * Math.PI) / 180;
    return { x: Math.cos(rad) * dist, y: Math.sin(rad) * dist };
  });
}

function computeCanonicalSubSectorLayout(
  clusterSectors: SectorDefinition[],
  outerRadius: number,
): { placedOffsets: Point2D[]; subRadius: number } {
  const count = clusterSectors.length;
  let avgX = 0;
  let avgY = 0;
  for (const s of clusterSectors) {
    avgX += s.offsetX;
    avgY += s.offsetY;
  }
  avgX /= count;
  avgY /= count;

  // Normalized direction vectors from the cluster's sector centroid
  const rawDirs: Point2D[] = clusterSectors.map((s) => {
    const dx = s.offsetX - avgX;
    const dy = s.offsetY - avgY;
    const len = Math.hypot(dx, dy);
    return len > 1e-3 ? { x: dx / len, y: dy / len } : { x: 0, y: 0 };
  });

  let candidates: CanonicalSlotSet[] = [];

  if (count === 2) {
    const dHoriz = outerRadius * 0.43;
    const dVert = outerRadius * 0.41;
    candidates = [
      { slots: ringSlots([180, 0], dHoriz), subRadius: outerRadius * 0.39 },
      { slots: ringSlots([-120, 60], dHoriz), subRadius: outerRadius * 0.39 },
      { slots: ringSlots([-60, 120], dHoriz), subRadius: outerRadius * 0.39 },
      { slots: ringSlots([-90, 90], dVert), subRadius: outerRadius * 0.38 },
    ];
  } else if (count === 3) {
    // 4 equilateral triangle orientations (including the iconic Ganymede/Europa/Io layout)
    const d = outerRadius * 0.44;
    const r = outerRadius * 0.36;
    candidates = [
      { slots: ringSlots([0, 120, 240], d), subRadius: r },
      { slots: ringSlots([180, 60, 300], d), subRadius: r },
      { slots: ringSlots([-90, 30, 150], d), subRadius: r },
      { slots: ringSlots([90, -30, -150], d), subRadius: r },
    ];
  } else if (count === 4) {
    const d = outerRadius * 0.46;
    const r = outerRadius * 0.295;
    candidates = [
      { slots: ringSlots([-135, -45, 45, 135], d), subRadius: r },
      { slots: ringSlots([0, 90, 180, 270], d), subRadius: r },
    ];
  }

  if (candidates.length > 0) {
    const perms = generatePermutations(count);
    let bestScore = Number.NEGATIVE_INFINITY;
    let bestCandidate = candidates[0]!;
    let bestPerm = perms[0]!;

    for (const candidate of candidates) {
      const unitSlots = candidate.slots.map((s) => {
        const len = Math.hypot(s.x, s.y) || 1;
        return { x: s.x / len, y: s.y / len };
      });

      for (const perm of perms) {
        let score = 0;
        for (let i = 0; i < count; i++) {
          const dir = rawDirs[i]!;
          const slotUnit = unitSlots[perm[i]!]!;
          score += dir.x * slotUnit.x + dir.y * slotUnit.y;
        }
        if (score > bestScore + 1e-9) {
          bestScore = score;
          bestCandidate = candidate;
          bestPerm = perm;
        }
      }
    }

    const placedOffsets = bestPerm.map((slotIdx) => bestCandidate.slots[slotIdx]!);
    return { placedOffsets, subRadius: bestCandidate.subRadius };
  }

  // Fallback for 5+ sectors: sort by angle and place on a clean regular ring
  const indexed = rawDirs.map((d, idx) => ({
    idx,
    angle: d.x === 0 && d.y === 0 ? (2 * Math.PI * idx) / count : Math.atan2(d.y, d.x),
  }));
  indexed.sort((a, b) => a.angle - b.angle);

  const ringDist = outerRadius * 0.52;
  const chord = 2 * ringDist * Math.sin(Math.PI / count);
  const subRadius = Math.max(
    outerRadius * 0.14,
    Math.min(chord * 0.44, outerRadius * 0.86 - ringDist),
  );
  const placedOffsets: Point2D[] = new Array<Point2D>(count);
  for (let rank = 0; rank < count; rank++) {
    const item = indexed[rank]!;
    const angle = -Math.PI / 2 + (2 * Math.PI * rank) / count;
    placedOffsets[item.idx] = {
      x: Math.cos(angle) * ringDist,
      y: Math.sin(angle) * ringDist,
    };
  }
  return { placedOffsets, subRadius };
}

/**
 * Hit-tests all sectors in world coordinates using exact flat-top hex geometry.
 */
export function hitTestSector(
  layout: GalaxyMapLayout,
  worldX: number,
  worldY: number,
): SectorLayout | null {
  for (let i = layout.sectors.length - 1; i >= 0; i--) {
    const sector = layout.sectors[i]!;
    if (pointInFlatTopHex(worldX, worldY, sector.x, sector.y, sector.radius)) {
      return sector;
    }
  }
  return null;
}

export function worldToScreen(
  worldX: number,
  worldY: number,
  camera: CameraState,
  viewportWidth: number,
  viewportHeight: number,
): Point2D {
  return {
    x: (worldX - camera.x) * camera.scale + viewportWidth / 2,
    y: (worldY - camera.y) * camera.scale + viewportHeight / 2,
  };
}

export function screenToWorld(
  screenX: number,
  screenY: number,
  camera: CameraState,
  viewportWidth: number,
  viewportHeight: number,
): Point2D {
  return {
    x: (screenX - viewportWidth / 2) / camera.scale + camera.x,
    y: (screenY - viewportHeight / 2) / camera.scale + camera.y,
  };
}

/**
 * Computes a camera that fits the given world bounds cleanly inside the viewport.
 */
export function computeFitCamera(
  bounds: HexBounds,
  viewportWidth: number,
  viewportHeight: number,
  paddingPx = 48,
): CameraState {
  const safeW = Math.max(1, viewportWidth - paddingPx * 2);
  const safeH = Math.max(1, viewportHeight - paddingPx * 2);
  const worldW = Math.max(1, bounds.maxX - bounds.minX);
  const worldH = Math.max(1, bounds.maxY - bounds.minY);
  const scale = Math.min(safeW / worldW, safeH / worldH);

  return {
    x: (bounds.minX + bounds.maxX) / 2,
    y: (bounds.minY + bounds.maxY) / 2,
    scale,
  };
}

/**
 * Computes a new camera zoomed by `zoomFactor` while keeping the world point under
 * `(screenX, screenY)` fixed on screen.
 */
export function zoomCameraAtPoint(
  camera: CameraState,
  screenX: number,
  screenY: number,
  viewportWidth: number,
  viewportHeight: number,
  zoomFactor: number,
  minScale: number,
  maxScale: number,
): CameraState {
  const nextScale = Math.min(maxScale, Math.max(minScale, camera.scale * zoomFactor));
  if (Math.abs(nextScale - camera.scale) < 1e-12) {
    return camera;
  }

  const worldBefore = screenToWorld(screenX, screenY, camera, viewportWidth, viewportHeight);
  const nextX = worldBefore.x - (screenX - viewportWidth / 2) / nextScale;
  const nextY = worldBefore.y - (screenY - viewportHeight / 2) / nextScale;

  return {
    x: nextX,
    y: nextY,
    scale: nextScale,
  };
}

/**
 * Computes a camera centered on a specific sector, zooming in to a comfortable
 * inspection scale if currently zoomed too far out.
 */
export function computeFocusSectorCamera(
  currentCamera: CameraState,
  sector: SectorLayout,
  hexRadius: number,
  minScale: number,
  maxScale: number,
): CameraState {
  const desiredHexPx = 56;
  const desiredScale = Math.min(maxScale, Math.max(minScale, desiredHexPx / Math.max(1, hexRadius)));
  const scale = Math.max(currentCamera.scale, desiredScale);
  return {
    x: sector.x,
    y: sector.y,
    scale,
  };
}
