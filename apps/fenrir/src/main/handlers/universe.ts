import type { RpcHandlerContext, RpcHandlerMap } from '@armali/runtime';
import type {
  FenrirIndexProgressEvent,
  StaticUniverse,
  StaticUniverseLoadResult,
} from '../../shared/universe.js';
import { getFenrirLocalConfigStatus } from '../services/local-config.js';
import { readStaticUniverse, writeStaticUniverse } from '../services/static-universe-store.js';
import { initFenrirWorkspace, resolveFenrirDirs } from '../services/workspace-fs.js';
import { indexStaticUniverse } from '../x4/universe-indexer.js';
import { createX4VirtualFileSystem } from '../x4/vfs.js';

function emitProgress(
  context: RpcHandlerContext | undefined,
  payload: FenrirIndexProgressEvent,
): void {
  context?.emitEvent({
    type: 'fenrir:indexProgress',
    payload,
  });
}

export function createFenrirUniverseHandlers(): RpcHandlerMap {
  return {
    'fenrir:getStaticUniverse': async (): Promise<StaticUniverseLoadResult> => {
      const dirs = await resolveFenrirDirs();
      if (!dirs) {
        return { universe: null, validationError: null };
      }
      return readStaticUniverse(dirs);
    },

    'fenrir:refreshStaticUniverse': async (
      _input: unknown,
      context?: RpcHandlerContext,
    ): Promise<StaticUniverse> => {
      const dirs = await resolveFenrirDirs();
      if (!dirs) {
        throw new Error(
          'No hay una carpeta de workspace (OneDrive) configurada para guardar static-universe.json.',
        );
      }

      const localStatus = await getFenrirLocalConfigStatus();
      const { x4InstallPath, x4UserDataPath } = localStatus.config;

      if (!x4InstallPath || !localStatus.installCheck.exists) {
        throw new Error(
          'La ruta de instalación de X4: Foundations no está configurada o no existe.',
        );
      }

      try {
        emitProgress(context, {
          stage: 'vfs',
          message: 'Escaneando catálogos .cat/.dat y extensiones habilitadas...',
          percent: 5,
        });

        await initFenrirWorkspace(dirs);

        const vfs = await createX4VirtualFileSystem({
          x4InstallPath,
          x4UserDataPath: localStatus.userDataCheck.exists ? x4UserDataPath : null,
        });

        try {
          const universe = await indexStaticUniverse(vfs, {
            onProgress: (event) => emitProgress(context, event),
          });

          emitProgress(context, {
            stage: 'saving',
            message: 'Guardando static-universe.json en OneDrive...',
            percent: 92,
          });

          await writeStaticUniverse(dirs, universe);

          emitProgress(context, {
            stage: 'done',
            message: `Universo indexado: ${universe.sectors.length} sectores, ${universe.factions.length} facciones.`,
            percent: 100,
          });

          return universe;
        } finally {
          await vfs.close();
        }
      } catch (error) {
        emitProgress(context, {
          stage: 'error',
          message: error instanceof Error ? error.message : String(error),
          percent: 0,
        });
        throw error;
      }
    },
  };
}
