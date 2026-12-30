import { fileExists, readLocalConfig, resolveWorkspacePath } from '@armali/workspace';
import { readYamlFile, writeYamlFile } from '@armali/storage';
import type { RpcHandlerMap } from '@armali/runtime';
import { SampleNoteSchema, type SampleNote } from '../../shared/schemas.js';

const SAMPLE_RELATIVE_PATH = ['_template', 'sample.yaml'] as const;

async function getSamplePath(): Promise<string> {
  const { workspacePath } = await readLocalConfig();
  if (!workspacePath) {
    throw new Error('No hay ningún workspace configurado. Configura la carpeta de OneDrive primero.');
  }
  return resolveWorkspacePath(workspacePath, ...SAMPLE_RELATIVE_PATH);
}

export function createTemplateHandlers(): RpcHandlerMap {
  return {
    'template:readSample': async (): Promise<SampleNote | null> => {
      const target = await getSamplePath();
      if (!(await fileExists(target))) {
        return null;
      }
      return readYamlFile(target, SampleNoteSchema);
    },
    'template:saveSample': async (input: { title: string; body: string }): Promise<SampleNote> => {
      const target = await getSamplePath();
      const note: SampleNote = {
        title: input.title,
        body: input.body,
        updatedAt: new Date().toISOString(),
      };
      await writeYamlFile(target, note, SampleNoteSchema);
      return note;
    },
  };
}
