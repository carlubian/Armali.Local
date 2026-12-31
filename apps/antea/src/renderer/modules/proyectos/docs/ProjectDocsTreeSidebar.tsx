import { useMemo } from 'react';
import { ContextMenu, Pill, TreeView, type MenuItem, type TreeNode } from '@armali/ui';
import type { DocTreeNode } from '../../../../shared/documents.js';

export interface DocClipboardItem {
  mode: 'copy' | 'cut';
  sourcePath: string;
  kind: 'file' | 'folder';
  name: string;
}

export interface ActiveDocTarget {
  relativePath: string;
  kind: 'file' | 'folder';
  name: string;
}

interface ProjectDocsTreeSidebarProps {
  nodes: DocTreeNode[];
  isLoading: boolean;
  selectedFilePath: string | null;
  activeTarget: ActiveDocTarget | null;
  expandedPaths: string[];
  clipboard: DocClipboardItem | null;
  onExpandedChange: (nextExpanded: string[]) => void;
  onSelectFile: (relativePath: string, openInEdit?: boolean) => void;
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

export function ProjectDocsTreeSidebar({
  nodes,
  isLoading,
  selectedFilePath,
  activeTarget,
  expandedPaths,
  clipboard,
  onExpandedChange,
  onSelectFile,
  onCreateFileIn,
  onCreateFolderIn,
  onRenameEntry,
  onDeleteEntry,
  onCopyEntry,
  onCutEntry,
  onPasteInto,
}: ProjectDocsTreeSidebarProps) {
  const { treeItems, totalFiles } = useMemo(() => {
    const mapNode = (node: DocTreeNode): TreeNode => {
      const isCut = clipboard?.mode === 'cut' && clipboard.sourcePath === node.relativePath;

      if (node.kind === 'folder') {
        const children = (node.children ?? []).map(mapNode);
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
          id: `folder:${node.relativePath}`,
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
          onSelect: () => onSelectFile(node.relativePath, false),
        },
        {
          label: 'Abrir en edición',
          icon: 'pencil-simple',
          hue: 'mint',
          onSelect: () => onSelectFile(node.relativePath, true),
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
        id: `file:${node.relativePath}`,
        label: isCut ? `${node.name} (cortado)` : node.name,
        icon: 'file-text',
        hue: isCut ? 'neutral' : 'iris',
        menu,
      };
    };

    return {
      treeItems: nodes.map(mapNode),
      totalFiles: countFiles(nodes),
    };
  }, [
    nodes,
    clipboard,
    onSelectFile,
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
        label: 'Nuevo documento en docs/',
        icon: 'file-text',
        hue: 'mint',
        onSelect: () => onCreateFileIn(''),
      },
      {
        label: 'Nueva carpeta en docs/',
        icon: 'folder',
        hue: 'sky',
        onSelect: () => onCreateFolderIn(''),
      },
      {
        label: 'Pegar en docs/',
        icon: 'clipboard-text',
        hue: 'iris',
        disabled: !clipboard,
        onSelect: () => onPasteInto(''),
      },
    ],
    [clipboard, onCreateFileIn, onCreateFolderIn, onPasteInto],
  );

  const selectedTreeId = selectedFilePath ? `file:${selectedFilePath}` : null;
  const expandedTreeIds = useMemo(() => expandedPaths.map((p) => `folder:${p}`), [expandedPaths]);

  return (
    <div className="flex flex-col h-full min-h-0">
      <div
        className="flex items-center justify-between gap-2 px-3 py-2.5 shrink-0"
        style={{ borderBottom: '1px solid var(--hairline)' }}
      >
        <span className="text-label font-semibold">Documentos (docs/)</span>
        <Pill hue="sky" dot>
          {totalFiles === 1 ? '1 archivo' : `${totalFiles} archivos`}
        </Pill>
      </div>

      {(clipboard || activeTarget?.kind === 'folder') && (
        <div
          className="flex flex-wrap items-center gap-1.5 px-3 py-1.5 text-xs shrink-0"
          style={{ borderBottom: '1px solid var(--hairline)', background: 'var(--surface-2)' }}
        >
          {activeTarget?.kind === 'folder' && (
            <Pill hue="sky" icon="folder-open">
              {activeTarget.relativePath}
            </Pill>
          )}
          {clipboard && (
            <Pill hue={clipboard.mode === 'cut' ? 'apricot' : 'iris'} icon={clipboard.mode === 'cut' ? 'scissors' : 'copy'}>
              {clipboard.mode === 'cut' ? 'Cortado' : 'Copiado'}: {clipboard.name}
            </Pill>
          )}
        </div>
      )}

      <ContextMenu items={rootContextMenu} label="Acciones en docs/" className="flex-1 min-h-0 flex flex-col">
        <div className="flex-1 min-h-0 overflow-y-auto p-1.5">
          {isLoading ? (
            <p className="text-sm px-2 py-3" style={{ color: 'var(--ink-muted)' }}>
              Cargando documentos…
            </p>
          ) : treeItems.length === 0 ? (
            <p className="text-sm px-2 py-3" style={{ color: 'var(--ink-muted)' }}>
              La carpeta <code>docs/</code> está vacía. Usa <strong>Nuevo documento</strong> o{' '}
              <strong>Nueva carpeta</strong> en la cinta superior (o clic derecho aquí) para
              empezar.
            </p>
          ) : (
            <TreeView
              label="Árbol de documentos"
              items={treeItems}
              selected={selectedTreeId}
              expanded={expandedTreeIds}
              onExpandedChange={(ids) => {
                const folderPaths = ids
                  .map(String)
                  .filter((id) => id.startsWith('folder:'))
                  .map((id) => id.slice('folder:'.length));
                onExpandedChange(folderPaths);
              }}
              onSelect={(leaf) => {
                const id = String(leaf.id);
                if (id.startsWith('file:')) {
                  onSelectFile(id.slice('file:'.length));
                }
              }}
            />
          )}
        </div>
      </ContextMenu>
    </div>
  );
}
