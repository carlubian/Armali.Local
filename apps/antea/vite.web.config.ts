import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { armaliDevBridgePlugin } from '@armali/runtime/vite';
import { createAnteaHandlers } from './src/main/handlers/index.js';
import { ANTEA_ROOT_DIR } from './src/shared/workspace.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: path.resolve(__dirname, 'src/renderer'),
  plugins: [
    react(),
    tailwindcss(),
    armaliDevBridgePlugin(createAnteaHandlers(), {
      watchSubpath: ANTEA_ROOT_DIR,
    }),
  ],
  server: {
    port: 5174,
    strictPort: false,
  },
});
