import { ensureDir, fileExists, readLocalConfig, resolveWorkspacePath } from '@armali/workspace';
import type { RpcHandlerMap } from '@armali/runtime';
import {
  ANTEA_CALENDAR_DIR,
  ANTEA_PROJECTS_DIR,
  ANTEA_ROOT_DIR,
  ANTEA_SHARED_DIR,
  type AnteaWorkspaceStatus,
} from '../../shared/workspace.js';
import { ensureCatalogFile } from '../services/proyectos-fs.js';

export async function resolveAnteaDirs(): Promise<{
  rootDir: string;
  sharedDir: string;
  projectsDir: string;
  calendarDir: string;
} | null> {
  const { workspacePath } = await readLocalConfig();
  if (!workspacePath || !(await fileExists(workspacePath))) {
    return null;
  }

  return {
    rootDir: resolveWorkspacePath(workspacePath, ANTEA_ROOT_DIR),
    sharedDir: resolveWorkspacePath(workspacePath, ANTEA_ROOT_DIR, ANTEA_SHARED_DIR),
    projectsDir: resolveWorkspacePath(workspacePath, ANTEA_ROOT_DIR, ANTEA_PROJECTS_DIR),
    calendarDir: resolveWorkspacePath(workspacePath, ANTEA_ROOT_DIR, ANTEA_CALENDAR_DIR),
  };
}

async function buildStatus(dirs: {
  rootDir: string;
  sharedDir: string;
  projectsDir: string;
  calendarDir: string;
}): Promise<AnteaWorkspaceStatus> {
  const [sharedDirExists, projectsDirExists, calendarDirExists] = await Promise.all([
    fileExists(dirs.sharedDir),
    fileExists(dirs.projectsDir),
    fileExists(dirs.calendarDir),
  ]);

  return {
    initialized: sharedDirExists && projectsDirExists && calendarDirExists,
    rootPath: dirs.rootDir,
    sharedDirExists,
    projectsDirExists,
    calendarDirExists,
  };
}

export function createAnteaWorkspaceHandlers(): RpcHandlerMap {
  return {
    'antea:getWorkspaceStatus': async (): Promise<AnteaWorkspaceStatus | null> => {
      const dirs = await resolveAnteaDirs();
      if (!dirs) return null;
      return buildStatus(dirs);
    },
    'antea:initWorkspace': async (): Promise<AnteaWorkspaceStatus> => {
      const dirs = await resolveAnteaDirs();
      if (!dirs) {
        throw new Error(
          'No hay ningún workspace válido configurado. Selecciona la carpeta de OneDrive primero.',
        );
      }

      await Promise.all([
        ensureDir(dirs.sharedDir),
        ensureDir(dirs.projectsDir),
        ensureDir(dirs.calendarDir),
      ]);
      await ensureCatalogFile(dirs.projectsDir);
      return buildStatus(dirs);
    },
  };
}
