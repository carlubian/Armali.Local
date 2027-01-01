import type { Document } from '@xmldom/xmldom';
import type { X4VfsWarning } from '../../shared/vfs.js';
import { normalizeVirtualPath } from './paths.js';
import type { X4VirtualFileSystem } from './vfs.js';
import { applyXmlDiff } from './xml-diff.js';
import { getAllElementsByTag, getAttr } from './xml-utils.js';

export const DEFAULT_GALAXY_MACRO = 'xu_ep2_universe_macro';

export interface MacroIndexEntry {
  macroName: string;
  vfsPath: string;
  extensionId?: string;
}

export interface WildcardMacroEntry {
  pattern: string;
  regex: RegExp;
  specificity: number;
  order: number;
  vfsPath: string | null;
  dirPrefix: string;
  extensionId?: string;
}

function compileWildcardPattern(pattern: string): { regex: RegExp; specificity: number } {
  let regexStr = '^';
  let specificity = 0;
  for (const ch of pattern) {
    if (ch === '*') {
      regexStr += '.*';
    } else if (ch === '?') {
      regexStr += '.';
    } else {
      regexStr += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      specificity += 1;
    }
  }
  regexStr += '$';
  return { regex: new RegExp(regexStr, 'i'), specificity };
}

export class X4MacroIndex {
  private readonly entries: Map<string, MacroIndexEntry>;
  private readonly wildcardEntries: WildcardMacroEntry[];
  private readonly hasFile?: (vfsPath: string) => boolean;

  constructor(
    entries: Map<string, MacroIndexEntry>,
    wildcardEntries: WildcardMacroEntry[] = [],
    hasFile?: (vfsPath: string) => boolean,
  ) {
    this.entries = entries;
    // Most specific pattern first; on tie, later load order wins
    this.wildcardEntries = [...wildcardEntries].sort((a, b) => {
      if (b.specificity !== a.specificity) return b.specificity - a.specificity;
      return b.order - a.order;
    });
    this.hasFile = hasFile;
  }

  get(macroName: string): MacroIndexEntry | undefined {
    const key = macroName.trim().toLowerCase();
    const exact = this.entries.get(key);
    if (exact) {
      return exact;
    }

    for (const wc of this.wildcardEntries) {
      if (!wc.regex.test(key)) continue;
      if (wc.vfsPath) {
        return {
          macroName: key,
          vfsPath: wc.vfsPath,
          extensionId: wc.extensionId,
        };
      }
      if (wc.dirPrefix && this.hasFile) {
        const candidate = normalizeVirtualPath(`${wc.dirPrefix}/${key}.xml`);
        if (this.hasFile(candidate)) {
          return {
            macroName: key,
            vfsPath: candidate,
            extensionId: wc.extensionId,
          };
        }
      }
    }

    return undefined;
  }

  getPath(macroName: string): string | null {
    return this.get(macroName)?.vfsPath ?? null;
  }

  size(): number {
    return this.entries.size + this.wildcardEntries.length;
  }

  keys(): string[] {
    return Array.from(this.entries.keys());
  }

  /**
   * Resolves the active galaxy macro name.
   * Prefers `xu_ep2_universe_macro` when present; otherwise falls back to the first
   * macro pointing to a `galaxy.xml` file (supporting total conversions like SWI).
   */
  resolveGalaxyMacro(preferred = DEFAULT_GALAXY_MACRO): string {
    const normalizedPreferred = preferred.trim().toLowerCase();
    if (this.entries.has(normalizedPreferred)) {
      return normalizedPreferred;
    }

    for (const [macroName, entry] of this.entries.entries()) {
      if (entry.vfsPath.endsWith('/galaxy.xml') || entry.vfsPath === 'galaxy.xml') {
        return macroName;
      }
    }

    return normalizedPreferred;
  }
}

function resolveMacroVfsPath(
  rawValue: string,
  vfs: X4VirtualFileSystem,
  extensionId?: string,
): string {
  let normalized = normalizeVirtualPath(rawValue);
  if (!normalized.endsWith('.xml')) {
    normalized = `${normalized}.xml`;
  }

  if (vfs.hasFile(normalized)) {
    return normalized;
  }

  if (extensionId && !normalized.startsWith('extensions/')) {
    const prefixed = normalizeVirtualPath(`extensions/${extensionId}/${normalized}`);
    if (vfs.hasFile(prefixed)) {
      return prefixed;
    }
  }

  return normalized;
}

function ingestMacroDocument(
  doc: Document,
  vfs: X4VirtualFileSystem,
  entries: Map<string, MacroIndexEntry>,
  wildcardEntries: WildcardMacroEntry[],
  orderRef: { value: number },
  extensionId?: string,
): void {
  const entryElements = getAllElementsByTag(doc, 'entry');
  for (const el of entryElements) {
    const name = getAttr(el, 'name')?.trim().toLowerCase();
    const value = getAttr(el, 'value')?.trim();
    if (!name || !value) continue;

    if (name.includes('*') || name.includes('?')) {
      const { regex, specificity } = compileWildcardPattern(name);
      const candidateFile = resolveMacroVfsPath(value, vfs, extensionId);
      const isConcreteFile = vfs.hasFile(candidateFile);
      wildcardEntries.push({
        pattern: name,
        regex,
        specificity,
        order: orderRef.value++,
        vfsPath: isConcreteFile ? candidateFile : null,
        dirPrefix: normalizeVirtualPath(value).replace(/\/+$/, ''),
        extensionId,
      });
      continue;
    }

    entries.set(name, {
      macroName: name,
      vfsPath: resolveMacroVfsPath(value, vfs, extensionId),
      extensionId,
    });
  }
}

/**
 * Loads `index/macros.xml` across base + subst + enabled extensions into a
 * case-insensitive `macroName -> vfsPath` map (including wildcard patterns like `as_CL_*`).
 */
export async function loadX4MacroIndex(
  vfs: X4VirtualFileSystem,
): Promise<{ macroIndex: X4MacroIndex; warnings: X4VfsWarning[] }> {
  const entries = new Map<string, MacroIndexEntry>();
  const wildcardEntries: WildcardMacroEntry[] = [];
  const orderRef = { value: 0 };
  const warnings: X4VfsWarning[] = [];

  const layers = await vfs.readAllXmlLayers('index/macros.xml');
  let currentDoc: Document | null = null;

  for (const layer of layers) {
    if (layer.isDiff) {
      if (!currentDoc) {
        warnings.push({
          code: 'MACROS_DIFF_NO_BASE',
          message: `Parche <diff> de index/macros.xml en ${layer.sourceLabel} sin documento base.`,
          source: layer.sourceLabel,
          targetPath: 'index/macros.xml',
        });
        continue;
      }
      const diffResult = applyXmlDiff(currentDoc, layer.document, {
        source: layer.sourceLabel,
        targetPath: 'index/macros.xml',
      });
      warnings.push(...diffResult.warnings);
      ingestMacroDocument(
        currentDoc,
        vfs,
        entries,
        wildcardEntries,
        orderRef,
        layer.extensionId,
      );
    } else {
      if (layer.layerKind === 'base' || layer.layerKind === 'subst' || !currentDoc) {
        currentDoc = layer.document;
      }
      ingestMacroDocument(
        layer.document,
        vfs,
        entries,
        wildcardEntries,
        orderRef,
        layer.extensionId,
      );
    }
  }

  return {
    macroIndex: new X4MacroIndex(entries, wildcardEntries, (p) => vfs.hasFile(p)),
    warnings,
  };
}
