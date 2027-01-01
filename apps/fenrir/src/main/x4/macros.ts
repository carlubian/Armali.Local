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

export class X4MacroIndex {
  private readonly entries: Map<string, MacroIndexEntry>;

  constructor(entries: Map<string, MacroIndexEntry>) {
    this.entries = entries;
  }

  get(macroName: string): MacroIndexEntry | undefined {
    return this.entries.get(macroName.trim().toLowerCase());
  }

  getPath(macroName: string): string | null {
    return this.get(macroName)?.vfsPath ?? null;
  }

  size(): number {
    return this.entries.size;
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
  extensionId?: string,
): void {
  const entryElements = getAllElementsByTag(doc, 'entry');
  for (const el of entryElements) {
    const name = getAttr(el, 'name')?.trim().toLowerCase();
    const value = getAttr(el, 'value')?.trim();
    if (!name || !value) continue;

    // Wildcard entries like `foo_*` are directory patterns, not concrete macros
    if (name.includes('*')) continue;

    entries.set(name, {
      macroName: name,
      vfsPath: resolveMacroVfsPath(value, vfs, extensionId),
      extensionId,
    });
  }
}

/**
 * Loads `index/macros.xml` across base + subst + enabled extensions into a
 * case-insensitive `macroName -> vfsPath` map.
 */
export async function loadX4MacroIndex(
  vfs: X4VirtualFileSystem,
): Promise<{ macroIndex: X4MacroIndex; warnings: X4VfsWarning[] }> {
  const entries = new Map<string, MacroIndexEntry>();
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
      ingestMacroDocument(currentDoc, vfs, entries, layer.extensionId);
    } else {
      if (layer.layerKind === 'base' || layer.layerKind === 'subst' || !currentDoc) {
        currentDoc = layer.document;
      }
      ingestMacroDocument(layer.document, vfs, entries, layer.extensionId);
    }
  }

  return {
    macroIndex: new X4MacroIndex(entries),
    warnings,
  };
}
