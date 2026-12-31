import { useMemo } from 'react';
import {
  ContextMenu,
  DataTable,
  ObjectCard,
  Pill,
  Window,
  type DataTableColumn,
  type MenuItem,
} from '@armali/ui';
import type { Axis, AxisProjectSummary, Catalog, Program } from '../../../shared/proyectos.js';

interface AxisRow {
  id: string;
  name: string;
  programId: string;
  projectCount: number;
  relativePath: string;
  axis: Axis;
}

interface ProgramasEjesViewProps {
  catalog: Catalog;
  axisProjects: Record<string, AxisProjectSummary[]>;
  isLoading: boolean;
  loadError: string | null;
  selectedProgramId: string | null;
  selectedAxisId: string | null;
  onSelectProgram: (programId: string) => void;
  onSelectAxis: (axisId: string | null) => void;
  onEditProgram: (program: Program) => void;
  onDeleteProgram: (program: Program) => void;
  onCreateAxis: (programId: string) => void;
  onEditAxis: (axis: Axis) => void;
  onDeleteAxis: (axis: Axis) => void;
}

export function ProgramasEjesView({
  catalog,
  axisProjects,
  isLoading,
  loadError,
  selectedProgramId,
  selectedAxisId,
  onSelectProgram,
  onSelectAxis,
  onEditProgram,
  onDeleteProgram,
  onCreateAxis,
  onEditAxis,
  onDeleteAxis,
}: ProgramasEjesViewProps) {
  const selectedProgram = useMemo(
    () => catalog.programs.find((p) => p.id === selectedProgramId) ?? null,
    [catalog.programs, selectedProgramId],
  );

  const axisRows = useMemo<AxisRow[]>(() => {
    if (!selectedProgram) return [];
    return catalog.axes
      .filter((a) => a.programId === selectedProgram.id)
      .map((axis) => ({
        id: axis.id,
        name: axis.name,
        programId: axis.programId,
        projectCount: (axisProjects[axis.id] ?? []).length,
        relativePath: `${axis.programId}/${axis.id}`,
        axis,
      }));
  }, [catalog.axes, axisProjects, selectedProgram]);

  const columns = useMemo<DataTableColumn<AxisRow>[]>(
    () => [
      {
        key: 'id',
        label: 'Código',
        width: 110,
        sortable: true,
        render: (row) => (
          <Pill hue="sky">
            <span className="font-mono">{row.id}</span>
          </Pill>
        ),
      },
      {
        key: 'name',
        label: 'Nombre del eje',
        sortable: true,
        render: (row) => <span className="font-medium">{row.name}</span>,
      },
      {
        key: 'projectCount',
        label: 'Proyectos',
        width: 130,
        align: 'end',
        sortable: true,
        render: (row) => (
          <Pill hue={row.projectCount > 0 ? 'mint' : 'neutral'} dot>
            {row.projectCount === 1 ? '1 proyecto' : `${row.projectCount} proyectos`}
          </Pill>
        ),
      },
      {
        key: 'relativePath',
        label: 'Carpeta',
        width: 150,
        render: (row) => (
          <code className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            {row.relativePath}
          </code>
        ),
      },
    ],
    [],
  );

  const getProgramMenu = (program: Program): MenuItem[] => [
    {
      label: 'Nuevo eje en este programa',
      icon: 'plus',
      hue: 'sky',
      onSelect: () => {
        onSelectProgram(program.id);
        onCreateAxis(program.id);
      },
    },
    { type: 'separator' },
    {
      label: 'Editar programa',
      icon: 'pencil-simple',
      onSelect: () => onEditProgram(program),
    },
    {
      label: 'Eliminar programa',
      icon: 'trash',
      danger: true,
      onSelect: () => onDeleteProgram(program),
    },
  ];

  const getAxisMenu = (row: AxisRow): MenuItem[] => [
    {
      label: 'Editar eje',
      icon: 'pencil-simple',
      onSelect: () => onEditAxis(row.axis),
    },
    {
      label: row.projectCount > 0 ? 'Migrar proyectos y eliminar…' : 'Eliminar eje',
      icon: row.projectCount > 0 ? 'swap' : 'trash',
      danger: true,
      onSelect: () => onDeleteAxis(row.axis),
    },
  ];

  if (loadError) {
    return (
      <Window title="Error al leer catalog.yaml" icon="warning-circle" hue="coral" active>
        <div className="flex flex-col gap-4 max-w-2xl">
          <p className="text-body">
            No se ha podido validar el catálogo de Programas y Ejes en disco. Si lo editaste
            manualmente, revisa el formato de <code>antea/proyectos/catalog.yaml</code> y pulsa{' '}
            <strong>Sincronizar</strong> en la cinta superior.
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

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full min-h-0">
      {/* Left pane: Programs */}
      <div className="lg:col-span-5 xl:col-span-4 min-h-0 flex flex-col">
        <Window
          title="Programas"
          icon="folder"
          hue="iris"
          meta={`${catalog.programs.length} ${catalog.programs.length === 1 ? 'programa' : 'programas'}`}
          active
          className="h-full"
        >
          {isLoading ? (
            <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>
              Cargando catálogo...
            </p>
          ) : catalog.programs.length === 0 ? (
            <div className="flex flex-col items-start gap-2 py-4">
              <p className="text-body" style={{ color: 'var(--ink-muted)' }}>
                Todavía no hay ningún programa creado. Usa <strong>Nuevo programa</strong> en la
                cinta superior para dar de alta el primero (código único de 4 letras, ej.{' '}
                <code>FOOD</code>).
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {catalog.programs.map((program) => {
                const childAxes = catalog.axes.filter((a) => a.programId === program.id);
                const projectTotal = childAxes.reduce(
                  (acc, axis) => acc + (axisProjects[axis.id]?.length ?? 0),
                  0,
                );
                const isSelected = program.id === selectedProgram?.id;

                return (
                  <ContextMenu key={program.id} items={() => getProgramMenu(program)}>
                    <ObjectCard
                      icon="folder"
                      hue="iris"
                      title={program.name}
                      meta={`${childAxes.length} ${childAxes.length === 1 ? 'eje' : 'ejes'} · ${projectTotal} ${projectTotal === 1 ? 'proyecto' : 'proyectos'}`}
                      selected={isSelected}
                      onClick={() => onSelectProgram(program.id)}
                      pills={
                        <Pill hue="iris" solid={isSelected}>
                          <span className="font-mono">{program.id}</span>
                        </Pill>
                      }
                    />
                  </ContextMenu>
                );
              })}
            </div>
          )}
        </Window>
      </div>

      {/* Right pane: Axes for selected Program */}
      <div className="lg:col-span-7 xl:col-span-8 min-h-0 flex flex-col">
        <Window
          title={
            selectedProgram ? `Ejes · ${selectedProgram.id} — ${selectedProgram.name}` : 'Ejes'
          }
          icon="rows"
          hue="sky"
          meta={
            selectedProgram
              ? `${axisRows.length} ${axisRows.length === 1 ? 'eje' : 'ejes'}`
              : undefined
          }
          active
          className="h-full"
        >
          {!selectedProgram ? (
            <div className="flex flex-col items-start gap-2 py-4">
              <p className="text-body" style={{ color: 'var(--ink-muted)' }}>
                Selecciona un programa a la izquierda o crea uno desde{' '}
                <strong>Nuevo programa</strong> en la cinta superior para gestionar sus ejes.
              </p>
            </div>
          ) : axisRows.length === 0 ? (
            <div className="flex flex-col items-start gap-2 py-4">
              <p className="text-body" style={{ color: 'var(--ink-muted)' }}>
                El programa <strong>{selectedProgram.name}</strong> (
                <code>{selectedProgram.id}</code>) todavía no tiene ejes. Usa{' '}
                <strong>Nuevo eje</strong> en la cinta superior para crear el primero dentro de{' '}
                <code>proyectos/{selectedProgram.id}/</code>.
              </p>
            </div>
          ) : (
            <DataTable<AxisRow>
              label={`Ejes de ${selectedProgram.name}`}
              columns={columns}
              rows={axisRows}
              selected={selectedAxisId ? [selectedAxisId] : []}
              onSelect={(ids) => onSelectAxis(ids.length > 0 ? String(ids[ids.length - 1]) : null)}
              menu={getAxisMenu}
              resetKey={selectedProgram.id}
            />
          )}
        </Window>
      </div>
    </div>
  );
}
