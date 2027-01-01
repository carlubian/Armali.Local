import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BrowserWindow, dialog, shell } from 'electron';
import { createArmaliApp } from '@armali/electron-core';
import { createFenrirHandlers } from './handlers/index.js';
import { FENRIR_ROOT_DIR } from '../shared/config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

void createArmaliApp({
  appId: 'fenrir',
  title: 'Fenrir',
  defaultWidth: 1360,
  defaultHeight: 860,
  preloadPath: path.join(__dirname, '../preload/index.mjs'),
  rendererHtmlPath: path.join(__dirname, '../renderer/index.html'),
  rendererDevUrl: process.env.ELECTRON_RENDERER_URL,
  watchSubpath: FENRIR_ROOT_DIR,
  handlers: createFenrirHandlers({
    pickDirectory: async ({ title, defaultPath }) => {
      const parent = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
      const options: Electron.OpenDialogOptions = {
        title,
        defaultPath,
        properties: ['openDirectory'],
      };
      const result = parent
        ? await dialog.showOpenDialog(parent, options)
        : await dialog.showOpenDialog(options);
      if (result.canceled || result.filePaths.length === 0) {
        return null;
      }
      return result.filePaths[0] ?? null;
    },
    pickFile: async ({ title, defaultPath, filters }) => {
      const parent = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
      const options: Electron.OpenDialogOptions = {
        title,
        defaultPath,
        filters,
        properties: ['openFile'],
      };
      const result = parent
        ? await dialog.showOpenDialog(parent, options)
        : await dialog.showOpenDialog(options);
      if (result.canceled || result.filePaths.length === 0) {
        return null;
      }
      return result.filePaths[0] ?? null;
    },
    openFolder: async (folderPath) => {
      const errorMessage = await shell.openPath(folderPath);
      if (errorMessage) {
        throw new Error(errorMessage);
      }
    },
  }),
});
