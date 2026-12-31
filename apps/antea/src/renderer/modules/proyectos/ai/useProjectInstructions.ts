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
import type {
  InstructionFileContent,
  InstructionScope,
  ProjectInstructionsSnapshot,
} from '../../../../shared/instructions.js';
import { getProjectKey } from '../../../../shared/proyectos.js';

export type SelectedInstructionTarget =
  | { kind: 'scope'; scope: InstructionScope }
  | { kind: 'agent-file'; relativePath: string };

export function getProjectAiOverviewQueryKey(project: ProjectRefInput) {
  return ['antea', 'proyectos', 'ai', getProjectKey(project), 'overview'] as const;
}

export function getInstructionScopeQueryKey(
  project: ProjectRefInput,
  scope: InstructionScope | null,
) {
  return ['antea', 'proyectos', 'ai', getProjectKey(project), 'scope', scope] as const;
}

export function getAgentDocFileQueryKey(project: ProjectRefInput, relativePath: string | null) {
  return ['antea', 'proyectos', 'ai', getProjectKey(project), 'agent-file', relativePath] as const;
}

export function useProjectInstructions(
  project: ProjectRefInput,
  selected: SelectedInstructionTarget | null,
) {
  const queryClient = useQueryClient();
  const overviewKey = getProjectAiOverviewQueryKey(project);

  const selectedScope = selected?.kind === 'scope' ? selected.scope : null;
  const selectedAgentPath = selected?.kind === 'agent-file' ? selected.relativePath : null;

  const overviewQuery = useQuery({
    queryKey: overviewKey,
    queryFn: () => invokeRpc<ProjectInstructionsSnapshot>('proyectos:ai:overview', project),
  });

  const scopeFileQuery = useQuery({
    queryKey: getInstructionScopeQueryKey(project, selectedScope),
    queryFn: () =>
      invokeRpc<InstructionFileContent>('proyectos:ai:readScope', {
        ...project,
        scope: selectedScope!,
      }),
    enabled: Boolean(selectedScope),
  });

  const agentFileQuery = useQuery({
    queryKey: getAgentDocFileQueryKey(project, selectedAgentPath),
    queryFn: () =>
      invokeRpc<DocFileContent>('proyectos:ai:agent:read', {
        ...project,
        relativePath: selectedAgentPath!,
      }),
    enabled: Boolean(selectedAgentPath),
  });

  const updateAgentTreeCache = (agentTree: DocTreeNode[]) => {
    queryClient.setQueryData<ProjectInstructionsSnapshot>(overviewKey, (prev) =>
      prev ? { ...prev, agentTree } : prev,
    );
  };

  const writeScope = useMutation({
    mutationFn: (input: { scope: InstructionScope; content: string }) =>
      invokeRpc<InstructionFileContent>('proyectos:ai:writeScope', {
        ...project,
        ...input,
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(getInstructionScopeQueryKey(project, saved.scope), saved);
      queryClient.setQueryData<ProjectInstructionsSnapshot>(overviewKey, (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          scopes: {
            ...prev.scopes,
            [saved.scope]: {
              scope: saved.scope,
              relativePath: saved.relativePath,
              exists: saved.exists,
              updatedAt: saved.updatedAt,
            },
          },
        };
      });
    },
  });

  const writeAgentDoc = useMutation({
    mutationFn: (input: { relativePath: string; content: string }) =>
      invokeRpc<DocFileContent>('proyectos:ai:agent:write', {
        ...project,
        ...input,
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(getAgentDocFileQueryKey(project, saved.relativePath), saved);
    },
  });

  const createAgentFile = useMutation({
    mutationFn: (input: { parentPath: string; name: string; initialContent?: string }) =>
      invokeRpc<CreateDocFileResult>('proyectos:ai:agent:createFile', {
        ...project,
        ...input,
      }),
    onSuccess: (result) => {
      updateAgentTreeCache(result.tree);
      queryClient.setQueryData(
        getAgentDocFileQueryKey(project, result.file.relativePath),
        result.file,
      );
    },
  });

  const createAgentFolder = useMutation({
    mutationFn: (input: { parentPath: string; name: string }) =>
      invokeRpc<CreateDocFolderResult>('proyectos:ai:agent:createFolder', {
        ...project,
        ...input,
      }),
    onSuccess: (result) => {
      updateAgentTreeCache(result.tree);
    },
  });

  const renameAgentEntry = useMutation({
    mutationFn: (input: { relativePath: string; newName: string }) =>
      invokeRpc<RenameDocEntryResult>('proyectos:ai:agent:rename', {
        ...project,
        ...input,
      }),
    onSuccess: (result) => {
      updateAgentTreeCache(result.tree);
      void queryClient.invalidateQueries({
        queryKey: ['antea', 'proyectos', 'ai', getProjectKey(project), 'agent-file'],
      });
    },
  });

  const deleteAgentEntry = useMutation({
    mutationFn: (input: { relativePath: string }) =>
      invokeRpc<DeleteDocEntryResult>('proyectos:ai:agent:delete', {
        ...project,
        ...input,
      }),
    onSuccess: (result) => {
      updateAgentTreeCache(result.tree);
      void queryClient.invalidateQueries({
        queryKey: ['antea', 'proyectos', 'ai', getProjectKey(project), 'agent-file'],
      });
    },
  });

  const pasteAgentEntry = useMutation({
    mutationFn: (input: { sourcePath: string; targetFolderPath: string; mode: 'copy' | 'cut' }) =>
      invokeRpc<PasteDocEntryResult>('proyectos:ai:agent:paste', {
        ...project,
        ...input,
      }),
    onSuccess: (result) => {
      updateAgentTreeCache(result.tree);
      void queryClient.invalidateQueries({
        queryKey: ['antea', 'proyectos', 'ai', getProjectKey(project), 'agent-file'],
      });
    },
  });

  return {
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
  };
}
