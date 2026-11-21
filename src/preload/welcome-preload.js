// src/preload/welcome-preload.js - Janela de boas-vindas (primeiras configurações)
// Só o necessário: gravar escolhas, copiar a referência de exemplo e saber se o
// atalho Ctrl+Alt+A funcionou.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('welcomeAPI', {
  updateConfig: (updates) => ipcRenderer.invoke('update-config', updates),
  copyText: (text) => ipcRenderer.send('copy-text', text),
  onTried: (callback) => ipcRenderer.on('welcome-tried', (_event, result) => callback(result))
});
