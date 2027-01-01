import type { Document, Element } from '@xmldom/xmldom';
import {
  STATIC_UNIVERSE_SCHEMA_VERSION,
  StaticUniverseSchema,
  type ClusterDefinition,
  type ConnectionType,
  type FenrirIndexProgressEvent,
  type HexMetrics,
  type SectorConnection,
  type SectorDefinition,
  type SectorOwnerSource,
  type StaticUniverse,
} from '../../shared/universe.js';
import type { X4VfsWarning } from '../../shared/vfs.js';
import { extractX4Factions } from './factions.js';
import { loadX4Localization, type X4Localization } from './localization.js';
import { DEFAULT_GALAXY_MACRO, loadX4MacroIndex, type X4MacroIndex } from './macros.js';
import {
  accumulateSectorResources,
  loadX4RegionResources,
  type SectorResourceAreaRef,
} from './resources.js';
import type { X4VirtualFileSystem } from './vfs.js';
import {
  findFirstChildByTag,
  getAllElementsByTag,
  getAttr,
  getChildElementsByTag,
  getNumberAttr,
  parseBoolAttr,
  readPosition2D,
} from './xml-utils.js';

export type IndexProgressCallback = (event: FenrirIndexProgressEvent) => void;

const NON_TERRITORIAL_FACTIONS = new Set([
  'ownerless',
  'neutral',
  'civilian',
  'smuggler',
  'visitor',
  'criminal',
  'khaak',
]);

const DEFAULT_CLUSTER_SPACING = 15_000_000;

interface MapDefaultInfo {
  name: string | null;
  sunlight: number | null;
  ownerFactionId: string | null;
  resourceAreas: SectorResourceAreaRef[];
}

interface GodStationVote {
  defenceStations: number;
  adminStations: number;
  totalStations: number;
}

interface GateZoneMeta {
  sectorId: string;
  clusterId: string;
  type: ConnectionType;
  initiallyActive: boolean;
}

interface RawSectorMeta {
  id: string;
  clusterId: string;
  connectionName: string;
  offsetX: number;
  offsetY: number;
  zoneRefs: Map<string, string>; // zoneConnectionName (lower) -> zoneMacro (lower)
  regionRefs: string[];
}

interface RawClusterMeta {
  id: string;
  connectionName: string;
  x: number;
  y: number;
  sectors: RawSectorMeta[];
  highwayMacroRefs: string[];
}

function classifyConnectionType(hint: string, fallback: ConnectionType = 'jumpgate'): ConnectionType {
  const lower = hint.toLowerCase();
  if (lower.includes('superhighway') || lower.includes('shw') || lower.includes('highway')) {
    return 'superhighway';
  }
  if (lower.includes('accelerator') || lower.includes('transorbital') || lower.includes('toa')) {
    return 'accelerator';
  }
  if (lower.includes('gate')) {
    return 'jumpgate';
  }
  return fallback;
}

function normalizeOwnerId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || NON_TERRITORIAL_FACTIONS.has(cleaned)) {
    return null;
  }
  return cleaned;
}

async function loadMapDefaults(
  vfs: X4VirtualFileSystem,
  localization: X4Localization,
  warnings: X4VfsWarning[],
): Promise<Map<string, MapDefaultInfo>> {
  const defaults = new Map<string, MapDefaultInfo>();
  const xml = await vfs.readXml('libraries/mapdefaults.xml');
  if (!xml) {
    return defaults;
  }
  warnings.push(...xml.warnings);

  for (const datasetEl of getAllElementsByTag(xml.document, 'dataset')) {
    const macro = getAttr(datasetEl, 'macro')?.trim().toLowerCase();
    if (!macro) continue;

    const propsEl = findFirstChildByTag(datasetEl, 'properties');
    if (!propsEl) continue;

    const identEl = findFirstChildByTag(propsEl, 'identification');
    const areaEl = findFirstChildByTag(propsEl, 'area');
    const ownerEl = findFirstChildByTag(propsEl, 'owner');

    const rawName = getAttr(identEl, 'name');
    const resolvedName = rawName ? localization.resolve(rawName, '') : '';

    let sunlight: number | null = null;
    const rawSunlight = getAttr(areaEl, 'sunlight');
    if (rawSunlight !== null) {
      const parsed = Number(rawSunlight);
      if (Number.isFinite(parsed) && parsed >= 0) {
        // X4 stores sunlight as a factor (1.0 = 100%, 1.5 = 150%, etc.)
        sunlight = Math.round(parsed * 1000) / 10;
      }
    }

    const ownerRaw =
      getAttr(ownerEl, 'faction') ??
      getAttr(ownerEl, 'id') ??
      getAttr(propsEl, 'owner') ??
      getAttr(identEl, 'owner') ??
      getAttr(datasetEl, 'owner');

    const resourceAreasEl = findFirstChildByTag(propsEl, 'resourceareas');
    const parsedAreas: SectorResourceAreaRef[] = [];
    if (resourceAreasEl) {
      for (const areaNode of getChildElementsByTag(resourceAreasEl, 'resourcearea')) {
        const ref = getAttr(areaNode, 'ref')?.trim().toLowerCase();
        if (!ref) continue;
        const amount = getNumberAttr(areaNode, 'amount', 1);
        if (amount > 0) {
          parsedAreas.push({ ref, amount });
        }
      }
    }

    const existing = defaults.get(macro);
    defaults.set(macro, {
      name: resolvedName || existing?.name || null,
      sunlight: sunlight ?? existing?.sunlight ?? null,
      ownerFactionId: normalizeOwnerId(ownerRaw) ?? existing?.ownerFactionId ?? null,
      resourceAreas:
        parsedAreas.length > 0
          ? [...(existing?.resourceAreas ?? []), ...parsedAreas]
          : (existing?.resourceAreas ?? []),
    });
  }

  return defaults;
}

function isInsideGamestartElement(el: Element): boolean {
  let parent = el.parentNode;
  while (parent) {
    if (parent.nodeType === 1 && parent.nodeName.toLowerCase() === 'gamestart') {
      return true;
    }
    parent = parent.parentNode;
  }
  return false;
}

function isGamestartOnlyStation(stationEl: Element): boolean {
  if (isInsideGamestartElement(stationEl)) {
    return true;
  }
  const quotasEl = findFirstChildByTag(stationEl, 'quotas');
  if (!quotasEl) return false;
  const quotas = getChildElementsByTag(quotasEl, 'quota');
  if (quotas.length === 0) return false;
  return quotas.every((q) => Boolean(getAttr(q, 'gamestart')));
}

function resolveGodLocationSector(
  locClass: string,
  locMacro: string,
  zoneMacroToSectorId: Map<string, string>,
  knownSectorIds: Set<string>,
): string | null {
  if (knownSectorIds.has(locMacro)) {
    return locMacro;
  }
  const fromZoneMap = zoneMacroToSectorId.get(locMacro);
  if (fromZoneMap) {
    return fromZoneMap;
  }
  if (locClass === 'sector') {
    return locMacro;
  }
  // Fallback: extract embedded sector macro from zone names like "zone001_cluster_06_sector001_macro"
  const stripped = locMacro.replace(/^t?zone\d*_?/i, '');
  if (knownSectorIds.has(stripped)) {
    return stripped;
  }
  return null;
}

async function loadGodSectorOwners(
  vfs: X4VirtualFileSystem,
  warnings: X4VfsWarning[],
  zoneMacroToSectorId: Map<string, string>,
  knownSectorIds: Set<string>,
): Promise<Map<string, string>> {
  const votesBySector = new Map<string, Map<string, GodStationVote>>();
  const xml = await vfs.readXml('libraries/god.xml');
  if (!xml) {
    return new Map();
  }
  warnings.push(...xml.warnings);

  const adminTypes = new Set([
    'defence',
    'defense',
    'shipyard',
    'wharf',
    'equipmentdock',
    'tradingstation',
    'headquarters',
  ]);

  for (const stationEl of getAllElementsByTag(xml.document, 'station')) {
    // Nested <station> inside <station> defines loadout/select, not a top-level god entry
    if (
      stationEl.parentNode &&
      stationEl.parentNode.nodeType === 1 &&
      stationEl.parentNode.nodeName.toLowerCase() === 'station'
    ) {
      continue;
    }

    if (isGamestartOnlyStation(stationEl)) continue;

    const owner = normalizeOwnerId(getAttr(stationEl, 'owner') ?? getAttr(stationEl, 'race'));
    if (!owner || owner === 'player') continue;

    const locationEl = findFirstChildByTag(stationEl, 'location');
    if (!locationEl) continue;

    const locClass = (getAttr(locationEl, 'class') ?? '').toLowerCase();
    const locMacro = getAttr(locationEl, 'macro')?.trim().toLowerCase();
    if (!locMacro) continue;

    const sectorId = resolveGodLocationSector(
      locClass,
      locMacro,
      zoneMacroToSectorId,
      knownSectorIds,
    );
    if (!sectorId) continue;

    const stationId = (getAttr(stationEl, 'id') ?? '').toLowerCase();
    const stationType = (getAttr(stationEl, 'type') ?? '').toLowerCase();
    const innerStationEl = findFirstChildByTag(stationEl, 'station');
    const constructionPlan = (getAttr(innerStationEl, 'constructionplan') ?? '').toLowerCase();
    const selectEl = findFirstChildByTag(innerStationEl, 'select');
    const selectTags = (getAttr(selectEl, 'tags') ?? '').toLowerCase();

    const combinedHints = `${stationType} ${stationId} ${constructionPlan} ${selectTags}`;
    const isDefence =
      combinedHints.includes('defence') ||
      combinedHints.includes('defense') ||
      combinedHints.includes('admin');
    const isAdmin =
      isDefence ||
      adminTypes.has(stationType) ||
      combinedHints.includes('shipyard') ||
      combinedHints.includes('wharf') ||
      combinedHints.includes('tradingstation') ||
      combinedHints.includes('trading') ||
      combinedHints.includes('equipmentdock');

    // Only stations with an Admin Centre (defence, shipyard, wharf, trading, equipmentdock)
    // claim sector ownership in X4; regular factories do not.
    if (!isAdmin) continue;

    let sectorVotes = votesBySector.get(sectorId);
    if (!sectorVotes) {
      sectorVotes = new Map();
      votesBySector.set(sectorId, sectorVotes);
    }

    const current = sectorVotes.get(owner) ?? {
      defenceStations: 0,
      adminStations: 0,
      totalStations: 0,
    };
    current.totalStations += 1;
    current.adminStations += 1;
    if (isDefence) {
      current.defenceStations += 1;
    }
    sectorVotes.set(owner, current);
  }

  const owners = new Map<string, string>();
  for (const [sectorId, votes] of votesBySector.entries()) {
    const sorted = Array.from(votes.entries()).sort((a, b) => {
      if (b[1].defenceStations !== a[1].defenceStations) {
        return b[1].defenceStations - a[1].defenceStations;
      }
      if (b[1].adminStations !== a[1].adminStations) {
        return b[1].adminStations - a[1].adminStations;
      }
      if (b[1].totalStations !== a[1].totalStations) {
        return b[1].totalStations - a[1].totalStations;
      }
      return a[0].localeCompare(b[0]);
    });

    if (sorted[0]) {
      owners.set(sectorId, sorted[0][0]);
    }
  }

  return owners;
}

class MacroDocumentCache {
  private readonly docsByPath = new Map<string, Document | null>();
  private readonly macrosByName = new Map<string, Element>();
  private readonly vfs: X4VirtualFileSystem;
  private readonly macroIndex: X4MacroIndex;
  private readonly warnings: X4VfsWarning[];

  constructor(vfs: X4VirtualFileSystem, macroIndex: X4MacroIndex, warnings: X4VfsWarning[]) {
    this.vfs = vfs;
    this.macroIndex = macroIndex;
    this.warnings = warnings;
  }

  async loadDocument(vfsPath: string): Promise<Document | null> {
    const key = vfsPath.toLowerCase();
    if (this.docsByPath.has(key)) {
      return this.docsByPath.get(key) ?? null;
    }

    const res = await this.vfs.readXml(vfsPath);
    if (!res) {
      this.docsByPath.set(key, null);
      return null;
    }

    this.warnings.push(...res.warnings);
    this.docsByPath.set(key, res.document);

    for (const macroEl of getAllElementsByTag(res.document, 'macro')) {
      const name = getAttr(macroEl, 'name')?.trim().toLowerCase();
      if (name) {
        this.macrosByName.set(name, macroEl);
      }
    }

    return res.document;
  }

  async getMacroElement(macroName: string, fallbackPaths: string[] = []): Promise<Element | null> {
    const key = macroName.trim().toLowerCase();
    const cached = this.macrosByName.get(key);
    if (cached) return cached;

    const indexedPath = this.macroIndex.getPath(key);
    if (indexedPath) {
      await this.loadDocument(indexedPath);
      const found = this.macrosByName.get(key);
      if (found) return found;
    }

    for (const fallbackPath of fallbackPaths) {
      await this.loadDocument(fallbackPath);
      const found = this.macrosByName.get(key);
      if (found) return found;
    }

    return null;
  }
}

function computeHexMetrics(clusters: ClusterDefinition[]): HexMetrics {
  if (clusters.length === 0) {
    const spacing = DEFAULT_CLUSTER_SPACING;
    const radius = spacing / Math.sqrt(3);
    return {
      clusterSpacing: spacing,
      hexRadius: radius,
      bounds: { minX: -radius, maxX: radius, minY: -radius, maxY: radius },
    };
  }

  let minDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < clusters.length; i++) {
    const a = clusters[i]!;
    for (let j = i + 1; j < clusters.length; j++) {
      const b = clusters[j]!;
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      if (dist > 1e-3 && dist < minDist) {
        minDist = dist;
      }
    }
  }

  const clusterSpacing = Number.isFinite(minDist) ? minDist : DEFAULT_CLUSTER_SPACING;
  const hexRadius = clusterSpacing / Math.sqrt(3);

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const c of clusters) {
    if (c.x < minX) minX = c.x;
    if (c.x > maxX) maxX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.y > maxY) maxY = c.y;
  }

  return {
    clusterSpacing,
    hexRadius,
    bounds: {
      minX: minX - hexRadius,
      maxX: maxX + hexRadius,
      minY: minY - hexRadius,
      maxY: maxY + hexRadius,
    },
  };
}

function resolvePathToSectorAndGate(
  rawPath: string | null,
  clusterByConnName: Map<string, RawClusterMeta>,
  sectorByConnName: Map<string, RawSectorMeta>,
  gateMetaByKey: Map<string, GateZoneMeta>,
): { sectorId: string; clusterId: string; gateMeta?: GateZoneMeta; gateToken?: string } | null {
  if (!rawPath) return null;
  const segments = rawPath
    .split('/')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s && s !== '..' && s !== '.');

  if (segments.length === 0) return null;

  let resolvedCluster: RawClusterMeta | undefined;
  let resolvedSector: RawSectorMeta | undefined;
  let gateToken: string | undefined;

  for (const seg of segments) {
    if (!resolvedCluster && clusterByConnName.has(seg)) {
      resolvedCluster = clusterByConnName.get(seg);
      continue;
    }
    if (!resolvedSector && sectorByConnName.has(seg)) {
      resolvedSector = sectorByConnName.get(seg);
      continue;
    }
    gateToken = seg;
  }

  // Fallback: if path had a cluster connection and cluster has only 1 sector
  if (!resolvedSector && resolvedCluster && resolvedCluster.sectors.length === 1) {
    resolvedSector = resolvedCluster.sectors[0];
  }

  if (!resolvedSector) {
    return null;
  }

  const gateMeta = gateToken
    ? gateMetaByKey.get(`${resolvedSector.id}::${gateToken}`) ?? gateMetaByKey.get(gateToken)
    : undefined;

  return {
    sectorId: resolvedSector.id,
    clusterId: resolvedSector.clusterId,
    gateMeta,
    gateToken,
  };
}

function buildConnectionId(
  type: ConnectionType,
  fromSectorId: string,
  toSectorId: string,
  bidirectional: boolean,
): string {
  if (bidirectional) {
    const [a, b] = [fromSectorId, toSectorId].sort();
    return `${type}:${a}<->${b}`;
  }
  return `${type}:${fromSectorId}->${toSectorId}`;
}

/**
 * Indexes the complete static X4 universe from an initialized `X4VirtualFileSystem`.
 */
export async function indexStaticUniverse(
  vfs: X4VirtualFileSystem,
  options: {
    galaxyMacro?: string;
    onProgress?: IndexProgressCallback;
  } = {},
): Promise<StaticUniverse> {
  const emit = (stage: FenrirIndexProgressEvent['stage'], message: string, percent: number) => {
    options.onProgress?.({ stage, message, percent });
  };

  const summary = vfs.getSummary();
  const warnings: X4VfsWarning[] = [...summary.warnings];

  // 1. Localization
  emit('localization', 'Cargando textos en inglés (t/0001-l044.xml)...', 15);
  const { localization, warnings: locWarnings } = await loadX4Localization(vfs);
  warnings.push(...locWarnings);

  // 2. Macro index
  emit('macros', 'Construyendo índice de macros (index/macros.xml)...', 28);
  const { macroIndex, warnings: macroWarnings } = await loadX4MacroIndex(vfs);
  warnings.push(...macroWarnings);

  const galaxyMacro = macroIndex.resolveGalaxyMacro(options.galaxyMacro ?? DEFAULT_GALAXY_MACRO);

  // 3. Factions and colors
  emit('factions', 'Extrayendo facciones y colores oficiales...', 40);
  const { factions, warnings: factionWarnings } = await extractX4Factions(vfs, localization);
  warnings.push(...factionWarnings);

  // 4. Galaxy, clusters, sectors, zones and connections
  emit('galaxy', `Analizando galaxia (${galaxyMacro}) y clusters...`, 52);
  const macroCache = new MacroDocumentCache(vfs, macroIndex, warnings);
  const galaxyEl = await macroCache.getMacroElement(galaxyMacro, [
    'maps/xu_ep2_universe/galaxy.xml',
  ]);

  if (!galaxyEl) {
    warnings.push({
      code: 'GALAXY_MACRO_NOT_FOUND',
      message: `No se encontró el macro de galaxia "${galaxyMacro}" en el VFS.`,
    });
  }

  const rawClusters: RawClusterMeta[] = [];
  const rawClusterById = new Map<string, RawClusterMeta>();
  const clusterByConnName = new Map<string, RawClusterMeta>();
  const sectorByConnName = new Map<string, RawSectorMeta>();
  const sectorById = new Map<string, RawSectorMeta>();
  const galaxyConnectionEls: Element[] = [];

  if (galaxyEl) {
    const connectionsContainer = findFirstChildByTag(galaxyEl, 'connections');
    for (const connEl of getChildElementsByTag(connectionsContainer, 'connection')) {
      const ref = (getAttr(connEl, 'ref') ?? '').toLowerCase();
      const connName = (getAttr(connEl, 'name') ?? '').toLowerCase();

      if (ref === 'clusters') {
        const macroEl = findFirstChildByTag(connEl, 'macro');
        const clusterMacroId = getAttr(macroEl, 'ref')?.trim().toLowerCase();
        if (!clusterMacroId) continue;

        const pos = readPosition2D(connEl);
        const existingCluster = rawClusterById.get(clusterMacroId);
        if (existingCluster) {
          existingCluster.x = pos.x;
          existingCluster.y = -pos.z;
          if (connName) {
            clusterByConnName.set(connName, existingCluster);
          }
          continue;
        }

        const rawCluster: RawClusterMeta = {
          id: clusterMacroId,
          connectionName: connName || clusterMacroId,
          x: pos.x,
          y: -pos.z,
          sectors: [],
          highwayMacroRefs: [],
        };
        rawClusters.push(rawCluster);
        rawClusterById.set(clusterMacroId, rawCluster);
        if (connName) {
          clusterByConnName.set(connName, rawCluster);
        }
        clusterByConnName.set(clusterMacroId, rawCluster);
      } else {
        galaxyConnectionEls.push(connEl);
      }
    }
  }

  // 5. Inspect each cluster -> sub-sectors -> zones & regions
  emit('sectors', `Extrayendo sectores, zonas y puertas (${rawClusters.length} clusters)...`, 66);
  const gateMetaByKey = new Map<string, GateZoneMeta>();
  const intraClusterConnectionEls: Array<{ cluster: RawClusterMeta; connEl: Element }> = [];

  for (const rawCluster of rawClusters) {
    const clusterEl = await macroCache.getMacroElement(rawCluster.id, [
      'maps/xu_ep2_universe/clusters.xml',
    ]);
    if (!clusterEl) {
      warnings.push({
        code: 'CLUSTER_MACRO_NOT_FOUND',
        message: `No se encontró la definición del cluster "${rawCluster.id}".`,
      });
      continue;
    }

    const clusterConns = findFirstChildByTag(clusterEl, 'connections');
    for (const connEl of getChildElementsByTag(clusterConns, 'connection')) {
      const ref = (getAttr(connEl, 'ref') ?? '').toLowerCase();
      const connName = (getAttr(connEl, 'name') ?? '').toLowerCase();
      const macroEl = findFirstChildByTag(connEl, 'macro');
      const macroRef = getAttr(macroEl, 'ref')?.trim().toLowerCase();

      if (ref === 'sectors' && macroRef) {
        const pos = readPosition2D(connEl);
        const existingSector = sectorById.get(macroRef);
        if (existingSector) {
          existingSector.offsetX = pos.x;
          existingSector.offsetY = -pos.z;
          if (connName) {
            sectorByConnName.set(connName, existingSector);
          }
          continue;
        }

        const rawSector: RawSectorMeta = {
          id: macroRef,
          clusterId: rawCluster.id,
          connectionName: connName || macroRef,
          offsetX: pos.x,
          offsetY: -pos.z,
          zoneRefs: new Map(),
          regionRefs: [],
        };
        rawCluster.sectors.push(rawSector);
        sectorById.set(macroRef, rawSector);
        if (connName) {
          sectorByConnName.set(connName, rawSector);
        }
        sectorByConnName.set(macroRef, rawSector);
      } else if (ref === 'sechighways' || ref === 'superhighways' || ref === 'sectorhighways') {
        const inlineConns = findFirstChildByTag(macroEl, 'connections');
        if (inlineConns) {
          intraClusterConnectionEls.push({ cluster: rawCluster, connEl });
        } else if (macroRef) {
          rawCluster.highwayMacroRefs.push(macroRef);
        } else {
          intraClusterConnectionEls.push({ cluster: rawCluster, connEl });
        }
      } else if (ref === 'destination' || getAttr(connEl, 'path')) {
        intraClusterConnectionEls.push({ cluster: rawCluster, connEl });
      }
    }

    // Load each sector macro for zones and resource regions
    for (const rawSector of rawCluster.sectors) {
      const sectorEl = await macroCache.getMacroElement(rawSector.id, [
        'maps/xu_ep2_universe/sectors.xml',
      ]);
      if (!sectorEl) continue;

      const sectorConns = findFirstChildByTag(sectorEl, 'connections');
      for (const connEl of getChildElementsByTag(sectorConns, 'connection')) {
        const ref = (getAttr(connEl, 'ref') ?? '').toLowerCase();
        const connName = (getAttr(connEl, 'name') ?? '').toLowerCase();
        const macroEl = findFirstChildByTag(connEl, 'macro');
        const macroRef = getAttr(macroEl, 'ref')?.trim().toLowerCase();

        if (ref === 'zones' && macroRef) {
          rawSector.zoneRefs.set(connName || macroRef, macroRef);
        } else if (ref === 'regions') {
          const propsEl = findFirstChildByTag(macroEl ?? connEl, 'properties');
          const regionEl =
            findFirstChildByTag(propsEl, 'region') ?? findFirstChildByTag(connEl, 'region');
          const regionRef = getAttr(regionEl, 'ref')?.trim().toLowerCase() ?? macroRef;
          if (regionRef) {
            rawSector.regionRefs.push(regionRef);
          }
        }
      }

      // Inspect zones to discover gate/accelerator/superhighway types and initial active status
      for (const zoneMacroId of rawSector.zoneRefs.values()) {
        const zoneEl = await macroCache.getMacroElement(zoneMacroId, [
          'maps/xu_ep2_universe/zones.xml',
        ]);
        if (!zoneEl) continue;

        const zoneConns = findFirstChildByTag(zoneEl, 'connections');
        for (const zConn of getChildElementsByTag(zoneConns, 'connection')) {
          const zRef = (getAttr(zConn, 'ref') ?? '').toLowerCase();
          const zConnName = (getAttr(zConn, 'name') ?? '').toLowerCase();
          const zMacroEl = findFirstChildByTag(zConn, 'macro');
          const zMacroRef = (getAttr(zMacroEl, 'ref') ?? '').toLowerCase();

          const isPortal =
            zRef === 'gates' ||
            zRef === 'accelerators' ||
            zRef === 'superhighways' ||
            zMacroRef.includes('gate') ||
            zMacroRef.includes('accelerator') ||
            zMacroRef.includes('superhighway');

          if (!isPortal) continue;

          const propsEl = findFirstChildByTag(zMacroEl ?? zConn, 'properties');
          const stateEl =
            findFirstChildByTag(propsEl, 'state') ?? findFirstChildByTag(propsEl, 'gate');
          const initiallyActive = parseBoolAttr(
            stateEl ?? zMacroEl ?? zConn,
            'active',
            true,
          );

          const type = classifyConnectionType(`${zRef} ${zMacroRef} ${zConnName}`, 'jumpgate');
          const meta: GateZoneMeta = {
            sectorId: rawSector.id,
            clusterId: rawSector.clusterId,
            type,
            initiallyActive,
          };

          if (zConnName) {
            gateMetaByKey.set(`${rawSector.id}::${zConnName}`, meta);
            gateMetaByKey.set(zConnName, meta);
          }
        }
      }
    }
  }

  // 6. Resolve connections (inter-cluster in galaxy.xml + intra-cluster in clusters.xml / highways)
  const connectionsById = new Map<string, SectorConnection>();

  const registerConnection = (
    fromSectorId: string,
    toSectorId: string,
    type: ConnectionType,
    initiallyActive: boolean,
    bidirectional: boolean,
  ) => {
    if (fromSectorId === toSectorId) return;
    const fromSector = sectorById.get(fromSectorId);
    const toSector = sectorById.get(toSectorId);
    if (!fromSector || !toSector) return;

    const id = buildConnectionId(type, fromSectorId, toSectorId, bidirectional);
    const existing = connectionsById.get(id);
    if (existing) {
      // If either side reports inactive, keep inactive; otherwise preserve active
      existing.initiallyActive = existing.initiallyActive && initiallyActive;
      return;
    }

    connectionsById.set(id, {
      id,
      type,
      fromSectorId,
      toSectorId,
      fromClusterId: fromSector.clusterId,
      toClusterId: toSector.clusterId,
      intraCluster: fromSector.clusterId === toSector.clusterId,
      initiallyActive,
      bidirectional,
    });
  };

  // 6a. Galaxy-level connections
  for (const connEl of galaxyConnectionEls) {
    const connName = getAttr(connEl, 'name') ?? '';
    const ref = (getAttr(connEl, 'ref') ?? '').toLowerCase();
    const pathA = getAttr(connEl, 'path');
    const macroEl = findFirstChildByTag(connEl, 'macro');
    const pathB = getAttr(macroEl, 'path');

    if (pathA && pathB) {
      const sideA = resolvePathToSectorAndGate(
        pathA,
        clusterByConnName,
        sectorByConnName,
        gateMetaByKey,
      );
      const sideB = resolvePathToSectorAndGate(
        pathB,
        clusterByConnName,
        sectorByConnName,
        gateMetaByKey,
      );
      if (sideA && sideB) {
        const propsEl = findFirstChildByTag(macroEl ?? connEl, 'properties');
        const stateEl =
          findFirstChildByTag(propsEl, 'state') ?? findFirstChildByTag(propsEl, 'gate');
        const connActive = parseBoolAttr(stateEl ?? macroEl ?? connEl, 'active', true);
        const initiallyActive =
          connActive &&
          (sideA.gateMeta?.initiallyActive ?? true) &&
          (sideB.gateMeta?.initiallyActive ?? true);

        const type =
          sideA.gateMeta?.type ??
          sideB.gateMeta?.type ??
          classifyConnectionType(`${connName} ${ref} ${pathA} ${pathB}`, 'jumpgate');

        registerConnection(sideA.sectorId, sideB.sectorId, type, initiallyActive, true);
      }
      continue;
    }

    // Highway macro referenced from galaxy.xml
    const macroRef = getAttr(macroEl, 'ref')?.trim().toLowerCase();
    if (macroRef && (ref.includes('highway') || macroRef.includes('highway'))) {
      const hwEl = await macroCache.getMacroElement(macroRef, [
        'maps/xu_ep2_universe/sechighways.xml',
        'maps/xu_ep2_universe/zonehighways.xml',
      ]);
      if (hwEl) {
        const hwConns = findFirstChildByTag(hwEl, 'connections');
        let entryPath: string | null = null;
        let exitPath: string | null = null;
        for (const hc of getChildElementsByTag(hwConns, 'connection')) {
          const hRef = (getAttr(hc, 'ref') ?? '').toLowerCase();
          const hMacro = findFirstChildByTag(hc, 'macro');
          const p = getAttr(hMacro, 'path') ?? getAttr(hc, 'path');
          if (hRef === 'entrypoint') entryPath = p;
          if (hRef === 'exitpoint') exitPath = p;
        }
        const sideA = resolvePathToSectorAndGate(
          entryPath,
          clusterByConnName,
          sectorByConnName,
          gateMetaByKey,
        );
        const sideB = resolvePathToSectorAndGate(
          exitPath,
          clusterByConnName,
          sectorByConnName,
          gateMetaByKey,
        );
        if (sideA && sideB) {
          registerConnection(sideA.sectorId, sideB.sectorId, 'superhighway', true, true);
        }
      }
    }
  }

  // 6b. Intra-cluster connections (direct path connections + inline sechighways + superhighway macros)
  for (const { connEl } of intraClusterConnectionEls) {
    const connName = getAttr(connEl, 'name') ?? '';
    const connRef = (getAttr(connEl, 'ref') ?? '').toLowerCase();
    const pathA = getAttr(connEl, 'path');
    const macroEl = findFirstChildByTag(connEl, 'macro');
    const pathB = getAttr(macroEl, 'path');

    if (pathA && pathB) {
      const sideA = resolvePathToSectorAndGate(
        pathA,
        clusterByConnName,
        sectorByConnName,
        gateMetaByKey,
      );
      const sideB = resolvePathToSectorAndGate(
        pathB,
        clusterByConnName,
        sectorByConnName,
        gateMetaByKey,
      );
      if (!sideA || !sideB) continue;

      const initiallyActive =
        parseBoolAttr(macroEl ?? connEl, 'active', true) &&
        (sideA.gateMeta?.initiallyActive ?? true) &&
        (sideB.gateMeta?.initiallyActive ?? true);

      const type =
        sideA.gateMeta?.type ??
        sideB.gateMeta?.type ??
        classifyConnectionType(`${connName} ${pathA} ${pathB}`, 'superhighway');

      registerConnection(sideA.sectorId, sideB.sectorId, type, initiallyActive, true);
      continue;
    }

    // Inline superhighway / sechighway endpoints inside cluster connection macro
    const inlineConns = findFirstChildByTag(macroEl, 'connections');
    if (inlineConns) {
      let entryPath: string | null = null;
      let exitPath: string | null = null;
      for (const hc of getChildElementsByTag(inlineConns, 'connection')) {
        const hRef = (getAttr(hc, 'ref') ?? '').toLowerCase();
        const hMacro = findFirstChildByTag(hc, 'macro');
        const p = getAttr(hMacro, 'path') ?? getAttr(hc, 'path');
        if (hRef === 'entrypoint') entryPath = p;
        if (hRef === 'exitpoint') exitPath = p;
      }

      const sideA = resolvePathToSectorAndGate(
        entryPath,
        clusterByConnName,
        sectorByConnName,
        gateMetaByKey,
      );
      const sideB = resolvePathToSectorAndGate(
        exitPath,
        clusterByConnName,
        sectorByConnName,
        gateMetaByKey,
      );
      if (sideA && sideB) {
        const initiallyActive =
          parseBoolAttr(macroEl ?? connEl, 'active', true) &&
          (sideA.gateMeta?.initiallyActive ?? true) &&
          (sideB.gateMeta?.initiallyActive ?? true);
        const type = classifyConnectionType(`${connName} ${connRef}`, 'superhighway');
        registerConnection(sideA.sectorId, sideB.sectorId, type, initiallyActive, true);
      }
    }
  }

  for (const rawCluster of rawClusters) {
    for (const hwMacroRef of rawCluster.highwayMacroRefs) {
      const hwEl = await macroCache.getMacroElement(hwMacroRef, [
        'maps/xu_ep2_universe/sechighways.xml',
        'maps/xu_ep2_universe/zonehighways.xml',
      ]);
      if (!hwEl) continue;

      const hwConns = findFirstChildByTag(hwEl, 'connections');
      let entryPath: string | null = null;
      let exitPath: string | null = null;
      for (const hc of getChildElementsByTag(hwConns, 'connection')) {
        const hRef = (getAttr(hc, 'ref') ?? '').toLowerCase();
        const hMacro = findFirstChildByTag(hc, 'macro');
        const p = getAttr(hMacro, 'path') ?? getAttr(hc, 'path');
        if (hRef === 'entrypoint') entryPath = p;
        if (hRef === 'exitpoint') exitPath = p;
      }

      const sideA = resolvePathToSectorAndGate(
        entryPath,
        clusterByConnName,
        sectorByConnName,
        gateMetaByKey,
      );
      const sideB = resolvePathToSectorAndGate(
        exitPath,
        clusterByConnName,
        sectorByConnName,
        gateMetaByKey,
      );
      if (sideA && sideB) {
        registerConnection(sideA.sectorId, sideB.sectorId, 'superhighway', true, true);
      }
    }
  }

  // 7. Map defaults, God owners, and Region resources
  emit('resources', 'Calculando propietarios iniciales, luz solar y materias primas...', 82);
  const zoneMacroToSectorId = new Map<string, string>();
  const knownSectorIds = new Set<string>();
  for (const rawCluster of rawClusters) {
    for (const rawSector of rawCluster.sectors) {
      knownSectorIds.add(rawSector.id);
      for (const zoneMacroId of rawSector.zoneRefs.values()) {
        zoneMacroToSectorId.set(zoneMacroId, rawSector.id);
      }
    }
  }

  const [mapDefaults, godOwners, { catalog: resourceCatalog, warnings: resWarnings }] =
    await Promise.all([
      loadMapDefaults(vfs, localization, warnings),
      loadGodSectorOwners(vfs, warnings, zoneMacroToSectorId, knownSectorIds),
      loadX4RegionResources(vfs),
    ]);
  warnings.push(...resWarnings);

  const clusters: ClusterDefinition[] = [];
  const sectors: SectorDefinition[] = [];

  for (const rawCluster of rawClusters) {
    const clusterDefault = mapDefaults.get(rawCluster.id);
    const firstSectorDefault = rawCluster.sectors[0]
      ? mapDefaults.get(rawCluster.sectors[0].id)
      : undefined;

    const clusterName =
      clusterDefault?.name ?? firstSectorDefault?.name ?? rawCluster.id;

    clusters.push({
      id: rawCluster.id,
      name: clusterName,
      x: rawCluster.x,
      y: rawCluster.y,
      sectorIds: rawCluster.sectors.map((s) => s.id),
    });

    for (const rawSector of rawCluster.sectors) {
      const sectorDefault = mapDefaults.get(rawSector.id);
      const godOwner = godOwners.get(rawSector.id) ?? null;

      let ownerFactionId: string | null = null;
      let ownerSource: SectorOwnerSource = 'none';

      if (sectorDefault?.ownerFactionId) {
        ownerFactionId = sectorDefault.ownerFactionId;
        ownerSource = 'mapdefaults';
      } else if (godOwner) {
        ownerFactionId = godOwner;
        ownerSource = 'god';
      }

      const sunlight = sectorDefault?.sunlight ?? clusterDefault?.sunlight ?? 100;
      const resources = accumulateSectorResources(
        rawSector.regionRefs,
        resourceCatalog,
        sectorDefault?.resourceAreas ?? [],
      );

      sectors.push({
        id: rawSector.id,
        clusterId: rawCluster.id,
        name: sectorDefault?.name ?? clusterName,
        offsetX: rawSector.offsetX,
        offsetY: rawSector.offsetY,
        ownerFactionId,
        ownerSource,
        sunlight,
        resources,
      });
    }
  }

  clusters.sort((a, b) => a.id.localeCompare(b.id));
  sectors.sort((a, b) => a.id.localeCompare(b.id));
  const connections = Array.from(connectionsById.values()).sort((a, b) =>
    a.id.localeCompare(b.id),
  );

  const hexMetrics = computeHexMetrics(clusters);

  const universe: StaticUniverse = {
    schemaVersion: STATIC_UNIVERSE_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    galaxyMacro,
    extensions: summary.enabledExtensions.map((ext) => ({
      id: ext.id,
      name: ext.name,
      version: ext.version,
      isOfficialDlc: ext.isOfficialDlc,
    })),
    hexMetrics,
    factions,
    clusters,
    sectors,
    connections,
    warnings,
  };

  return StaticUniverseSchema.parse(universe);
}
