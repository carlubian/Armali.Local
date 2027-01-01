import { contextBridge, ipcRenderer } from 'electron';
import type { ArmaliEvent, ArmaliWindowBridge } from '@armali/runtime';

const bridge: ArmaliWindowBridge = {
  invoke: (method: string, input?: unknown) => ipcRenderer.invoke('armali:rpc', method, input),
  onEvent: (listener: (event: ArmaliEvent) => void) => {
    const wrapped = (_ipcEvent: Electron.IpcRendererEvent, payload: ArmaliEvent) => {
      listener(payload);
    };
    ipcRenderer.on('armali:event', wrapped);
    return () => {
      ipcRenderer.removeListener('armali:event', wrapped);
    };
  },
};

contextBridge.exposeInMainWorld('armali', bridge);
