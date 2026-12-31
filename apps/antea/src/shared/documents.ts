import { z } from 'zod';
import { FourLetterCodeSchema, sanitizeWindowsSegment } from './proyectos.js';

export const MARKDOWN_EXTENSION = '.md';

/**
 * Normalizes a relative POSIX path inside a documents root directory.
 * Empty string represents the root folder itself.
 */
export function normalizeRelativeDocPath(rawPath: string): string {
  const unified = rawPath.replace(/\\/g, '/').trim();
  if (!unified || unified === '/' || unified === '.') {
    return '';
  }

  const parts = unified
    .split('/')
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && part !== '.');

  if (parts.some((part) => part === '..')) {
    throw new Error('La ruta relativa no puede contener "..".');
  }

  return parts.join('/');
}

/**
 * Returns the parent POSIX path for a relative doc path, or '' if at root.
 */
export function getParentRelativePath(relativePath: string): string {
  const normalized = normalizeRelativeDocPath(relativePath);
  if (!normalized) return '';
  const idx = normalized.lastIndexOf('/');
  return idx === -1 ? '' : normalized.slice(0, idx);
}

/**
 * Returns the base name (last segment) of a relative doc path.
 */
export function getDocBaseName(relativePath: string): string {
  const normalized = normalizeRelativeDocPath(relativePath);
  if (!normalized) return '';
  const idx = normalized.lastIndexOf('/');
  return idx === -1 ? normalized : normalized.slice(idx + 1);
}

/**
 * Sanitizes a user-provided folder name into a valid Windows path segment.
 */
export function sanitizeDocFolderName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('El nombre de la carpeta es obligatorio.');
  }
  const sanitized = sanitizeWindowsSegment(trimmed);
  if (!sanitized || sanitized === '.' || sanitized === '..') {
    throw new Error('El nombre de la carpeta no es válido.');
  }
  return sanitized;
}

/**
 * Sanitizes a user-provided Markdown file name and ensures it ends with `.md`.
 */
export function sanitizeMarkdownFileName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('El nombre del documento es obligatorio.');
  }
  const withoutExt = trimmed.replace(/\.md$/i, '').trim();
  if (!withoutExt) {
    throw new Error('El nombre del documento es obligatorio.');
  }
  const sanitizedBase = sanitizeWindowsSegment(withoutExt);
  return `${sanitizedBase}${MARKDOWN_EXTENSION}`;
}

/**
 * Strips the `.md` extension for display or default document heading.
 */
export function stripMarkdownExtension(fileName: string): string {
  return fileName.replace(/\.md$/i, '');
}

export interface DocTreeNode {
  /** Relative POSIX path from the documents root, e.g. "arquitectura/diseno.md" */
  relativePath: string;
  name: string;
  kind: 'folder' | 'file';
  /** Present when kind === 'folder' */
  children?: DocTreeNode[];
}

export interface DocFileContent {
  relativePath: string;
  name: string;
  content: string;
  updatedAt: string | null;
  exists: boolean;
}

export interface DocMutationTreeResult {
  tree: DocTreeNode[];
}

export interface CreateDocFileResult {
  tree: DocTreeNode[];
  file: DocFileContent;
}

export interface CreateDocFolderResult {
  tree: DocTreeNode[];
  relativePath: string;
}

export interface RenameDocEntryResult {
  tree: DocTreeNode[];
  oldPath: string;
  newPath: string;
  kind: 'file' | 'folder';
}

export interface DeleteDocEntryResult {
  tree: DocTreeNode[];
  deletedPath: string;
}

export interface PasteDocEntryResult {
  tree: DocTreeNode[];
  newPath: string;
  kind: 'file' | 'folder';
}

// --- RPC Contracts ---

export const ProjectRefSchema = z.object({
  programId: FourLetterCodeSchema,
  axisId: FourLetterCodeSchema,
  folderName: z.string().min(1),
});
export type ProjectRefInput = z.input<typeof ProjectRefSchema>;

export const ListProjectDocsInputSchema = ProjectRefSchema;
export type ListProjectDocsInput = z.input<typeof ListProjectDocsInputSchema>;

export const ReadProjectDocInputSchema = ProjectRefSchema.extend({
  relativePath: z.string().min(1),
});
export type ReadProjectDocInput = z.input<typeof ReadProjectDocInputSchema>;

export const WriteProjectDocInputSchema = ProjectRefSchema.extend({
  relativePath: z.string().min(1),
  content: z.string(),
});
export type WriteProjectDocInput = z.input<typeof WriteProjectDocInputSchema>;

export const CreateProjectDocFileInputSchema = ProjectRefSchema.extend({
  parentPath: z.string().default(''),
  name: z.string().min(1),
  initialContent: z.string().optional(),
});
export type CreateProjectDocFileInput = z.input<typeof CreateProjectDocFileInputSchema>;

export const CreateProjectDocFolderInputSchema = ProjectRefSchema.extend({
  parentPath: z.string().default(''),
  name: z.string().min(1),
});
export type CreateProjectDocFolderInput = z.input<typeof CreateProjectDocFolderInputSchema>;

export const RenameProjectDocEntryInputSchema = ProjectRefSchema.extend({
  relativePath: z.string().min(1),
  newName: z.string().min(1),
});
export type RenameProjectDocEntryInput = z.input<typeof RenameProjectDocEntryInputSchema>;

export const DeleteProjectDocEntryInputSchema = ProjectRefSchema.extend({
  relativePath: z.string().min(1),
});
export type DeleteProjectDocEntryInput = z.input<typeof DeleteProjectDocEntryInputSchema>;

export const PasteProjectDocEntryInputSchema = ProjectRefSchema.extend({
  sourcePath: z.string().min(1),
  targetFolderPath: z.string().default(''),
  mode: z.enum(['copy', 'cut']),
});
export type PasteProjectDocEntryInput = z.input<typeof PasteProjectDocEntryInputSchema>;
