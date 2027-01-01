import { ensureDir, fileExists } from '@armali/workspace';
import { readJsonFile, writeJsonFile } from '@armali/storage';
import {
  StaticUniverseSchema,
  type StaticUniverse,
  type StaticUniverseLoadResult,
} from '../../shared/universe.js';
import type { FenrirWorkspaceDirs } from './workspace-fs.js';
import { formatValidationError } from './validation-error.js';

/**
 * Reads and validates `ArmaliWorkspace/fenrir/static-universe.json`.
 * Returns `{ universe: null, validationError: null }` if the file has not been indexed yet.
 * If validation fails, returns `validationError` without overwriting the file.
 */
export async function readStaticUniverse(
  dirs: FenrirWorkspaceDirs,
): Promise<StaticUniverseLoadResult> {
  if (!(await fileExists(dirs.staticUniversePath))) {
    return { universe: null, validationError: null };
  }

  try {
    const universe = await readJsonFile(dirs.staticUniversePath, StaticUniverseSchema);
    return { universe, validationError: null };
  } catch (error) {
    return {
      universe: null,
      validationError: formatValidationError(
        'static-universe.json',
        error,
        'Usa "Refrescar datos" en Planear partida para regenerarlo.',
      ),
    };
  }
}

/**
 * Validates with Zod and atomically persists `ArmaliWorkspace/fenrir/static-universe.json`.
 */
export async function writeStaticUniverse(
  dirs: FenrirWorkspaceDirs,
  universe: StaticUniverse,
): Promise<StaticUniverse> {
  await ensureDir(dirs.rootDir);
  await writeJsonFile(dirs.staticUniversePath, universe, StaticUniverseSchema);
  return universe;
}
