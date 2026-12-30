import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invokeRpc } from '@armali/runtime/client';
import type {
  CatalogSnapshot,
  CreateAxisInput,
  CreateProgramInput,
  DeleteAxisInput,
  DeleteProgramInput,
  UpdateAxisInput,
  UpdateProgramInput,
} from '../../../../shared/proyectos.js';

export const PROYECTOS_CATALOG_QUERY_KEY = ['antea', 'proyectos', 'catalog'] as const;

export function useCatalog(enabled: boolean) {
  const queryClient = useQueryClient();

  const catalogQuery = useQuery({
    queryKey: PROYECTOS_CATALOG_QUERY_KEY,
    queryFn: () => invokeRpc<CatalogSnapshot>('proyectos:getCatalog'),
    enabled,
  });

  const onSuccess = (snapshot: CatalogSnapshot) => {
    queryClient.setQueryData(PROYECTOS_CATALOG_QUERY_KEY, snapshot);
  };

  const createProgram = useMutation({
    mutationFn: (input: CreateProgramInput) =>
      invokeRpc<CatalogSnapshot>('proyectos:createProgram', input),
    onSuccess,
  });

  const updateProgram = useMutation({
    mutationFn: (input: UpdateProgramInput) =>
      invokeRpc<CatalogSnapshot>('proyectos:updateProgram', input),
    onSuccess,
  });

  const deleteProgram = useMutation({
    mutationFn: (input: DeleteProgramInput) =>
      invokeRpc<CatalogSnapshot>('proyectos:deleteProgram', input),
    onSuccess,
  });

  const createAxis = useMutation({
    mutationFn: (input: CreateAxisInput) =>
      invokeRpc<CatalogSnapshot>('proyectos:createAxis', input),
    onSuccess,
  });

  const updateAxis = useMutation({
    mutationFn: (input: UpdateAxisInput) =>
      invokeRpc<CatalogSnapshot>('proyectos:updateAxis', input),
    onSuccess,
  });

  const deleteAxis = useMutation({
    mutationFn: (input: DeleteAxisInput) =>
      invokeRpc<CatalogSnapshot>('proyectos:deleteAxis', input),
    onSuccess,
  });

  return {
    catalogQuery,
    createProgram,
    updateProgram,
    deleteProgram,
    createAxis,
    updateAxis,
    deleteAxis,
  };
}
