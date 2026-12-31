import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invokeRpc, subscribeArmaliEvents, workspaceClient } from '@armali/runtime/client';
import type { WorkspaceChangedPayload } from '@armali/runtime';
import type { AnteaWorkspaceStatus } from '../../shared/workspace.js';
import type { AnteaSyncState } from '../modules/types.js';

export function useAnteaWorkspace() {
  const queryClient = useQueryClient();
  const [sync, setSync] = useState<AnteaSyncState>({
    connected: false,
    lastEventAt: null,
    lastChange: null,
  });

  const workspaceQuery = useQuery({
    queryKey: ['workspace'],
    queryFn: () => workspaceClient.getInfo(),
  });

  const workspaceExists = Boolean(
    workspaceQuery.data?.workspacePath && workspaceQuery.data?.exists,
  );

  const anteaWorkspaceQuery = useQuery({
    queryKey: ['antea', 'workspaceStatus', workspaceQuery.data?.workspacePath],
    queryFn: () => invokeRpc<AnteaWorkspaceStatus>('antea:initWorkspace'),
    enabled: workspaceExists,
  });

  const setPathMutation = useMutation({
    mutationFn: (workspacePath: string) => workspaceClient.setPath(workspacePath),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['workspace'] });
      void queryClient.invalidateQueries({ queryKey: ['antea'] });
    },
  });

  useEffect(() => {
    setSync((prev) => ({ ...prev, connected: true }));

    return subscribeArmaliEvents((event) => {
      if (event.type === 'workspace:updated') {
        void queryClient.invalidateQueries({ queryKey: ['workspace'] });
        void queryClient.invalidateQueries({ queryKey: ['antea'] });
        return;
      }

      if (event.type === 'workspace:changed') {
        const payload = (event.payload ?? null) as WorkspaceChangedPayload | null;
        setSync({
          connected: true,
          lastEventAt: new Date().toISOString(),
          lastChange: payload,
        });
        void queryClient.invalidateQueries({ queryKey: ['antea'] });
      }
    });
  }, [queryClient]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['workspace'] });
    void queryClient.invalidateQueries({ queryKey: ['antea'] });
  };

  return {
    workspaceQuery,
    anteaWorkspaceQuery,
    setPathMutation,
    sync,
    refresh,
  };
}
