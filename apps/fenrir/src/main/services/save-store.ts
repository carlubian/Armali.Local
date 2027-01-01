import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ensureDir, fileExists } from '@armali/workspace';
import { readJsonFile, writeJsonFile } from '@armali/storage';
import {
  FENRIR_SAVES_INDEX_FILE,
  SAVE_SUMMARY_SCHEMA_VERSION,
  SaveIndexSchema,
  SaveSummarySchema,
  type LocalSaveFileInfo,
  type SaveCatalogItem,
  type SaveCatalogResult,
  type SaveIndex,
  type SaveIndexEntry,
  type SaveSourceFingerprint,
  type SaveSummary,
  type SaveSummaryLoadResult,
} from '../../shared/saves.js';
import type { FenrirWorkspaceDirs } from './workspace-fs.js';
import { formatValidationError } from './validation-error.js';

const SAVE_FILE_EXT_RE = /\.xml(\.gz)?$/i;

/**
 * Derives a deterministic, filesystem-safe key from a save file's basename.
 * Example: `save_001.xml.gz` -> `save_001`.
 */
export function deriveSaveKey(fileName: string): string {
  const base = path.basename(fileName).replace(SAVE_FILE_EXT_RE, '');
  const sanitized = base
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);

  if (sanitized.length > 0) {
    return sanitized;
  }

  const hash = crypto.createHash('sha1').update(fileName).digest('hex').slice(0, 10);
  return `save_${hash}`;
}

export function sanitizeSaveKey(saveKey: string): string {
  const cleaned = saveKey
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) {
    throw new Error('Clave de partida guardada inválida.');
  }
  return cleaned;
}

export function getSaveIndexPath(dirs: FenrirWorkspaceDirs): string {
  return path.join(dirs.savesDir, FENRIR_SAVES_INDEX_FILE);
}

export function getSaveSummaryPath(dirs: FenrirWorkspaceDirs, saveKey: string): string {
  return path.join(dirs.savesDir, `${sanitizeSaveKey(saveKey)}.json`);
}

export function isSaveFingerprintFresh(
  source: SaveSourceFingerprint,
  local: Pick<LocalSaveFileInfo, 'fileName' | 'size' | 'mtimeMs'>,
): boolean {
  return (
    source.sourceFileName.toLowerCase() === local.fileName.toLowerCase() &&
    source.sourceSize === local.size &&
    Math.abs(source.sourceMtimeMs - Math.round(local.mtimeMs)) <= 1000
  );
}

export function buildSaveIndexEntry(summary: SaveSummary): SaveIndexEntry {
  const { patches, ...restMetadata } = summary.metadata;
  return {
    saveKey: summary.saveKey,
    analyzedAt: summary.analyzedAt,
    source: summary.source,
    metadata: {
      ...restMetadata,
      patchCount: patches.length,
    },
    sectorCount: Object.keys(summary.sectors).length,
    factionCount: Object.keys(summary.relations).length,
  };
}

export async function readSaveIndex(
  dirs: FenrirWorkspaceDirs,
): Promise<{ index: SaveIndex; validationError: string | null }> {
  const indexPath = getSaveIndexPath(dirs);
  const empty: SaveIndex = {
    schemaVersion: SAVE_SUMMARY_SCHEMA_VERSION,
    entries: [],
  };

  if (!(await fileExists(indexPath))) {
    return { index: empty, validationError: null };
  }

  try {
    const index = await readJsonFile(indexPath, SaveIndexSchema);
    return { index, validationError: null };
  } catch (error) {
    return {
      index: empty,
      validationError: formatValidationError(
        'saves/index.json',
        error,
        'El catálogo se reconstruirá al analizar una partida.',
      ),
    };
  }
}

export async function readSaveSummary(
  dirs: FenrirWorkspaceDirs,
  saveKey: string,
): Promise<SaveSummaryLoadResult> {
  const summaryPath = getSaveSummaryPath(dirs, saveKey);
  if (!(await fileExists(summaryPath))) {
    return { summary: null, validationError: null };
  }

  try {
    const summary = await readJsonFile(summaryPath, SaveSummarySchema);
    return { summary, validationError: null };
  } catch (error) {
    return {
      summary: null,
      validationError: formatValidationError(
        `saves/${sanitizeSaveKey(saveKey)}.json`,
        error,
        'Usa "Reanalizar" o vuelve a analizar la partida para regenerarlo.',
      ),
    };
  }
}

export async function writeSaveSummary(
  dirs: FenrirWorkspaceDirs,
  summary: SaveSummary,
): Promise<SaveSummary> {
  await ensureDir(dirs.savesDir);
  const summaryPath = getSaveSummaryPath(dirs, summary.saveKey);
  await writeJsonFile(summaryPath, summary, SaveSummarySchema);

  const { index } = await readSaveIndex(dirs);
  const entry = buildSaveIndexEntry(summary);
  const filtered = index.entries.filter((item) => item.saveKey !== summary.saveKey);
  const nextIndex: SaveIndex = {
    schemaVersion: SAVE_SUMMARY_SCHEMA_VERSION,
    entries: [entry, ...filtered].sort((a, b) => b.analyzedAt.localeCompare(a.analyzedAt)),
  };

  await writeJsonFile(getSaveIndexPath(dirs), nextIndex, SaveIndexSchema);
  return summary;
}

export async function deleteSaveSummary(
  dirs: FenrirWorkspaceDirs,
  saveKey: string,
): Promise<{ deleted: boolean }> {
  const safeKey = sanitizeSaveKey(saveKey);
  const summaryPath = getSaveSummaryPath(dirs, safeKey);
  let deleted = false;

  if (await fileExists(summaryPath)) {
    await fsp.unlink(summaryPath);
    deleted = true;
  }

  const indexPath = getSaveIndexPath(dirs);
  if (await fileExists(indexPath)) {
    const { index, validationError } = await readSaveIndex(dirs);
    if (!validationError) {
      const nextEntries = index.entries.filter((item) => item.saveKey !== safeKey);
      if (nextEntries.length !== index.entries.length) {
        await writeJsonFile(
          indexPath,
          {
            schemaVersion: SAVE_SUMMARY_SCHEMA_VERSION,
            entries: nextEntries,
          },
          SaveIndexSchema,
        );
        deleted = true;
      }
    }
  }

  return { deleted };
}

export async function scanLocalSaves(
  x4UserDataPath: string | null,
): Promise<{ saveDirPath: string | null; saveDirExists: boolean; files: LocalSaveFileInfo[] }> {
  if (!x4UserDataPath) {
    return { saveDirPath: null, saveDirExists: false, files: [] };
  }

  const saveDirPath = path.join(x4UserDataPath, 'save');
  if (!(await fileExists(saveDirPath))) {
    return { saveDirPath, saveDirExists: false, files: [] };
  }

  const entries = await fsp.readdir(saveDirPath, { withFileTypes: true });
  const files: LocalSaveFileInfo[] = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!SAVE_FILE_EXT_RE.test(entry.name)) continue;

    const fullPath = path.join(saveDirPath, entry.name);
    try {
      const stat = await fsp.stat(fullPath);
      files.push({
        fileName: entry.name,
        filePath: fullPath,
        size: stat.size,
        mtimeMs: Math.round(stat.mtimeMs),
        saveKey: deriveSaveKey(entry.name),
      });
    } catch {
      // Skip unreadable or vanished file
    }
  }

  files.sort((a, b) => b.mtimeMs - a.mtimeMs || a.fileName.localeCompare(b.fileName));
  return { saveDirPath, saveDirExists: true, files };
}

export async function buildSaveCatalog(
  dirs: FenrirWorkspaceDirs | null,
  x4UserDataPath: string | null,
): Promise<SaveCatalogResult> {
  const [localScan, indexResult] = await Promise.all([
    scanLocalSaves(x4UserDataPath),
    dirs
      ? readSaveIndex(dirs)
      : Promise.resolve({
          index: { schemaVersion: SAVE_SUMMARY_SCHEMA_VERSION, entries: [] } as SaveIndex,
          validationError: null,
        }),
  ]);

  const indexByKey = new Map<string, SaveIndexEntry>();
  for (const entry of indexResult.index.entries) {
    indexByKey.set(entry.saveKey, entry);
  }

  const items: SaveCatalogItem[] = [];
  const seenKeys = new Set<string>();

  for (const localFile of localScan.files) {
    seenKeys.add(localFile.saveKey);
    const summaryIndex = indexByKey.get(localFile.saveKey) ?? null;
    const status = summaryIndex
      ? isSaveFingerprintFresh(summaryIndex.source, localFile)
        ? 'fresh'
        : 'stale'
      : 'unanalyzed';

    items.push({
      saveKey: localFile.saveKey,
      status,
      localFile,
      summaryIndex,
    });
  }

  for (const entry of indexResult.index.entries) {
    if (seenKeys.has(entry.saveKey)) continue;
    items.push({
      saveKey: entry.saveKey,
      status: 'summary-only',
      localFile: null,
      summaryIndex: entry,
    });
  }

  return {
    items,
    saveDirPath: localScan.saveDirPath,
    saveDirExists: localScan.saveDirExists,
    indexValidationError: indexResult.validationError,
  };
}
