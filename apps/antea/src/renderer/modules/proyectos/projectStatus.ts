import type { Hue, IconName } from '@armali/ui';
import { PROJECT_STATUSES, type ProjectStatus } from '../../../shared/proyectos.js';

export interface ProjectStatusMeta {
  value: ProjectStatus;
  label: string;
  icon: IconName;
  hue: Hue;
}

export const PROJECT_STATUS_META: Record<ProjectStatus, ProjectStatusMeta> = {
  planeando: {
    value: 'planeando',
    label: 'Planeando',
    icon: 'clock',
    hue: 'sky',
  },
  activo: {
    value: 'activo',
    label: 'Activo',
    icon: 'play',
    hue: 'mint',
  },
  'en pausa': {
    value: 'en pausa',
    label: 'En pausa',
    icon: 'pause',
    hue: 'butter',
  },
  completado: {
    value: 'completado',
    label: 'Completado',
    icon: 'check-circle',
    hue: 'iris',
  },
  cancelado: {
    value: 'cancelado',
    label: 'Cancelado',
    icon: 'x-circle',
    hue: 'coral',
  },
};

export const PROJECT_STATUS_OPTIONS = PROJECT_STATUSES.map((status) => ({
  value: status,
  label: PROJECT_STATUS_META[status].label,
  icon: PROJECT_STATUS_META[status].icon,
  hue: PROJECT_STATUS_META[status].hue,
}));

export type ProjectSubpage = 'docs' | 'risks' | 'ai';

export const PROJECT_SUBPAGE_META: Record<
  ProjectSubpage,
  { label: string; icon: IconName; hue: Hue; phaseLabel: string; description: string }
> = {
  docs: {
    label: 'Documentos',
    icon: 'files',
    hue: 'sky',
    phaseLabel: 'Fase 3',
    description:
      'Aquí se gestionará el árbol de carpetas y documentos Markdown del proyecto dentro de docs/, con visor/editor integrado y sincronización en caliente.',
  },
  risks: {
    label: 'Análisis de riesgos',
    icon: 'warning',
    hue: 'apricot',
    phaseLabel: 'Fase 4',
    description:
      'Aquí se gestionará la matriz de riesgos en risks.yaml con cálculo automático de nivel (probabilidad × severidad × mitigación) y planes de mitigación.',
  },
  ai: {
    label: 'Instrucciones IA',
    icon: 'lightning',
    hue: 'orchid',
    phaseLabel: 'Fase 5',
    description:
      'Aquí se editarán las instrucciones jerárquicas (Globales, Programa, Eje) y la memoria del proyecto en _agent/ para agentes de IA externos.',
  },
};
