import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (
        (specifier.startsWith('./') || specifier.startsWith('../')) &&
        specifier.endsWith('.js') &&
        context.parentURL?.startsWith('file:')
      ) {
        const tsCandidate = new URL(specifier.replace(/\.js$/, '.ts'), context.parentURL);
        if (fs.existsSync(fileURLToPath(tsCandidate))) {
          return nextResolve(pathToFileURL(fileURLToPath(tsCandidate)).href, context);
        }
      }
      throw error;
    }
  },
});
