import fs from 'node:fs/promises';
import path from 'node:path';
import {
  atomicWriteFile,
  ensureDir,
  fileExists,
  readTextFile,
  resolveWorkspacePath,
} from '@armali/workspace';
import {
  CreateProjectDocFileInputSchema,
  CreateProjectDocFolderInputSchema,
  DeleteProjectDocEntryInputSchema,
  ListProjectDocsInputSchema,
  MARKDOWN_EXTENSION,
  PasteProjectDocEntryInputSchema,
  ReadProjectDocInputSchema,
  RenameProjectDocEntryInputSchema,
  WriteProjectDocInputSchema,
  getDocBaseName,
  getParentRelativePath,
  normalizeRelativeDocPath,
  sanitizeDocFolderName,
  sanitizeMarkdownFileName,
  stripMarkdownExtension,
  type CreateDocFileResult,
  type CreateDocFolderResult,
  type DeleteDocEntryResult,
  type DocFileContent,
  type DocTreeNode,
  type PasteDocEntryResult,
  type RenameDocEntryResult,
} from '../../shared/documents.js';
import { PROJECT_DOCS_DIR } from '../../shared/proyectos.js';
import { removePathWithRetry, renamePathWithRetry } from './proyectos-fs.js';

function resolveDocAbsPath(rootDir: string, relativePath: string): string {
  const normalized = normalizeRelativeDocPath(relativePath);
  if (!normalized) {
    return path.resolve(rootDir);
  }
  return resolveWorkspacePath(rootDir, ...normalized.split('/'));
}

function joinRelativeDocPath(parentPath: string, segment: string): string {
  const cleanParent = normalizeRelativeDocPath(parentPath);
  return cleanParent ? `${cleanParent}/${segment}` : segment;
}

function isMarkdownFile(fileName: string): boolean {
  return fileName.toLowerCase().endsWith(MARKDOWN_EXTENSION);
}

/**
 * Recursively lists folders and Markdown files under `rootDir`.
 * Reusable for both `docs/` (Phase 3) and `_agent/` (Phase 5).
 */
export async function listDocTree(rootDir: string): Promise<DocTreeNode[]> {
  if (!(await fileExists(rootDir))) {
    return [];
  }

  async function scan(absDir: string, relPrefix: string): Promise<DocTreeNode[]> {
    const entries = await fs.readdir(absDir, { withFileTypes: true });
    const folders: DocTreeNode[] = [];
    const files: DocTreeNode[] = [];

    for (const entry of entries) {
      // Ignore temporary atomic-write files or hidden OS junk files.
      if (entry.name.endsWith('.tmp') || entry.name === '.DS_Store' || entry.name === 'Thumbs.db') {
        continue;
      }

      const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;

      if (entry.isDirectory()) {
        const children = await scan(path.join(absDir, entry.name), relPath);
        folders.push({
          relativePath: relPath,
          name: entry.name,
          kind: 'folder',
          children,
        });
      } else if (entry.isFile() && isMarkdownFile(entry.name)) {
        files.push({
          relativePath: relPath,
          name: entry.name,
          kind: 'file',
        });
      }
    }

    folders.sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
    files.sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));

    return [...folders, ...files];
  }

  return scan(path.resolve(rootDir), '');
}

export async function readDocFile(rootDir: string, relativePath: string): Promise<DocFileContent> {
  const normalized = normalizeRelativeDocPath(relativePath);
  if (!normalized) {
    throw new Error('Debes indicar la ruta del documento.');
  }

  const absPath = resolveDocAbsPath(rootDir, normalized);
  if (!(await fileExists(absPath))) {
    return {
      relativePath: normalized,
      name: getDocBaseName(normalized),
      content: '',
      updatedAt: null,
      exists: false,
    };
  }

  const stat = await fs.stat(absPath);
  if (!stat.isFile()) {
    throw new Error(`La ruta "${normalized}" no es un archivo.`);
  }

  const content = await readTextFile(absPath);
  return {
    relativePath: normalized,
    name: getDocBaseName(normalized),
    content,
    updatedAt: stat.mtime.toISOString(),
    exists: true,
  };
}

export async function writeDocFile(
  rootDir: string,
  relativePath: string,
  content: string,
): Promise<DocFileContent> {
  const normalized = normalizeRelativeDocPath(relativePath);
  if (!normalized) {
    throw new Error('Debes indicar la ruta del documento.');
  }
  if (!isMarkdownFile(normalized)) {
    throw new Error('Solo se permite guardar archivos Markdown (.md).');
  }

  const absPath = resolveDocAbsPath(rootDir, normalized);
  await atomicWriteFile(absPath, content);
  const stat = await fs.stat(absPath);

  return {
    relativePath: normalized,
    name: getDocBaseName(normalized),
    content,
    updatedAt: stat.mtime.toISOString(),
    exists: true,
  };
}

export async function createDocFile(
  rootDir: string,
  parentPath: string,
  name: string,
  initialContent?: string,
): Promise<CreateDocFileResult> {
  await ensureDir(rootDir);
  const cleanParent = normalizeRelativeDocPath(parentPath);
  const fileName = sanitizeMarkdownFileName(name);
  const targetRelPath = joinRelativeDocPath(cleanParent, fileName);
  const targetAbsPath = resolveDocAbsPath(rootDir, targetRelPath);

  if (await fileExists(targetAbsPath)) {
    throw new Error(`Ya existe un archivo o carpeta con el nombre "${fileName}".`);
  }

  const title = stripMarkdownExtension(fileName);
  const content = initialContent ?? `# ${title}\n\n`;
  const file = await writeDocFile(rootDir, targetRelPath, content);
  const tree = await listDocTree(rootDir);

  return { tree, file };
}

export async function createDocFolder(
  rootDir: string,
  parentPath: string,
  name: string,
): Promise<CreateDocFolderResult> {
  await ensureDir(rootDir);
  const cleanParent = normalizeRelativeDocPath(parentPath);
  const folderName = sanitizeDocFolderName(name);
  const targetRelPath = joinRelativeDocPath(cleanParent, folderName);
  const targetAbsPath = resolveDocAbsPath(rootDir, targetRelPath);

  if (await fileExists(targetAbsPath)) {
    throw new Error(`Ya existe una carpeta o archivo con el nombre "${folderName}".`);
  }

  await ensureDir(targetAbsPath);
  const tree = await listDocTree(rootDir);

  return { tree, relativePath: targetRelPath };
}

export async function renameDocEntry(
  rootDir: string,
  relativePath: string,
  newName: string,
): Promise<RenameDocEntryResult> {
  const oldRelPath = normalizeRelativeDocPath(relativePath);
  if (!oldRelPath) {
    throw new Error('No se puede renombrar la carpeta raíz.');
  }

  const oldAbsPath = resolveDocAbsPath(rootDir, oldRelPath);
  if (!(await fileExists(oldAbsPath))) {
    throw new Error(`No se encontró "${oldRelPath}" en disco.`);
  }

  const stat = await fs.stat(oldAbsPath);
  const kind: 'file' | 'folder' = stat.isDirectory() ? 'folder' : 'file';

  const sanitizedName =
    kind === 'folder' ? sanitizeDocFolderName(newName) : sanitizeMarkdownFileName(newName);
  const parentRel = getParentRelativePath(oldRelPath);
  const newRelPath = joinRelativeDocPath(parentRel, sanitizedName);

  if (newRelPath === oldRelPath) {
    const tree = await listDocTree(rootDir);
    return { tree, oldPath: oldRelPath, newPath: newRelPath, kind };
  }

  const newAbsPath = resolveDocAbsPath(rootDir, newRelPath);
  const isCaseOnlyRename = oldAbsPath.toLowerCase() === newAbsPath.toLowerCase();

  if (!isCaseOnlyRename && (await fileExists(newAbsPath))) {
    throw new Error(`Ya existe "${sanitizedName}" en esta carpeta.`);
  }

  if (isCaseOnlyRename) {
    const tempAbsPath = `${oldAbsPath}.__rename_${Date.now()}`;
    await renamePathWithRetry(oldAbsPath, tempAbsPath);
    await renamePathWithRetry(tempAbsPath, newAbsPath);
  } else {
    await renamePathWithRetry(oldAbsPath, newAbsPath);
  }

  const tree = await listDocTree(rootDir);
  return { tree, oldPath: oldRelPath, newPath: newRelPath, kind };
}

export async function deleteDocEntry(
  rootDir: string,
  relativePath: string,
): Promise<DeleteDocEntryResult> {
  const targetRelPath = normalizeRelativeDocPath(relativePath);
  if (!targetRelPath) {
    throw new Error('No se puede eliminar la carpeta raíz.');
  }

  const targetAbsPath = resolveDocAbsPath(rootDir, targetRelPath);
  if (!(await fileExists(targetAbsPath))) {
    const tree = await listDocTree(rootDir);
    return { tree, deletedPath: targetRelPath };
  }

  await removePathWithRetry(targetAbsPath);
  const tree = await listDocTree(rootDir);
  return { tree, deletedPath: targetRelPath };
}

async function resolveUniqueCopyName(
  rootDir: string,
  targetFolderPath: string,
  baseName: string,
  kind: 'file' | 'folder',
): Promise<string> {
  const candidateRel = joinRelativeDocPath(targetFolderPath, baseName);
  if (!(await fileExists(resolveDocAbsPath(rootDir, candidateRel)))) {
    return baseName;
  }

  const stem = kind === 'file' ? stripMarkdownExtension(baseName) : baseName;
  const ext = kind === 'file' ? MARKDOWN_EXTENSION : '';

  for (let i = 1; i <= 999; i++) {
    const suffix = i === 1 ? ' (copia)' : ` (copia ${i})`;
    const nextName = `${stem}${suffix}${ext}`;
    const nextRel = joinRelativeDocPath(targetFolderPath, nextName);
    if (!(await fileExists(resolveDocAbsPath(rootDir, nextRel)))) {
      return nextName;
    }
  }

  throw new Error('No se pudo generar un nombre único para la copia.');
}

export async function pasteDocEntry(
  rootDir: string,
  sourcePath: string,
  targetFolderPath: string,
  mode: 'copy' | 'cut',
): Promise<PasteDocEntryResult> {
  const cleanSource = normalizeRelativeDocPath(sourcePath);
  const cleanTargetFolder = normalizeRelativeDocPath(targetFolderPath);

  if (!cleanSource) {
    throw new Error('No hay ningún elemento válido en el portapapeles.');
  }

  const sourceAbs = resolveDocAbsPath(rootDir, cleanSource);
  if (!(await fileExists(sourceAbs))) {
    throw new Error(`El elemento de origen "${cleanSource}" ya no existe.`);
  }

  const sourceStat = await fs.stat(sourceAbs);
  const kind: 'file' | 'folder' = sourceStat.isDirectory() ? 'folder' : 'file';

  if (
    kind === 'folder' &&
    (cleanTargetFolder === cleanSource || cleanTargetFolder.startsWith(`${cleanSource}/`))
  ) {
    throw new Error('No puedes pegar una carpeta dentro de sí misma.');
  }

  const targetDirAbs = resolveDocAbsPath(rootDir, cleanTargetFolder);
  await ensureDir(targetDirAbs);
  const targetDirStat = await fs.stat(targetDirAbs);
  if (!targetDirStat.isDirectory()) {
    throw new Error('La ruta de destino no es una carpeta.');
  }

  const baseName = getDocBaseName(cleanSource);

  if (mode === 'cut') {
    const destRel = joinRelativeDocPath(cleanTargetFolder, baseName);
    if (destRel === cleanSource) {
      const tree = await listDocTree(rootDir);
      return { tree, newPath: destRel, kind };
    }

    const destAbs = resolveDocAbsPath(rootDir, destRel);
    if (await fileExists(destAbs)) {
      throw new Error(`Ya existe "${baseName}" en la carpeta de destino.`);
    }

    await renamePathWithRetry(sourceAbs, destAbs);
    const tree = await listDocTree(rootDir);
    return { tree, newPath: destRel, kind };
  }

  // Copy mode: auto-suffix on name collision so duplicating in the same folder works smoothly.
  const uniqueName = await resolveUniqueCopyName(rootDir, cleanTargetFolder, baseName, kind);
  const destRel = joinRelativeDocPath(cleanTargetFolder, uniqueName);
  const destAbs = resolveDocAbsPath(rootDir, destRel);

  await fs.cp(sourceAbs, destAbs, {
    recursive: true,
    errorOnExist: true,
    force: false,
  });

  const tree = await listDocTree(rootDir);
  return { tree, newPath: destRel, kind };
}

// --- Project-scoped wrappers (Phase 3: `<project>/docs/`) ---

function resolveProjectDocsDir(
  projectsDir: string,
  ref: { programId: string; axisId: string; folderName: string },
): string {
  return resolveWorkspacePath(projectsDir, ref.programId, ref.axisId, ref.folderName, PROJECT_DOCS_DIR);
}

export async function listProjectDocs(projectsDir: string, rawInput: unknown): Promise<DocTreeNode[]> {
  const input = ListProjectDocsInputSchema.parse(rawInput);
  const docsDir = resolveProjectDocsDir(projectsDir, input);
  await ensureDir(docsDir);
  return listDocTree(docsDir);
}

export async function readProjectDoc(
  projectsDir: string,
  rawInput: unknown,
): Promise<DocFileContent> {
  const input = ReadProjectDocInputSchema.parse(rawInput);
  const docsDir = resolveProjectDocsDir(projectsDir, input);
  return readDocFile(docsDir, input.relativePath);
}

export async function writeProjectDoc(
  projectsDir: string,
  rawInput: unknown,
): Promise<DocFileContent> {
  const input = WriteProjectDocInputSchema.parse(rawInput);
  const docsDir = resolveProjectDocsDir(projectsDir, input);
  return writeDocFile(docsDir, input.relativePath, input.content);
}

export async function createProjectDocFile(
  projectsDir: string,
  rawInput: unknown,
): Promise<CreateDocFileResult> {
  const input = CreateProjectDocFileInputSchema.parse(rawInput);
  const docsDir = resolveProjectDocsDir(projectsDir, input);
  return createDocFile(docsDir, input.parentPath, input.name, input.initialContent);
}

export async function createProjectDocFolder(
  projectsDir: string,
  rawInput: unknown,
): Promise<CreateDocFolderResult> {
  const input = CreateProjectDocFolderInputSchema.parse(rawInput);
  const docsDir = resolveProjectDocsDir(projectsDir, input);
  return createDocFolder(docsDir, input.parentPath, input.name);
}

export async function renameProjectDocEntry(
  projectsDir: string,
  rawInput: unknown,
): Promise<RenameDocEntryResult> {
  const input = RenameProjectDocEntryInputSchema.parse(rawInput);
  const docsDir = resolveProjectDocsDir(projectsDir, input);
  return renameDocEntry(docsDir, input.relativePath, input.newName);
}

export async function deleteProjectDocEntry(
  projectsDir: string,
  rawInput: unknown,
): Promise<DeleteDocEntryResult> {
  const input = DeleteProjectDocEntryInputSchema.parse(rawInput);
  const docsDir = resolveProjectDocsDir(projectsDir, input);
  return deleteDocEntry(docsDir, input.relativePath);
}

export async function pasteProjectDocEntry(
  projectsDir: string,
  rawInput: unknown,
): Promise<PasteDocEntryResult> {
  const input = PasteProjectDocEntryInputSchema.parse(rawInput);
  const docsDir = resolveProjectDocsDir(projectsDir, input);
  return pasteDocEntry(docsDir, input.sourcePath, input.targetFolderPath, input.mode);
}
