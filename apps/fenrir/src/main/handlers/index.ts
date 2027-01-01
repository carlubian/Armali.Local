import type { RpcHandlerMap } from '@armali/runtime';
import {
  createFenrirConfigHandlers,
  type FenrirPlatformCapabilities,
} from './config.js';

/**
 * Composes all RPC handlers for Fenrir.
 */
export function createFenrirHandlers(platform: FenrirPlatformCapabilities = {}): RpcHandlerMap {
  return {
    ...createFenrirConfigHandlers(platform),
  };
}
