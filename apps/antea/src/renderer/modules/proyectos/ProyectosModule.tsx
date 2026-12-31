import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AppFrame,
  NavFrame,
  Pill,
  Ribbon,
  Toast,
  TopBar,
  Window,
  type RibbonTab,
} from '@armali/ui';
import {
  createEmptyCatalog,
  getProjectKey,
  type AxisProjectSummary,
} from '../../../shared/proyectos.js';
import type { AnteaModuleShellProps } from '../types.js';
import { useCatalog } from './hooks/useCatalog.js';
import { ProgramasEjesDialogs, type ProgramasEjesDialogState } from './ProgramasEjesDialogs.js';
import { ProgramasEjesView } from './ProgramasEjesView.js';
import { PROJECT_SUBPAGE_META, type ProjectSubpage } from './projectStatus.js';
import { ProyectoDetailView } from './ProyectoDetailView.js';
import { ProyectosDialogs, type ProyectosDialogState } from './ProyectosDialogs.js';
import { ProyectosTreeSidebar } from './ProyectosTreeSidebar.js';
import { ProyectoSubpageView } from './ProyectoSubpageView.js';
import { ProjectDocsWorkspace } from './docs/ProjectDocsWorkspace.js';
import { ProjectInstructionsWorkspace } from './ai/ProjectInstructionsWorkspace.js';
import { ProjectRisksWorkspace } from './risks/ProjectRisksWorkspace.js';

type ProyectosSection = 'proyectos' | 'programas-ejes';

const NAV_ITEMS = [
  { id: 'proyectos', label: 'Proyectos', icon: 'kanban' },
  { id: 'programas-ejes', label: 'Programas / Ejes', icon: 'rows' },
];

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below if clipboard API is unavailable or denied.
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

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
  const [activeSubpage, setActiveSubpage] = useState<ProjectSubpage | null>(null);
  const [selectedProgramId, setSelectedProgramId] = useState<string | null>(null);
  const [selectedAxisId, setSelectedAxisId] = useState<string | null>(null);
  const [selectedProjectKey, setSelectedProjectKey] = useState<string | null>(null);

  const [catalogDialog, setCatalogDialog] = useState<ProgramasEjesDialogState>({ kind: 'none' });
  const [projectDialog, setProjectDialog] = useState<ProyectosDialogState>({ kind: 'none' });
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [projectActionError, setProjectActionError] = useState<string | null>(null);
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
    createProject,
    updateProject,
    migrateProject,
    deleteProject,
    openProjectInExplorer,
  } = useCatalog(workspaceReady);

  const catalog = catalogQuery.data?.catalog ?? createEmptyCatalog();
  const axisProjects = catalogQuery.data?.axisProjects ?? {};

  const allProjects = useMemo<AxisProjectSummary[]>(() => {
    const list: AxisProjectSummary[] = [];
    for (const program of catalog.programs) {
      const axes = catalog.axes.filter((a) => a.programId === program.id);
      for (const axis of axes) {
        const projects = axisProjects[axis.id] ?? [];
        list.push(...projects);
      }
    }
    return list;
  }, [catalog.programs, catalog.axes, axisProjects]);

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

  // Clear selectedProjectKey (and exit subpage) if the selected project no longer exists.
  // Do not auto-select the first project on load so the project tree starts collapsed.
  useEffect(() => {
    if (!selectedProjectKey) {
      if (activeSubpage !== null) setActiveSubpage(null);
      return;
    }
    if (!allProjects.some((proj) => getProjectKey(proj) === selectedProjectKey)) {
      setSelectedProjectKey(null);
      if (activeSubpage !== null) setActiveSubpage(null);
    }
  }, [allProjects, selectedProjectKey, activeSubpage]);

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

  const selectedProject = useMemo(
    () => allProjects.find((p) => getProjectKey(p) === selectedProjectKey) ?? null,
    [allProjects, selectedProjectKey],
  );

  const isCatalogMutating =
    createProgram.isPending ||
    updateProgram.isPending ||
    deleteProgram.isPending ||
    createAxis.isPending ||
    updateAxis.isPending ||
    deleteAxis.isPending;

  const isProjectDialogMutating =
    createProject.isPending || updateProject.isPending || deleteProject.isPending;

  const openCatalogDialog = useCallback((next: ProgramasEjesDialogState) => {
    setDialogError(null);
    setCatalogDialog(next);
  }, []);

  const closeCatalogDialog = useCallback(() => {
    setDialogError(null);
    setCatalogDialog({ kind: 'none' });
  }, []);

  const openProjectDialog = useCallback((next: ProyectosDialogState) => {
    setDialogError(null);
    setProjectDialog(next);
  }, []);

  const closeProjectDialog = useCallback(() => {
    setDialogError(null);
    setProjectDialog({ kind: 'none' });
  }, []);

  const handleOpenInExplorer = useCallback(
    (project: AxisProjectSummary) => {
      openProjectInExplorer.mutate(
        {
          programId: project.programId,
          axisId: project.axisId,
          folderName: project.folderName,
        },
        {
          onError: (err) =>
            setToast({
              title: err instanceof Error ? err.message : String(err),
              hue: 'coral',
            }),
        },
      );
    },
    [openProjectInExplorer],
  );

  const handleCopyRelativePath = useCallback((project: AxisProjectSummary) => {
    void copyTextToClipboard(project.relativePath).then((ok) => {
      setToast(
        ok
          ? { title: `Ruta relativa copiada: ${project.relativePath}`, hue: 'mint' }
          : { title: 'No se pudo copiar la ruta al portapapeles.', hue: 'coral' },
      );
    });
  }, []);

  const handleCopyCanonicalId = useCallback((project: AxisProjectSummary) => {
    if (!project.canonicalId) return;
    void copyTextToClipboard(project.canonicalId).then((ok) => {
      setToast(
        ok
          ? { title: `ID canónico copiado: ${project.canonicalId}`, hue: 'mint' }
          : { title: 'No se pudo copiar el ID canónico al portapapeles.', hue: 'coral' },
      );
    });
  }, []);

  const handleSelectProject = useCallback((project: AxisProjectSummary) => {
    setProjectActionError(null);
    setSelectedProjectKey(getProjectKey(project));
  }, []);

  const handleOpenSubpage = useCallback((project: AxisProjectSummary, subpage: ProjectSubpage) => {
    setProjectActionError(null);
    setSelectedProjectKey(getProjectKey(project));
    setSection('proyectos');
    setActiveSubpage(subpage);
  }, []);

  const ribbonTabs = useMemo<RibbonTab[]>(() => {
    const groups: RibbonTab['groups'] = [];

    if (section === 'proyectos' && workspaceReady) {
      if (!activeSubpage) {
        groups.push(
          {
            id: 'proyectos-crud',
            label: 'Proyecto',
            items: [
              {
                label: 'Nuevo proyecto',
                icon: 'plus-circle',
                hue: 'iris',
                disabled: catalog.axes.length === 0,
                onSelect: () =>
                  openProjectDialog({
                    kind: 'create-project',
                    defaultProgramId: selectedProject?.programId ?? catalog.programs[0]?.id,
                    defaultAxisId: selectedProject?.axisId,
                  }),
              },
              {
                label: 'Eliminar',
                icon: 'trash',
                hue: 'coral',
                disabled: !selectedProject,
                onSelect: () => {
                  if (selectedProject) {
                    openProjectDialog({ kind: 'delete-project', project: selectedProject });
                  }
                },
              },
            ],
          },
          {
            id: 'proyectos-subpages',
            label: 'Subpáginas',
            items: [
              {
                label: 'Documentos',
                icon: 'files',
                hue: 'sky',
                disabled: !selectedProject,
                onSelect: () => {
                  if (selectedProject) setActiveSubpage('docs');
                },
              },
              {
                label: 'Riesgos',
                icon: 'warning',
                hue: 'apricot',
                disabled: !selectedProject,
                onSelect: () => {
                  if (selectedProject) setActiveSubpage('risks');
                },
              },
              {
                label: 'Instrucciones IA',
                icon: 'lightning',
                hue: 'orchid',
                disabled: !selectedProject,
                onSelect: () => {
                  if (selectedProject) setActiveSubpage('ai');
                },
              },
            ],
          },
        );
      }

      groups.push({
        id: 'proyectos-quick',
        label: 'Acciones rápidas',
        items: [
          {
            label: 'Abrir en Explorador',
            icon: 'folder-open',
            hue: 'sky',
            disabled: !selectedProject,
            onSelect: () => {
              if (selectedProject) handleOpenInExplorer(selectedProject);
            },
          },
          {
            label: 'Copiar ruta',
            icon: 'copy',
            disabled: !selectedProject,
            onSelect: () => {
              if (selectedProject) handleCopyRelativePath(selectedProject);
            },
          },
          {
            label: 'Copiar ID',
            icon: 'barcode',
            hue: 'iris',
            disabled: !selectedProject?.canonicalId,
            onSelect: () => {
              if (selectedProject) handleCopyCanonicalId(selectedProject);
            },
          },
        ],
      });
    } else if (section === 'programas-ejes' && workspaceReady) {
      groups.push(
        {
          id: 'programas',
          label: 'Programas',
          items: [
            {
              label: 'Nuevo programa',
              icon: 'plus-circle',
              hue: 'iris',
              onSelect: () => openCatalogDialog({ kind: 'create-program' }),
            },
            {
              label: 'Editar',
              icon: 'pencil-simple',
              disabled: !selectedProgram,
              onSelect: () => {
                if (selectedProgram) {
                  openCatalogDialog({ kind: 'edit-program', program: selectedProgram });
                }
              },
            },
            {
              label: 'Eliminar',
              icon: 'trash',
              hue: 'coral',
              disabled: !selectedProgram,
              onSelect: () => {
                if (selectedProgram) {
                  openCatalogDialog({ kind: 'delete-program', program: selectedProgram });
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
                openCatalogDialog({
                  kind: 'create-axis',
                  defaultProgramId: selectedProgram?.id ?? catalog.programs[0]?.id ?? '',
                }),
            },
            {
              label: 'Editar eje',
              icon: 'pencil-simple',
              disabled: !selectedAxis,
              onSelect: () => {
                if (selectedAxis) openCatalogDialog({ kind: 'edit-axis', axis: selectedAxis });
              },
            },
            {
              label: 'Eliminar eje',
              icon: 'trash',
              hue: 'coral',
              disabled: !selectedAxis,
              onSelect: () => {
                if (selectedAxis) openCatalogDialog({ kind: 'delete-axis', axis: selectedAxis });
              },
            },
          ],
        },
      );
    }

    groups.push({
      id: `${section}-${activeSubpage ?? 'main'}-workspace`,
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
    });

    return [{ id: 'general', label: 'Inicio', groups }];
  }, [
    section,
    activeSubpage,
    workspaceReady,
    catalog.programs,
    catalog.axes.length,
    selectedProgram,
    selectedAxis,
    selectedProject,
    workspace?.exists,
    isInitializingWorkspace,
    onPickWorkspace,
    onRefreshWorkspace,
    openCatalogDialog,
    openProjectDialog,
    handleOpenInExplorer,
    handleCopyRelativePath,
    handleCopyCanonicalId,
  ]);

  const loadError =
    catalogQuery.error instanceof Error
      ? catalogQuery.error.message
      : catalogQuery.error
        ? String(catalogQuery.error)
        : null;

  const isSubpageView = Boolean(
    workspace?.exists && section === 'proyectos' && activeSubpage && selectedProject,
  );
  const subpageMeta = activeSubpage ? PROJECT_SUBPAGE_META[activeSubpage] : null;

  const topBar = isSubpageView && subpageMeta && selectedProject ? (
    <TopBar
      app={{ name: subpageMeta.label, icon: subpageMeta.icon, hue: 'iris' }}
      onLauncher={onOpenLauncher}
      launcherOpen={launcherOpen}
      nav={[{ id: 'back', label: 'Volver', icon: 'arrow-u-up-left' }]}
      onNavigate={(id) => {
        if (id === 'back') setActiveSubpage(null);
      }}
      end={
        <div className="flex items-center gap-2">
          <Pill hue="iris" solid>
            <span className="font-mono">{selectedProject.canonicalId ?? selectedProject.folderName}</span>
            {' · '}
            {selectedProject.name}
          </Pill>
          <Pill hue={sync.connected ? 'mint' : 'neutral'} dot>
            {sync.connected ? 'Sync activo' : 'Sin sync'}
          </Pill>
          <Pill hue={mode === 'electron' ? 'iris' : 'sky'} dot>
            {mode === 'electron' ? 'Electron' : 'Web Debug'}
          </Pill>
        </div>
      }
    />
  ) : (
    <TopBar
      app={{ name: 'Proyectos', icon: 'kanban', hue: 'iris' }}
      onLauncher={onOpenLauncher}
      launcherOpen={launcherOpen}
      nav={NAV_ITEMS}
      current={section}
      onNavigate={(id) => {
        setActiveSubpage(null);
        setSection(id as ProyectosSection);
      }}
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
  );

  const ribbon = <Ribbon tabs={ribbonTabs} />;

  const useNavFrame = Boolean(workspace?.exists && section === 'proyectos' && !activeSubpage);

  const mainContent = !workspace?.exists ? (
    <Window title="Configurar workspace" icon="folder-open" hue="sky" active>
      <div className="flex flex-col gap-3 max-w-2xl">
        <p className="text-body" style={{ color: 'var(--ink-muted)' }}>
          Usa <strong>Carpeta OneDrive</strong> en la cinta superior para configurar la carpeta
          local de OneDrive (<code>ArmaliWorkspace</code>), inicializar automáticamente{' '}
          <code>antea/_shared/</code> y <code>antea/proyectos/</code> y activar la sincronización en
          caliente.
        </p>
      </div>
    </Window>
  ) : section === 'programas-ejes' ? (
    <ProgramasEjesView
      catalog={catalog}
      axisProjects={axisProjects}
      isLoading={catalogQuery.isLoading || !workspaceReady}
      loadError={loadError}
      selectedProgramId={selectedProgramId}
      selectedAxisId={selectedAxisId}
      onSelectProgram={(id) => {
        setSelectedProgramId(id);
        setSelectedAxisId(null);
      }}
      onSelectAxis={setSelectedAxisId}
      onEditProgram={(program) => openCatalogDialog({ kind: 'edit-program', program })}
      onDeleteProgram={(program) => openCatalogDialog({ kind: 'delete-program', program })}
      onCreateAxis={(programId) =>
        openCatalogDialog({ kind: 'create-axis', defaultProgramId: programId })
      }
      onEditAxis={(axis) => openCatalogDialog({ kind: 'edit-axis', axis })}
      onDeleteAxis={(axis) => openCatalogDialog({ kind: 'delete-axis', axis })}
    />
  ) : activeSubpage && selectedProject ? (
    <ProyectoSubpageView project={selectedProject} subpage={activeSubpage} />
  ) : (
    <ProyectoDetailView
      catalog={catalog}
      project={selectedProject}
      isLoading={catalogQuery.isLoading || !workspaceReady}
      loadError={loadError}
      isSaving={updateProject.isPending}
      isMigrating={migrateProject.isPending}
      actionError={projectActionError}
      onUpdateProject={(input) => {
        setProjectActionError(null);
        updateProject.mutate(input, {
          onSuccess: ({ project }) => {
            setSelectedProjectKey(getProjectKey(project));
            setToast({
              title: `Proyecto ${project.canonicalId ?? project.name} actualizado.`,
              hue: 'mint',
            });
          },
          onError: (err) =>
            setProjectActionError(err instanceof Error ? err.message : String(err)),
        });
      }}
      onMigrateProject={(input) => {
        setProjectActionError(null);
        migrateProject.mutate(input, {
          onSuccess: ({ project }) => {
            setSelectedProjectKey(getProjectKey(project));
            setToast({
              title: `Proyecto migrado a ${project.programId}/${project.axisId} (${project.canonicalId ?? project.folderName}).`,
              hue: 'mint',
            });
          },
          onError: (err) =>
            setProjectActionError(err instanceof Error ? err.message : String(err)),
        });
      }}
    />
  );

  const isDocsWorkspace = Boolean(
    workspace?.exists && section === 'proyectos' && activeSubpage === 'docs' && selectedProject,
  );
  const isRisksWorkspace = Boolean(
    workspace?.exists && section === 'proyectos' && activeSubpage === 'risks' && selectedProject,
  );
  const isAiWorkspace = Boolean(
    workspace?.exists && section === 'proyectos' && activeSubpage === 'ai' && selectedProject,
  );

  const selectedProjectProgramName = selectedProject
    ? catalog.programs.find((p) => p.id === selectedProject.programId)?.name
    : undefined;
  const selectedProjectAxisName = selectedProject
    ? catalog.axes.find((a) => a.id === selectedProject.axisId)?.name
    : undefined;

  return (
    <>
      {isDocsWorkspace && selectedProject ? (
        <ProjectDocsWorkspace
          key={getProjectKey(selectedProject)}
          project={selectedProject}
          mode={mode}
          launcherOpen={launcherOpen}
          sync={sync}
          statusBar={statusBar}
          isInitializingWorkspace={isInitializingWorkspace}
          onOpenLauncher={onOpenLauncher}
          onBack={() => setActiveSubpage(null)}
          onPickWorkspace={onPickWorkspace}
          onRefreshWorkspace={onRefreshWorkspace}
          onNotify={setToast}
        />
      ) : isRisksWorkspace && selectedProject ? (
        <ProjectRisksWorkspace
          key={getProjectKey(selectedProject)}
          project={selectedProject}
          mode={mode}
          launcherOpen={launcherOpen}
          sync={sync}
          statusBar={statusBar}
          isInitializingWorkspace={isInitializingWorkspace}
          onOpenLauncher={onOpenLauncher}
          onBack={() => setActiveSubpage(null)}
          onPickWorkspace={onPickWorkspace}
          onRefreshWorkspace={onRefreshWorkspace}
          onNotify={setToast}
        />
      ) : isAiWorkspace && selectedProject ? (
        <ProjectInstructionsWorkspace
          key={getProjectKey(selectedProject)}
          project={selectedProject}
          programName={selectedProjectProgramName}
          axisName={selectedProjectAxisName}
          mode={mode}
          launcherOpen={launcherOpen}
          sync={sync}
          statusBar={statusBar}
          isInitializingWorkspace={isInitializingWorkspace}
          onOpenLauncher={onOpenLauncher}
          onBack={() => setActiveSubpage(null)}
          onPickWorkspace={onPickWorkspace}
          onRefreshWorkspace={onRefreshWorkspace}
          onNotify={setToast}
        />
      ) : useNavFrame ? (
        <NavFrame
          topBar={topBar}
          ribbon={ribbon}
          statusBar={statusBar}
          asideWidth={400}
          asideLabel="Árbol de proyectos"
          aside={
            <ProyectosTreeSidebar
              catalog={catalog}
              axisProjects={axisProjects}
              selectedProjectKey={selectedProjectKey}
              isLoading={catalogQuery.isLoading || !workspaceReady}
              onSelectProject={handleSelectProject}
              onCreateProjectIn={(programId, axisId) =>
                openProjectDialog({
                  kind: 'create-project',
                  defaultProgramId: programId,
                  defaultAxisId: axisId,
                })
              }
              onOpenSubpage={handleOpenSubpage}
              onOpenInExplorer={handleOpenInExplorer}
              onCopyRelativePath={handleCopyRelativePath}
              onCopyCanonicalId={handleCopyCanonicalId}
              onDeleteProject={(project) => openProjectDialog({ kind: 'delete-project', project })}
            />
          }
        >
          {mainContent}
        </NavFrame>
      ) : (
        <AppFrame topBar={topBar} ribbon={ribbon} statusBar={statusBar}>
          {mainContent}
        </AppFrame>
      )}

      <ProgramasEjesDialogs
        dialog={catalogDialog}
        catalog={catalog}
        axisProjects={axisProjects}
        isPending={isCatalogMutating}
        errorMessage={dialogError}
        onClose={closeCatalogDialog}
        onCreateProgram={(input) => {
          setDialogError(null);
          createProgram.mutate(input, {
            onSuccess: () => {
              setSelectedProgramId(input.id);
              setSelectedAxisId(null);
              closeCatalogDialog();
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
              closeCatalogDialog();
              setToast({ title: `Programa ${input.id} actualizado.`, hue: 'mint' });
            },
            onError: (err) => setDialogError(err instanceof Error ? err.message : String(err)),
          });
        }}
        onDeleteProgram={(input) => {
          setDialogError(null);
          deleteProgram.mutate(input, {
            onSuccess: () => {
              closeCatalogDialog();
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
              closeCatalogDialog();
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
              closeCatalogDialog();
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
              closeCatalogDialog();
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

      <ProyectosDialogs
        dialog={projectDialog}
        catalog={catalog}
        isPending={isProjectDialogMutating}
        errorMessage={dialogError}
        onClose={closeProjectDialog}
        onCreateProject={(input) => {
          setDialogError(null);
          createProject.mutate(input, {
            onSuccess: ({ project }) => {
              setSelectedProjectKey(getProjectKey(project));
              setSection('proyectos');
              setActiveSubpage(null);
              closeProjectDialog();
              setToast({
                title: `Proyecto ${project.canonicalId ?? project.name} creado.`,
                hue: 'mint',
              });
            },
            onError: (err) => setDialogError(err instanceof Error ? err.message : String(err)),
          });
        }}
        onCancelProject={(project) => {
          setDialogError(null);
          updateProject.mutate(
            {
              programId: project.programId,
              axisId: project.axisId,
              folderName: project.folderName,
              name: project.name,
              status: 'cancelado',
            },
            {
              onSuccess: ({ project: updated }) => {
                setSelectedProjectKey(getProjectKey(updated));
                closeProjectDialog();
                setToast({
                  title: `Proyecto ${updated.canonicalId ?? updated.name} cambiado a cancelado.`,
                  hue: 'mint',
                });
              },
              onError: (err) => setDialogError(err instanceof Error ? err.message : String(err)),
            },
          );
        }}
        onDeleteProject={(project) => {
          setDialogError(null);
          deleteProject.mutate(
            {
              programId: project.programId,
              axisId: project.axisId,
              folderName: project.folderName,
            },
            {
              onSuccess: () => {
                if (selectedProjectKey === getProjectKey(project)) {
                  setSelectedProjectKey(null);
                  setActiveSubpage(null);
                }
                closeProjectDialog();
                setToast({
                  title: `Proyecto ${project.canonicalId ?? project.name} eliminado definitivamente.`,
                  hue: 'mint',
                });
              },
              onError: (err) => setDialogError(err instanceof Error ? err.message : String(err)),
            },
          );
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
