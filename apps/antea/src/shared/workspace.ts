import { z } from 'zod';

export const ANTEA_ROOT_DIR = 'antea';
export const ANTEA_SHARED_DIR = '_shared';
export const ANTEA_PROJECTS_DIR = 'proyectos';
export const ANTEA_CALENDAR_DIR = 'calendario';

export const AnteaWorkspaceStatusSchema = z.object({
  initialized: z.boolean(),
  rootPath: z.string(),
  sharedDirExists: z.boolean(),
  projectsDirExists: z.boolean(),
  calendarDirExists: z.boolean(),
});

export type AnteaWorkspaceStatus = z.infer<typeof AnteaWorkspaceStatusSchema>;
