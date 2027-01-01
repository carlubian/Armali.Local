import fs from 'node:fs/promises';
import path from 'node:path';
import { normalizeVirtualPath } from './paths.js';

export interface CatEntry {
  virtualPath: string;
  rawPath: string;
  datPath: string;
  offset: number;
  size: number;
  timestamp: number;
  md5: string;
  source: string;
}

const CAT_LINE_REGEX = /^(.+?)\s+(\d+)\s+(-?\d+)\s+([0-9a-fA-F]+)$/;

/**
 * Parses the text content of an X4 `.cat` catalog file.
 * Each line has the format: `<relativePath> <sizeBytes> <timestamp> <md5>`.
 * Parsing from the right ensures paths containing spaces are handled accurately.
 */
export function parseCatContent(content: string, datPath: string, source: string): CatEntry[] {
  const entries: CatEntry[] = [];
  const lines = content.split(/\r?\n/);
  let offset = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const match = CAT_LINE_REGEX.exec(line);
    if (!match) continue;

    const rawPath = match[1]!;
    const size = Number.parseInt(match[2]!, 10);
    const timestamp = Number.parseInt(match[3]!, 10);
    const md5 = match[4]!;

    if (!Number.isFinite(size) || size < 0) continue;

    entries.push({
      virtualPath: normalizeVirtualPath(rawPath),
      rawPath,
      datPath,
      offset,
      size,
      timestamp: Number.isFinite(timestamp) ? timestamp : 0,
      md5,
      source,
    });

    offset += size;
  }

  return entries;
}

/**
 * Reads and parses a `.cat` file from disk, pairing it with its sibling `.dat` file.
 */
export async function readCatFile(catPath: string, source?: string): Promise<CatEntry[]> {
  const resolvedCatPath = path.resolve(catPath);
  const datPath = resolvedCatPath.replace(/\.cat$/i, '.dat');
  const content = await fs.readFile(resolvedCatPath, 'utf8');
  return parseCatContent(content, datPath, source ?? path.basename(resolvedCatPath));
}

/**
 * Reads an exact byte range from an open FileHandle.
 */
async function readExactRange(
  handle: fs.FileHandle,
  offset: number,
  size: number,
): Promise<Buffer> {
  if (size === 0) {
    return Buffer.alloc(0);
  }

  const buffer = Buffer.allocUnsafe(size);
  let totalRead = 0;

  while (totalRead < size) {
    const { bytesRead } = await handle.read(
      buffer,
      totalRead,
      size - totalRead,
      offset + totalRead,
    );
    if (bytesRead === 0) {
      throw new Error(
        `Unexpected EOF while reading .dat range (expected ${size} bytes at offset ${offset}, got ${totalRead})`,
      );
    }
    totalRead += bytesRead;
  }

  return buffer;
}

/**
 * Reads a single entry's bytes directly from its `.dat` file without extracting to disk.
 */
export async function readCatEntryBuffer(entry: CatEntry): Promise<Buffer> {
  if (entry.size === 0) {
    return Buffer.alloc(0);
  }

  const handle = await fs.open(entry.datPath, 'r');
  try {
    return await readExactRange(handle, entry.offset, entry.size);
  } finally {
    await handle.close();
  }
}

/**
 * Pool of open `.dat` file handles to avoid reopening the same archive repeatedly
 * during multi-file indexing sessions.
 */
export class DatHandlePool {
  private readonly handles = new Map<string, Promise<fs.FileHandle>>();

  async readEntry(entry: CatEntry): Promise<Buffer> {
    if (entry.size === 0) {
      return Buffer.alloc(0);
    }

    let handlePromise = this.handles.get(entry.datPath);
    if (!handlePromise) {
      handlePromise = fs.open(entry.datPath, 'r');
      this.handles.set(entry.datPath, handlePromise);
    }

    try {
      const handle = await handlePromise;
      return await readExactRange(handle, entry.offset, entry.size);
    } catch (error) {
      // If opening failed, remove rejected promise from pool
      if (this.handles.get(entry.datPath) === handlePromise) {
        this.handles.delete(entry.datPath);
      }
      throw error;
    }
  }

  async close(): Promise<void> {
    const pending = Array.from(this.handles.values());
    this.handles.clear();

    await Promise.allSettled(
      pending.map(async (handlePromise) => {
        const handle = await handlePromise;
        await handle.close();
      }),
    );
  }
}
