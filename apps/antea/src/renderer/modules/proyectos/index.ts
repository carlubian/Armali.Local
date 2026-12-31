import type { AnteaModuleDefinition } from '../types.js';
import { ProyectosModule } from './ProyectosModule.js';

export const proyectosModule: AnteaModuleDefinition = {
  id: 'proyectos',
  name: 'Proyectos',
  group: 'Módulos',
  description: 'Gestión de programas, ejes, proyectos, documentación Markdown y riesgos.',
  icon: 'kanban',
  hue: 'iris',
  Component: ProyectosModule,
};
