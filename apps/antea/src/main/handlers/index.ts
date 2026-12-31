import type { RpcHandlerMap } from '@armali/runtime';
import { createCalendarioHandlers } from './calendario.js';
import { createDocumentsHandlers } from './documents.js';
import { createInstructionsHandlers } from './instructions.js';
import { createProyectosHandlers } from './proyectos.js';
import { createRisksHandlers } from './risks.js';
import { createAnteaWorkspaceHandlers } from './workspace.js';

/**
 * Composes all RPC handlers for Antea core and registered modules.
 */
export function createAnteaHandlers(): RpcHandlerMap {
  return {
    ...createAnteaWorkspaceHandlers(),
    ...createProyectosHandlers(),
    ...createDocumentsHandlers(),
    ...createRisksHandlers(),
    ...createInstructionsHandlers(),
    ...createCalendarioHandlers(),
  };
}
