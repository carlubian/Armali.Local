import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createArmaliApp } from '@armali/electron-core';
import { createTemplateHandlers } from './handlers/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

void createArmaliApp({
  appId: 'armali-template',
  title: 'Armali Template',
  preloadPath: path.join(__dirname, '../preload/index.mjs'),
  rendererHtmlPath: path.join(__dirname, '../renderer/index.html'),
  rendererDevUrl: process.env.ELECTRON_RENDERER_URL,
  handlers: createTemplateHandlers(),
});
