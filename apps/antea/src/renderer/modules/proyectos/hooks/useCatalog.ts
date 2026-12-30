import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invokeRpc } from '@armali/runtime/client';
import type {
  CatalogSnapshot,
  CreateAxisInput,
  CreateProgramInput,
  CreateProjectInput,
  DeleteAxisInput,
  DeleteProgramInput,
  DeleteProjectInput,
  MigrateProjectInput,
  OpenProjectInExplorerInput,
  ProjectMutationResult,
  UpdateAxisInput,
  UpdateProgramInput,
  UpdateProjectInput,
} from '../../../../shared/proyectos.js';

export const PROYECTOS_CATALOG_QUERY_KEY = ['antea', 'proyectos', 'catalog'] as const;

export function useCatalog(enabled: boolean) {
  const queryClient = useQueryClient();

  const catalogQuery = useQuery({
    queryKey: PROYECTOS_CATALOG_QUERY_KEY,
    queryFn: () => invokeRpc<CatalogSnapshot>('proyectos:getCatalog'),
    enabled,
  });

  const onSnapshotSuccess = (snapshot: CatalogSnapshot) => {
    queryClient.setQueryData(PROYECTOS_CATALOG_QUERY_KEY, snapshot);
  };

  const onProjectResultSuccess = (result: ProjectMutationResult) => {
    queryClient.setQueryData(PROYECTOS_CATALOG_QUERY_KEY, result.snapshot);
  };

  const createProgram = useMutation({
    mutationFn: (input: CreateProgramInput) =>
      invokeRpc<CatalogSnapshot>('proyectos:createProgram', input),
    onSuccess: onSnapshotSuccess,
  });

  const updateProgram = useMutation({
    mutationFn: (input: UpdateProgramInput) =>
      invokeRpc<CatalogSnapshot>('proyectos:updateProgram', input),
    onSuccess: onSnapshotSuccess,
  });

  const deleteProgram = useMutation({
    mutationFn: (input: DeleteProgramInput) =>
      invokeRpc<CatalogSnapshot>('proyectos:deleteProgram', input),
    onSuccess: onSnapshotSuccess,
  });

  const createAxis = useMutation({
    mutationFn: (input: CreateAxisInput) =>
      invokeRpc<CatalogSnapshot>('proyectos:createAxis', input),
    onSuccess: onSnapshotSuccess,
  });

  const updateAxis = useMutation({
    mutationFn: (input: UpdateAxisInput) =>
      invokeRpc<CatalogSnapshot>('proyectos:updateAxis', input),
    onSuccess: onSnapshotSuccess,
  });

  const deleteAxis = useMutation({
    mutationFn: (input: DeleteAxisInput) =>
      invokeRpc<CatalogSnapshot>('proyectos:deleteAxis', input),
    onSuccess: onSnapshotSuccess,
  });

  const createProject = useMutation({
    mutationFn: (input: CreateProjectInput) =>
      invokeRpc<ProjectMutationResult>('proyectos:createProject', input),
    onSuccess: onProjectResultSuccess,
  });

  const updateProject = useMutation({
    mutationFn: (input: UpdateProjectInput) =>
      invokeRpc<ProjectMutationResult>('proyectos:updateProject', input),
    onSuccess: onProjectResultSuccess,
  });

  const migrateProject = useMutation({
    mutationFn: (input: MigrateProjectInput) =>
      invokeRpc<ProjectMutationResult>('proyectos:migrateProject', input),
    onSuccess: onProjectResultSuccess,
  });

  const deleteProject = useMutation({
    mutationFn: (input: DeleteProjectInput) =>
      invokeRpc<CatalogSnapshot>('proyectos:deleteProject', input),
    onSuccess: onSnapshotSuccess,
  });

  const openProjectInExplorer = useMutation({
    mutationFn: (input: OpenProjectInExplorerInput) =>
      invokeRpc<{ path: string }>('proyectos:openProjectInExplorer', input),
  });

  return {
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
  };
}
