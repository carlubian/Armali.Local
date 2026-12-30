import type { RpcHandlerMap } from '@armali/runtime';
import {
  createAxis,
  createProgram,
  deleteAxis,
  deleteProgram,
  getCatalogSnapshot,
  updateAxis,
  updateProgram,
} from '../services/proyectos-fs.js';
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

export function createProyectosHandlers(): RpcHandlerMap {
  return {
    'proyectos:getCatalog': async () => {
      const projectsDir = await requireProjectsDir();
      return getCatalogSnapshot(projectsDir);
    },
    'proyectos:createProgram': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return createProgram(projectsDir, input);
    },
    'proyectos:updateProgram': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return updateProgram(projectsDir, input);
    },
    'proyectos:deleteProgram': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return deleteProgram(projectsDir, input);
    },
    'proyectos:createAxis': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return createAxis(projectsDir, input);
    },
    'proyectos:updateAxis': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return updateAxis(projectsDir, input);
    },
    'proyectos:deleteAxis': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return deleteAxis(projectsDir, input);
    },
  };
}
