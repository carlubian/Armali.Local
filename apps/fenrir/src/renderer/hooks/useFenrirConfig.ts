import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invokeRpc, subscribeArmaliEvents, workspaceClient } from '@armali/runtime/client';
import type { WorkspaceChangedPayload } from '@armali/runtime';
import type {
  DetectedX4Paths,
  FenrirLocalConfigStatus,
  FenrirWorkspaceConfig,
  FenrirWorkspaceStatus,
  UpdateFenrirLocalConfigInput,
} from '../../shared/config.js';
import type {
  AnalyzeSaveInput,
  FenrirSaveAnalyzeProgressEvent,
  SaveCatalogResult,
  SaveSummary,
  SaveSummaryLoadResult,
} from '../../shared/saves.js';
import type {
  FenrirIndexProgressEvent,
  StaticUniverse,
  StaticUniverseLoadResult,
} from '../../shared/universe.js';
import type { X4VfsSummary } from '../../shared/vfs.js';

export interface FenrirSyncState {
  connected: boolean;
  lastEventAt: string | null;
  lastChange: WorkspaceChangedPayload | null;
}

export function useFenrirConfig(activeSaveKey: string | null = null) {
  const queryClient = useQueryClient();
  const [sync, setSync] = useState<FenrirSyncState>({
    connected: false,
    lastEventAt: null,
    lastChange: null,
  });
  const [indexProgress, setIndexProgress] = useState<FenrirIndexProgressEvent | null>(null);
  const [saveAnalyzeProgress, setSaveAnalyzeProgress] =
    useState<FenrirSaveAnalyzeProgressEvent | null>(null);

  const workspaceQuery = useQuery({
    queryKey: ['workspace'],
    queryFn: () => workspaceClient.getInfo(),
  });

  const workspaceExists = Boolean(
    workspaceQuery.data?.workspacePath && workspaceQuery.data?.exists,
  );

  const fenrirWorkspaceQuery = useQuery({
    queryKey: ['fenrir', 'workspaceStatus', workspaceQuery.data?.workspacePath],
    queryFn: () => invokeRpc<FenrirWorkspaceStatus>('fenrir:initWorkspace'),
    enabled: workspaceExists,
  });

  const staticUniverseQuery = useQuery({
    queryKey: ['fenrir', 'staticUniverse', workspaceQuery.data?.workspacePath],
    queryFn: () => invokeRpc<StaticUniverseLoadResult>('fenrir:getStaticUniverse'),
    enabled: workspaceExists,
  });

  const localConfigQuery = useQuery({
    queryKey: ['fenrir', 'localConfig'],
    queryFn: () => invokeRpc<FenrirLocalConfigStatus>('fenrir:getLocalConfig'),
  });

  const canInspectVfs = Boolean(localConfigQuery.data?.installCheck.exists);

  const vfsSummaryQuery = useQuery({
    queryKey: [
      'fenrir',
      'vfsSummary',
      localConfigQuery.data?.config.x4InstallPath,
      localConfigQuery.data?.config.x4UserDataPath,
    ],
    queryFn: () => invokeRpc<X4VfsSummary | null>('fenrir:inspectX4Vfs'),
    enabled: canInspectVfs,
  });

  const savesCatalogQuery = useQuery({
    queryKey: [
      'fenrir',
      'savesCatalog',
      workspaceQuery.data?.workspacePath,
      localConfigQuery.data?.config.x4UserDataPath,
    ],
    queryFn: () => invokeRpc<SaveCatalogResult>('fenrir:listSaves'),
  });

  const activeSaveQuery = useQuery({
    queryKey: ['fenrir', 'saveSummary', workspaceQuery.data?.workspacePath, activeSaveKey],
    queryFn: () =>
      invokeRpc<SaveSummaryLoadResult, { saveKey: string }>('fenrir:getSaveSummary', {
        saveKey: activeSaveKey!,
      }),
    enabled: workspaceExists && Boolean(activeSaveKey),
  });

  const setWorkspacePathMutation = useMutation({
    mutationFn: (workspacePath: string) => workspaceClient.setPath(workspacePath),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['workspace'] });
      void queryClient.invalidateQueries({ queryKey: ['fenrir', 'workspaceStatus'] });
      void queryClient.invalidateQueries({ queryKey: ['fenrir', 'staticUniverse'] });
      void queryClient.invalidateQueries({ queryKey: ['fenrir', 'savesCatalog'] });
      void queryClient.invalidateQueries({ queryKey: ['fenrir', 'saveSummary'] });
    },
  });

  const saveLocalConfigMutation = useMutation({
    mutationFn: (input: UpdateFenrirLocalConfigInput) =>
      invokeRpc<FenrirLocalConfigStatus, UpdateFenrirLocalConfigInput>(
        'fenrir:saveLocalConfig',
        input,
      ),
    onSuccess: (updated) => {
      queryClient.setQueryData(['fenrir', 'localConfig'], updated);
      void queryClient.invalidateQueries({ queryKey: ['fenrir', 'vfsSummary'] });
      void queryClient.invalidateQueries({ queryKey: ['fenrir', 'savesCatalog'] });
    },
  });

  const saveWorkspaceConfigMutation = useMutation({
    mutationFn: (config: FenrirWorkspaceConfig) =>
      invokeRpc<FenrirWorkspaceStatus, FenrirWorkspaceConfig>(
        'fenrir:saveWorkspaceConfig',
        config,
      ),
    onSuccess: (updated) => {
      queryClient.setQueryData(
        ['fenrir', 'workspaceStatus', workspaceQuery.data?.workspacePath],
        updated,
      );
    },
  });

  const refreshStaticUniverseMutation = useMutation({
    mutationFn: async () => {
      setIndexProgress({
        stage: 'vfs',
        message: 'Iniciando indexado del universo estático...',
        percent: 2,
      });
      return invokeRpc<StaticUniverse>('fenrir:refreshStaticUniverse');
    },
    onSuccess: (universe) => {
      queryClient.setQueryData<StaticUniverseLoadResult>(
        ['fenrir', 'staticUniverse', workspaceQuery.data?.workspacePath],
        { universe, validationError: null },
      );
      void queryClient.invalidateQueries({ queryKey: ['fenrir', 'workspaceStatus'] });
      void queryClient.invalidateQueries({ queryKey: ['fenrir', 'vfsSummary'] });
      setIndexProgress(null);
    },
    onError: () => {
      setIndexProgress(null);
    },
  });

  const analyzeSaveMutation = useMutation({
    mutationFn: async (input: AnalyzeSaveInput) => {
      setSaveAnalyzeProgress({
        stage: 'opening',
        fileName: input.filePath ?? input.saveKey ?? 'save',
        message: 'Iniciando análisis de partida guardada...',
        bytesRead: 0,
        totalBytes: 0,
        percent: 2,
      });
      return invokeRpc<SaveSummary, AnalyzeSaveInput>('fenrir:analyzeSave', input);
    },
    onSuccess: (summary) => {
      queryClient.setQueryData<SaveSummaryLoadResult>(
        ['fenrir', 'saveSummary', workspaceQuery.data?.workspacePath, summary.saveKey],
        { summary, validationError: null },
      );
      void queryClient.invalidateQueries({ queryKey: ['fenrir', 'savesCatalog'] });
      setSaveAnalyzeProgress(null);
    },
    onError: () => {
      setSaveAnalyzeProgress(null);
    },
  });

  const deleteSaveSummaryMutation = useMutation({
    mutationFn: (saveKey: string) =>
      invokeRpc<{ deleted: boolean }, { saveKey: string }>('fenrir:deleteSaveSummary', {
        saveKey,
      }),
    onSuccess: (_res, saveKey) => {
      queryClient.removeQueries({
        queryKey: ['fenrir', 'saveSummary', workspaceQuery.data?.workspacePath, saveKey],
      });
      void queryClient.invalidateQueries({ queryKey: ['fenrir', 'savesCatalog'] });
    },
  });

  const detectX4PathsMutation = useMutation({
    mutationFn: () => invokeRpc<DetectedX4Paths>('fenrir:detectX4Paths'),
  });

  const openWorkspaceFolderMutation = useMutation({
    mutationFn: () =>
      invokeRpc<{ opened: boolean; path: string }>('fenrir:openWorkspaceFolder'),
  });

  useEffect(() => {
    setSync((prev) => ({ ...prev, connected: true }));

    return subscribeArmaliEvents((event) => {
      if (event.type === 'fenrir:indexProgress') {
        const payload = (event.payload ?? null) as FenrirIndexProgressEvent | null;
        if (payload) {
          setIndexProgress(payload);
        }
        return;
      }

      if (event.type === 'fenrir:saveAnalyzeProgress') {
        const payload = (event.payload ?? null) as FenrirSaveAnalyzeProgressEvent | null;
        if (payload) {
          setSaveAnalyzeProgress(payload);
        }
        return;
      }

      if (event.type === 'workspace:updated') {
        void queryClient.invalidateQueries({ queryKey: ['workspace'] });
        void queryClient.invalidateQueries({ queryKey: ['fenrir', 'workspaceStatus'] });
        void queryClient.invalidateQueries({ queryKey: ['fenrir', 'staticUniverse'] });
        void queryClient.invalidateQueries({ queryKey: ['fenrir', 'savesCatalog'] });
        void queryClient.invalidateQueries({ queryKey: ['fenrir', 'saveSummary'] });
        return;
      }

      if (event.type === 'workspace:changed') {
        const payload = (event.payload ?? null) as WorkspaceChangedPayload | null;
        setSync({
          connected: true,
          lastEventAt: new Date().toISOString(),
          lastChange: payload,
        });
        void queryClient.invalidateQueries({ queryKey: ['fenrir', 'workspaceStatus'] });
        void queryClient.invalidateQueries({ queryKey: ['fenrir', 'staticUniverse'] });
        void queryClient.invalidateQueries({ queryKey: ['fenrir', 'savesCatalog'] });
        void queryClient.invalidateQueries({ queryKey: ['fenrir', 'saveSummary'] });
      }
    });
  }, [queryClient]);

  const pickDirectory = (title: string, defaultPath?: string) =>
    invokeRpc<string | null, { title: string; defaultPath?: string }>('fenrir:pickDirectory', {
      title,
      defaultPath,
    });

  const pickSaveFile = (defaultPath?: string) =>
    invokeRpc<string | null, { defaultPath?: string }>('fenrir:pickSaveFile', {
      defaultPath,
    });

  const pickWorkspaceDirectory = async () => {
    const info = await workspaceClient.pickDirectory();
    if (info) {
      void queryClient.invalidateQueries({ queryKey: ['workspace'] });
      void queryClient.invalidateQueries({ queryKey: ['fenrir', 'workspaceStatus'] });
      void queryClient.invalidateQueries({ queryKey: ['fenrir', 'staticUniverse'] });
      void queryClient.invalidateQueries({ queryKey: ['fenrir', 'savesCatalog'] });
      void queryClient.invalidateQueries({ queryKey: ['fenrir', 'saveSummary'] });
    }
    return info;
  };

  return {
    workspaceQuery,
    fenrirWorkspaceQuery,
    staticUniverseQuery,
    localConfigQuery,
    vfsSummaryQuery,
    savesCatalogQuery,
    activeSaveQuery,
    setWorkspacePathMutation,
    saveLocalConfigMutation,
    saveWorkspaceConfigMutation,
    refreshStaticUniverseMutation,
    analyzeSaveMutation,
    deleteSaveSummaryMutation,
    detectX4PathsMutation,
    openWorkspaceFolderMutation,
    pickDirectory,
    pickSaveFile,
    pickWorkspaceDirectory,
    sync,
    indexProgress,
    saveAnalyzeProgress,
  };
}
