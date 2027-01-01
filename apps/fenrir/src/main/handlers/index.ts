import type { RpcHandlerMap } from '@armali/runtime';
import {
  createFenrirConfigHandlers,
  type FenrirPlatformCapabilities,
} from './config.js';
import { createFenrirSaveHandlers } from './saves.js';
import { createFenrirUniverseHandlers } from './universe.js';
import { createFenrirVfsHandlers } from './vfs.js';

/**
 * Composes all RPC handlers for Fenrir.
 */
export function createFenrirHandlers(platform: FenrirPlatformCapabilities = {}): RpcHandlerMap {
  return {
    ...createFenrirConfigHandlers(platform),
    ...createFenrirVfsHandlers(),
    ...createFenrirUniverseHandlers(),
    ...createFenrirSaveHandlers(platform),
  };
}
