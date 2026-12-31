import { useMemo } from 'react';
import { ContextMenu, Pill, TreeView, type MenuItem, type TreeNode } from '@armali/ui';
import type { DocTreeNode } from '../../../../shared/documents.js';
import type {
  InstructionScope,
  ProjectInstructionsSnapshot,
} from '../../../../shared/instructions.js';
import type {
  ActiveDocTarget,
  DocClipboardItem,
} from '../docs/ProjectDocsTreeSidebar.js';
import type { SelectedInstructionTarget } from './useProjectInstructions.js';

export const AGENT_ROOT_NODE_ID = 'agent-root';

interface ProjectInstructionsTreeSidebarProps {
  snapshot: ProjectInstructionsSnapshot | undefined;
  programId: string;
  programName?: string;
  axisId: string;
  axisName?: string;
  isLoading: boolean;
  selected: SelectedInstructionTarget | null;
  activeAgentTarget: ActiveDocTarget | null;
  expandedAgentPaths: string[];
  agentRootExpanded: boolean;
  clipboard: DocClipboardItem | null;
  onExpandedChange: (nextAgentRootExpanded: boolean, nextAgentFolderPaths: string[]) => void;
  onSelectScope: (scope: InstructionScope, openInEdit?: boolean) => void;
  onSelectAgentFile: (relativePath: string, openInEdit?: boolean) => void;
  onCreateFileIn: (parentPath: string) => void;
  onCreateFolderIn: (parentPath: string) => void;
  onRenameEntry: (node: DocTreeNode) => void;
  onDeleteEntry: (node: DocTreeNode) => void;
  onCopyEntry: (node: DocTreeNode) => void;
  onCutEntry: (node: DocTreeNode) => void;
  onPasteInto: (targetFolderPath: string) => void;
}

function countFiles(nodes: DocTreeNode[]): number {
  let total = 0;
  for (const node of nodes) {
    if (node.kind === 'file') {
      total += 1;
    } else if (node.children) {
      total += countFiles(node.children);
    }
  }
  return total;
}

export function ProjectInstructionsTreeSidebar({
  snapshot,
  programId,
  programName,
  axisId,
  axisName,
  isLoading,
  selected,
  activeAgentTarget,
  expandedAgentPaths,
  agentRootExpanded,
  clipboard,
  onExpandedChange,
  onSelectScope,
  onSelectAgentFile,
  onCreateFileIn,
  onCreateFolderIn,
  onRenameEntry,
  onDeleteEntry,
  onCopyEntry,
  onCutEntry,
  onPasteInto,
}: ProjectInstructionsTreeSidebarProps) {
  const { treeItems, totalAgentFiles, activeScopesCount } = useMemo(() => {
    const scopes = snapshot?.scopes;
    const agentTree = snapshot?.agentTree ?? [];

    const buildScopeMenu = (scope: InstructionScope): MenuItem[] => [
      {
        label: 'Abrir en lectura',
        icon: 'book-open-text',
        hue: 'sky',
        onSelect: () => onSelectScope(scope, false),
      },
      {
        label: 'Abrir en edición',
        icon: 'pencil-simple',
        hue: 'mint',
        onSelect: () => onSelectScope(scope, true),
      },
    ];

    const mapAgentNode = (node: DocTreeNode): TreeNode => {
      const isCut = clipboard?.mode === 'cut' && clipboard.sourcePath === node.relativePath;

      if (node.kind === 'folder') {
        const children = (node.children ?? []).map(mapAgentNode);
        const menu: MenuItem[] = [
          {
            label: 'Nuevo documento aquí',
            icon: 'file-text',
            hue: 'mint',
            onSelect: () => onCreateFileIn(node.relativePath),
          },
          {
            label: 'Nueva carpeta aquí',
            icon: 'folder',
            hue: 'sky',
            onSelect: () => onCreateFolderIn(node.relativePath),
          },
          {
            label: 'Pegar aquí',
            icon: 'clipboard-text',
            hue: 'iris',
            disabled: !clipboard,
            onSelect: () => onPasteInto(node.relativePath),
          },
          { type: 'separator' },
          {
            label: 'Renombrar…',
            icon: 'pencil-simple',
            onSelect: () => onRenameEntry(node),
          },
          {
            label: 'Copiar',
            icon: 'copy',
            onSelect: () => onCopyEntry(node),
          },
          {
            label: 'Cortar',
            icon: 'scissors',
            onSelect: () => onCutEntry(node),
          },
          { type: 'separator' },
          {
            label: 'Eliminar carpeta…',
            icon: 'trash',
            danger: true,
            onSelect: () => onDeleteEntry(node),
          },
        ];

        return {
          id: `agent-folder:${node.relativePath}`,
          label: isCut ? `${node.name} (cortado)` : node.name,
          icon: 'folder',
          iconOpen: 'folder-open',
          hue: isCut ? 'neutral' : 'sky',
          meta: children.length > 0 ? children.length : undefined,
          items: children,
          menu,
        };
      }

      const menu: MenuItem[] = [
        {
          label: 'Abrir en lectura',
          icon: 'book-open-text',
          hue: 'sky',
          onSelect: () => onSelectAgentFile(node.relativePath, false),
        },
        {
          label: 'Abrir en edición',
          icon: 'pencil-simple',
          hue: 'mint',
          onSelect: () => onSelectAgentFile(node.relativePath, true),
        },
        { type: 'separator' },
        {
          label: 'Renombrar…',
          icon: 'pencil-simple',
          onSelect: () => onRenameEntry(node),
        },
        {
          label: 'Copiar',
          icon: 'copy',
          onSelect: () => onCopyEntry(node),
        },
        {
          label: 'Cortar',
          icon: 'scissors',
          onSelect: () => onCutEntry(node),
        },
        { type: 'separator' },
        {
          label: 'Eliminar documento…',
          icon: 'trash',
          danger: true,
          onSelect: () => onDeleteEntry(node),
        },
      ];

      return {
        id: `agent-file:${node.relativePath}`,
        label: isCut ? `${node.name} (cortado)` : node.name,
        icon: 'file-text',
        hue: isCut ? 'neutral' : 'orchid',
        menu,
      };
    };

    const agentChildren = agentTree.map(mapAgentNode);
    const agentFileCount = countFiles(agentTree);

    const agentRootMenu: MenuItem[] = [
      {
        label: 'Nuevo documento en _agent/',
        icon: 'file-text',
        hue: 'mint',
        onSelect: () => onCreateFileIn(''),
      },
      {
        label: 'Nueva carpeta en _agent/',
        icon: 'folder',
        hue: 'sky',
        onSelect: () => onCreateFolderIn(''),
      },
      {
        label: 'Pegar en _agent/',
        icon: 'clipboard-text',
        hue: 'iris',
        disabled: !clipboard,
        onSelect: () => onPasteInto(''),
      },
    ];

    const globalExists = scopes?.global.exists ?? false;
    const programExists = scopes?.program.exists ?? false;
    const axisExists = scopes?.axis.exists ?? false;

    const items: TreeNode[] = [
      {
        id: 'scope:global',
        label: '1 · Globales',
        icon: 'house',
        hue: globalExists ? 'orchid' : 'neutral',
        meta: globalExists ? 'Activo' : 'Sin crear',
        menu: buildScopeMenu('global'),
      },
      {
        id: 'scope:program',
        label: programName ? `2 · Programa · ${programId} (${programName})` : `2 · Programa · ${programId}`,
        icon: 'tree-structure',
        hue: programExists ? 'iris' : 'neutral',
        meta: programExists ? 'Activo' : 'Sin crear',
        menu: buildScopeMenu('program'),
      },
      {
        id: 'scope:axis',
        label: axisName ? `3 · Eje · ${axisId} (${axisName})` : `3 · Eje · ${axisId}`,
        icon: 'rows',
        hue: axisExists ? 'sky' : 'neutral',
        meta: axisExists ? 'Activo' : 'Sin crear',
        menu: buildScopeMenu('axis'),
      },
      {
        id: AGENT_ROOT_NODE_ID,
        label: '4 · Memoria del proyecto (_agent/)',
        icon: 'database',
        iconOpen: 'database',
        hue: 'orchid',
        meta: agentFileCount,
        items: agentChildren,
        menu: agentRootMenu,
      },
    ];

    const activeCount = [globalExists, programExists, axisExists].filter(Boolean).length;

    return {
      treeItems: items,
      totalAgentFiles: agentFileCount,
      activeScopesCount: activeCount,
    };
  }, [
    snapshot,
    programId,
    programName,
    axisId,
    axisName,
    clipboard,
    onSelectScope,
    onSelectAgentFile,
    onCreateFileIn,
    onCreateFolderIn,
    onRenameEntry,
    onDeleteEntry,
    onCopyEntry,
    onCutEntry,
    onPasteInto,
  ]);

  const rootContextMenu = useMemo<MenuItem[]>(
    () => [
      {
        label: 'Nuevo documento en _agent/',
        icon: 'file-text',
        hue: 'mint',
        onSelect: () => onCreateFileIn(''),
      },
      {
        label: 'Nueva carpeta en _agent/',
        icon: 'folder',
        hue: 'sky',
        onSelect: () => onCreateFolderIn(''),
      },
      {
        label: 'Pegar en _agent/',
        icon: 'clipboard-text',
        hue: 'iris',
        disabled: !clipboard,
        onSelect: () => onPasteInto(''),
      },
    ],
    [clipboard, onCreateFileIn, onCreateFolderIn, onPasteInto],
  );

  const selectedTreeId = useMemo(() => {
    if (!selected) return null;
    return selected.kind === 'scope'
      ? `scope:${selected.scope}`
      : `agent-file:${selected.relativePath}`;
  }, [selected]);

  const expandedTreeIds = useMemo(() => {
    const ids = expandedAgentPaths.map((p) => `agent-folder:${p}`);
    if (agentRootExpanded) {
      ids.unshift(AGENT_ROOT_NODE_ID);
    }
    return ids;
  }, [agentRootExpanded, expandedAgentPaths]);

  return (
    <div className="flex flex-col h-full min-h-0">
      <div
        className="flex items-center justify-between gap-2 px-3 py-2.5 shrink-0"
        style={{ borderBottom: '1px solid var(--hairline)' }}
      >
        <span className="text-label font-semibold">Jerarquía IA</span>
        <div className="flex items-center gap-1.5">
          <Pill hue="orchid" dot>
            {activeScopesCount}/3 niveles
          </Pill>
          <Pill hue="sky">
            {totalAgentFiles === 1 ? '1 en _agent' : `${totalAgentFiles} en _agent`}
          </Pill>
        </div>
      </div>

      {(clipboard || activeAgentTarget?.kind === 'folder') && (
        <div
          className="flex flex-wrap items-center gap-1.5 px-3 py-1.5 text-xs shrink-0"
          style={{ borderBottom: '1px solid var(--hairline)', background: 'var(--surface-2)' }}
        >
          {activeAgentTarget?.kind === 'folder' && (
            <Pill hue="sky" icon="folder-open">
              _agent/{activeAgentTarget.relativePath}
            </Pill>
          )}
          {clipboard && (
            <Pill
              hue={clipboard.mode === 'cut' ? 'apricot' : 'iris'}
              icon={clipboard.mode === 'cut' ? 'scissors' : 'copy'}
            >
              {clipboard.mode === 'cut' ? 'Cortado' : 'Copiado'}: {clipboard.name}
            </Pill>
          )}
        </div>
      )}

      <ContextMenu
        items={rootContextMenu}
        label="Acciones en _agent/"
        className="flex-1 min-h-0 flex flex-col"
      >
        <div className="flex-1 min-h-0 overflow-y-auto p-1.5">
          {isLoading ? (
            <p className="text-sm px-2 py-3" style={{ color: 'var(--ink-muted)' }}>
              Cargando instrucciones IA…
            </p>
          ) : (
            <TreeView
              label="Árbol de instrucciones IA"
              items={treeItems}
              selected={selectedTreeId}
              expanded={expandedTreeIds}
              onExpandedChange={(ids) => {
                const stringIds = ids.map(String);
                const nextRootExpanded = stringIds.includes(AGENT_ROOT_NODE_ID);
                const folderPaths = stringIds
                  .filter((id) => id.startsWith('agent-folder:'))
                  .map((id) => id.slice('agent-folder:'.length));
                onExpandedChange(nextRootExpanded, folderPaths);
              }}
              onSelect={(leaf) => {
                const id = String(leaf.id);
                if (id === 'scope:global' || id === 'scope:program' || id === 'scope:axis') {
                  onSelectScope(id.slice('scope:'.length) as InstructionScope);
                } else if (id.startsWith('agent-file:')) {
                  onSelectAgentFile(id.slice('agent-file:'.length));
                }
              }}
            />
          )}
        </div>
      </ContextMenu>
    </div>
  );
}
