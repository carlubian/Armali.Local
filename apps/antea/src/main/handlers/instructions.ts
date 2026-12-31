import type { RpcHandlerMap } from '@armali/runtime';
import {
  createAgentDocFile,
  createAgentDocFolder,
  deleteAgentDocEntry,
  getProjectInstructionsOverview,
  pasteAgentDocEntry,
  readAgentDoc,
  readInstructionScope,
  renameAgentDocEntry,
  writeAgentDoc,
  writeInstructionScope,
} from '../services/instructions-fs.js';
import { resolveAnteaDirs } from './workspace.js';

async function requireProjectsDir(): Promise<string> {
  const dirs = await resolveAnteaDirs();
  if (!dirs) {
    throw new Error(
      'No hay ningún workspace válido configurado. Selecciona la carpeta de OneDrive primero.',
    );
  }
  return dirs.projectsDir;
}

export function createInstructionsHandlers(): RpcHandlerMap {
  return {
    'proyectos:ai:overview': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return getProjectInstructionsOverview(projectsDir, input);
    },
    'proyectos:ai:readScope': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return readInstructionScope(projectsDir, input);
    },
    'proyectos:ai:writeScope': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return writeInstructionScope(projectsDir, input);
    },
    'proyectos:ai:agent:read': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return readAgentDoc(projectsDir, input);
    },
    'proyectos:ai:agent:write': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return writeAgentDoc(projectsDir, input);
    },
    'proyectos:ai:agent:createFile': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return createAgentDocFile(projectsDir, input);
    },
    'proyectos:ai:agent:createFolder': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return createAgentDocFolder(projectsDir, input);
    },
    'proyectos:ai:agent:rename': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return renameAgentDocEntry(projectsDir, input);
    },
    'proyectos:ai:agent:delete': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return deleteAgentDocEntry(projectsDir, input);
    },
    'proyectos:ai:agent:paste': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return pasteAgentDocEntry(projectsDir, input);
    },
  };
}
