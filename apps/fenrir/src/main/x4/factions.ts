import type { FactionColor, FactionDefinition } from '../../shared/universe.js';
import type { X4VfsWarning } from '../../shared/vfs.js';
import type { X4Localization } from './localization.js';
import type { X4VirtualFileSystem } from './vfs.js';
import {
  findFirstChildByTag,
  getAllElementsByTag,
  getAttr,
  getChildElementsByTag,
  getNumberAttr,
  parseBoolAttr,
} from './xml-utils.js';

const DEFAULT_FACTION_COLOR: FactionColor = {
  r: 148,
  g: 163,
  b: 184,
  a: 255,
  hex: '#94A3B8',
};

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function clampRelation(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => clampByte(n).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function makeColor(r: number, g: number, b: number, a = 255): FactionColor {
  const cr = clampByte(r);
  const cg = clampByte(g);
  const cb = clampByte(b);
  const ca = clampByte(a);
  return { r: cr, g: cg, b: cb, a: ca, hex: rgbToHex(cr, cg, cb) };
}

interface ColorRegistry {
  colors: Map<string, FactionColor>;
  mappings: Map<string, string>;
}

function resolveColorRef(registry: ColorRegistry, ref: string, depth = 0): FactionColor | null {
  if (depth > 8) return null;
  const key = ref.trim().toLowerCase();
  const direct = registry.colors.get(key);
  if (direct) return direct;

  const mapped = registry.mappings.get(key);
  if (mapped) {
    return resolveColorRef(registry, mapped, depth + 1);
  }

  return null;
}

async function loadColorRegistry(
  vfs: X4VirtualFileSystem,
  warnings: X4VfsWarning[],
): Promise<ColorRegistry> {
  const colors = new Map<string, FactionColor>();
  const mappings = new Map<string, string>();

  const colorsXml = await vfs.readXml('libraries/colors.xml');
  if (!colorsXml) {
    return { colors, mappings };
  }
  warnings.push(...colorsXml.warnings);

  for (const colorEl of getAllElementsByTag(colorsXml.document, 'color')) {
    const id = getAttr(colorEl, 'id')?.trim().toLowerCase();
    if (!id) continue;

    const rAttr = getAttr(colorEl, 'r');
    const gAttr = getAttr(colorEl, 'g');
    const bAttr = getAttr(colorEl, 'b');

    if (rAttr !== null || gAttr !== null || bAttr !== null) {
      colors.set(
        id,
        makeColor(
          getNumberAttr(colorEl, 'r', 0),
          getNumberAttr(colorEl, 'g', 0),
          getNumberAttr(colorEl, 'b', 0),
          getNumberAttr(colorEl, 'a', 255),
        ),
      );
    } else {
      const ref = getAttr(colorEl, 'ref')?.trim().toLowerCase();
      if (ref) {
        mappings.set(id, ref);
      }
    }
  }

  for (const mapEl of getAllElementsByTag(colorsXml.document, 'mapping')) {
    const id = getAttr(mapEl, 'id')?.trim().toLowerCase();
    const ref = getAttr(mapEl, 'ref')?.trim().toLowerCase();
    if (id && ref) {
      mappings.set(id, ref);
    }
  }

  return { colors, mappings };
}

/**
 * Extracts factions, their official in-game colors, localized English names,
 * and base diplomatic relations from `libraries/factions.xml` + `libraries/colors.xml`.
 */
export async function extractX4Factions(
  vfs: X4VirtualFileSystem,
  localization: X4Localization,
): Promise<{ factions: FactionDefinition[]; warnings: X4VfsWarning[] }> {
  const warnings: X4VfsWarning[] = [];
  const colorRegistry = await loadColorRegistry(vfs, warnings);

  const factionsXml = await vfs.readXml('libraries/factions.xml');
  if (!factionsXml) {
    warnings.push({
      code: 'FACTIONS_FILE_MISSING',
      message: 'No se encontró libraries/factions.xml en el VFS.',
      targetPath: 'libraries/factions.xml',
    });
    return { factions: [], warnings };
  }
  warnings.push(...factionsXml.warnings);

  const factionMap = new Map<string, FactionDefinition>();

  for (const factionEl of getAllElementsByTag(factionsXml.document, 'faction')) {
    const id = getAttr(factionEl, 'id')?.trim().toLowerCase();
    if (!id) continue;

    const rawName = getAttr(factionEl, 'name');
    const rawShortName = getAttr(factionEl, 'shortname');
    const name = localization.resolve(rawName, id);
    const shortName = localization.resolve(rawShortName, id.toUpperCase());

    // Color resolution: <color ref="..." /> or inline RGB or mapping `faction_<id>`
    let color: FactionColor = DEFAULT_FACTION_COLOR;
    const colorEl = findFirstChildByTag(factionEl, 'color');
    if (colorEl) {
      const ref = getAttr(colorEl, 'ref');
      if (ref) {
        color = resolveColorRef(colorRegistry, ref) ?? DEFAULT_FACTION_COLOR;
      } else if (
        getAttr(colorEl, 'r') !== null ||
        getAttr(colorEl, 'g') !== null ||
        getAttr(colorEl, 'b') !== null
      ) {
        color = makeColor(
          getNumberAttr(colorEl, 'r', 148),
          getNumberAttr(colorEl, 'g', 163),
          getNumberAttr(colorEl, 'b', 184),
          getNumberAttr(colorEl, 'a', 255),
        );
      }
    } else {
      color =
        resolveColorRef(colorRegistry, `faction_${id}`) ??
        resolveColorRef(colorRegistry, id) ??
        DEFAULT_FACTION_COLOR;
    }

    // Relations
    let defaultRelation = 0;
    let lockedRelations = false;
    const relations: Record<string, number> = {};

    const relationsEl = findFirstChildByTag(factionEl, 'relations');
    if (relationsEl) {
      lockedRelations = parseBoolAttr(relationsEl, 'locked', false);
      const defaultAttr = getAttr(relationsEl, 'default');
      if (defaultAttr !== null) {
        defaultRelation = clampRelation(Number(defaultAttr) || 0);
      }

      for (const relEl of getChildElementsByTag(relationsEl, 'relation')) {
        const target = getAttr(relEl, 'faction')?.trim().toLowerCase();
        const relVal = getAttr(relEl, 'relation');
        if (!target || relVal === null) continue;
        const parsed = Number(relVal);
        if (Number.isFinite(parsed)) {
          relations[target] = clampRelation(parsed);
        }
      }
    }

    factionMap.set(id, {
      id,
      name,
      shortName,
      color,
      defaultRelation,
      relations,
      ...(lockedRelations ? { lockedRelations: true } : {}),
    });
  }

  const factions = Array.from(factionMap.values()).sort((a, b) => a.id.localeCompare(b.id));
  return { factions, warnings };
}
