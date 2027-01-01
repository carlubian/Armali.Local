import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import {
  ensureDir,
  fileExists,
  getLocalConfigPath,
  readLocalConfig,
  resolveWorkspacePath,
  saveWindowBounds,
  setWorkspacePath,
  watchWorkspaceDir,
  type WorkspaceWatcherHandle,
} from '@armali/workspace';
import type {
  ArmaliEvent,
  RpcHandlerMap,
  WorkspaceChangedPayload,
  WorkspaceInfo,
} from '@armali/runtime';

export interface CreateArmaliAppOptions {
  appId: string;
  title: string;
  preloadPath: string;
  rendererHtmlPath: string;
  rendererDevUrl?: string;
  defaultWidth?: number;
  defaultHeight?: number;
  handlers?: RpcHandlerMap;
  /** Subdirectory inside the configured workspace to watch with chokidar (e.g. 'antea'). */
  watchSubpath?: string;
  /** Debounce interval in milliseconds for chokidar events. */
  watchDebounceMs?: number;
}

const RPC_CHANNEL = 'armali:rpc';
const EVENT_CHANNEL = 'armali:event';

export async function createArmaliApp(options: CreateArmaliAppOptions): Promise<void> {
  let mainWindow: BrowserWindow | null = null;
  let watcher: WorkspaceWatcherHandle | null = null;

  const emitEvent = (event: ArmaliEvent) => {
    mainWindow?.webContents.send(EVENT_CHANNEL, event);
  };

  const closeWatcher = async () => {
    if (!watcher) return;
    const active = watcher;
    watcher = null;
    await active.close();
  };

  const syncWatcher = async () => {
    if (!options.watchSubpath) return;
    await closeWatcher();

    const { workspacePath } = await readLocalConfig();
    if (!workspacePath || !(await fileExists(workspacePath))) {
      return;
    }

    const targetDir = resolveWorkspacePath(workspacePath, options.watchSubpath);
    await ensureDir(targetDir);

    watcher = watchWorkspaceDir(
      targetDir,
      (events) => {
        const payload: WorkspaceChangedPayload = {
          subpath: options.watchSubpath,
          events: events.map((entry) => ({
            ...entry,
            relativePath: path.relative(targetDir, entry.path).split(path.sep).join('/'),
          })),
        };
        emitEvent({ type: 'workspace:changed', payload });
      },
      options.watchDebounceMs,
    );
  };

  const getWorkspaceInfo = async (): Promise<WorkspaceInfo> => {
    const config = await readLocalConfig();
    const exists = config.workspacePath ? await fileExists(config.workspacePath) : false;
    return {
      workspacePath: config.workspacePath,
      exists,
      localConfigPath: getLocalConfigPath(),
    };
  };

  const allHandlers: RpcHandlerMap = {
    'workspace:getInfo': getWorkspaceInfo,
    'workspace:setPath': async (input: { workspacePath: string }) => {
      await setWorkspacePath(input.workspacePath);
      await syncWatcher();
      const info = await getWorkspaceInfo();
      emitEvent({ type: 'workspace:updated', payload: info });
      return info;
    },
    'workspace:pickDirectory': async () => {
      if (!mainWindow) return null;
      const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Seleccionar carpeta de workspace (OneDrive)',
        properties: ['openDirectory', 'createDirectory'],
      });
      if (result.canceled || result.filePaths.length === 0) {
        return null;
      }
      const selected = result.filePaths[0];
      if (!selected) return null;
      await setWorkspacePath(selected);
      await syncWatcher();
      const info = await getWorkspaceInfo();
      emitEvent({ type: 'workspace:updated', payload: info });
      return info;
    },
    ...(options.handlers ?? {}),
  };

  const createWindow = async () => {
    const config = await readLocalConfig();
    const saved = config.windowBounds[options.appId];

    mainWindow = new BrowserWindow({
      title: options.title,
      x: saved?.x,
      y: saved?.y,
      width: saved?.width ?? options.defaultWidth ?? 1200,
      height: saved?.height ?? options.defaultHeight ?? 800,
      minWidth: 720,
      minHeight: 500,
      backgroundColor: '#171b22', // Nacre --ground
      autoHideMenuBar: true,
      webPreferences: {
        preload: options.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
      },
    });

    if (saved?.maximized) {
      mainWindow.maximize();
    }

    mainWindow.on('close', () => {
      if (!mainWindow) return;
      const isMaximized = mainWindow.isMaximized();
      const bounds = isMaximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
      void saveWindowBounds(options.appId, {
        ...bounds,
        maximized: isMaximized,
      });
    });

    if (options.rendererDevUrl) {
      await mainWindow.loadURL(options.rendererDevUrl);
    } else {
      await mainWindow.loadFile(path.resolve(options.rendererHtmlPath));
    }
  };

  await app.whenReady();

  ipcMain.handle(RPC_CHANNEL, async (_event, method: string, input: unknown) => {
    const handler = allHandlers[method];
    if (!handler) {
      throw new Error(`Unknown IPC RPC method: ${method}`);
    }
    return handler(input, { emitEvent });
  });

  await createWindow();
  await syncWatcher();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });

  app.on('before-quit', () => {
    void closeWatcher();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
