import type { ArmaliEvent, RuntimeMode, WorkspaceInfo } from './contract.js';

export function getRuntimeMode(): RuntimeMode {
  return typeof window !== 'undefined' && typeof window.armali !== 'undefined'
    ? 'electron'
    : 'web-debug';
}

export async function invokeRpc<TOutput = unknown, TInput = unknown>(
  method: string,
  input?: TInput,
): Promise<TOutput> {
  if (typeof window !== 'undefined' && window.armali) {
    return (await window.armali.invoke(method, input)) as TOutput;
  }

  const response = await fetch(`/__armali/rpc/${encodeURIComponent(method)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ input: input ?? null }),
  });

  const body = (await response.json()) as { ok: boolean; data?: TOutput; error?: string };
  if (!response.ok || !body.ok) {
    throw new Error(body.error ?? `RPC call "${method}" failed (${response.status})`);
  }

  return body.data as TOutput;
}

export function subscribeArmaliEvents(listener: (event: ArmaliEvent) => void): () => void {
  if (typeof window !== 'undefined' && window.armali) {
    return window.armali.onEvent(listener);
  }

  const source = new EventSource('/__armali/events');
  source.onmessage = (message) => {
    try {
      const parsed = JSON.parse(message.data) as ArmaliEvent;
      listener(parsed);
    } catch {
      // Ignore malformed keepalive frames
    }
  };

  return () => {
    source.close();
  };
}

export const workspaceClient = {
  getInfo: () => invokeRpc<WorkspaceInfo>('workspace:getInfo'),
  setPath: (workspacePath: string) =>
    invokeRpc<WorkspaceInfo, { workspacePath: string }>('workspace:setPath', { workspacePath }),
  pickDirectory: () => invokeRpc<WorkspaceInfo | null>('workspace:pickDirectory'),
};
