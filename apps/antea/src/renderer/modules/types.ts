import type { ComponentType, ReactNode } from 'react';
import type { Hue, IconName } from '@armali/ui';
import type { RuntimeMode, WorkspaceChangedPayload, WorkspaceInfo } from '@armali/runtime';
import type { AnteaWorkspaceStatus } from '../../shared/workspace.js';

export interface AnteaSyncState {
  connected: boolean;
  lastEventAt: string | null;
  lastChange: WorkspaceChangedPayload | null;
}

export interface AnteaModuleShellProps {
  mode: RuntimeMode;
  launcherOpen: boolean;
  onOpenLauncher: () => void;
  workspace: WorkspaceInfo | undefined;
  anteaWorkspace: AnteaWorkspaceStatus | null | undefined;
  isInitializingWorkspace: boolean;
  onPickWorkspace: () => void;
  onRefreshWorkspace: () => void;
  sync: AnteaSyncState;
  statusBar: ReactNode;
}

export interface AnteaModuleDefinition {
  id: string;
  name: string;
  group: string;
  description: string;
  icon: IconName;
  hue: Hue;
  badge?: string;
  Component: ComponentType<AnteaModuleShellProps>;
}
