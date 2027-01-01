import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileExists } from '@armali/workspace';
import type { RpcHandlerContext, RpcHandlerMap } from '@armali/runtime';
import type {
  AnalyzeSaveInput,
  FenrirSaveAnalyzeProgressEvent,
  SaveCatalogResult,
  SaveSummary,
  SaveSummaryLoadResult,
} from '../../shared/saves.js';
import { getFenrirLocalConfigStatus } from '../services/local-config.js';
import {
  buildSaveCatalog,
  deleteSaveSummary,
  deriveSaveKey,
  isSaveFingerprintFresh,
  readSaveSummary,
  sanitizeSaveKey,
  writeSaveSummary,
} from '../services/save-store.js';
import { initFenrirWorkspace, resolveFenrirDirs } from '../services/workspace-fs.js';
import { parseX4SaveFile } from '../x4/save-parser.js';
import type { FenrirPlatformCapabilities } from './config.js';

function emitSaveProgress(
  context: RpcHandlerContext | undefined,
  payload: FenrirSaveAnalyzeProgressEvent,
): void {
  context?.emitEvent({
    type: 'fenrir:saveAnalyzeProgress',
    payload,
  });
}

/**
 * Keeps runtime-only paths of manually opened save files (outside `<x4UserDataPath>/save/`)
 * in memory during the session so "Reanalizar" works without ever persisting paths to OneDrive.
 */
const sessionManualSavePaths = new Map<string, string>();

export function createFenrirSaveHandlers(
  platform: FenrirPlatformCapabilities = {},
): RpcHandlerMap {
  return {
    'fenrir:listSaves': async (): Promise<SaveCatalogResult> => {
      const [dirs, localStatus] = await Promise.all([
        resolveFenrirDirs(),
        getFenrirLocalConfigStatus(),
      ]);
      const userDataPath = localStatus.userDataCheck.exists
        ? localStatus.config.x4UserDataPath
        : null;
      return buildSaveCatalog(dirs, userDataPath);
    },

    'fenrir:getSaveSummary': async (input: {
      saveKey: string;
    }): Promise<SaveSummaryLoadResult> => {
      const dirs = await resolveFenrirDirs();
      if (!dirs) {
        return { summary: null, validationError: null };
      }
      const safeKey = sanitizeSaveKey(input.saveKey);
      return readSaveSummary(dirs, safeKey);
    },

    'fenrir:analyzeSave': async (
      input: AnalyzeSaveInput,
      context?: RpcHandlerContext,
    ): Promise<SaveSummary> => {
      const dirs = await resolveFenrirDirs();
      if (!dirs) {
        throw new Error(
          'No hay una carpeta de workspace (OneDrive) configurada para guardar los resúmenes de partidas.',
        );
      }

      const localStatus = await getFenrirLocalConfigStatus();
      const userDataPath = localStatus.userDataCheck.exists
        ? localStatus.config.x4UserDataPath
        : null;

      let targetFilePath = input.filePath?.trim() || null;
      let saveKey = input.saveKey ? sanitizeSaveKey(input.saveKey) : null;

      if (!targetFilePath && saveKey) {
        // Try in-memory manual path first, then <x4UserDataPath>/save/
        const remembered = sessionManualSavePaths.get(saveKey);
        if (remembered && (await fileExists(remembered))) {
          targetFilePath = remembered;
        } else {
          const catalog = await buildSaveCatalog(dirs, userDataPath);
          const match = catalog.items.find((item) => item.saveKey === saveKey);
          if (match?.localFile) {
            targetFilePath = match.localFile.filePath;
          } else if (match?.summaryIndex && userDataPath) {
            const candidate = path.join(
              userDataPath,
              'save',
              match.summaryIndex.source.sourceFileName,
            );
            if (await fileExists(candidate)) {
              targetFilePath = candidate;
            }
          }
        }
      }

      if (!targetFilePath) {
        throw new Error(
          'No se encontró el archivo local de la partida guardada. Usa "Cargar archivo..." para seleccionarlo manualmente.',
        );
      }

      if (!(await fileExists(targetFilePath))) {
        throw new Error(`El archivo de partida guardada no existe: ${targetFilePath}`);
      }

      const fileName = path.basename(targetFilePath);
      if (!saveKey) {
        saveKey = deriveSaveKey(fileName);
      }

      // Remember manual path for this session if outside save/
      sessionManualSavePaths.set(saveKey, targetFilePath);

      const stat = await fsp.stat(targetFilePath);

      // Return cached summary immediately when fresh and not forced
      if (!input.force) {
        const existing = await readSaveSummary(dirs, saveKey);
        if (
          existing.summary &&
          isSaveFingerprintFresh(existing.summary.source, {
            fileName,
            size: stat.size,
            mtimeMs: stat.mtimeMs,
          })
        ) {
          return existing.summary;
        }
      }

      try {
        await initFenrirWorkspace(dirs);

        const summary = await parseX4SaveFile(targetFilePath, {
          saveKey,
          onProgress: (event) => emitSaveProgress(context, event),
        });

        emitSaveProgress(context, {
          stage: 'saving',
          fileName,
          message: `Guardando resumen de ${summary.metadata.saveName} en OneDrive...`,
          bytesRead: stat.size,
          totalBytes: stat.size,
          percent: 95,
        });

        await writeSaveSummary(dirs, summary);

        emitSaveProgress(context, {
          stage: 'done',
          fileName,
          message: `Partida analizada: ${Object.keys(summary.sectors).length} sectores, ${Object.keys(summary.relations).length} facciones.`,
          bytesRead: stat.size,
          totalBytes: stat.size,
          percent: 100,
        });

        return summary;
      } catch (error) {
        emitSaveProgress(context, {
          stage: 'error',
          fileName,
          message: error instanceof Error ? error.message : String(error),
          bytesRead: 0,
          totalBytes: stat.size,
          percent: 0,
        });
        throw error;
      }
    },

    'fenrir:deleteSaveSummary': async (input: {
      saveKey: string;
    }): Promise<{ deleted: boolean }> => {
      const dirs = await resolveFenrirDirs();
      if (!dirs) {
        return { deleted: false };
      }
      const safeKey = sanitizeSaveKey(input.saveKey);
      sessionManualSavePaths.delete(safeKey);
      return deleteSaveSummary(dirs, safeKey);
    },

    'fenrir:pickSaveFile': async (input?: {
      defaultPath?: string;
    }): Promise<string | null> => {
      if (!platform.pickFile) {
        throw new Error(
          'El selector nativo de archivos solo está disponible en Electron. Introduce la ruta manualmente en Web Debug.',
        );
      }

      let defaultPath = input?.defaultPath;
      if (!defaultPath) {
        const localStatus = await getFenrirLocalConfigStatus();
        if (localStatus.userDataCheck.hasSaveDir && localStatus.config.x4UserDataPath) {
          defaultPath = path.join(localStatus.config.x4UserDataPath, 'save');
        }
      }

      return platform.pickFile({
        title: 'Seleccionar partida guardada de X4 (.xml.gz / .xml)',
        defaultPath,
        filters: [
          { name: 'Partidas guardadas de X4', extensions: ['gz', 'xml'] },
          { name: 'Todos los archivos', extensions: ['*'] },
        ],
      });
    },
  };
}
