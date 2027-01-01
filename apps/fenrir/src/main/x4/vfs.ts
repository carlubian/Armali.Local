import fs from 'node:fs/promises';
import path from 'node:path';
import type { Document } from '@xmldom/xmldom';
import type {
  X4ExtensionInfo,
  X4VfsSummary,
  X4VfsWarning,
} from '../../shared/vfs.js';
import { DatHandlePool, readCatFile, type CatEntry } from './cat-reader.js';
import { discoverExtensions } from './extensions.js';
import { normalizeVirtualPath, parseCatalogSequence } from './paths.js';
import {
  applyXmlDiff,
  isXmlDiffDocument,
  parseXml,
  serializeXml,
} from './xml-diff.js';

export type VfsLayerKind = 'base' | 'subst' | 'ext';

export interface VfsSource {
  storage: 'cat' | 'loose';
  layerKind: VfsLayerKind;
  sourceLabel: string;
  extensionId?: string;
  catEntry?: CatEntry;
  fsPath?: string;
}

export interface ReadXmlResult {
  document: Document;
  warnings: X4VfsWarning[];
}

export interface XmlLayerDocument {
  sourceLabel: string;
  layerKind: VfsLayerKind;
  extensionId?: string;
  document: Document;
  isDiff: boolean;
}

export interface CreateX4VfsOptions {
  x4InstallPath: string;
  x4UserDataPath?: string | null;
}

const IGNORED_BASE_DIRS = new Set(['extensions', '.git', 'node_modules']);
const IGNORED_ROOT_EXTENSIONS = new Set(['.cat', '.dat', '.exe', '.dll', '.sig', '.log', '.pdb']);

async function listSortedCatalogs(
  dirPath: string,
  prefix: '' | 'subst_' | 'ext_',
): Promise<Array<{ seq: number; fileName: string; fullPath: string }>> {
  let entries;
  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true });
  } catch {
    return [];
  }

  const catalogs: Array<{ seq: number; fileName: string; fullPath: string }> = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const seq = parseCatalogSequence(entry.name, prefix);
    if (seq === null) continue;
    catalogs.push({
      seq,
      fileName: entry.name,
      fullPath: path.join(dirPath, entry.name),
    });
  }

  catalogs.sort((a, b) => a.seq - b.seq || a.fileName.localeCompare(b.fileName));
  return catalogs;
}

async function collectLooseFiles(
  rootDir: string,
  options: {
    skipTopDirs?: Set<string>;
    skipRootFileNames?: Set<string>;
    skipRootExtensions?: Set<string>;
  } = {},
): Promise<Array<{ virtualPath: string; fsPath: string }>> {
  const results: Array<{ virtualPath: string; fsPath: string }> = [];

  async function walk(currentDir: string, relPrefix: string, depth: number): Promise<void> {
    let entries;
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      const lowerName = entry.name.toLowerCase();

      if (entry.isDirectory()) {
        if (depth === 0 && options.skipTopDirs?.has(lowerName)) {
          continue;
        }
        const nextRel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
        await walk(fullPath, nextRel, depth + 1);
      } else if (entry.isFile()) {
        if (depth === 0) {
          if (options.skipRootFileNames?.has(lowerName)) continue;
          const ext = path.extname(lowerName);
          if (options.skipRootExtensions?.has(ext)) continue;
        }
        const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
        results.push({
          virtualPath: normalizeVirtualPath(relPath),
          fsPath: fullPath,
        });
      }
    }
  }

  await walk(rootDir, '', 0);
  return results;
}

export class X4VirtualFileSystem {
  private readonly layersByPath: Map<string, VfsSource[]>;
  private readonly pool = new DatHandlePool();
  private readonly summary: X4VfsSummary;

  constructor(layersByPath: Map<string, VfsSource[]>, summary: X4VfsSummary) {
    this.layersByPath = layersByPath;
    this.summary = summary;
  }

  getSummary(): X4VfsSummary {
    return this.summary;
  }

  hasFile(virtualPath: string): boolean {
    return this.layersByPath.has(normalizeVirtualPath(virtualPath));
  }

  listFiles(prefix?: string): string[] {
    const normalizedPrefix = prefix ? normalizeVirtualPath(prefix) : '';
    const result: string[] = [];
    for (const key of this.layersByPath.keys()) {
      if (!normalizedPrefix || key.startsWith(normalizedPrefix)) {
        result.push(key);
      }
    }
    result.sort();
    return result;
  }

  getSources(virtualPath: string): readonly VfsSource[] {
    return this.layersByPath.get(normalizeVirtualPath(virtualPath)) ?? [];
  }

  private async readSourceBuffer(source: VfsSource): Promise<Buffer> {
    if (source.storage === 'cat' && source.catEntry) {
      return this.pool.readEntry(source.catEntry);
    }
    if (source.storage === 'loose' && source.fsPath) {
      return fs.readFile(source.fsPath);
    }
    throw new Error(`Invalid VfsSource for ${source.sourceLabel}`);
  }

  /**
   * Reads raw bytes from the highest-priority source for `virtualPath`.
   * For XML files with `<diff>` patches, prefer `readXml()` or `readText()`.
   */
  async readBuffer(virtualPath: string): Promise<Buffer | null> {
    const sources = this.getSources(virtualPath);
    if (sources.length === 0) return null;
    const top = sources[sources.length - 1]!;
    return this.readSourceBuffer(top);
  }

  /**
   * Resolves an XML file across all VFS layers (`base`, `subst_##`, `ext_##`, loose files)
   * and applies RFC 5261 `<diff>` patches in load order.
   */
  async readXml(virtualPath: string): Promise<ReadXmlResult | null> {
    const normalized = normalizeVirtualPath(virtualPath);
    const sources = this.layersByPath.get(normalized);
    if (!sources || sources.length === 0) {
      return null;
    }

    const warnings: X4VfsWarning[] = [];
    let currentDoc: Document | null = null;

    for (const source of sources) {
      const buf = await this.readSourceBuffer(source);
      const xmlText = buf.toString('utf8');
      const { document: parsedDoc, errors } = parseXml(xmlText);

      if (errors.length > 0) {
        warnings.push({
          code: 'XML_PARSE_WARNING',
          message: `Errores al parsear XML en ${source.sourceLabel}: ${errors[0]}`,
          source: source.sourceLabel,
          targetPath: normalized,
        });
      }

      if (source.layerKind === 'base' || source.layerKind === 'subst') {
        currentDoc = parsedDoc;
        continue;
      }

      // Extension layer (`ext_##` or loose file)
      if (isXmlDiffDocument(parsedDoc)) {
        if (!currentDoc) {
          warnings.push({
            code: 'DIFF_TARGET_NOT_FOUND',
            message: `El parche <diff> de ${source.sourceLabel} apunta a "${normalized}", pero no existe documento base.`,
            source: source.sourceLabel,
            targetPath: normalized,
          });
          continue;
        }
        const diffResult = applyXmlDiff(currentDoc, parsedDoc, {
          source: source.sourceLabel,
          targetPath: normalized,
        });
        warnings.push(...diffResult.warnings);
      } else if (
        currentDoc?.documentElement &&
        parsedDoc.documentElement &&
        currentDoc.documentElement.tagName.toLowerCase() ===
          parsedDoc.documentElement.tagName.toLowerCase()
      ) {
        // In X4, non-diff XML files in `ext_##` / extension folders (such as official DLC
        // `libraries/mapdefaults.xml` or `libraries/region_definitions.xml`) are additive
        // rather than replacing the base document (only `subst_##` replaces).
        const targetRoot = currentDoc.documentElement;
        const sourceChildren = parsedDoc.documentElement.childNodes;
        for (let i = 0; i < sourceChildren.length; i++) {
          const child = sourceChildren.item(i);
          if (!child) continue;
          targetRoot.appendChild(currentDoc.importNode(child, true));
        }
      } else {
        currentDoc = parsedDoc;
      }
    }

    if (!currentDoc) {
      return null;
    }

    return { document: currentDoc, warnings };
  }

  /**
   * Reads a file as UTF-8 text. If the file is `.xml` and has multiple layers,
   * resolves `<diff>` patches before serializing back to XML text.
   */
  async readText(virtualPath: string): Promise<string | null> {
    const normalized = normalizeVirtualPath(virtualPath);
    const sources = this.layersByPath.get(normalized);
    if (!sources || sources.length === 0) return null;

    if (normalized.endsWith('.xml') && sources.length > 1) {
      const resolved = await this.readXml(normalized);
      return resolved ? serializeXml(resolved.document) : null;
    }

    const buf = await this.readSourceBuffer(sources[sources.length - 1]!);
    return buf.toString('utf8');
  }

  /**
   * Reads every XML layer contributing to `virtualPath` in load order without merging them.
   * Useful for additive X4 files such as `t/0001-l044.xml` or `index/macros.xml`.
   */
  async readAllXmlLayers(virtualPath: string): Promise<XmlLayerDocument[]> {
    const normalized = normalizeVirtualPath(virtualPath);
    const sources = this.layersByPath.get(normalized);
    if (!sources || sources.length === 0) return [];

    const results: XmlLayerDocument[] = [];
    for (const source of sources) {
      const buf = await this.readSourceBuffer(source);
      const { document } = parseXml(buf.toString('utf8'));
      results.push({
        sourceLabel: source.sourceLabel,
        layerKind: source.layerKind,
        extensionId: source.extensionId,
        document,
        isDiff: isXmlDiffDocument(document),
      });
    }
    return results;
  }

  async close(): Promise<void> {
    await this.pool.close();
  }
}

function appendLayer(
  layersByPath: Map<string, VfsSource[]>,
  virtualPath: string,
  source: VfsSource,
  replaceSameLayer: boolean,
): void {
  const existing = layersByPath.get(virtualPath);
  if (!existing) {
    layersByPath.set(virtualPath, [source]);
    return;
  }

  if (replaceSameLayer) {
    const last = existing[existing.length - 1];
    if (
      last &&
      last.layerKind === source.layerKind &&
      last.extensionId === source.extensionId
    ) {
      existing[existing.length - 1] = source;
      return;
    }
  }

  existing.push(source);
}

/**
 * Builds an in-memory `X4VirtualFileSystem` by indexing:
 * 1. Base catalogs (`01.cat`..`NN.cat`) + loose files in `<x4InstallPath>`
 * 2. Enabled extensions sorted topologically by dependencies, each applying:
 *    - `subst_##.cat` (full replacement)
 *    - `ext_##.cat` (new files or `<diff>` patches)
 *    - loose files inside the extension folder
 */
export async function createX4VirtualFileSystem(
  options: CreateX4VfsOptions,
): Promise<X4VirtualFileSystem> {
  const installPath = path.resolve(options.x4InstallPath);
  const userDataPath = options.x4UserDataPath ? path.resolve(options.x4UserDataPath) : null;

  const layersByPath = new Map<string, VfsSource[]>();
  const warnings: X4VfsWarning[] = [];

  // 1. Base catalogs (01.cat..NN.cat)
  const baseCatalogs = await listSortedCatalogs(installPath, '');
  for (const cat of baseCatalogs) {
    try {
      const entries = await readCatFile(cat.fullPath, `base:${cat.fileName}`);
      for (const entry of entries) {
        appendLayer(
          layersByPath,
          entry.virtualPath,
          {
            storage: 'cat',
            layerKind: 'base',
            sourceLabel: entry.source,
            catEntry: entry,
          },
          true,
        );
      }
    } catch (error) {
      warnings.push({
        code: 'CAT_READ_ERROR',
        message: `No se pudo leer el catálogo base ${cat.fileName}: ${error instanceof Error ? error.message : String(error)}`,
        source: cat.fileName,
      });
    }
  }

  // 2. Base loose files (excluding extensions/ and root binaries/catalogs)
  const baseLooseFiles = await collectLooseFiles(installPath, {
    skipTopDirs: IGNORED_BASE_DIRS,
    skipRootExtensions: IGNORED_ROOT_EXTENSIONS,
  });
  for (const file of baseLooseFiles) {
    appendLayer(
      layersByPath,
      file.virtualPath,
      {
        storage: 'loose',
        layerKind: 'base',
        sourceLabel: `base:loose:${file.virtualPath}`,
        fsPath: file.fsPath,
      },
      true,
    );
  }

  // 3. Discover and sort enabled extensions
  const discovered = await discoverExtensions(installPath, userDataPath);
  warnings.push(...discovered.warnings);

  const enabledExtensions: X4ExtensionInfo[] = [];

  for (const ext of discovered.enabled) {
    const substCatalogs = await listSortedCatalogs(ext.dirPath, 'subst_');
    const extCatalogs = await listSortedCatalogs(ext.dirPath, 'ext_');
    const extLooseFiles = await collectLooseFiles(ext.dirPath, {
      skipRootFileNames: new Set(['content.xml']),
      skipRootExtensions: new Set(['.cat', '.dat']),
    });

    // 3a. subst_##.cat (full replacements at VFS root)
    for (const cat of substCatalogs) {
      try {
        const entries = await readCatFile(cat.fullPath, `${ext.id}:${cat.fileName}`);
        for (const entry of entries) {
          appendLayer(
            layersByPath,
            entry.virtualPath,
            {
              storage: 'cat',
              layerKind: 'subst',
              extensionId: ext.id,
              sourceLabel: entry.source,
              catEntry: entry,
            },
            true,
          );
        }
      } catch (error) {
        warnings.push({
          code: 'CAT_READ_ERROR',
          message: `No se pudo leer ${cat.fileName} en extensión ${ext.id}: ${error instanceof Error ? error.message : String(error)}`,
          source: `${ext.id}:${cat.fileName}`,
        });
      }
    }

    // Helper to register extension files both at relative virtualPath and under extensions/<dirName>/...
    const registerExtensionSource = (virtualPath: string, source: VfsSource): void => {
      appendLayer(layersByPath, virtualPath, source, true);

      if (!virtualPath.startsWith('extensions/')) {
        const byDir = normalizeVirtualPath(`extensions/${ext.dirName}/${virtualPath}`);
        appendLayer(layersByPath, byDir, source, true);

        const normalizedExtId = normalizeVirtualPath(ext.id);
        const normalizedDirName = normalizeVirtualPath(ext.dirName);
        if (normalizedExtId && normalizedExtId !== normalizedDirName) {
          const byId = normalizeVirtualPath(`extensions/${ext.id}/${virtualPath}`);
          appendLayer(layersByPath, byId, source, true);
        }
      }
    };

    // 3b. ext_##.cat
    for (const cat of extCatalogs) {
      try {
        const entries = await readCatFile(cat.fullPath, `${ext.id}:${cat.fileName}`);
        for (const entry of entries) {
          registerExtensionSource(entry.virtualPath, {
            storage: 'cat',
            layerKind: 'ext',
            extensionId: ext.id,
            sourceLabel: entry.source,
            catEntry: entry,
          });
        }
      } catch (error) {
        warnings.push({
          code: 'CAT_READ_ERROR',
          message: `No se pudo leer ${cat.fileName} en extensión ${ext.id}: ${error instanceof Error ? error.message : String(error)}`,
          source: `${ext.id}:${cat.fileName}`,
        });
      }
    }

    // 3c. Loose files inside extension folder (override ext_##.cat within same extension)
    for (const file of extLooseFiles) {
      registerExtensionSource(file.virtualPath, {
        storage: 'loose',
        layerKind: 'ext',
        extensionId: ext.id,
        sourceLabel: `${ext.id}:loose:${file.virtualPath}`,
        fsPath: file.fsPath,
      });
    }

    enabledExtensions.push({
      ...ext,
      substCatalogCount: substCatalogs.length,
      extCatalogCount: extCatalogs.length,
      looseFileCount: extLooseFiles.length,
    });
  }

  const summary: X4VfsSummary = {
    x4InstallPath: installPath,
    x4UserDataPath: userDataPath,
    baseCatalogCount: baseCatalogs.length,
    baseLooseFileCount: baseLooseFiles.length,
    totalEntries: layersByPath.size,
    enabledExtensions,
    disabledExtensions: discovered.disabled,
    warnings,
    scannedAt: new Date().toISOString(),
  };

  return new X4VirtualFileSystem(layersByPath, summary);
}
