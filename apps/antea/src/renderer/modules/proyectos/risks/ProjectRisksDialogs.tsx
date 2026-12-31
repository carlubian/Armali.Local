import { useEffect, useState } from 'react';
import { Button, Dialog, Icon, Pill, Select, TextArea, TextField } from '@armali/ui';
import {
  calculateRiskLevel,
  getRiskSeverityBand,
  type RiskCategory,
  type RiskItem,
} from '../../../../shared/risks.js';
import {
  MITIGATION_OPTIONS,
  PROBABILITY_OPTIONS,
  RISK_CATEGORY_META,
  RISK_CATEGORY_OPTIONS,
  RISK_SEVERITY_BAND_META,
  SEVERITY_OPTIONS,
} from './riskMeta.js';

export type ProjectRisksDialogState =
  | { kind: 'none' }
  | { kind: 'create-risk' }
  | { kind: 'edit-risk'; risk: RiskItem }
  | { kind: 'mitigation-plan'; risk: RiskItem }
  | { kind: 'delete-risk'; risk: RiskItem };

interface ProjectRisksDialogsProps {
  dialog: ProjectRisksDialogState;
  isPending: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onCreateRisk: (input: {
    title: string;
    category: RiskCategory;
    probability: number;
    severity: number;
    mitigation: number;
    mitigationPlan: string;
  }) => void;
  onUpdateRisk: (input: {
    id: string;
    title: string;
    category: RiskCategory;
    probability: number;
    severity: number;
    mitigation: number;
    mitigationPlan: string;
  }) => void;
  onUpdateMitigationPlan: (input: { id: string; mitigationPlan: string }) => void;
  onDeleteRisk: (id: string) => void;
}

export function ProjectRisksDialogs({
  dialog,
  isPending,
  errorMessage,
  onClose,
  onCreateRisk,
  onUpdateRisk,
  onUpdateMitigationPlan,
  onDeleteRisk,
}: ProjectRisksDialogsProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<RiskCategory>('Económico');
  const [probability, setProbability] = useState('3');
  const [severity, setSeverity] = useState('3');
  const [mitigation, setMitigation] = useState('3');
  const [mitigationPlan, setMitigationPlan] = useState('');

  useEffect(() => {
    if (dialog.kind === 'create-risk') {
      setTitle('');
      setCategory('Económico');
      setProbability('3');
      setSeverity('3');
      setMitigation('3');
      setMitigationPlan('');
    } else if (dialog.kind === 'edit-risk') {
      setTitle(dialog.risk.title);
      setCategory(dialog.risk.category);
      setProbability(String(dialog.risk.probability));
      setSeverity(String(dialog.risk.severity));
      setMitigation(String(dialog.risk.mitigation));
      setMitigationPlan(dialog.risk.mitigationPlan);
    } else if (dialog.kind === 'mitigation-plan') {
      setMitigationPlan(dialog.risk.mitigationPlan);
    }
  }, [dialog]);

  // --- Create / Edit Risk ---
  if (dialog.kind === 'create-risk' || dialog.kind === 'edit-risk') {
    const isEdit = dialog.kind === 'edit-risk';
    const probNum = Number.parseInt(probability, 10) || 1;
    const sevNum = Number.parseInt(severity, 10) || 1;
    const mitNum = Number.parseInt(mitigation, 10) || 1;
    const level = calculateRiskLevel({
      probability: probNum,
      severity: sevNum,
      mitigation: mitNum,
    });
    const bandMeta = RISK_SEVERITY_BAND_META[getRiskSeverityBand(level)];
    const trimmedTitle = title.trim();
    const canSubmit = trimmedTitle.length > 0 && !isPending;

    const handleSubmit = () => {
      if (!canSubmit) return;
      if (isEdit) {
        onUpdateRisk({
          id: dialog.risk.id,
          title: trimmedTitle,
          category,
          probability: probNum,
          severity: sevNum,
          mitigation: mitNum,
          mitigationPlan,
        });
      } else {
        onCreateRisk({
          title: trimmedTitle,
          category,
          probability: probNum,
          severity: sevNum,
          mitigation: mitNum,
          mitigationPlan,
        });
      }
    };

    return (
      <Dialog
        open
        onClose={onClose}
        title={isEdit ? 'Editar riesgo' : 'Nuevo riesgo'}
        icon={isEdit ? 'pencil-simple' : 'plus-circle'}
        hue="apricot"
        width={580}
        footer={
          <>
            <Button variant="quiet" onClick={onClose} disabled={isPending}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              icon={isEdit ? 'check' : 'plus-circle'}
              disabled={!canSubmit}
              onClick={handleSubmit}
            >
              {isPending
                ? isEdit
                  ? 'Guardando...'
                  : 'Creando...'
                : isEdit
                  ? 'Guardar cambios'
                  : 'Crear riesgo'}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <TextField
            label="Título del riesgo"
            placeholder="Ej. Sobrecoste por cambio de proveedor"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus
          />

          <Select
            label="Categoría"
            options={RISK_CATEGORY_OPTIONS}
            value={category}
            onChange={(val) => setCategory(val as RiskCategory)}
            icon={RISK_CATEGORY_META[category].icon}
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Select
              label="Probabilidad (1–5)"
              options={PROBABILITY_OPTIONS}
              value={probability}
              onChange={setProbability}
            />
            <Select
              label="Severidad (1–5)"
              options={SEVERITY_OPTIONS}
              value={severity}
              onChange={setSeverity}
            />
            <Select
              label="Mitigación (5 = peor)"
              options={MITIGATION_OPTIONS}
              value={mitigation}
              onChange={setMitigation}
            />
          </div>

          <div
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg p-3 text-sm"
            style={{ background: 'var(--surface-2)', color: 'var(--ink-muted)' }}
          >
            <div className="flex items-center gap-2">
              <Icon name="info" size={16} />
              <span>
                Nivel calculado:{' '}
                <strong className="font-mono">
                  {probNum} × {sevNum} × {mitNum} = {level}
                </strong>
              </span>
            </div>
            <Pill hue={bandMeta.hue} icon={bandMeta.icon} solid={bandMeta.solid}>
              {bandMeta.label} · {level}
            </Pill>
          </div>

          <TextArea
            label="Plan de mitigación"
            placeholder="Describe las acciones preventivas o de contingencia en texto libre (opcional)..."
            rows={4}
            value={mitigationPlan}
            onChange={(e) => setMitigationPlan(e.target.value)}
            hint="También puedes consultar o actualizar este plan más adelante desde la tabla."
          />

          {errorMessage && (
            <div
              className="flex items-start gap-2 rounded-lg p-3 text-sm"
              style={{ background: 'var(--coral-soft)', color: 'var(--coral-ink)' }}
            >
              <Icon name="warning-circle" size={16} />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>
      </Dialog>
    );
  }

  // --- Dedicated Mitigation Plan Popup ---
  if (dialog.kind === 'mitigation-plan') {
    const { risk } = dialog;
    const level = calculateRiskLevel(risk);
    const bandMeta = RISK_SEVERITY_BAND_META[getRiskSeverityBand(level)];
    const catMeta = RISK_CATEGORY_META[risk.category];
    const hasChanges = mitigationPlan !== risk.mitigationPlan;

    return (
      <Dialog
        open
        onClose={onClose}
        title="Plan de mitigación"
        icon="clipboard-text"
        hue="sky"
        width={600}
        footer={
          <>
            <Button variant="quiet" onClick={onClose} disabled={isPending}>
              Cerrar
            </Button>
            <Button
              variant="primary"
              icon="check"
              disabled={!hasChanges || isPending}
              onClick={() =>
                onUpdateMitigationPlan({
                  id: risk.id,
                  mitigationPlan,
                })
              }
            >
              {isPending ? 'Guardando...' : 'Guardar plan'}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <p className="text-strong">{risk.title}</p>
            <div className="flex flex-wrap items-center gap-2">
              <Pill hue={catMeta.hue} icon={catMeta.icon}>
                {catMeta.label}
              </Pill>
              <Pill hue={bandMeta.hue} icon={bandMeta.icon} solid={bandMeta.solid}>
                Nivel {level} · {bandMeta.label}
              </Pill>
              <span className="text-xs font-mono" style={{ color: 'var(--ink-muted)' }}>
                P:{risk.probability} × S:{risk.severity} × M:{risk.mitigation}
              </span>
            </div>
          </div>

          <TextArea
            label="Plan de mitigación"
            placeholder="Sin plan de mitigación definido todavía. Escribe aquí las medidas preventivas, responsables o plan de contingencia..."
            rows={8}
            value={mitigationPlan}
            onChange={(e) => setMitigationPlan(e.target.value)}
            autoFocus
          />

          {errorMessage && (
            <div
              className="flex items-start gap-2 rounded-lg p-3 text-sm"
              style={{ background: 'var(--coral-soft)', color: 'var(--coral-ink)' }}
            >
              <Icon name="warning-circle" size={16} />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>
      </Dialog>
    );
  }

  // --- Delete Risk ---
  if (dialog.kind === 'delete-risk') {
    const { risk } = dialog;
    const level = calculateRiskLevel(risk);
    const bandMeta = RISK_SEVERITY_BAND_META[getRiskSeverityBand(level)];
    const catMeta = RISK_CATEGORY_META[risk.category];

    return (
      <Dialog
        open
        onClose={onClose}
        title="Eliminar riesgo"
        icon="trash"
        hue="coral"
        width={480}
        footer={
          <>
            <Button variant="quiet" onClick={onClose} disabled={isPending}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              icon="trash"
              disabled={isPending}
              onClick={() => onDeleteRisk(risk.id)}
            >
              {isPending ? 'Eliminando...' : 'Eliminar riesgo'}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Pill hue={catMeta.hue} icon={catMeta.icon}>
              {catMeta.label}
            </Pill>
            <Pill hue={bandMeta.hue} icon={bandMeta.icon} solid={bandMeta.solid}>
              Nivel {level} · {bandMeta.label}
            </Pill>
          </div>

          <p className="text-body">
            ¿Seguro que deseas eliminar el riesgo <strong>{risk.title}</strong> de{' '}
            <code>risks.yaml</code>?
          </p>

          <p className="text-sm" style={{ color: 'var(--coral-ink)' }}>
            Esta acción eliminará también su plan de mitigación y no se puede deshacer.
          </p>

          {errorMessage && (
            <div
              className="flex items-start gap-2 rounded-lg p-3 text-sm"
              style={{ background: 'var(--coral-soft)', color: 'var(--coral-ink)' }}
            >
              <Icon name="warning-circle" size={16} />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>
      </Dialog>
    );
  }

  return null;
}
