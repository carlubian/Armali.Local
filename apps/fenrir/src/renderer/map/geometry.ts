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
  for (const sector of universe.sectors) {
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

    // Multi-sector cluster: arrange sub-hexagons inside the parent cluster hex
    const count = clusterSectors.length;
    let avgX = 0;
    let avgY = 0;
    for (const s of clusterSectors) {
      avgX += s.offsetX;
      avgY += s.offsetY;
    }
    avgX /= count;
    avgY /= count;

    const rawOffsets = clusterSectors.map((s) => ({
      dx: s.offsetX - avgX,
      dy: s.offsetY - avgY,
    }));

    let maxRawDist = 0;
    for (const o of rawOffsets) {
      const d = Math.hypot(o.dx, o.dy);
      if (d > maxRawDist) maxRawDist = d;
    }

    const targetSpread = outerRadius * (count <= 3 ? 0.43 : 0.46);
    const placedOffsets: Point2D[] =
      maxRawDist < 1e-3
        ? clusterSectors.map((_, idx) => {
            const angle = -Math.PI / 2 + (2 * Math.PI * idx) / count;
            return {
              x: Math.cos(angle) * targetSpread,
              y: Math.sin(angle) * targetSpread,
            };
          })
        : rawOffsets.map((o) => ({
            x: (o.dx / maxRawDist) * targetSpread,
            y: (o.dy / maxRawDist) * targetSpread,
          }));

    let minPairDist = Number.POSITIVE_INFINITY;
    let maxPlacedDist = 0;
    for (let i = 0; i < placedOffsets.length; i++) {
      const a = placedOffsets[i]!;
      maxPlacedDist = Math.max(maxPlacedDist, Math.hypot(a.x, a.y));
      for (let j = i + 1; j < placedOffsets.length; j++) {
        const b = placedOffsets[j]!;
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        if (dist > 1e-6 && dist < minPairDist) {
          minPairDist = dist;
        }
      }
    }

    const baseCap = count === 2 ? outerRadius * 0.44 : count === 3 ? outerRadius * 0.4 : outerRadius * 0.34;
    const nonOverlapCap = Number.isFinite(minPairDist) ? (minPairDist / 2) * 0.94 : baseCap;
    const containmentCap = Math.max(outerRadius * 0.18, outerRadius * 0.94 - maxPlacedDist);
    const subRadius = Math.max(outerRadius * 0.16, Math.min(baseCap, nonOverlapCap, containmentCap));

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
