import { Icon, Pill } from '@armali/ui';
import type { WorkspaceInfo } from '@armali/runtime';
import type {
  FenrirLocalConfigStatus,
  FenrirScreenId,
  FenrirWorkspaceStatus,
} from '../../shared/config.js';
import type { X4VfsSummary } from '../../shared/vfs.js';
import type { FenrirSyncState } from '../hooks/useFenrirConfig.js';

export interface SectorInspectorAsideProps {
  screen: FenrirScreenId;
  workspace: WorkspaceInfo | undefined;
  fenrirWorkspace: FenrirWorkspaceStatus | undefined;
  localConfig: FenrirLocalConfigStatus | undefined;
  vfsSummary: X4VfsSummary | null | undefined;
  vfsLoading: boolean;
  sync: FenrirSyncState;
}

export function SectorInspectorAside({
  screen,
  workspace,
  fenrirWorkspace,
  localConfig,
  vfsSummary,
  vfsLoading,
  sync,
}: SectorInspectorAsideProps) {
  return (
    <div className="flex flex-col gap-4 p-4 text-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium">
          <Icon name="info" size={16} />
          <span>Inspector de sector</span>
        </div>
        <Pill hue="sky">Sin selección</Pill>
      </div>

      <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
        Cuando el mapa de la galaxia esté activo (Fase 3), al seleccionar cualquier sector aquí se
        mostrarán su propietario, luz solar, materias primas y conexiones clicables.
      </p>

      <div
        className="flex flex-col gap-2.5 rounded-lg p-3"
        style={{ background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255,255,255,0.06)' }}
      >
        <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
          Índice estático
        </div>
        <div className="flex items-center justify-between text-xs">
          <span style={{ color: 'var(--ink-muted)' }}>Estado</span>
          <Pill hue={fenrirWorkspace?.staticUniverseExists ? 'mint' : 'neutral'} dot>
            {fenrirWorkspace?.staticUniverseExists ? 'Indexado' : 'Sin indexar'}
          </Pill>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span style={{ color: 'var(--ink-muted)' }}>Sectores / Clusters</span>
          <span>0 / 0</span>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span style={{ color: 'var(--ink-muted)' }}>Extensiones habilitadas</span>
          <span>
            {vfsLoading
              ? 'Escaneando...'
              : vfsSummary
                ? `${vfsSummary.enabledExtensions.length}`
                : '0'}
          </span>
        </div>
        {vfsSummary && (
          <>
            <div className="flex items-center justify-between text-xs">
              <span style={{ color: 'var(--ink-muted)' }}>Catálogos base / Archivos VFS</span>
              <span>
                {vfsSummary.baseCatalogCount} / {vfsSummary.totalEntries.toLocaleString()}
              </span>
            </div>
            {vfsSummary.enabledExtensions.length > 0 && (
              <div className="mt-1 flex max-h-36 flex-col gap-1 overflow-y-auto pr-1">
                {vfsSummary.enabledExtensions.map((ext) => (
                  <div
                    key={ext.id}
                    className="flex items-center justify-between gap-2 text-xs"
                    title={`${ext.id} (${ext.dirName})`}
                  >
                    <span className="truncate">{ext.name}</span>
                    <Pill hue={ext.isOfficialDlc ? 'sky' : 'neutral'}>
                      {ext.isOfficialDlc ? 'DLC' : 'Mod'}
                    </Pill>
                  </div>
                ))}
              </div>
            )}
            {vfsSummary.warnings.length > 0 && (
              <div className="text-xs" style={{ color: 'var(--apricot-ink, #f59e0b)' }}>
                {vfsSummary.warnings.length} aviso(s) en el VFS
              </div>
            )}
          </>
        )}
      </div>

      {screen === 'save' && (
        <div
          className="flex flex-col gap-2.5 rounded-lg p-3"
          style={{ background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255,255,255,0.06)' }}
        >
          <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
            Partida guardada
          </div>
          <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            Ninguna partida cargada todavía. El analizador streaming de saves estará disponible en
            la Fase 4.
          </p>
        </div>
      )}

      <div
        className="flex flex-col gap-2 rounded-lg p-3"
        style={{ background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255,255,255,0.06)' }}
      >
        <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
          Diagnóstico de rutas
        </div>
        <div className="flex items-center justify-between text-xs">
          <span style={{ color: 'var(--ink-muted)' }}>OneDrive (fenrir/)</span>
          <Pill hue={workspace?.exists && fenrirWorkspace?.initialized ? 'mint' : 'apricot'} dot>
            {workspace?.exists && fenrirWorkspace?.initialized ? 'Listo' : 'Pendiente'}
          </Pill>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span style={{ color: 'var(--ink-muted)' }}>X4 Instalación</span>
          <Pill hue={localConfig?.installCheck.hasBaseCatalogs ? 'mint' : 'apricot'} dot>
            {localConfig?.installCheck.hasBaseCatalogs
              ? 'Válida'
              : localConfig?.installCheck.exists
                ? 'Sin 01.cat'
                : 'Pendiente'}
          </Pill>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span style={{ color: 'var(--ink-muted)' }}>X4 Usuario / Saves</span>
          <Pill hue={localConfig?.userDataCheck.exists ? 'mint' : 'apricot'} dot>
            {localConfig?.userDataCheck.exists ? 'Válida' : 'Pendiente'}
          </Pill>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span style={{ color: 'var(--ink-muted)' }}>Watcher OneDrive</span>
          <Pill hue={sync.connected ? 'sky' : 'neutral'} dot>
            {sync.connected ? 'Activo' : 'Desconectado'}
          </Pill>
        </div>
      </div>
    </div>
  );
}
