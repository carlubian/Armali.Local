import { z } from 'zod';

export const SAVE_SUMMARY_SCHEMA_VERSION = 1 as const;
export const FENRIR_SAVES_INDEX_FILE = 'index.json';

export const SavePatchSchema = z.object({
  extension: z.string().min(1),
  version: z.string().nullable(),
  name: z.string().nullable(),
});

export type SavePatch = z.infer<typeof SavePatchSchema>;

export const SaveMetadataSchema = z.object({
  saveName: z.string(),
  saveDate: z.number().nullable(),
  gameVersion: z.string().nullable(),
  gameBuild: z.string().nullable(),
  modified: z.boolean(),
  timePlayedSeconds: z.number().nonnegative(),
  gameStart: z.string().nullable(),
  guid: z.string().nullable(),
  playerName: z.string().nullable(),
  playerMoney: z.number().nullable(),
  patches: z.array(SavePatchSchema),
});

export type SaveMetadata = z.infer<typeof SaveMetadataSchema>;

/**
 * Portable fingerprint of the source save file.
 * Strictly stores basename only (never an absolute Windows path).
 */
export const SaveSourceFingerprintSchema = z.object({
  sourceFileName: z.string().min(1),
  sourceSize: z.number().nonnegative(),
  sourceMtimeMs: z.number().nonnegative(),
});

export type SaveSourceFingerprint = z.infer<typeof SaveSourceFingerprintSchema>;

export const SaveSectorStateSchema = z.object({
  ownerFactionId: z.string().nullable(),
  contested: z.boolean(),
});

export type SaveSectorState = z.infer<typeof SaveSectorStateSchema>;

/**
 * Minimal persisted save summary stored in `ArmaliWorkspace/fenrir/saves/<saveKey>.json`.
 */
export const SaveSummarySchema = z.object({
  schemaVersion: z.literal(SAVE_SUMMARY_SCHEMA_VERSION),
  saveKey: z.string().min(1),
  analyzedAt: z.string(),
  source: SaveSourceFingerprintSchema,
  metadata: SaveMetadataSchema,
  sectors: z.record(z.string(), SaveSectorStateSchema),
  relations: z.record(z.string(), z.record(z.string(), z.number().min(-1).max(1))),
});

export type SaveSummary = z.infer<typeof SaveSummarySchema>;

export const SaveIndexEntrySchema = z.object({
  saveKey: z.string().min(1),
  analyzedAt: z.string(),
  source: SaveSourceFingerprintSchema,
  metadata: SaveMetadataSchema.omit({ patches: true }).extend({
    patchCount: z.number().int().nonnegative(),
  }),
  sectorCount: z.number().int().nonnegative(),
  factionCount: z.number().int().nonnegative(),
});

export type SaveIndexEntry = z.infer<typeof SaveIndexEntrySchema>;

export const SaveIndexSchema = z.object({
  schemaVersion: z.literal(SAVE_SUMMARY_SCHEMA_VERSION),
  entries: z.array(SaveIndexEntrySchema),
});

export type SaveIndex = z.infer<typeof SaveIndexSchema>;

/**
 * Runtime-only info about a save file found locally on disk.
 * Never persisted to OneDrive.
 */
export interface LocalSaveFileInfo {
  fileName: string;
  filePath: string;
  size: number;
  mtimeMs: number;
  saveKey: string;
}

export type SaveCatalogStatus = 'fresh' | 'stale' | 'unanalyzed' | 'summary-only';

export interface SaveCatalogItem {
  saveKey: string;
  status: SaveCatalogStatus;
  localFile: LocalSaveFileInfo | null;
  summaryIndex: SaveIndexEntry | null;
}

export interface SaveCatalogResult {
  items: SaveCatalogItem[];
  saveDirPath: string | null;
  saveDirExists: boolean;
  indexValidationError: string | null;
}

export interface SaveSummaryLoadResult {
  summary: SaveSummary | null;
  validationError: string | null;
}

export type FenrirSaveAnalyzeStage = 'opening' | 'parsing' | 'saving' | 'done' | 'error';

export interface FenrirSaveAnalyzeProgressEvent {
  stage: FenrirSaveAnalyzeStage;
  fileName: string;
  message: string;
  bytesRead: number;
  totalBytes: number;
  percent: number;
}

export interface AnalyzeSaveInput {
  filePath?: string;
  saveKey?: string;
  force?: boolean;
}
