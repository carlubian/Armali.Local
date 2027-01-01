import { z } from 'zod';
import { X4VfsWarningSchema } from './vfs.js';

export const STATIC_UNIVERSE_SCHEMA_VERSION = 1 as const;

export const RESOURCE_WARE_IDS = [
  'ore',
  'silicon',
  'ice',
  'methane',
  'hydrogen',
  'helium',
  'nividium',
  'rawscrap',
] as const;

export const ResourceWareIdSchema = z.enum(RESOURCE_WARE_IDS);
export type ResourceWareId = z.infer<typeof ResourceWareIdSchema>;

export const SectorResourcesSchema = z.object({
  ore: z.number().nonnegative(),
  silicon: z.number().nonnegative(),
  ice: z.number().nonnegative(),
  methane: z.number().nonnegative(),
  hydrogen: z.number().nonnegative(),
  helium: z.number().nonnegative(),
  nividium: z.number().nonnegative(),
  rawscrap: z.number().nonnegative(),
});

export type SectorResources = z.infer<typeof SectorResourcesSchema>;

export function createEmptySectorResources(): SectorResources {
  return {
    ore: 0,
    silicon: 0,
    ice: 0,
    methane: 0,
    hydrogen: 0,
    helium: 0,
    nividium: 0,
    rawscrap: 0,
  };
}

export const FactionColorSchema = z.object({
  r: z.number().int().min(0).max(255),
  g: z.number().int().min(0).max(255),
  b: z.number().int().min(0).max(255),
  a: z.number().int().min(0).max(255),
  hex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});

export type FactionColor = z.infer<typeof FactionColorSchema>;

export const FactionDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  shortName: z.string(),
  color: FactionColorSchema,
  defaultRelation: z.number().min(-1).max(1),
  relations: z.record(z.string(), z.number().min(-1).max(1)),
  lockedRelations: z.boolean().optional(),
});

export type FactionDefinition = z.infer<typeof FactionDefinitionSchema>;

export const HexBoundsSchema = z.object({
  minX: z.number(),
  maxX: z.number(),
  minY: z.number(),
  maxY: z.number(),
});

export const HexMetricsSchema = z.object({
  clusterSpacing: z.number().positive(),
  hexRadius: z.number().positive(),
  bounds: HexBoundsSchema,
});

export type HexMetrics = z.infer<typeof HexMetricsSchema>;

export const ClusterDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  x: z.number(),
  y: z.number(),
  sectorIds: z.array(z.string()),
});

export type ClusterDefinition = z.infer<typeof ClusterDefinitionSchema>;

export const SectorOwnerSourceSchema = z.enum(['mapdefaults', 'god', 'none']);
export type SectorOwnerSource = z.infer<typeof SectorOwnerSourceSchema>;

export const SectorDefinitionSchema = z.object({
  id: z.string().min(1),
  clusterId: z.string().min(1),
  name: z.string().min(1),
  offsetX: z.number(),
  offsetY: z.number(),
  ownerFactionId: z.string().nullable(),
  ownerSource: SectorOwnerSourceSchema,
  sunlight: z.number().nonnegative(),
  resources: SectorResourcesSchema,
});

export type SectorDefinition = z.infer<typeof SectorDefinitionSchema>;

export const ConnectionTypeSchema = z.enum(['jumpgate', 'accelerator', 'superhighway']);
export type ConnectionType = z.infer<typeof ConnectionTypeSchema>;

export const SectorConnectionSchema = z.object({
  id: z.string().min(1),
  type: ConnectionTypeSchema,
  fromSectorId: z.string().min(1),
  toSectorId: z.string().min(1),
  fromClusterId: z.string().min(1),
  toClusterId: z.string().min(1),
  intraCluster: z.boolean(),
  initiallyActive: z.boolean(),
  bidirectional: z.boolean(),
});

export type SectorConnection = z.infer<typeof SectorConnectionSchema>;

export const StaticUniverseExtensionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  version: z.string().nullable(),
  isOfficialDlc: z.boolean(),
});

export type StaticUniverseExtension = z.infer<typeof StaticUniverseExtensionSchema>;

export const StaticUniverseSchema = z.object({
  schemaVersion: z.literal(STATIC_UNIVERSE_SCHEMA_VERSION),
  generatedAt: z.string(),
  galaxyMacro: z.string().min(1),
  extensions: z.array(StaticUniverseExtensionSchema),
  hexMetrics: HexMetricsSchema,
  factions: z.array(FactionDefinitionSchema),
  clusters: z.array(ClusterDefinitionSchema),
  sectors: z.array(SectorDefinitionSchema),
  connections: z.array(SectorConnectionSchema),
  warnings: z.array(X4VfsWarningSchema),
});

export type StaticUniverse = z.infer<typeof StaticUniverseSchema>;

export interface StaticUniverseLoadResult {
  universe: StaticUniverse | null;
  validationError: string | null;
}

export type FenrirIndexProgressStage =
  | 'vfs'
  | 'localization'
  | 'macros'
  | 'factions'
  | 'galaxy'
  | 'sectors'
  | 'resources'
  | 'saving'
  | 'done'
  | 'error';

export interface FenrirIndexProgressEvent {
  stage: FenrirIndexProgressStage;
  message: string;
  percent: number;
}
