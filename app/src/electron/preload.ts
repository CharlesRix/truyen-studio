// Mở cho giao diện một số chức năng của bản máy tính (quản lý bộ kết nối tài khoản AI).
import { contextBridge, ipcRenderer } from 'electron';

const call = (name: string, ...args: unknown[]) => ipcRenderer.invoke('ts:' + name, ...args);

contextBridge.exposeInMainWorld('tsNative', {
  ai: {
    status: () => call('ai.status'),
    install: () => call('ai.install'),
    choose: () => call('ai.choose'),
    start: () => call('ai.start'),
    stop: () => call('ai.stop'),
    login: (provider: string) => call('ai.login', provider),
    cancelLogin: () => call('ai.cancelLogin'),
    removeAccount: (name: string) => call('ai.removeAccount', name),
    endpoint: () => call('ai.endpoint'),
  },
});
