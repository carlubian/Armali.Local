import { useEffect, useMemo, useState } from 'react';
import {
  AppFrame,
  Button,
  ObjectCard,
  Pill,
  Ribbon,
  Toast,
  TopBar,
  Window,
  type RibbonTab,
} from '@armali/ui';
import { createEmptyCatalog } from '../../../shared/proyectos.js';
import type { AnteaModuleShellProps } from '../types.js';
import { useCatalog } from './hooks/useCatalog.js';
import { ProgramasEjesDialogs, type ProgramasEjesDialogState } from './ProgramasEjesDialogs.js';
import { ProgramasEjesView } from './ProgramasEjesView.js';

type ProyectosSection = 'proyectos' | 'programas-ejes';

const NAV_ITEMS = [
  { id: 'proyectos', label: 'Proyectos', icon: 'kanban' },
  { id: 'programas-ejes', label: 'Programas / Ejes', icon: 'rows' },
];

export function ProyectosModule({
  mode,
  launcherOpen,
  onOpenLauncher,
  workspace,
  anteaWorkspace,
  isInitializingWorkspace,
  onPickWorkspace,
  onRefreshWorkspace,
  sync,
  statusBar,
}: AnteaModuleShellProps) {
  const [section, setSection] = useState<ProyectosSection>('proyectos');
  const [selectedProgramId, setSelectedProgramId] = useState<string | null>(null);
  const [selectedAxisId, setSelectedAxisId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<ProgramasEjesDialogState>({ kind: 'none' });
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ title: string; hue: 'mint' | 'coral' } | null>(null);

  const workspaceReady = Boolean(workspace?.exists && anteaWorkspace?.initialized);

  const {
    catalogQuery,
    createProgram,
    updateProgram,
    deleteProgram,
    createAxis,
    updateAxis,
    deleteAxis,
  } = useCatalog(workspaceReady);

  const catalog = catalogQuery.data?.catalog ?? createEmptyCatalog();
  const axisProjects = catalogQuery.data?.axisProjects ?? {};

  // Keep selectedProgramId valid as catalog changes.
  useEffect(() => {
    const firstProgram = catalog.programs[0];
    if (!firstProgram) {
      if (selectedProgramId !== null) setSelectedProgramId(null);
      return;
    }
    if (!selectedProgramId || !catalog.programs.some((p) => p.id === selectedProgramId)) {
      setSelectedProgramId(firstProgram.id);
    }
  }, [catalog.programs, selectedProgramId]);

  // Clear selectedAxisId if it no longer belongs to the selected program.
  useEffect(() => {
    if (!selectedAxisId) return;
    const stillValid = catalog.axes.some(
      (a) => a.id === selectedAxisId && a.programId === selectedProgramId,
    );
    if (!stillValid) {
      setSelectedAxisId(null);
    }
  }, [catalog.axes, selectedAxisId, selectedProgramId]);

  // Auto-dismiss toast after 4 seconds.
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const selectedProgram = useMemo(
    () => catalog.programs.find((p) => p.id === selectedProgramId) ?? null,
    [catalog.programs, selectedProgramId],
  );

  const selectedAxis = useMemo(
    () =>
      catalog.axes.find((a) => a.id === selectedAxisId && a.programId === selectedProgramId) ??
      null,
    [catalog.axes, selectedAxisId, selectedProgramId],
  );

  const isMutating =
    createProgram.isPending ||
    updateProgram.isPending ||
    deleteProgram.isPending ||
    createAxis.isPending ||
    updateAxis.isPending ||
    deleteAxis.isPending;

  const openDialog = (next: ProgramasEjesDialogState) => {
    setDialogError(null);
    setDialog(next);
  };

  const closeDialog = () => {
    setDialogError(null);
    setDialog({ kind: 'none' });
  };

  const ribbonTabs = useMemo<RibbonTab[]>(() => {
    const groups: RibbonTab['groups'] = [];

    if (section === 'programas-ejes' && workspaceReady) {
      groups.push(
        {
          id: 'programas',
          label: 'Programas',
          items: [
            {
              label: 'Nuevo programa',
              icon: 'plus-circle',
              hue: 'iris',
              onSelect: () => openDialog({ kind: 'create-program' }),
            },
            {
              label: 'Editar',
              icon: 'pencil-simple',
              disabled: !selectedProgram,
              onSelect: () => {
                if (selectedProgram) openDialog({ kind: 'edit-program', program: selectedProgram });
              },
            },
            {
              label: 'Eliminar',
              icon: 'trash',
              hue: 'coral',
              disabled: !selectedProgram,
              onSelect: () => {
                if (selectedProgram) {
                  openDialog({ kind: 'delete-program', program: selectedProgram });
                }
              },
            },
          ],
        },
        {
          id: 'ejes',
          label: 'Ejes',
          items: [
            {
              label: 'Nuevo eje',
              icon: 'plus',
              hue: 'sky',
              disabled: catalog.programs.length === 0,
              onSelect: () =>
                openDialog({
                  kind: 'create-axis',
                  defaultProgramId: selectedProgram?.id ?? catalog.programs[0]?.id ?? '',
                }),
            },
            {
              label: 'Editar eje',
              icon: 'pencil-simple',
              disabled: !selectedAxis,
              onSelect: () => {
                if (selectedAxis) openDialog({ kind: 'edit-axis', axis: selectedAxis });
              },
            },
            {
              label: 'Eliminar eje',
              icon: 'trash',
              hue: 'coral',
              disabled: !selectedAxis,
              onSelect: () => {
                if (selectedAxis) openDialog({ kind: 'delete-axis', axis: selectedAxis });
              },
            },
          ],
        },
      );
    }

    groups.push(
      {
        id: 'workspace',
        label: 'Workspace',
        items: [
          {
            label: 'Carpeta OneDrive',
            icon: 'folder-open',
            hue: 'sky',
            onSelect: onPickWorkspace,
          },
          {
            label: 'Sincronizar',
            icon: 'arrow-u-up-right',
            hue: 'mint',
            disabled: !workspace?.exists || isInitializingWorkspace,
            onSelect: onRefreshWorkspace,
          },
        ],
      },
      {
        id: 'navegacion',
        label: 'Navegación',
        items: [
          {
            label: 'Módulos',
            icon: 'squares-four',
            hue: 'iris',
            onSelect: onOpenLauncher,
          },
        ],
      },
    );

    return [{ id: 'general', label: 'Inicio', groups }];
  }, [
    section,
    workspaceReady,
    selectedProgram,
    selectedAxis,
    catalog.programs,
    workspace?.exists,
    isInitializingWorkspace,
    onPickWorkspace,
    onRefreshWorkspace,
    onOpenLauncher,
  ]);

  return (
    <>
      <AppFrame
        topBar={
          <TopBar
            app={{ name: 'Proyectos', icon: 'kanban', hue: 'iris' }}
            onLauncher={onOpenLauncher}
            launcherOpen={launcherOpen}
            nav={NAV_ITEMS}
            current={section}
            onNavigate={(id) => setSection(id as ProyectosSection)}
            end={
              <div className="flex items-center gap-2">
                <Pill hue={sync.connected ? 'mint' : 'neutral'} dot>
                  {sync.connected ? 'Sync activo' : 'Sin sync'}
                </Pill>
                <Pill hue={mode === 'electron' ? 'iris' : 'sky'} dot>
                  {mode === 'electron' ? 'Electron' : 'Web Debug'}
                </Pill>
              </div>
            }
          />
        }
        ribbon={<Ribbon tabs={ribbonTabs} />}
        statusBar={statusBar}
      >
        {!workspace?.exists ? (
          <Window title="Configurar workspace" icon="folder-open" hue="sky" active>
            <div className="flex flex-col gap-3 max-w-2xl">
              <p className="text-body" style={{ color: 'var(--ink-muted)' }}>
                Configura la carpeta local de OneDrive (<code>ArmaliWorkspace</code>) para
                inicializar automáticamente <code>antea/_shared/</code> y{' '}
                <code>antea/proyectos/</code> y activar la sincronización en caliente.
              </p>
              <div className="flex items-center gap-3">
                <Button variant="primary" icon="folder-open" onClick={onPickWorkspace}>
                  Configurar carpeta de OneDrive
                </Button>
              </div>
            </div>
          </Window>
        ) : section === 'programas-ejes' ? (
          <ProgramasEjesView
            catalog={catalog}
            axisProjects={axisProjects}
            isLoading={catalogQuery.isLoading || !workspaceReady}
            loadError={
              catalogQuery.error instanceof Error
                ? catalogQuery.error.message
                : catalogQuery.error
                  ? String(catalogQuery.error)
                  : null
            }
            selectedProgramId={selectedProgramId}
            selectedAxisId={selectedAxisId}
            onSelectProgram={(id) => {
              setSelectedProgramId(id);
              setSelectedAxisId(null);
            }}
            onSelectAxis={setSelectedAxisId}
            onCreateProgram={() => openDialog({ kind: 'create-program' })}
            onEditProgram={(program) => openDialog({ kind: 'edit-program', program })}
            onDeleteProgram={(program) => openDialog({ kind: 'delete-program', program })}
            onCreateAxis={(programId) =>
              openDialog({ kind: 'create-axis', defaultProgramId: programId })
            }
            onEditAxis={(axis) => openDialog({ kind: 'edit-axis', axis })}
            onDeleteAxis={(axis) => openDialog({ kind: 'delete-axis', axis })}
            onRetry={() => void catalogQuery.refetch()}
          />
        ) : (
          <Window title="Proyectos" icon="kanban" hue="iris" active>
            <div className="flex flex-col gap-5 max-w-3xl">
              <p className="text-body" style={{ color: 'var(--ink-muted)' }}>
                Espacio preparado para el árbol de proyectos (Programa → Eje → Proyecto) y su ciclo
                de vida (Fase 2). Mientras tanto, puedes dar de alta Programas y Ejes desde la
                pestaña <strong>Programas / Ejes</strong>.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <ObjectCard
                  icon="folder"
                  hue={workspaceReady ? 'mint' : 'apricot'}
                  title="Workspace de Antea"
                  meta={anteaWorkspace?.rootPath ?? 'Inicializando...'}
                  pills={
                    <>
                      <Pill hue={anteaWorkspace?.sharedDirExists ? 'mint' : 'neutral'} dot>
                        _shared/
                      </Pill>
                      <Pill hue={anteaWorkspace?.projectsDirExists ? 'iris' : 'neutral'} dot>
                        proyectos/
                      </Pill>
                    </>
                  }
                />

                <ObjectCard
                  icon="rows"
                  hue="iris"
                  title="Catálogo de Programas y Ejes"
                  meta={`${catalog.programs.length} programa(s) · ${catalog.axes.length} eje(s)`}
                  onClick={() => setSection('programas-ejes')}
                  pills={
                    <Pill hue="sky" dot>
                      Abrir gestión
                    </Pill>
                  }
                />
              </div>
            </div>
          </Window>
        )}
      </AppFrame>

      <ProgramasEjesDialogs
        dialog={dialog}
        catalog={catalog}
        axisProjects={axisProjects}
        isPending={isMutating}
        errorMessage={dialogError}
        onClose={closeDialog}
        onCreateProgram={(input) => {
          setDialogError(null);
          createProgram.mutate(input, {
            onSuccess: () => {
              setSelectedProgramId(input.id);
              setSelectedAxisId(null);
              closeDialog();
              setToast({ title: `Programa ${input.id} creado.`, hue: 'mint' });
            },
            onError: (err) => setDialogError(err instanceof Error ? err.message : String(err)),
          });
        }}
        onUpdateProgram={(input) => {
          setDialogError(null);
          updateProgram.mutate(input, {
            onSuccess: () => {
              setSelectedProgramId(input.id);
              closeDialog();
              setToast({ title: `Programa ${input.id} actualizado.`, hue: 'mint' });
            },
            onError: (err) => setDialogError(err instanceof Error ? err.message : String(err)),
          });
        }}
        onDeleteProgram={(input) => {
          setDialogError(null);
          deleteProgram.mutate(input, {
            onSuccess: () => {
              closeDialog();
              setToast({ title: `Programa ${input.id} eliminado.`, hue: 'mint' });
            },
            onError: (err) => setDialogError(err instanceof Error ? err.message : String(err)),
          });
        }}
        onCreateAxis={(input) => {
          setDialogError(null);
          createAxis.mutate(input, {
            onSuccess: () => {
              setSelectedProgramId(input.programId);
              setSelectedAxisId(input.id);
              closeDialog();
              setToast({ title: `Eje ${input.programId}/${input.id} creado.`, hue: 'mint' });
            },
            onError: (err) => setDialogError(err instanceof Error ? err.message : String(err)),
          });
        }}
        onUpdateAxis={(input) => {
          setDialogError(null);
          updateAxis.mutate(input, {
            onSuccess: () => {
              setSelectedProgramId(input.programId);
              setSelectedAxisId(input.id);
              closeDialog();
              setToast({ title: `Eje ${input.programId}/${input.id} actualizado.`, hue: 'mint' });
            },
            onError: (err) => setDialogError(err instanceof Error ? err.message : String(err)),
          });
        }}
        onDeleteAxis={(input) => {
          setDialogError(null);
          deleteAxis.mutate(input, {
            onSuccess: () => {
              setSelectedAxisId(null);
              closeDialog();
              setToast({
                title: input.migrateToAxisId
                  ? `Eje ${input.id} eliminado y proyectos migrados a ${input.migrateToAxisId}.`
                  : `Eje ${input.id} eliminado.`,
                hue: 'mint',
              });
            },
            onError: (err) => setDialogError(err instanceof Error ? err.message : String(err)),
          });
        }}
      />

      {toast && (
        <div className="fixed bottom-10 right-4 z-50">
          <Toast
            title={toast.title}
            icon={toast.hue === 'mint' ? 'check-circle' : 'warning-circle'}
            hue={toast.hue}
            onClose={() => setToast(null)}
          />
        </div>
      )}
    </>
  );
}
