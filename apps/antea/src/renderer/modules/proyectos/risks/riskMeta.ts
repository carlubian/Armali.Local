import type { Hue, IconName } from '@armali/ui';
import {
  RISK_CATEGORIES,
  type RiskCategory,
  type RiskSeverityBand,
} from '../../../../shared/risks.js';

export interface RiskCategoryMeta {
  value: RiskCategory;
  label: string;
  icon: IconName;
  hue: Hue;
}

export const RISK_CATEGORY_META: Record<RiskCategory, RiskCategoryMeta> = {
  Económico: {
    value: 'Económico',
    label: 'Económico',
    icon: 'wallet',
    hue: 'mint',
  },
  Legal: {
    value: 'Legal',
    label: 'Legal',
    icon: 'lock-simple',
    hue: 'iris',
  },
  Temporal: {
    value: 'Temporal',
    label: 'Temporal',
    icon: 'clock',
    hue: 'sky',
  },
  Comodidad: {
    value: 'Comodidad',
    label: 'Comodidad',
    icon: 'coffee',
    hue: 'orchid',
  },
  Social: {
    value: 'Social',
    label: 'Social',
    icon: 'users',
    hue: 'apricot',
  },
  Laboral: {
    value: 'Laboral',
    label: 'Laboral',
    icon: 'suitcase-rolling',
    hue: 'iris',
  },
  Sanitario: {
    value: 'Sanitario',
    label: 'Sanitario',
    icon: 'warning-circle',
    hue: 'coral',
  },
  Estructural: {
    value: 'Estructural',
    label: 'Estructural',
    icon: 'hammer',
    hue: 'butter',
  },
  Otros: {
    value: 'Otros',
    label: 'Otros',
    icon: 'tag',
    hue: 'neutral',
  },
};

export const RISK_CATEGORY_OPTIONS = RISK_CATEGORIES.map((category) => ({
  value: category,
  label: RISK_CATEGORY_META[category].label,
  icon: RISK_CATEGORY_META[category].icon,
  hue: RISK_CATEGORY_META[category].hue,
}));

export const PROBABILITY_OPTIONS = [
  { value: '1', label: '1 · Muy baja' },
  { value: '2', label: '2 · Baja' },
  { value: '3', label: '3 · Media' },
  { value: '4', label: '4 · Alta' },
  { value: '5', label: '5 · Muy alta' },
];

export const SEVERITY_OPTIONS = [
  { value: '1', label: '1 · Muy baja' },
  { value: '2', label: '2 · Baja' },
  { value: '3', label: '3 · Moderada' },
  { value: '4', label: '4 · Alta' },
  { value: '5', label: '5 · Crítica' },
];

export const MITIGATION_OPTIONS = [
  { value: '1', label: '1 · Muy mitigado' },
  { value: '2', label: '2 · Mitigación alta' },
  { value: '3', label: '3 · Mitigación parcial' },
  { value: '4', label: '4 · Difícil de mitigar' },
  { value: '5', label: '5 · Sin mitigación (peor caso)' },
];

export interface RiskSeverityBandMeta {
  band: RiskSeverityBand;
  label: string;
  hue: Hue;
  icon: IconName;
  solid: boolean;
}

export const RISK_SEVERITY_BAND_META: Record<RiskSeverityBand, RiskSeverityBandMeta> = {
  low: {
    band: 'low',
    label: 'Bajo',
    hue: 'mint',
    icon: 'check-circle',
    solid: false,
  },
  medium: {
    band: 'medium',
    label: 'Medio',
    hue: 'butter',
    icon: 'warning',
    solid: false,
  },
  high: {
    band: 'high',
    label: 'Crítico',
    hue: 'coral',
    icon: 'warning-circle',
    solid: true,
  },
};
