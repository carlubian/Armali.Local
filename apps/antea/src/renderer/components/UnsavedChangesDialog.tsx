import { Button, Dialog, Icon } from '@armali/ui';

export interface UnsavedChangesDialogProps {
  open: boolean;
  documentName: string;
  isSaving: boolean;
  onSaveAndContinue: () => void;
  onDiscardAndContinue: () => void;
  onCancel: () => void;
}

export function UnsavedChangesDialog({
  open,
  documentName,
  isSaving,
  onSaveAndContinue,
  onDiscardAndContinue,
  onCancel,
}: UnsavedChangesDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title="Cambios sin guardar"
      icon="warning"
      hue="apricot"
      width={460}
      footer={
        <>
          <Button variant="quiet" disabled={isSaving} onClick={onCancel}>
            Cancelar
          </Button>
          <Button variant="danger" disabled={isSaving} onClick={onDiscardAndContinue}>
            Descartar cambios
          </Button>
          <Button
            variant="primary"
            icon="cloud-check"
            disabled={isSaving}
            onClick={onSaveAndContinue}
          >
            {isSaving ? 'Guardando…' : 'Guardar y continuar'}
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <Icon name="warning" size={20} />
        <p className="text-body">
          Tienes cambios sin guardar en <strong>{documentName}</strong>. ¿Qué deseas hacer antes de
          continuar?
        </p>
      </div>
    </Dialog>
  );
}
