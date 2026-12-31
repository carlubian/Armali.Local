import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invokeRpc } from '@armali/runtime/client';
import { getProjectKey } from '../../../../shared/proyectos.js';
import type {
  DeleteRiskResult,
  RiskCategory,
  RiskMutationResult,
  RiskProjectRef,
  RisksFile,
} from '../../../../shared/risks.js';

export function getProjectRisksQueryKey(project: RiskProjectRef) {
  return ['antea', 'proyectos', 'risks', getProjectKey(project)] as const;
}

export function useProjectRisks(project: RiskProjectRef) {
  const queryClient = useQueryClient();
  const queryKey = getProjectRisksQueryKey(project);

  const risksQuery = useQuery({
    queryKey,
    queryFn: () => invokeRpc<RisksFile>('proyectos:risks:list', project),
  });

  const updateCache = (file: RisksFile) => {
    queryClient.setQueryData(queryKey, file);
  };

  const createRisk = useMutation({
    mutationFn: (input: {
      title: string;
      category: RiskCategory;
      probability: number;
      severity: number;
      mitigation: number;
      mitigationPlan?: string;
    }) =>
      invokeRpc<RiskMutationResult>('proyectos:risks:create', {
        ...project,
        ...input,
      }),
    onSuccess: (result) => {
      updateCache(result.file);
    },
  });

  const updateRisk = useMutation({
    mutationFn: (input: {
      id: string;
      title: string;
      category: RiskCategory;
      probability: number;
      severity: number;
      mitigation: number;
      mitigationPlan?: string;
    }) =>
      invokeRpc<RiskMutationResult>('proyectos:risks:update', {
        ...project,
        ...input,
      }),
    onSuccess: (result) => {
      updateCache(result.file);
    },
  });

  const updateMitigationPlan = useMutation({
    mutationFn: (input: { id: string; mitigationPlan: string }) =>
      invokeRpc<RiskMutationResult>('proyectos:risks:updateMitigationPlan', {
        ...project,
        ...input,
      }),
    onSuccess: (result) => {
      updateCache(result.file);
    },
  });

  const deleteRisk = useMutation({
    mutationFn: (input: { id: string }) =>
      invokeRpc<DeleteRiskResult>('proyectos:risks:delete', {
        ...project,
        ...input,
      }),
    onSuccess: (result) => {
      updateCache(result.file);
    },
  });

  return {
    risksQuery,
    createRisk,
    updateRisk,
    updateMitigationPlan,
    deleteRisk,
  };
}
