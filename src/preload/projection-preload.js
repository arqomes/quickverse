// src/preload/projection-preload.js - Ponte da janela de projeção (só recebe diapositivos)
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('proj', {
  ready: () => ipcRenderer.send('proj-ready'),
  close: () => ipcRenderer.invoke('proj-close'),
  onSlide: (callback) => ipcRenderer.on('proj-slide', (_event, slide) => callback(slide)),
  // Aviso de como sair (só quando a projeção tapa a janela do QuickWord); null = sem aviso
  onHint: (callback) => ipcRenderer.on('proj-hint', (_event, text) => callback(text)),
  // Fundos (imagens do sistema ou do utilizador) como data: URL
  background: (id) => ipcRenderer.invoke('qw-share-bg-get', id)
});
