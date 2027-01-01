import { z } from 'zod';

export const X4ExtensionDependencySchema = z.object({
  id: z.string().optional(),
  version: z.string().optional(),
  optional: z.boolean(),
  name: z.string().optional(),
});

export type X4ExtensionDependency = z.infer<typeof X4ExtensionDependencySchema>;

export const X4ExtensionInfoSchema = z.object({
  id: z.string(),
  name: z.string(),
  version: z.string().nullable(),
  dirName: z.string(),
  dirPath: z.string(),
  defaultEnabled: z.boolean(),
  enabled: z.boolean(),
  isOfficialDlc: z.boolean(),
  dependencies: z.array(X4ExtensionDependencySchema),
  substCatalogCount: z.number().int().nonnegative(),
  extCatalogCount: z.number().int().nonnegative(),
  looseFileCount: z.number().int().nonnegative(),
});

export type X4ExtensionInfo = z.infer<typeof X4ExtensionInfoSchema>;

export const X4VfsWarningSchema = z.object({
  code: z.string(),
  message: z.string(),
  source: z.string().optional(),
  targetPath: z.string().optional(),
  selector: z.string().optional(),
});

export type X4VfsWarning = z.infer<typeof X4VfsWarningSchema>;

export const X4VfsSummarySchema = z.object({
  x4InstallPath: z.string(),
  x4UserDataPath: z.string().nullable(),
  baseCatalogCount: z.number().int().nonnegative(),
  baseLooseFileCount: z.number().int().nonnegative(),
  totalEntries: z.number().int().nonnegative(),
  enabledExtensions: z.array(X4ExtensionInfoSchema),
  disabledExtensions: z.array(X4ExtensionInfoSchema),
  warnings: z.array(X4VfsWarningSchema),
  scannedAt: z.string(),
});

export type X4VfsSummary = z.infer<typeof X4VfsSummarySchema>;
