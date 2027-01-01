import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { atomicWriteFile, fileExists, getLocalConfigDir } from '@armali/workspace';
import {
  DEFAULT_FENRIR_LOCAL_CONFIG,
  FENRIR_LOCAL_CONFIG_FILE,
  FenrirLocalConfigSchema,
  UpdateFenrirLocalConfigInputSchema,
  type DetectedX4Paths,
  type FenrirLocalConfig,
  type FenrirLocalConfigStatus,
  type UpdateFenrirLocalConfigInput,
  type X4InstallPathCheck,
  type X4UserDataPathCheck,
} from '../../shared/config.js';
import { formatValidationError } from './validation-error.js';

export function getFenrirLocalConfigPath(configDir = getLocalConfigDir()): string {
  return path.join(configDir, FENRIR_LOCAL_CONFIG_FILE);
}

async function isDirectory(targetPath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(targetPath);
    return stat.isDirectory();
  } catch {
    return false;
  }
}

export async function inspectX4InstallPath(installPath: string | null): Promise<X4InstallPathCheck> {
  if (!installPath || !(await isDirectory(installPath))) {
    return { exists: false, hasBaseCatalogs: false, hasExtensionsDir: false };
  }

  const [hasBaseCatalogs, hasExtensionsDir] = await Promise.all([
    fileExists(path.join(installPath, '01.cat')),
    isDirectory(path.join(installPath, 'extensions')),
  ]);

  return {
    exists: true,
    hasBaseCatalogs,
    hasExtensionsDir,
  };
}

export async function inspectX4UserDataPath(userDataPath: string | null): Promise<X4UserDataPathCheck> {
  if (!userDataPath || !(await isDirectory(userDataPath))) {
    return { exists: false, hasContentXml: false, hasSaveDir: false };
  }

  const [hasContentXml, hasSaveDir] = await Promise.all([
    fileExists(path.join(userDataPath, 'content.xml')),
    isDirectory(path.join(userDataPath, 'save')),
  ]);

  return {
    exists: true,
    hasContentXml,
    hasSaveDir,
  };
}

export async function readFenrirLocalConfig(configDir = getLocalConfigDir()): Promise<{
  config: FenrirLocalConfig;
  localConfigPath: string;
  validationError: string | null;
}> {
  const localConfigPath = getFenrirLocalConfigPath(configDir);
  if (!(await fileExists(localConfigPath))) {
    return {
      config: DEFAULT_FENRIR_LOCAL_CONFIG,
      localConfigPath,
      validationError: null,
    };
  }

  try {
    const raw = await fs.readFile(localConfigPath, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    const result = FenrirLocalConfigSchema.safeParse(parsed);
    if (!result.success) {
      return {
        config: DEFAULT_FENRIR_LOCAL_CONFIG,
        localConfigPath,
        validationError: formatValidationError(
          FENRIR_LOCAL_CONFIG_FILE,
          result.error,
          'Abre "Configurar rutas" y vuelve a guardarlas.',
        ),
      };
    }
    return {
      config: result.data,
      localConfigPath,
      validationError: null,
    };
  } catch (error) {
    return {
      config: DEFAULT_FENRIR_LOCAL_CONFIG,
      localConfigPath,
      validationError: formatValidationError(
        FENRIR_LOCAL_CONFIG_FILE,
        error,
        'Abre "Configurar rutas" y vuelve a guardarlas.',
      ),
    };
  }
}

export async function getFenrirLocalConfigStatus(
  configDir = getLocalConfigDir(),
): Promise<FenrirLocalConfigStatus> {
  const { config, localConfigPath, validationError } = await readFenrirLocalConfig(configDir);
  const [installCheck, userDataCheck] = await Promise.all([
    inspectX4InstallPath(config.x4InstallPath),
    inspectX4UserDataPath(config.x4UserDataPath),
  ]);

  return {
    localConfigPath,
    config,
    installCheck,
    userDataCheck,
    validationError,
  };
}

function normalizeOptionalPath(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return path.resolve(trimmed);
}

export async function saveFenrirLocalConfig(
  input: UpdateFenrirLocalConfigInput,
  configDir = getLocalConfigDir(),
): Promise<FenrirLocalConfigStatus> {
  const parsedInput = UpdateFenrirLocalConfigInputSchema.parse(input);
  const nextConfig = FenrirLocalConfigSchema.parse({
    version: 1,
    x4InstallPath: normalizeOptionalPath(parsedInput.x4InstallPath),
    x4UserDataPath: normalizeOptionalPath(parsedInput.x4UserDataPath),
  });

  const localConfigPath = getFenrirLocalConfigPath(configDir);
  await atomicWriteFile(localConfigPath, `${JSON.stringify(nextConfig, null, 2)}\n`);
  return getFenrirLocalConfigStatus(configDir);
}

/**
 * Extracts library root paths from a Steam `libraryfolders.vdf` file.
 */
export function parseSteamLibraryFoldersVdf(content: string): string[] {
  const libraries: string[] = [];
  const regex = /"path"\s+"([^"]+)"/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    const rawPath = match[1];
    if (rawPath) {
      libraries.push(rawPath.replace(/\\\\/g, '\\'));
    }
  }
  return libraries;
}

export interface DetectX4PathsOptions {
  homeDir?: string;
  steamVdfPaths?: string[];
  extraInstallCandidates?: string[];
  extraUserDataRoots?: string[];
}

function dedupePaths(paths: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const candidate of paths) {
    const resolved = path.resolve(candidate);
    const key = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(resolved);
    }
  }
  return result;
}

export async function detectX4Paths(options: DetectX4PathsOptions = {}): Promise<DetectedX4Paths> {
  const homeDir = options.homeDir ?? os.homedir();

  const steamVdfPaths = options.steamVdfPaths ?? [
    'C:\\Program Files (x86)\\Steam\\steamapps\\libraryfolders.vdf',
    'C:\\Program Files\\Steam\\steamapps\\libraryfolders.vdf',
  ];

  const steamLibraries: string[] = [];
  for (const vdfPath of steamVdfPaths) {
    if (await fileExists(vdfPath)) {
      try {
        const content = await fs.readFile(vdfPath, 'utf8');
        steamLibraries.push(...parseSteamLibraryFoldersVdf(content));
      } catch {
        // Ignore unreadable VDF files
      }
    }
  }

  const rawInstallCandidates = [
    ...steamLibraries.map((lib) => path.join(lib, 'steamapps', 'common', 'X4 Foundations')),
    'C:\\Program Files (x86)\\Steam\\steamapps\\common\\X4 Foundations',
    'C:\\Program Files\\Steam\\steamapps\\common\\X4 Foundations',
    'D:\\SteamLibrary\\steamapps\\common\\X4 Foundations',
    'E:\\SteamLibrary\\steamapps\\common\\X4 Foundations',
    'D:\\Games\\X4 Foundations',
    'C:\\GOG Games\\X4 Foundations',
    ...(options.extraInstallCandidates ?? []),
  ];

  const installCandidates: string[] = [];
  for (const candidate of dedupePaths(rawInstallCandidates)) {
    const check = await inspectX4InstallPath(candidate);
    if (check.exists && (check.hasBaseCatalogs || check.hasExtensionsDir)) {
      installCandidates.push(candidate);
    }
  }

  const userDataRoots = dedupePaths([
    path.join(homeDir, 'Documents', 'Egosoft', 'X4'),
    path.join(homeDir, 'OneDrive', 'Documents', 'Egosoft', 'X4'),
    ...(options.extraUserDataRoots ?? []),
  ]);

  const rawUserDataCandidates: string[] = [];
  for (const root of userDataRoots) {
    if (!(await isDirectory(root))) continue;

    // Check Steam numeric user ID subdirectories first
    try {
      const entries = await fs.readdir(root, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory() && /^\d+$/.test(entry.name)) {
          rawUserDataCandidates.push(path.join(root, entry.name));
        }
      }
    } catch {
      // Ignore unreadable directories
    }

    // Also check the root itself (GOG / non-Steam layout)
    rawUserDataCandidates.push(root);
  }

  const userDataCandidates: string[] = [];
  for (const candidate of dedupePaths(rawUserDataCandidates)) {
    const check = await inspectX4UserDataPath(candidate);
    if (check.exists && (check.hasSaveDir || check.hasContentXml)) {
      userDataCandidates.push(candidate);
    }
  }

  return {
    x4InstallPath: installCandidates[0] ?? null,
    x4UserDataPath: userDataCandidates[0] ?? null,
    installCandidates,
    userDataCandidates,
  };
}
