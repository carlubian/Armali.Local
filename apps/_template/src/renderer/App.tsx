import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AppFrame,
  Button,
  Dialog,
  Pill,
  Ribbon,
  StatusBar,
  TextArea,
  TextField,
  TopBar,
  Window,
} from '@armali/ui';
import {
  getRuntimeMode,
  invokeRpc,
  subscribeArmaliEvents,
  workspaceClient,
} from '@armali/runtime/client';
import type { SampleNote } from '../shared/schemas.js';

export function App() {
  const queryClient = useQueryClient();
  const mode = getRuntimeMode();
  const [workspaceDialogOpen, setWorkspaceDialogOpen] = useState(false);
  const [manualPath, setManualPath] = useState('');
  const [title, setTitle] = useState('Nota de prueba');
  const [body, setBody] = useState('Guardada como YAML en el espacio de trabajo de OneDrive.');

  const workspaceQuery = useQuery({
    queryKey: ['workspace'],
    queryFn: () => workspaceClient.getInfo(),
  });

  const sampleQuery = useQuery({
    queryKey: ['sampleNote'],
    queryFn: () => invokeRpc<SampleNote | null>('template:readSample'),
    enabled: Boolean(workspaceQuery.data?.workspacePath && workspaceQuery.data?.exists),
  });

  useEffect(() => {
    if (sampleQuery.data) {
      setTitle(sampleQuery.data.title);
      setBody(sampleQuery.data.body);
    }
  }, [sampleQuery.data]);

  useEffect(() => {
    return subscribeArmaliEvents(() => {
      void queryClient.invalidateQueries({ queryKey: ['workspace'] });
      void queryClient.invalidateQueries({ queryKey: ['sampleNote'] });
    });
  }, [queryClient]);

  const setPathMutation = useMutation({
    mutationFn: (path: string) => workspaceClient.setPath(path),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['workspace'] });
      setWorkspaceDialogOpen(false);
    },
  });

  const saveSampleMutation = useMutation({
    mutationFn: () =>
      invokeRpc<SampleNote, { title: string; body: string }>('template:saveSample', {
        title,
        body,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['sampleNote'] });
    },
  });

  const handlePickWorkspace = async () => {
    if (mode === 'electron') {
      await workspaceClient.pickDirectory();
      void queryClient.invalidateQueries({ queryKey: ['workspace'] });
    } else {
      setManualPath(workspaceQuery.data?.workspacePath ?? '');
      setWorkspaceDialogOpen(true);
    }
  };

  const ws = workspaceQuery.data;

  return (
    <div data-hue="iris" className="h-full w-full">
      <AppFrame
        topBar={
          <TopBar
            app={{ name: 'Armali Template', icon: 'squares-four', hue: 'iris' }}
            onLauncher={() => undefined}
            nav={[{ id: 'home', label: 'Inicio', icon: 'house' }]}
            current="home"
            end={
              <Pill hue={mode === 'electron' ? 'mint' : 'sky'} dot>
                {mode === 'electron' ? 'Electron' : 'Web Debug'}
              </Pill>
            }
          />
        }
        ribbon={
          <Ribbon
            tabs={[
              {
                id: 'home',
                label: 'Inicio',
                groups: [
                  {
                    label: 'Workspace',
                    items: [
                      {
                        label: 'Carpeta OneDrive',
                        icon: 'folder-open',
                        hue: 'sky',
                        onSelect: () => void handlePickWorkspace(),
                      },
                    ],
                  },
                  {
                    label: 'Archivo YAML',
                    items: [
                      {
                        label: 'Guardar',
                        icon: 'floppy-disk',
                        hue: 'mint',
                        disabled: !ws?.exists || saveSampleMutation.isPending,
                        onSelect: () => saveSampleMutation.mutate(),
                      },
                    ],
                  },
                ],
              },
            ]}
          />
        }
        statusBar={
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
            <span>Plantilla base · Nacre + Armali.Local</span>
          </StatusBar>
        }
      >
        <Window
          title="Espacio de trabajo y persistencia YAML"
          icon="file-text"
          hue="iris"
          active
        >
          <div className="flex flex-col gap-4 max-w-xl">
            <p className="text-body" style={{ color: 'var(--ink-muted)' }}>
              Esta plantilla demuestra la comunicación unificada mediante{' '}
              <code>@armali/runtime</code> y el almacenamiento en texto plano en{' '}
              <code>_template/sample.yaml</code>.
            </p>

            {!ws?.exists ? (
              <div className="flex items-center gap-3">
                <Button variant="primary" icon="folder-open" onClick={() => void handlePickWorkspace()}>
                  Configurar carpeta de OneDrive
                </Button>
              </div>
            ) : (
              <>
                <TextField
                  label="Título"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
                <TextArea
                  label="Contenido"
                  rows={5}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                />
                <div className="flex items-center gap-3">
                  <Button
                    variant="primary"
                    icon="floppy-disk"
                    disabled={saveSampleMutation.isPending}
                    onClick={() => saveSampleMutation.mutate()}
                  >
                    Guardar en YAML
                  </Button>
                  {sampleQuery.data?.updatedAt && (
                    <span className="text-caption" style={{ color: 'var(--ink-muted)' }}>
                      Último guardado: {new Date(sampleQuery.data.updatedAt).toLocaleString()}
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
        </Window>
      </AppFrame>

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
              onClick={() => setPathMutation.mutate(manualPath.trim())}
            >
              Guardar ruta
            </Button>
          </>
        }
      >
        <TextField
          label="Ruta local de OneDrive"
          hint="Ejemplo: C:\Users\carlos\OneDrive\ArmaliWorkspace"
          value={manualPath}
          onChange={(e) => setManualPath(e.target.value)}
        />
      </Dialog>
    </div>
  );
}
