import type { RpcHandlerMap } from '@armali/runtime';
import {
  getCalendarMonth,
  openCalendarFolderInExplorer,
  updateCalendarDay,
} from '../services/calendario-fs.js';
import { resolveAnteaDirs } from './workspace.js';

async function requireCalendarDir(): Promise<string> {
  const dirs = await resolveAnteaDirs();
  if (!dirs) {
    throw new Error(
      'No hay ningún workspace válido configurado. Selecciona la carpeta de OneDrive primero.',
    );
  }
  return dirs.calendarDir;
}

export function createCalendarioHandlers(): RpcHandlerMap {
  return {
    'calendario:getMonth': async (input: unknown) => {
      const calendarDir = await requireCalendarDir();
      return getCalendarMonth(calendarDir, input);
    },
    'calendario:updateDay': async (input: unknown) => {
      const calendarDir = await requireCalendarDir();
      return updateCalendarDay(calendarDir, input);
    },
    'calendario:openFolder': async () => {
      const calendarDir = await requireCalendarDir();
      return openCalendarFolderInExplorer(calendarDir);
    },
  };
}
