import { z } from 'zod';

export const CATALOG_FILE_NAME = 'catalog.yaml';
export const PROJECT_FILE_NAME = 'project.yaml';
export const RISKS_FILE_NAME = 'risks.yaml';
export const PROJECT_DOCS_DIR = 'docs';
export const PROJECT_AGENT_DIR = '_agent';

export const FOUR_LETTER_CODE_REGEX = /^[A-Z]{4}$/;

const WINDOWS_INVALID_CHARS_REGEX = /[<>:"/\\|?*\x00-\x1f]/g;
const WINDOWS_RESERVED_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
]);

export function normalizeCode(value: string): string {
  return value.trim().toUpperCase();
}

export function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export function formatProjectNumericId(numericId: number): string {
  return String(numericId).padStart(6, '0');
}

export function formatCanonicalProjectId(
  programId: string,
  axisId: string,
  numericId: number,
): string {
  return `${normalizeCode(programId)}${normalizeCode(axisId)}-${formatProjectNumericId(numericId)}`;
}

/**
 * Sanitizes a user-facing label so it is always a valid Windows directory/file name segment.
 */
export function sanitizeWindowsSegment(name: string): string {
  const cleaned = name
    .replace(WINDOWS_INVALID_CHARS_REGEX, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '');

  if (!cleaned) {
    return 'Sin nombre';
  }

  const upper = cleaned.toUpperCase();
  if (WINDOWS_RESERVED_NAMES.has(upper)) {
    return `${cleaned}_`;
  }

  return cleaned;
}

export function formatProjectFolderName(numericId: number, name: string): string {
  return `${formatProjectNumericId(numericId)} ${sanitizeWindowsSegment(name)}`;
}

export const FourLetterCodeSchema = z
  .string()
  .transform(normalizeCode)
  .refine((val) => FOUR_LETTER_CODE_REGEX.test(val), {
    message: 'El código debe tener exactamente 4 letras mayúsculas (A-Z).',
  });

export const EntityNameSchema = z
  .string()
  .transform(normalizeName)
  .refine((val) => val.length >= 1, {
    message: 'El nombre es obligatorio.',
  })
  .refine((val) => val.length <= 120, {
    message: 'El nombre no puede superar los 120 caracteres.',
  });

export const ProgramSchema = z.object({
  id: FourLetterCodeSchema,
  name: EntityNameSchema,
});

export type Program = z.infer<typeof ProgramSchema>;

export const AxisSchema = z.object({
  id: FourLetterCodeSchema,
  name: EntityNameSchema,
  programId: FourLetterCodeSchema,
});

export type Axis = z.infer<typeof AxisSchema>;

export const CatalogSchema = z
  .object({
    version: z.literal(1).default(1),
    lastProjectId: z.number().int().nonnegative().default(0),
    programs: z.array(ProgramSchema).default([]),
    axes: z.array(AxisSchema).default([]),
  })
  .superRefine((catalog, ctx) => {
    const seenCodes = new Map<string, string>();
    const seenProgramNames = new Set<string>();
    const seenAxisNames = new Set<string>();
    const programIds = new Set<string>();

    catalog.programs.forEach((program, index) => {
      programIds.add(program.id);

      if (seenCodes.has(program.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['programs', index, 'id'],
          message: `El código "${program.id}" está duplicado.`,
        });
      } else {
        seenCodes.set(program.id, `programa:${program.id}`);
      }

      const nameKey = program.name.toLocaleLowerCase();
      if (seenProgramNames.has(nameKey)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['programs', index, 'name'],
          message: `Ya existe un programa con el nombre "${program.name}".`,
        });
      } else {
        seenProgramNames.add(nameKey);
      }
    });

    catalog.axes.forEach((axis, index) => {
      if (seenCodes.has(axis.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['axes', index, 'id'],
          message: `El código "${axis.id}" ya está en uso (los códigos de 4 letras son únicos entre programas y ejes).`,
        });
      } else {
        seenCodes.set(axis.id, `eje:${axis.id}`);
      }

      const nameKey = axis.name.toLocaleLowerCase();
      if (seenAxisNames.has(nameKey)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['axes', index, 'name'],
          message: `Ya existe un eje con el nombre "${axis.name}".`,
        });
      } else {
        seenAxisNames.add(nameKey);
      }

      if (!programIds.has(axis.programId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['axes', index, 'programId'],
          message: `El programa "${axis.programId}" referenciado por el eje "${axis.id}" no existe.`,
        });
      }
    });
  });

export type Catalog = z.infer<typeof CatalogSchema>;

export function createEmptyCatalog(): Catalog {
  return {
    version: 1,
    lastProjectId: 0,
    programs: [],
    axes: [],
  };
}

export const PROJECT_STATUSES = [
  'planeando',
  'activo',
  'en pausa',
  'completado',
  'cancelado',
] as const;

export const ProjectStatusSchema = z.enum(PROJECT_STATUSES);

export type ProjectStatus = z.infer<typeof ProjectStatusSchema>;

export const ProjectSchema = z.object({
  version: z.literal(1).default(1),
  numericId: z.number().int().positive(),
  name: EntityNameSchema,
  status: ProjectStatusSchema.default('planeando'),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export type ProjectMetadata = z.infer<typeof ProjectSchema>;

// --- RPC Contracts ---

export const CreateProgramInputSchema = z.object({
  id: FourLetterCodeSchema,
  name: EntityNameSchema,
});
export type CreateProgramInput = z.input<typeof CreateProgramInputSchema>;

export const UpdateProgramInputSchema = z.object({
  currentId: FourLetterCodeSchema,
  id: FourLetterCodeSchema,
  name: EntityNameSchema,
});
export type UpdateProgramInput = z.input<typeof UpdateProgramInputSchema>;

export const DeleteProgramInputSchema = z.object({
  id: FourLetterCodeSchema,
});
export type DeleteProgramInput = z.input<typeof DeleteProgramInputSchema>;

export const CreateAxisInputSchema = z.object({
  id: FourLetterCodeSchema,
  name: EntityNameSchema,
  programId: FourLetterCodeSchema,
});
export type CreateAxisInput = z.input<typeof CreateAxisInputSchema>;

export const UpdateAxisInputSchema = z.object({
  currentId: FourLetterCodeSchema,
  id: FourLetterCodeSchema,
  name: EntityNameSchema,
  programId: FourLetterCodeSchema.optional(),
});
export type UpdateAxisInput = z.input<typeof UpdateAxisInputSchema>;

export const DeleteAxisInputSchema = z.object({
  id: FourLetterCodeSchema,
  migrateToAxisId: FourLetterCodeSchema.optional(),
});
export type DeleteAxisInput = z.input<typeof DeleteAxisInputSchema>;

export const CreateProjectInputSchema = z.object({
  programId: FourLetterCodeSchema,
  axisId: FourLetterCodeSchema,
  name: EntityNameSchema,
  status: ProjectStatusSchema.default('planeando'),
});
export type CreateProjectInput = z.input<typeof CreateProjectInputSchema>;

export const UpdateProjectInputSchema = z.object({
  programId: FourLetterCodeSchema,
  axisId: FourLetterCodeSchema,
  folderName: z.string().min(1),
  name: EntityNameSchema,
  status: ProjectStatusSchema,
});
export type UpdateProjectInput = z.input<typeof UpdateProjectInputSchema>;

export const MigrateProjectInputSchema = z.object({
  programId: FourLetterCodeSchema,
  axisId: FourLetterCodeSchema,
  folderName: z.string().min(1),
  targetAxisId: FourLetterCodeSchema,
});
export type MigrateProjectInput = z.input<typeof MigrateProjectInputSchema>;

export const DeleteProjectInputSchema = z.object({
  programId: FourLetterCodeSchema,
  axisId: FourLetterCodeSchema,
  folderName: z.string().min(1),
});
export type DeleteProjectInput = z.input<typeof DeleteProjectInputSchema>;

export const OpenProjectInExplorerInputSchema = z.object({
  programId: FourLetterCodeSchema,
  axisId: FourLetterCodeSchema,
  folderName: z.string().min(1),
});
export type OpenProjectInExplorerInput = z.input<typeof OpenProjectInExplorerInputSchema>;

export const InitialRisksFileSchema = z.object({
  version: z.literal(1).default(1),
  risks: z.array(z.unknown()).default([]),
});

export interface AxisProjectSummary {
  folderName: string;
  numericId: number | null;
  canonicalId: string | null;
  programId: string;
  axisId: string;
  name: string;
  status: ProjectStatus;
  createdAt: string | null;
  updatedAt: string | null;
  relativePath: string;
  hasMetadataError?: boolean;
  metadataError?: string;
}

export interface CatalogSnapshot {
  catalog: Catalog;
  axisProjects: Record<string, AxisProjectSummary[]>;
}

export interface ProjectMutationResult {
  snapshot: CatalogSnapshot;
  project: AxisProjectSummary;
}

export function getProjectKey(
  project: Pick<AxisProjectSummary, 'programId' | 'axisId' | 'folderName'>,
): string {
  return `${project.programId}/${project.axisId}/${project.folderName}`;
}
