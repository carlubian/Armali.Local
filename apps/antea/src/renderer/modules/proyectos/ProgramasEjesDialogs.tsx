import { useEffect, useMemo, useState } from 'react';
import { Button, Dialog, Icon, Pill, Select, TextField } from '@armali/ui';
import {
  FOUR_LETTER_CODE_REGEX,
  normalizeCode,
  type Axis,
  type AxisProjectSummary,
  type Catalog,
  type Program,
} from '../../../shared/proyectos.js';

export type ProgramasEjesDialogState =
  | { kind: 'none' }
  | { kind: 'create-program' }
  | { kind: 'edit-program'; program: Program }
  | { kind: 'delete-program'; program: Program }
  | { kind: 'create-axis'; defaultProgramId: string }
  | { kind: 'edit-axis'; axis: Axis }
  | { kind: 'delete-axis'; axis: Axis };

interface ProgramasEjesDialogsProps {
  dialog: ProgramasEjesDialogState;
  catalog: Catalog;
  axisProjects: Record<string, AxisProjectSummary[]>;
  isPending: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onCreateProgram: (input: { id: string; name: string }) => void;
  onUpdateProgram: (input: { currentId: string; id: string; name: string }) => void;
  onDeleteProgram: (input: { id: string }) => void;
  onCreateAxis: (input: { id: string; name: string; programId: string }) => void;
  onUpdateAxis: (input: { currentId: string; id: string; name: string; programId: string }) => void;
  onDeleteAxis: (input: { id: string; migrateToAxisId?: string }) => void;
}

function sanitizeCodeInput(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 4);
}

export function ProgramasEjesDialogs({
  dialog,
  catalog,
  axisProjects,
  isPending,
  errorMessage,
  onClose,
  onCreateProgram,
  onUpdateProgram,
  onDeleteProgram,
  onCreateAxis,
  onUpdateAxis,
  onDeleteAxis,
}: ProgramasEjesDialogsProps) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [programId, setProgramId] = useState('');
  const [migrateToAxisId, setMigrateToAxisId] = useState('');

  useEffect(() => {
    if (dialog.kind === 'create-program') {
      setCode('');
      setName('');
    } else if (dialog.kind === 'edit-program') {
      setCode(dialog.program.id);
      setName(dialog.program.name);
    } else if (dialog.kind === 'create-axis') {
      setCode('');
      setName('');
      setProgramId(dialog.defaultProgramId || catalog.programs[0]?.id || '');
    } else if (dialog.kind === 'edit-axis') {
      setCode(dialog.axis.id);
      setName(dialog.axis.name);
      setProgramId(dialog.axis.programId);
    } else if (dialog.kind === 'delete-axis') {
      const otherAxes = catalog.axes.filter((a) => a.id !== dialog.axis.id);
      setMigrateToAxisId(otherAxes[0]?.id ?? '');
    }
  }, [dialog, catalog.programs, catalog.axes]);

  const normalizedCode = normalizeCode(code);
  const codeValid = FOUR_LETTER_CODE_REGEX.test(normalizedCode);

  const ignoreCode =
    dialog.kind === 'edit-program'
      ? dialog.program.id
      : dialog.kind === 'edit-axis'
        ? dialog.axis.id
        : undefined;

  const codeCollision = useMemo(() => {
    if (!codeValid || normalizedCode === ignoreCode) return null;
    const prog = catalog.programs.find((p) => p.id === normalizedCode);
    if (prog) return `En uso por el programa "${prog.name}".`;
    const ax = catalog.axes.find((a) => a.id === normalizedCode);
    if (ax) return `En uso por el eje "${ax.name}".`;
    return null;
  }, [catalog.programs, catalog.axes, codeValid, normalizedCode, ignoreCode]);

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

  // --- Program Create / Edit ---
  if (dialog.kind === 'create-program' || dialog.kind === 'edit-program') {
    const isEdit = dialog.kind === 'edit-program';
    const currentId = isEdit ? dialog.program.id : null;
    const willRenameFolder = isEdit && currentId !== normalizedCode && codeValid;
    const canSubmit = codeValid && !codeCollision && name.trim().length > 0 && !isPending;

    return (
      <Dialog
        open
        onClose={onClose}
        title={isEdit ? `Editar programa ${dialog.program.id}` : 'Nuevo programa'}
        icon={isEdit ? 'pencil-simple' : 'plus-circle'}
        hue="iris"
        width={460}
        footer={
          <>
            <Button variant="quiet" onClick={onClose} disabled={isPending}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              disabled={!canSubmit}
              onClick={() => {
                if (isEdit) {
                  onUpdateProgram({
                    currentId: dialog.program.id,
                    id: normalizedCode,
                    name: name.trim(),
                  });
                } else {
                  onCreateProgram({ id: normalizedCode, name: name.trim() });
                }
              }}
            >
              {isEdit ? 'Guardar cambios' : 'Crear programa'}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <TextField
            label="Código (4 letras)"
            placeholder="FOOD"
            value={code}
            maxLength={4}
            onChange={(e) => setCode(sanitizeCodeInput(e.target.value))}
            hint="4 letras mayúsculas A-Z, único entre todos los programas y ejes."
            error={
              codeCollision ??
              (code.length > 0 && !codeValid ? 'Debe tener exactamente 4 letras (A-Z).' : undefined)
            }
          />
          <TextField
            label="Nombre del programa"
            placeholder="Alimentación y cocina"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          {willRenameFolder && (
            <div
              className="flex items-start gap-2 rounded-lg p-3 text-sm"
              style={{ background: 'var(--surface-2)', color: 'var(--ink-muted)' }}
            >
              <Icon name="info" size={16} />
              <span>
                La carpeta <code>proyectos/{currentId}/</code> se renombrará automáticamente a{' '}
                <code>proyectos/{normalizedCode}/</code> en OneDrive.
              </span>
            </div>
          )}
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

  // --- Program Delete ---
  if (dialog.kind === 'delete-program') {
    const childAxes = catalog.axes.filter((a) => a.programId === dialog.program.id);
    const hasAxes = childAxes.length > 0;

    return (
      <Dialog
        open
        onClose={onClose}
        title={`Eliminar programa ${dialog.program.id}`}
        icon={hasAxes ? 'warning' : 'trash'}
        hue={hasAxes ? 'butter' : 'coral'}
        width={460}
        footer={
          hasAxes ? (
            <Button variant="primary" onClick={onClose}>
              Entendido
            </Button>
          ) : (
            <>
              <Button variant="quiet" onClick={onClose} disabled={isPending}>
                Cancelar
              </Button>
              <Button
                variant="danger"
                icon="trash"
                disabled={isPending}
                onClick={() => onDeleteProgram({ id: dialog.program.id })}
              >
                Eliminar programa
              </Button>
            </>
          )
        }
      >
        <div className="flex flex-col gap-3">
          {hasAxes ? (
            <>
              <p className="text-body">
                No se puede eliminar el programa <strong>{dialog.program.name}</strong> (
                <code>{dialog.program.id}</code>) porque contiene{' '}
                <strong>{childAxes.length} eje(s)</strong>:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {childAxes.map((axis) => (
                  <Pill key={axis.id} hue="sky">
                    {axis.id} · {axis.name}
                  </Pill>
                ))}
              </div>
              <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>
                Elimina o mueve estos ejes a otro programa antes de eliminar{' '}
                <code>{dialog.program.id}</code>.
              </p>
            </>
          ) : (
            <p className="text-body">
              ¿Seguro que deseas eliminar el programa <strong>{dialog.program.name}</strong> (
              <code>{dialog.program.id}</code>)? Se eliminará también su carpeta{' '}
              <code>proyectos/{dialog.program.id}/</code> del workspace.
            </p>
          )}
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

  // --- Axis Create / Edit ---
  if (dialog.kind === 'create-axis' || dialog.kind === 'edit-axis') {
    const isEdit = dialog.kind === 'edit-axis';
    const willMoveFolder =
      isEdit &&
      codeValid &&
      (dialog.axis.id !== normalizedCode || dialog.axis.programId !== programId);
    const canSubmit =
      codeValid && !codeCollision && name.trim().length > 0 && Boolean(programId) && !isPending;

    return (
      <Dialog
        open
        onClose={onClose}
        title={isEdit ? `Editar eje ${dialog.axis.id}` : 'Nuevo eje'}
        icon={isEdit ? 'pencil-simple' : 'plus'}
        hue="sky"
        width={460}
        footer={
          <>
            <Button variant="quiet" onClick={onClose} disabled={isPending}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              disabled={!canSubmit}
              onClick={() => {
                if (isEdit) {
                  onUpdateAxis({
                    currentId: dialog.axis.id,
                    id: normalizedCode,
                    name: name.trim(),
                    programId,
                  });
                } else {
                  onCreateAxis({
                    id: normalizedCode,
                    name: name.trim(),
                    programId,
                  });
                }
              }}
            >
              {isEdit ? 'Guardar cambios' : 'Crear eje'}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Select
            label="Programa"
            options={programOptions}
            value={programId}
            onChange={setProgramId}
            icon="folder"
          />
          <TextField
            label="Código del eje (4 letras)"
            placeholder="DSRT"
            value={code}
            maxLength={4}
            onChange={(e) => setCode(sanitizeCodeInput(e.target.value))}
            hint="4 letras mayúsculas A-Z, único entre todos los programas y ejes."
            error={
              codeCollision ??
              (code.length > 0 && !codeValid ? 'Debe tener exactamente 4 letras (A-Z).' : undefined)
            }
          />
          <TextField
            label="Nombre del eje"
            placeholder="Postres"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          {willMoveFolder && (
            <div
              className="flex items-start gap-2 rounded-lg p-3 text-sm"
              style={{ background: 'var(--surface-2)', color: 'var(--ink-muted)' }}
            >
              <Icon name="info" size={16} />
              <span>
                La carpeta{' '}
                <code>
                  proyectos/{dialog.axis.programId}/{dialog.axis.id}/
                </code>{' '}
                se moverá a{' '}
                <code>
                  proyectos/{programId}/{normalizedCode}/
                </code>{' '}
                en OneDrive.
              </span>
            </div>
          )}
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

  // --- Axis Delete (with guided project migration) ---
  if (dialog.kind === 'delete-axis') {
    const projects = axisProjects[dialog.axis.id] ?? [];
    const hasProjects = projects.length > 0;
    const otherAxes = catalog.axes.filter((a) => a.id !== dialog.axis.id);
    const migrationOptions = otherAxes.map((axis) => {
      const prog = catalog.programs.find((p) => p.id === axis.programId);
      return {
        value: axis.id,
        label: `${axis.programId}/${axis.id} · ${axis.name}${prog ? ` (${prog.name})` : ''}`,
        icon: 'rows' as const,
        hue: 'sky' as const,
      };
    });

    const canConfirm = !isPending && (!hasProjects || Boolean(migrateToAxisId));

    return (
      <Dialog
        open
        onClose={onClose}
        title={`Eliminar eje ${dialog.axis.programId}/${dialog.axis.id}`}
        icon={hasProjects ? 'swap' : 'trash'}
        hue={hasProjects ? 'butter' : 'coral'}
        width={500}
        footer={
          <>
            <Button variant="quiet" onClick={onClose} disabled={isPending}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              icon={hasProjects ? 'swap' : 'trash'}
              disabled={!canConfirm}
              onClick={() =>
                onDeleteAxis({
                  id: dialog.axis.id,
                  migrateToAxisId: hasProjects ? migrateToAxisId : undefined,
                })
              }
            >
              {hasProjects ? `Migrar ${projects.length} proyecto(s) y eliminar` : 'Eliminar eje'}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {hasProjects ? (
            <>
              <p className="text-body">
                El eje <strong>{dialog.axis.name}</strong> (<code>{dialog.axis.id}</code>) contiene{' '}
                <strong>{projects.length} proyecto(s)</strong>. Para eliminarlo, selecciona el eje
                destino al que se moverán sus carpetas:
              </p>

              <div
                className="flex flex-col gap-1.5 rounded-lg p-3 max-h-40 overflow-y-auto"
                style={{ background: 'var(--surface-2)' }}
              >
                {projects.map((proj) => (
                  <div key={proj.folderName} className="flex items-center gap-2 text-sm">
                    <Icon name="folder" size={14} />
                    <code className="text-xs">{proj.folderName}</code>
                  </div>
                ))}
              </div>

              {migrationOptions.length > 0 ? (
                <Select
                  label="Eje destino para la migración"
                  options={migrationOptions}
                  value={migrateToAxisId}
                  onChange={setMigrateToAxisId}
                  icon="swap"
                />
              ) : (
                <div
                  className="flex items-start gap-2 rounded-lg p-3 text-sm"
                  style={{ background: 'var(--butter-soft)', color: 'var(--ink)' }}
                >
                  <Icon name="warning" size={16} />
                  <span>
                    No existe ningún otro eje disponible al que migrar estos proyectos. Crea otro
                    eje primero para poder eliminar este.
                  </span>
                </div>
              )}
            </>
          ) : (
            <p className="text-body">
              ¿Seguro que deseas eliminar el eje <strong>{dialog.axis.name}</strong> (
              <code>
                {dialog.axis.programId}/{dialog.axis.id}
              </code>
              )? No contiene proyectos y su carpeta se eliminará del workspace.
            </p>
          )}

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
