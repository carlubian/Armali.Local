import type { LauncherProps } from '@armali/ui';
import type { AnteaModuleDefinition } from './types.js';
import { calendarioModule } from './calendario/index.js';
import { proyectosModule } from './proyectos/index.js';

export const ANTEA_MODULES: readonly AnteaModuleDefinition[] = [proyectosModule, calendarioModule];

export const DEFAULT_MODULE_ID = proyectosModule.id;

export function getAnteaModule(id: string): AnteaModuleDefinition {
  return ANTEA_MODULES.find((mod) => mod.id === id) ?? proyectosModule;
}

export function getLauncherGroups(): LauncherProps['groups'] {
  const byGroup = new Map<string, LauncherProps['groups'][number]['apps']>();

  for (const mod of ANTEA_MODULES) {
    const apps = byGroup.get(mod.group) ?? [];
    apps.push({
      id: mod.id,
      name: mod.name,
      icon: mod.icon,
      hue: mod.hue,
      badge: mod.badge,
    });
    byGroup.set(mod.group, apps);
  }

  return Array.from(byGroup.entries()).map(([label, apps]) => ({ label, apps }));
}
