/**
 * Normalizes a virtual path inside X4's VFS:
 * - Converts backslashes to forward slashes
 * - Strips leading "./" and "/"
 * - Collapses duplicate slashes
 * - Lowercases for case-insensitive lookup (matching X4 / Windows behavior)
 */
export function normalizeVirtualPath(rawPath: string): string {
  return rawPath
    .trim()
    .replace(/\\/g, '/')
    .replace(/^(?:\.\/)+/, '')
    .replace(/^\/+/, '')
    .replace(/\/{2,}/g, '/')
    .toLowerCase();
}

/**
 * Matches a catalog filename against a prefix ('' for base `01.cat`, 'subst_' for `subst_01.cat`,
 * 'ext_' for `ext_01.cat`). Explicitly ignores `*_sig.cat` signature catalogs.
 * Returns the numeric sequence index, or null if it does not match.
 */
export function parseCatalogSequence(
  fileName: string,
  prefix: '' | 'subst_' | 'ext_',
): number | null {
  const lower = fileName.toLowerCase();
  if (!lower.endsWith('.cat') || lower.endsWith('_sig.cat')) {
    return null;
  }

  const pattern =
    prefix === ''
      ? /^(\d+)\.cat$/
      : prefix === 'subst_'
        ? /^subst_(\d+)\.cat$/
        : /^ext_(\d+)\.cat$/;

  const match = pattern.exec(lower);
  if (!match || !match[1]) {
    return null;
  }

  return Number.parseInt(match[1], 10);
}
