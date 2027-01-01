import {
  ensureDir,
  fileExists,
  readLocalConfig,
  resolveWorkspacePath,
} from '@armali/workspace';
import { readYamlFile, writeYamlFile } from '@armali/storage';
import {
  DEFAULT_FENRIR_WORKSPACE_CONFIG,
  FENRIR_CONFIG_FILE,
  FENRIR_ROOT_DIR,
  FENRIR_SAVES_DIR,
  FENRIR_STATIC_UNIVERSE_FILE,
  FenrirWorkspaceConfigSchema,
  type FenrirWorkspaceConfig,
  type FenrirWorkspaceStatus,
} from '../../shared/config.js';
import { formatValidationError } from './validation-error.js';

export interface FenrirWorkspaceDirs {
  rootDir: string;
  configPath: string;
  savesDir: string;
  staticUniversePath: string;
}

export function buildFenrirDirs(workspacePath: string): FenrirWorkspaceDirs {
  return {
    rootDir: resolveWorkspacePath(workspacePath, FENRIR_ROOT_DIR),
    configPath: resolveWorkspacePath(workspacePath, FENRIR_ROOT_DIR, FENRIR_CONFIG_FILE),
    savesDir: resolveWorkspacePath(workspacePath, FENRIR_ROOT_DIR, FENRIR_SAVES_DIR),
    staticUniversePath: resolveWorkspacePath(
      workspacePath,
      FENRIR_ROOT_DIR,
      FENRIR_STATIC_UNIVERSE_FILE,
    ),
  };
}

export async function resolveFenrirDirs(): Promise<FenrirWorkspaceDirs | null> {
  const { workspacePath } = await readLocalConfig();
  if (!workspacePath || !(await fileExists(workspacePath))) {
    return null;
  }
  return buildFenrirDirs(workspacePath);
}

export async function readFenrirWorkspaceStatus(
  dirs: FenrirWorkspaceDirs,
): Promise<FenrirWorkspaceStatus> {
  const [configExists, savesDirExists, staticUniverseExists] = await Promise.all([
    fileExists(dirs.configPath),
    fileExists(dirs.savesDir),
    fileExists(dirs.staticUniversePath),
  ]);

  let config: FenrirWorkspaceConfig = DEFAULT_FENRIR_WORKSPACE_CONFIG;
  let validationError: string | null = null;

  if (configExists) {
    try {
      config = await readYamlFile(dirs.configPath, FenrirWorkspaceConfigSchema);
    } catch (error) {
      validationError = formatValidationError(
        'fenrir/config.yaml',
        error,
        'Se usarán las preferencias por defecto hasta corregirlo o cambiar una opción del mapa.',
      );
    }
  }

  return {
    initialized: configExists && savesDirExists,
    rootPath: dirs.rootDir,
    configPath: dirs.configPath,
    savesDirPath: dirs.savesDir,
    staticUniversePath: dirs.staticUniversePath,
    configExists,
    savesDirExists,
    staticUniverseExists,
    config,
    validationError,
  };
}

export async function initFenrirWorkspace(
  dirs: FenrirWorkspaceDirs,
): Promise<FenrirWorkspaceStatus> {
  await Promise.all([ensureDir(dirs.rootDir), ensureDir(dirs.savesDir)]);

  if (!(await fileExists(dirs.configPath))) {
    await writeYamlFile(
      dirs.configPath,
      DEFAULT_FENRIR_WORKSPACE_CONFIG,
      FenrirWorkspaceConfigSchema,
    );
  }

  return readFenrirWorkspaceStatus(dirs);
}

export async function saveFenrirWorkspaceConfig(
  dirs: FenrirWorkspaceDirs,
  nextConfig: FenrirWorkspaceConfig,
): Promise<FenrirWorkspaceStatus> {
  await Promise.all([ensureDir(dirs.rootDir), ensureDir(dirs.savesDir)]);
  await writeYamlFile(dirs.configPath, nextConfig, FenrirWorkspaceConfigSchema);
  return readFenrirWorkspaceStatus(dirs);
}
