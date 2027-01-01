import type { SaveSummary } from './saves.js';
import type { FactionDefinition, StaticUniverse } from './universe.js';

export type DiplomaticTierId =
  | 'self'
  | 'ally'
  | 'friendly'
  | 'neutral'
  | 'hostile'
  | 'enemy'
  | 'unowned';

export interface DiplomaticTierMeta {
  id: DiplomaticTierId;
  label: string;
  rangeLabel: string;
  colorHex: string;
}

/**
 * Diplomatic tiers and map colors as specified in Fenrir v1 implementation plan.
 */
export const DIPLOMATIC_TIERS: Record<DiplomaticTierId, DiplomaticTierMeta> = {
  self: {
    id: 'self',
    label: 'Propia facción',
    rangeLabel: 'Propia',
    colorHex: '#4DA6FF',
  },
  ally: {
    id: 'ally',
    label: 'Aliado',
    rangeLabel: '≥ +20',
    colorHex: '#2ECC71',
  },
  friendly: {
    id: 'friendly',
    label: 'Amistoso',
    rangeLabel: '+10 a +19',
    colorHex: '#7DCEA0',
  },
  neutral: {
    id: 'neutral',
    label: 'Neutral',
    rangeLabel: '-9 a +9',
    colorHex: '#9AA5B1',
  },
  hostile: {
    id: 'hostile',
    label: 'Hostil',
    rangeLabel: '-19 a -10',
    colorHex: '#E67E22',
  },
  enemy: {
    id: 'enemy',
    label: 'Enemigo',
    rangeLabel: '≤ -20',
    colorHex: '#E74C3C',
  },
  unowned: {
    id: 'unowned',
    label: 'Sin propietario',
    rangeLabel: 'Sin dueño',
    colorHex: '#475569',
  },
};

export const DIPLOMATIC_TIER_ORDER: DiplomaticTierId[] = [
  'self',
  'ally',
  'friendly',
  'neutral',
  'hostile',
  'enemy',
  'unowned',
];

/**
 * Converts X4's internal raw relation float `[-1.0, +1.0]` to the in-game UI scale `[-30, +30]`.
 *
 * X4 uses a logarithmic scale where:
 *   0.001 -> 0, 0.0032 -> +5, 0.01 -> +10, 0.032 -> +15, 0.1 -> +20, 0.32 -> +25, 1.0 -> +30.
 */
export function rawRelationToUiScale(raw: number): number {
  if (!Number.isFinite(raw)) return 0;
  const clamped = Math.max(-1, Math.min(1, raw));
  const abs = Math.abs(clamped);
  if (abs < 0.001) return 0;
  const magnitude = Math.min(30, Math.max(0, Math.round(10 * Math.log10(abs * 1000))));
  if (magnitude === 0) return 0;
  return clamped < 0 ? -magnitude : magnitude;
}

export type RelationResolutionSource = 'self' | 'save' | 'static' | 'default';

export interface ResolvedRelation {
  raw: number;
  uiValue: number;
  source: RelationResolutionSource;
}

/**
 * Resolves the diplomatic relation between two factions, prioritizing the save's runtime matrix
 * and falling back to `static-universe.json` base relations (or 0 if absent).
 */
export function resolveFactionRelation(
  fromFactionId: string,
  toFactionId: string,
  save: SaveSummary | null | undefined,
  factionById: Map<string, FactionDefinition>,
): ResolvedRelation {
  const from = fromFactionId.trim().toLowerCase();
  const to = toFactionId.trim().toLowerCase();

  if (from === to) {
    return { raw: 1, uiValue: 30, source: 'self' };
  }

  // 1. Check save relations (direct, then symmetric)
  if (save) {
    const direct = save.relations[from]?.[to];
    if (typeof direct === 'number' && Number.isFinite(direct)) {
      return { raw: direct, uiValue: rawRelationToUiScale(direct), source: 'save' };
    }
    const reverse = save.relations[to]?.[from];
    if (typeof reverse === 'number' && Number.isFinite(reverse)) {
      return { raw: reverse, uiValue: rawRelationToUiScale(reverse), source: 'save' };
    }
  }

  // 2. Fallback to static universe faction definitions
  const fromDef = factionById.get(from);
  const toDef = factionById.get(to);

  const staticDirect = fromDef?.relations[to];
  if (typeof staticDirect === 'number' && Number.isFinite(staticDirect)) {
    return { raw: staticDirect, uiValue: rawRelationToUiScale(staticDirect), source: 'static' };
  }
  const staticReverse = toDef?.relations[from];
  if (typeof staticReverse === 'number' && Number.isFinite(staticReverse)) {
    return { raw: staticReverse, uiValue: rawRelationToUiScale(staticReverse), source: 'static' };
  }

  if (fromDef && typeof fromDef.defaultRelation === 'number' && fromDef.defaultRelation !== 0) {
    return {
      raw: fromDef.defaultRelation,
      uiValue: rawRelationToUiScale(fromDef.defaultRelation),
      source: 'static',
    };
  }

  return { raw: 0, uiValue: 0, source: 'default' };
}

export interface SectorDiplomaticStanding {
  tier: DiplomaticTierMeta;
  uiValue: number | null;
  raw: number | null;
  source: RelationResolutionSource | 'unowned';
}

export function classifyDiplomaticStanding(
  referenceFactionId: string,
  ownerFactionId: string | null,
  save: SaveSummary | null | undefined,
  factionById: Map<string, FactionDefinition>,
): SectorDiplomaticStanding {
  if (!ownerFactionId) {
    return {
      tier: DIPLOMATIC_TIERS.unowned,
      uiValue: null,
      raw: null,
      source: 'unowned',
    };
  }

  const ref = referenceFactionId.trim().toLowerCase();
  const owner = ownerFactionId.trim().toLowerCase();

  if (ref === owner) {
    return {
      tier: DIPLOMATIC_TIERS.self,
      uiValue: 30,
      raw: 1,
      source: 'self',
    };
  }

  const resolved = resolveFactionRelation(ref, owner, save, factionById);
  const ui = resolved.uiValue;

  let tier: DiplomaticTierMeta;
  if (ui >= 20) {
    tier = DIPLOMATIC_TIERS.ally;
  } else if (ui >= 10) {
    tier = DIPLOMATIC_TIERS.friendly;
  } else if (ui >= -9) {
    tier = DIPLOMATIC_TIERS.neutral;
  } else if (ui >= -19) {
    tier = DIPLOMATIC_TIERS.hostile;
  } else {
    tier = DIPLOMATIC_TIERS.enemy;
  }

  return {
    tier,
    uiValue: ui,
    raw: resolved.raw,
    source: resolved.source,
  };
}

export function formatDiplomacyValue(uiValue: number): string {
  if (uiValue > 0) return `+${uiValue}`;
  return String(uiValue);
}

export function formatPlayTime(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0m';
  const totalMinutes = Math.floor(totalSeconds / 60);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return `${days}d ${hours}h ${minutes}m`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m`;
  }
  return `${Math.round(totalSeconds)}s`;
}

export function buildFactionLookup(
  universe: StaticUniverse | null | undefined,
): Map<string, FactionDefinition> {
  const map = new Map<string, FactionDefinition>();
  if (!universe) return map;
  for (const faction of universe.factions) {
    map.set(faction.id.toLowerCase(), faction);
  }
  return map;
}
