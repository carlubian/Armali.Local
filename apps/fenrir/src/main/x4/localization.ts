import type { Document } from '@xmldom/xmldom';
import type { X4VfsWarning } from '../../shared/vfs.js';
import type { X4VirtualFileSystem } from './vfs.js';
import { applyXmlDiff } from './xml-diff.js';
import { getAllElementsByTag, getAttr } from './xml-utils.js';

const TOKEN_REGEX = /\{\s*(\d+)\s*,\s*(\d+)\s*\}/g;
const MAX_RESOLUTION_DEPTH = 16;

function stripCommentsPreservingEscapes(text: string): string {
  let result = '';
  let depth = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;

    if (ch === '\\' && i + 1 < text.length) {
      const next = text[i + 1]!;
      if (next === '(' || next === ')') {
        if (depth === 0) {
          result += `\\${next}`;
        }
        i++;
        continue;
      }
    }

    if (ch === '(') {
      depth++;
      continue;
    }

    if (ch === ')') {
      if (depth > 0) {
        depth--;
      } else {
        result += ch;
      }
      continue;
    }

    if (depth === 0) {
      result += ch;
    }
  }

  return result;
}

function unescapeParentheses(text: string): string {
  return text.replace(/\\([()])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}

/**
 * Removes unescaped Egosoft parenthetical comments `(...)` while preserving
 * escaped parentheses `\(` and `\)` as literal `(` and `)`.
 */
export function stripEgosoftComments(text: string): string {
  return unescapeParentheses(stripCommentsPreservingEscapes(text));
}

export class X4Localization {
  private readonly pages: Map<string, Map<string, string>>;

  constructor(pages: Map<string, Map<string, string>>) {
    this.pages = pages;
  }

  getRaw(pageId: string, textId: string): string | null {
    return this.pages.get(pageId)?.get(textId) ?? null;
  }

  hasEntry(pageId: string, textId: string): boolean {
    return this.pages.get(pageId)?.has(textId) ?? false;
  }

  getEntryCount(): number {
    let total = 0;
    for (const page of this.pages.values()) {
      total += page.size;
    }
    return total;
  }

  /**
   * Resolves a raw X4 localized string (which may contain `{pageId,tId}` tokens
   * and Egosoft `(...)` comments) into clean English text.
   */
  resolve(input: string | null | undefined, fallback = ''): string {
    if (!input) return fallback;
    const strippedInput = stripCommentsPreservingEscapes(input);
    const resolved = this.resolveInternal(strippedInput, 0, new Set());
    const cleaned = unescapeParentheses(resolved);
    return cleaned || fallback;
  }

  private resolveInternal(input: string, depth: number, visiting: Set<string>): string {
    if (depth >= MAX_RESOLUTION_DEPTH || !input.includes('{')) {
      return input;
    }

    return input.replace(TOKEN_REGEX, (fullMatch, pageId: string, textId: string) => {
      const key = `${pageId}:${textId}`;
      if (visiting.has(key)) {
        return fullMatch;
      }

      const raw = this.getRaw(pageId, textId);
      if (raw === null) {
        return fullMatch;
      }

      const nextVisiting = new Set(visiting);
      nextVisiting.add(key);
      const cleanedRaw = stripCommentsPreservingEscapes(raw);
      return this.resolveInternal(cleanedRaw, depth + 1, nextVisiting);
    });
  }
}

function ingestLanguageDocument(doc: Document, pages: Map<string, Map<string, string>>): void {
  const pageElements = getAllElementsByTag(doc, 'page');
  for (const pageEl of pageElements) {
    const pageId = getAttr(pageEl, 'id')?.trim();
    if (!pageId) continue;

    let pageMap = pages.get(pageId);
    if (!pageMap) {
      pageMap = new Map<string, string>();
      pages.set(pageId, pageMap);
    }

    const tElements = getAllElementsByTag(pageEl, 't');
    for (const tEl of tElements) {
      const tId = getAttr(tEl, 'id')?.trim();
      if (!tId) continue;
      pageMap.set(tId, tEl.textContent ?? '');
    }
  }
}

async function loadLanguageFile(
  vfs: X4VirtualFileSystem,
  virtualPath: string,
  pages: Map<string, Map<string, string>>,
  warnings: X4VfsWarning[],
): Promise<void> {
  const layers = await vfs.readAllXmlLayers(virtualPath);
  if (layers.length === 0) return;

  let currentDoc: Document | null = null;

  for (const layer of layers) {
    if (layer.isDiff) {
      if (!currentDoc) {
        warnings.push({
          code: 'LOC_DIFF_NO_BASE',
          message: `Parche <diff> de localización en ${layer.sourceLabel} sin documento base para ${virtualPath}.`,
          source: layer.sourceLabel,
          targetPath: virtualPath,
        });
        continue;
      }
      const result = applyXmlDiff(currentDoc, layer.document, {
        source: layer.sourceLabel,
        targetPath: virtualPath,
      });
      warnings.push(...result.warnings);
      ingestLanguageDocument(currentDoc, pages);
    } else {
      if (layer.layerKind === 'base' || layer.layerKind === 'subst' || !currentDoc) {
        currentDoc = layer.document;
      }
      ingestLanguageDocument(layer.document, pages);
    }
  }
}

/**
 * Loads English localization from the VFS:
 * 1. `t/0001.xml` (language-neutral fallback)
 * 2. `t/0001-l044.xml` (English, overriding fallback across base + enabled extensions)
 */
export async function loadX4Localization(
  vfs: X4VirtualFileSystem,
): Promise<{ localization: X4Localization; warnings: X4VfsWarning[] }> {
  const pages = new Map<string, Map<string, string>>();
  const warnings: X4VfsWarning[] = [];

  await loadLanguageFile(vfs, 't/0001.xml', pages, warnings);
  await loadLanguageFile(vfs, 't/0001-l044.xml', pages, warnings);

  return {
    localization: new X4Localization(pages),
    warnings,
  };
}
