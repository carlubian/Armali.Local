import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ensureDir, fileExists, resolveWorkspacePath } from '@armali/workspace';
import { readYamlFile, writeYamlFile } from '@armali/storage';
import {
  CATALOG_FILE_NAME,
  CatalogSchema,
  CreateAxisInputSchema,
  CreateProgramInputSchema,
  CreateProjectInputSchema,
  DeleteAxisInputSchema,
  DeleteProgramInputSchema,
  DeleteProjectInputSchema,
  MigrateProjectInputSchema,
  OpenProjectInExplorerInputSchema,
  PROJECT_AGENT_DIR,
  PROJECT_DOCS_DIR,
  PROJECT_FILE_NAME,
  ProjectSchema,
  RISKS_FILE_NAME,
  UpdateAxisInputSchema,
  UpdateProgramInputSchema,
  UpdateProjectInputSchema,
  createEmptyCatalog,
  formatCanonicalProjectId,
  formatProjectFolderName,
  type AxisProjectSummary,
  type Catalog,
  type CatalogSnapshot,
  type ProjectMetadata,
  type ProjectMutationResult,
} from '../../shared/proyectos.js';
import { RisksFileSchema, createEmptyRisksFile } from '../../shared/risks.js';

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

function getProjectDir(
  projectsDir: string,
  programId: string,
  axisId: string,
  folderName: string,
): string {
  return resolveWorkspacePath(projectsDir, programId, axisId, folderName);
}

function buildProjectSummary(
  programId: string,
  axisId: string,
  folderName: string,
  metadata: ProjectMetadata,
): AxisProjectSummary {
  return {
    folderName,
    numericId: metadata.numericId,
    canonicalId: formatCanonicalProjectId(programId, axisId, metadata.numericId),
    programId,
    axisId,
    name: metadata.name,
    status: metadata.status,
    createdAt: metadata.createdAt,
    updatedAt: metadata.updatedAt,
    relativePath: `${programId}/${axisId}/${folderName}`,
  };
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

function parseProjectFolderFallback(
  programId: string,
  axisId: string,
  folderName: string,
  metadataError?: string,
): AxisProjectSummary {
  const match = /^(\d{6})\s+(.+)$/.exec(folderName);
  const digits = match?.[1];
  const label = match?.[2];
  const numericId = digits ? Number.parseInt(digits, 10) : null;
  return {
    folderName,
    numericId,
    canonicalId: numericId != null ? formatCanonicalProjectId(programId, axisId, numericId) : null,
    programId,
    axisId,
    name: label ? label.trim() : folderName,
    status: 'planeando',
    createdAt: null,
    updatedAt: null,
    relativePath: `${programId}/${axisId}/${folderName}`,
    hasMetadataError: true,
    metadataError: metadataError ?? 'Falta el archivo project.yaml.',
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
        summaries.push(buildProjectSummary(programId, axisId, dirEntry.name, metadata));
        continue;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        summaries.push(parseProjectFolderFallback(programId, axisId, dirEntry.name, message));
        continue;
      }
    }
    summaries.push(parseProjectFolderFallback(programId, axisId, dirEntry.name));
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

// --- Project Lifecycle Operations ---

export async function createProject(
  projectsDir: string,
  rawInput: unknown,
): Promise<ProjectMutationResult> {
  const input = CreateProjectInputSchema.parse(rawInput);
  await ensureDir(projectsDir);
  const catalog = await readCatalog(projectsDir);

  const program = catalog.programs.find((p) => p.id === input.programId);
  if (!program) {
    throw new Error(`El programa "${input.programId}" no existe.`);
  }

  const axis = catalog.axes.find((a) => a.id === input.axisId && a.programId === input.programId);
  if (!axis) {
    throw new Error(`El eje "${input.axisId}" no pertenece al programa "${input.programId}".`);
  }

  const numericId = catalog.lastProjectId + 1;
  const folderName = formatProjectFolderName(numericId, input.name);
  const projectDir = getProjectDir(projectsDir, input.programId, input.axisId, folderName);

  if (await fileExists(projectDir)) {
    throw new Error(
      `Ya existe una carpeta en disco para "${input.programId}/${input.axisId}/${folderName}".`,
    );
  }

  const now = new Date().toISOString();
  const metadata: ProjectMetadata = ProjectSchema.parse({
    version: 1,
    numericId,
    name: input.name,
    status: input.status,
    createdAt: now,
    updatedAt: now,
  });

  const nextCatalog: Catalog = CatalogSchema.parse({
    ...catalog,
    lastProjectId: numericId,
  });

  await ensureDir(projectDir);
  try {
    await Promise.all([
      ensureDir(resolveWorkspacePath(projectDir, PROJECT_DOCS_DIR)),
      ensureDir(resolveWorkspacePath(projectDir, PROJECT_AGENT_DIR)),
      writeYamlFile(
        resolveWorkspacePath(projectDir, PROJECT_FILE_NAME),
        metadata,
        ProjectSchema,
      ),
      writeYamlFile(
        resolveWorkspacePath(projectDir, RISKS_FILE_NAME),
        createEmptyRisksFile(),
        RisksFileSchema,
      ),
    ]);
    await writeCatalog(projectsDir, nextCatalog);
  } catch (error) {
    await removePathWithRetry(projectDir).catch(() => undefined);
    throw error;
  }

  const snapshot = await getCatalogSnapshot(projectsDir);
  const project = buildProjectSummary(input.programId, input.axisId, folderName, metadata);
  return { snapshot, project };
}

export async function updateProject(
  projectsDir: string,
  rawInput: unknown,
): Promise<ProjectMutationResult> {
  const input = UpdateProjectInputSchema.parse(rawInput);
  const catalog = await readCatalog(projectsDir);

  const axis = catalog.axes.find((a) => a.id === input.axisId && a.programId === input.programId);
  if (!axis) {
    throw new Error(`El eje "${input.programId}/${input.axisId}" no existe.`);
  }

  const currentDir = getProjectDir(projectsDir, input.programId, input.axisId, input.folderName);
  if (!(await fileExists(currentDir))) {
    throw new Error(
      `No se encontró la carpeta del proyecto "${input.programId}/${input.axisId}/${input.folderName}".`,
    );
  }

  const currentYamlPath = resolveWorkspacePath(currentDir, PROJECT_FILE_NAME);
  if (!(await fileExists(currentYamlPath))) {
    throw new Error(`Falta el archivo "${PROJECT_FILE_NAME}" en el proyecto "${input.folderName}".`);
  }

  const existing = await readYamlFile(currentYamlPath, ProjectSchema);
  const now = new Date().toISOString();
  const updated: ProjectMetadata = ProjectSchema.parse({
    ...existing,
    name: input.name,
    status: input.status,
    updatedAt: now,
  });

  const nextFolderName = formatProjectFolderName(existing.numericId, input.name);
  const nextDir = getProjectDir(projectsDir, input.programId, input.axisId, nextFolderName);

  if (nextFolderName !== input.folderName) {
    const isCaseOnlyRename = nextFolderName.toLowerCase() === input.folderName.toLowerCase();
    if (!isCaseOnlyRename && (await fileExists(nextDir))) {
      throw new Error(
        `Ya existe una carpeta llamada "${nextFolderName}" en "${input.programId}/${input.axisId}".`,
      );
    }

    await renamePathWithRetry(currentDir, nextDir);
    try {
      await writeYamlFile(
        resolveWorkspacePath(nextDir, PROJECT_FILE_NAME),
        updated,
        ProjectSchema,
      );
    } catch (error) {
      await renamePathWithRetry(nextDir, currentDir).catch(() => undefined);
      throw error;
    }
  } else {
    await writeYamlFile(currentYamlPath, updated, ProjectSchema);
  }

  const snapshot = await getCatalogSnapshot(projectsDir);
  const project = buildProjectSummary(input.programId, input.axisId, nextFolderName, updated);
  return { snapshot, project };
}

export async function migrateProject(
  projectsDir: string,
  rawInput: unknown,
): Promise<ProjectMutationResult> {
  const input = MigrateProjectInputSchema.parse(rawInput);
  const catalog = await readCatalog(projectsDir);

  const sourceAxis = catalog.axes.find(
    (a) => a.id === input.axisId && a.programId === input.programId,
  );
  if (!sourceAxis) {
    throw new Error(`El eje origen "${input.programId}/${input.axisId}" no existe.`);
  }

  const targetAxis = catalog.axes.find((a) => a.id === input.targetAxisId);
  if (!targetAxis) {
    throw new Error(`El eje destino "${input.targetAxisId}" no existe.`);
  }

  if (targetAxis.id === sourceAxis.id && targetAxis.programId === sourceAxis.programId) {
    throw new Error('El proyecto ya pertenece al eje seleccionado.');
  }

  const sourceDir = getProjectDir(projectsDir, sourceAxis.programId, sourceAxis.id, input.folderName);
  if (!(await fileExists(sourceDir))) {
    throw new Error(
      `No se encontró la carpeta del proyecto "${sourceAxis.programId}/${sourceAxis.id}/${input.folderName}".`,
    );
  }

  const targetAxisDir = getAxisDir(projectsDir, targetAxis.programId, targetAxis.id);
  await ensureDir(targetAxisDir);

  const destDir = getProjectDir(projectsDir, targetAxis.programId, targetAxis.id, input.folderName);
  if (await fileExists(destDir)) {
    throw new Error(
      `Ya existe una carpeta "${input.folderName}" en "${targetAxis.programId}/${targetAxis.id}".`,
    );
  }

  await renamePathWithRetry(sourceDir, destDir);

  const destYamlPath = resolveWorkspacePath(destDir, PROJECT_FILE_NAME);
  let project: AxisProjectSummary;
  if (await fileExists(destYamlPath)) {
    try {
      const existing = await readYamlFile(destYamlPath, ProjectSchema);
      const updated = ProjectSchema.parse({
        ...existing,
        updatedAt: new Date().toISOString(),
      });
      await writeYamlFile(destYamlPath, updated, ProjectSchema);
      project = buildProjectSummary(targetAxis.programId, targetAxis.id, input.folderName, updated);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      project = parseProjectFolderFallback(
        targetAxis.programId,
        targetAxis.id,
        input.folderName,
        message,
      );
    }
  } else {
    project = parseProjectFolderFallback(targetAxis.programId, targetAxis.id, input.folderName);
  }

  const snapshot = await getCatalogSnapshot(projectsDir);
  return { snapshot, project };
}

export async function deleteProject(
  projectsDir: string,
  rawInput: unknown,
): Promise<CatalogSnapshot> {
  const input = DeleteProjectInputSchema.parse(rawInput);
  const catalog = await readCatalog(projectsDir);

  const axis = catalog.axes.find((a) => a.id === input.axisId && a.programId === input.programId);
  if (!axis) {
    throw new Error(`El eje "${input.programId}/${input.axisId}" no existe.`);
  }

  const projectDir = getProjectDir(projectsDir, input.programId, input.axisId, input.folderName);
  if (!(await fileExists(projectDir))) {
    throw new Error(
      `No se encontró la carpeta del proyecto "${input.programId}/${input.axisId}/${input.folderName}".`,
    );
  }

  await removePathWithRetry(projectDir);
  return getCatalogSnapshot(projectsDir);
}

export async function openProjectInExplorer(
  projectsDir: string,
  rawInput: unknown,
): Promise<{ path: string }> {
  const input = OpenProjectInExplorerInputSchema.parse(rawInput);
  const projectDir = getProjectDir(projectsDir, input.programId, input.axisId, input.folderName);
  if (!(await fileExists(projectDir))) {
    throw new Error(
      `No se encontró la carpeta del proyecto "${input.programId}/${input.axisId}/${input.folderName}".`,
    );
  }

  const command =
    process.platform === 'win32'
      ? 'explorer.exe'
      : process.platform === 'darwin'
        ? 'open'
        : 'xdg-open';

  const child = spawn(command, [projectDir], {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();

  return { path: projectDir };
}
