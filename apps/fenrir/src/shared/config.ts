import { z } from 'zod';

export const FENRIR_ROOT_DIR = 'fenrir';
export const FENRIR_CONFIG_FILE = 'config.yaml';
export const FENRIR_SAVES_DIR = 'saves';
export const FENRIR_STATIC_UNIVERSE_FILE = 'static-universe.json';
export const FENRIR_LOCAL_CONFIG_FILE = 'fenrir.local.json';

export const MapHighlightModeSchema = z.enum([
  'none',
  'sunlight',
  'ore',
  'silicon',
  'ice',
  'methane',
  'hydrogen',
  'helium',
  'nividium',
  'rawscrap',
]);

export type MapHighlightMode = z.infer<typeof MapHighlightModeSchema>;

export const FenrirMapPreferencesSchema = z.object({
  differentiateConnectionTypes: z.boolean().default(true),
  showInactiveConnections: z.boolean().default(true),
  defaultHighlight: MapHighlightModeSchema.default('none'),
});

export type FenrirMapPreferences = z.infer<typeof FenrirMapPreferencesSchema>;

/**
 * Portable app configuration stored in OneDrive (`ArmaliWorkspace/fenrir/config.yaml`).
 * Never contains machine-specific absolute Windows paths.
 */
export const FenrirWorkspaceConfigSchema = z.object({
  version: z.literal(1).default(1),
  map: FenrirMapPreferencesSchema.default({
    differentiateConnectionTypes: true,
    showInactiveConnections: true,
    defaultHighlight: 'none',
  }),
});

export type FenrirWorkspaceConfig = z.infer<typeof FenrirWorkspaceConfigSchema>;

export const DEFAULT_FENRIR_WORKSPACE_CONFIG: FenrirWorkspaceConfig =
  FenrirWorkspaceConfigSchema.parse({});

/**
 * Machine-local configuration stored in `%APPDATA%\Armali.Local\fenrir.local.json`.
 * Not synced to OneDrive.
 */
export const FenrirLocalConfigSchema = z.object({
  version: z.literal(1).default(1),
  x4InstallPath: z.string().trim().min(1).nullable().default(null),
  x4UserDataPath: z.string().trim().min(1).nullable().default(null),
});

export type FenrirLocalConfig = z.infer<typeof FenrirLocalConfigSchema>;

export const DEFAULT_FENRIR_LOCAL_CONFIG: FenrirLocalConfig = FenrirLocalConfigSchema.parse({});

export const UpdateFenrirLocalConfigInputSchema = z.object({
  x4InstallPath: z.string().trim().nullable(),
  x4UserDataPath: z.string().trim().nullable(),
});

export type UpdateFenrirLocalConfigInput = z.infer<typeof UpdateFenrirLocalConfigInputSchema>;

export interface X4InstallPathCheck {
  exists: boolean;
  hasBaseCatalogs: boolean;
  hasExtensionsDir: boolean;
}

export interface X4UserDataPathCheck {
  exists: boolean;
  hasContentXml: boolean;
  hasSaveDir: boolean;
}

export interface FenrirLocalConfigStatus {
  localConfigPath: string;
  config: FenrirLocalConfig;
  installCheck: X4InstallPathCheck;
  userDataCheck: X4UserDataPathCheck;
  validationError: string | null;
}

export interface DetectedX4Paths {
  x4InstallPath: string | null;
  x4UserDataPath: string | null;
  installCandidates: string[];
  userDataCandidates: string[];
}

export interface FenrirWorkspaceStatus {
  initialized: boolean;
  rootPath: string;
  configPath: string;
  savesDirPath: string;
  staticUniversePath: string;
  configExists: boolean;
  savesDirExists: boolean;
  staticUniverseExists: boolean;
  config: FenrirWorkspaceConfig;
  validationError: string | null;
}

export type FenrirScreenId = 'plan' | 'save';

export type SaveMapColorMode = 'owner' | 'diplomacy';
