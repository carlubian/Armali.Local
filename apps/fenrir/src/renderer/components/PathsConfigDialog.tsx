import { useEffect, useState } from 'react';
import { Button, Dialog, Pill, TextField } from '@armali/ui';
import type { RuntimeMode, WorkspaceInfo } from '@armali/runtime';
import type {
  DetectedX4Paths,
  FenrirLocalConfigStatus,
  UpdateFenrirLocalConfigInput,
} from '../../shared/config.js';

export interface PathsConfigDialogProps {
  open: boolean;
  onClose: () => void;
  mode: RuntimeMode;
  workspace: WorkspaceInfo | undefined;
  localConfig: FenrirLocalConfigStatus | undefined;
  isSaving: boolean;
  isDetecting: boolean;
  onSaveWorkspacePath: (workspacePath: string) => Promise<unknown>;
  onSaveLocalConfig: (input: UpdateFenrirLocalConfigInput) => Promise<unknown>;
  onDetectX4Paths: () => Promise<DetectedX4Paths>;
  onPickWorkspaceDirectory: () => Promise<WorkspaceInfo | null>;
  onPickDirectory: (title: string, defaultPath?: string) => Promise<string | null>;
}

export function PathsConfigDialog({
  open,
  onClose,
  mode,
  workspace,
  localConfig,
  isSaving,
  isDetecting,
  onSaveWorkspacePath,
  onSaveLocalConfig,
  onDetectX4Paths,
  onPickWorkspaceDirectory,
  onPickDirectory,
}: PathsConfigDialogProps) {
  const [workspacePath, setWorkspacePath] = useState('');
  const [x4InstallPath, setX4InstallPath] = useState('');
  const [x4UserDataPath, setX4UserDataPath] = useState('');
  const [detectMessage, setDetectMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setWorkspacePath(workspace?.workspacePath ?? '');
    setX4InstallPath(localConfig?.config.x4InstallPath ?? '');
    setX4UserDataPath(localConfig?.config.x4UserDataPath ?? '');
    setDetectMessage(null);
    setErrorMessage(null);
  }, [open, workspace?.workspacePath, localConfig]);

  const handleDetect = async () => {
    setErrorMessage(null);
    setDetectMessage(null);
    try {
      const detected = await onDetectX4Paths();
      const foundParts: string[] = [];
      if (detected.x4InstallPath) {
        setX4InstallPath(detected.x4InstallPath);
        foundParts.push('instalación de X4');
      }
      if (detected.x4UserDataPath) {
        setX4UserDataPath(detected.x4UserDataPath);
        foundParts.push('carpeta de usuario/saves');
      }
      if (foundParts.length > 0) {
        setDetectMessage(`Detectado automáticamente: ${foundParts.join(' y ')}.`);
      } else {
        setDetectMessage(
          'No se detectaron rutas de X4 en las ubicaciones habituales. Puedes indicarlas manualmente.',
        );
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const handleBrowseWorkspace = async () => {
    try {
      const updated = await onPickWorkspaceDirectory();
      if (updated?.workspacePath) {
        setWorkspacePath(updated.workspacePath);
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const handleBrowseInstall = async () => {
    try {
      const selected = await onPickDirectory(
        'Seleccionar carpeta de instalación de X4: Foundations',
        x4InstallPath || undefined,
      );
      if (selected) {
        setX4InstallPath(selected);
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const handleBrowseUserData = async () => {
    try {
      const selected = await onPickDirectory(
        'Seleccionar carpeta de datos de usuario de X4 (Documents\\Egosoft\\X4\\<steamId>)',
        x4UserDataPath || undefined,
      );
      if (selected) {
        setX4UserDataPath(selected);
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const handleSave = async () => {
    setErrorMessage(null);
    try {
      const trimmedWorkspace = workspacePath.trim();
      if (trimmedWorkspace && trimmedWorkspace !== (workspace?.workspacePath ?? '')) {
        await onSaveWorkspacePath(trimmedWorkspace);
      }

      await onSaveLocalConfig({
        x4InstallPath: x4InstallPath.trim() ? x4InstallPath.trim() : null,
        x4UserDataPath: x4UserDataPath.trim() ? x4UserDataPath.trim() : null,
      });

      onClose();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Configurar rutas"
      icon="gear-six"
      hue="sky"
      width={600}
      footer={
        <>
          <Button
            variant="secondary"
            icon="magnifying-glass"
            disabled={isDetecting || isSaving}
            onClick={() => void handleDetect()}
          >
            {isDetecting ? 'Detectando...' : 'Autodetectar X4'}
          </Button>
          <div className="flex-1" />
          <Button variant="quiet" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            icon="check"
            disabled={isSaving}
            onClick={() => void handleSave()}
          >
            {isSaving ? 'Guardando...' : 'Guardar rutas'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <TextField
                label="Workspace compartido en OneDrive (ArmaliWorkspace)"
                hint="Contiene la subcarpeta fenrir/ con config.yaml, static-universe.json y saves/."
                placeholder="C:\Users\carlu\OneDrive\Archivos\_armali"
                value={workspacePath}
                onChange={(e) => setWorkspacePath(e.target.value)}
              />
            </div>
            {mode === 'electron' && (
              <Button
                variant="secondary"
                icon="folder-open"
                onClick={() => void handleBrowseWorkspace()}
              >
                Examinar
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            {workspace?.exists ? (
              <Pill hue="mint" dot>
                Workspace accesible
              </Pill>
            ) : (
              <Pill hue="apricot" dot>
                Pendiente de configurar
              </Pill>
            )}
          </div>
        </div>

        <hr style={{ borderColor: 'var(--border-subtle, rgba(255,255,255,0.08))' }} />

        <div className="flex flex-col gap-1.5">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <TextField
                label="Instalación de X4: Foundations (local)"
                hint="Carpeta que contiene 01.cat / 01.dat y extensions/."
                placeholder="C:\Program Files (x86)\Steam\steamapps\common\X4 Foundations"
                value={x4InstallPath}
                onChange={(e) => setX4InstallPath(e.target.value)}
              />
            </div>
            {mode === 'electron' && (
              <Button
                variant="secondary"
                icon="folder-open"
                onClick={() => void handleBrowseInstall()}
              >
                Examinar
              </Button>
            )}
          </div>
          {localConfig?.config.x4InstallPath && (
            <div className="flex flex-wrap items-center gap-2">
              <Pill hue={localConfig.installCheck.exists ? 'mint' : 'coral'} dot>
                {localConfig.installCheck.exists ? 'Carpeta encontrada' : 'Carpeta no encontrada'}
              </Pill>
              {localConfig.installCheck.exists && (
                <>
                  <Pill hue={localConfig.installCheck.hasBaseCatalogs ? 'mint' : 'apricot'}>
                    {localConfig.installCheck.hasBaseCatalogs
                      ? '01.cat detectado'
                      : 'Sin 01.cat en raíz'}
                  </Pill>
                  <Pill hue={localConfig.installCheck.hasExtensionsDir ? 'sky' : 'neutral'}>
                    {localConfig.installCheck.hasExtensionsDir
                      ? 'extensions/ presente'
                      : 'Sin extensions/'}
                  </Pill>
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <TextField
                label="Datos de usuario de X4 (local)"
                hint="Carpeta con content.xml y la subcarpeta save/ (ej. Documents\Egosoft\X4\<steamId>)."
                placeholder="C:\Users\carlu\Documents\Egosoft\X4\12345678"
                value={x4UserDataPath}
                onChange={(e) => setX4UserDataPath(e.target.value)}
              />
            </div>
            {mode === 'electron' && (
              <Button
                variant="secondary"
                icon="folder-open"
                onClick={() => void handleBrowseUserData()}
              >
                Examinar
              </Button>
            )}
          </div>
          {localConfig?.config.x4UserDataPath && (
            <div className="flex flex-wrap items-center gap-2">
              <Pill hue={localConfig.userDataCheck.exists ? 'mint' : 'coral'} dot>
                {localConfig.userDataCheck.exists ? 'Carpeta encontrada' : 'Carpeta no encontrada'}
              </Pill>
              {localConfig.userDataCheck.exists && (
                <>
                  <Pill hue={localConfig.userDataCheck.hasContentXml ? 'mint' : 'apricot'}>
                    {localConfig.userDataCheck.hasContentXml
                      ? 'content.xml detectado'
                      : 'Sin content.xml'}
                  </Pill>
                  <Pill hue={localConfig.userDataCheck.hasSaveDir ? 'sky' : 'neutral'}>
                    {localConfig.userDataCheck.hasSaveDir ? 'save/ presente' : 'Sin save/'}
                  </Pill>
                </>
              )}
            </div>
          )}
        </div>

        {detectMessage && (
          <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            {detectMessage}
          </p>
        )}

        {errorMessage && (
          <p className="text-xs" style={{ color: 'var(--coral, #e74c3c)' }}>
            {errorMessage}
          </p>
        )}

        <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
          Las rutas locales de X4 se guardan únicamente en este equipo (
          <code>{localConfig?.localConfigPath ?? '%APPDATA%\\Armali.Local\\fenrir.local.json'}</code>
          ) y nunca se sincronizan con OneDrive.
        </p>
      </div>
    </Dialog>
  );
}
