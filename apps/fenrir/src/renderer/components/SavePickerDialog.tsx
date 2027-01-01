import { useEffect, useState } from 'react';
import { Button, Dialog, Icon, IconButton, Pill, Progress, TextField } from '@armali/ui';
import type { RuntimeMode } from '@armali/runtime';
import { formatPlayTime } from '../../shared/diplomacy.js';
import type {
  FenrirSaveAnalyzeProgressEvent,
  SaveCatalogItem,
  SaveCatalogResult,
  SaveCatalogStatus,
} from '../../shared/saves.js';

export interface SavePickerDialogProps {
  open: boolean;
  onClose: () => void;
  mode: RuntimeMode;
  catalog: SaveCatalogResult | undefined;
  isLoadingCatalog: boolean;
  activeSaveKey: string | null;
  isAnalyzing: boolean;
  analyzeProgress: FenrirSaveAnalyzeProgressEvent | null;
  onRefreshCatalog: () => void;
  onSelectCachedSave: (saveKey: string) => void;
  onAnalyzeLocalSave: (input: { filePath?: string; saveKey?: string; force?: boolean }) => Promise<void>;
  onPickSaveFile: () => Promise<string | null>;
  onDeleteSummary: (saveKey: string) => Promise<void>;
}

const STATUS_META: Record<
  SaveCatalogStatus,
  { label: string; hue: 'mint' | 'apricot' | 'neutral' | 'sky' }
> = {
  fresh: { label: 'Actualizado', hue: 'mint' },
  stale: { label: 'Modificado', hue: 'apricot' },
  unanalyzed: { label: 'Sin analizar', hue: 'neutral' },
  'summary-only': { label: 'Solo resumen', hue: 'sky' },
};

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${bytes} B`;
}

export function SavePickerDialog({
  open,
  onClose,
  mode,
  catalog,
  isLoadingCatalog,
  activeSaveKey,
  isAnalyzing,
  analyzeProgress,
  onRefreshCatalog,
  onSelectCachedSave,
  onAnalyzeLocalSave,
  onPickSaveFile,
  onDeleteSummary,
}: SavePickerDialogProps) {
  const [manualPath, setManualPath] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);
    onRefreshCatalog();
  }, [open, onRefreshCatalog]);

  const handleOpenItem = async (item: SaveCatalogItem, force = false) => {
    setErrorMessage(null);
    if (!force && (item.status === 'fresh' || item.status === 'summary-only') && item.summaryIndex) {
      onSelectCachedSave(item.saveKey);
      onClose();
      return;
    }

    try {
      await onAnalyzeLocalSave({
        filePath: item.localFile?.filePath,
        saveKey: item.saveKey,
        force,
      });
      onClose();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const handleBrowseManual = async () => {
    setErrorMessage(null);
    try {
      const picked = await onPickSaveFile();
      if (!picked) return;
      setManualPath(picked);
      await onAnalyzeLocalSave({ filePath: picked, force: false });
      onClose();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const handleAnalyzeManualPath = async () => {
    const trimmed = manualPath.trim();
    if (!trimmed) return;
    setErrorMessage(null);
    try {
      await onAnalyzeLocalSave({ filePath: trimmed, force: false });
      onClose();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const handleDelete = async (saveKey: string) => {
    setErrorMessage(null);
    try {
      await onDeleteSummary(saveKey);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const items = catalog?.items ?? [];

  return (
    <Dialog
      open={open}
      onClose={isAnalyzing ? () => undefined : onClose}
      title="Elegir partida guardada"
      icon="files"
      hue="sky"
      width={680}
      footer={
        <>
          <Button
            variant="secondary"
            icon="swap"
            disabled={isAnalyzing || isLoadingCatalog}
            onClick={onRefreshCatalog}
          >
            Refrescar lista
          </Button>
          <div className="flex-1" />
          <Button variant="quiet" disabled={isAnalyzing} onClick={onClose}>
            Cerrar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {isAnalyzing && analyzeProgress && (
          <div
            className="flex flex-col gap-2 rounded-lg p-3"
            style={{
              background: 'rgba(56, 189, 248, 0.1)',
              border: '1px solid rgba(56, 189, 248, 0.3)',
            }}
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium">{analyzeProgress.message}</span>
              <span className="font-mono">{analyzeProgress.percent}%</span>
            </div>
            <Progress
              value={analyzeProgress.percent}
              max={100}
              hue="sky"
              label={analyzeProgress.message}
            />
          </div>
        )}

        {errorMessage && (
          <div
            className="rounded-lg p-3 text-xs"
            style={{
              background: 'rgba(231, 76, 60, 0.12)',
              border: '1px solid rgba(231, 76, 60, 0.3)',
            }}
          >
            <strong>Error:</strong> {errorMessage}
          </div>
        )}

        {catalog?.indexValidationError && (
          <div
            className="rounded-lg p-3 text-xs"
            style={{
              background: 'rgba(245, 158, 11, 0.12)',
              border: '1px solid rgba(245, 158, 11, 0.3)',
            }}
          >
            <strong>Aviso índice OneDrive:</strong> {catalog.indexValidationError}
          </div>
        )}

        {/* Automatic saves list */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
              Partidas detectadas y resúmenes guardados
            </span>
            {catalog?.saveDirPath && (
              <span className="truncate font-mono text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                {catalog.saveDirPath}
              </span>
            )}
          </div>

          {items.length === 0 ? (
            <div
              className="rounded-lg p-4 text-center text-xs"
              style={{
                background: 'rgba(255, 255, 255, 0.03)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                color: 'var(--ink-muted)',
              }}
            >
              {isLoadingCatalog
                ? 'Escaneando carpeta de partidas guardadas...'
                : catalog?.saveDirExists === false
                  ? 'No se encontró la carpeta save/ en la ruta de usuario de X4. Configura la ruta o carga un archivo manualmente.'
                  : 'No se encontraron partidas guardadas (.xml.gz / .xml) ni resúmenes en OneDrive.'}
            </div>
          ) : (
            <div className="flex max-h-72 flex-col gap-1.5 overflow-y-auto pr-1">
              {items.map((item) => {
                const statusMeta = STATUS_META[item.status];
                const isSelected = item.saveKey === activeSaveKey;
                const displayName =
                  item.summaryIndex?.metadata.saveName ||
                  item.localFile?.fileName ||
                  item.saveKey;
                const fileName =
                  item.localFile?.fileName ?? item.summaryIndex?.source.sourceFileName ?? '';
                const modifiedAt = item.localFile
                  ? new Date(item.localFile.mtimeMs).toLocaleString()
                  : item.summaryIndex
                    ? new Date(item.summaryIndex.analyzedAt).toLocaleString()
                    : '';

                return (
                  <div
                    key={item.saveKey}
                    className="flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-xs"
                    style={{
                      background: isSelected
                        ? 'rgba(56, 189, 248, 0.12)'
                        : 'rgba(255, 255, 255, 0.03)',
                      border: isSelected
                        ? '1px solid rgba(56, 189, 248, 0.4)'
                        : '1px solid rgba(255, 255, 255, 0.07)',
                    }}
                  >
                    <div className="flex min-w-0 flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <Icon name="files" size={14} />
                        <span className="truncate font-semibold">{displayName}</span>
                        <Pill hue={statusMeta.hue} dot>
                          {statusMeta.label}
                        </Pill>
                        {isSelected && <Pill hue="sky">Activa</Pill>}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                        <span className="font-mono">{fileName}</span>
                        {item.localFile && <span>· {formatFileSize(item.localFile.size)}</span>}
                        {item.summaryIndex && (
                          <>
                            <span>
                              · Jugado: {formatPlayTime(item.summaryIndex.metadata.timePlayedSeconds)}
                            </span>
                            {item.summaryIndex.metadata.playerName && (
                              <span>· {item.summaryIndex.metadata.playerName}</span>
                            )}
                          </>
                        )}
                        {modifiedAt && <span>· {modifiedAt}</span>}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {item.status === 'stale' && item.summaryIndex && (
                        <Button
                          variant="quiet"
                          size="sm"
                          disabled={isAnalyzing}
                          onClick={() => {
                            onSelectCachedSave(item.saveKey);
                            onClose();
                          }}
                        >
                          Usar caché
                        </Button>
                      )}
                      <Button
                        variant={item.status === 'fresh' || item.status === 'summary-only' ? 'secondary' : 'primary'}
                        size="sm"
                        disabled={isAnalyzing}
                        onClick={() =>
                          void handleOpenItem(item, item.status === 'stale')
                        }
                      >
                        {item.status === 'fresh' || item.status === 'summary-only'
                          ? 'Abrir'
                          : item.status === 'stale'
                            ? 'Reanalizar'
                            : 'Analizar'}
                      </Button>
                      {item.summaryIndex && (
                        <IconButton
                          icon="trash"
                          label="Eliminar resumen de OneDrive"
                          variant="quiet"
                          size="sm"
                          disabled={isAnalyzing}
                          onClick={() => void handleDelete(item.saveKey)}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <hr style={{ borderColor: 'var(--border-subtle, rgba(255,255,255,0.08))' }} />

        {/* Manual file load */}
        <div className="flex flex-col gap-2">
          <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-muted)' }}>
            Cargar archivo manualmente (.xml.gz / .xml)
          </div>
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <TextField
                label="Ruta local del archivo de partida"
                placeholder="C:\Users\...\Documents\Egosoft\X4\...\save\save_001.xml.gz"
                value={manualPath}
                onChange={(e) => setManualPath(e.target.value)}
                disabled={isAnalyzing}
              />
            </div>
            {mode === 'electron' && (
              <Button
                variant="secondary"
                icon="folder-open"
                disabled={isAnalyzing}
                onClick={() => void handleBrowseManual()}
              >
                Examinar...
              </Button>
            )}
            <Button
              variant="primary"
              icon="upload-simple"
              disabled={isAnalyzing || !manualPath.trim()}
              onClick={() => void handleAnalyzeManualPath()}
            >
              Analizar
            </Button>
          </div>
          <p className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
            En OneDrive solo se guarda un resumen ligero (&lt; 100 KB) con propietarios, disputa y
            relaciones diplomáticas; nunca se copia la partida completa ni rutas absolutas.
          </p>
        </div>
      </div>
    </Dialog>
  );
}
