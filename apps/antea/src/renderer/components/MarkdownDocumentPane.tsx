import { useEffect, type ReactNode } from 'react';
import {
  Button,
  Icon,
  MarkdownEditor,
  MarkdownView,
  Pill,
  Window,
  countWords,
  type Hue,
  type IconName,
  type MarkdownController,
} from '@armali/ui';

export type ExternalDocumentConflict = 'modified' | 'deleted' | null;

export interface MarkdownDocumentPaneProps {
  /** Whether a document is currently selected/open */
  hasDocument: boolean;
  /** Document title shown in the window bar */
  title: string;
  /** Secondary path or subtitle shown in window meta */
  subtitle?: string | null;
  icon?: IconName;
  hue?: Hue;
  value: string;
  onChange: (nextValue: string) => void;
  editor: MarkdownController;
  reading: boolean;
  isDirty: boolean;
  isSaving: boolean;
  isLoading: boolean;
  /** True when viewing a hierarchy file (e.g. instructions.md) that does not exist on disk yet */
  notCreatedYet?: boolean;
  error: string | null;
  externalConflict: ExternalDocumentConflict;
  onSave: () => void;
  onReloadFromDisk?: () => void;
  onDismissExternalConflict?: () => void;
  placeholder?: string;
  emptyState?: ReactNode;
}

/**
 * Reusable Markdown viewer/editor window built on Nacre's MarkdownView & MarkdownEditor.
 * Designed for reuse across Documentos (Phase 3) and Instrucciones IA (Phase 5).
 */
export function MarkdownDocumentPane({
  hasDocument,
  title,
  subtitle,
  icon = 'file-text',
  hue = 'sky',
  value,
  onChange,
  editor,
  reading,
  isDirty,
  isSaving,
  isLoading,
  notCreatedYet = false,
  error,
  externalConflict,
  onSave,
  onReloadFromDisk,
  onDismissExternalConflict,
  placeholder = 'Empieza a escribir en Markdown…',
  emptyState,
}: MarkdownDocumentPaneProps) {
  // Explicit Ctrl+S / Cmd+S keyboard shortcut
  useEffect(() => {
    if (!hasDocument) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (isDirty && !isSaving) {
          onSave();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasDocument, isDirty, isSaving, onSave]);

  if (!hasDocument) {
    return (
      <Window title={title} icon={icon} hue={hue} active className="h-full">
        {emptyState ?? (
          <div className="flex flex-col gap-3 max-w-2xl">
            <p className="text-body" style={{ color: 'var(--ink-muted)' }}>
              Selecciona un documento en el árbol lateral o crea uno nuevo desde la cinta superior.
            </p>
          </div>
        )}
      </Window>
    );
  }

  const words = countWords(value);

  const meta = (
    <div className="flex items-center gap-2">
      {subtitle && (
        <span className="text-xs font-mono hidden md:inline" style={{ color: 'var(--ink-muted)' }}>
          {subtitle}
        </span>
      )}
      {isSaving ? (
        <Pill hue="sky" dot>
          Guardando…
        </Pill>
      ) : isDirty ? (
        <Pill hue="apricot" dot>
          Sin guardar
        </Pill>
      ) : notCreatedYet ? (
        <Pill hue="neutral" dot>
          Sin crear
        </Pill>
      ) : (
        <Pill hue="mint" dot>
          Guardado
        </Pill>
      )}
      <Pill hue={reading ? 'sky' : 'mint'}>{reading ? 'Lectura' : 'Edición'}</Pill>
      <span className="text-xs tabular-nums" style={{ color: 'var(--ink-muted)' }}>
        {words === 1 ? '1 palabra' : `${words} palabras`}
      </span>
    </div>
  );

  return (
    <Window
      title={isDirty ? `${title} •` : title}
      icon={icon}
      hue={hue}
      meta={meta}
      active
      flush
      className="h-full"
    >
      <div className="flex flex-col h-full min-h-0">
        {externalConflict && (
          <div
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm shrink-0"
            style={{
              background: 'var(--butter-soft)',
              color: 'var(--butter-ink)',
              borderBottom: '1px solid var(--hairline)',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Icon name="warning" size={16} />
              <span>
                {externalConflict === 'deleted'
                  ? 'Este archivo fue eliminado externamente en disco. Puedes guardar para recrearlo o descartar tus cambios.'
                  : 'Este archivo cambió en disco mientras tenías cambios locales sin guardar.'}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {externalConflict === 'modified' && onReloadFromDisk && (
                <Button size="sm" variant="secondary" icon="arrow-u-up-right" onClick={onReloadFromDisk}>
                  Recargar desde disco
                </Button>
              )}
              {onDismissExternalConflict && (
                <Button size="sm" variant="quiet" onClick={onDismissExternalConflict}>
                  Mantener mis cambios
                </Button>
              )}
            </div>
          </div>
        )}

        {notCreatedYet && !externalConflict && (
          <div
            className="flex items-center gap-2 px-4 py-2 text-sm shrink-0"
            style={{
              background: 'var(--orchid-soft)',
              color: 'var(--orchid-ink)',
              borderBottom: '1px solid var(--hairline)',
            }}
          >
            <Icon name="info" size={16} />
            <span>
              Este archivo aún no existe en disco
              {subtitle ? (
                <>
                  {' '}
                  (<code>{subtitle}</code>)
                </>
              ) : null}
              . Cambia a <strong>Edición</strong> y guarda (<code>Ctrl+S</code>) para crearlo
              automáticamente.
            </span>
          </div>
        )}

        {error && (
          <div
            className="flex items-center gap-2 px-4 py-2.5 text-sm shrink-0"
            style={{
              background: 'var(--coral-soft)',
              color: 'var(--coral-ink)',
              borderBottom: '1px solid var(--hairline)',
            }}
          >
            <Icon name="warning-circle" size={16} />
            <span>{error}</span>
          </div>
        )}

        <div className="flex-1 min-h-0 relative">
          {isLoading ? (
            <div className="p-6">
              <p className="text-body" style={{ color: 'var(--ink-muted)' }}>
                Cargando documento…
              </p>
            </div>
          ) : (
            <>
              <MarkdownView value={value} label={title} editor={editor} hidden={!reading} />
              <MarkdownEditor
                value={value}
                onChange={onChange}
                editor={editor}
                label={title}
                placeholder={placeholder}
                hidden={reading}
              />
            </>
          )}
        </div>
      </div>
    </Window>
  );
}
