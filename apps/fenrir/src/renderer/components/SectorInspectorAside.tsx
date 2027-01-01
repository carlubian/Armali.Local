import { useMemo } from 'react';
import { Icon, IconButton, Pill } from '@armali/ui';
import type { WorkspaceInfo } from '@armali/runtime';
import type {
  FenrirLocalConfigStatus,
  FenrirScreenId,
  FenrirWorkspaceStatus,
  MapHighlightMode,
  SaveMapColorMode,
} from '../../shared/config.js';
import {
  classifyDiplomaticStanding,
  formatDiplomacyValue,
  formatPlayTime,
} from '../../shared/diplomacy.js';
import type {
  FenrirSaveAnalyzeProgressEvent,
  SaveCatalogStatus,
  SaveSummary,
} from '../../shared/saves.js';
import {
  RESOURCE_WARE_IDS,
  type ConnectionType,
  type FactionDefinition,
  type FenrirIndexProgressEvent,
  type SectorConnection,
  type SectorDefinition,
  type StaticUniverse,
} from '../../shared/universe.js';
import type { X4VfsSummary } from '../../shared/vfs.js';
import type { FenrirSyncState } from '../hooks/useFenrirConfig.js';
import {
  RESOURCE_META,
  formatCompactAmount,
  formatSunlightPercent,
} from '../map/highlights.js';

export interface SectorInspectorAsideProps {
  screen: FenrirScreenId;
  workspace: WorkspaceInfo | undefined;
  fenrirWorkspace: FenrirWorkspaceStatus | undefined;
  localConfig: FenrirLocalConfigStatus | undefined;
  vfsSummary: X4VfsSummary | null | undefined;
  vfsLoading: boolean;
  staticUniverse: StaticUniverse | null | undefined;
  staticUniverseError: string | null | undefined;
  isRefreshingUniverse: boolean;
  indexProgress: FenrirIndexProgressEvent | null;
  activeSave: SaveSummary | null | undefined;
  activeSaveStatus: SaveCatalogStatus | null;
  activeSaveError: string | null | undefined;
  isAnalyzingSave: boolean;
  saveAnalyzeProgress: FenrirSaveAnalyzeProgressEvent | null;
  saveColorMode: SaveMapColorMode;
  referenceFactionId: string;
  sync: FenrirSyncState;
  selectedSectorId: string | null;
  highlightMode: MapHighlightMode;
  onClearSelection: () => void;
  onNavigateToSector: (sectorId: string) => void;
}

const NEUTRAL_COLOR_HEX = '#64748b';

const CONNECTION_TYPE_META: Record<ConnectionType, { label: string; hue: 'sky' | 'apricot' | 'iris' }> = {
  jumpgate: { label: 'Jump Gate', hue: 'sky' },
  accelerator: { label: 'Accelerator', hue: 'apricot' },
  superhighway: { label: 'Superhighway', hue: 'iris' },
};

interface ResolvedConnectionItem {
  connection: SectorConnection;
  targetSector: SectorDefinition;
  targetFaction: FactionDefinition | undefined;
}

export function SectorInspectorAside({
  screen,
  workspace,
  fenrirWorkspace,
  localConfig,
  vfsSummary,
  vfsLoading,
  staticUniverse,
  staticUniverseError,
  isRefreshingUniverse,
  indexProgress,
  activeSave,
  activeSaveStatus,
  activeSaveError,
  isAnalyzingSave,
  saveAnalyzeProgress,
  saveColorMode,
  referenceFactionId,
  sync,
  selectedSectorId,
  highlightMode,
  onClearSelection,
  onNavigateToSector,
}: SectorInspectorAsideProps) {
  const extensionsList = staticUniverse?.extensions ?? vfsSummary?.enabledExtensions ?? [];
  const warningsList = staticUniverse?.warnings ?? vfsSummary?.warnings ?? [];
  const totalWarnings = warningsList.length;

  const lookup = useMemo(() => {
    if (!staticUniverse) return null;
    const factionById = new Map<string, FactionDefinition>();
    for (const f of staticUniverse.factions) {
      factionById.set(f.id, f);
    }
    const sectorById = new Map<string, SectorDefinition>();
    for (const s of staticUniverse.sectors) {
      sectorById.set(s.id, s);
    }
    const clusterById = new Map(staticUniverse.clusters.map((c) => [c.id, c]));

    const maxResourceByWare = new Map<string, number>();
    let maxSunlight = 100;
    for (const s of staticUniverse.sectors) {
      if (s.sunlight > maxSunlight) maxSunlight = s.sunlight;
      for (const ware of RESOURCE_WARE_IDS) {
        const val = s.resources[ware];
        if (val > (maxResourceByWare.get(ware) ?? 0)) {
          maxResourceByWare.set(ware, val);
        }
      }
    }

    return { factionById, sectorById, clusterById, maxResourceByWare, maxSunlight };
  }, [staticUniverse]);

  const isSaveOverlayActive = screen === 'save' && Boolean(activeSave);

  const missingStaticSectorsCount = useMemo(() => {
    if (!activeSave || !lookup) return 0;
    let missing = 0;
    for (const sectorId of Object.keys(activeSave.sectors)) {
      if (!lookup.sectorById.has(sectorId)) {
        missing += 1;
      }
    }
    return missing;
  }, [activeSave, lookup]);

  const selectedSector =
    selectedSectorId && lookup ? lookup.sectorById.get(selectedSectorId) ?? null : null;
  const selectedCluster =
    selectedSector && lookup ? lookup.clusterById.get(selectedSector.clusterId) ?? null : null;
  const selectedSaveState =
    selectedSector && isSaveOverlayActive && activeSave
      ? activeSave.sectors[selectedSector.id]
      : undefined;
  const effectiveOwnerFactionId =
    selectedSector
      ? selectedSaveState !== undefined
        ? selectedSaveState.ownerFactionId
        : selectedSector.ownerFactionId
      : null;
  const isContested = selectedSaveState?.contested ?? false;
  const selectedFaction =
    effectiveOwnerFactionId && lookup
      ? lookup.factionById.get(effectiveOwnerFactionId) ?? null
      : null;
  const initialStaticFaction =
    selectedSector?.ownerFactionId && lookup
      ? lookup.factionById.get(selectedSector.ownerFactionId) ?? null
      : null;
  const ownerChangedFromStatic =
    isSaveOverlayActive &&
    selectedSector !== null &&
    selectedSaveState !== undefined &&
    effectiveOwnerFactionId !== selectedSector.ownerFactionId;

  const selectedDiplomacy = useMemo(() => {
    if (!selectedSector || !lookup || !isSaveOverlayActive || !activeSave) return null;
    if (saveColorMode !== 'diplomacy') return null;
    return classifyDiplomaticStanding(
      referenceFactionId,
      effectiveOwnerFactionId,
      activeSave,
      lookup.factionById,
    );
  }, [
    selectedSector,
    lookup,
    isSaveOverlayActive,
    activeSave,
    saveColorMode,
    referenceFactionId,
    effectiveOwnerFactionId,
  ]);

  const referenceFactionName = useMemo(() => {
    if (referenceFactionId === 'player') {
      return activeSave?.metadata.playerName
        ? `Jugador (${activeSave.metadata.playerName})`
        : 'Jugador';
    }
    return lookup?.factionById.get(referenceFactionId)?.name ?? referenceFactionId;
  }, [referenceFactionId, activeSave?.metadata.playerName, lookup]);

  const connectedSectors = useMemo<ResolvedConnectionItem[]>(() => {
    if (!selectedSector || !staticUniverse || !lookup) return [];
    const items: ResolvedConnectionItem[] = [];
    for (const conn of staticUniverse.connections) {
      let targetId: string | null = null;
      if (conn.fromSectorId === selectedSector.id) {
        targetId = conn.toSectorId;
      } else if (conn.bidirectional && conn.toSectorId === selectedSector.id) {
        targetId = conn.fromSectorId;
      }
      if (!targetId) continue;
      const targetSector = lookup.sectorById.get(targetId);
      if (!targetSector) continue;
      const targetSaveState =
        isSaveOverlayActive && activeSave ? activeSave.sectors[targetSector.id] : undefined;
      const targetOwnerId =
        targetSaveState !== undefined ? targetSaveState.ownerFactionId : targetSector.ownerFactionId;
      const targetFaction = targetOwnerId ? lookup.factionById.get(targetOwnerId) : undefined;
      items.push({ connection: conn, targetSector, targetFaction });
    }
    items.sort((a, b) => {
      if (a.connection.initiallyActive !== b.connection.initiallyActive) {
        return a.connection.initiallyActive ? -1 : 1;
      }
      return a.targetSector.name.localeCompare(b.targetSector.name);
    });
    return items;
  }, [selectedSector, staticUniverse, lookup, isSaveOverlayActive, activeSave]);

  // Render selected sector details
  if (selectedSector && lookup) {
    const ownerHex = selectedFaction?.color.hex ?? NEUTRAL_COLOR_HEX;
    const sunlightRatio = Math.min(1, selectedSector.sunlight / Math.max(100, lookup.maxSunlight));
    const hasAnyResource = RESOURCE_WARE_IDS.some((ware) => selectedSector.resources[ware] > 0);
    const clusterDiffers =
      selectedCluster && selectedCluster.name.toLowerCase() !== selectedSector.name.toLowerCase();

    return (
      <div className="flex flex-col gap-4 p-4 text-sm">
        {/* Sector Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <span
                className="h-3 w-3 shrink-0 rounded-full"
                style={{
                  backgroundColor: ownerHex,
                  boxShadow: `0 0 0 2px ${ownerHex}40`,
                }}
              />
              <h3 className="truncate text-base font-semibold" title={selectedSector.name}>
                {selectedSector.name}
              </h3>
            </div>
            {clusterDiffers && selectedCluster && (
              <span className="pl-5 text-xs" style={{ color: 'var(--ink-muted)' }}>
                Cluster: {selectedCluster.name}
              </span>
            )}
          </div>
          <IconButton
            icon="x"
            label="Cerrar selección"
            variant="quiet"
            size="sm"
            onClick={onClearSelection}
          />
        </div>

        {/* Owner Faction */}
        <div
          className="flex flex-col gap-2 rounded-lg p-3"
          style={{
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255,255,255,0.06)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div
              className="text-xs font-semibold uppercase tracking-wide"
              style={{ color: 'var(--ink-muted)' }}
            >
              {isSaveOverlayActive ? 'Propietario actual' : 'Propietario inicial'}
            </div>
            {isContested && (
              <Pill hue="apricot" dot>
                En disputa
              </Pill>
            )}
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="h-3.5 w-3.5 shrink-0 rounded"
                style={{ backgroundColor: ownerHex }}
              />
              <span className="truncate font-medium">
                {selectedFaction
                  ? selectedFaction.name
                  : effectiveOwnerFactionId
                    ? effectiveOwnerFactionId
                    : 'Neutral (Sin propietario)'}
              </span>
            </div>
            {selectedFaction?.shortName && (
              <Pill hue="neutral">{selectedFaction.shortName}</Pill>
            )}
          </div>
          {ownerChangedFromStatic && (
            <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
              Al inicio de partida:{' '}
              <span className="font-medium">
                {initialStaticFaction ? initialStaticFaction.name : 'Neutral'}
              </span>
            </div>
          )}
        </div>

        {/* Diplomatic Standing (Analyze Save -> Diplomacy mode) */}
        {selectedDiplomacy && (
          <div
            className="flex flex-col gap-2 rounded-lg p-3"
            style={{
              background: 'rgba(255, 255, 255, 0.03)',
              border: `1px solid ${selectedDiplomacy.tier.colorHex}55`,
            }}
          >
            <div
              className="text-xs font-semibold uppercase tracking-wide"
              style={{ color: 'var(--ink-muted)' }}
            >
              Diplomacia ({referenceFactionName})
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className="h-3 w-3 shrink-0 rounded-full"
                  style={{ backgroundColor: selectedDiplomacy.tier.colorHex }}
                />
                <span className="font-medium">{selectedDiplomacy.tier.label}</span>
              </div>
              {selectedDiplomacy.uiValue !== null && (
                <span
                  className="rounded px-2 py-0.5 font-mono text-xs font-semibold"
                  style={{
                    backgroundColor: `${selectedDiplomacy.tier.colorHex}24`,
                    color: selectedDiplomacy.tier.colorHex,
                  }}
                >
                  {selectedDiplomacy.tier.id === 'self'
                    ? 'Propia'
                    : formatDiplomacyValue(selectedDiplomacy.uiValue)}
                </span>
              )}
            </div>
            {selectedDiplomacy.source === 'static' && (
              <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                Valor base tomado del índice estático (sin override en el save).
              </div>
            )}
          </div>
        )}

        {/* Sunlight */}
        <div
          className="flex flex-col gap-2 rounded-lg p-3"
          style={{
            background:
              highlightMode === 'sunlight'
                ? 'rgba(251, 191, 36, 0.08)'
                : 'rgba(255, 255, 255, 0.03)',
            border:
              highlightMode === 'sunlight'
                ? '1px solid rgba(251, 191, 36, 0.35)'
                : '1px solid rgba(255,255,255,0.06)',
          }}
        >
          <div className="flex items-center justify-between text-xs">
            <span
              className="font-semibold uppercase tracking-wide"
              style={{ color: 'var(--ink-muted)' }}
            >
              Luz solar
            </span>
            <span className="font-mono text-sm font-semibold" style={{ color: '#fbbf24' }}>
              {formatSunlightPercent(selectedSector.sunlight)}
            </span>
          </div>
          <div
            className="h-1.5 w-full overflow-hidden rounded-full"
            style={{ background: 'rgba(148, 163, 184, 0.16)' }}
          >
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${Math.max(4, Math.round(sunlightRatio * 100))}%`,
                background: 'linear-gradient(90deg, #f59e0b, #fde047)',
              }}
            />
          </div>
        </div>

        {/* Raw Materials */}
        <div
          className="flex flex-col gap-2 rounded-lg p-3"
          style={{
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255,255,255,0.06)',
          }}
        >
          <div className="flex items-center justify-between">
            <span
              className="text-xs font-semibold uppercase tracking-wide"
              style={{ color: 'var(--ink-muted)' }}
            >
              Materias primas
            </span>
            <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
              Cantidad agregada
            </span>
          </div>

          {!hasAnyResource ? (
            <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
              Este sector no contiene regiones de materias primas registradas.
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {RESOURCE_WARE_IDS.map((ware) => {
                const amount = selectedSector.resources[ware];
                const meta = RESOURCE_META[ware];
                const maxForWare = lookup.maxResourceByWare.get(ware) ?? 0;
                const ratio =
                  amount > 0 && maxForWare > 0
                    ? Math.log1p(amount) / Math.log1p(maxForWare)
                    : 0;
                const isHighlightedWare = highlightMode === ware;

                return (
                  <div
                    key={ware}
                    className="flex flex-col gap-1 rounded-md px-1.5 py-1"
                    style={{
                      background: isHighlightedWare ? 'rgba(56, 189, 248, 0.12)' : 'transparent',
                      opacity: amount > 0 ? 1 : 0.45,
                    }}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: meta.colorHex }}
                        />
                        <span>{meta.shortLabel}</span>
                      </span>
                      <span className="font-mono font-medium">
                        {amount > 0 ? formatCompactAmount(amount) : '—'}
                      </span>
                    </div>
                    {amount > 0 && (
                      <div
                        className="h-1 w-full overflow-hidden rounded-full"
                        style={{ background: 'rgba(148, 163, 184, 0.14)' }}
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(6, Math.round(ratio * 100))}%`,
                            backgroundColor: meta.colorHex,
                          }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Clickable Connected Sectors */}
        <div
          className="flex flex-col gap-2 rounded-lg p-3"
          style={{
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255,255,255,0.06)',
          }}
        >
          <div className="flex items-center justify-between">
            <span
              className="text-xs font-semibold uppercase tracking-wide"
              style={{ color: 'var(--ink-muted)' }}
            >
              Sectores conectados
            </span>
            <Pill hue="sky">{connectedSectors.length}</Pill>
          </div>

          {connectedSectors.length === 0 ? (
            <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
              Sin conexiones registradas.
            </p>
          ) : (
            <div className="flex flex-col gap-1">
              {connectedSectors.map(({ connection, targetSector, targetFaction }) => {
                const typeMeta = CONNECTION_TYPE_META[connection.type];
                return (
                  <button
                    key={`${connection.id}:${targetSector.id}`}
                    type="button"
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-white/5"
                    style={{ border: '1px solid rgba(148, 163, 184, 0.12)' }}
                    onClick={() => onNavigateToSector(targetSector.id)}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{
                          backgroundColor: targetFaction?.color.hex ?? NEUTRAL_COLOR_HEX,
                        }}
                      />
                      <span className="truncate font-medium">{targetSector.name}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {!connection.initiallyActive && <Pill hue="neutral">Inactiva</Pill>}
                      <Pill hue={typeMeta.hue}>{typeMeta.label}</Pill>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-1 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
          Macro: <span className="font-mono">{selectedSector.id}</span>
        </div>
      </div>
    );
  }

  // Default state: no sector selected -> Universe & diagnostics overview
  return (
    <div className="flex flex-col gap-4 p-4 text-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium">
          <Icon name="info" size={16} />
          <span>Inspector de sector</span>
        </div>
        <Pill hue="sky">Sin selección</Pill>
      </div>

      <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
        {staticUniverse
          ? 'Haz clic en cualquier sector del mapa o pulsa Ctrl+F para inspeccionar su propietario, luz solar, materias primas y conexiones.'
          : 'Indexa el universo estático con "Refrescar datos" para activar el mapa interactivo de la galaxia.'}
      </p>

      <div
        className="flex flex-col gap-2.5 rounded-lg p-3"
        style={{ background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255,255,255,0.06)' }}
      >
        <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
          Índice estático
        </div>
        <div className="flex items-center justify-between text-xs">
          <span style={{ color: 'var(--ink-muted)' }}>Estado</span>
          <Pill
            hue={
              isRefreshingUniverse
                ? 'sky'
                : staticUniverse
                  ? 'mint'
                  : staticUniverseError
                    ? 'apricot'
                    : 'neutral'
            }
            dot
          >
            {isRefreshingUniverse
              ? `Indexando (${indexProgress?.percent ?? 0}%)`
              : staticUniverse
                ? 'Indexado'
                : staticUniverseError
                  ? 'Error de validación'
                  : 'Sin indexar'}
          </Pill>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span style={{ color: 'var(--ink-muted)' }}>Sectores / Clusters</span>
          <span>
            {staticUniverse
              ? `${staticUniverse.sectors.length} / ${staticUniverse.clusters.length}`
              : '0 / 0'}
          </span>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span style={{ color: 'var(--ink-muted)' }}>Conexiones / Facciones</span>
          <span>
            {staticUniverse
              ? `${staticUniverse.connections.length} / ${staticUniverse.factions.length}`
              : '0 / 0'}
          </span>
        </div>
        {staticUniverse && (
          <div className="flex items-center justify-between text-xs">
            <span style={{ color: 'var(--ink-muted)' }}>Último refresco</span>
            <span>{new Date(staticUniverse.generatedAt).toLocaleString()}</span>
          </div>
        )}
        <div className="flex items-center justify-between text-xs">
          <span style={{ color: 'var(--ink-muted)' }}>Extensiones habilitadas</span>
          <span>
            {vfsLoading && !staticUniverse
              ? 'Escaneando...'
              : `${extensionsList.length}`}
          </span>
        </div>
        {vfsSummary && (
          <div className="flex items-center justify-between text-xs">
            <span style={{ color: 'var(--ink-muted)' }}>Catálogos base / Archivos VFS</span>
            <span>
              {vfsSummary.baseCatalogCount} / {vfsSummary.totalEntries.toLocaleString()}
            </span>
          </div>
        )}
        {extensionsList.length > 0 && (
          <div className="mt-1 flex max-h-36 flex-col gap-1 overflow-y-auto pr-1">
            {extensionsList.map((ext) => (
              <div
                key={ext.id}
                className="flex items-center justify-between gap-2 text-xs"
                title={ext.version ? `${ext.id} (v${ext.version})` : ext.id}
              >
                <span className="truncate">{ext.name}</span>
                <Pill hue={ext.isOfficialDlc ? 'sky' : 'neutral'}>
                  {ext.isOfficialDlc ? 'DLC' : 'Mod'}
                </Pill>
              </div>
            ))}
          </div>
        )}
        {totalWarnings > 0 && (
          <details className="mt-1 text-xs">
            <summary
              className="cursor-pointer select-none font-medium"
              style={{ color: 'var(--apricot-ink, #f59e0b)' }}
            >
              {totalWarnings} aviso(s) durante el escaneo/indexado
            </summary>
            <div className="mt-1.5 flex max-h-40 flex-col gap-1.5 overflow-y-auto pr-1 text-[11px]">
              {warningsList.slice(0, 30).map((w, idx) => (
                <div
                  key={`${w.code}-${idx}`}
                  className="rounded p-1.5"
                  style={{
                    background: 'rgba(245, 158, 11, 0.08)',
                    border: '1px solid rgba(245, 158, 11, 0.2)',
                  }}
                >
                  <div className="font-mono text-[10px] opacity-80">
                    {w.code}
                    {w.source ? ` · ${w.source}` : ''}
                  </div>
                  <div className="mt-0.5 break-words" style={{ color: 'var(--ink-muted)' }}>
                    {w.message}
                  </div>
                </div>
              ))}
              {warningsList.length > 30 && (
                <div className="text-[10px]" style={{ color: 'var(--ink-muted)' }}>
                  ...y {warningsList.length - 30} aviso(s) más.
                </div>
              )}
            </div>
          </details>
        )}
      </div>

      {screen === 'save' && (
        <div
          className="flex flex-col gap-2.5 rounded-lg p-3"
          style={{ background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255,255,255,0.06)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
              Partida guardada
            </div>
            {isAnalyzingSave ? (
              <Pill hue="sky" dot>
                Analizando ({saveAnalyzeProgress?.percent ?? 0}%)
              </Pill>
            ) : activeSave ? (
              <Pill
                hue={
                  activeSaveStatus === 'fresh'
                    ? 'mint'
                    : activeSaveStatus === 'stale'
                      ? 'apricot'
                      : 'sky'
                }
                dot
              >
                {activeSaveStatus === 'fresh'
                  ? 'Actualizado'
                  : activeSaveStatus === 'stale'
                    ? 'Archivo modificado'
                    : 'Solo resumen'}
              </Pill>
            ) : (
              <Pill hue="neutral">Sin cargar</Pill>
            )}
          </div>

          {activeSaveError && (
            <p className="text-xs" style={{ color: 'var(--coral, #e74c3c)' }}>
              Error al leer resumen: {activeSaveError}
            </p>
          )}

          {activeSave ? (
            <>
              <div className="flex items-center justify-between text-xs">
                <span style={{ color: 'var(--ink-muted)' }}>Partida</span>
                <span className="truncate font-medium">{activeSave.metadata.saveName}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span style={{ color: 'var(--ink-muted)' }}>Archivo</span>
                <span className="truncate font-mono text-[11px]">{activeSave.source.sourceFileName}</span>
              </div>
              {activeSave.metadata.playerName && (
                <div className="flex items-center justify-between text-xs">
                  <span style={{ color: 'var(--ink-muted)' }}>Jugador</span>
                  <span className="truncate">{activeSave.metadata.playerName}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-xs">
                <span style={{ color: 'var(--ink-muted)' }}>Tiempo jugado</span>
                <span>{formatPlayTime(activeSave.metadata.timePlayedSeconds)}</span>
              </div>
              {activeSave.metadata.saveDate && (
                <div className="flex items-center justify-between text-xs">
                  <span style={{ color: 'var(--ink-muted)' }}>Fecha del save</span>
                  <span>{new Date(activeSave.metadata.saveDate * 1000).toLocaleString()}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-xs">
                <span style={{ color: 'var(--ink-muted)' }}>Sectores / Extensiones</span>
                <span>
                  {Object.keys(activeSave.sectors).length} / {activeSave.metadata.patches.length}
                </span>
              </div>
              {missingStaticSectorsCount > 0 && (
                <div
                  className="rounded-md p-2 text-[11px]"
                  style={{
                    background: 'rgba(245, 158, 11, 0.12)',
                    border: '1px solid rgba(245, 158, 11, 0.3)',
                    color: '#fbbf24',
                  }}
                >
                  Esta partida contiene {missingStaticSectorsCount} sector(es) ausentes en el índice
                  estático. Considera usar &ldquo;Refrescar datos&rdquo; en Planear partida.
                </div>
              )}
            </>
          ) : (
            <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
              Usa &ldquo;Elegir partida&rdquo; o &ldquo;Cargar archivo...&rdquo; en el Ribbon para
              analizar una partida guardada de X4.
            </p>
          )}
        </div>
      )}

      <div
        className="flex flex-col gap-2 rounded-lg p-3"
        style={{ background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255,255,255,0.06)' }}
      >
        <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
          Diagnóstico de rutas
        </div>
        <div className="flex items-center justify-between text-xs">
          <span style={{ color: 'var(--ink-muted)' }}>OneDrive (fenrir/)</span>
          <Pill hue={workspace?.exists && fenrirWorkspace?.initialized ? 'mint' : 'apricot'} dot>
            {workspace?.exists && fenrirWorkspace?.initialized ? 'Listo' : 'Pendiente'}
          </Pill>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span style={{ color: 'var(--ink-muted)' }}>X4 Instalación</span>
          <Pill hue={localConfig?.installCheck.hasBaseCatalogs ? 'mint' : 'apricot'} dot>
            {localConfig?.installCheck.hasBaseCatalogs
              ? 'Válida'
              : localConfig?.installCheck.exists
                ? 'Sin 01.cat'
                : 'Pendiente'}
          </Pill>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span style={{ color: 'var(--ink-muted)' }}>X4 Usuario / Saves</span>
          <Pill hue={localConfig?.userDataCheck.exists ? 'mint' : 'apricot'} dot>
            {localConfig?.userDataCheck.exists ? 'Válida' : 'Pendiente'}
          </Pill>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span style={{ color: 'var(--ink-muted)' }}>Watcher OneDrive</span>
          <Pill hue={sync.connected ? 'sky' : 'neutral'} dot>
            {sync.connected ? 'Activo' : 'Desconectado'}
          </Pill>
        </div>
      </div>
    </div>
  );
}
