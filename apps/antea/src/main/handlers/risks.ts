import type { RpcHandlerMap } from '@armali/runtime';
import {
  createProjectRisk,
  deleteProjectRisk,
  listProjectRisks,
  updateProjectRisk,
  updateProjectRiskMitigationPlan,
} from '../services/risks-fs.js';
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

export function createRisksHandlers(): RpcHandlerMap {
  return {
    'proyectos:risks:list': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return listProjectRisks(projectsDir, input);
    },
    'proyectos:risks:create': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return createProjectRisk(projectsDir, input);
    },
    'proyectos:risks:update': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return updateProjectRisk(projectsDir, input);
    },
    'proyectos:risks:updateMitigationPlan': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return updateProjectRiskMitigationPlan(projectsDir, input);
    },
    'proyectos:risks:delete': async (input: unknown) => {
      const projectsDir = await requireProjectsDir();
      return deleteProjectRisk(projectsDir, input);
    },
  };
}
