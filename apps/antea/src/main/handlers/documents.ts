import type { RpcHandlerMap } from '@armali/runtime';
import {
  createProjectDocFile,
  createProjectDocFolder,
  deleteProjectDocEntry,
  listProjectDocs,
  pasteProjectDocEntry,
  readProjectDoc,
  renameProjectDocEntry,
  writeProjectDoc,
} from '../services/documents-fs.js';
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

export function createDocumentsHandlers(): RpcHandlerMap {
  return {
    'proyectos:docs:list': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return listProjectDocs(projectsDir, input);
    },
    'proyectos:docs:read': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return readProjectDoc(projectsDir, input);
    },
    'proyectos:docs:write': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return writeProjectDoc(projectsDir, input);
    },
    'proyectos:docs:createFile': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return createProjectDocFile(projectsDir, input);
    },
    'proyectos:docs:createFolder': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return createProjectDocFolder(projectsDir, input);
    },
    'proyectos:docs:rename': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return renameProjectDocEntry(projectsDir, input);
    },
    'proyectos:docs:delete': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return deleteProjectDocEntry(projectsDir, input);
    },
    'proyectos:docs:paste': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return pasteProjectDocEntry(projectsDir, input);
    },
  };
}
