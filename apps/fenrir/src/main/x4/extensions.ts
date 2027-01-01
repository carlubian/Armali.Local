import fs from 'node:fs/promises';
import path from 'node:path';
import type { Element } from '@xmldom/xmldom';
import type {
  X4ExtensionDependency,
  X4ExtensionInfo,
  X4VfsWarning,
} from '../../shared/vfs.js';
import { parseXml } from './xml-diff.js';

const ELEMENT_NODE = 1;

function parseBooleanAttr(value: string | null | undefined, defaultValue: boolean): boolean {
  if (value === null || value === undefined || value.trim() === '') {
    return defaultValue;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') {
    return true;
  }
  if (normalized === 'false' || normalized === '0' || normalized === 'no') {
    return false;
  }
  return defaultValue;
}

export interface ParsedExtensionManifest {
  id: string;
  name: string;
  version: string | null;
  defaultEnabled: boolean;
  isOfficialDlc: boolean;
  dependencies: X4ExtensionDependency[];
}

/**
 * Parses an extension's `content.xml` manifest.
 */
export function parseExtensionContentXml(
  xmlText: string,
  dirName: string,
): ParsedExtensionManifest {
  const { document } = parseXml(xmlText);
  const root = document.documentElement;

  const id = root?.getAttribute('id')?.trim() || dirName;
  const name = root?.getAttribute('name')?.trim() || id;
  const version = root?.getAttribute('version')?.trim() || null;
  const defaultEnabled = parseBooleanAttr(root?.getAttribute('enabled'), true);

  const dependencies: X4ExtensionDependency[] = [];
  if (root) {
    for (let child = root.firstChild; child !== null; child = child.nextSibling) {
      if (child.nodeType !== ELEMENT_NODE) continue;
      const el = child as Element;
      if (el.tagName.toLowerCase() !== 'dependency') continue;

      const depId = el.getAttribute('id')?.trim() || undefined;
      const depVersion = el.getAttribute('version')?.trim() || undefined;
      const depName = el.getAttribute('name')?.trim() || undefined;
      const optional = parseBooleanAttr(el.getAttribute('optional'), false);

      dependencies.push({
        id: depId,
        version: depVersion,
        optional,
        name: depName,
      });
    }
  }

  return {
    id,
    name,
    version,
    defaultEnabled,
    isOfficialDlc: id.toLowerCase().startsWith('ego_dlc_'),
    dependencies,
  };
}

/**
 * Parses `<x4UserDataPath>/content.xml` and returns a map of `lowercaseExtensionId -> enabled`.
 * X4 writes `<extension id="..." enabled="true|false"/>` children inside `<content>`.
 */
export function parseUserContentXml(xmlText: string): Map<string, boolean> {
  const overrides = new Map<string, boolean>();
  const { document } = parseXml(xmlText);
  const root = document.documentElement;
  if (!root) return overrides;

  for (let child = root.firstChild; child !== null; child = child.nextSibling) {
    if (child.nodeType !== ELEMENT_NODE) continue;
    const el = child as Element;
    const tag = el.tagName.toLowerCase();
    if (tag !== 'extension' && tag !== 'content') continue;

    const id = el.getAttribute('id')?.trim();
    if (!id) continue;

    const enabledAttr = el.getAttribute('enabled');
    if (enabledAttr !== null && enabledAttr !== '') {
      overrides.set(id.toLowerCase(), parseBooleanAttr(enabledAttr, true));
    }
  }

  return overrides;
}

function compareExtensionsForPriority(a: X4ExtensionInfo, b: X4ExtensionInfo): number {
  if (a.isOfficialDlc !== b.isOfficialDlc) {
    return a.isOfficialDlc ? -1 : 1;
  }
  const idCmp = a.id.toLowerCase().localeCompare(b.id.toLowerCase());
  if (idCmp !== 0) return idCmp;
  return a.dirName.toLowerCase().localeCompare(b.dirName.toLowerCase());
}

/**
 * Topologically sorts enabled extensions so dependencies load before dependents.
 * Official DLCs (`ego_dlc_*`) are prioritized ahead of community mods, with
 * deterministic alphabetical tie-breaking.
 */
export function sortExtensionsByDependencies(extensions: X4ExtensionInfo[]): {
  sorted: X4ExtensionInfo[];
  warnings: X4VfsWarning[];
} {
  const warnings: X4VfsWarning[] = [];
  const byId = new Map<string, X4ExtensionInfo>();
  for (const ext of extensions) {
    const key = ext.id.toLowerCase();
    if (byId.has(key)) {
      warnings.push({
        code: 'DUPLICATE_EXTENSION_ID',
        message: `ID de extensión duplicado "${ext.id}" en carpeta "${ext.dirName}".`,
        source: ext.dirName,
      });
      continue;
    }
    byId.set(key, ext);
  }

  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();

  for (const key of byId.keys()) {
    inDegree.set(key, 0);
    dependents.set(key, []);
  }

  for (const [extKey, ext] of byId.entries()) {
    const seenDeps = new Set<string>();
    for (const dep of ext.dependencies) {
      // Base game version requirement (e.g. <dependency version="700"/>) has no id
      if (!dep.id) continue;

      const depKey = dep.id.toLowerCase();
      if (depKey === extKey || seenDeps.has(depKey)) continue;
      seenDeps.add(depKey);

      if (!byId.has(depKey)) {
        if (!dep.optional) {
          warnings.push({
            code: 'MISSING_DEPENDENCY',
            message: `La extensión "${ext.name}" (${ext.id}) requiere "${dep.id}", pero no está instalada o habilitada.`,
            source: ext.id,
          });
        }
        continue;
      }

      dependents.get(depKey)!.push(extKey);
      inDegree.set(extKey, (inDegree.get(extKey) ?? 0) + 1);
    }
  }

  const ready: X4ExtensionInfo[] = [];
  for (const [key, deg] of inDegree.entries()) {
    if (deg === 0) {
      ready.push(byId.get(key)!);
    }
  }
  ready.sort(compareExtensionsForPriority);

  const sorted: X4ExtensionInfo[] = [];
  while (ready.length > 0) {
    const current = ready.shift()!;
    sorted.push(current);

    const currentKey = current.id.toLowerCase();
    for (const depntKey of dependents.get(currentKey) ?? []) {
      const nextDeg = (inDegree.get(depntKey) ?? 1) - 1;
      inDegree.set(depntKey, nextDeg);
      if (nextDeg === 0) {
        ready.push(byId.get(depntKey)!);
        ready.sort(compareExtensionsForPriority);
      }
    }
  }

  if (sorted.length < byId.size) {
    const placed = new Set(sorted.map((e) => e.id.toLowerCase()));
    const remaining = Array.from(byId.values())
      .filter((e) => !placed.has(e.id.toLowerCase()))
      .sort(compareExtensionsForPriority);

    warnings.push({
      code: 'DEPENDENCY_CYCLE',
      message: `Se detectó un ciclo de dependencias entre extensiones: ${remaining.map((e) => e.id).join(', ')}.`,
    });
    sorted.push(...remaining);
  }

  return { sorted, warnings };
}

export interface DiscoverExtensionsResult {
  enabled: X4ExtensionInfo[];
  disabled: X4ExtensionInfo[];
  warnings: X4VfsWarning[];
}

/**
 * Discovers installed extensions under `<x4InstallPath>/extensions/*`, merges their enabled
 * state with `<x4UserDataPath>/content.xml`, and topologically sorts the enabled extensions.
 */
export async function discoverExtensions(
  x4InstallPath: string,
  x4UserDataPath: string | null,
): Promise<DiscoverExtensionsResult> {
  const warnings: X4VfsWarning[] = [];
  const extensionsRoot = path.join(x4InstallPath, 'extensions');

  let userOverrides = new Map<string, boolean>();
  if (x4UserDataPath) {
    const userContentPath = path.join(x4UserDataPath, 'content.xml');
    try {
      const userXml = await fs.readFile(userContentPath, 'utf8');
      userOverrides = parseUserContentXml(userXml);
    } catch {
      // Missing user content.xml is valid (e.g., fresh install or custom setup)
    }
  }

  let dirEntries;
  try {
    dirEntries = await fs.readdir(extensionsRoot, { withFileTypes: true });
  } catch {
    return { enabled: [], disabled: [], warnings };
  }

  const enabledRaw: X4ExtensionInfo[] = [];
  const disabled: X4ExtensionInfo[] = [];

  for (const entry of dirEntries) {
    if (!entry.isDirectory()) continue;

    const dirPath = path.join(extensionsRoot, entry.name);
    const contentXmlPath = path.join(dirPath, 'content.xml');

    let xmlText: string;
    try {
      xmlText = await fs.readFile(contentXmlPath, 'utf8');
    } catch {
      // Subfolder without content.xml is not a valid X4 extension
      continue;
    }

    const manifest = parseExtensionContentXml(xmlText, entry.name);
    const override = userOverrides.get(manifest.id.toLowerCase());
    const enabled = override !== undefined ? override : manifest.defaultEnabled;

    const info: X4ExtensionInfo = {
      id: manifest.id,
      name: manifest.name,
      version: manifest.version,
      dirName: entry.name,
      dirPath,
      defaultEnabled: manifest.defaultEnabled,
      enabled,
      isOfficialDlc: manifest.isOfficialDlc,
      dependencies: manifest.dependencies,
      substCatalogCount: 0,
      extCatalogCount: 0,
      looseFileCount: 0,
    };

    if (enabled) {
      enabledRaw.push(info);
    } else {
      disabled.push(info);
    }
  }

  disabled.sort(compareExtensionsForPriority);
  const { sorted: enabled, warnings: sortWarnings } = sortExtensionsByDependencies(enabledRaw);
  warnings.push(...sortWarnings);

  return { enabled, disabled, warnings };
}
