import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Icon, IconButton, SearchField } from '@armali/ui';
import type { MapHighlightMode, SaveMapColorMode } from '../../shared/config.js';
import {
  DIPLOMATIC_TIERS,
  DIPLOMATIC_TIER_ORDER,
  classifyDiplomaticStanding,
  formatDiplomacyValue,
  type DiplomaticTierId,
  type SectorDiplomaticStanding,
} from '../../shared/diplomacy.js';
import type { SaveSummary } from '../../shared/saves.js';
import type {
  ConnectionType,
  FactionDefinition,
  SectorConnection,
  StaticUniverse,
} from '../../shared/universe.js';
import {
  buildGalaxyMapLayout,
  computeFitCamera,
  computeFocusSectorCamera,
  hitTestSector,
  screenToWorld,
  worldToScreen,
  zoomCameraAtPoint,
  type CameraState,
  type GalaxyMapLayout,
  type SectorLayout,
} from '../map/geometry.js';
import {
  computeSectorHighlights,
  formatHighlightValue,
  hexToRgba,
  type SectorHighlightMap,
} from '../map/highlights.js';

export interface GalaxyMapCanvasHandle {
  fitGalaxy: () => void;
  focusSector: (sectorId: string) => void;
}

export interface GalaxyMapSaveOverlay {
  save: SaveSummary;
  colorMode: SaveMapColorMode;
  referenceFactionId: string;
}

export interface GalaxyMapCanvasProps {
  universe: StaticUniverse;
  selectedSectorId: string | null;
  onSelectSector: (sectorId: string | null) => void;
  highlightMode: MapHighlightMode;
  differentiateConnectionTypes: boolean;
  showInactiveConnections?: boolean;
  saveOverlay?: GalaxyMapSaveOverlay | null;
}

interface ResolvedSectorVisual {
  ownerFactionId: string | null;
  faction: FactionDefinition | undefined;
  contested: boolean;
  colorHex: string;
  diplomacy: SectorDiplomaticStanding | null;
}

function resolveSectorVisual(
  sectorId: string,
  staticOwnerFactionId: string | null,
  factionById: Map<string, FactionDefinition>,
  saveOverlay: GalaxyMapSaveOverlay | null | undefined,
): ResolvedSectorVisual {
  const saveSector = saveOverlay?.save.sectors[sectorId];
  const ownerFactionId =
    saveSector !== undefined ? saveSector.ownerFactionId : staticOwnerFactionId;
  const contested = saveSector?.contested ?? false;
  const faction = ownerFactionId ? factionById.get(ownerFactionId) : undefined;

  if (saveOverlay && saveOverlay.colorMode === 'diplomacy') {
    const diplomacy = classifyDiplomaticStanding(
      saveOverlay.referenceFactionId,
      ownerFactionId,
      saveOverlay.save,
      factionById,
    );
    return {
      ownerFactionId,
      faction,
      contested,
      colorHex: diplomacy.tier.colorHex,
      diplomacy,
    };
  }

  return {
    ownerFactionId,
    faction,
    contested,
    colorHex: faction?.color.hex ?? NEUTRAL_COLOR_HEX,
    diplomacy: null,
  };
}

const NEUTRAL_COLOR_HEX = '#64748b';

const CONNECTION_STYLES: Record<
  ConnectionType,
  { label: string; color: string; dash: number[]; width: number }
> = {
  jumpgate: {
    label: 'Jump Gate',
    color: '#7dd3fc',
    dash: [],
    width: 1.6,
  },
  accelerator: {
    label: 'Accelerator',
    color: '#fbbf24',
    dash: [6, 4],
    width: 1.6,
  },
  superhighway: {
    label: 'Superhighway',
    color: '#818cf8',
    dash: [],
    width: 2.4,
  },
};

const UNIFORM_CONNECTION_COLOR = '#94a3b8';

function drawHexPath(
  ctx: CanvasRenderingContext2D,
  vertices: { x: number; y: number }[],
  camera: CameraState,
  width: number,
  height: number,
): void {
  if (vertices.length === 0) return;
  ctx.beginPath();
  for (let i = 0; i < vertices.length; i++) {
    const v = vertices[i]!;
    const p = worldToScreen(v.x, v.y, camera, width, height);
    if (i === 0) {
      ctx.moveTo(p.x, p.y);
    } else {
      ctx.lineTo(p.x, p.y);
    }
  }
  ctx.closePath();
}

function wrapLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2,
): string[] {
  if (ctx.measureText(text).width <= maxWidth) {
    return [text];
  }

  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) {
        break;
      }
    }
  }
  if (current) {
    lines.push(current);
  }

  const clamped = lines.slice(0, maxLines);
  // Truncate last line with ellipsis if still too wide
  const lastIdx = clamped.length - 1;
  if (lastIdx >= 0) {
    let last = clamped[lastIdx]!;
    while (last.length > 2 && ctx.measureText(`${last}…`).width > maxWidth) {
      if (ctx.measureText(last).width <= maxWidth) break;
      last = last.slice(0, -1);
    }
    if (last !== clamped[lastIdx]) {
      clamped[lastIdx] = `${last.trimEnd()}…`;
    }
  }

  return clamped;
}

function drawConnectionsLayer(
  ctx: CanvasRenderingContext2D,
  connections: SectorConnection[],
  layout: GalaxyMapLayout,
  camera: CameraState,
  width: number,
  height: number,
  differentiateConnectionTypes: boolean,
  showInactiveConnections: boolean,
  selectedSectorId: string | null,
  hoveredSectorId: string | null,
): void {
  const focusId = selectedSectorId ?? hoveredSectorId;

  for (const conn of connections) {
    if (!conn.initiallyActive && !showInactiveConnections) continue;
    const from = layout.sectorById.get(conn.fromSectorId);
    const to = layout.sectorById.get(conn.toSectorId);
    if (!from || !to) continue;

    const p1 = worldToScreen(from.x, from.y, camera, width, height);
    const p2 = worldToScreen(to.x, to.y, camera, width, height);

    // Quick viewport culling
    const pad = 40;
    if (
      Math.max(p1.x, p2.x) < -pad ||
      Math.min(p1.x, p2.x) > width + pad ||
      Math.max(p1.y, p2.y) < -pad ||
      Math.min(p1.y, p2.y) > height + pad
    ) {
      continue;
    }

    const isHighlighted =
      focusId !== null && (conn.fromSectorId === focusId || conn.toSectorId === focusId);

    const style = CONNECTION_STYLES[conn.type];
    const baseColor = differentiateConnectionTypes ? style.color : UNIFORM_CONNECTION_COLOR;
    const baseWidth = differentiateConnectionTypes ? style.width : 1.5;

    ctx.save();

    if (!conn.initiallyActive) {
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = hexToRgba(baseColor, isHighlighted ? 0.85 : 0.36);
      ctx.lineWidth = isHighlighted ? baseWidth + 0.8 : Math.max(1.1, baseWidth - 0.2);
    } else {
      ctx.setLineDash(differentiateConnectionTypes ? style.dash : []);
      ctx.strokeStyle = hexToRgba(baseColor, isHighlighted ? 0.96 : 0.52);
      ctx.lineWidth = isHighlighted ? baseWidth + 1.1 : baseWidth;
    }

    if (differentiateConnectionTypes && conn.type === 'superhighway' && conn.initiallyActive) {
      // Subtle glow for superhighways
      ctx.shadowColor = hexToRgba(style.color, isHighlighted ? 0.65 : 0.35);
      ctx.shadowBlur = isHighlighted ? 8 : 4;
    }

    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();

    ctx.restore();
  }
}

function drawGalaxyCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  layout: GalaxyMapLayout,
  universe: StaticUniverse,
  factionById: Map<string, FactionDefinition>,
  highlights: SectorHighlightMap,
  camera: CameraState,
  selectedSectorId: string | null,
  hoveredSectorId: string | null,
  differentiateConnectionTypes: boolean,
  showInactiveConnections: boolean,
  saveOverlay: GalaxyMapSaveOverlay | null | undefined,
): void {
  // 1. Deep space backdrop with radial vignette
  ctx.save();
  const bgGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    Math.min(width, height) * 0.08,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.8,
  );
  bgGrad.addColorStop(0, '#0d1526');
  bgGrad.addColorStop(0.55, '#080e1a');
  bgGrad.addColorStop(1, '#04070e');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle spatial grid dots
  const gridWorldStep = layout.clusterSpacing;
  const gridScreenStep = gridWorldStep * camera.scale;
  if (gridScreenStep >= 24 && gridScreenStep <= 260) {
    const topLeft = screenToWorld(0, 0, camera, width, height);
    const bottomRight = screenToWorld(width, height, camera, width, height);
    const startX = Math.floor(topLeft.x / gridWorldStep) * gridWorldStep;
    const startY = Math.floor(topLeft.y / gridWorldStep) * gridWorldStep;
    ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
    for (let gx = startX; gx <= bottomRight.x; gx += gridWorldStep) {
      for (let gy = startY; gy <= bottomRight.y; gy += gridWorldStep) {
        const sp = worldToScreen(gx, gy, camera, width, height);
        ctx.fillRect(sp.x - 0.75, sp.y - 0.75, 1.5, 1.5);
      }
    }
  }
  ctx.restore();

  // 2. Inter-cluster and intra-cluster connections underneath hex fills
  drawConnectionsLayer(
    ctx,
    universe.connections,
    layout,
    camera,
    width,
    height,
    differentiateConnectionTypes,
    showInactiveConnections,
    selectedSectorId,
    hoveredSectorId,
  );

  const highlightActive = highlights.mode !== 'none';

  // 3. Outer cluster frames for multi-sector clusters
  for (const cluster of layout.clusters) {
    if (!cluster.isMultiSector) continue;
    const center = worldToScreen(cluster.x, cluster.y, camera, width, height);
    const screenR = cluster.radius * camera.scale;
    if (
      center.x + screenR < -10 ||
      center.x - screenR > width + 10 ||
      center.y + screenR < -10 ||
      center.y - screenR > height + 10
    ) {
      continue;
    }

    drawHexPath(ctx, cluster.vertices, camera, width, height);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = Math.max(1, Math.min(2, screenR * 0.03));
    ctx.stroke();
  }

  // 4. Sector hexagons
  for (const sectorLayout of layout.sectors) {
    const center = worldToScreen(sectorLayout.x, sectorLayout.y, camera, width, height);
    const screenR = sectorLayout.radius * camera.scale;
    if (
      center.x + screenR < -10 ||
      center.x - screenR > width + 10 ||
      center.y + screenR < -10 ||
      center.y - screenR > height + 10
    ) {
      continue;
    }

    const visual = resolveSectorVisual(
      sectorLayout.id,
      sectorLayout.sector.ownerFactionId,
      factionById,
      saveOverlay,
    );
    const hasColoredState =
      visual.diplomacy !== null
        ? visual.diplomacy.tier.id !== 'unowned'
        : visual.faction !== undefined;
    const ownerHex = visual.colorHex;
    const isSelected = sectorLayout.id === selectedSectorId;
    const isHovered = sectorLayout.id === hoveredSectorId;

    const intensity = highlightActive ? (highlights.intensities.get(sectorLayout.id) ?? 0) : 0;
    const isDimmed = highlightActive && intensity <= 0;

    drawHexPath(ctx, sectorLayout.vertices, camera, width, height);

    // Base fill: dark space core tinted with faction or diplomacy color (or dimmed when highlight has 0)
    if (highlightActive) {
      if (isDimmed) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
      } else {
        // Blend dark base with highlight intensity fill
        ctx.fillStyle = hexToRgba(highlights.meta.colorHex, 0.14 + intensity * 0.56);
      }
    } else {
      const fillAlpha = hasColoredState
        ? isSelected
          ? 0.42
          : isHovered
            ? 0.34
            : visual.diplomacy
              ? 0.28
              : 0.22
        : isSelected
          ? 0.28
          : 0.14;
      ctx.fillStyle = hexToRgba(ownerHex, fillAlpha);
    }
    ctx.fill();

    // Optional inner halo when highlight is active and sector has value
    if (highlightActive && !isDimmed && screenR >= 10) {
      ctx.save();
      const haloGrad = ctx.createRadialGradient(
        center.x,
        center.y,
        screenR * 0.08,
        center.x,
        center.y,
        screenR * 0.85,
      );
      haloGrad.addColorStop(0, hexToRgba(highlights.meta.colorHex, 0.15 + intensity * 0.35));
      haloGrad.addColorStop(1, hexToRgba(highlights.meta.colorHex, 0));
      ctx.fillStyle = haloGrad;
      ctx.fill();
      ctx.restore();
    }

    // Faction or diplomacy colored border (always preserved even in highlight mode!)
    const strokeAlpha = isSelected
      ? 1
      : isHovered
        ? 0.95
        : isDimmed
          ? 0.3
          : hasColoredState
            ? 0.88
            : 0.5;
    ctx.strokeStyle = hexToRgba(ownerHex, strokeAlpha);
    ctx.lineWidth = isSelected
      ? Math.max(2.4, Math.min(3.5, screenR * 0.08))
      : isHovered
        ? Math.max(1.8, Math.min(2.6, screenR * 0.06))
        : Math.max(1.1, Math.min(2.2, screenR * 0.045));
    ctx.stroke();

    // Contested sector indicator: dashed amber inner hex ring
    if (visual.contested && screenR >= 10) {
      ctx.save();
      const inset = 0.84;
      const innerVerts = sectorLayout.vertices.map((v) => ({
        x: sectorLayout.x + (v.x - sectorLayout.x) * inset,
        y: sectorLayout.y + (v.y - sectorLayout.y) * inset,
      }));
      drawHexPath(ctx, innerVerts, camera, width, height);
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.92)';
      ctx.lineWidth = Math.max(1.2, Math.min(2, screenR * 0.04));
      ctx.stroke();
      ctx.restore();
    }

    // Outer luminous selection / hover ring
    if (isSelected || isHovered) {
      ctx.save();
      drawHexPath(ctx, sectorLayout.vertices, camera, width, height);
      ctx.strokeStyle = isSelected ? 'rgba(240, 249, 255, 0.95)' : 'rgba(186, 230, 253, 0.65)';
      ctx.lineWidth = isSelected ? 2 : 1.3;
      if (isSelected) {
        ctx.shadowColor = 'rgba(56, 189, 248, 0.85)';
        ctx.shadowBlur = 12;
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  // 5. Sector labels with LOD based on hex screen radius
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const sectorLayout of layout.sectors) {
    const center = worldToScreen(sectorLayout.x, sectorLayout.y, camera, width, height);
    const screenR = sectorLayout.radius * camera.scale;
    if (
      center.x + screenR < -30 ||
      center.x - screenR > width + 30 ||
      center.y + screenR < -30 ||
      center.y - screenR > height + 30
    ) {
      continue;
    }

    const isSelected = sectorLayout.id === selectedSectorId;
    const isHovered = sectorLayout.id === hoveredSectorId;

    // At very low zoom, only draw label for hovered or selected sector
    if (screenR < 17 && !isSelected && !isHovered) {
      continue;
    }

    const intensity = highlightActive ? (highlights.intensities.get(sectorLayout.id) ?? 0) : 0;
    const isDimmed = highlightActive && intensity <= 0 && !isSelected && !isHovered;

    const fontSize = Math.max(9, Math.min(13, Math.round(screenR * 0.25)));
    ctx.font = `${isSelected ? 600 : 500} ${fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;

    const maxTextWidth = Math.max(screenR * 1.48, isSelected || isHovered ? 120 : 40);
    const lines = wrapLabel(ctx, sectorLayout.sector.name, maxTextWidth, screenR >= 26 ? 2 : 1);

    const visual = resolveSectorVisual(
      sectorLayout.id,
      sectorLayout.sector.ownerFactionId,
      factionById,
      saveOverlay,
    );

    const showSecondary =
      screenR >= 36 &&
      ((highlightActive && (highlights.values.get(sectorLayout.id) ?? 0) > 0) ||
        (!highlightActive && visual.ownerFactionId !== null));

    const lineHeight = fontSize * 1.18;
    const totalHeight = lines.length * lineHeight + (showSecondary ? lineHeight : 0);
    let yCursor = center.y - totalHeight / 2 + lineHeight / 2;

    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(4, 7, 14, 0.9)';
    ctx.fillStyle = isSelected
      ? '#f8fafc'
      : isDimmed
        ? 'rgba(148, 163, 184, 0.48)'
        : 'rgba(241, 245, 249, 0.94)';

    for (const line of lines) {
      ctx.strokeText(line, center.x, yCursor);
      ctx.fillText(line, center.x, yCursor);
      yCursor += lineHeight;
    }

    if (showSecondary) {
      const subFontSize = Math.max(8.5, fontSize - 2);
      ctx.font = `600 ${subFontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      let subText = '';
      if (highlightActive) {
        const val = highlights.values.get(sectorLayout.id) ?? 0;
        subText = formatHighlightValue(val, highlights.mode);
        ctx.fillStyle = highlights.meta.colorHex;
      } else if (visual.diplomacy) {
        const dip = visual.diplomacy;
        subText =
          dip.tier.id === 'self'
            ? 'Propia'
            : dip.uiValue !== null
              ? formatDiplomacyValue(dip.uiValue)
              : '';
        ctx.fillStyle = dip.tier.colorHex;
      } else {
        const faction = visual.faction;
        subText = faction?.shortName || visual.ownerFactionId?.toUpperCase() || '';
        ctx.fillStyle = faction ? faction.color.hex : '#94a3b8';
      }

      if (subText) {
        ctx.strokeText(subText, center.x, yCursor + 1);
        ctx.fillText(subText, center.x, yCursor + 1);
      }
    }
  }

  ctx.restore();
}

export const GalaxyMapCanvas = forwardRef<GalaxyMapCanvasHandle, GalaxyMapCanvasProps>(
  function GalaxyMapCanvas(
    {
      universe,
      selectedSectorId,
      onSelectSector,
      highlightMode,
      differentiateConnectionTypes,
      showInactiveConnections = true,
      saveOverlay = null,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const searchWrapRef = useRef<HTMLDivElement | null>(null);

    const [viewport, setViewport] = useState({ width: 0, height: 0 });
    const [hoveredSectorId, setHoveredSectorId] = useState<string | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [legendOpen, setLegendOpen] = useState(true);

    // Quick search state (Ctrl+F)
    const [searchQuery, setSearchQuery] = useState('');
    const [searchFocused, setSearchFocused] = useState(false);
    const [activeResultIndex, setActiveResultIndex] = useState(0);

    const layout = useMemo(() => buildGalaxyMapLayout(universe), [universe]);

    const factionById = useMemo(() => {
      const map = new Map<string, FactionDefinition>();
      for (const f of universe.factions) {
        map.set(f.id, f);
      }
      return map;
    }, [universe.factions]);

    const highlights = useMemo(
      () => computeSectorHighlights(universe.sectors, highlightMode),
      [universe.sectors, highlightMode],
    );

    // Factions or diplomatic tiers present in the map for the compact legend
    const legendFactions = useMemo(() => {
      const counts = new Map<string, number>();
      let neutralCount = 0;
      let contestedCount = 0;
      for (const sector of universe.sectors) {
        const saveSector = saveOverlay?.save.sectors[sector.id];
        const ownerId = saveSector !== undefined ? saveSector.ownerFactionId : sector.ownerFactionId;
        if (saveSector?.contested) contestedCount += 1;
        if (ownerId) {
          counts.set(ownerId, (counts.get(ownerId) ?? 0) + 1);
        } else {
          neutralCount += 1;
        }
      }
      const items = Array.from(counts.entries())
        .map(([factionId, count]) => {
          const faction = factionById.get(factionId);
          return {
            id: factionId,
            name: faction?.name ?? factionId,
            hex: faction?.color.hex ?? NEUTRAL_COLOR_HEX,
            count,
          };
        })
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

      return { items, neutralCount, contestedCount };
    }, [universe.sectors, factionById, saveOverlay]);

    const legendDiplomacy = useMemo(() => {
      if (!saveOverlay || saveOverlay.colorMode !== 'diplomacy') return null;
      const counts = new Map<DiplomaticTierId, number>();
      for (const tierId of DIPLOMATIC_TIER_ORDER) {
        counts.set(tierId, 0);
      }
      for (const sector of universe.sectors) {
        const saveSector = saveOverlay.save.sectors[sector.id];
        const ownerId = saveSector !== undefined ? saveSector.ownerFactionId : sector.ownerFactionId;
        const standing = classifyDiplomaticStanding(
          saveOverlay.referenceFactionId,
          ownerId,
          saveOverlay.save,
          factionById,
        );
        counts.set(standing.tier.id, (counts.get(standing.tier.id) ?? 0) + 1);
      }
      return DIPLOMATIC_TIER_ORDER.map((tierId) => ({
        tier: DIPLOMATIC_TIERS[tierId],
        count: counts.get(tierId) ?? 0,
      }));
    }, [universe.sectors, factionById, saveOverlay]);

    const hasInactiveConnections = useMemo(
      () => universe.connections.some((c) => !c.initiallyActive),
      [universe.connections],
    );

    // Camera state kept in a ref for silky 60fps rendering + animation
    const cameraRef = useRef<CameraState | null>(null);
    const targetCameraRef = useRef<CameraState | null>(null);
    const animFrameRef = useRef<number | null>(null);
    const [zoomPercent, setZoomPercent] = useState(100);
    const fitScaleRef = useRef<number>(1);

    const dragStateRef = useRef<{
      active: boolean;
      moved: boolean;
      startX: number;
      startY: number;
      startCamX: number;
      startCamY: number;
    }>({
      active: false,
      moved: false,
      startX: 0,
      startY: 0,
      startCamX: 0,
      startCamY: 0,
    });

    const getScaleLimits = useCallback(() => {
      const minScale = Math.max(1e-9, fitScaleRef.current * 0.45);
      const maxScale = Math.max(minScale * 20, 260 / Math.max(1, layout.hexRadius));
      return { minScale, maxScale };
    }, [layout.hexRadius]);

    const renderNow = useCallback(() => {
      const canvas = canvasRef.current;
      const cam = cameraRef.current;
      if (!canvas || !cam || viewport.width <= 0 || viewport.height <= 0) return;

      const dpr = window.devicePixelRatio || 1;
      const targetW = Math.round(viewport.width * dpr);
      const targetH = Math.round(viewport.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawGalaxyCanvas(
        ctx,
        viewport.width,
        viewport.height,
        layout,
        universe,
        factionById,
        highlights,
        cam,
        selectedSectorId,
        hoveredSectorId,
        differentiateConnectionTypes,
        showInactiveConnections,
        saveOverlay,
      );
    }, [
      viewport.width,
      viewport.height,
      layout,
      universe,
      factionById,
      highlights,
      selectedSectorId,
      hoveredSectorId,
      differentiateConnectionTypes,
      showInactiveConnections,
      saveOverlay,
    ]);

    const updateZoomPercent = useCallback((scale: number) => {
      const base = fitScaleRef.current || scale || 1;
      setZoomPercent(Math.round((scale / base) * 100));
    }, []);

    const animateToCamera = useCallback(
      (target: CameraState) => {
        targetCameraRef.current = target;
        if (animFrameRef.current !== null) {
          cancelAnimationFrame(animFrameRef.current);
        }

        const step = () => {
          const cur = cameraRef.current;
          const tgt = targetCameraRef.current;
          if (!cur || !tgt) {
            animFrameRef.current = null;
            return;
          }

          const t = 0.22;
          const nextX = cur.x + (tgt.x - cur.x) * t;
          const nextY = cur.y + (tgt.y - cur.y) * t;
          const nextScale = cur.scale + (tgt.scale - cur.scale) * t;

          const done =
            Math.abs(nextX - tgt.x) * tgt.scale < 0.5 &&
            Math.abs(nextY - tgt.y) * tgt.scale < 0.5 &&
            Math.abs(nextScale - tgt.scale) / Math.max(tgt.scale, 1e-12) < 0.005;

          cameraRef.current = done ? { ...tgt } : { x: nextX, y: nextY, scale: nextScale };
          updateZoomPercent(cameraRef.current.scale);
          renderNow();

          if (!done) {
            animFrameRef.current = requestAnimationFrame(step);
          } else {
            targetCameraRef.current = null;
            animFrameRef.current = null;
          }
        };

        animFrameRef.current = requestAnimationFrame(step);
      },
      [renderNow, updateZoomPercent],
    );

    const fitGalaxy = useCallback(
      (instant = false) => {
        if (viewport.width <= 0 || viewport.height <= 0) return;
        const fit = computeFitCamera(layout.bounds, viewport.width, viewport.height, 44);
        fitScaleRef.current = fit.scale;
        if (instant || !cameraRef.current) {
          if (animFrameRef.current !== null) {
            cancelAnimationFrame(animFrameRef.current);
            animFrameRef.current = null;
          }
          targetCameraRef.current = null;
          cameraRef.current = fit;
          updateZoomPercent(fit.scale);
          renderNow();
        } else {
          animateToCamera(fit);
        }
      },
      [layout.bounds, viewport.width, viewport.height, animateToCamera, renderNow, updateZoomPercent],
    );

    const focusSector = useCallback(
      (sectorId: string) => {
        const sectorLayout = layout.sectorById.get(sectorId);
        if (!sectorLayout || !cameraRef.current) return;
        const { minScale, maxScale } = getScaleLimits();
        const target = computeFocusSectorCamera(
          cameraRef.current,
          sectorLayout,
          layout.hexRadius,
          minScale,
          maxScale,
        );
        animateToCamera(target);
      },
      [layout.sectorById, layout.hexRadius, getScaleLimits, animateToCamera],
    );

    useImperativeHandle(
      ref,
      () => ({
        fitGalaxy: () => fitGalaxy(false),
        focusSector,
      }),
      [fitGalaxy, focusSector],
    );

    // Track container dimensions with ResizeObserver
    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;

      const updateSize = () => {
        const rect = el.getBoundingClientRect();
        setViewport((prev) =>
          Math.abs(prev.width - rect.width) < 0.5 && Math.abs(prev.height - rect.height) < 0.5
            ? prev
            : { width: rect.width, height: rect.height },
        );
      };

      updateSize();
      const observer = new ResizeObserver(updateSize);
      observer.observe(el);
      return () => observer.disconnect();
    }, []);

    // Fit camera initially when universe or first valid viewport arrives
    const initializedForUniverseRef = useRef<string | null>(null);
    useEffect(() => {
      if (viewport.width <= 0 || viewport.height <= 0) return;
      const key = `${universe.galaxyMacro}:${universe.generatedAt}`;
      if (initializedForUniverseRef.current !== key || !cameraRef.current) {
        initializedForUniverseRef.current = key;
        fitGalaxy(true);
      } else {
        renderNow();
      }
    }, [universe.galaxyMacro, universe.generatedAt, viewport.width, viewport.height, fitGalaxy, renderNow]);

    // Re-render whenever visual props change
    useEffect(() => {
      renderNow();
    }, [renderNow]);

    // Cleanup animation frame on unmount
    useEffect(() => {
      return () => {
        if (animFrameRef.current !== null) {
          cancelAnimationFrame(animFrameRef.current);
        }
      };
    }, []);

    // Non-passive wheel zoom centered on cursor
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const handleWheel = (e: WheelEvent) => {
        e.preventDefault();
        const cam = cameraRef.current;
        if (!cam || viewport.width <= 0 || viewport.height <= 0) return;

        if (animFrameRef.current !== null) {
          cancelAnimationFrame(animFrameRef.current);
          animFrameRef.current = null;
          targetCameraRef.current = null;
        }

        const rect = canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const zoomFactor = Math.exp(-e.deltaY * 0.0014);
        const { minScale, maxScale } = getScaleLimits();

        const nextCam = zoomCameraAtPoint(
          cam,
          sx,
          sy,
          viewport.width,
          viewport.height,
          zoomFactor,
          minScale,
          maxScale,
        );
        cameraRef.current = nextCam;
        updateZoomPercent(nextCam.scale);
        renderNow();
      };

      canvas.addEventListener('wheel', handleWheel, { passive: false });
      return () => canvas.removeEventListener('wheel', handleWheel);
    }, [viewport.width, viewport.height, getScaleLimits, renderNow, updateZoomPercent]);

    // Ctrl+F shortcut to focus quick sector search
    useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
          e.preventDefault();
          const input = searchWrapRef.current?.querySelector('input');
          if (input) {
            input.focus();
            input.select();
            setSearchFocused(true);
          }
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    // Pointer pan & click hit-testing
    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.button !== 0) return;
      const cam = cameraRef.current;
      if (!cam) return;

      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
        targetCameraRef.current = null;
      }

      e.currentTarget.setPointerCapture(e.pointerId);
      dragStateRef.current = {
        active: true,
        moved: false,
        startX: e.clientX,
        startY: e.clientY,
        startCamX: cam.x,
        startCamY: cam.y,
      };
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const cam = cameraRef.current;
      if (!cam || viewport.width <= 0 || viewport.height <= 0) return;

      const drag = dragStateRef.current;
      if (drag.active) {
        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;
        if (!drag.moved && Math.hypot(dx, dy) > 4) {
          drag.moved = true;
          setIsDragging(true);
        }
        if (drag.moved) {
          cameraRef.current = {
            ...cam,
            x: drag.startCamX - dx / cam.scale,
            y: drag.startCamY - dy / cam.scale,
          };
          renderNow();
          return;
        }
      }

      const rect = e.currentTarget.getBoundingClientRect();
      const world = screenToWorld(
        e.clientX - rect.left,
        e.clientY - rect.top,
        cam,
        viewport.width,
        viewport.height,
      );
      const hit = hitTestSector(layout, world.x, world.y);
      setHoveredSectorId((prev) => (prev === (hit?.id ?? null) ? prev : (hit?.id ?? null)));
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const drag = dragStateRef.current;
      if (!drag.active) return;

      const wasClick = !drag.moved;
      drag.active = false;
      drag.moved = false;
      setIsDragging(false);

      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }

      if (wasClick && cameraRef.current && viewport.width > 0 && viewport.height > 0) {
        const rect = e.currentTarget.getBoundingClientRect();
        const world = screenToWorld(
          e.clientX - rect.left,
          e.clientY - rect.top,
          cameraRef.current,
          viewport.width,
          viewport.height,
        );
        const hit = hitTestSector(layout, world.x, world.y);
        onSelectSector(hit?.id ?? null);
      }
    };

    const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
      const cam = cameraRef.current;
      if (!cam || viewport.width <= 0 || viewport.height <= 0) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const world = screenToWorld(
        e.clientX - rect.left,
        e.clientY - rect.top,
        cam,
        viewport.width,
        viewport.height,
      );
      const hit = hitTestSector(layout, world.x, world.y);
      if (hit) {
        onSelectSector(hit.id);
        focusSector(hit.id);
      }
    };

    const handleZoomButton = (factor: number) => {
      const cam = cameraRef.current;
      if (!cam || viewport.width <= 0 || viewport.height <= 0) return;
      const { minScale, maxScale } = getScaleLimits();
      const nextCam = zoomCameraAtPoint(
        cam,
        viewport.width / 2,
        viewport.height / 2,
        viewport.width,
        viewport.height,
        factor,
        minScale,
        maxScale,
      );
      animateToCamera(nextCam);
    };

    // Quick search filtering
    const searchResults = useMemo(() => {
      const q = searchQuery.trim().toLowerCase();
      if (!q) return [];
      const matches: { layout: SectorLayout; faction?: FactionDefinition; ownerHex: string }[] = [];
      for (const s of layout.sectors) {
        const visual = resolveSectorVisual(
          s.id,
          s.sector.ownerFactionId,
          factionById,
          saveOverlay,
        );
        const inName = s.sector.name.toLowerCase().includes(q);
        const inCluster = s.cluster.name.toLowerCase().includes(q);
        const inFaction = visual.faction?.name.toLowerCase().includes(q) ?? false;
        if (inName || inCluster || inFaction) {
          matches.push({ layout: s, faction: visual.faction, ownerHex: visual.colorHex });
        }
      }
      matches.sort((a, b) => {
        const aStarts = a.layout.sector.name.toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = b.layout.sector.name.toLowerCase().startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return a.layout.sector.name.localeCompare(b.layout.sector.name);
      });
      return matches.slice(0, 10);
    }, [searchQuery, layout.sectors, factionById, saveOverlay]);

    useEffect(() => {
      setActiveResultIndex(0);
    }, [searchQuery]);

    const selectSearchResult = (sectorId: string) => {
      onSelectSector(sectorId);
      focusSector(sectorId);
      setSearchFocused(false);
    };

    const hoveredSector = hoveredSectorId ? layout.sectorById.get(hoveredSectorId) : null;
    const hoveredVisual = hoveredSector
      ? resolveSectorVisual(
          hoveredSector.id,
          hoveredSector.sector.ownerFactionId,
          factionById,
          saveOverlay,
        )
      : null;

    return (
      <div
        ref={containerRef}
        className="relative h-full w-full overflow-hidden select-none"
        style={{ background: '#050912' }}
      >
        <canvas
          ref={canvasRef}
          className="block h-full w-full"
          style={{
            cursor: isDragging ? 'grabbing' : hoveredSectorId ? 'pointer' : 'grab',
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={() => {
            if (!dragStateRef.current.active) {
              setHoveredSectorId(null);
            }
          }}
          onDoubleClick={handleDoubleClick}
        />

        {/* Top-left floating quick sector search (Ctrl+F) */}
        <div
          ref={searchWrapRef}
          className="pointer-events-auto absolute top-3 left-3 z-10 w-64"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setSearchFocused(false);
              setSearchQuery('');
              (document.activeElement as HTMLElement | null)?.blur();
            } else if (e.key === 'ArrowDown' && searchResults.length > 0) {
              e.preventDefault();
              setActiveResultIndex((prev) => (prev + 1) % searchResults.length);
            } else if (e.key === 'ArrowUp' && searchResults.length > 0) {
              e.preventDefault();
              setActiveResultIndex((prev) => (prev - 1 + searchResults.length) % searchResults.length);
            } else if (e.key === 'Enter' && searchResults.length > 0) {
              e.preventDefault();
              const chosen = searchResults[activeResultIndex] ?? searchResults[0];
              if (chosen) {
                selectSearchResult(chosen.layout.id);
              }
            }
          }}
        >
          <div
            className="rounded-xl p-1 shadow-lg backdrop-blur-md"
            style={{
              background: 'rgba(10, 16, 29, 0.86)',
              border: '1px solid rgba(148, 163, 184, 0.22)',
            }}
          >
            <SearchField
              label="Buscar sector"
              placeholder="Buscar sector o facción..."
              shortcut="Ctrl+F"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchFocused(true);
              }}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => {
                // Delay blur slightly so click on a result registers first
                window.setTimeout(() => setSearchFocused(false), 160);
              }}
            />
          </div>

          {searchFocused && searchQuery.trim().length > 0 && (
            <div
              className="mt-1.5 max-h-64 overflow-y-auto rounded-xl p-1 text-xs shadow-xl backdrop-blur-md"
              style={{
                background: 'rgba(10, 16, 29, 0.94)',
                border: '1px solid rgba(148, 163, 184, 0.24)',
                color: '#e2e8f0',
              }}
            >
              {searchResults.length === 0 ? (
                <div className="px-2.5 py-2 text-slate-400">
                  Sin resultados para &ldquo;{searchQuery}&rdquo;
                </div>
              ) : (
                searchResults.map(({ layout: item, faction, ownerHex }, idx) => {
                  const isActive = idx === activeResultIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors"
                      style={{
                        background: isActive ? 'rgba(56, 189, 248, 0.22)' : 'transparent',
                        color: '#f1f5f9',
                      }}
                      onMouseEnter={() => setActiveResultIndex(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        selectSearchResult(item.id);
                      }}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: ownerHex }}
                        />
                        <span className="truncate font-medium">{item.sector.name}</span>
                      </div>
                      <span className="shrink-0 text-[11px] text-slate-400">
                        {faction?.shortName || faction?.name || 'Neutral'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Top-right compact hover pill */}
        {hoveredSector && hoveredVisual && !isDragging && (
          <div
            className="pointer-events-none absolute top-3 right-3 z-10 flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs shadow-lg backdrop-blur-md"
            style={{
              background: 'rgba(10, 16, 29, 0.88)',
              border: '1px solid rgba(148, 163, 184, 0.24)',
              color: '#f1f5f9',
            }}
          >
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: hoveredVisual.colorHex }}
            />
            <span className="font-medium">{hoveredSector.sector.name}</span>
            <span className="text-slate-400">·</span>
            <span className="text-slate-300">{hoveredVisual.faction?.name ?? 'Sin propietario'}</span>
            {hoveredVisual.contested && (
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                En disputa
              </span>
            )}
            {hoveredVisual.diplomacy && (
              <>
                <span className="text-slate-400">·</span>
                <span style={{ color: hoveredVisual.diplomacy.tier.colorHex }} className="font-semibold">
                  {hoveredVisual.diplomacy.tier.label}
                  {hoveredVisual.diplomacy.uiValue !== null && hoveredVisual.diplomacy.tier.id !== 'self'
                    ? ` (${formatDiplomacyValue(hoveredVisual.diplomacy.uiValue)})`
                    : ''}
                </span>
              </>
            )}
            {highlightMode !== 'none' && (
              <>
                <span className="text-slate-400">·</span>
                <span style={{ color: highlights.meta.colorHex }} className="font-semibold">
                  {formatHighlightValue(
                    highlights.values.get(hoveredSector.id) ?? 0,
                    highlightMode,
                  )}
                </span>
              </>
            )}
          </div>
        )}

        {/* Bottom-left collapsible compact legend */}
        <div className="pointer-events-auto absolute bottom-3 left-3 z-10 max-w-xs">
          <div
            className="rounded-xl text-xs shadow-lg backdrop-blur-md"
            style={{
              background: 'rgba(10, 16, 29, 0.86)',
              border: '1px solid rgba(148, 163, 184, 0.22)',
              color: '#e2e8f0',
            }}
          >
            <button
              type="button"
              className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left font-medium"
              onClick={() => setLegendOpen((prev) => !prev)}
            >
              <span className="flex items-center gap-1.5">
                <Icon name="palette" size={14} />
                <span>Leyenda</span>
              </span>
              <span className="text-[11px] text-slate-400">{legendOpen ? 'Ocultar' : 'Mostrar'}</span>
            </button>

            {legendOpen && (
              <div className="flex flex-col gap-2.5 border-t border-slate-700/60 px-3 py-2.5">
                {highlightMode !== 'none' && (
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-300">
                      <span>Resaltado: {highlights.meta.shortLabel}</span>
                      <span style={{ color: highlights.meta.colorHex }}>
                        máx. {formatHighlightValue(highlights.maxValue, highlightMode)}
                      </span>
                    </div>
                    <div
                      className="h-2 w-full rounded-full"
                      style={{
                        background: `linear-gradient(90deg, rgba(15,23,42,0.7) 0%, ${hexToRgba(highlights.meta.colorHex, 0.35)} 35%, ${highlights.meta.colorHex} 100%)`,
                        border: '1px solid rgba(148,163,184,0.2)',
                      }}
                    />
                  </div>
                )}

                {legendDiplomacy ? (
                  <div className="flex flex-col gap-1">
                    {legendDiplomacy.map(({ tier, count }) => (
                      <div
                        key={tier.id}
                        className="flex items-center justify-between gap-3 text-[11px]"
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: tier.colorHex }}
                          />
                          <span className="text-slate-200">{tier.label}</span>
                          <span className="font-mono text-[10px] text-slate-400">
                            ({tier.rangeLabel})
                          </span>
                        </div>
                        <span className="font-mono text-slate-400">{count}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex max-h-36 flex-wrap gap-x-3 gap-y-1 overflow-y-auto pr-1">
                    {legendFactions.items.map((item) => (
                      <div key={item.id} className="flex items-center gap-1.5 text-[11px]">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: item.hex }}
                        />
                        <span className="text-slate-200">{item.name}</span>
                        <span className="text-slate-400">({item.count})</span>
                      </div>
                    ))}
                    {legendFactions.neutralCount > 0 && (
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: NEUTRAL_COLOR_HEX }}
                        />
                        <span className="text-slate-300">Neutral</span>
                        <span className="text-slate-400">({legendFactions.neutralCount})</span>
                      </div>
                    )}
                  </div>
                )}

                {legendFactions.contestedCount > 0 && (
                  <div className="flex items-center gap-1.5 border-t border-slate-700/60 pt-2 text-[11px] text-amber-300">
                    <span className="inline-block h-2.5 w-4 rounded-xs border border-dashed border-amber-400" />
                    <span>Sector en disputa ({legendFactions.contestedCount})</span>
                  </div>
                )}

                {(differentiateConnectionTypes || hasInactiveConnections) && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-700/60 pt-2 text-[11px] text-slate-300">
                    {differentiateConnectionTypes && (
                      <>
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="inline-block h-0.5 w-4"
                            style={{ backgroundColor: CONNECTION_STYLES.jumpgate.color }}
                          />
                          Jump Gate
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="inline-block h-0 w-4 border-t-2 border-dashed"
                            style={{ borderColor: CONNECTION_STYLES.accelerator.color }}
                          />
                          Accelerator
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="inline-block h-1 w-4 rounded-full"
                            style={{ backgroundColor: CONNECTION_STYLES.superhighway.color }}
                          />
                          Superhighway
                        </span>
                      </>
                    )}
                    {hasInactiveConnections && (
                      <span className="inline-flex items-center gap-1.5 text-slate-400">
                        <span className="inline-block h-0 w-4 border-t-2 border-dotted border-slate-400" />
                        Inactiva
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Bottom-right subtle zoom readout & +/- buttons */}
        <div
          className="pointer-events-auto absolute right-3 bottom-3 z-10 flex items-center gap-1 rounded-xl px-1.5 py-1 text-xs shadow-lg backdrop-blur-md"
          style={{
            background: 'rgba(10, 16, 29, 0.86)',
            border: '1px solid rgba(148, 163, 184, 0.22)',
            color: '#cbd5e1',
          }}
        >
          <IconButton
            icon="minus"
            label="Alejar"
            variant="quiet"
            size="sm"
            onClick={() => handleZoomButton(0.78)}
          />
          <span className="min-w-11 text-center font-mono text-[11px]">{zoomPercent}%</span>
          <IconButton
            icon="plus"
            label="Acercar"
            variant="quiet"
            size="sm"
            onClick={() => handleZoomButton(1.28)}
          />
        </div>
      </div>
    );
  },
);
