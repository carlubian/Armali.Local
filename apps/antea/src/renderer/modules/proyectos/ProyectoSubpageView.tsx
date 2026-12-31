import { Pill, Window } from '@armali/ui';
import type { AxisProjectSummary } from '../../../shared/proyectos.js';
import { PROJECT_STATUS_META, PROJECT_SUBPAGE_META, type ProjectSubpage } from './projectStatus.js';

interface ProyectoSubpageViewProps {
  project: AxisProjectSummary;
  subpage: ProjectSubpage;
}

export function ProyectoSubpageView({ project, subpage }: ProyectoSubpageViewProps) {
  const meta = PROJECT_SUBPAGE_META[subpage];
  const statusMeta = PROJECT_STATUS_META[project.status];

  return (
    <Window
      title={`${meta.label} · ${project.canonicalId ?? project.folderName} — ${project.name}`}
      icon={meta.icon}
      hue={meta.hue}
      meta={project.relativePath}
      active
      className="h-full"
    >
      <div className="flex flex-col gap-4 max-w-2xl">
        <div className="flex flex-wrap items-center gap-2">
          {project.canonicalId && (
            <Pill hue="iris" solid>
              <span className="font-mono">{project.canonicalId}</span>
            </Pill>
          )}
          <Pill hue={statusMeta.hue} icon={statusMeta.icon} dot>
            {statusMeta.label}
          </Pill>
          <Pill hue={meta.hue}>{meta.phaseLabel}</Pill>
        </div>

        <p className="text-body" style={{ color: 'var(--ink-muted)' }}>
          {meta.description}
        </p>

        <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>
          Usa el botón <strong>Volver</strong> en la barra superior para regresar al árbol de
          proyectos.
        </p>
      </div>
    </Window>
  );
}
