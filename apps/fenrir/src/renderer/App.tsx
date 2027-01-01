import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppFrame,
  Button,
  Icon,
  Pill,
  Progress,
  Ribbon,
  StatusBar,
  TopBar,
  Window,
  type MenuItem,
  type RibbonTab,
} from '@armali/ui';
import { getRuntimeMode } from '@armali/runtime/client';
import {
  DEFAULT_FENRIR_WORKSPACE_CONFIG,
  type FenrirScreenId,
  type SaveMapColorMode,
} from '../shared/config.js';
import { useFenrirConfig } from './hooks/useFenrirConfig.js';
import {
  GalaxyMapCanvas,
  type GalaxyMapCanvasHandle,
  type GalaxyMapSaveOverlay,
} from './components/GalaxyMapCanvas.js';
import { PathsConfigDialog } from './components/PathsConfigDialog.js';
import { SavePickerDialog } from './components/SavePickerDialog.js';
import { SectorInspectorAside } from './components/SectorInspectorAside.js';
import { HIGHLIGHT_OPTIONS } from './map/highlights.js';

export function App() {
  const mode = getRuntimeMode();
  const [screen, setScreen] = useState<FenrirScreenId>('plan');
  const [pathsDialogOpen, setPathsDialogOpen] = useState(false);
  const [savePickerOpen, setSavePickerOpen] = useState(false);
  const [activeSaveKey, setActiveSaveKey] = useState<string | null>(null);
  const [saveColorMode, setSaveColorMode] = useState<SaveMapColorMode>('owner');
  const [referenceFactionId, setReferenceFactionId] = useState<string>('player');
  const [selectedSectorId, setSelectedSectorId] = useState<string | null>(null);
  const [dismissedBannerKey, setDismissedBannerKey] = useState<string | null>(null);
  const mapRef = useRef<GalaxyMapCanvasHandle | null>(null);

  const {
    workspaceQuery,
    fenrirWorkspaceQuery,
    staticUniverseQuery,
    localConfigQuery,
    vfsSummaryQuery,
    savesCatalogQuery,
    activeSaveQuery,
    setWorkspacePathMutation,
    saveLocalConfigMutation,
    saveWorkspaceConfigMutation,
    refreshStaticUniverseMutation,
    analyzeSaveMutation,
    deleteSaveSummaryMutation,
    detectX4PathsMutation,
    openWorkspaceFolderMutation,
    pickDirectory,
    pickSaveFile,
    pickWorkspaceDirectory,
    sync,
    indexProgress,
    saveAnalyzeProgress,
  } = useFenrirConfig(activeSaveKey);

  const ws = workspaceQuery.data;
  const fenrirWs = fenrirWorkspaceQuery.data;
  const localCfg = localConfigQuery.data;
  const vfsSummary = vfsSummaryQuery.data;
  const staticUniverse = staticUniverseQuery.data?.universe ?? null;
  const staticUniverseError = staticUniverseQuery.data?.validationError ?? null;
  const savesCatalog = savesCatalogQuery.data;
  const activeSave = activeSaveQuery.data?.summary ?? null;
  const activeSaveError = activeSaveQuery.data?.validationError ?? null;

  const activeCatalogItem = useMemo(
    () => savesCatalog?.items.find((item) => item.saveKey === activeSaveKey) ?? null,
    [savesCatalog, activeSaveKey],
  );

  // Clear selection if universe reloads without the currently selected sector
  useEffect(() => {
    if (!selectedSectorId) return;
    if (!staticUniverse || !staticUniverse.sectors.some((s) => s.id === selectedSectorId)) {
      setSelectedSectorId(null);
    }
  }, [staticUniverse, selectedSectorId]);

  const activeConfig = fenrirWs?.config ?? DEFAULT_FENRIR_WORKSPACE_CONFIG;
  const currentHighlight = activeConfig.map.defaultHighlight;
  const differentiateConnectionTypes = activeConfig.map.differentiateConnectionTypes;
  const showInactiveConnections = activeConfig.map.showInactiveConnections;

  const canRefreshStaticUniverse = Boolean(
    ws?.exists &&
      localCfg?.installCheck.exists &&
      !refreshStaticUniverseMutation.isPending,
  );

  const updateMapPreferences = useCallback(
    (patch: Partial<typeof activeConfig.map>) => {
      if (!ws?.exists) return;
      saveWorkspaceConfigMutation.mutate({
        ...activeConfig,
        map: {
          ...activeConfig.map,
          ...patch,
        },
      });
    },
    [activeConfig, saveWorkspaceConfigMutation, ws?.exists],
  );

  const handleNavigateToSector = useCallback((sectorId: string) => {
    setSelectedSectorId(sectorId);
    mapRef.current?.focusSector(sectorId);
  }, []);

  const handleAnalyzeLocalSave = useCallback(
    async (input: { filePath?: string; saveKey?: string; force?: boolean }) => {
      const summary = await analyzeSaveMutation.mutateAsync(input);
      setActiveSaveKey(summary.saveKey);
    },
    [analyzeSaveMutation],
  );

  const handleLoadManualFile = useCallback(async () => {
    if (mode === 'electron') {
      try {
        const picked = await pickSaveFile();
        if (picked) {
          await handleAnalyzeLocalSave({ filePath: picked, force: false });
        }
      } catch {
        setSavePickerOpen(true);
      }
      return;
    }
    setSavePickerOpen(true);
  }, [mode, pickSaveFile, handleAnalyzeLocalSave]);

  const handleReanalyzeActiveSave = useCallback(() => {
    if (!activeSaveKey || analyzeSaveMutation.isPending) return;
    void handleAnalyzeLocalSave({
      saveKey: activeSaveKey,
      filePath: activeCatalogItem?.localFile?.filePath,
      force: true,
    });
  }, [activeSaveKey, analyzeSaveMutation.isPending, activeCatalogItem, handleAnalyzeLocalSave]);

  const handleDeleteSummary = useCallback(
    async (saveKey: string) => {
      await deleteSaveSummaryMutation.mutateAsync(saveKey);
      if (activeSaveKey === saveKey) {
        setActiveSaveKey(null);
      }
    },
    [deleteSaveSummaryMutation, activeSaveKey],
  );

  const handleRefreshCatalog = useCallback(() => {
    void savesCatalogQuery.refetch();
  }, [savesCatalogQuery]);

  const highlightMenu: MenuItem[] = useMemo(
    () =>
      HIGHLIGHT_OPTIONS.map((opt) => ({
        id: opt.value,
        label: opt.label,
        radio: true,
        checked: currentHighlight === opt.value,
        onSelect: () => updateMapPreferences({ defaultHighlight: opt.value }),
      })),
    [currentHighlight, updateMapPreferences],
  );

  const factionSelectorOptions = useMemo(() => {
    const options: { id: string; label: string }[] = [
      {
        id: 'player',
        label: activeSave?.metadata.playerName
          ? `Jugador (${activeSave.metadata.playerName})`
          : 'Jugador',
      },
    ];

    const seen = new Set<string>(['player']);
    const otherFactions: { id: string; label: string }[] = [];

    if (staticUniverse) {
      for (const f of staticUniverse.factions) {
        const id = f.id.toLowerCase();
        if (seen.has(id)) continue;
        seen.add(id);
        otherFactions.push({
          id,
          label: f.shortName ? `${f.name} (${f.shortName})` : f.name,
        });
      }
    }

    otherFactions.sort((a, b) => a.label.localeCompare(b.label));
    return [...options, ...otherFactions];
  }, [staticUniverse, activeSave?.metadata.playerName]);

  const referenceFactionLabel = useMemo(() => {
    if (referenceFactionId === 'player') return 'Jugador';
    const found = staticUniverse?.factions.find((f) => f.id === referenceFactionId);
    return found?.shortName || found?.name || referenceFactionId;
  }, [referenceFactionId, staticUniverse?.factions]);

  const factionMenu: MenuItem[] = useMemo(
    () =>
      factionSelectorOptions.map((opt) => ({
        id: opt.id,
        label: opt.label,
        radio: true,
        checked: referenceFactionId === opt.id,
        onSelect: () => setReferenceFactionId(opt.id),
      })),
    [factionSelectorOptions, referenceFactionId],
  );

  const mapVisible =
    Boolean(staticUniverse) && (screen === 'plan' || (screen === 'save' && Boolean(activeSave)));

  const saveOverlay: GalaxyMapSaveOverlay | null = useMemo(() => {
    if (screen !== 'save' || !activeSave) return null;
    return {
      save: activeSave,
      colorMode: saveColorMode,
      referenceFactionId,
    };
  }, [screen, activeSave, saveColorMode, referenceFactionId]);

  const canReanalyzeActiveSave = Boolean(
    activeSaveKey &&
      !analyzeSaveMutation.isPending &&
      activeCatalogItem?.status !== 'summary-only',
  );

  const ribbonTabs: RibbonTab[] = useMemo(() => {
    const mapGroup = {
      id: 'map',
      label: 'Mapa',
      items: [
        {
          label: 'Encajar galaxia',
          icon: 'corners-out',
          disabled: !mapVisible,
          onSelect: () => mapRef.current?.fitGalaxy(),
        },
        {
          label:
            currentHighlight === 'none'
              ? 'Resaltar'
              : `Resaltar: ${HIGHLIGHT_OPTIONS.find((o) => o.value === currentHighlight)?.shortLabel ?? currentHighlight}`,
          icon: 'eye',
          hue: currentHighlight === 'none' ? undefined : ('sky' as const),
          disabled: !ws?.exists,
          menu: highlightMenu,
        },
        {
          label: 'Tipos de conexión',
          icon: 'share-network',
          hue: 'sky' as const,
          pressed: differentiateConnectionTypes,
          disabled: !ws?.exists,
          onSelect: () =>
            updateMapPreferences({
              differentiateConnectionTypes: !differentiateConnectionTypes,
            }),
        },
      ],
    };

    if (screen === 'plan') {
      return [
        {
          id: 'plan-tab',
          label: 'Planear partida',
          hue: 'sky',
          groups: [
            {
              id: 'data',
              label: 'Datos',
              items: [
                {
                  label: refreshStaticUniverseMutation.isPending
                    ? 'Indexando...'
                    : 'Refrescar datos',
                  icon: 'database',
                  hue: 'sky',
                  disabled: !canRefreshStaticUniverse,
                  onSelect: () => refreshStaticUniverseMutation.mutate(),
                },
                {
                  label: 'Configurar rutas',
                  icon: 'gear-six',
                  onSelect: () => setPathsDialogOpen(true),
                },
              ],
            },
            mapGroup,
            {
              id: 'workspace',
              label: 'Workspace',
              items: [
                {
                  label: 'Abrir carpeta',
                  icon: 'folder-open',
                  disabled: !ws?.exists || openWorkspaceFolderMutation.isPending,
                  onSelect: () => openWorkspaceFolderMutation.mutate(),
                },
              ],
            },
          ],
        },
      ];
    }

    return [
      {
        id: 'save-tab',
        label: 'Analizar partida',
        hue: 'sky',
        groups: [
          {
            id: 'save-files',
            label: 'Partida',
            items: [
              {
                label: analyzeSaveMutation.isPending ? 'Analizando...' : 'Elegir partida',
                icon: 'files',
                hue: 'sky',
                disabled: !ws?.exists || analyzeSaveMutation.isPending,
                onSelect: () => setSavePickerOpen(true),
              },
              {
                label: 'Cargar archivo...',
                icon: 'upload-simple',
                disabled: !ws?.exists || analyzeSaveMutation.isPending,
                onSelect: () => void handleLoadManualFile(),
              },
              {
                label: 'Reanalizar',
                icon: 'swap',
                disabled: !canReanalyzeActiveSave,
                onSelect: handleReanalyzeActiveSave,
              },
            ],
          },
          {
            id: 'view-mode',
            label: 'Vista',
            items: [
              {
                label: saveColorMode === 'owner' ? 'Color: Propietario' : 'Color: Diplomacia',
                icon: 'palette',
                hue: 'sky',
                disabled: !activeSave,
                menu: [
                  {
                    id: 'owner',
                    label: 'Propietario',
                    radio: true,
                    checked: saveColorMode === 'owner',
                    onSelect: () => setSaveColorMode('owner'),
                  },
                  {
                    id: 'diplomacy',
                    label: 'Diplomacia',
                    radio: true,
                    checked: saveColorMode === 'diplomacy',
                    onSelect: () => setSaveColorMode('diplomacy'),
                  },
                ],
              },
              {
                label: `Facción: ${referenceFactionLabel}`,
                icon: 'flag',
                hue: saveColorMode === 'diplomacy' ? ('sky' as const) : undefined,
                disabled: !activeSave || saveColorMode !== 'diplomacy',
                menu: factionMenu,
              },
            ],
          },
          mapGroup,
          {
            id: 'settings',
            label: 'Configuración',
            items: [
              {
                label: 'Configurar rutas',
                icon: 'gear-six',
                onSelect: () => setPathsDialogOpen(true),
              },
            ],
          },
        ],
      },
    ];
  }, [
    screen,
    mapVisible,
    currentHighlight,
    differentiateConnectionTypes,
    highlightMenu,
    saveColorMode,
    referenceFactionLabel,
    factionMenu,
    activeSave,
    canReanalyzeActiveSave,
    ws?.exists,
    canRefreshStaticUniverse,
    refreshStaticUniverseMutation,
    analyzeSaveMutation.isPending,
    openWorkspaceFolderMutation,
    updateMapPreferences,
    handleLoadManualFile,
    handleReanalyzeActiveSave,
  ]);

  const allPathsReady = Boolean(
    ws?.exists &&
      fenrirWs?.initialized &&
      localCfg?.installCheck.hasBaseCatalogs &&
      localCfg?.userDataCheck.exists,
  );

  const validationWarning =
    fenrirWs?.validationError ||
    localCfg?.validationError ||
    staticUniverseError ||
    activeSaveError ||
    savesCatalog?.indexValidationError ||
    (refreshStaticUniverseMutation.error instanceof Error
      ? refreshStaticUniverseMutation.error.message
      : null) ||
    (analyzeSaveMutation.error instanceof Error ? analyzeSaveMutation.error.message : null);

  const missingStaticSectorsCount = useMemo(() => {
    if (!activeSave || !staticUniverse) return 0;
    const staticIds = new Set(staticUniverse.sectors.map((s) => s.id));
    let missing = 0;
    for (const sectorId of Object.keys(activeSave.sectors)) {
      if (!staticIds.has(sectorId)) {
        missing += 1;
      }
    }
    return missing;
  }, [activeSave, staticUniverse]);

  const mapBanner = useMemo<{
    key: string;
    tone: 'error' | 'warning';
    title: string;
    message: string;
  } | null>(() => {
    if (validationWarning) {
      return {
        key: `err:${validationWarning}`,
        tone: 'error',
        title: 'Aviso de validación',
        message: validationWarning,
      };
    }
    if (screen === 'save' && activeSave) {
      if (missingStaticSectorsCount > 0) {
        return {
          key: `missing:${activeSave.saveKey}:${missingStaticSectorsCount}`,
          tone: 'warning',
          title: 'Índice estático desactualizado',
          message: `La partida contiene ${missingStaticSectorsCount} sector(es) que no figuran en static-universe.json. Usa "Refrescar datos" en Planear partida.`,
        };
      }
      if (activeCatalogItem?.status === 'stale') {
        return {
          key: `stale:${activeSave.saveKey}:${activeSave.source.sourceMtimeMs}`,
          tone: 'warning',
          title: 'Partida modificada en disco',
          message: `El archivo ${activeSave.source.sourceFileName} cambió desde el último análisis. Usa "Reanalizar" en el Ribbon para actualizarlo.`,
        };
      }
    }
    return null;
  }, [
    validationWarning,
    screen,
    activeSave,
    missingStaticSectorsCount,
    activeCatalogItem?.status,
  ]);

  const selectedSectorName = useMemo(() => {
    if (!selectedSectorId || !staticUniverse) return null;
    return staticUniverse.sectors.find((s) => s.id === selectedSectorId)?.name ?? null;
  }, [selectedSectorId, staticUniverse]);

  const activeProgress = refreshStaticUniverseMutation.isPending && indexProgress
    ? { percent: indexProgress.percent, message: indexProgress.message }
    : analyzeSaveMutation.isPending && saveAnalyzeProgress
      ? { percent: saveAnalyzeProgress.percent, message: saveAnalyzeProgress.message }
      : null;

  return (
    <div data-hue="sky" className="h-full w-full">
      <AppFrame
        topBar={
          <TopBar
            app={{ name: 'Fenrir', icon: 'share-network', hue: 'sky' }}
            onLauncher={() => undefined}
            nav={[
              { id: 'plan', label: 'Planear partida', icon: 'database' },
              { id: 'save', label: 'Analizar partida', icon: 'files' },
            ]}
            current={screen}
            onNavigate={(id) => {
              if (id === 'plan' || id === 'save') {
                setScreen(id);
              }
            }}
            end={
              <Pill hue={mode === 'electron' ? 'mint' : 'sky'} dot>
                {mode === 'electron' ? 'Electron' : 'Web Debug'}
              </Pill>
            }
          />
        }
        ribbon={<Ribbon key={screen} tabs={ribbonTabs} />}
        aside={
          <SectorInspectorAside
            screen={screen}
            workspace={ws}
            fenrirWorkspace={fenrirWs}
            localConfig={localCfg}
            vfsSummary={vfsSummary}
            vfsLoading={vfsSummaryQuery.isFetching}
            staticUniverse={staticUniverse}
            staticUniverseError={staticUniverseError}
            isRefreshingUniverse={refreshStaticUniverseMutation.isPending}
            indexProgress={indexProgress}
            activeSave={activeSave}
            activeSaveStatus={activeCatalogItem?.status ?? null}
            activeSaveError={activeSaveError}
            isAnalyzingSave={analyzeSaveMutation.isPending}
            saveAnalyzeProgress={saveAnalyzeProgress}
            saveColorMode={saveColorMode}
            referenceFactionId={referenceFactionId}
            sync={sync}
            selectedSectorId={mapVisible ? selectedSectorId : null}
            highlightMode={currentHighlight}
            onClearSelection={() => setSelectedSectorId(null)}
            onNavigateToSector={handleNavigateToSector}
          />
        }
        asideSide="right"
        asideWidth={320}
        asideLabel="Inspector de sector"
        statusBar={
          <StatusBar
            end={
              <span>
                {ws?.workspacePath
                  ? ws.exists
                    ? `Workspace: ${fenrirWs?.rootPath ?? ws.workspacePath}`
                    : `Carpeta no encontrada: ${ws.workspacePath}`
                  : 'Sin workspace configurado'}
              </span>
            }
          >
            {activeProgress ? (
              <div className="flex items-center gap-3">
                <div className="w-32">
                  <Progress
                    value={activeProgress.percent}
                    max={100}
                    hue="sky"
                    label={activeProgress.message}
                  />
                </div>
                <span>{activeProgress.message}</span>
              </div>
            ) : (
              <span>
                {screen === 'plan'
                  ? 'Planear partida'
                  : activeSave
                    ? `Analizar partida: ${activeSave.metadata.saveName} (${saveColorMode === 'diplomacy' ? `Diplomacia: ${referenceFactionLabel}` : 'Propietario'})`
                    : 'Analizar partida'}
                {selectedSectorName && mapVisible ? ` · Sector: ${selectedSectorName}` : ''} ·{' '}
                {staticUniverse?.sectors.length ?? 0} sectores ·{' '}
                {staticUniverse?.factions.length ?? 0} facciones
                {staticUniverse
                  ? ` · Índice: ${new Date(staticUniverse.generatedAt).toLocaleString()}`
                  : ''}
                {sync.lastEventAt
                  ? ` · Sync: ${new Date(sync.lastEventAt).toLocaleTimeString()}`
                  : ''}
              </span>
            )}
          </StatusBar>
        }
      >
        <Window
          title={
            screen === 'plan'
              ? 'Mapa de la galaxia — Planear partida'
              : activeSave
                ? `Mapa de la galaxia — ${activeSave.metadata.saveName} (${activeSave.source.sourceFileName})`
                : 'Mapa de la galaxia — Analizar partida'
          }
          icon={screen === 'plan' ? 'database' : 'files'}
          hue="sky"
          active
          flush
        >
          {mapVisible && staticUniverse ? (
            <div className="flex h-full w-full flex-col">
              {mapBanner && dismissedBannerKey !== mapBanner.key && (
                <div
                  className="flex items-center justify-between gap-3 px-4 py-2 text-xs"
                  style={
                    mapBanner.tone === 'error'
                      ? {
                          background: 'rgba(231, 76, 60, 0.14)',
                          borderBottom: '1px solid rgba(231, 76, 60, 0.35)',
                        }
                      : {
                          background: 'rgba(245, 158, 11, 0.14)',
                          borderBottom: '1px solid rgba(245, 158, 11, 0.35)',
                        }
                  }
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Icon name="info" size={14} />
                    <span className="truncate">
                      <strong>{mapBanner.title}:</strong> {mapBanner.message}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="shrink-0 rounded px-1.5 py-0.5 text-[11px] opacity-75 hover:opacity-100"
                    onClick={() => setDismissedBannerKey(mapBanner.key)}
                  >
                    Ocultar
                  </button>
                </div>
              )}
              <div className="min-h-0 flex-1">
                <GalaxyMapCanvas
                  ref={mapRef}
                  universe={staticUniverse}
                  selectedSectorId={selectedSectorId}
                  onSelectSector={setSelectedSectorId}
                  highlightMode={currentHighlight}
                  differentiateConnectionTypes={differentiateConnectionTypes}
                  showInactiveConnections={showInactiveConnections}
                  saveOverlay={saveOverlay}
                />
              </div>
            </div>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center p-8">
              <div className="flex max-w-xl flex-col gap-5 text-center">
                <div
                  className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl"
                  style={{ background: 'rgba(56, 189, 248, 0.14)' }}
                >
                  <Icon name={screen === 'plan' ? 'share-network' : 'files'} size={26} tone="duotone" />
                </div>

                <div className="flex flex-col gap-1.5">
                  <h2 className="text-lg font-semibold">
                    {!staticUniverse
                      ? 'Fenrir X4 — Universo estático sin indexar'
                      : 'Analizar partida guardada'}
                  </h2>
                  <p className="text-sm leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
                    {!staticUniverse
                      ? 'Usa "Refrescar datos" en Planear partida para indexar el juego base, los DLCs y las extensiones habilitadas en static-universe.json antes de explorar el mapa.'
                      : 'Selecciona una partida guardada (.xml.gz / .xml) o un resumen guardado en OneDrive para visualizar los propietarios actuales, sectores en disputa y relaciones diplomáticas.'}
                  </p>
                </div>

                {validationWarning && (
                  <div
                    className="rounded-lg p-3 text-left text-xs"
                    style={{
                      background: 'rgba(231, 76, 60, 0.12)',
                      border: '1px solid rgba(231, 76, 60, 0.3)',
                    }}
                  >
                    <strong>Aviso:</strong> {validationWarning}
                  </div>
                )}

                <div
                  className="grid grid-cols-1 gap-2.5 rounded-xl p-4 text-left text-xs sm:grid-cols-3"
                  style={{
                    background: 'rgba(255, 255, 255, 0.03)',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                  }}
                >
                  <div className="flex flex-col gap-1">
                    <span style={{ color: 'var(--ink-muted)' }}>Workspace OneDrive</span>
                    <Pill hue={ws?.exists && fenrirWs?.initialized ? 'mint' : 'apricot'} dot>
                      {ws?.exists && fenrirWs?.initialized ? 'Inicializado' : 'Sin configurar'}
                    </Pill>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span style={{ color: 'var(--ink-muted)' }}>Instalación X4</span>
                    <Pill hue={localCfg?.installCheck.hasBaseCatalogs ? 'mint' : 'apricot'} dot>
                      {localCfg?.installCheck.hasBaseCatalogs
                        ? 'Detectada'
                        : localCfg?.config.x4InstallPath
                          ? 'Revisar ruta'
                          : 'Sin configurar'}
                    </Pill>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span style={{ color: 'var(--ink-muted)' }}>Índice estático</span>
                    <Pill hue={staticUniverse ? 'mint' : 'neutral'} dot>
                      {staticUniverse
                        ? `${staticUniverse.sectors.length} sectores`
                        : 'Pendiente'}
                    </Pill>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3">
                  {!staticUniverse && canRefreshStaticUniverse && (
                    <Button
                      variant="primary"
                      icon="database"
                      disabled={refreshStaticUniverseMutation.isPending}
                      onClick={() => refreshStaticUniverseMutation.mutate()}
                    >
                      {refreshStaticUniverseMutation.isPending
                        ? 'Indexando...'
                        : 'Indexar universo estático'}
                    </Button>
                  )}
                  {screen === 'save' && staticUniverse && ws?.exists && (
                    <Button
                      variant="primary"
                      icon="files"
                      disabled={analyzeSaveMutation.isPending}
                      onClick={() => setSavePickerOpen(true)}
                    >
                      Elegir partida guardada
                    </Button>
                  )}
                  {!allPathsReady && (
                    <Button
                      variant={
                        (!staticUniverse && canRefreshStaticUniverse) ||
                        (screen === 'save' && staticUniverse)
                          ? 'secondary'
                          : 'primary'
                      }
                      icon="gear-six"
                      onClick={() => setPathsDialogOpen(true)}
                    >
                      Configurar rutas
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}
        </Window>
      </AppFrame>

      <PathsConfigDialog
        open={pathsDialogOpen}
        onClose={() => setPathsDialogOpen(false)}
        mode={mode}
        workspace={ws}
        localConfig={localCfg}
        isSaving={setWorkspacePathMutation.isPending || saveLocalConfigMutation.isPending}
        isDetecting={detectX4PathsMutation.isPending}
        onSaveWorkspacePath={(nextPath) => setWorkspacePathMutation.mutateAsync(nextPath)}
        onSaveLocalConfig={(input) => saveLocalConfigMutation.mutateAsync(input)}
        onDetectX4Paths={() => detectX4PathsMutation.mutateAsync()}
        onPickWorkspaceDirectory={pickWorkspaceDirectory}
        onPickDirectory={pickDirectory}
      />

      <SavePickerDialog
        open={savePickerOpen}
        onClose={() => setSavePickerOpen(false)}
        mode={mode}
        catalog={savesCatalog}
        isLoadingCatalog={savesCatalogQuery.isFetching}
        activeSaveKey={activeSaveKey}
        isAnalyzing={analyzeSaveMutation.isPending}
        analyzeProgress={saveAnalyzeProgress}
        onRefreshCatalog={handleRefreshCatalog}
        onSelectCachedSave={(saveKey) => setActiveSaveKey(saveKey)}
        onAnalyzeLocalSave={handleAnalyzeLocalSave}
        onPickSaveFile={() => pickSaveFile()}
        onDeleteSummary={handleDeleteSummary}
      />
    </div>
  );
}
