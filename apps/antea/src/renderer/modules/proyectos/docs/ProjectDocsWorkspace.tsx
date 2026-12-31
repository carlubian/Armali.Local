import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  NavFrame,
  Pill,
  Ribbon,
  TopBar,
  useMarkdownEditor,
  type RibbonTab,
} from '@armali/ui';
import type { RuntimeMode } from '@armali/runtime';
import {
  getDocBaseName,
  getParentRelativePath,
  type DocTreeNode,
} from '../../../../shared/documents.js';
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
import { ProjectDocsDialogs, type ProjectDocsDialogState } from './ProjectDocsDialogs.js';
import {
  ProjectDocsTreeSidebar,
  type ActiveDocTarget,
  type DocClipboardItem,
} from './ProjectDocsTreeSidebar.js';
import { useProjectDocs } from './useProjectDocs.js';

interface ProjectDocsWorkspaceProps {
  project: AxisProjectSummary;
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
  | { type: 'select-file'; relativePath: string; openInEdit?: boolean }
  | { type: 'back' }
  | { type: 'open-launcher' };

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

export function ProjectDocsWorkspace({
  project,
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
}: ProjectDocsWorkspaceProps) {
  const projectRef = useMemo(
    () => ({
      programId: project.programId,
      axisId: project.axisId,
      folderName: project.folderName,
    }),
    [project.programId, project.axisId, project.folderName],
  );

  const editor = useMarkdownEditor();

  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [activeTarget, setActiveTarget] = useState<ActiveDocTarget | null>(null);
  const [expandedPaths, setExpandedPaths] = useState<string[]>([]);
  const [reading, setReading] = useState<boolean>(true);

  const [loadedPath, setLoadedPath] = useState<string | null>(null);
  const [loadedContent, setLoadedContent] = useState<string>('');
  const [draft, setDraft] = useState<string>('');
  const [externalConflict, setExternalConflict] = useState<ExternalDocumentConflict>(null);
  const lastSeenDiskContentRef = useRef<string | null>(null);

  const [clipboard, setClipboard] = useState<DocClipboardItem | null>(null);
  const [dialog, setDialog] = useState<ProjectDocsDialogState>({ kind: 'none' });
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingNavigationAction | null>(null);

  const {
    treeQuery,
    fileQuery,
    writeDoc,
    createFile,
    createFolder,
    renameEntry,
    deleteEntry,
    pasteEntry,
  } = useProjectDocs(projectRef, selectedFilePath);

  const treeNodes = treeQuery.data ?? [];
  const isDirty = Boolean(selectedFilePath && loadedPath === selectedFilePath && draft !== loadedContent);

  // Sync loaded document and handle external chokidar changes safely.
  useEffect(() => {
    if (!selectedFilePath) {
      setLoadedPath(null);
      setLoadedContent('');
      setDraft('');
      setExternalConflict(null);
      lastSeenDiskContentRef.current = null;
      return;
    }

    const fileData = fileQuery.data;
    if (!fileData || fileData.relativePath !== selectedFilePath) {
      return;
    }

    // First load of a newly selected document
    if (loadedPath !== selectedFilePath) {
      if (!fileData.exists) {
        setSelectedFilePath(null);
        setActiveTarget(null);
        return;
      }
      setLoadedPath(selectedFilePath);
      setLoadedContent(fileData.content);
      setDraft(fileData.content);
      setExternalConflict(null);
      lastSeenDiskContentRef.current = fileData.content;
      editor.scroll.current = 0;
      setDocError(null);
      return;
    }

    // Same document refetched (e.g. via chokidar hot reload)
    const currentlyDirty = draft !== loadedContent;

    if (!fileData.exists) {
      if (currentlyDirty) {
        setExternalConflict('deleted');
      } else {
        setSelectedFilePath(null);
        setLoadedPath(null);
        setActiveTarget(null);
        setExternalConflict(null);
        onNotify({
          title: `El documento "${fileData.name}" fue eliminado externamente.`,
          hue: 'coral',
        });
      }
      return;
    }

    if (fileData.content !== lastSeenDiskContentRef.current) {
      lastSeenDiskContentRef.current = fileData.content;

      if (!currentlyDirty) {
        setLoadedContent(fileData.content);
        setDraft(fileData.content);
        setExternalConflict(null);
      } else if (fileData.content !== draft) {
        setExternalConflict('modified');
      } else {
        // Disk now matches our draft
        setLoadedContent(fileData.content);
        setExternalConflict(null);
      }
    }
  }, [selectedFilePath, fileQuery.data, loadedPath, loadedContent, draft, editor.scroll, onNotify]);

  // Keep activeTarget synced if tree updates externally
  useEffect(() => {
    if (!activeTarget) return;
    const found = findNodeByPath(treeNodes, activeTarget.relativePath);
    if (!found) {
      setActiveTarget(null);
    }
  }, [treeNodes, activeTarget]);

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
      setDocError(null);
      setExternalConflict(null);
      setSelectedFilePath(action.relativePath);
      setActiveTarget({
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
        action.type === 'select-file' &&
        action.relativePath === selectedFilePath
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
    [isDirty, selectedFilePath, executePendingAction],
  );

  const handleSave = useCallback(async (): Promise<boolean> => {
    if (!selectedFilePath || writeDoc.isPending) return false;
    setDocError(null);
    try {
      const saved = await writeDoc.mutateAsync({
        relativePath: selectedFilePath,
        content: draft,
      });
      setLoadedContent(saved.content);
      setDraft(saved.content);
      setExternalConflict(null);
      lastSeenDiskContentRef.current = saved.content;
      onNotify({ title: `Documento "${saved.name}" guardado.`, hue: 'mint' });
      return true;
    } catch (err) {
      setDocError(err instanceof Error ? err.message : String(err));
      return false;
    }
  }, [selectedFilePath, draft, writeDoc, onNotify]);

  const handleExpandedChange = useCallback(
    (nextExpanded: string[]) => {
      // Detect which folder was just toggled so Ribbon actions can target that folder too.
      const prevSet = new Set(expandedPaths);
      const nextSet = new Set(nextExpanded);
      let toggledFolder: string | null = null;

      for (const path of nextExpanded) {
        if (!prevSet.has(path)) {
          toggledFolder = path;
          break;
        }
      }
      if (!toggledFolder) {
        for (const path of expandedPaths) {
          if (!nextSet.has(path)) {
            toggledFolder = path;
            break;
          }
        }
      }

      setExpandedPaths(nextExpanded);
      if (toggledFolder) {
        setActiveTarget({
          relativePath: toggledFolder,
          kind: 'folder',
          name: getDocBaseName(toggledFolder),
        });
      }
    },
    [expandedPaths],
  );

  const targetFolderForCreateOrPaste = useMemo(() => {
    if (!activeTarget) return '';
    return activeTarget.kind === 'folder'
      ? activeTarget.relativePath
      : getParentRelativePath(activeTarget.relativePath);
  }, [activeTarget]);

  const activeNode = useMemo(
    () => (activeTarget ? findNodeByPath(treeNodes, activeTarget.relativePath) : null),
    [treeNodes, activeTarget],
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
      pasteEntry.mutate(
        {
          sourcePath: clipboard.sourcePath,
          targetFolderPath,
          mode: clipboard.mode,
        },
        {
          onSuccess: (result) => {
            if (targetFolderPath) {
              setExpandedPaths((prev) =>
                prev.includes(targetFolderPath) ? prev : [...prev, targetFolderPath],
              );
            }
            if (clipboard.mode === 'cut') {
              if (selectedFilePath) {
                const remapped = remapPathPrefix(
                  selectedFilePath,
                  clipboard.sourcePath,
                  result.newPath,
                );
                if (remapped !== selectedFilePath) {
                  setSelectedFilePath(remapped);
                  setLoadedPath(remapped);
                }
              }
              setClipboard(null);
            }
            onNotify({
              title:
                clipboard.mode === 'cut'
                  ? `Movido a docs/${result.newPath}`
                  : `Copiado en docs/${result.newPath}`,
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
    [clipboard, pasteEntry, selectedFilePath, onNotify],
  );

  const ribbonTabs = useMemo<RibbonTab[]>(() => {
    const hasDocument = Boolean(selectedFilePath);
    const coreGroups = buildMarkdownCoreGroups({
      hasDocument,
      reading,
      isDirty,
      isSaving: writeDoc.isPending,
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
        id: 'docs-files',
        label: 'Archivos',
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
            disabled: !activeNode,
            onSelect: () => {
              if (activeNode) openDialog({ kind: 'rename', node: activeNode });
            },
          },
          {
            label: 'Eliminar',
            icon: 'trash',
            hue: 'coral',
            disabled: !activeNode,
            onSelect: () => {
              if (activeNode) openDialog({ kind: 'delete', node: activeNode });
            },
          },
        ],
      },
      {
        id: 'docs-clipboard',
        label: 'Portapapeles',
        items: [
          {
            label: 'Copiar',
            icon: 'copy',
            disabled: !activeNode,
            onSelect: () => {
              if (activeNode) handleCopyNode(activeNode);
            },
          },
          {
            label: 'Cortar',
            icon: 'scissors',
            disabled: !activeNode,
            onSelect: () => {
              if (activeNode) handleCutNode(activeNode);
            },
          },
          {
            label: 'Pegar',
            icon: 'clipboard-text',
            hue: 'iris',
            disabled: !clipboard || pasteEntry.isPending,
            onSelect: () => handlePasteInto(targetFolderForCreateOrPaste),
          },
        ],
      },
      {
        id: 'docs-workspace',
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
      { id: 'docs-home', label: 'Inicio', groups: homeGroups },
      { id: 'docs-format', label: 'Formato', groups: formatGroups },
    ];

    const tableTab = buildMarkdownTableTab(editor, {
      disabled: !hasDocument || reading,
    });
    if (tableTab) {
      tabs.push(tableTab);
    }

    return tabs;
  }, [
    selectedFilePath,
    reading,
    isDirty,
    writeDoc.isPending,
    handleSave,
    editor,
    targetFolderForCreateOrPaste,
    activeNode,
    clipboard,
    pasteEntry.isPending,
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
      app={{ name: 'Documentos', icon: 'files', hue: 'iris' }}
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
    createFile.isPending || createFolder.isPending || renameEntry.isPending || deleteEntry.isPending;

  const activeDocError =
    docError ??
    (fileQuery.error instanceof Error
      ? fileQuery.error.message
      : fileQuery.error
        ? String(fileQuery.error)
        : null);

  return (
    <>
      <NavFrame
        topBar={topBar}
        ribbon={ribbon}
        statusBar={statusBar}
        asideWidth={370}
        asideLabel="Árbol de documentos"
        aside={
          <ProjectDocsTreeSidebar
            nodes={treeNodes}
            isLoading={treeQuery.isLoading}
            selectedFilePath={selectedFilePath}
            activeTarget={activeTarget}
            expandedPaths={expandedPaths}
            clipboard={clipboard}
            onExpandedChange={handleExpandedChange}
            onSelectFile={(relativePath, openInEdit) =>
              guardUnsavedThen({ type: 'select-file', relativePath, openInEdit })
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
          hasDocument={Boolean(selectedFilePath)}
          title={selectedFilePath ? getDocBaseName(selectedFilePath) : 'Documentos del proyecto'}
          subtitle={selectedFilePath ? `docs/${selectedFilePath}` : null}
          icon={selectedFilePath ? 'file-text' : 'files'}
          hue="sky"
          value={draft}
          onChange={(nextValue) => setDraft(nextValue)}
          editor={editor}
          reading={reading}
          isDirty={isDirty}
          isSaving={writeDoc.isPending}
          isLoading={Boolean(selectedFilePath && loadedPath !== selectedFilePath && fileQuery.isLoading)}
          error={activeDocError}
          externalConflict={externalConflict}
          onSave={() => {
            void handleSave();
          }}
          onReloadFromDisk={() => {
            if (fileQuery.data?.exists) {
              setLoadedContent(fileQuery.data.content);
              setDraft(fileQuery.data.content);
              lastSeenDiskContentRef.current = fileQuery.data.content;
              setExternalConflict(null);
              onNotify({ title: 'Documento recargado desde disco.', hue: 'mint' });
            }
          }}
          onDismissExternalConflict={() => setExternalConflict(null)}
          emptyState={
            <div className="flex flex-col gap-3 max-w-2xl">
              <p className="text-body" style={{ color: 'var(--ink-muted)' }}>
                Selecciona un documento Markdown en el árbol de <code>docs/</code> a la izquierda, o
                usa <strong>Nuevo doc</strong> / <strong>Nueva carpeta</strong> en la cinta superior
                para organizar la documentación de <strong>{project.name}</strong>.
              </p>
              <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>
                Usa <strong>Lectura</strong> y <strong>Edición</strong> en la cinta superior para
                alternar entre vista previa y editor, y <code>Ctrl+S</code> para guardar.
              </p>
            </div>
          }
        />
      </NavFrame>

      <ProjectDocsDialogs
        dialog={dialog}
        isPending={isDialogMutating}
        errorMessage={dialogError}
        onClose={closeDialog}
        onCreateFile={(parentPath, name) => {
          setDialogError(null);
          createFile.mutate(
            { parentPath, name },
            {
              onSuccess: ({ file }) => {
                const ancestors = collectAncestorFolders(file.relativePath);
                if (ancestors.length > 0) {
                  setExpandedPaths((prev) => [...new Set([...prev, ...ancestors])]);
                }
                closeDialog();
                setSelectedFilePath(file.relativePath);
                setLoadedPath(file.relativePath);
                setLoadedContent(file.content);
                setDraft(file.content);
                setExternalConflict(null);
                lastSeenDiskContentRef.current = file.content;
                setActiveTarget({
                  relativePath: file.relativePath,
                  kind: 'file',
                  name: file.name,
                });
                setReading(false);
                onNotify({ title: `Documento "${file.name}" creado.`, hue: 'mint' });
              },
              onError: (err) => setDialogError(err instanceof Error ? err.message : String(err)),
            },
          );
        }}
        onCreateFolder={(parentPath, name) => {
          setDialogError(null);
          createFolder.mutate(
            { parentPath, name },
            {
              onSuccess: ({ relativePath }) => {
                const ancestors = collectAncestorFolders(relativePath);
                setExpandedPaths((prev) => [...new Set([...prev, ...ancestors, relativePath])]);
                setActiveTarget({
                  relativePath,
                  kind: 'folder',
                  name: getDocBaseName(relativePath),
                });
                closeDialog();
                onNotify({ title: `Carpeta "${getDocBaseName(relativePath)}" creada.`, hue: 'mint' });
              },
              onError: (err) => setDialogError(err instanceof Error ? err.message : String(err)),
            },
          );
        }}
        onRename={(relativePath, newName) => {
          setDialogError(null);
          renameEntry.mutate(
            { relativePath, newName },
            {
              onSuccess: ({ oldPath, newPath, kind }) => {
                if (selectedFilePath) {
                  const remapped = remapPathPrefix(selectedFilePath, oldPath, newPath);
                  if (remapped !== selectedFilePath) {
                    setSelectedFilePath(remapped);
                    setLoadedPath(remapped);
                  }
                }
                setExpandedPaths((prev) => prev.map((p) => remapPathPrefix(p, oldPath, newPath)));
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
                setActiveTarget({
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
          deleteEntry.mutate(
            { relativePath },
            {
              onSuccess: ({ deletedPath }) => {
                if (
                  selectedFilePath === deletedPath ||
                  selectedFilePath?.startsWith(`${deletedPath}/`)
                ) {
                  setSelectedFilePath(null);
                  setLoadedPath(null);
                  setLoadedContent('');
                  setDraft('');
                  setExternalConflict(null);
                }
                if (
                  activeTarget?.relativePath === deletedPath ||
                  activeTarget?.relativePath.startsWith(`${deletedPath}/`)
                ) {
                  setActiveTarget(null);
                }
                if (
                  clipboard?.sourcePath === deletedPath ||
                  clipboard?.sourcePath.startsWith(`${deletedPath}/`)
                ) {
                  setClipboard(null);
                }
                setExpandedPaths((prev) =>
                  prev.filter((p) => p !== deletedPath && !p.startsWith(`${deletedPath}/`)),
                );
                closeDialog();
                onNotify({
                  title: `"${getDocBaseName(deletedPath)}" eliminado.`,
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
        documentName={selectedFilePath ? getDocBaseName(selectedFilePath) : 'el documento'}
        isSaving={writeDoc.isPending}
        onCancel={() => setPendingAction(null)}
        onDiscardAndContinue={() => {
          const action = pendingAction;
          setPendingAction(null);
          setDraft(loadedContent);
          setExternalConflict(null);
          if (action) executePendingAction(action);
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
