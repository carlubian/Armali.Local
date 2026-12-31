import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AppFrame,
  Calendar,
  Pill,
  Ribbon,
  Toast,
  TopBar,
  Window,
  type CalendarDay,
  type RibbonTab,
} from '@armali/ui';
import type { CalendarDayChange, CalendarDayEntry, DayKey, MonthKey } from '../../../shared/calendario.js';
import type { AnteaModuleShellProps } from '../types.js';
import { useCalendarMonth } from './hooks/useCalendarMonth.js';

const EMPTY_DAYS: Record<DayKey, CalendarDayEntry> = {};

function getLocalTodayKey(): DayKey {
  const now = new Date();
  const year = String(now.getFullYear()).padStart(4, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getCurrentMonthKey(): MonthKey {
  return getLocalTodayKey().slice(0, 7);
}

function shiftMonthKey(month: MonthKey, deltaMonths: number): MonthKey {
  const year = Number(month.slice(0, 4));
  const monthIndex = Number(month.slice(5, 7));
  const shifted = new Date(Date.UTC(year, monthIndex - 1 + deltaMonths, 1));
  const nextYear = String(shifted.getUTCFullYear()).padStart(4, '0');
  const nextMonth = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  return `${nextYear}-${nextMonth}`;
}

function extractCalendarDayChange(change: CalendarDay): CalendarDayChange {
  const next: CalendarDayChange = {};
  if (typeof change.rest === 'boolean') next.rest = change.rest;
  if (typeof change.remote === 'boolean') next.remote = change.remote;
  if (typeof change.away === 'boolean') next.away = change.away;
  if (typeof change.note === 'string') next.note = change.note;
  return next;
}

export function CalendarioModule({
  mode,
  launcherOpen,
  onOpenLauncher,
  workspace,
  anteaWorkspace,
  isInitializingWorkspace,
  onPickWorkspace,
  onRefreshWorkspace,
  sync,
  statusBar,
}: AnteaModuleShellProps) {
  const today = getLocalTodayKey();
  const currentMonth = today.slice(0, 7);
  const [month, setMonth] = useState<MonthKey>(() => getCurrentMonthKey());
  const [toast, setToast] = useState<{ title: string; hue: 'mint' | 'coral' } | null>(null);

  const workspaceReady = Boolean(workspace?.exists && anteaWorkspace?.initialized);
  const { monthQuery, updateDay, openFolder } = useCalendarMonth(month, workspaceReady);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const handleOpenFolder = useCallback(() => {
    openFolder.mutate(undefined, {
      onError: (err) => {
        setToast({
          title: err instanceof Error ? err.message : String(err),
          hue: 'coral',
        });
      },
    });
  }, [openFolder]);

  const handleDayChange = useCallback(
    (day: DayKey, change: CalendarDay) => {
      const sanitized = extractCalendarDayChange(change);
      if (Object.keys(sanitized).length === 0) return;

      updateDay.mutate(
        { day, change: sanitized },
        {
          onError: (err) => {
            setToast({
              title: err instanceof Error ? err.message : String(err),
              hue: 'coral',
            });
          },
        },
      );
    },
    [updateDay],
  );

  const handleRefresh = useCallback(() => {
    onRefreshWorkspace();
    void monthQuery.refetch();
  }, [onRefreshWorkspace, monthQuery]);

  const ribbonTabs = useMemo<RibbonTab[]>(() => {
    const groups: RibbonTab['groups'] = [
      {
        id: 'calendario-mes',
        label: 'Mes',
        items: [
          {
            label: 'Mes anterior',
            icon: 'caret-left',
            disabled: !workspaceReady,
            onSelect: () => setMonth((prev) => shiftMonthKey(prev, -1)),
          },
          {
            label: 'Hoy',
            icon: 'calendar-dots',
            hue: 'sky',
            disabled: !workspaceReady || month === currentMonth,
            onSelect: () => setMonth(currentMonth),
          },
          {
            label: 'Mes siguiente',
            icon: 'caret-right',
            disabled: !workspaceReady,
            onSelect: () => setMonth((prev) => shiftMonthKey(prev, 1)),
          },
        ],
      },
      {
        id: 'calendario-workspace',
        label: 'Workspace',
        items: workspace?.exists
          ? [
              {
                label: 'Actualizar',
                icon: 'arrow-u-up-right',
                hue: 'mint',
                disabled: isInitializingWorkspace || monthQuery.isFetching,
                onSelect: handleRefresh,
              },
              {
                label: 'Abrir carpeta',
                icon: 'folder-open',
                hue: 'sky',
                disabled: !workspaceReady || openFolder.isPending,
                onSelect: handleOpenFolder,
              },
            ]
          : [
              {
                label: 'Carpeta OneDrive',
                icon: 'folder-open',
                hue: 'sky',
                onSelect: onPickWorkspace,
              },
            ],
      },
    ];

    return [{ id: 'general', label: 'Inicio', groups }];
  }, [
    workspaceReady,
    month,
    currentMonth,
    workspace?.exists,
    isInitializingWorkspace,
    monthQuery.isFetching,
    openFolder.isPending,
    handleRefresh,
    handleOpenFolder,
    onPickWorkspace,
  ]);

  const loadError =
    monthQuery.error instanceof Error
      ? monthQuery.error.message
      : monthQuery.error
        ? String(monthQuery.error)
        : null;

  const yearFilesMeta = useMemo(() => {
    const years = monthQuery.data?.years;
    if (!years || years.length === 0) return undefined;
    return years.map((year) => `${year}.yaml`).join(' · ');
  }, [monthQuery.data?.years]);

  const topBar = (
    <TopBar
      app={{ name: 'Calendario', icon: 'calendar-dots', hue: 'sky' }}
      onLauncher={onOpenLauncher}
      launcherOpen={launcherOpen}
      end={
        <div className="flex items-center gap-2">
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

  const mainContent = !workspace?.exists ? (
    <Window title="Configurar workspace" icon="folder-open" hue="sky" active>
      <div className="flex flex-col gap-3 max-w-2xl">
        <p className="text-body" style={{ color: 'var(--ink-muted)' }}>
          Usa <strong>Carpeta OneDrive</strong> en la cinta superior para configurar la carpeta
          local de OneDrive (<code>ArmaliWorkspace</code>), inicializar automáticamente{' '}
          <code>antea/calendario/</code> y activar la sincronización en caliente.
        </p>
      </div>
    </Window>
  ) : loadError ? (
    <Window title="Error al leer el calendario" icon="warning-circle" hue="coral" active>
      <div className="flex flex-col gap-4 max-w-2xl">
        <p className="text-body">
          No se ha podido validar el archivo YAML del calendario en disco. No se ha sobrescrito
          ningún dato. Revisa el archivo en <code>antea/calendario/</code> (puedes usar{' '}
          <strong>Abrir carpeta</strong> en la cinta superior) y pulsa <strong>Actualizar</strong>.
        </p>
        <pre
          className="rounded-lg p-3 text-xs overflow-x-auto whitespace-pre-wrap"
          style={{ background: 'var(--coral-soft)', color: 'var(--coral-ink)' }}
        >
          {loadError}
        </pre>
      </div>
    </Window>
  ) : !workspaceReady || (monthQuery.isLoading && !monthQuery.data) ? (
    <Window title="Calendario" icon="calendar-dots" hue="sky" active className="h-full">
      <div className="flex h-full items-center justify-center">
        <p className="text-body" style={{ color: 'var(--ink-muted)' }}>
          Cargando calendario…
        </p>
      </div>
    </Window>
  ) : (
    <Window
      title="Calendario"
      icon="calendar-dots"
      hue="sky"
      meta={yearFilesMeta}
      active
      flush
      className="h-full antea-calendar-window"
    >
      <Calendar
        month={month}
        onMonthChange={setMonth}
        days={monthQuery.data?.days ?? EMPTY_DAYS}
        onDayChange={handleDayChange}
        locale="es-ES"
        weekStart={1}
        today={today}
      />
    </Window>
  );

  return (
    <>
      <AppFrame topBar={topBar} ribbon={ribbon} statusBar={statusBar}>
        {mainContent}
      </AppFrame>

      {toast && (
        <div className="fixed bottom-10 right-4 z-50">
          <Toast
            title={toast.title}
            icon={toast.hue === 'mint' ? 'check-circle' : 'warning-circle'}
            hue={toast.hue}
            onClose={() => setToast(null)}
          />
        </div>
      )}
    </>
  );
}
