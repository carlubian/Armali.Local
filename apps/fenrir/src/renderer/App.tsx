import { useMemo, useState } from 'react';
import {
  AppFrame,
  Button,
  Icon,
  Pill,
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
  type MapHighlightMode,
  type SaveMapColorMode,
} from '../shared/config.js';
import { useFenrirConfig } from './hooks/useFenrirConfig.js';
import { PathsConfigDialog } from './components/PathsConfigDialog.js';
import { SectorInspectorAside } from './components/SectorInspectorAside.js';

const HIGHLIGHT_OPTIONS: { value: MapHighlightMode; label: string }[] = [
  { value: 'none', label: 'Ninguno' },
  { value: 'sunlight', label: 'Luz solar' },
  { value: 'ore', label: 'Ore (Mineral)' },
  { value: 'silicon', label: 'Silicon (Silicio)' },
  { value: 'ice', label: 'Ice (Hielo)' },
  { value: 'methane', label: 'Methane (Metano)' },
  { value: 'hydrogen', label: 'Hydrogen (Hidrógeno)' },
  { value: 'helium', label: 'Helium (Helio)' },
  { value: 'nividium', label: 'Nividium' },
  { value: 'rawscrap', label: 'Raw Scrap' },
];

export function App() {
  const mode = getRuntimeMode();
  const [screen, setScreen] = useState<FenrirScreenId>('plan');
  const [pathsDialogOpen, setPathsDialogOpen] = useState(false);
  const [saveColorMode, setSaveColorMode] = useState<SaveMapColorMode>('owner');

  const {
    workspaceQuery,
    fenrirWorkspaceQuery,
    localConfigQuery,
    vfsSummaryQuery,
    setWorkspacePathMutation,
    saveLocalConfigMutation,
    saveWorkspaceConfigMutation,
    detectX4PathsMutation,
    openWorkspaceFolderMutation,
    pickDirectory,
    pickWorkspaceDirectory,
    sync,
  } = useFenrirConfig();

  const ws = workspaceQuery.data;
  const fenrirWs = fenrirWorkspaceQuery.data;
  const localCfg = localConfigQuery.data;
  const vfsSummary = vfsSummaryQuery.data;

  const activeConfig = fenrirWs?.config ?? DEFAULT_FENRIR_WORKSPACE_CONFIG;
  const currentHighlight = activeConfig.map.defaultHighlight;
  const differentiateConnectionTypes = activeConfig.map.differentiateConnectionTypes;

  const updateMapPreferences = (
    patch: Partial<typeof activeConfig.map>,
  ) => {
    if (!ws?.exists) return;
    saveWorkspaceConfigMutation.mutate({
      ...activeConfig,
      map: {
        ...activeConfig.map,
        ...patch,
      },
    });
  };

  const highlightMenu: MenuItem[] = useMemo(
    () =>
      HIGHLIGHT_OPTIONS.map((opt) => ({
        id: opt.value,
        label: opt.label,
        radio: true,
        checked: currentHighlight === opt.value,
        onSelect: () => updateMapPreferences({ defaultHighlight: opt.value }),
      })),
    [currentHighlight, activeConfig, ws?.exists],
  );

  const ribbonTabs: RibbonTab[] = useMemo(() => {
    const mapGroup = {
      id: 'map',
      label: 'Mapa',
      items: [
        {
          label: 'Encajar galaxia',
          icon: 'corners-out',
          disabled: true,
          onSelect: () => undefined,
        },
        {
          label:
            currentHighlight === 'none'
              ? 'Resaltar'
              : `Resaltar: ${HIGHLIGHT_OPTIONS.find((o) => o.value === currentHighlight)?.label ?? currentHighlight}`,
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
                  label: 'Refrescar datos',
                  icon: 'database',
                  hue: 'sky',
                  disabled: true,
                  onSelect: () => undefined,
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
    currentHighlight,
    differentiateConnectionTypes,
    highlightMenu,
    saveColorMode,
    ws?.exists,
    openWorkspaceFolderMutation.isPending,
  ]);

  const allPathsReady = Boolean(
    ws?.exists &&
      fenrirWs?.initialized &&
      localCfg?.installCheck.hasBaseCatalogs &&
      localCfg?.userDataCheck.exists,
  );

  const validationWarning = fenrirWs?.validationError || localCfg?.validationError || null;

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
            sync={sync}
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
            <span>
              {screen === 'plan' ? 'Planear partida' : 'Analizar partida'} · 0 sectores · 0
              facciones
              {sync.lastEventAt
                ? ` · Sync: ${new Date(sync.lastEventAt).toLocaleTimeString()}`
                : ''}
            </span>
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
          <div className="flex h-full w-full flex-col items-center justify-center p-8">
            <div className="flex max-w-xl flex-col gap-5 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl" style={{ background: 'rgba(56, 189, 248, 0.14)' }}>
                <Icon name="share-network" size={26} tone="duotone" />
              </div>

              <div className="flex flex-col gap-1.5">
                <h2 className="text-lg font-semibold">
                  {screen === 'plan'
                    ? 'Fenrir X4 — Motor VFS activo (Fase 1)'
                    : 'Modo Analizar partida (Fase 1)'}
                </h2>
                <p className="text-sm leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
                  {screen === 'plan'
                    ? vfsSummary
                      ? `VFS listo: ${vfsSummary.baseCatalogCount} catálogos base, ${vfsSummary.enabledExtensions.length} extensiones habilitadas y ${vfsSummary.totalEntries.toLocaleString()} rutas indexadas en memoria. El indexador de universo y el mapa hexagonal llegarán en las Fases 2–3.`
                      : 'El motor VFS de X4 (.cat/.dat, archivos sueltos y parches XML diff) está listo. Configura las rutas de X4 para escanear tu instalación.'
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
                  <strong>Aviso de validación de configuración:</strong> {validationWarning}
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
                  <span style={{ color: 'var(--ink-muted)' }}>Datos usuario X4</span>
                  <Pill hue={localCfg?.userDataCheck.exists ? 'mint' : 'apricot'} dot>
                    {localCfg?.userDataCheck.exists
                      ? 'Detectados'
                      : localCfg?.config.x4UserDataPath
                        ? 'Revisar ruta'
                        : 'Sin configurar'}
                  </Pill>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button
                  variant={allPathsReady ? 'secondary' : 'primary'}
                  icon="gear-six"
                  onClick={() => setPathsDialogOpen(true)}
                >
                  {allPathsReady ? 'Revisar rutas' : 'Configurar rutas'}
                </Button>
                {ws?.exists && (
                  <Button
                    variant="secondary"
                    icon="folder-open"
                    onClick={() => openWorkspaceFolderMutation.mutate()}
                  >
                    Abrir carpeta fenrir/
                  </Button>
                )}
              </div>
            </div>
          </div>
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
