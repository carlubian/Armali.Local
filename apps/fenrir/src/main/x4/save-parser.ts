import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import zlib from 'node:zlib';
import { SaxesParser, type SaxesTagPlain } from 'saxes';
import {
  SAVE_SUMMARY_SCHEMA_VERSION,
  type FenrirSaveAnalyzeProgressEvent,
  type SaveMetadata,
  type SavePatch,
  type SaveSectorState,
  type SaveSummary,
} from '../../shared/saves.js';

const EPHEMERAL_FACTION_RE = /^visitor\d+$/i;

export interface ParseX4SaveOptions {
  saveKey: string;
  onProgress?: (event: FenrirSaveAnalyzeProgressEvent) => void;
}

function clampRelation(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

function parseOptionalNumber(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === '') return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseOptionalString(raw: string | undefined): string | null {
  if (raw === undefined) return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

async function detectIsGzipFile(filePath: string): Promise<boolean> {
  if (filePath.toLowerCase().endsWith('.gz')) {
    return true;
  }
  const handle = await fsp.open(filePath, 'r');
  try {
    const header = Buffer.alloc(2);
    const { bytesRead } = await handle.read(header, 0, 2, 0);
    return bytesRead === 2 && header[0] === 0x1f && header[1] === 0x8b;
  } finally {
    await handle.close();
  }
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

/**
 * Streams and parses an X4: Foundations save file (`.xml.gz` or `.xml`) using `saxes`
 * without loading the full uncompressed XML into memory.
 *
 * Extracts only:
 * 1. `<info>`: save metadata and active extension patches.
 * 2. `<factions>`: faction relation matrix (excluding ephemeral `visitorNNN` noise).
 * 3. `<universe>`: current `owner` and `contested` state for each sector macro.
 */
export async function parseX4SaveFile(
  filePath: string,
  options: ParseX4SaveOptions,
): Promise<SaveSummary> {
  const fileName = path.basename(filePath);
  const stat = await fsp.stat(filePath);
  const totalBytes = stat.size;
  const isGzip = await detectIsGzipFile(filePath);

  options.onProgress?.({
    stage: 'opening',
    fileName,
    message: `Abriendo ${fileName}...`,
    bytesRead: 0,
    totalBytes,
    percent: 2,
  });

  const metadata: SaveMetadata = {
    saveName: fileName.replace(/\.xml(\.gz)?$/i, ''),
    saveDate: null,
    gameVersion: null,
    gameBuild: null,
    modified: false,
    timePlayedSeconds: 0,
    gameStart: null,
    guid: null,
    playerName: null,
    playerMoney: null,
    patches: [],
  };

  const seenPatches = new Set<string>();
  const sectors: Record<string, SaveSectorState> = {};
  const relations: Record<string, Record<string, number>> = {};

  // Lightweight depth & section state machine (avoids per-tag allocations across millions of nodes)
  let depth = 0;
  let inSavegame = false;
  let inInfo = false;
  let inPatches = false;
  let factionsDepth: number | null = null;
  let currentFactionId: string | null = null;
  let inFactionRelations = false;
  let inUniverse = false;

  const parser = new SaxesParser({ xmlns: false, position: false });

  parser.on('opentag', (tag: SaxesTagPlain) => {
    depth += 1;
    const name = tag.name;
    const attrs = tag.attributes;

    if (depth === 1) {
      if (name === 'savegame') {
        inSavegame = true;
      }
      return;
    }

    if (!inSavegame) return;

    if (depth === 2) {
      if (name === 'info') {
        inInfo = true;
      } else if (name === 'factions') {
        factionsDepth = depth;
      } else if (name === 'universe') {
        inUniverse = true;
      }
      return;
    }

    if (inUniverse && factionsDepth === null && depth === 3 && name === 'factions') {
      factionsDepth = depth;
      return;
    }

    if (inInfo) {
      if (depth === 3) {
        if (name === 'save') {
          const saveName = parseOptionalString(attrs.name);
          if (saveName) metadata.saveName = saveName;
          metadata.saveDate = parseOptionalNumber(attrs.date);
        } else if (name === 'game') {
          metadata.gameVersion = parseOptionalString(attrs.version);
          metadata.gameBuild = parseOptionalString(attrs.build);
          metadata.modified = attrs.modified === '1' || attrs.modified === 'true';
          const timeVal = parseOptionalNumber(attrs.time);
          metadata.timePlayedSeconds = timeVal !== null && timeVal >= 0 ? timeVal : 0;
          metadata.gameStart = parseOptionalString(attrs.start);
          metadata.guid = parseOptionalString(attrs.guid);
        } else if (name === 'player') {
          metadata.playerName = parseOptionalString(attrs.name);
          metadata.playerMoney = parseOptionalNumber(attrs.money);
        } else if (name === 'patches') {
          inPatches = true;
        }
      } else if (depth === 4 && inPatches && name === 'patch') {
        const extId = parseOptionalString(attrs.extension);
        if (extId && !seenPatches.has(extId)) {
          seenPatches.add(extId);
          const patch: SavePatch = {
            extension: extId,
            version: parseOptionalString(attrs.version),
            name: parseOptionalString(attrs.name),
          };
          metadata.patches.push(patch);
        }
      }
      return;
    }

    if (factionsDepth !== null) {
      if (depth === factionsDepth + 1 && name === 'faction') {
        const rawId = parseOptionalString(attrs.id);
        if (rawId && !EPHEMERAL_FACTION_RE.test(rawId)) {
          currentFactionId = rawId.toLowerCase();
        } else {
          currentFactionId = null;
        }
      } else if (depth === factionsDepth + 2 && currentFactionId !== null && name === 'relations') {
        inFactionRelations = true;
      } else if (
        depth === factionsDepth + 3 &&
        currentFactionId !== null &&
        inFactionRelations &&
        name === 'relation'
      ) {
        const targetRaw = parseOptionalString(attrs.faction);
        const relNum = parseOptionalNumber(attrs.relation);
        if (targetRaw && relNum !== null && !EPHEMERAL_FACTION_RE.test(targetRaw)) {
          const targetId = targetRaw.toLowerCase();
          let factionRelMap = relations[currentFactionId];
          if (!factionRelMap) {
            factionRelMap = {};
            relations[currentFactionId] = factionRelMap;
          }
          factionRelMap[targetId] = clampRelation(relNum);
        }
      }
      return;
    }

    if (inUniverse) {
      if (name === 'component' && attrs.class === 'sector') {
        const macroRaw = parseOptionalString(attrs.macro);
        if (macroRaw) {
          const macroId = macroRaw.toLowerCase();
          const ownerRaw = parseOptionalString(attrs.owner)?.toLowerCase() ?? null;
          const ownerFactionId =
            ownerRaw && ownerRaw !== 'ownerless' ? ownerRaw : null;
          const contested = attrs.contested === '1' || attrs.contested === 'true';

          sectors[macroId] = {
            ownerFactionId,
            contested,
          };
        }
      }
    }
  });

  parser.on('closetag', (tag: SaxesTagPlain) => {
    const name = tag.name;

    if (depth === 1 && name === 'savegame') {
      inSavegame = false;
    } else if (depth === 2) {
      if (name === 'info') inInfo = false;
      else if (name === 'universe') inUniverse = false;
    } else if (depth === 3 && inInfo && name === 'patches') {
      inPatches = false;
    }

    if (factionsDepth !== null) {
      if (depth === factionsDepth && name === 'factions') {
        factionsDepth = null;
        currentFactionId = null;
        inFactionRelations = false;
      } else if (depth === factionsDepth + 1 && name === 'faction') {
        currentFactionId = null;
        inFactionRelations = false;
      } else if (depth === factionsDepth + 2 && name === 'relations') {
        inFactionRelations = false;
      }
    }

    depth = Math.max(0, depth - 1);
  });

  let parseError: Error | null = null;
  parser.on('error', (err: Error) => {
    if (!parseError) {
      parseError = err;
    }
  });

  const fileStream = fs.createReadStream(filePath, { highWaterMark: 256 * 1024 });
  let bytesRead = 0;
  let lastReportedPercent = 2;
  let lastReportedAt = 0;

  const emitParseProgress = (force = false) => {
    if (!options.onProgress) return;
    const now = Date.now();
    const rawPercent = totalBytes > 0 ? Math.min(92, Math.max(2, Math.round((bytesRead / totalBytes) * 90) + 2)) : 50;
    if (!force && rawPercent < lastReportedPercent + 2 && now - lastReportedAt < 120) {
      return;
    }
    lastReportedPercent = rawPercent;
    lastReportedAt = now;
    options.onProgress({
      stage: 'parsing',
      fileName,
      message: `Analizando ${fileName} (${rawPercent}%)...`,
      bytesRead,
      totalBytes,
      percent: rawPercent,
    });
  };

  fileStream.on('data', (chunk: Buffer | string) => {
    bytesRead += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk);
    emitParseProgress(false);
  });

  const xmlStream: NodeJS.ReadableStream = isGzip
    ? fileStream.pipe(zlib.createGunzip({ chunkSize: 256 * 1024 }))
    : fileStream;

  const decoder = new StringDecoder('utf8');
  let chunksSinceYield = 0;

  try {
    for await (const chunk of xmlStream) {
      if (parseError) {
        throw parseError;
      }
      const text = Buffer.isBuffer(chunk) ? decoder.write(chunk) : String(chunk);
      if (text.length > 0) {
        parser.write(text);
      }
      if (parseError) {
        throw parseError;
      }

      chunksSinceYield += 1;
      if (chunksSinceYield >= 8) {
        chunksSinceYield = 0;
        await yieldToEventLoop();
      }
    }

    const tail = decoder.end();
    if (tail.length > 0) {
      parser.write(tail);
    }
    parser.close();

    if (parseError) {
      throw parseError;
    }
  } finally {
    fileStream.destroy();
  }

  emitParseProgress(true);

  return {
    schemaVersion: SAVE_SUMMARY_SCHEMA_VERSION,
    saveKey: options.saveKey,
    analyzedAt: new Date().toISOString(),
    source: {
      sourceFileName: fileName,
      sourceSize: stat.size,
      sourceMtimeMs: Math.round(stat.mtimeMs),
    },
    metadata,
    sectors,
    relations,
  };
}
