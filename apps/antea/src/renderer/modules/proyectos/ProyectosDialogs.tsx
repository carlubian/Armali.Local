import { useEffect, useMemo, useState } from 'react';
import { Button, Dialog, Icon, Pill, Select, TextField } from '@armali/ui';
import {
  formatCanonicalProjectId,
  formatProjectFolderName,
  type AxisProjectSummary,
  type Catalog,
  type ProjectStatus,
} from '../../../shared/proyectos.js';
import { PROJECT_STATUS_META, PROJECT_STATUS_OPTIONS } from './projectStatus.js';

export type ProyectosDialogState =
  | { kind: 'none' }
  | { kind: 'create-project'; defaultProgramId?: string; defaultAxisId?: string }
  | { kind: 'delete-project'; project: AxisProjectSummary };

interface ProyectosDialogsProps {
  dialog: ProyectosDialogState;
  catalog: Catalog;
  isPending: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onCreateProject: (input: {
    programId: string;
    axisId: string;
    name: string;
    status: ProjectStatus;
  }) => void;
  onCancelProject: (project: AxisProjectSummary) => void;
  onDeleteProject: (project: AxisProjectSummary) => void;
}

export function ProyectosDialogs({
  dialog,
  catalog,
  isPending,
  errorMessage,
  onClose,
  onCreateProject,
  onCancelProject,
  onDeleteProject,
}: ProyectosDialogsProps) {
  const [programId, setProgramId] = useState('');
  const [axisId, setAxisId] = useState('');
  const [name, setName] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('planeando');

  useEffect(() => {
    if (dialog.kind === 'create-project') {
      const initialProgram = dialog.defaultProgramId || catalog.programs[0]?.id || '';
      const validDefaultAxis =
        dialog.defaultAxisId &&
        catalog.axes.some((a) => a.id === dialog.defaultAxisId && a.programId === initialProgram)
          ? dialog.defaultAxisId
          : '';
      setProgramId(initialProgram);
      setAxisId(validDefaultAxis);
      setName('');
      setStatus('planeando');
    }
  }, [dialog, catalog.programs, catalog.axes]);

  const programOptions = useMemo(
    () =>
      catalog.programs.map((p) => ({
        value: p.id,
        label: `${p.id} · ${p.name}`,
        icon: 'folder' as const,
        hue: 'iris' as const,
      })),
    [catalog.programs],
  );

  const axisOptions = useMemo(() => {
    const filtered = catalog.axes.filter((a) => a.programId === programId);
    if (filtered.length === 0) {
      return [{ value: '', label: 'Este programa no tiene ejes' }];
    }
    return [
      { value: '', label: 'Selecciona un eje…' },
      ...filtered.map((a) => ({
        value: a.id,
        label: `${a.id} · ${a.name}`,
        icon: 'rows' as const,
        hue: 'sky' as const,
      })),
    ];
  }, [catalog.axes, programId]);

  // --- Create Project ---
  if (dialog.kind === 'create-project') {
    const nextNumericId = catalog.lastProjectId + 1;
    const trimmedName = name.trim();
    const canSubmit =
      Boolean(programId) && Boolean(axisId) && trimmedName.length > 0 && !isPending;
    const previewCanonicalId =
      programId && axisId ? formatCanonicalProjectId(programId, axisId, nextNumericId) : null;
    const previewFolder = formatProjectFolderName(nextNumericId, trimmedName || 'Nuevo proyecto');

    return (
      <Dialog
        open
        onClose={onClose}
        title="Nuevo proyecto"
        icon="plus-circle"
        hue="iris"
        width={500}
        footer={
          <>
            <Button variant="quiet" onClick={onClose} disabled={isPending}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              icon="plus-circle"
              disabled={!canSubmit}
              onClick={() =>
                onCreateProject({
                  programId,
                  axisId,
                  name: trimmedName,
                  status,
                })
              }
            >
              {isPending ? 'Creando...' : 'Crear proyecto'}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Programa"
              options={programOptions}
              value={programId}
              onChange={(nextProgram) => {
                setProgramId(nextProgram);
                setAxisId('');
              }}
              icon="folder"
            />
            <Select
              label="Eje"
              options={axisOptions}
              value={axisId}
              onChange={setAxisId}
              icon="rows"
            />
          </div>

          <TextField
            label="Nombre del proyecto"
            placeholder="Tarta de queso"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />

          <Select
            label="Estado inicial"
            options={PROJECT_STATUS_OPTIONS}
            value={status}
            onChange={(val) => setStatus(val as ProjectStatus)}
            icon={PROJECT_STATUS_META[status].icon}
          />

          <div
            className="flex flex-col gap-1.5 rounded-lg p-3 text-sm"
            style={{ background: 'var(--surface-2)', color: 'var(--ink-muted)' }}
          >
            <div className="flex items-center gap-2">
              <Icon name="info" size={16} />
              <span>
                ID asignado:{' '}
                <strong className="font-mono">
                  {previewCanonicalId ?? `??????-${String(nextNumericId).padStart(6, '0')}`}
                </strong>
              </span>
            </div>
            <span className="text-xs">
              Se creará{' '}
              <code>
                proyectos/{programId || 'AAAA'}/{axisId || 'BBBB'}/{previewFolder}/
              </code>{' '}
              con <code>project.yaml</code>, <code>risks.yaml</code>, <code>docs/</code> y{' '}
              <code>_agent/</code>.
            </span>
          </div>

          {errorMessage && (
            <div
              className="flex items-start gap-2 rounded-lg p-3 text-sm"
              style={{ background: 'var(--coral-soft)', color: 'var(--coral-ink)' }}
            >
              <Icon name="warning-circle" size={16} />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>
      </Dialog>
    );
  }

  // --- Delete Project (with safe "Cambiar a cancelado" option) ---
  if (dialog.kind === 'delete-project') {
    const { project } = dialog;
    const isAlreadyCanceled = project.status === 'cancelado';

    return (
      <Dialog
        open
        onClose={onClose}
        title={`Eliminar proyecto ${project.canonicalId ?? project.folderName}`}
        icon="trash"
        hue="coral"
        width={520}
        footer={
          <>
            <Button variant="quiet" onClick={onClose} disabled={isPending}>
              Volver
            </Button>
            {!isAlreadyCanceled && !project.hasMetadataError && (
              <Button
                variant="secondary"
                icon="x-circle"
                disabled={isPending}
                onClick={() => onCancelProject(project)}
              >
                Cambiar a cancelado
              </Button>
            )}
            <Button
              variant="danger"
              icon="trash"
              disabled={isPending}
              onClick={() => onDeleteProject(project)}
            >
              Eliminar definitivamente
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {project.canonicalId && (
              <Pill hue="iris" solid>
                <span className="font-mono">{project.canonicalId}</span>
              </Pill>
            )}
            <Pill hue={PROJECT_STATUS_META[project.status].hue} dot>
              {PROJECT_STATUS_META[project.status].label}
            </Pill>
          </div>

          <p className="text-body">
            ¿Qué deseas hacer con el proyecto <strong>{project.name}</strong>?
          </p>

          {!isAlreadyCanceled && !project.hasMetadataError && (
            <div
              className="flex items-start gap-2 rounded-lg p-3 text-sm"
              style={{ background: 'var(--surface-2)', color: 'var(--ink-muted)' }}
            >
              <Icon name="info" size={16} />
              <span>
                Como alternativa segura, puedes <strong>Cambiar a cancelado</strong> para conservar
                el histórico, sus documentos y su memoria de IA en OneDrive.
              </span>
            </div>
          )}

          <p className="text-sm" style={{ color: 'var(--coral-ink)' }}>
            <strong>Eliminar definitivamente</strong> borrará por completo la carpeta{' '}
            <code>proyectos/{project.relativePath}/</code> (incluyendo <code>project.yaml</code>,{' '}
            <code>risks.yaml</code>, <code>docs/</code> y <code>_agent/</code>). Esta acción no se
            puede deshacer.
          </p>

          {errorMessage && (
            <div
              className="flex items-start gap-2 rounded-lg p-3 text-sm"
              style={{ background: 'var(--coral-soft)', color: 'var(--coral-ink)' }}
            >
              <Icon name="warning-circle" size={16} />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>
      </Dialog>
    );
  }

  return null;
}
