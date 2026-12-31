import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  AppFrame,
  DataTable,
  Icon,
  Pill,
  Ribbon,
  Select,
  TopBar,
  Window,
  type DataTableColumn,
  type MenuItem,
  type RibbonTab,
} from '@armali/ui';
import type { RuntimeMode } from '@armali/runtime';
import type { AxisProjectSummary } from '../../../../shared/proyectos.js';
import {
  RISK_CRITICAL_THRESHOLD,
  RISK_WARNING_THRESHOLD,
  calculateRiskLevel,
  getRiskSeverityBand,
  type RiskCategory,
  type RiskItem,
  type RiskSeverityBand,
} from '../../../../shared/risks.js';
import type { AnteaSyncState } from '../../types.js';
import {
  RISK_CATEGORY_META,
  RISK_CATEGORY_OPTIONS,
  RISK_SEVERITY_BAND_META,
} from './riskMeta.js';
import { ProjectRisksDialogs, type ProjectRisksDialogState } from './ProjectRisksDialogs.js';
import { useProjectRisks } from './useProjectRisks.js';

interface ProjectRisksWorkspaceProps {
  project: AxisProjectSummary;
  mode: RuntimeMode;
  launcherOpen: boolean;
  sync: AnteaSyncState;
  statusBar: ReactNode;
  isInitializingWorkspace: boolean;
  onOpenLauncher: () => void;
  onBack: () => void;
  onPickWorkspace: () => void;
  onRefreshWorkspace: () => void;
  onNotify: (toast: { title: string; hue: 'mint' | 'coral' }) => void;
}

interface RiskRow {
  id: string;
  title: string;
  category: RiskCategory;
  probability: number;
  severity: number;
  mitigation: number;
  level: number;
  band: RiskSeverityBand;
  hasPlan: boolean;
  risk: RiskItem;
}

type RiskSortKey = 'title' | 'category' | 'probability' | 'severity' | 'mitigation' | 'level';

const ALL_CATEGORIES_VALUE = '__all__';

export function ProjectRisksWorkspace({
  project,
  mode,
  launcherOpen,
  sync,
  statusBar,
  isInitializingWorkspace,
  onOpenLauncher,
  onBack,
  onPickWorkspace,
  onRefreshWorkspace,
  onNotify,
}: ProjectRisksWorkspaceProps) {
  const projectRef = useMemo(
    () => ({
      programId: project.programId,
      axisId: project.axisId,
      folderName: project.folderName,
    }),
    [project.programId, project.axisId, project.folderName],
  );

  const { risksQuery, createRisk, updateRisk, updateMitigationPlan, deleteRisk } =
    useProjectRisks(projectRef);

  const [selectedRiskId, setSelectedRiskId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>(ALL_CATEGORIES_VALUE);
  const [sort, setSort] = useState<{ key: RiskSortKey; dir: 'asc' | 'desc' }>({
    key: 'level',
    dir: 'desc',
  });
  const [dialog, setDialog] = useState<ProjectRisksDialogState>({ kind: 'none' });
  const [dialogError, setDialogError] = useState<string | null>(null);

  const risks = risksQuery.data?.risks ?? [];

  const allRows = useMemo<RiskRow[]>(
    () =>
      risks.map((risk) => {
        const level = calculateRiskLevel(risk);
        return {
          id: risk.id,
          title: risk.title,
          category: risk.category,
          probability: risk.probability,
          severity: risk.severity,
          mitigation: risk.mitigation,
          level,
          band: getRiskSeverityBand(level),
          hasPlan: risk.mitigationPlan.trim().length > 0,
          risk,
        };
      }),
    [risks],
  );

  const filteredAndSortedRows = useMemo<RiskRow[]>(() => {
    const filtered =
      categoryFilter === ALL_CATEGORIES_VALUE
        ? allRows
        : allRows.filter((row) => row.category === categoryFilter);

    const direction = sort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sort.key) {
        case 'title':
          return a.title.localeCompare(b.title, 'es') * direction;
        case 'category':
          return a.category.localeCompare(b.category, 'es') * direction;
        case 'probability':
          return (a.probability - b.probability) * direction || b.level - a.level;
        case 'severity':
          return (a.severity - b.severity) * direction || b.level - a.level;
        case 'mitigation':
          return (a.mitigation - b.mitigation) * direction || b.level - a.level;
        case 'level':
        default:
          return (a.level - b.level) * direction || a.title.localeCompare(b.title, 'es');
      }
    });
  }, [allRows, categoryFilter, sort]);

  // Keep selectedRiskId valid as risks or filter change.
  useEffect(() => {
    if (!selectedRiskId) return;
    if (!filteredAndSortedRows.some((row) => row.id === selectedRiskId)) {
      setSelectedRiskId(null);
    }
  }, [filteredAndSortedRows, selectedRiskId]);

  const selectedRisk = useMemo(
    () => risks.find((r) => r.id === selectedRiskId) ?? null,
    [risks, selectedRiskId],
  );

  const summaryCounts = useMemo(() => {
    let high = 0;
    let medium = 0;
    let low = 0;
    for (const row of allRows) {
      if (row.band === 'high') high++;
      else if (row.band === 'medium') medium++;
      else low++;
    }
    return { total: allRows.length, high, medium, low };
  }, [allRows]);

  const openDialog = useCallback((next: ProjectRisksDialogState) => {
    setDialogError(null);
    setDialog(next);
  }, []);

  const closeDialog = useCallback(() => {
    setDialogError(null);
    setDialog({ kind: 'none' });
  }, []);

  const columns = useMemo<DataTableColumn<RiskRow>[]>(
    () => [
      {
        key: 'title',
        label: 'Título',
        sortable: true,
        render: (row) => (
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-medium truncate">{row.title}</span>
            {row.hasPlan && (
              <span
                className="inline-flex items-center shrink-0"
                title="Tiene plan de mitigación definido"
                style={{ color: 'var(--sky-ink)' }}
              >
                <Icon name="clipboard-text" size={14} />
              </span>
            )}
          </div>
        ),
      },
      {
        key: 'category',
        label: 'Categoría',
        width: 155,
        sortable: true,
        render: (row) => {
          const catMeta = RISK_CATEGORY_META[row.category];
          return (
            <Pill hue={catMeta.hue} icon={catMeta.icon}>
              {catMeta.label}
            </Pill>
          );
        },
      },
      {
        key: 'probability',
        label: 'Probabilidad',
        width: 120,
        align: 'end',
        sortable: true,
        render: (row) => <span className="font-mono">{row.probability} / 5</span>,
      },
      {
        key: 'severity',
        label: 'Severidad',
        width: 110,
        align: 'end',
        sortable: true,
        render: (row) => <span className="font-mono">{row.severity} / 5</span>,
      },
      {
        key: 'mitigation',
        label: 'Mitigación',
        width: 110,
        align: 'end',
        sortable: true,
        render: (row) => <span className="font-mono">{row.mitigation} / 5</span>,
      },
      {
        key: 'level',
        label: 'Nivel de riesgo',
        width: 165,
        align: 'end',
        sortable: true,
        render: (row) => {
          const bandMeta = RISK_SEVERITY_BAND_META[row.band];
          return (
            <Pill hue={bandMeta.hue} icon={bandMeta.icon} solid={bandMeta.solid}>
              <span className="font-mono">{row.level}</span> · {bandMeta.label}
            </Pill>
          );
        },
      },
    ],
    [],
  );

  const getRowMenu = useCallback(
    (row: RiskRow): MenuItem[] => [
      {
        label: 'Plan de mitigación…',
        icon: 'clipboard-text',
        hue: 'sky',
        onSelect: () => {
          setSelectedRiskId(row.id);
          openDialog({ kind: 'mitigation-plan', risk: row.risk });
        },
      },
      {
        label: 'Editar riesgo…',
        icon: 'pencil-simple',
        onSelect: () => {
          setSelectedRiskId(row.id);
          openDialog({ kind: 'edit-risk', risk: row.risk });
        },
      },
      { type: 'separator' },
      {
        label: 'Eliminar riesgo',
        icon: 'trash',
        danger: true,
        onSelect: () => {
          setSelectedRiskId(row.id);
          openDialog({ kind: 'delete-risk', risk: row.risk });
        },
      },
    ],
    [openDialog],
  );

  const categoryFilterOptions = useMemo(
    () => [
      {
        value: ALL_CATEGORIES_VALUE,
        label: 'Todas las categorías',
        icon: 'funnel' as const,
      },
      ...RISK_CATEGORY_OPTIONS,
    ],
    [],
  );

  const ribbonTabs = useMemo<RibbonTab[]>(
    () => [
      {
        id: 'risks-home',
        label: 'Inicio',
        groups: [
          {
            id: 'risks-crud',
            label: 'Riesgos',
            items: [
              {
                label: 'Nuevo riesgo',
                icon: 'plus-circle',
                hue: 'apricot',
                onSelect: () => openDialog({ kind: 'create-risk' }),
              },
              {
                label: 'Editar',
                icon: 'pencil-simple',
                disabled: !selectedRisk,
                onSelect: () => {
                  if (selectedRisk) openDialog({ kind: 'edit-risk', risk: selectedRisk });
                },
              },
              {
                label: 'Plan de mitigación',
                icon: 'clipboard-text',
                hue: 'sky',
                disabled: !selectedRisk,
                onSelect: () => {
                  if (selectedRisk) openDialog({ kind: 'mitigation-plan', risk: selectedRisk });
                },
              },
              {
                label: 'Eliminar',
                icon: 'trash',
                hue: 'coral',
                disabled: !selectedRisk,
                onSelect: () => {
                  if (selectedRisk) openDialog({ kind: 'delete-risk', risk: selectedRisk });
                },
              },
            ],
          },
          {
            id: 'risks-workspace',
            label: 'Workspace',
            items: [
              {
                label: 'Carpeta OneDrive',
                icon: 'folder-open',
                hue: 'sky',
                onSelect: onPickWorkspace,
              },
              {
                label: 'Sincronizar',
                icon: 'arrow-u-up-right',
                hue: 'mint',
                disabled: isInitializingWorkspace,
                onSelect: onRefreshWorkspace,
              },
            ],
          },
        ],
      },
    ],
    [selectedRisk, isInitializingWorkspace, openDialog, onPickWorkspace, onRefreshWorkspace],
  );

  const topBar = (
    <TopBar
      app={{ name: 'Análisis de riesgos', icon: 'warning', hue: 'iris' }}
      onLauncher={onOpenLauncher}
      launcherOpen={launcherOpen}
      nav={[{ id: 'back', label: 'Volver', icon: 'arrow-u-up-left' }]}
      onNavigate={(id) => {
        if (id === 'back') onBack();
      }}
      end={
        <div className="flex items-center gap-2">
          <Pill hue="iris" solid>
            <span className="font-mono">{project.canonicalId ?? project.folderName}</span>
            {' · '}
            {project.name}
          </Pill>
          <Pill hue={sync.connected ? 'mint' : 'neutral'} dot>
            {sync.connected ? 'Sync activo' : 'Sin sync'}
          </Pill>
          <Pill hue={mode === 'electron' ? 'iris' : 'sky'} dot>
            {mode === 'electron' ? 'Electron' : 'Web Debug'}
          </Pill>
        </div>
      }
    />
  );

  const ribbon = <Ribbon tabs={ribbonTabs} />;

  const loadError =
    risksQuery.error instanceof Error
      ? risksQuery.error.message
      : risksQuery.error
        ? String(risksQuery.error)
        : null;

  const isMutating =
    createRisk.isPending ||
    updateRisk.isPending ||
    updateMitigationPlan.isPending ||
    deleteRisk.isPending;

  const windowMeta = useMemo(() => {
    const parts = [
      `${summaryCounts.total} ${summaryCounts.total === 1 ? 'riesgo' : 'riesgos'}`,
    ];
    if (summaryCounts.high > 0) {
      parts.push(`${summaryCounts.high} ${summaryCounts.high === 1 ? 'crítico' : 'críticos'}`);
    }
    if (summaryCounts.medium > 0) {
      parts.push(`${summaryCounts.medium} ${summaryCounts.medium === 1 ? 'medio' : 'medios'}`);
    }
    return parts.join(' · ');
  }, [summaryCounts]);

  return (
    <>
      <AppFrame topBar={topBar} ribbon={ribbon} statusBar={statusBar}>
        {loadError ? (
          <Window title="Error al leer risks.yaml" icon="warning-circle" hue="coral" active>
            <div className="flex flex-col gap-4 max-w-2xl">
              <p className="text-body">
                No se ha podido validar el archivo de riesgos en disco. Si lo editaste manualmente,
                revisa el formato de <code>{project.relativePath}/risks.yaml</code> y pulsa{' '}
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
        ) : (
          <Window
            title={`Análisis de riesgos · ${project.name}`}
            icon="warning"
            hue="apricot"
            meta={windowMeta}
            active
            className="h-full"
          >
            <div className="flex flex-col gap-4 h-full min-h-0">
              {/* Summary legend & category filter */}
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span style={{ color: 'var(--ink-muted)' }}>
                    Nivel = Probabilidad × Severidad × Mitigación (5 = peor caso):
                  </span>
                  <Pill hue="mint" icon="check-circle">
                    &lt; {RISK_WARNING_THRESHOLD} Bajo ({summaryCounts.low})
                  </Pill>
                  <Pill hue="butter" icon="warning">
                    ≥ {RISK_WARNING_THRESHOLD} Medio ({summaryCounts.medium})
                  </Pill>
                  <Pill hue="coral" icon="warning-circle" solid>
                    ≥ {RISK_CRITICAL_THRESHOLD} Crítico ({summaryCounts.high})
                  </Pill>
                </div>

                {allRows.length > 0 && (
                  <div className="w-56">
                    <Select
                      label="Filtrar por categoría"
                      options={categoryFilterOptions}
                      value={categoryFilter}
                      onChange={setCategoryFilter}
                      icon="funnel"
                    />
                  </div>
                )}
              </div>

              {risksQuery.isLoading ? (
                <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>
                  Cargando matriz de riesgos...
                </p>
              ) : allRows.length === 0 ? (
                <div className="flex flex-col items-start gap-2 py-4 max-w-2xl">
                  <p className="text-body" style={{ color: 'var(--ink-muted)' }}>
                    Este proyecto todavía no tiene riesgos registrados en{' '}
                    <code>{project.relativePath}/risks.yaml</code>. Usa{' '}
                    <strong>Nuevo riesgo</strong> en la cinta superior para añadir el primero.
                  </p>
                  <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>
                    Cada riesgo calcula su nivel automáticamente (<code>Probabilidad × Severidad × Mitigación</code>)
                    y permite documentar un <strong>Plan de mitigación</strong> en texto libre.
                  </p>
                </div>
              ) : filteredAndSortedRows.length === 0 ? (
                <div className="flex flex-col items-start gap-2 py-4 max-w-2xl">
                  <p className="text-body" style={{ color: 'var(--ink-muted)' }}>
                    No hay riesgos en la categoría <strong>{categoryFilter}</strong>. Cambia el
                    filtro a <strong>Todas las categorías</strong> o añade un nuevo riesgo desde la
                    cinta superior.
                  </p>
                </div>
              ) : (
                <div className="min-h-0 flex-1 overflow-auto">
                  <DataTable<RiskRow>
                    label={`Matriz de riesgos de ${project.name}`}
                    columns={columns}
                    rows={filteredAndSortedRows}
                    selected={selectedRiskId ? [selectedRiskId] : []}
                    onSelect={(ids) =>
                      setSelectedRiskId(ids.length > 0 ? String(ids[ids.length - 1]) : null)
                    }
                    sort={sort}
                    onSort={(nextSort) =>
                      setSort({
                        key: nextSort.key as RiskSortKey,
                        dir: nextSort.dir,
                      })
                    }
                    menu={getRowMenu}
                    resetKey={`${project.relativePath}:${categoryFilter}`}
                  />
                </div>
              )}
            </div>
          </Window>
        )}
      </AppFrame>

      <ProjectRisksDialogs
        dialog={dialog}
        isPending={isMutating}
        errorMessage={dialogError}
        onClose={closeDialog}
        onCreateRisk={(input) => {
          setDialogError(null);
          createRisk.mutate(input, {
            onSuccess: ({ risk }) => {
              setSelectedRiskId(risk.id);
              if (categoryFilter !== ALL_CATEGORIES_VALUE && categoryFilter !== risk.category) {
                setCategoryFilter(ALL_CATEGORIES_VALUE);
              }
              closeDialog();
              onNotify({ title: `Riesgo "${risk.title}" añadido.`, hue: 'mint' });
            },
            onError: (err) => setDialogError(err instanceof Error ? err.message : String(err)),
          });
        }}
        onUpdateRisk={(input) => {
          setDialogError(null);
          updateRisk.mutate(input, {
            onSuccess: ({ risk }) => {
              setSelectedRiskId(risk.id);
              closeDialog();
              onNotify({ title: `Riesgo "${risk.title}" actualizado.`, hue: 'mint' });
            },
            onError: (err) => setDialogError(err instanceof Error ? err.message : String(err)),
          });
        }}
        onUpdateMitigationPlan={(input) => {
          setDialogError(null);
          updateMitigationPlan.mutate(input, {
            onSuccess: ({ risk }) => {
              setSelectedRiskId(risk.id);
              closeDialog();
              onNotify({
                title: `Plan de mitigación guardado para "${risk.title}".`,
                hue: 'mint',
              });
            },
            onError: (err) => setDialogError(err instanceof Error ? err.message : String(err)),
          });
        }}
        onDeleteRisk={(id) => {
          setDialogError(null);
          const targetTitle = risks.find((r) => r.id === id)?.title ?? 'Riesgo';
          deleteRisk.mutate(
            { id },
            {
              onSuccess: () => {
                if (selectedRiskId === id) {
                  setSelectedRiskId(null);
                }
                closeDialog();
                onNotify({ title: `Riesgo "${targetTitle}" eliminado.`, hue: 'mint' });
              },
              onError: (err) => setDialogError(err instanceof Error ? err.message : String(err)),
            },
          );
        }}
      />
    </>
  );
}
