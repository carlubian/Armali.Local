import type { AnteaModuleDefinition } from '../types.js';
import { CalendarioModule } from './CalendarioModule.js';

export const calendarioModule: AnteaModuleDefinition = {
  id: 'calendario',
  name: 'Calendario',
  group: 'Módulos',
  description: 'Registro diario de descanso, teletrabajo, viajes fuera de casa y notas diarias.',
  icon: 'calendar-dots',
  hue: 'sky',
  Component: CalendarioModule,
};
