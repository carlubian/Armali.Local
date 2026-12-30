import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createArmaliApp } from '@armali/electron-core';
import { createAnteaHandlers } from './handlers/index.js';
import { ANTEA_ROOT_DIR } from '../shared/workspace.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

void createArmaliApp({
  appId: 'antea',
  title: 'Antea',
  preloadPath: path.join(__dirname, '../preload/index.mjs'),
  rendererHtmlPath: path.join(__dirname, '../renderer/index.html'),
  rendererDevUrl: process.env.ELECTRON_RENDERER_URL,
  handlers: createAnteaHandlers(),
  watchSubpath: ANTEA_ROOT_DIR,
});
