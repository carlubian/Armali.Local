import { useMemo } from 'react';
import { Pill, TreeView, type MenuItem, type TreeNode } from '@armali/ui';
import {
  getProjectKey,
  type AxisProjectSummary,
  type Catalog,
} from '../../../shared/proyectos.js';
import { PROJECT_STATUS_META, type ProjectSubpage } from './projectStatus.js';

interface ProyectosTreeSidebarProps {
  catalog: Catalog;
  axisProjects: Record<string, AxisProjectSummary[]>;
  selectedProjectKey: string | null;
  isLoading: boolean;
  onSelectProject: (project: AxisProjectSummary) => void;
  onCreateProjectIn: (programId: string, axisId?: string) => void;
  onOpenSubpage: (project: AxisProjectSummary, subpage: ProjectSubpage) => void;
  onOpenInExplorer: (project: AxisProjectSummary) => void;
  onCopyRelativePath: (project: AxisProjectSummary) => void;
  onCopyCanonicalId: (project: AxisProjectSummary) => void;
  onDeleteProject: (project: AxisProjectSummary) => void;
}

export function ProyectosTreeSidebar({
  catalog,
  axisProjects,
  selectedProjectKey,
  isLoading,
  onSelectProject,
  onCreateProjectIn,
  onOpenSubpage,
  onOpenInExplorer,
  onCopyRelativePath,
  onCopyCanonicalId,
  onDeleteProject,
}: ProyectosTreeSidebarProps) {
  const { treeItems, projectByNodeId, defaultExpanded, totalProjects } = useMemo(() => {
    const map = new Map<string, AxisProjectSummary>();
    const expanded: string[] = [];
    let count = 0;

    const nodes: TreeNode[] = catalog.programs.map((program) => {
      const progNodeId = `prog:${program.id}`;
      expanded.push(progNodeId);

      const childAxes = catalog.axes.filter((axis) => axis.programId === program.id);
      let programProjectCount = 0;

      const axisNodes: TreeNode[] = childAxes.map((axis) => {
        const axisNodeId = `axis:${axis.id}`;
        expanded.push(axisNodeId);

        const projects = axisProjects[axis.id] ?? [];
        programProjectCount += projects.length;
        count += projects.length;

        const projectNodes: TreeNode[] = projects.map((project) => {
          const key = getProjectKey(project);
          const projNodeId = `proj:${key}`;
          map.set(projNodeId, project);
          const statusMeta = PROJECT_STATUS_META[project.status];

          const menu: MenuItem[] = [
            {
              label: 'Documentos',
              icon: 'files',
              hue: 'sky',
              onSelect: () => onOpenSubpage(project, 'docs'),
            },
            {
              label: 'Análisis de riesgos',
              icon: 'warning',
              hue: 'apricot',
              onSelect: () => onOpenSubpage(project, 'risks'),
            },
            {
              label: 'Instrucciones IA',
              icon: 'lightning',
              hue: 'orchid',
              onSelect: () => onOpenSubpage(project, 'ai'),
            },
            { type: 'separator' },
            {
              label: 'Abrir en Explorador',
              icon: 'folder-open',
              hue: 'sky',
              onSelect: () => onOpenInExplorer(project),
            },
            {
              label: 'Copiar ruta relativa',
              icon: 'copy',
              onSelect: () => onCopyRelativePath(project),
            },
            {
              label: 'Copiar ID canónico',
              icon: 'barcode',
              disabled: !project.canonicalId,
              onSelect: () => onCopyCanonicalId(project),
            },
            { type: 'separator' },
            {
              label: 'Eliminar proyecto…',
              icon: 'trash',
              danger: true,
              onSelect: () => onDeleteProject(project),
            },
          ];

          return {
            id: projNodeId,
            label: project.canonicalId ? `${project.canonicalId} · ${project.name}` : project.name,
            icon: statusMeta.icon,
            hue: statusMeta.hue,
            meta: statusMeta.label,
            menu,
          };
        });

        const axisMenu: MenuItem[] = [
          {
            label: 'Nuevo proyecto en este eje',
            icon: 'plus-circle',
            hue: 'iris',
            onSelect: () => onCreateProjectIn(program.id, axis.id),
          },
        ];

        return {
          id: axisNodeId,
          label: `${axis.id} · ${axis.name}`,
          icon: 'rows',
          hue: 'sky',
          meta: projects.length,
          items: projectNodes,
          menu: axisMenu,
        };
      });

      const programMenu: MenuItem[] =
        childAxes.length > 0
          ? [
              {
                label: 'Nuevo proyecto en este programa',
                icon: 'plus-circle',
                hue: 'iris',
                onSelect: () => onCreateProjectIn(program.id),
              },
            ]
          : [];

      return {
        id: progNodeId,
        label: `${program.id} · ${program.name}`,
        icon: 'folder',
        iconOpen: 'folder-open',
        hue: 'iris',
        meta: programProjectCount,
        items: axisNodes,
        menu: programMenu.length > 0 ? programMenu : null,
      };
    });

    return {
      treeItems: nodes,
      projectByNodeId: map,
      defaultExpanded: expanded,
      totalProjects: count,
    };
  }, [
    catalog.programs,
    catalog.axes,
    axisProjects,
    onCreateProjectIn,
    onOpenSubpage,
    onOpenInExplorer,
    onCopyRelativePath,
    onCopyCanonicalId,
    onDeleteProject,
  ]);

  const selectedNodeId = selectedProjectKey ? `proj:${selectedProjectKey}` : null;

  return (
    <div className="flex flex-col h-full min-h-0">
      <div
        className="flex items-center justify-between gap-2 px-3 py-2.5 shrink-0"
        style={{ borderBottom: '1px solid var(--hairline)' }}
      >
        <span className="text-label font-semibold">Árbol de proyectos</span>
        <Pill hue="iris" dot>
          {totalProjects === 1 ? '1 proyecto' : `${totalProjects} proyectos`}
        </Pill>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-1.5">
        {isLoading ? (
          <p className="text-sm px-2 py-3" style={{ color: 'var(--ink-muted)' }}>
            Cargando proyectos...
          </p>
        ) : treeItems.length === 0 ? (
          <p className="text-sm px-2 py-3" style={{ color: 'var(--ink-muted)' }}>
            No hay programas todavía. Crea Programas y Ejes desde la pestaña{' '}
            <strong>Programas / Ejes</strong> en la barra superior.
          </p>
        ) : (
          <TreeView
            label="Árbol de proyectos"
            items={treeItems}
            selected={selectedNodeId}
            defaultExpanded={defaultExpanded}
            onSelect={(leaf) => {
              const project = projectByNodeId.get(String(leaf.id));
              if (project) {
                onSelectProject(project);
              }
            }}
          />
        )}
      </div>
    </div>
  );
}
