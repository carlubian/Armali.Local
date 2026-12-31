import { useMemo, useState } from 'react';
import { Button, Dialog, Launcher, StatusBar, TextField } from '@armali/ui';
import { getRuntimeMode, workspaceClient } from '@armali/runtime/client';
import { useAnteaWorkspace } from './hooks/useAnteaWorkspace.js';
import { DEFAULT_MODULE_ID, getAnteaModule, getLauncherGroups } from './modules/registry.js';

export function App() {
  const mode = getRuntimeMode();
  const [activeModuleId, setActiveModuleId] = useState<string>(DEFAULT_MODULE_ID);
  const [launcherOpen, setLauncherOpen] = useState<boolean>(true);
  const [workspaceDialogOpen, setWorkspaceDialogOpen] = useState<boolean>(false);
  const [manualPath, setManualPath] = useState<string>('');

  const { workspaceQuery, anteaWorkspaceQuery, setPathMutation, sync, refresh } =
    useAnteaWorkspace();

  const activeModule = useMemo(() => getAnteaModule(activeModuleId), [activeModuleId]);
  const launcherGroups = useMemo(() => getLauncherGroups(), []);
  const ActiveModuleComponent = activeModule.Component;

  const ws = workspaceQuery.data;
  const anteaWs = anteaWorkspaceQuery.data;

  const handlePickWorkspace = async () => {
    if (mode === 'electron') {
      await workspaceClient.pickDirectory();
      refresh();
    } else {
      setManualPath(ws?.workspacePath ?? '');
      setWorkspaceDialogOpen(true);
    }
  };

  const handleSaveManualPath = () => {
    const trimmed = manualPath.trim();
    if (!trimmed) return;
    setPathMutation.mutate(trimmed, {
      onSuccess: () => {
        setWorkspaceDialogOpen(false);
      },
    });
  };

  const statusBar = (
    <StatusBar
      end={
        <span>
          {ws?.workspacePath
            ? ws.exists
              ? `Workspace: ${ws.workspacePath}`
              : `Carpeta no encontrada: ${ws.workspacePath}`
            : 'Sin workspace configurado'}
        </span>
      }
    >
      <span>
        Antea · {activeModule.name}
        {sync.lastEventAt
          ? ` · Última sync: ${new Date(sync.lastEventAt).toLocaleTimeString()}`
          : ''}
      </span>
    </StatusBar>
  );

  return (
    <div data-hue={activeModule.hue} className="h-full w-full">
      <ActiveModuleComponent
        mode={mode}
        launcherOpen={launcherOpen}
        onOpenLauncher={() => setLauncherOpen(true)}
        workspace={ws}
        anteaWorkspace={anteaWs}
        isInitializingWorkspace={anteaWorkspaceQuery.isFetching}
        onPickWorkspace={() => void handlePickWorkspace()}
        onRefreshWorkspace={refresh}
        sync={sync}
        statusBar={statusBar}
      />

      <Launcher
        open={launcherOpen}
        title="Antea"
        groups={launcherGroups}
        onClose={() => setLauncherOpen(false)}
        onOpenApp={(app) => {
          if (app.id) {
            setActiveModuleId(app.id);
          }
          setLauncherOpen(false);
        }}
      />

      <Dialog
        open={workspaceDialogOpen}
        onClose={() => setWorkspaceDialogOpen(false)}
        title="Configurar carpeta de workspace"
        icon="folder-open"
        hue="sky"
        footer={
          <>
            <Button variant="quiet" onClick={() => setWorkspaceDialogOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              disabled={!manualPath.trim() || setPathMutation.isPending}
              onClick={handleSaveManualPath}
            >
              Guardar ruta
            </Button>
          </>
        }
      >
        <TextField
          label="Ruta local de OneDrive"
          hint="Ejemplo: C:\Users\carlu\OneDrive\Archivos\_armali"
          value={manualPath}
          onChange={(e) => setManualPath(e.target.value)}
        />
      </Dialog>
    </div>
  );
}
