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
  type CreateDocFileResult,
  type CreateDocFolderResult,
  type DeleteDocEntryResult,
  type DocFileContent,
  type PasteDocEntryResult,
  type RenameDocEntryResult,
} from '../../shared/documents.js';
import {
  CreateAgentDocFileInputSchema,
  CreateAgentDocFolderInputSchema,
  DeleteAgentDocEntryInputSchema,
  GetProjectInstructionsOverviewInputSchema,
  PasteAgentDocEntryInputSchema,
  ReadAgentDocInputSchema,
  ReadInstructionScopeInputSchema,
  RenameAgentDocEntryInputSchema,
  WriteAgentDocInputSchema,
  WriteInstructionScopeInputSchema,
  type InstructionFileContent,
  type InstructionScope,
  type InstructionScopeInfo,
  type ProjectInstructionsSnapshot,
} from '../../shared/instructions.js';
import { INSTRUCTIONS_FILE_NAME, PROJECT_AGENT_DIR } from '../../shared/proyectos.js';
import {
  createDocFile,
  createDocFolder,
  deleteDocEntry,
  listDocTree,
  pasteDocEntry,
  readDocFile,
  renameDocEntry,
  writeDocFile,
} from './documents-fs.js';

interface ProjectRef {
  programId: string;
  axisId: string;
  folderName: string;
}

function resolveInstructionScopePaths(
  projectsDir: string,
  ref: ProjectRef,
  scope: InstructionScope,
): { absPath: string; relativePath: string } {
  if (scope === 'global') {
    return {
      absPath: resolveWorkspacePath(projectsDir, INSTRUCTIONS_FILE_NAME),
      relativePath: INSTRUCTIONS_FILE_NAME,
    };
  }
  if (scope === 'program') {
    return {
      absPath: resolveWorkspacePath(projectsDir, ref.programId, INSTRUCTIONS_FILE_NAME),
      relativePath: `${ref.programId}/${INSTRUCTIONS_FILE_NAME}`,
    };
  }
  return {
    absPath: resolveWorkspacePath(projectsDir, ref.programId, ref.axisId, INSTRUCTIONS_FILE_NAME),
    relativePath: `${ref.programId}/${ref.axisId}/${INSTRUCTIONS_FILE_NAME}`,
  };
}

function resolveProjectAgentDir(projectsDir: string, ref: ProjectRef): string {
  return resolveWorkspacePath(
    projectsDir,
    ref.programId,
    ref.axisId,
    ref.folderName,
    PROJECT_AGENT_DIR,
  );
}

async function inspectInstructionScope(
  projectsDir: string,
  ref: ProjectRef,
  scope: InstructionScope,
): Promise<InstructionScopeInfo> {
  const { absPath, relativePath } = resolveInstructionScopePaths(projectsDir, ref, scope);
  if (!(await fileExists(absPath))) {
    return {
      scope,
      relativePath,
      exists: false,
      updatedAt: null,
    };
  }

  const stat = await fs.stat(absPath);
  if (!stat.isFile()) {
    throw new Error(`La ruta "${relativePath}" no es un archivo.`);
  }

  return {
    scope,
    relativePath,
    exists: true,
    updatedAt: stat.mtime.toISOString(),
  };
}

export async function getProjectInstructionsOverview(
  projectsDir: string,
  rawInput: unknown,
): Promise<ProjectInstructionsSnapshot> {
  const input = GetProjectInstructionsOverviewInputSchema.parse(rawInput);
  const agentDir = resolveProjectAgentDir(projectsDir, input);

  const [globalInfo, programInfo, axisInfo] = await Promise.all([
    inspectInstructionScope(projectsDir, input, 'global'),
    inspectInstructionScope(projectsDir, input, 'program'),
    inspectInstructionScope(projectsDir, input, 'axis'),
  ]);

  await ensureDir(agentDir);
  const agentTree = await listDocTree(agentDir);

  return {
    scopes: {
      global: globalInfo,
      program: programInfo,
      axis: axisInfo,
    },
    agentTree,
  };
}

export async function readInstructionScope(
  projectsDir: string,
  rawInput: unknown,
): Promise<InstructionFileContent> {
  const input = ReadInstructionScopeInputSchema.parse(rawInput);
  const { absPath, relativePath } = resolveInstructionScopePaths(projectsDir, input, input.scope);

  if (!(await fileExists(absPath))) {
    return {
      scope: input.scope,
      relativePath,
      name: INSTRUCTIONS_FILE_NAME,
      content: '',
      updatedAt: null,
      exists: false,
    };
  }

  const stat = await fs.stat(absPath);
  if (!stat.isFile()) {
    throw new Error(`La ruta "${relativePath}" no es un archivo.`);
  }

  const content = await readTextFile(absPath);
  return {
    scope: input.scope,
    relativePath,
    name: INSTRUCTIONS_FILE_NAME,
    content,
    updatedAt: stat.mtime.toISOString(),
    exists: true,
  };
}

export async function writeInstructionScope(
  projectsDir: string,
  rawInput: unknown,
): Promise<InstructionFileContent> {
  const input = WriteInstructionScopeInputSchema.parse(rawInput);
  const { absPath, relativePath } = resolveInstructionScopePaths(projectsDir, input, input.scope);

  await ensureDir(path.dirname(absPath));
  await atomicWriteFile(absPath, input.content);
  const stat = await fs.stat(absPath);

  return {
    scope: input.scope,
    relativePath,
    name: INSTRUCTIONS_FILE_NAME,
    content: input.content,
    updatedAt: stat.mtime.toISOString(),
    exists: true,
  };
}

// --- Agent memory wrappers (Phase 5: `<project>/_agent/`) ---

export async function readAgentDoc(
  projectsDir: string,
  rawInput: unknown,
): Promise<DocFileContent> {
  const input = ReadAgentDocInputSchema.parse(rawInput);
  const agentDir = resolveProjectAgentDir(projectsDir, input);
  return readDocFile(agentDir, input.relativePath);
}

export async function writeAgentDoc(
  projectsDir: string,
  rawInput: unknown,
): Promise<DocFileContent> {
  const input = WriteAgentDocInputSchema.parse(rawInput);
  const agentDir = resolveProjectAgentDir(projectsDir, input);
  return writeDocFile(agentDir, input.relativePath, input.content);
}

export async function createAgentDocFile(
  projectsDir: string,
  rawInput: unknown,
): Promise<CreateDocFileResult> {
  const input = CreateAgentDocFileInputSchema.parse(rawInput);
  const agentDir = resolveProjectAgentDir(projectsDir, input);
  return createDocFile(agentDir, input.parentPath, input.name, input.initialContent);
}

export async function createAgentDocFolder(
  projectsDir: string,
  rawInput: unknown,
): Promise<CreateDocFolderResult> {
  const input = CreateAgentDocFolderInputSchema.parse(rawInput);
  const agentDir = resolveProjectAgentDir(projectsDir, input);
  return createDocFolder(agentDir, input.parentPath, input.name);
}

export async function renameAgentDocEntry(
  projectsDir: string,
  rawInput: unknown,
): Promise<RenameDocEntryResult> {
  const input = RenameAgentDocEntryInputSchema.parse(rawInput);
  const agentDir = resolveProjectAgentDir(projectsDir, input);
  return renameDocEntry(agentDir, input.relativePath, input.newName);
}

export async function deleteAgentDocEntry(
  projectsDir: string,
  rawInput: unknown,
): Promise<DeleteDocEntryResult> {
  const input = DeleteAgentDocEntryInputSchema.parse(rawInput);
  const agentDir = resolveProjectAgentDir(projectsDir, input);
  return deleteDocEntry(agentDir, input.relativePath);
}

export async function pasteAgentDocEntry(
  projectsDir: string,
  rawInput: unknown,
): Promise<PasteDocEntryResult> {
  const input = PasteAgentDocEntryInputSchema.parse(rawInput);
  const agentDir = resolveProjectAgentDir(projectsDir, input);
  return pasteDocEntry(agentDir, input.sourcePath, input.targetFolderPath, input.mode);
}
