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
} from './components/GalaxyMapCanvas.js';
import { PathsConfigDialog } from './components/PathsConfigDialog.js';
import { SectorInspectorAside } from './components/SectorInspectorAside.js';
import { HIGHLIGHT_OPTIONS } from './map/highlights.js';

export function App() {
  const mode = getRuntimeMode();
  const [screen, setScreen] = useState<FenrirScreenId>('plan');
  const [pathsDialogOpen, setPathsDialogOpen] = useState(false);
  const [saveColorMode, setSaveColorMode] = useState<SaveMapColorMode>('owner');
  const [selectedSectorId, setSelectedSectorId] = useState<string | null>(null);
  const mapRef = useRef<GalaxyMapCanvasHandle | null>(null);

  const {
    workspaceQuery,
    fenrirWorkspaceQuery,
    staticUniverseQuery,
    localConfigQuery,
    vfsSummaryQuery,
    setWorkspacePathMutation,
    saveLocalConfigMutation,
    saveWorkspaceConfigMutation,
    refreshStaticUniverseMutation,
    detectX4PathsMutation,
    openWorkspaceFolderMutation,
    pickDirectory,
    pickWorkspaceDirectory,
    sync,
    indexProgress,
  } = useFenrirConfig();

  const ws = workspaceQuery.data;
  const fenrirWs = fenrirWorkspaceQuery.data;
  const localCfg = localConfigQuery.data;
  const vfsSummary = vfsSummaryQuery.data;
  const staticUniverse = staticUniverseQuery.data?.universe ?? null;
  const staticUniverseError = staticUniverseQuery.data?.validationError ?? null;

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

  const mapVisible = screen === 'plan' && Boolean(staticUniverse);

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
                label: 'Elegir partida',
                icon: 'files',
                hue: 'sky',
                disabled: true,
                onSelect: () => undefined,
              },
              {
                label: 'Cargar archivo...',
                icon: 'upload-simple',
                disabled: true,
                onSelect: () => undefined,
              },
              {
                label: 'Reanalizar',
                icon: 'swap',
                disabled: true,
                onSelect: () => undefined,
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
                label: 'Facción',
                icon: 'flag',
                disabled: true,
                onSelect: () => undefined,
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
    ws?.exists,
    canRefreshStaticUniverse,
    refreshStaticUniverseMutation,
    openWorkspaceFolderMutation,
    updateMapPreferences,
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
    (refreshStaticUniverseMutation.error instanceof Error
      ? refreshStaticUniverseMutation.error.message
      : null);

  const selectedSectorName = useMemo(() => {
    if (!selectedSectorId || !staticUniverse) return null;
    return staticUniverse.sectors.find((s) => s.id === selectedSectorId)?.name ?? null;
  }, [selectedSectorId, staticUniverse]);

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
            sync={sync}
            selectedSectorId={screen === 'plan' ? selectedSectorId : null}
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
            {refreshStaticUniverseMutation.isPending && indexProgress ? (
              <div className="flex items-center gap-3">
                <div className="w-32">
                  <Progress
                    value={indexProgress.percent}
                    max={100}
                    hue="sky"
                    label={indexProgress.message}
                  />
                </div>
                <span>{indexProgress.message}</span>
              </div>
            ) : (
              <span>
                {screen === 'plan' ? 'Planear partida' : 'Analizar partida'}
                {selectedSectorName && screen === 'plan' ? ` · Sector: ${selectedSectorName}` : ''} ·{' '}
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
              : 'Mapa de la galaxia — Analizar partida'
          }
          icon={screen === 'plan' ? 'database' : 'files'}
          hue="sky"
          active
          flush
        >
          {screen === 'plan' && staticUniverse ? (
            <GalaxyMapCanvas
              ref={mapRef}
              universe={staticUniverse}
              selectedSectorId={selectedSectorId}
              onSelectSector={setSelectedSectorId}
              highlightMode={currentHighlight}
              differentiateConnectionTypes={differentiateConnectionTypes}
              showInactiveConnections={showInactiveConnections}
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center p-8">
              <div className="flex max-w-xl flex-col gap-5 text-center">
                <div
                  className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl"
                  style={{ background: 'rgba(56, 189, 248, 0.14)' }}
                >
                  <Icon name="share-network" size={26} tone="duotone" />
                </div>

                <div className="flex flex-col gap-1.5">
                  <h2 className="text-lg font-semibold">
                    {screen === 'plan'
                      ? 'Fenrir X4 — Universo estático sin indexar'
                      : 'Modo Analizar partida (Fase 4)'}
                  </h2>
                  <p className="text-sm leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
                    {screen === 'plan'
                      ? 'Usa "Refrescar datos" en el Ribbon para indexar el juego base, los DLCs y las extensiones habilitadas en static-universe.json y visualizar el mapa hexagonal de la galaxia.'
                      : 'Aquí se superpondrán los propietarios actuales y las relaciones diplomáticas de tus partidas guardadas (.xml.gz / .xml) en la Fase 4.'}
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

                {!allPathsReady && (
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <Button
                      variant="primary"
                      icon="gear-six"
                      onClick={() => setPathsDialogOpen(true)}
                    >
                      Configurar rutas
                    </Button>
                  </div>
                )}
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
    </div>
  );
}
