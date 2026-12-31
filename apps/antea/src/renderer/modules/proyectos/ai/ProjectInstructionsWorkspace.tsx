import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  NavFrame,
  Pill,
  Ribbon,
  TopBar,
  useMarkdownEditor,
  type Hue,
  type IconName,
  type RibbonTab,
} from '@armali/ui';
import type { RuntimeMode } from '@armali/runtime';
import {
  getDocBaseName,
  getParentRelativePath,
  type DocTreeNode,
} from '../../../../shared/documents.js';
import type { InstructionScope } from '../../../../shared/instructions.js';
import type { AxisProjectSummary } from '../../../../shared/proyectos.js';
import type { AnteaSyncState } from '../../types.js';
import {
  MarkdownDocumentPane,
  type ExternalDocumentConflict,
} from '../../../components/MarkdownDocumentPane.js';
import {
  buildMarkdownCoreGroups,
  buildMarkdownFormatGroups,
  buildMarkdownTableTab,
} from '../../../components/markdownRibbon.js';
import { UnsavedChangesDialog } from '../../../components/UnsavedChangesDialog.js';
import { ProjectDocsDialogs, type ProjectDocsDialogState } from '../docs/ProjectDocsDialogs.js';
import type { ActiveDocTarget, DocClipboardItem } from '../docs/ProjectDocsTreeSidebar.js';
import { ProjectInstructionsTreeSidebar } from './ProjectInstructionsTreeSidebar.js';
import {
  useProjectInstructions,
  type SelectedInstructionTarget,
} from './useProjectInstructions.js';

interface ProjectInstructionsWorkspaceProps {
  project: AxisProjectSummary;
  programName?: string;
  axisName?: string;
  mode: RuntimeMode;
  launcherOpen: boolean;
  sync: AnteaSyncState;
  statusBar: ReactNode;
  isInitializingWorkspace: boolean;
  onOpenLauncher: () => void;
  onBack: () => void;
  onPickWorkspace: () => void;
  onRefreshWorkspace: () => void;
  onNotify: (toast: { title: string; hue: 'mint' | 'coral' }) => void;
}

type PendingNavigationAction =
  | { type: 'select-scope'; scope: InstructionScope; openInEdit?: boolean }
  | { type: 'select-agent-file'; relativePath: string; openInEdit?: boolean }
  | { type: 'back' }
  | { type: 'open-launcher' };

function getTargetKey(target: SelectedInstructionTarget | null): string | null {
  if (!target) return null;
  return target.kind === 'scope' ? `scope:${target.scope}` : `agent:${target.relativePath}`;
}

function findNodeByPath(nodes: DocTreeNode[], relativePath: string): DocTreeNode | null {
  for (const node of nodes) {
    if (node.relativePath === relativePath) return node;
    if (node.children) {
      const found = findNodeByPath(node.children, relativePath);
      if (found) return found;
    }
  }
  return null;
}

function collectAncestorFolders(relativePath: string): string[] {
  const parts = relativePath.split('/');
  const ancestors: string[] = [];
  for (let i = 0; i < parts.length - 1; i++) {
    ancestors.push(parts.slice(0, i + 1).join('/'));
  }
  return ancestors;
}

function remapPathPrefix(pathValue: string, oldPrefix: string, newPrefix: string): string {
  if (pathValue === oldPrefix) return newPrefix;
  if (pathValue.startsWith(`${oldPrefix}/`)) {
    return `${newPrefix}${pathValue.slice(oldPrefix.length)}`;
  }
  return pathValue;
}

function getScopeDisplayMeta(
  scope: InstructionScope,
  project: AxisProjectSummary,
  programName?: string,
  axisName?: string,
): { title: string; shortLabel: string; subtitle: string; icon: IconName; hue: Hue } {
  if (scope === 'global') {
    return {
      title: 'Instrucciones globales',
      shortLabel: 'Globales',
      subtitle: 'proyectos/instructions.md',
      icon: 'house',
      hue: 'orchid',
    };
  }
  if (scope === 'program') {
    return {
      title: programName
        ? `Instrucciones del programa · ${project.programId} (${programName})`
        : `Instrucciones del programa · ${project.programId}`,
      shortLabel: `Programa ${project.programId}`,
      subtitle: `${project.programId}/instructions.md`,
      icon: 'tree-structure',
      hue: 'iris',
    };
  }
  return {
    title: axisName
      ? `Instrucciones del eje · ${project.axisId} (${axisName})`
      : `Instrucciones del eje · ${project.axisId}`,
    shortLabel: `Eje ${project.axisId}`,
    subtitle: `${project.programId}/${project.axisId}/instructions.md`,
    icon: 'rows',
    hue: 'sky',
  };
}

export function ProjectInstructionsWorkspace({
  project,
  programName,
  axisName,
  mode,
  launcherOpen,
  sync,
  statusBar,
  isInitializingWorkspace,
  onOpenLauncher,
  onBack,
  onPickWorkspace,
  onRefreshWorkspace,
  onNotify,
}: ProjectInstructionsWorkspaceProps) {
  const projectRef = useMemo(
    () => ({
      programId: project.programId,
      axisId: project.axisId,
      folderName: project.folderName,
    }),
    [project.programId, project.axisId, project.folderName],
  );

  const editor = useMarkdownEditor();

  const [selected, setSelected] = useState<SelectedInstructionTarget | null>(null);
  const [activeAgentTarget, setActiveAgentTarget] = useState<ActiveDocTarget | null>(null);
  const [agentRootExpanded, setAgentRootExpanded] = useState<boolean>(true);
  const [expandedAgentPaths, setExpandedAgentPaths] = useState<string[]>([]);
  const [reading, setReading] = useState<boolean>(true);

  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [loadedContent, setLoadedContent] = useState<string>('');
  const [loadedExists, setLoadedExists] = useState<boolean>(true);
  const [draft, setDraft] = useState<string>('');
  const [externalConflict, setExternalConflict] = useState<ExternalDocumentConflict>(null);
  const lastSeenDiskContentRef = useRef<string | null>(null);
  const lastSeenDiskExistsRef = useRef<boolean>(false);

  const [clipboard, setClipboard] = useState<DocClipboardItem | null>(null);
  const [dialog, setDialog] = useState<ProjectDocsDialogState>({ kind: 'none' });
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingNavigationAction | null>(null);

  const {
    overviewQuery,
    scopeFileQuery,
    agentFileQuery,
    writeScope,
    writeAgentDoc,
    createAgentFile,
    createAgentFolder,
    renameAgentEntry,
    deleteAgentEntry,
    pasteAgentEntry,
  } = useProjectInstructions(projectRef, selected);

  const snapshot = overviewQuery.data;
  const agentTreeNodes = snapshot?.agentTree ?? [];
  const selectedKey = getTargetKey(selected);
  const isDirty = Boolean(selectedKey && loadedKey === selectedKey && draft !== loadedContent);
  const isSaving = writeScope.isPending || writeAgentDoc.isPending;

  // Sync loaded document (scope instructions.md OR _agent/ file) and handle chokidar hot reload.
  useEffect(() => {
    if (!selected || !selectedKey) {
      setLoadedKey(null);
      setLoadedContent('');
      setLoadedExists(true);
      setDraft('');
      setExternalConflict(null);
      lastSeenDiskContentRef.current = null;
      lastSeenDiskExistsRef.current = false;
      return;
    }

    if (selected.kind === 'scope') {
      const fileData = scopeFileQuery.data;
      if (!fileData || fileData.scope !== selected.scope) {
        return;
      }

      if (loadedKey !== selectedKey) {
        setLoadedKey(selectedKey);
        setLoadedContent(fileData.content);
        setLoadedExists(fileData.exists);
        setDraft(fileData.content);
        setExternalConflict(null);
        lastSeenDiskContentRef.current = fileData.content;
        lastSeenDiskExistsRef.current = fileData.exists;
        editor.scroll.current = 0;
        setDocError(null);
        return;
      }

      const currentlyDirty = draft !== loadedContent;

      if (!fileData.exists && lastSeenDiskExistsRef.current) {
        lastSeenDiskExistsRef.current = false;
        lastSeenDiskContentRef.current = '';
        if (currentlyDirty) {
          setExternalConflict('deleted');
        } else {
          setLoadedExists(false);
          setLoadedContent('');
          setDraft('');
          setExternalConflict(null);
          onNotify({
            title: `El archivo "${fileData.relativePath}" fue eliminado externamente.`,
            hue: 'coral',
          });
        }
        return;
      }

      if (
        fileData.exists &&
        (!lastSeenDiskExistsRef.current || fileData.content !== lastSeenDiskContentRef.current)
      ) {
        lastSeenDiskExistsRef.current = true;
        lastSeenDiskContentRef.current = fileData.content;

        if (!currentlyDirty) {
          setLoadedExists(true);
          setLoadedContent(fileData.content);
          setDraft(fileData.content);
          setExternalConflict(null);
        } else if (fileData.content !== draft) {
          setExternalConflict('modified');
        } else {
          setLoadedExists(true);
          setLoadedContent(fileData.content);
          setExternalConflict(null);
        }
      }
      return;
    }

    // Selected an `_agent/` file
    const fileData = agentFileQuery.data;
    if (!fileData || fileData.relativePath !== selected.relativePath) {
      return;
    }

    if (loadedKey !== selectedKey) {
      if (!fileData.exists) {
        setSelected(null);
        setActiveAgentTarget(null);
        return;
      }
      setLoadedKey(selectedKey);
      setLoadedContent(fileData.content);
      setLoadedExists(true);
      setDraft(fileData.content);
      setExternalConflict(null);
      lastSeenDiskContentRef.current = fileData.content;
      lastSeenDiskExistsRef.current = true;
      editor.scroll.current = 0;
      setDocError(null);
      return;
    }

    const currentlyDirty = draft !== loadedContent;

    if (!fileData.exists) {
      if (currentlyDirty) {
        setExternalConflict('deleted');
      } else {
        setSelected(null);
        setLoadedKey(null);
        setActiveAgentTarget(null);
        setExternalConflict(null);
        onNotify({
          title: `El documento "_agent/${fileData.relativePath}" fue eliminado externamente.`,
          hue: 'coral',
        });
      }
      return;
    }

    if (fileData.content !== lastSeenDiskContentRef.current) {
      lastSeenDiskContentRef.current = fileData.content;
      lastSeenDiskExistsRef.current = true;

      if (!currentlyDirty) {
        setLoadedContent(fileData.content);
        setDraft(fileData.content);
        setExternalConflict(null);
      } else if (fileData.content !== draft) {
        setExternalConflict('modified');
      } else {
        setLoadedContent(fileData.content);
        setExternalConflict(null);
      }
    }
  }, [
    selected,
    selectedKey,
    scopeFileQuery.data,
    agentFileQuery.data,
    loadedKey,
    loadedContent,
    draft,
    editor.scroll,
    onNotify,
  ]);

  // Keep activeAgentTarget synced if `_agent/` tree updates externally
  useEffect(() => {
    if (!activeAgentTarget) return;
    const found = findNodeByPath(agentTreeNodes, activeAgentTarget.relativePath);
    if (!found) {
      setActiveAgentTarget(null);
    }
  }, [agentTreeNodes, activeAgentTarget]);

  const executePendingAction = useCallback(
    (action: PendingNavigationAction) => {
      if (action.type === 'back') {
        onBack();
        return;
      }
      if (action.type === 'open-launcher') {
        onOpenLauncher();
        return;
      }
      if (action.type === 'select-scope') {
        setDocError(null);
        setExternalConflict(null);
        setSelected({ kind: 'scope', scope: action.scope });
        setActiveAgentTarget(null);
        if (action.openInEdit !== undefined) {
          setReading(!action.openInEdit);
        }
        return;
      }
      setDocError(null);
      setExternalConflict(null);
      setSelected({ kind: 'agent-file', relativePath: action.relativePath });
      setActiveAgentTarget({
        relativePath: action.relativePath,
        kind: 'file',
        name: getDocBaseName(action.relativePath),
      });
      if (action.openInEdit !== undefined) {
        setReading(!action.openInEdit);
      }
    },
    [onBack, onOpenLauncher],
  );

  const guardUnsavedThen = useCallback(
    (action: PendingNavigationAction) => {
      if (
        action.type === 'select-scope' &&
        selected?.kind === 'scope' &&
        selected.scope === action.scope
      ) {
        if (action.openInEdit !== undefined) {
          setReading(!action.openInEdit);
        }
        return;
      }
      if (
        action.type === 'select-agent-file' &&
        selected?.kind === 'agent-file' &&
        selected.relativePath === action.relativePath
      ) {
        if (action.openInEdit !== undefined) {
          setReading(!action.openInEdit);
        }
        return;
      }

      if (isDirty) {
        setPendingAction(action);
        return;
      }

      executePendingAction(action);
    },
    [isDirty, selected, executePendingAction],
  );

  const handleSave = useCallback(async (): Promise<boolean> => {
    if (!selected || isSaving) return false;
    setDocError(null);
    try {
      if (selected.kind === 'scope') {
        const wasMissing = !loadedExists;
        const saved = await writeScope.mutateAsync({
          scope: selected.scope,
          content: draft,
        });
        setLoadedContent(saved.content);
        setLoadedExists(true);
        setDraft(saved.content);
        setExternalConflict(null);
        lastSeenDiskContentRef.current = saved.content;
        lastSeenDiskExistsRef.current = true;
        const meta = getScopeDisplayMeta(selected.scope, project, programName, axisName);
        onNotify({
          title: wasMissing
            ? `Instrucciones (${meta.shortLabel}) creadas y guardadas.`
            : `Instrucciones (${meta.shortLabel}) guardadas.`,
          hue: 'mint',
        });
        return true;
      }

      const saved = await writeAgentDoc.mutateAsync({
        relativePath: selected.relativePath,
        content: draft,
      });
      setLoadedContent(saved.content);
      setLoadedExists(true);
      setDraft(saved.content);
      setExternalConflict(null);
      lastSeenDiskContentRef.current = saved.content;
      lastSeenDiskExistsRef.current = true;
      onNotify({ title: `Documento "_agent/${saved.relativePath}" guardado.`, hue: 'mint' });
      return true;
    } catch (err) {
      setDocError(err instanceof Error ? err.message : String(err));
      return false;
    }
  }, [
    selected,
    isSaving,
    loadedExists,
    writeScope,
    writeAgentDoc,
    draft,
    project,
    programName,
    axisName,
    onNotify,
  ]);

  const handleExpandedChange = useCallback(
    (nextRootExpanded: boolean, nextFolderPaths: string[]) => {
      const prevSet = new Set(expandedAgentPaths);
      const nextSet = new Set(nextFolderPaths);
      let toggledFolder: string | null = null;

      for (const folderPath of nextFolderPaths) {
        if (!prevSet.has(folderPath)) {
          toggledFolder = folderPath;
          break;
        }
      }
      if (!toggledFolder) {
        for (const folderPath of expandedAgentPaths) {
          if (!nextSet.has(folderPath)) {
            toggledFolder = folderPath;
            break;
          }
        }
      }

      setAgentRootExpanded(nextRootExpanded);
      setExpandedAgentPaths(nextFolderPaths);
      if (toggledFolder) {
        setActiveAgentTarget({
          relativePath: toggledFolder,
          kind: 'folder',
          name: getDocBaseName(toggledFolder),
        });
      }
    },
    [expandedAgentPaths],
  );

  const targetFolderForCreateOrPaste = useMemo(() => {
    if (!activeAgentTarget) return '';
    return activeAgentTarget.kind === 'folder'
      ? activeAgentTarget.relativePath
      : getParentRelativePath(activeAgentTarget.relativePath);
  }, [activeAgentTarget]);

  const activeAgentNode = useMemo(
    () =>
      activeAgentTarget ? findNodeByPath(agentTreeNodes, activeAgentTarget.relativePath) : null,
    [agentTreeNodes, activeAgentTarget],
  );

  const openDialog = useCallback((next: ProjectDocsDialogState) => {
    setDialogError(null);
    setDialog(next);
  }, []);

  const closeDialog = useCallback(() => {
    setDialogError(null);
    setDialog({ kind: 'none' });
  }, []);

  const handleCopyNode = useCallback(
    (node: DocTreeNode) => {
      setClipboard({
        mode: 'copy',
        sourcePath: node.relativePath,
        kind: node.kind,
        name: node.name,
      });
      onNotify({ title: `Copiado al portapapeles: ${node.name}`, hue: 'mint' });
    },
    [onNotify],
  );

  const handleCutNode = useCallback(
    (node: DocTreeNode) => {
      setClipboard({
        mode: 'cut',
        sourcePath: node.relativePath,
        kind: node.kind,
        name: node.name,
      });
      onNotify({ title: `Cortado al portapapeles: ${node.name}`, hue: 'mint' });
    },
    [onNotify],
  );

  const handlePasteInto = useCallback(
    (targetFolderPath: string) => {
      if (!clipboard) return;
      pasteAgentEntry.mutate(
        {
          sourcePath: clipboard.sourcePath,
          targetFolderPath,
          mode: clipboard.mode,
        },
        {
          onSuccess: (result) => {
            setAgentRootExpanded(true);
            if (targetFolderPath) {
              setExpandedAgentPaths((prev) =>
                prev.includes(targetFolderPath) ? prev : [...prev, targetFolderPath],
              );
            }
            if (clipboard.mode === 'cut') {
              if (selected?.kind === 'agent-file') {
                const remapped = remapPathPrefix(
                  selected.relativePath,
                  clipboard.sourcePath,
                  result.newPath,
                );
                if (remapped !== selected.relativePath) {
                  setSelected({ kind: 'agent-file', relativePath: remapped });
                  setLoadedKey(`agent:${remapped}`);
                }
              }
              setClipboard(null);
            }
            onNotify({
              title:
                clipboard.mode === 'cut'
                  ? `Movido a _agent/${result.newPath}`
                  : `Copiado en _agent/${result.newPath}`,
              hue: 'mint',
            });
          },
          onError: (err) => {
            onNotify({
              title: err instanceof Error ? err.message : String(err),
              hue: 'coral',
            });
          },
        },
      );
    },
    [clipboard, pasteAgentEntry, selected, onNotify],
  );

  const ribbonTabs = useMemo<RibbonTab[]>(() => {
    const hasDocument = Boolean(selected);
    const coreGroups = buildMarkdownCoreGroups({
      hasDocument,
      reading,
      isDirty,
      isSaving,
      onSetReading: (nextReading) => setReading(nextReading),
      onSave: () => {
        void handleSave();
      },
    });

    const formatGroups = buildMarkdownFormatGroups(editor, {
      disabled: !hasDocument || reading,
    });

    const homeGroups: RibbonTab['groups'] = [
      ...coreGroups,
      {
        id: 'ai-agent-files',
        label: 'Memoria (_agent/)',
        items: [
          {
            label: 'Nuevo doc',
            icon: 'file-text',
            hue: 'mint',
            onSelect: () =>
              openDialog({ kind: 'create-file', parentPath: targetFolderForCreateOrPaste }),
          },
          {
            label: 'Nueva carpeta',
            icon: 'folder',
            hue: 'sky',
            onSelect: () =>
              openDialog({ kind: 'create-folder', parentPath: targetFolderForCreateOrPaste }),
          },
          {
            label: 'Renombrar',
            icon: 'pencil-simple',
            disabled: !activeAgentNode,
            onSelect: () => {
              if (activeAgentNode) openDialog({ kind: 'rename', node: activeAgentNode });
            },
          },
          {
            label: 'Eliminar',
            icon: 'trash',
            hue: 'coral',
            disabled: !activeAgentNode,
            onSelect: () => {
              if (activeAgentNode) openDialog({ kind: 'delete', node: activeAgentNode });
            },
          },
        ],
      },
      {
        id: 'ai-clipboard',
        label: 'Portapapeles',
        items: [
          {
            label: 'Copiar',
            icon: 'copy',
            disabled: !activeAgentNode,
            onSelect: () => {
              if (activeAgentNode) handleCopyNode(activeAgentNode);
            },
          },
          {
            label: 'Cortar',
            icon: 'scissors',
            disabled: !activeAgentNode,
            onSelect: () => {
              if (activeAgentNode) handleCutNode(activeAgentNode);
            },
          },
          {
            label: 'Pegar',
            icon: 'clipboard-text',
            hue: 'iris',
            disabled: !clipboard || pasteAgentEntry.isPending,
            onSelect: () => handlePasteInto(targetFolderForCreateOrPaste),
          },
        ],
      },
      {
        id: 'ai-workspace',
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
            disabled: isInitializingWorkspace,
            onSelect: onRefreshWorkspace,
          },
        ],
      },
    ];

    const tabs: RibbonTab[] = [
      { id: 'ai-home', label: 'Inicio', groups: homeGroups },
      { id: 'ai-format', label: 'Formato', groups: formatGroups },
    ];

    const tableTab = buildMarkdownTableTab(editor, {
      disabled: !hasDocument || reading,
    });
    if (tableTab) {
      tabs.push(tableTab);
    }

    return tabs;
  }, [
    selected,
    reading,
    isDirty,
    isSaving,
    handleSave,
    editor,
    targetFolderForCreateOrPaste,
    activeAgentNode,
    clipboard,
    pasteAgentEntry.isPending,
    isInitializingWorkspace,
    openDialog,
    handleCopyNode,
    handleCutNode,
    handlePasteInto,
    onPickWorkspace,
    onRefreshWorkspace,
  ]);

  const topBar = (
    <TopBar
      app={{ name: 'Instrucciones IA', icon: 'lightning', hue: 'iris' }}
      onLauncher={() => guardUnsavedThen({ type: 'open-launcher' })}
      launcherOpen={launcherOpen}
      nav={[{ id: 'back', label: 'Volver', icon: 'arrow-u-up-left' }]}
      onNavigate={(id) => {
        if (id === 'back') guardUnsavedThen({ type: 'back' });
      }}
      end={
        <div className="flex items-center gap-2">
          <Pill hue="iris" solid>
            <span className="font-mono">{project.canonicalId ?? project.folderName}</span>
            {' · '}
            {project.name}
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
  );

  const ribbon = <Ribbon tabs={ribbonTabs} />;

  const isDialogMutating =
    createAgentFile.isPending ||
    createAgentFolder.isPending ||
    renameAgentEntry.isPending ||
    deleteAgentEntry.isPending;

  const activeQueryError =
    selected?.kind === 'scope'
      ? scopeFileQuery.error
      : selected?.kind === 'agent-file'
        ? agentFileQuery.error
        : overviewQuery.error;

  const activeDocError =
    docError ??
    (activeQueryError instanceof Error
      ? activeQueryError.message
      : activeQueryError
        ? String(activeQueryError)
        : null);

  const isLoadingDocument = Boolean(
    selectedKey &&
      loadedKey !== selectedKey &&
      (selected?.kind === 'scope' ? scopeFileQuery.isLoading : agentFileQuery.isLoading),
  );

  const paneMeta = useMemo(() => {
    if (!selected) {
      return {
        title: 'Instrucciones IA',
        subtitle: null,
        icon: 'lightning' as IconName,
        hue: 'orchid' as Hue,
        placeholder: 'Empieza a escribir en Markdown…',
      };
    }
    if (selected.kind === 'scope') {
      const meta = getScopeDisplayMeta(selected.scope, project, programName, axisName);
      return {
        title: meta.title,
        subtitle: meta.subtitle,
        icon: meta.icon,
        hue: meta.hue,
        placeholder: `Escribe las instrucciones IA para ${meta.shortLabel}…`,
      };
    }
    return {
      title: getDocBaseName(selected.relativePath),
      subtitle: `_agent/${selected.relativePath}`,
      icon: 'file-text' as IconName,
      hue: 'orchid' as Hue,
      placeholder: 'Escribe notas o memoria del proyecto para agentes IA…',
    };
  }, [selected, project, programName, axisName]);

  const currentDiskData =
    selected?.kind === 'scope'
      ? scopeFileQuery.data
      : selected?.kind === 'agent-file'
        ? agentFileQuery.data
        : null;

  return (
    <>
      <NavFrame
        topBar={topBar}
        ribbon={ribbon}
        statusBar={statusBar}
        asideWidth={390}
        asideLabel="Árbol de instrucciones IA"
        aside={
          <ProjectInstructionsTreeSidebar
            snapshot={snapshot}
            programId={project.programId}
            programName={programName}
            axisId={project.axisId}
            axisName={axisName}
            isLoading={overviewQuery.isLoading}
            selected={selected}
            activeAgentTarget={activeAgentTarget}
            expandedAgentPaths={expandedAgentPaths}
            agentRootExpanded={agentRootExpanded}
            clipboard={clipboard}
            onExpandedChange={handleExpandedChange}
            onSelectScope={(scope, openInEdit) =>
              guardUnsavedThen({ type: 'select-scope', scope, openInEdit })
            }
            onSelectAgentFile={(relativePath, openInEdit) =>
              guardUnsavedThen({ type: 'select-agent-file', relativePath, openInEdit })
            }
            onCreateFileIn={(parentPath) => openDialog({ kind: 'create-file', parentPath })}
            onCreateFolderIn={(parentPath) => openDialog({ kind: 'create-folder', parentPath })}
            onRenameEntry={(node) => openDialog({ kind: 'rename', node })}
            onDeleteEntry={(node) => openDialog({ kind: 'delete', node })}
            onCopyEntry={handleCopyNode}
            onCutEntry={handleCutNode}
            onPasteInto={handlePasteInto}
          />
        }
      >
        <MarkdownDocumentPane
          hasDocument={Boolean(selected)}
          title={paneMeta.title}
          subtitle={paneMeta.subtitle}
          icon={paneMeta.icon}
          hue={paneMeta.hue}
          value={draft}
          onChange={(nextValue) => setDraft(nextValue)}
          editor={editor}
          reading={reading}
          isDirty={isDirty}
          isSaving={isSaving}
          isLoading={isLoadingDocument}
          notCreatedYet={Boolean(selected?.kind === 'scope' && !loadedExists)}
          error={activeDocError}
          externalConflict={externalConflict}
          placeholder={paneMeta.placeholder}
          onSave={() => {
            void handleSave();
          }}
          onReloadFromDisk={() => {
            if (currentDiskData?.exists) {
              setLoadedExists(true);
              setLoadedContent(currentDiskData.content);
              setDraft(currentDiskData.content);
              lastSeenDiskExistsRef.current = true;
              lastSeenDiskContentRef.current = currentDiskData.content;
              setExternalConflict(null);
              onNotify({ title: 'Documento recargado desde disco.', hue: 'mint' });
            }
          }}
          onDismissExternalConflict={() => setExternalConflict(null)}
          emptyState={
            <div className="flex flex-col gap-3 max-w-2xl">
              <p className="text-body" style={{ color: 'var(--ink-muted)' }}>
                Selecciona uno de los <strong>3 niveles de instrucciones</strong> (Globales,
                Programa <code>{project.programId}</code> o Eje <code>{project.axisId}</code>) o un
                archivo dentro de <strong>Memoria del proyecto</strong> (<code>_agent/</code>) en
                el árbol lateral.
              </p>
              <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>
                Los archivos <code>instructions.md</code> se crean automáticamente en disco al
                guardarlos por primera vez. Usa <strong>Nuevo doc</strong> y{' '}
                <strong>Nueva carpeta</strong> en la cinta superior para gestionar los archivos de{' '}
                <code>_agent/</code>.
              </p>
            </div>
          }
        />
      </NavFrame>

      <ProjectDocsDialogs
        dialog={dialog}
        isPending={isDialogMutating}
        errorMessage={dialogError}
        rootLabel="_agent"
        onClose={closeDialog}
        onCreateFile={(parentPath, name) => {
          setDialogError(null);
          createAgentFile.mutate(
            { parentPath, name },
            {
              onSuccess: ({ file }) => {
                const ancestors = collectAncestorFolders(file.relativePath);
                setAgentRootExpanded(true);
                if (ancestors.length > 0) {
                  setExpandedAgentPaths((prev) => [...new Set([...prev, ...ancestors])]);
                }
                closeDialog();
                setSelected({ kind: 'agent-file', relativePath: file.relativePath });
                setLoadedKey(`agent:${file.relativePath}`);
                setLoadedExists(true);
                setLoadedContent(file.content);
                setDraft(file.content);
                setExternalConflict(null);
                lastSeenDiskContentRef.current = file.content;
                lastSeenDiskExistsRef.current = true;
                setActiveAgentTarget({
                  relativePath: file.relativePath,
                  kind: 'file',
                  name: file.name,
                });
                setReading(false);
                onNotify({ title: `Documento "_agent/${file.relativePath}" creado.`, hue: 'mint' });
              },
              onError: (err) => setDialogError(err instanceof Error ? err.message : String(err)),
            },
          );
        }}
        onCreateFolder={(parentPath, name) => {
          setDialogError(null);
          createAgentFolder.mutate(
            { parentPath, name },
            {
              onSuccess: ({ relativePath }) => {
                const ancestors = collectAncestorFolders(relativePath);
                setAgentRootExpanded(true);
                setExpandedAgentPaths((prev) => [...new Set([...prev, ...ancestors, relativePath])]);
                setActiveAgentTarget({
                  relativePath,
                  kind: 'folder',
                  name: getDocBaseName(relativePath),
                });
                closeDialog();
                onNotify({
                  title: `Carpeta "_agent/${relativePath}" creada.`,
                  hue: 'mint',
                });
              },
              onError: (err) => setDialogError(err instanceof Error ? err.message : String(err)),
            },
          );
        }}
        onRename={(relativePath, newName) => {
          setDialogError(null);
          renameAgentEntry.mutate(
            { relativePath, newName },
            {
              onSuccess: ({ oldPath, newPath, kind }) => {
                if (selected?.kind === 'agent-file') {
                  const remapped = remapPathPrefix(selected.relativePath, oldPath, newPath);
                  if (remapped !== selected.relativePath) {
                    setSelected({ kind: 'agent-file', relativePath: remapped });
                    setLoadedKey(`agent:${remapped}`);
                  }
                }
                setExpandedAgentPaths((prev) =>
                  prev.map((p) => remapPathPrefix(p, oldPath, newPath)),
                );
                if (clipboard) {
                  const remappedClip = remapPathPrefix(clipboard.sourcePath, oldPath, newPath);
                  if (remappedClip !== clipboard.sourcePath) {
                    setClipboard({
                      ...clipboard,
                      sourcePath: remappedClip,
                      name: getDocBaseName(remappedClip),
                    });
                  }
                }
                setActiveAgentTarget({
                  relativePath: newPath,
                  kind,
                  name: getDocBaseName(newPath),
                });
                closeDialog();
                onNotify({
                  title: `Renombrado a "${getDocBaseName(newPath)}".`,
                  hue: 'mint',
                });
              },
              onError: (err) => setDialogError(err instanceof Error ? err.message : String(err)),
            },
          );
        }}
        onDelete={(relativePath) => {
          setDialogError(null);
          deleteAgentEntry.mutate(
            { relativePath },
            {
              onSuccess: ({ deletedPath }) => {
                if (
                  selected?.kind === 'agent-file' &&
                  (selected.relativePath === deletedPath ||
                    selected.relativePath.startsWith(`${deletedPath}/`))
                ) {
                  setSelected(null);
                  setLoadedKey(null);
                  setLoadedContent('');
                  setDraft('');
                  setExternalConflict(null);
                }
                if (
                  activeAgentTarget?.relativePath === deletedPath ||
                  activeAgentTarget?.relativePath.startsWith(`${deletedPath}/`)
                ) {
                  setActiveAgentTarget(null);
                }
                if (
                  clipboard?.sourcePath === deletedPath ||
                  clipboard?.sourcePath.startsWith(`${deletedPath}/`)
                ) {
                  setClipboard(null);
                }
                setExpandedAgentPaths((prev) =>
                  prev.filter((p) => p !== deletedPath && !p.startsWith(`${deletedPath}/`)),
                );
                closeDialog();
                onNotify({
                  title: `"_agent/${deletedPath}" eliminado.`,
                  hue: 'mint',
                });
              },
              onError: (err) => setDialogError(err instanceof Error ? err.message : String(err)),
            },
          );
        }}
      />

      <UnsavedChangesDialog
        open={Boolean(pendingAction)}
        documentName={paneMeta.title}
        isSaving={isSaving}
        onCancel={() => setPendingAction(null)}
        onDiscardAndContinue={() => {
          const action = pendingAction;
          setPendingAction(null);
          if (action) {
            setDraft(loadedContent);
            executePendingAction(action);
          }
        }}
        onSaveAndContinue={() => {
          const action = pendingAction;
          void handleSave().then((saved) => {
            if (saved && action) {
              setPendingAction(null);
              executePendingAction(action);
            }
          });
        }}
      />
    </>
  );
}
