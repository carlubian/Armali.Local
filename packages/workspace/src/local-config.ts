import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { atomicWriteFile, fileExists } from './fs-safe.js';

export const WindowBoundsSchema = z.object({
  x: z.number().optional(),
  y: z.number().optional(),
  width: z.number().positive(),
  height: z.number().positive(),
  maximized: z.boolean().optional(),
});

export type WindowBounds = z.infer<typeof WindowBoundsSchema>;

export const LocalConfigSchema = z.object({
  workspacePath: z.string().min(1).nullable().default(null),
  windowBounds: z.record(z.string(), WindowBoundsSchema).default({}),
});

export type LocalConfig = z.infer<typeof LocalConfigSchema>;

const APP_CONFIG_DIR_NAME = 'Armali.Local';

export function getLocalConfigDir(): string {
  if (process.platform === 'win32' && process.env.APPDATA) {
    return path.join(process.env.APPDATA, APP_CONFIG_DIR_NAME);
  }
  return path.join(os.homedir(), '.config', APP_CONFIG_DIR_NAME);
}

export function getLocalConfigPath(): string {
  return path.join(getLocalConfigDir(), 'config.json');
}

export async function readLocalConfig(): Promise<LocalConfig> {
  const configPath = getLocalConfigPath();
  if (!(await fileExists(configPath))) {
    return { workspacePath: null, windowBounds: {} };
  }

  try {
    const raw = await fs.readFile(configPath, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    return LocalConfigSchema.parse(parsed);
  } catch {
    return { workspacePath: null, windowBounds: {} };
  }
}

export async function writeLocalConfig(config: LocalConfig): Promise<void> {
  const validated = LocalConfigSchema.parse(config);
  await atomicWriteFile(getLocalConfigPath(), `${JSON.stringify(validated, null, 2)}\n`);
}

export async function setWorkspacePath(workspacePath: string): Promise<LocalConfig> {
  const current = await readLocalConfig();
  const next: LocalConfig = {
    ...current,
    workspacePath: path.resolve(workspacePath),
  };
  await writeLocalConfig(next);
  return next;
}

export async function saveWindowBounds(appId: string, bounds: WindowBounds): Promise<void> {
  const current = await readLocalConfig();
  const next: LocalConfig = {
    ...current,
    windowBounds: {
      ...current.windowBounds,
      [appId]: bounds,
    },
  };
  await writeLocalConfig(next);
}
