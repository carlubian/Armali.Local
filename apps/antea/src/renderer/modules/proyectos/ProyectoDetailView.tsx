import { useEffect, useMemo, useState } from 'react';
import { Button, Icon, Pill, Select, TextField, Window } from '@armali/ui';
import {
  formatCanonicalProjectId,
  formatProjectFolderName,
  type AxisProjectSummary,
  type Catalog,
  type ProjectStatus,
} from '../../../shared/proyectos.js';
import { PROJECT_STATUS_META, PROJECT_STATUS_OPTIONS } from './projectStatus.js';

interface ProyectoDetailViewProps {
  catalog: Catalog;
  project: AxisProjectSummary | null;
  isLoading: boolean;
  loadError: string | null;
  isSaving: boolean;
  isMigrating: boolean;
  actionError: string | null;
  onUpdateProject: (input: {
    programId: string;
    axisId: string;
    folderName: string;
    name: string;
    status: ProjectStatus;
  }) => void;
  onMigrateProject: (input: {
    programId: string;
    axisId: string;
    folderName: string;
    targetAxisId: string;
  }) => void;
}

function formatDateLabel(iso: string | null): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('es-ES', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function ProyectoDetailView({
  catalog,
  project,
  isLoading,
  loadError,
  isSaving,
  isMigrating,
  actionError,
  onUpdateProject,
  onMigrateProject,
}: ProyectoDetailViewProps) {
  const [name, setName] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('planeando');
  const [targetProgramId, setTargetProgramId] = useState('');
  const [targetAxisId, setTargetAxisId] = useState('');

  useEffect(() => {
    if (!project) {
      setName('');
      setStatus('planeando');
      setTargetProgramId('');
      setTargetAxisId('');
      return;
    }
    setName(project.name);
    setStatus(project.status);
    setTargetProgramId(project.programId);
    setTargetAxisId(project.axisId);
  }, [project]);

  const currentProgram = useMemo(
    () => (project ? catalog.programs.find((p) => p.id === project.programId) ?? null : null),
    [catalog.programs, project],
  );

  const currentAxis = useMemo(
    () => (project ? catalog.axes.find((a) => a.id === project.axisId) ?? null : null),
    [catalog.axes, project],
  );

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

  const targetAxesForProgram = useMemo(
    () => catalog.axes.filter((a) => a.programId === targetProgramId),
    [catalog.axes, targetProgramId],
  );

  const targetAxisOptions = useMemo(
    () =>
      targetAxesForProgram.map((a) => ({
        value: a.id,
        label: `${a.id} · ${a.name}`,
        icon: 'rows' as const,
        hue: 'sky' as const,
      })),
    [targetAxesForProgram],
  );

  if (loadError) {
    return (
      <Window title="Error al leer el catálogo" icon="warning-circle" hue="coral" active>
        <div className="flex flex-col gap-4 max-w-2xl">
          <p className="text-body">
            No se ha podido cargar el árbol de proyectos. Revisa el archivo{' '}
            <code>antea/proyectos/catalog.yaml</code> y pulsa <strong>Sincronizar</strong> en la
            cinta superior.
          </p>
          <pre
            className="rounded-lg p-3 text-xs overflow-x-auto whitespace-pre-wrap"
            style={{ background: 'var(--coral-soft)', color: 'var(--coral-ink)' }}
          >
            {loadError}
          </pre>
        </div>
      </Window>
    );
  }

  if (isLoading) {
    return (
      <Window title="Proyectos" icon="kanban" hue="iris" active>
        <p className="text-body" style={{ color: 'var(--ink-muted)' }}>
          Cargando proyectos...
        </p>
      </Window>
    );
  }

  if (catalog.programs.length === 0 || catalog.axes.length === 0) {
    return (
      <Window title="Primeros pasos" icon="kanban" hue="iris" active>
        <div className="flex flex-col gap-3 max-w-2xl">
          <p className="text-body" style={{ color: 'var(--ink-muted)' }}>
            Para crear tu primer proyecto necesitas al menos un <strong>Programa</strong> y un{' '}
            <strong>Eje</strong>. Entra en la pestaña <strong>Programas / Ejes</strong> en la barra
            superior para definir la estructura de 4 letras.
          </p>
        </div>
      </Window>
    );
  }

  if (!project) {
    return (
      <Window title="Proyectos" icon="kanban" hue="iris" active>
        <div className="flex flex-col gap-3 max-w-2xl">
          <p className="text-body" style={{ color: 'var(--ink-muted)' }}>
            Selecciona un proyecto en el árbol de la izquierda para ver y editar su ficha, o usa{' '}
            <strong>Nuevo proyecto</strong> en la cinta superior para dar de alta uno nuevo.
          </p>
        </div>
      </Window>
    );
  }

  const statusMeta = PROJECT_STATUS_META[project.status];
  const trimmedName = name.trim();
  const isDirty = trimmedName !== project.name || status !== project.status;
  const canSave = !project.hasMetadataError && isDirty && trimmedName.length > 0 && !isSaving;

  const previewFolderName =
    project.numericId != null && trimmedName.length > 0
      ? formatProjectFolderName(project.numericId, trimmedName)
      : project.folderName;
  const willRenameFolder = previewFolderName !== project.folderName;

  const otherAxesAvailable = catalog.axes.length > 1;
  const canMigrate =
    otherAxesAvailable &&
    Boolean(targetAxisId) &&
    targetAxisId !== project.axisId &&
    !isMigrating;

  const targetAxisObj = catalog.axes.find((a) => a.id === targetAxisId) ?? null;
  const previewMigratedCanonicalId =
    canMigrate && targetAxisObj && project.numericId != null
      ? formatCanonicalProjectId(targetAxisObj.programId, targetAxisObj.id, project.numericId)
      : null;

  return (
    <Window
      title={project.canonicalId ? `${project.canonicalId} · ${project.name}` : project.name}
      icon="kanban"
      hue="iris"
      meta={project.relativePath}
      active
      className="h-full"
    >
      <div className="flex flex-col gap-6 max-w-3xl">
        {/* Read-only summary header */}
        <div
          className="flex flex-col gap-3 rounded-xl p-4"
          style={{ background: 'var(--surface-2)', border: '1px solid var(--hairline)' }}
        >
          <div className="flex flex-wrap items-center gap-2">
            {project.canonicalId && (
              <Pill hue="iris" solid>
                <span className="font-mono">{project.canonicalId}</span>
              </Pill>
            )}
            <Pill hue={statusMeta.hue} icon={statusMeta.icon} dot>
              {statusMeta.label}
            </Pill>
            <Pill hue="neutral">
              {currentProgram ? `${currentProgram.id} · ${currentProgram.name}` : project.programId}{' '}
              → {currentAxis ? `${currentAxis.id} · ${currentAxis.name}` : project.axisId}
            </Pill>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="flex flex-col gap-0.5">
              <span style={{ color: 'var(--ink-muted)' }}>Ruta relativa</span>
              <code className="break-all">{project.relativePath}</code>
            </div>
            <div className="flex flex-col gap-0.5">
              <span style={{ color: 'var(--ink-muted)' }}>Creado</span>
              <span>{formatDateLabel(project.createdAt)}</span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span style={{ color: 'var(--ink-muted)' }}>Última actualización</span>
              <span>{formatDateLabel(project.updatedAt)}</span>
            </div>
          </div>
        </div>

        {project.hasMetadataError && (
          <div
            className="flex items-start gap-2 rounded-lg p-3 text-sm"
            style={{ background: 'var(--coral-soft)', color: 'var(--coral-ink)' }}
          >
            <Icon name="warning-circle" size={16} />
            <span>
              Este proyecto tiene un error en <code>project.yaml</code>:{' '}
              {project.metadataError ?? 'archivo ausente o inválido'}. Corrígelo en disco y pulsa{' '}
              <strong>Sincronizar</strong> en la cinta superior.
            </span>
          </div>
        )}

        {actionError && (
          <div
            className="flex items-start gap-2 rounded-lg p-3 text-sm"
            style={{ background: 'var(--coral-soft)', color: 'var(--coral-ink)' }}
          >
            <Icon name="warning-circle" size={16} />
            <span>{actionError}</span>
          </div>
        )}

        {/* Section 1: Editable project metadata */}
        <form
          className="flex flex-col gap-4 rounded-xl p-4"
          style={{ background: 'var(--surface-1)', border: '1px solid var(--hairline)' }}
          onSubmit={(e) => {
            e.preventDefault();
            if (!canSave) return;
            onUpdateProject({
              programId: project.programId,
              axisId: project.axisId,
              folderName: project.folderName,
              name: trimmedName,
              status,
            });
          }}
        >
          <div className="flex items-center gap-2">
            <Icon name="pencil-simple" size={18} />
            <h3 className="text-heading">Ficha del proyecto</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <TextField
                label="Nombre del proyecto"
                value={name}
                disabled={Boolean(project.hasMetadataError) || isSaving}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nombre descriptivo del proyecto"
              />
            </div>
            <div>
              <Select
                label="Estado"
                options={PROJECT_STATUS_OPTIONS}
                value={status}
                onChange={(val) => setStatus(val as ProjectStatus)}
                icon={PROJECT_STATUS_META[status].icon}
              />
            </div>
          </div>

          {willRenameFolder && (
            <div
              className="flex items-start gap-2 rounded-lg p-3 text-sm"
              style={{ background: 'var(--surface-2)', color: 'var(--ink-muted)' }}
            >
              <Icon name="info" size={16} />
              <span>
                Al guardar, la carpeta en OneDrive se renombrará a{' '}
                <code>
                  {project.programId}/{project.axisId}/{previewFolderName}
                </code>
                .
              </span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="quiet"
              disabled={!isDirty || isSaving}
              onClick={() => {
                setName(project.name);
                setStatus(project.status);
              }}
            >
              Descartar
            </Button>
            <Button type="submit" variant="primary" icon="check" disabled={!canSave}>
              {isSaving ? 'Guardando...' : 'Guardar cambios'}
            </Button>
          </div>
        </form>

        {/* Section 2: Migrate project to another axis */}
        <div
          className="flex flex-col gap-4 rounded-xl p-4"
          style={{ background: 'var(--surface-1)', border: '1px solid var(--hairline)' }}
        >
          <div className="flex items-center gap-2">
            <Icon name="swap" size={18} />
            <h3 className="text-heading">Migrar a otro eje</h3>
          </div>

          {!otherAxesAvailable ? (
            <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>
              Solo existe un eje en el catálogo. Crea otro eje en{' '}
              <strong>Programas / Ejes</strong> para poder migrar este proyecto.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Select
                  label="Programa destino"
                  options={programOptions}
                  value={targetProgramId}
                  onChange={(nextProg) => {
                    setTargetProgramId(nextProg);
                    setTargetAxisId('');
                  }}
                  icon="folder"
                />
                <Select
                  label="Eje destino"
                  options={
                    targetAxisOptions.length > 0
                      ? [
                          { value: '', label: 'Selecciona un eje…' },
                          ...targetAxisOptions,
                        ]
                      : [{ value: '', label: 'Este programa no tiene ejes' }]
                  }
                  value={targetAxisId}
                  onChange={setTargetAxisId}
                  icon="rows"
                />
              </div>

              {canMigrate && targetAxisObj && (
                <div
                  className="flex items-start gap-2 rounded-lg p-3 text-sm"
                  style={{ background: 'var(--surface-2)', color: 'var(--ink-muted)' }}
                >
                  <Icon name="info" size={16} />
                  <span>
                    La carpeta se moverá a{' '}
                    <code>
                      {targetAxisObj.programId}/{targetAxisObj.id}/{project.folderName}
                    </code>
                    {previewMigratedCanonicalId && (
                      <>
                        {' '}
                        y su identificador canónico pasará a ser{' '}
                        <strong className="font-mono">{previewMigratedCanonicalId}</strong>
                      </>
                    )}
                    .
                  </span>
                </div>
              )}

              <div className="flex items-center justify-end">
                <Button
                  type="button"
                  variant="secondary"
                  icon="swap"
                  disabled={!canMigrate}
                  onClick={() => {
                    if (!canMigrate) return;
                    onMigrateProject({
                      programId: project.programId,
                      axisId: project.axisId,
                      folderName: project.folderName,
                      targetAxisId,
                    });
                  }}
                >
                  {isMigrating ? 'Migrando...' : 'Migrar proyecto'}
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </Window>
  );
}
