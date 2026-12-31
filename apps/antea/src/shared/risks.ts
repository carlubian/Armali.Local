import { z } from 'zod';
import { FourLetterCodeSchema } from './proyectos.js';

export const RISK_CATEGORIES = [
  'Económico',
  'Legal',
  'Temporal',
  'Comodidad',
  'Social',
  'Laboral',
  'Sanitario',
  'Estructural',
  'Otros',
] as const;

export const RiskCategorySchema = z.enum(RISK_CATEGORIES, {
  message: `La categoría debe ser una de: ${RISK_CATEGORIES.join(', ')}.`,
});

export type RiskCategory = z.infer<typeof RiskCategorySchema>;

export const RISK_SCORE_MIN = 1;
export const RISK_SCORE_MAX = 5;

export const RISK_WARNING_THRESHOLD = 25;
export const RISK_CRITICAL_THRESHOLD = 60;

export type RiskSeverityBand = 'low' | 'medium' | 'high';

export function normalizeRiskTitle(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export const RiskTitleSchema = z
  .string()
  .transform(normalizeRiskTitle)
  .refine((val) => val.length >= 1, {
    message: 'El título del riesgo es obligatorio.',
  })
  .refine((val) => val.length <= 160, {
    message: 'El título del riesgo no puede superar los 160 caracteres.',
  });

export const RiskScoreSchema = z
  .number()
  .int('La puntuación debe ser un número entero entre 1 y 5.')
  .min(RISK_SCORE_MIN, 'La puntuación mínima es 1.')
  .max(RISK_SCORE_MAX, 'La puntuación máxima es 5.');

export const RiskMitigationPlanSchema = z
  .string()
  .max(10000, 'El plan de mitigación no puede superar los 10.000 caracteres.')
  .default('');

export const RiskItemSchema = z.object({
  id: z.string().min(1, 'El identificador del riesgo es obligatorio.'),
  title: RiskTitleSchema,
  category: RiskCategorySchema,
  probability: RiskScoreSchema,
  severity: RiskScoreSchema,
  mitigation: RiskScoreSchema,
  mitigationPlan: RiskMitigationPlanSchema,
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export type RiskItem = z.infer<typeof RiskItemSchema>;

export const RisksFileSchema = z
  .object({
    version: z.literal(1).default(1),
    risks: z.array(RiskItemSchema).default([]),
  })
  .superRefine((file, ctx) => {
    const seenIds = new Set<string>();
    file.risks.forEach((risk, index) => {
      if (seenIds.has(risk.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['risks', index, 'id'],
          message: `El riesgo con identificador "${risk.id}" está duplicado.`,
        });
      } else {
        seenIds.add(risk.id);
      }
    });
  });

export type RisksFile = z.infer<typeof RisksFileSchema>;

export function createEmptyRisksFile(): RisksFile {
  return {
    version: 1,
    risks: [],
  };
}

/**
 * Calculates risk level in memory (`probability × severity × mitigation`).
 * This derived metric is intentionally never persisted in `risks.yaml`.
 */
export function calculateRiskLevel(
  risk: Pick<RiskItem, 'probability' | 'severity' | 'mitigation'>,
): number {
  return risk.probability * risk.severity * risk.mitigation;
}

export function getRiskSeverityBand(level: number): RiskSeverityBand {
  if (level >= RISK_CRITICAL_THRESHOLD) {
    return 'high';
  }
  if (level >= RISK_WARNING_THRESHOLD) {
    return 'medium';
  }
  return 'low';
}

// --- RPC Contracts ---

const RiskProjectRefSchema = z.object({
  programId: FourLetterCodeSchema,
  axisId: FourLetterCodeSchema,
  folderName: z.string().min(1),
});

export type RiskProjectRef = z.input<typeof RiskProjectRefSchema>;

export const ListRisksInputSchema = RiskProjectRefSchema;
export type ListRisksInput = z.input<typeof ListRisksInputSchema>;

export const CreateRiskInputSchema = RiskProjectRefSchema.extend({
  title: RiskTitleSchema,
  category: RiskCategorySchema,
  probability: RiskScoreSchema,
  severity: RiskScoreSchema,
  mitigation: RiskScoreSchema,
  mitigationPlan: RiskMitigationPlanSchema.optional(),
});
export type CreateRiskInput = z.input<typeof CreateRiskInputSchema>;

export const UpdateRiskInputSchema = RiskProjectRefSchema.extend({
  id: z.string().min(1),
  title: RiskTitleSchema,
  category: RiskCategorySchema,
  probability: RiskScoreSchema,
  severity: RiskScoreSchema,
  mitigation: RiskScoreSchema,
  mitigationPlan: RiskMitigationPlanSchema.optional(),
});
export type UpdateRiskInput = z.input<typeof UpdateRiskInputSchema>;

export const UpdateRiskMitigationPlanInputSchema = RiskProjectRefSchema.extend({
  id: z.string().min(1),
  mitigationPlan: RiskMitigationPlanSchema,
});
export type UpdateRiskMitigationPlanInput = z.input<typeof UpdateRiskMitigationPlanInputSchema>;

export const DeleteRiskInputSchema = RiskProjectRefSchema.extend({
  id: z.string().min(1),
});
export type DeleteRiskInput = z.input<typeof DeleteRiskInputSchema>;

export interface RiskMutationResult {
  file: RisksFile;
  risk: RiskItem;
}

export interface DeleteRiskResult {
  file: RisksFile;
  deletedId: string;
}
