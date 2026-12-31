import { useEffect, useState } from 'react';
import { Button, Dialog, Icon, TextField } from '@armali/ui';
import { stripMarkdownExtension, type DocTreeNode } from '../../../../shared/documents.js';

export type ProjectDocsDialogState =
  | { kind: 'none' }
  | { kind: 'create-file'; parentPath: string }
  | { kind: 'create-folder'; parentPath: string }
  | { kind: 'rename'; node: DocTreeNode }
  | { kind: 'delete'; node: DocTreeNode };

interface ProjectDocsDialogsProps {
  dialog: ProjectDocsDialogState;
  isPending: boolean;
  errorMessage: string | null;
  /** Folder label shown in dialog paths (defaults to 'docs') */
  rootLabel?: string;
  onClose: () => void;
  onCreateFile: (parentPath: string, name: string) => void;
  onCreateFolder: (parentPath: string, name: string) => void;
  onRename: (relativePath: string, newName: string) => void;
  onDelete: (relativePath: string) => void;
}

export function ProjectDocsDialogs({
  dialog,
  isPending,
  errorMessage,
  rootLabel = 'docs',
  onClose,
  onCreateFile,
  onCreateFolder,
  onRename,
  onDelete,
}: ProjectDocsDialogsProps) {
  const [name, setName] = useState('');

  useEffect(() => {
    if (dialog.kind === 'create-file' || dialog.kind === 'create-folder') {
      setName('');
    } else if (dialog.kind === 'rename') {
      setName(
        dialog.node.kind === 'file' ? stripMarkdownExtension(dialog.node.name) : dialog.node.name,
      );
    }
  }, [dialog]);

  if (dialog.kind === 'none') {
    return null;
  }

  if (dialog.kind === 'create-file') {
    const location = dialog.parentPath ? `${rootLabel}/${dialog.parentPath}/` : `${rootLabel}/`;
    const trimmed = name.trim();
    const canSubmit = trimmed.length > 0 && !isPending;

    return (
      <Dialog
        open
        onClose={onClose}
        title="Nuevo documento Markdown"
        icon="file-text"
        hue="mint"
        width={460}
        footer={
          <>
            <Button variant="quiet" disabled={isPending} onClick={onClose}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              icon="plus"
              disabled={!canSubmit}
              onClick={() => onCreateFile(dialog.parentPath, trimmed)}
            >
              {isPending ? 'Creando…' : 'Crear documento'}
            </Button>
          </>
        }
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (canSubmit) onCreateFile(dialog.parentPath, trimmed);
          }}
        >
          <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>
            Ubicación: <code>{location}</code>
          </p>
          <TextField
            label="Nombre del documento"
            placeholder="Ej. Arquitectura técnica"
            hint="Se añadirá automáticamente la extensión .md si no la incluyes."
            value={name}
            autoFocus
            disabled={isPending}
            onChange={(e) => setName(e.target.value)}
            error={errorMessage ?? undefined}
          />
        </form>
      </Dialog>
    );
  }

  if (dialog.kind === 'create-folder') {
    const location = dialog.parentPath ? `${rootLabel}/${dialog.parentPath}/` : `${rootLabel}/`;
    const trimmed = name.trim();
    const canSubmit = trimmed.length > 0 && !isPending;

    return (
      <Dialog
        open
        onClose={onClose}
        title="Nueva carpeta"
        icon="folder"
        hue="sky"
        width={460}
        footer={
          <>
            <Button variant="quiet" disabled={isPending} onClick={onClose}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              icon="plus"
              disabled={!canSubmit}
              onClick={() => onCreateFolder(dialog.parentPath, trimmed)}
            >
              {isPending ? 'Creando…' : 'Crear carpeta'}
            </Button>
          </>
        }
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (canSubmit) onCreateFolder(dialog.parentPath, trimmed);
          }}
        >
          <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>
            Ubicación: <code>{location}</code>
          </p>
          <TextField
            label="Nombre de la carpeta"
            placeholder="Ej. Reuniones"
            value={name}
            autoFocus
            disabled={isPending}
            onChange={(e) => setName(e.target.value)}
            error={errorMessage ?? undefined}
          />
        </form>
      </Dialog>
    );
  }

  if (dialog.kind === 'rename') {
    const isFile = dialog.node.kind === 'file';
    const trimmed = name.trim();
    const canSubmit = trimmed.length > 0 && !isPending;

    return (
      <Dialog
        open
        onClose={onClose}
        title={isFile ? 'Renombrar documento' : 'Renombrar carpeta'}
        icon="pencil-simple"
        hue="iris"
        width={460}
        footer={
          <>
            <Button variant="quiet" disabled={isPending} onClick={onClose}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              icon="check"
              disabled={!canSubmit}
              onClick={() => onRename(dialog.node.relativePath, trimmed)}
            >
              {isPending ? 'Renombrando…' : 'Renombrar'}
            </Button>
          </>
        }
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (canSubmit) onRename(dialog.node.relativePath, trimmed);
          }}
        >
          <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>
            Ruta actual: <code>{rootLabel}/{dialog.node.relativePath}</code>
          </p>
          <TextField
            label="Nuevo nombre"
            hint={isFile ? 'La extensión .md se mantendrá automáticamente.' : undefined}
            value={name}
            autoFocus
            disabled={isPending}
            onChange={(e) => setName(e.target.value)}
            error={errorMessage ?? undefined}
          />
        </form>
      </Dialog>
    );
  }

  // Delete confirmation
  const isFolder = dialog.node.kind === 'folder';
  const childCount = dialog.node.children?.length ?? 0;

  return (
    <Dialog
      open
      onClose={onClose}
      title={isFolder ? 'Eliminar carpeta' : 'Eliminar documento'}
      icon="trash"
      hue="coral"
      width={460}
      footer={
        <>
          <Button variant="quiet" disabled={isPending} onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="danger"
            icon="trash"
            disabled={isPending}
            onClick={() => onDelete(dialog.node.relativePath)}
          >
            {isPending ? 'Eliminando…' : 'Eliminar'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <Icon name="warning" size={20} />
          <div className="flex flex-col gap-1.5">
            <p className="text-body">
              ¿Seguro que deseas eliminar{' '}
              <strong>{dialog.node.name}</strong>?
            </p>
            <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>
              Ruta: <code>{rootLabel}/{dialog.node.relativePath}</code>
            </p>
            {isFolder && childCount > 0 && (
              <p className="text-sm" style={{ color: 'var(--coral-ink)' }}>
                Esta carpeta contiene elementos en su interior. Se eliminará todo su contenido de
                forma permanente.
              </p>
            )}
          </div>
        </div>

        {errorMessage && (
          <div
            className="rounded-lg p-3 text-sm"
            style={{ background: 'var(--coral-soft)', color: 'var(--coral-ink)' }}
          >
            {errorMessage}
          </div>
        )}
      </div>
    </Dialog>
  );
}
