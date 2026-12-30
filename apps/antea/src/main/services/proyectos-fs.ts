import fs from 'node:fs/promises';
import path from 'node:path';
import { ensureDir, fileExists, resolveWorkspacePath } from '@armali/workspace';
import { readYamlFile, writeYamlFile } from '@armali/storage';
import {
  CATALOG_FILE_NAME,
  CatalogSchema,
  CreateAxisInputSchema,
  CreateProgramInputSchema,
  DeleteAxisInputSchema,
  DeleteProgramInputSchema,
  PROJECT_FILE_NAME,
  ProjectSchema,
  UpdateAxisInputSchema,
  UpdateProgramInputSchema,
  createEmptyCatalog,
  type AxisProjectSummary,
  type Catalog,
  type CatalogSnapshot,
} from '../../shared/proyectos.js';

const RETRYABLE_FS_CODES = new Set(['EBUSY', 'EPERM', 'EACCES']);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withWindowsFsRetry<T>(fn: () => Promise<T>, maxRetries = 4): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const code = (error as NodeJS.ErrnoException).code;
      if (!code || !RETRYABLE_FS_CODES.has(code) || attempt === maxRetries) {
        break;
      }
      await sleep(75 * (attempt + 1));
    }
  }
  throw lastError;
}

export async function renamePathWithRetry(fromPath: string, toPath: string): Promise<void> {
  await withWindowsFsRetry(() => fs.rename(fromPath, toPath));
}

export async function removePathWithRetry(targetPath: string): Promise<void> {
  await withWindowsFsRetry(() => fs.rm(targetPath, { recursive: true, force: true }));
}

function getCatalogPath(projectsDir: string): string {
  return resolveWorkspacePath(projectsDir, CATALOG_FILE_NAME);
}

function getProgramDir(projectsDir: string, programId: string): string {
  return resolveWorkspacePath(projectsDir, programId);
}

function getAxisDir(projectsDir: string, programId: string, axisId: string): string {
  return resolveWorkspacePath(projectsDir, programId, axisId);
}

export async function ensureCatalogFile(projectsDir: string): Promise<void> {
  await ensureDir(projectsDir);
  const catalogPath = getCatalogPath(projectsDir);
  if (!(await fileExists(catalogPath))) {
    await writeYamlFile(catalogPath, createEmptyCatalog(), CatalogSchema);
  }
}

export async function readCatalog(projectsDir: string): Promise<Catalog> {
  const catalogPath = getCatalogPath(projectsDir);
  if (!(await fileExists(catalogPath))) {
    return createEmptyCatalog();
  }
  return readYamlFile(catalogPath, CatalogSchema);
}

export async function writeCatalog(projectsDir: string, catalog: Catalog): Promise<void> {
  const catalogPath = getCatalogPath(projectsDir);
  await writeYamlFile(catalogPath, catalog, CatalogSchema);
}

function parseProjectFolderFallback(folderName: string): AxisProjectSummary {
  const match = /^(\d{6})\s+(.+)$/.exec(folderName);
  const digits = match?.[1];
  const label = match?.[2];
  if (digits && label) {
    return {
      folderName,
      numericId: Number.parseInt(digits, 10),
      name: label.trim(),
    };
  }
  return {
    folderName,
    numericId: null,
    name: folderName,
  };
}

export async function listAxisProjects(
  projectsDir: string,
  programId: string,
  axisId: string,
): Promise<AxisProjectSummary[]> {
  const axisDir = getAxisDir(projectsDir, programId, axisId);
  if (!(await fileExists(axisDir))) {
    return [];
  }

  const entries = await fs.readdir(axisDir, { withFileTypes: true });
  const projectDirs = entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));

  const summaries: AxisProjectSummary[] = [];
  for (const dirEntry of projectDirs) {
    const projectYamlPath = path.join(axisDir, dirEntry.name, PROJECT_FILE_NAME);
    if (await fileExists(projectYamlPath)) {
      try {
        const metadata = await readYamlFile(projectYamlPath, ProjectSchema);
        summaries.push({
          folderName: dirEntry.name,
          numericId: metadata.numericId,
          name: metadata.name,
        });
        continue;
      } catch {
        // Fallback to folder name if project.yaml is malformed or manually edited.
      }
    }
    summaries.push(parseProjectFolderFallback(dirEntry.name));
  }

  return summaries;
}

export async function getCatalogSnapshot(projectsDir: string): Promise<CatalogSnapshot> {
  const catalog = await readCatalog(projectsDir);
  const axisProjects: Record<string, AxisProjectSummary[]> = {};

  await Promise.all(
    catalog.axes.map(async (axis) => {
      axisProjects[axis.id] = await listAxisProjects(projectsDir, axis.programId, axis.id);
    }),
  );

  return { catalog, axisProjects };
}

function assertCodeAvailable(catalog: Catalog, code: string, ignoreCode?: string): void {
  if (ignoreCode && code === ignoreCode) return;

  const existingProgram = catalog.programs.find((p) => p.id === code);
  if (existingProgram) {
    throw new Error(
      `El código "${code}" ya está en uso por el programa "${existingProgram.name}".`,
    );
  }

  const existingAxis = catalog.axes.find((a) => a.id === code);
  if (existingAxis) {
    throw new Error(`El código "${code}" ya está en uso por el eje "${existingAxis.name}".`);
  }
}

function assertProgramNameAvailable(catalog: Catalog, name: string, ignoreId?: string): void {
  const key = name.toLocaleLowerCase();
  const duplicate = catalog.programs.find(
    (p) => p.id !== ignoreId && p.name.toLocaleLowerCase() === key,
  );
  if (duplicate) {
    throw new Error(`Ya existe un programa con el nombre "${duplicate.name}" (${duplicate.id}).`);
  }
}

function assertAxisNameAvailable(catalog: Catalog, name: string, ignoreId?: string): void {
  const key = name.toLocaleLowerCase();
  const duplicate = catalog.axes.find(
    (a) => a.id !== ignoreId && a.name.toLocaleLowerCase() === key,
  );
  if (duplicate) {
    throw new Error(`Ya existe un eje con el nombre "${duplicate.name}" (${duplicate.id}).`);
  }
}

export async function createProgram(
  projectsDir: string,
  rawInput: unknown,
): Promise<CatalogSnapshot> {
  const input = CreateProgramInputSchema.parse(rawInput);
  await ensureDir(projectsDir);
  const catalog = await readCatalog(projectsDir);

  assertCodeAvailable(catalog, input.id);
  assertProgramNameAvailable(catalog, input.name);

  const nextCatalog: Catalog = CatalogSchema.parse({
    ...catalog,
    programs: [...catalog.programs, { id: input.id, name: input.name }].sort((a, b) =>
      a.id.localeCompare(b.id),
    ),
  });

  await ensureDir(getProgramDir(projectsDir, input.id));
  await writeCatalog(projectsDir, nextCatalog);

  return getCatalogSnapshot(projectsDir);
}

export async function updateProgram(
  projectsDir: string,
  rawInput: unknown,
): Promise<CatalogSnapshot> {
  const input = UpdateProgramInputSchema.parse(rawInput);
  const catalog = await readCatalog(projectsDir);

  const existing = catalog.programs.find((p) => p.id === input.currentId);
  if (!existing) {
    throw new Error(`No se encontró el programa "${input.currentId}".`);
  }

  assertCodeAvailable(catalog, input.id, input.currentId);
  assertProgramNameAvailable(catalog, input.name, input.currentId);

  const nextCatalog: Catalog = CatalogSchema.parse({
    ...catalog,
    programs: catalog.programs
      .map((p) => (p.id === input.currentId ? { id: input.id, name: input.name } : p))
      .sort((a, b) => a.id.localeCompare(b.id)),
    axes: catalog.axes.map((a) =>
      a.programId === input.currentId ? { ...a, programId: input.id } : a,
    ),
  });

  const oldDir = getProgramDir(projectsDir, input.currentId);
  const newDir = getProgramDir(projectsDir, input.id);

  if (input.currentId !== input.id) {
    if (await fileExists(newDir)) {
      throw new Error(
        `Ya existe una carpeta en disco para el código "${input.id}". Resuelve el conflicto antes de renombrar.`,
      );
    }

    const oldExists = await fileExists(oldDir);
    if (oldExists) {
      await renamePathWithRetry(oldDir, newDir);
    } else {
      await ensureDir(newDir);
    }

    try {
      await writeCatalog(projectsDir, nextCatalog);
    } catch (error) {
      if (oldExists) {
        await renamePathWithRetry(newDir, oldDir).catch(() => undefined);
      }
      throw error;
    }
  } else {
    await ensureDir(newDir);
    await writeCatalog(projectsDir, nextCatalog);
  }

  return getCatalogSnapshot(projectsDir);
}

export async function deleteProgram(
  projectsDir: string,
  rawInput: unknown,
): Promise<CatalogSnapshot> {
  const input = DeleteProgramInputSchema.parse(rawInput);
  const catalog = await readCatalog(projectsDir);

  const existing = catalog.programs.find((p) => p.id === input.id);
  if (!existing) {
    throw new Error(`No se encontró el programa "${input.id}".`);
  }

  const childAxes = catalog.axes.filter((a) => a.programId === input.id);
  if (childAxes.length > 0) {
    throw new Error(
      `No se puede eliminar el programa "${input.id}" porque contiene ${childAxes.length} eje(s). Elimina sus ejes antes de continuar.`,
    );
  }

  const nextCatalog: Catalog = CatalogSchema.parse({
    ...catalog,
    programs: catalog.programs.filter((p) => p.id !== input.id),
  });

  await writeCatalog(projectsDir, nextCatalog);

  const programDir = getProgramDir(projectsDir, input.id);
  if (await fileExists(programDir)) {
    await removePathWithRetry(programDir);
  }

  return getCatalogSnapshot(projectsDir);
}

export async function createAxis(projectsDir: string, rawInput: unknown): Promise<CatalogSnapshot> {
  const input = CreateAxisInputSchema.parse(rawInput);
  await ensureDir(projectsDir);
  const catalog = await readCatalog(projectsDir);

  const program = catalog.programs.find((p) => p.id === input.programId);
  if (!program) {
    throw new Error(`El programa "${input.programId}" no existe.`);
  }

  assertCodeAvailable(catalog, input.id);
  assertAxisNameAvailable(catalog, input.name);

  const nextCatalog: Catalog = CatalogSchema.parse({
    ...catalog,
    axes: [...catalog.axes, { id: input.id, name: input.name, programId: input.programId }].sort(
      (a, b) => a.id.localeCompare(b.id),
    ),
  });

  await ensureDir(getAxisDir(projectsDir, input.programId, input.id));
  await writeCatalog(projectsDir, nextCatalog);

  return getCatalogSnapshot(projectsDir);
}

export async function updateAxis(projectsDir: string, rawInput: unknown): Promise<CatalogSnapshot> {
  const input = UpdateAxisInputSchema.parse(rawInput);
  const catalog = await readCatalog(projectsDir);

  const existing = catalog.axes.find((a) => a.id === input.currentId);
  if (!existing) {
    throw new Error(`No se encontró el eje "${input.currentId}".`);
  }

  const targetProgramId = input.programId ?? existing.programId;
  if (!catalog.programs.some((p) => p.id === targetProgramId)) {
    throw new Error(`El programa "${targetProgramId}" no existe.`);
  }

  assertCodeAvailable(catalog, input.id, input.currentId);
  assertAxisNameAvailable(catalog, input.name, input.currentId);

  const nextCatalog: Catalog = CatalogSchema.parse({
    ...catalog,
    axes: catalog.axes
      .map((a) =>
        a.id === input.currentId
          ? { id: input.id, name: input.name, programId: targetProgramId }
          : a,
      )
      .sort((a, b) => a.id.localeCompare(b.id)),
  });

  const oldDir = getAxisDir(projectsDir, existing.programId, existing.id);
  const newDir = getAxisDir(projectsDir, targetProgramId, input.id);

  if (oldDir !== newDir) {
    if (await fileExists(newDir)) {
      throw new Error(
        `Ya existe una carpeta en disco para "${targetProgramId}/${input.id}". Resuelve el conflicto antes de renombrar.`,
      );
    }

    await ensureDir(getProgramDir(projectsDir, targetProgramId));
    const oldExists = await fileExists(oldDir);
    if (oldExists) {
      await renamePathWithRetry(oldDir, newDir);
    } else {
      await ensureDir(newDir);
    }

    try {
      await writeCatalog(projectsDir, nextCatalog);
    } catch (error) {
      if (oldExists) {
        await renamePathWithRetry(newDir, oldDir).catch(() => undefined);
      }
      throw error;
    }
  } else {
    await ensureDir(newDir);
    await writeCatalog(projectsDir, nextCatalog);
  }

  return getCatalogSnapshot(projectsDir);
}

export async function deleteAxis(projectsDir: string, rawInput: unknown): Promise<CatalogSnapshot> {
  const input = DeleteAxisInputSchema.parse(rawInput);
  const catalog = await readCatalog(projectsDir);

  const existing = catalog.axes.find((a) => a.id === input.id);
  if (!existing) {
    throw new Error(`No se encontró el eje "${input.id}".`);
  }

  const projects = await listAxisProjects(projectsDir, existing.programId, existing.id);
  const sourceAxisDir = getAxisDir(projectsDir, existing.programId, existing.id);
  const movedFolders: Array<{ from: string; to: string }> = [];

  if (projects.length > 0) {
    if (!input.migrateToAxisId) {
      throw new Error(
        `El eje "${existing.id}" contiene ${projects.length} proyecto(s). Debes seleccionar un eje destino para migrarlos antes de eliminarlo.`,
      );
    }

    if (input.migrateToAxisId === existing.id) {
      throw new Error('El eje destino debe ser diferente al eje que se va a eliminar.');
    }

    const targetAxis = catalog.axes.find((a) => a.id === input.migrateToAxisId);
    if (!targetAxis) {
      throw new Error(`No se encontró el eje destino "${input.migrateToAxisId}".`);
    }

    const targetAxisDir = getAxisDir(projectsDir, targetAxis.programId, targetAxis.id);
    await ensureDir(targetAxisDir);

    for (const project of projects) {
      const destPath = resolveWorkspacePath(targetAxisDir, project.folderName);
      if (await fileExists(destPath)) {
        throw new Error(
          `No se puede migrar "${project.folderName}" porque ya existe una carpeta con ese nombre en "${targetAxis.programId}/${targetAxis.id}".`,
        );
      }
    }

    try {
      for (const project of projects) {
        const fromPath = resolveWorkspacePath(sourceAxisDir, project.folderName);
        const toPath = resolveWorkspacePath(targetAxisDir, project.folderName);
        await renamePathWithRetry(fromPath, toPath);
        movedFolders.push({ from: fromPath, to: toPath });
      }
    } catch (error) {
      for (const moved of movedFolders.reverse()) {
        await renamePathWithRetry(moved.to, moved.from).catch(() => undefined);
      }
      throw error;
    }
  }

  const nextCatalog: Catalog = CatalogSchema.parse({
    ...catalog,
    axes: catalog.axes.filter((a) => a.id !== existing.id),
  });

  try {
    await writeCatalog(projectsDir, nextCatalog);
  } catch (error) {
    for (const moved of movedFolders.reverse()) {
      await renamePathWithRetry(moved.to, moved.from).catch(() => undefined);
    }
    throw error;
  }

  if (await fileExists(sourceAxisDir)) {
    await removePathWithRetry(sourceAxisDir);
  }

  return getCatalogSnapshot(projectsDir);
}
