import type { MapHighlightMode } from '../../shared/config.js';
import type { ResourceWareId, SectorDefinition } from '../../shared/universe.js';

export interface HighlightOptionMeta {
  value: MapHighlightMode;
  label: string;
  shortLabel: string;
  colorHex: string;
  unit: 'percent' | 'amount' | 'none';
}

export const HIGHLIGHT_OPTIONS: HighlightOptionMeta[] = [
  { value: 'none', label: 'Ninguno', shortLabel: 'Ninguno', colorHex: '#38bdf8', unit: 'none' },
  { value: 'sunlight', label: 'Luz solar', shortLabel: 'Luz solar', colorHex: '#fbbf24', unit: 'percent' },
  { value: 'ore', label: 'Ore (Mineral)', shortLabel: 'Ore', colorHex: '#f97316', unit: 'amount' },
  { value: 'silicon', label: 'Silicon (Silicio)', shortLabel: 'Silicon', colorHex: '#38bdf8', unit: 'amount' },
  { value: 'ice', label: 'Ice (Hielo)', shortLabel: 'Ice', colorHex: '#93c5fd', unit: 'amount' },
  { value: 'methane', label: 'Methane (Metano)', shortLabel: 'Methane', colorHex: '#34d399', unit: 'amount' },
  { value: 'hydrogen', label: 'Hydrogen (Hidrógeno)', shortLabel: 'Hydrogen', colorHex: '#60a5fa', unit: 'amount' },
  { value: 'helium', label: 'Helium (Helio)', shortLabel: 'Helium', colorHex: '#c084fc', unit: 'amount' },
  { value: 'nividium', label: 'Nividium', shortLabel: 'Nividium', colorHex: '#f472b6', unit: 'amount' },
  { value: 'rawscrap', label: 'Raw Scrap', shortLabel: 'Raw Scrap', colorHex: '#cbd5e1', unit: 'amount' },
];

export const RESOURCE_META: Record<
  ResourceWareId,
  { label: string; shortLabel: string; colorHex: string }
> = {
  ore: { label: 'Ore (Mineral)', shortLabel: 'Ore', colorHex: '#f97316' },
  silicon: { label: 'Silicon (Silicio)', shortLabel: 'Silicon', colorHex: '#38bdf8' },
  ice: { label: 'Ice (Hielo)', shortLabel: 'Ice', colorHex: '#93c5fd' },
  methane: { label: 'Methane (Metano)', shortLabel: 'Methane', colorHex: '#34d399' },
  hydrogen: { label: 'Hydrogen (Hidrógeno)', shortLabel: 'Hydrogen', colorHex: '#60a5fa' },
  helium: { label: 'Helium (Helio)', shortLabel: 'Helium', colorHex: '#c084fc' },
  nividium: { label: 'Nividium', shortLabel: 'Nividium', colorHex: '#f472b6' },
  rawscrap: { label: 'Raw Scrap', shortLabel: 'Raw Scrap', colorHex: '#cbd5e1' },
};

export function getHighlightMeta(mode: MapHighlightMode): HighlightOptionMeta {
  return HIGHLIGHT_OPTIONS.find((opt) => opt.value === mode) ?? HIGHLIGHT_OPTIONS[0]!;
}

export function getSectorHighlightValue(
  sector: SectorDefinition,
  mode: MapHighlightMode,
): number {
  if (mode === 'none') return 0;
  if (mode === 'sunlight') return sector.sunlight;
  return sector.resources[mode] ?? 0;
}

export interface SectorHighlightMap {
  mode: MapHighlightMode;
  meta: HighlightOptionMeta;
  maxValue: number;
  /** Map from sectorId to normalized intensity in [0, 1] */
  intensities: Map<string, number>;
  /** Map from sectorId to raw numeric value */
  values: Map<string, number>;
}

/**
 * Computes normalized highlight intensities in [0, 1] for all sectors.
 * Uses linear normalization for sunlight and logarithmic normalization for resources
 * so both moderate and mega-rich sectors remain visually distinguishable.
 */
export function computeSectorHighlights(
  sectors: SectorDefinition[],
  mode: MapHighlightMode,
): SectorHighlightMap {
  const meta = getHighlightMeta(mode);
  const intensities = new Map<string, number>();
  const values = new Map<string, number>();

  if (mode === 'none') {
    return { mode, meta, maxValue: 0, intensities, values };
  }

  let maxValue = 0;
  for (const sector of sectors) {
    const val = getSectorHighlightValue(sector, mode);
    values.set(sector.id, val);
    if (val > maxValue) {
      maxValue = val;
    }
  }

  if (maxValue <= 0) {
    for (const sector of sectors) {
      intensities.set(sector.id, 0);
    }
    return { mode, meta, maxValue: 0, intensities, values };
  }

  const logDenom = Math.log1p(maxValue);

  for (const sector of sectors) {
    const val = values.get(sector.id) ?? 0;
    if (val <= 0) {
      intensities.set(sector.id, 0);
    } else if (mode === 'sunlight') {
      intensities.set(sector.id, Math.min(1, Math.max(0.08, val / maxValue)));
    } else {
      const normalized = logDenom > 0 ? Math.log1p(val) / logDenom : 0;
      intensities.set(sector.id, Math.min(1, Math.max(0.12, normalized)));
    }
  }

  return { mode, meta, maxValue, intensities, values };
}

/**
 * Formats large resource quantities in a compact human-readable form (e.g. 1.4M, 320K).
 */
export function formatCompactAmount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  if (value >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`;
  }
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  }
  return Math.round(value).toLocaleString();
}

export function formatSunlightPercent(sunlight: number): string {
  if (!Number.isFinite(sunlight) || sunlight < 0) return '0%';
  const rounded = Math.round(sunlight * 10) / 10;
  return `${rounded}%`;
}

export function formatHighlightValue(value: number, mode: MapHighlightMode): string {
  if (mode === 'sunlight') return formatSunlightPercent(value);
  return formatCompactAmount(value);
}

/**
 * Parses a #RRGGBB hex color into an rgba(...) CSS string.
 */
export function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.replace('#', '');
  if (cleaned.length !== 6) {
    return `rgba(100, 116, 139, ${alpha})`;
  }
  const r = Number.parseInt(cleaned.slice(0, 2), 16);
  const g = Number.parseInt(cleaned.slice(2, 4), 16);
  const b = Number.parseInt(cleaned.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return `rgba(100, 116, 139, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
