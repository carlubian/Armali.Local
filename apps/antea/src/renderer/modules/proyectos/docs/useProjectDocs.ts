import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invokeRpc } from '@armali/runtime/client';
import type {
  CreateDocFileResult,
  CreateDocFolderResult,
  DeleteDocEntryResult,
  DocFileContent,
  DocTreeNode,
  PasteDocEntryResult,
  ProjectRefInput,
  RenameDocEntryResult,
} from '../../../../shared/documents.js';
import { getProjectKey } from '../../../../shared/proyectos.js';

export function getProjectDocsTreeQueryKey(project: ProjectRefInput) {
  return ['antea', 'proyectos', 'docs', getProjectKey(project), 'tree'] as const;
}

export function getProjectDocFileQueryKey(project: ProjectRefInput, relativePath: string | null) {
  return ['antea', 'proyectos', 'docs', getProjectKey(project), 'file', relativePath] as const;
}

export function useProjectDocs(project: ProjectRefInput, selectedFilePath: string | null) {
  const queryClient = useQueryClient();
  const treeKey = getProjectDocsTreeQueryKey(project);

  const treeQuery = useQuery({
    queryKey: treeKey,
    queryFn: () => invokeRpc<DocTreeNode[]>('proyectos:docs:list', project),
  });

  const fileQuery = useQuery({
    queryKey: getProjectDocFileQueryKey(project, selectedFilePath),
    queryFn: () =>
      invokeRpc<DocFileContent>('proyectos:docs:read', {
        ...project,
        relativePath: selectedFilePath!,
      }),
    enabled: Boolean(selectedFilePath),
  });

  const updateTreeCache = (tree: DocTreeNode[]) => {
    queryClient.setQueryData(treeKey, tree);
  };

  const writeDoc = useMutation({
    mutationFn: (input: { relativePath: string; content: string }) =>
      invokeRpc<DocFileContent>('proyectos:docs:write', {
        ...project,
        ...input,
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(getProjectDocFileQueryKey(project, saved.relativePath), saved);
    },
  });

  const createFile = useMutation({
    mutationFn: (input: { parentPath: string; name: string; initialContent?: string }) =>
      invokeRpc<CreateDocFileResult>('proyectos:docs:createFile', {
        ...project,
        ...input,
      }),
    onSuccess: (result) => {
      updateTreeCache(result.tree);
      queryClient.setQueryData(
        getProjectDocFileQueryKey(project, result.file.relativePath),
        result.file,
      );
    },
  });

  const createFolder = useMutation({
    mutationFn: (input: { parentPath: string; name: string }) =>
      invokeRpc<CreateDocFolderResult>('proyectos:docs:createFolder', {
        ...project,
        ...input,
      }),
    onSuccess: (result) => {
      updateTreeCache(result.tree);
    },
  });

  const renameEntry = useMutation({
    mutationFn: (input: { relativePath: string; newName: string }) =>
      invokeRpc<RenameDocEntryResult>('proyectos:docs:rename', {
        ...project,
        ...input,
      }),
    onSuccess: (result) => {
      updateTreeCache(result.tree);
      void queryClient.invalidateQueries({
        queryKey: ['antea', 'proyectos', 'docs', getProjectKey(project), 'file'],
      });
    },
  });

  const deleteEntry = useMutation({
    mutationFn: (input: { relativePath: string }) =>
      invokeRpc<DeleteDocEntryResult>('proyectos:docs:delete', {
        ...project,
        ...input,
      }),
    onSuccess: (result) => {
      updateTreeCache(result.tree);
      void queryClient.invalidateQueries({
        queryKey: ['antea', 'proyectos', 'docs', getProjectKey(project), 'file'],
      });
    },
  });

  const pasteEntry = useMutation({
    mutationFn: (input: { sourcePath: string; targetFolderPath: string; mode: 'copy' | 'cut' }) =>
      invokeRpc<PasteDocEntryResult>('proyectos:docs:paste', {
        ...project,
        ...input,
      }),
    onSuccess: (result) => {
      updateTreeCache(result.tree);
      void queryClient.invalidateQueries({
        queryKey: ['antea', 'proyectos', 'docs', getProjectKey(project), 'file'],
      });
    },
  });

  return {
    treeQuery,
    fileQuery,
    writeDoc,
    createFile,
    createFolder,
    renameEntry,
    deleteEntry,
    pasteEntry,
  };
}
