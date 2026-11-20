// src/preload/modulo1-preload.js
const { contextBridge, ipcRenderer } = require('electron');

let generateThemeCSS;
try {
  // caminho relativo ao preload
  generateThemeCSS = require('../config/themes.js').generateThemeCSS;
} catch (e) {
  console.error('Não foi possível carregar ../config/themes.js:', e);
  generateThemeCSS = () => `:root{--font-size:16px}`;
}

function injectDynamicTheme(themeName) {
  const css = generateThemeCSS ? generateThemeCSS(themeName || 'dark') : '';
  let style = document.getElementById('dynamic-theme');
  if (!style) {
    style = document.createElement('style');
    style.id = 'dynamic-theme';
    document.head.appendChild(style);
  }
  style.textContent = css;
  document.body.setAttribute('data-theme', themeName || 'dark');
}

// wrappers seguros
const on = (channel, cb) => ipcRenderer.on(channel, (_e, data) => { try { cb?.(data); } catch (err) { console.error(err); } });
const invoke = (ch, p) => ipcRenderer.invoke(ch, p);
const send = (ch, p) => ipcRenderer.send(ch, p);

contextBridge.exposeInMainWorld('electronAPI', {
  // Config
  getConfig: () => invoke('get-config'),
  updateConfig: (cfg) => invoke('update-config', cfg),

  // Tema dinâmico
  applyTheme: (name) => injectDynamicTheme(name),
  on: (channel, cb) => on(channel, cb),

  // Favoritos
  getFavorites: () => invoke('get-favorites'),
  onFavoritesUpdated: (cb) => on('favorites-updated', cb),
  removeFavorite: (ref) => send('remove-favorite', ref),

  // Histórico
  getHistory: () => invoke('get-history'),
  onHistoryUpdated: (cb) => on('history-updated', cb),

  // Verso
  openVerse: (reference) => send('open-verse-ref', reference),

  // Clipboard/feedback
  copyText: (text) => send('copy-text', text),
  showFeedback: (msg) => send('show-feedback', msg),

  // Janelas auxiliares
  openFavoritesWindow: () => send('open-favorites-window'),
  openHistoryWindow: () => send('open-history-window'),

  // Janela
  closeWindow: () => send('close-window'),
  minimizeWindow: () => send('minimize-window'),
});
