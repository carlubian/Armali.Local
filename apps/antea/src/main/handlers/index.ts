import type { RpcHandlerMap } from '@armali/runtime';
import { createAnteaWorkspaceHandlers } from './workspace.js';

/**
 * Composes all RPC handlers for Antea core and registered modules.
 */
export function createAnteaHandlers(): RpcHandlerMap {
  return {
    ...createAnteaWorkspaceHandlers(),
  };
}
