import { useState } from 'react';
import { AppFrame, Button, ObjectCard, Pill, Ribbon, TopBar, Window } from '@armali/ui';
import type { AnteaModuleShellProps } from '../types.js';

type ProyectosSection = 'proyectos' | 'programas-ejes';

const NAV_ITEMS = [
  { id: 'proyectos', label: 'Proyectos', icon: 'kanban' },
  { id: 'programas-ejes', label: 'Programas / Ejes', icon: 'rows' },
];

export function ProyectosModule({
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
  const [section, setSection] = useState<ProyectosSection>('proyectos');

  const workspaceReady = Boolean(workspace?.exists && anteaWorkspace?.initialized);

  return (
    <AppFrame
      topBar={
        <TopBar
          app={{ name: 'Proyectos', icon: 'kanban', hue: 'iris' }}
          onLauncher={onOpenLauncher}
          launcherOpen={launcherOpen}
          nav={NAV_ITEMS}
          current={section}
          onNavigate={(id) => setSection(id as ProyectosSection)}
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
      }
      ribbon={
        <Ribbon
          tabs={[
            {
              id: 'general',
              label: 'Inicio',
              groups: [
                {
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
                      disabled: !workspace?.exists || isInitializingWorkspace,
                      onSelect: onRefreshWorkspace,
                    },
                  ],
                },
                {
                  label: 'Navegación',
                  items: [
                    {
                      label: 'Módulos',
                      icon: 'squares-four',
                      hue: 'iris',
                      onSelect: onOpenLauncher,
                    },
                  ],
                },
              ],
            },
          ]}
        />
      }
      statusBar={statusBar}
    >
      <Window
        title={section === 'proyectos' ? 'Proyectos' : 'Programas y Ejes'}
        icon={section === 'proyectos' ? 'kanban' : 'rows'}
        hue="iris"
        active
      >
        <div className="flex flex-col gap-5 max-w-3xl">
          {!workspace?.exists ? (
            <div className="flex flex-col gap-3">
              <p className="text-body" style={{ color: 'var(--ink-muted)' }}>
                Configura la carpeta local de OneDrive (<code>ArmaliWorkspace</code>) para
                inicializar automáticamente <code>antea/_shared/</code> y{' '}
                <code>antea/proyectos/</code> y activar la sincronización en caliente.
              </p>
              <div className="flex items-center gap-3">
                <Button variant="primary" icon="folder-open" onClick={onPickWorkspace}>
                  Configurar carpeta de OneDrive
                </Button>
              </div>
            </div>
          ) : (
            <>
              <p className="text-body" style={{ color: 'var(--ink-muted)' }}>
                {section === 'proyectos'
                  ? 'Espacio preparado para el árbol de proyectos (Programa → Eje → Proyecto) y su ciclo de vida (Fase 2).'
                  : 'Espacio preparado para la gestión de Programas y Ejes con códigos únicos de 4 letras (Fase 1).'}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <ObjectCard
                  icon="folder"
                  hue={workspaceReady ? 'mint' : 'apricot'}
                  title="Workspace de Antea"
                  meta={anteaWorkspace?.rootPath ?? 'Inicializando...'}
                  pills={
                    <>
                      <Pill hue={anteaWorkspace?.sharedDirExists ? 'mint' : 'neutral'} dot>
                        _shared/
                      </Pill>
                      <Pill hue={anteaWorkspace?.projectsDirExists ? 'iris' : 'neutral'} dot>
                        proyectos/
                      </Pill>
                    </>
                  }
                />

                <ObjectCard
                  icon="bell"
                  hue={sync.lastEventAt ? 'sky' : 'iris'}
                  title="Sincronización en caliente (chokidar)"
                  meta={
                    sync.lastEventAt
                      ? `Último cambio: ${new Date(sync.lastEventAt).toLocaleTimeString()}`
                      : 'Escuchando cambios externos en antea/'
                  }
                  pills={
                    <Pill hue={sync.connected ? 'mint' : 'neutral'} dot>
                      {sync.lastChange ? `${sync.lastChange.events.length} evento(s)` : 'En espera'}
                    </Pill>
                  }
                />
              </div>
            </>
          )}
        </div>
      </Window>
    </AppFrame>
  );
}
