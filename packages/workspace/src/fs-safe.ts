import fs from 'node:fs/promises';
import path from 'node:path';

const RETRYABLE_CODES = new Set(['EBUSY', 'EPERM', 'EACCES']);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fileExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

export async function ensureDir(dirPath: string): Promise<void> {
  await fs.mkdir(dirPath, { recursive: true });
}

export function resolveWorkspacePath(workspaceRoot: string, ...segments: string[]): string {
  const root = path.resolve(workspaceRoot);
  const resolved = path.resolve(root, ...segments);
  const relative = path.relative(root, resolved);

  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`Path escapes workspace root: ${segments.join('/')}`);
  }

  return resolved;
}

/**
 * Atomic file write with short retry backoff for Windows / OneDrive transient locks (EBUSY / EPERM).
 */
export async function atomicWriteFile(
  filePath: string,
  content: string,
  maxRetries = 4,
): Promise<void> {
  const dir = path.dirname(filePath);
  await ensureDir(dir);

  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpPath, content, 'utf8');

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      await fs.rename(tmpPath, filePath);
      return;
    } catch (error) {
      lastError = error;
      const code = (error as NodeJS.ErrnoException).code;
      if (!code || !RETRYABLE_CODES.has(code) || attempt === maxRetries) {
        break;
      }
      await sleep(60 * (attempt + 1));
    }
  }

  await fs.rm(tmpPath, { force: true }).catch(() => undefined);
  throw lastError;
}

export async function readTextFile(filePath: string): Promise<string> {
  return fs.readFile(filePath, 'utf8');
}
