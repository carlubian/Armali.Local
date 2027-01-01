import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { armaliDevBridgePlugin } from '@armali/runtime/vite';
import { createFenrirHandlers } from './src/main/handlers/index.js';
import { FENRIR_ROOT_DIR } from './src/shared/config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: path.resolve(__dirname, 'src/renderer'),
  plugins: [
    react(),
    tailwindcss(),
    armaliDevBridgePlugin(createFenrirHandlers(), {
      watchSubpath: FENRIR_ROOT_DIR,
    }),
  ],
  server: {
    port: 5175,
    strictPort: false,
  },
});
