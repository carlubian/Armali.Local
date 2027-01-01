import type { RpcHandlerMap } from '@armali/runtime';
import type { X4VfsSummary } from '../../shared/vfs.js';
import { getFenrirLocalConfigStatus } from '../services/local-config.js';
import { createX4VirtualFileSystem } from '../x4/vfs.js';

export function createFenrirVfsHandlers(): RpcHandlerMap {
  return {
    'fenrir:inspectX4Vfs': async (): Promise<X4VfsSummary | null> => {
      const localStatus = await getFenrirLocalConfigStatus();
      const { x4InstallPath, x4UserDataPath } = localStatus.config;

      if (!x4InstallPath || !localStatus.installCheck.exists) {
        return null;
      }

      const vfs = await createX4VirtualFileSystem({
        x4InstallPath,
        x4UserDataPath: localStatus.userDataCheck.exists ? x4UserDataPath : null,
      });

      try {
        return vfs.getSummary();
      } finally {
        await vfs.close();
      }
    },
  };
}
