import { spawn } from 'node:child_process';
import { fileExists } from '@armali/workspace';
import type { RpcHandlerMap } from '@armali/runtime';
import {
  FenrirWorkspaceConfigSchema,
  UpdateFenrirLocalConfigInputSchema,
  type DetectedX4Paths,
  type FenrirLocalConfigStatus,
  type FenrirWorkspaceConfig,
  type FenrirWorkspaceStatus,
  type UpdateFenrirLocalConfigInput,
} from '../../shared/config.js';
import {
  detectX4Paths,
  getFenrirLocalConfigStatus,
  saveFenrirLocalConfig,
} from '../services/local-config.js';
import {
  initFenrirWorkspace,
  readFenrirWorkspaceStatus,
  resolveFenrirDirs,
  saveFenrirWorkspaceConfig,
} from '../services/workspace-fs.js';

export interface FenrirPlatformCapabilities {
  pickDirectory?: (options: { title: string; defaultPath?: string }) => Promise<string | null>;
  pickFile?: (options: {
    title: string;
    defaultPath?: string;
    filters?: { name: string; extensions: string[] }[];
  }) => Promise<string | null>;
  openFolder?: (folderPath: string) => Promise<void>;
}

function defaultOpenFolder(folderPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (process.platform === 'win32') {
      const child = spawn('explorer.exe', [folderPath], {
        detached: true,
        stdio: 'ignore',
      });
      child.on('error', reject);
      child.unref();
      resolve();
      return;
    }

    reject(new Error('Abrir carpeta solo está soportado en Windows o en modo Electron.'));
  });
}

export function createFenrirConfigHandlers(
  platform: FenrirPlatformCapabilities = {},
): RpcHandlerMap {
  return {
    'fenrir:getWorkspaceStatus': async (): Promise<FenrirWorkspaceStatus | null> => {
      const dirs = await resolveFenrirDirs();
      if (!dirs) return null;
      return readFenrirWorkspaceStatus(dirs);
    },

    'fenrir:initWorkspace': async (): Promise<FenrirWorkspaceStatus> => {
      const dirs = await resolveFenrirDirs();
      if (!dirs) {
        throw new Error(
          'No hay ningún workspace válido configurado. Selecciona la carpeta de OneDrive primero.',
        );
      }
      return initFenrirWorkspace(dirs);
    },

    'fenrir:saveWorkspaceConfig': async (
      input: FenrirWorkspaceConfig,
    ): Promise<FenrirWorkspaceStatus> => {
      const dirs = await resolveFenrirDirs();
      if (!dirs) {
        throw new Error(
          'No hay ningún workspace válido configurado. Selecciona la carpeta de OneDrive primero.',
        );
      }
      const validated = FenrirWorkspaceConfigSchema.parse(input);
      return saveFenrirWorkspaceConfig(dirs, validated);
    },

    'fenrir:openWorkspaceFolder': async (): Promise<{ opened: boolean; path: string }> => {
      const dirs = await resolveFenrirDirs();
      if (!dirs) {
        throw new Error('No hay ningún workspace válido configurado.');
      }
      if (!(await fileExists(dirs.rootDir))) {
        await initFenrirWorkspace(dirs);
      }
      const openFolder = platform.openFolder ?? defaultOpenFolder;
      await openFolder(dirs.rootDir);
      return { opened: true, path: dirs.rootDir };
    },

    'fenrir:getLocalConfig': async (): Promise<FenrirLocalConfigStatus> => {
      return getFenrirLocalConfigStatus();
    },

    'fenrir:saveLocalConfig': async (
      input: UpdateFenrirLocalConfigInput,
    ): Promise<FenrirLocalConfigStatus> => {
      const parsed = UpdateFenrirLocalConfigInputSchema.parse(input);
      return saveFenrirLocalConfig(parsed);
    },

    'fenrir:detectX4Paths': async (): Promise<DetectedX4Paths> => {
      return detectX4Paths();
    },

    'fenrir:pickDirectory': async (input?: {
      title?: string;
      defaultPath?: string;
    }): Promise<string | null> => {
      if (!platform.pickDirectory) {
        throw new Error(
          'El selector nativo de carpetas solo está disponible en Electron. Introduce la ruta manualmente en Web Debug.',
        );
      }
      return platform.pickDirectory({
        title: input?.title ?? 'Seleccionar carpeta',
        defaultPath: input?.defaultPath,
      });
    },
  };
}
