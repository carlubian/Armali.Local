export type RuntimeMode = 'electron' | 'web-debug';

export interface WorkspaceInfo {
  workspacePath: string | null;
  exists: boolean;
  localConfigPath: string;
}

export interface ArmaliEvent {
  type: 'workspace:changed' | 'workspace:updated';
  payload?: unknown;
}

export type RpcHandler<TInput = unknown, TOutput = unknown> = (
  input: TInput,
) => Promise<TOutput> | TOutput;

export type RpcHandlerMap = Record<string, RpcHandler<any, any>>;

export interface ArmaliWindowBridge {
  invoke: (method: string, input?: unknown) => Promise<unknown>;
  onEvent: (listener: (event: ArmaliEvent) => void) => () => void;
}

declare global {
  interface Window {
    armali?: ArmaliWindowBridge;
  }
}
