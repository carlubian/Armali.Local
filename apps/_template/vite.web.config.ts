import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { armaliDevBridgePlugin } from '@armali/runtime/vite';
import { createTemplateHandlers } from './src/main/handlers/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: path.resolve(__dirname, 'src/renderer'),
  plugins: [react(), tailwindcss(), armaliDevBridgePlugin(createTemplateHandlers())],
  server: {
    port: 5173,
    strictPort: false,
  },
});
