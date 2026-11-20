// src/preload/modulo1-preload.js - Preload Script (Com Janela de Histórico)
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Configurações
  getConfig: () => ipcRenderer.invoke('get-config'),
  updateConfig: (config) => ipcRenderer.invoke('update-config', config),
  getThemeCss: (theme) => ipcRenderer.invoke('get-theme-css', theme),
  onThemeChanged: (callback) => ipcRenderer.on('theme-changed', (event, data) => callback(data)),
  onConfigUpdated: (callback) => ipcRenderer.on('config-updated', (event, data) => callback(data)),
  
  // Janela
  closeWindow: () => ipcRenderer.send('close-window'),
  minimizeWindow: () => ipcRenderer.send('minimize-window'),
  openSettingsWindow: () => ipcRenderer.send('open-settings-window'),
  
  // Versículos
  updateVerse: (callback) => ipcRenderer.on('update-verse', (event, data) => callback(data)),
  openVerse: (reference, options) => ipcRenderer.send('open-verse-ref', reference, options || {}),

  // Idioma e versões da Bíblia
  getI18n: () => ipcRenderer.invoke('get-i18n'),
  getBibleVersions: () => ipcRenderer.invoke('get-bible-versions'),
  
  // Favoritos
  addFavorite: (data) => ipcRenderer.send('add-favorite', data),
  removeFavorite: (ref) => ipcRenderer.send('remove-favorite', ref),
  getFavorites: () => ipcRenderer.invoke('get-favorites'),
  onFavoritesUpdated: (callback) => ipcRenderer.on('favorites-updated', (event, data) => callback(data)),
  
  // Histórico
  addToHistory: (data) => ipcRenderer.send('add-to-history', data),
  getHistory: () => ipcRenderer.invoke('get-history'),
  onHistoryUpdated: (callback) => ipcRenderer.on('history-updated', (event, data) => callback(data)),
  clearHistory: () => ipcRenderer.send('clear-history'),
  copyHistory: (items) => ipcRenderer.send('copy-history', items),
  
  // Catálogo de livros
  getBookList: () => ipcRenderer.invoke('get-book-list'),
  selectManualReference: (payload) => ipcRenderer.send('manual-reference-select', payload),
  onManualReferenceRequested: (callback) => ipcRenderer.on('manual-reference-requested', (event, data) => callback(data)),
  onManualReferenceError: (callback) => ipcRenderer.on('manual-reference-error', (event, data) => callback(data)),
  
  // Notas
  saveNote: (data) => ipcRenderer.send('save-note', data),
  getNote: (ref) => ipcRenderer.invoke('get-note', ref),
  onNoteUpdated: (callback) => ipcRenderer.on('note-updated', (event, data) => callback(data)),
  
  // Confirmação num diálogo do processo principal (o confirm() do navegador perdia o foco)
  confirmDialog: (message) => ipcRenderer.invoke('confirm-dialog', { message }),

  // Clipboard
  copyText: (text) => ipcRenderer.send('copy-text', text),
  
  // Links externos
  openExternal: (url) => ipcRenderer.send('open-external', url),
  
  // Módulo 2
  openModulo2: (reference) => ipcRenderer.send('open-modulo2', reference),
  
  // Feedback
  showFeedback: (message) => ipcRenderer.send('show-feedback', message),
  // Atualizações (app e comentários)
  updateState: () => ipcRenderer.invoke('update-state'),
  updateCheck: () => ipcRenderer.invoke('update-check'),
  updateDownload: () => ipcRenderer.invoke('update-download'),
  updateInstall: () => ipcRenderer.invoke('update-install'),
  onUpdateStatus: (callback) => ipcRenderer.on('update-status', (_event, status) => callback(status)),
  onFeedback: (callback) => ipcRenderer.on('feedback', (event, message) => callback(message)),
  
  // Janela de favoritos
  openFavoritesWindow: () => ipcRenderer.send('open-favorites-window'),
  updateFavoritesWindow: () => ipcRenderer.send('update-favorites-window'),
  
  // Janela de histórico (NOVA)
  openHistoryWindow: () => ipcRenderer.send('open-history-window'),
  updateHistoryWindow: () => ipcRenderer.send('update-history-window'),
  
  // Menu de contexto
  showContextMenu: (data) => ipcRenderer.send('show-context-menu', data),
  onToggleBookmarkFromMenu: (callback) => ipcRenderer.on('toggle-bookmark-from-menu', callback),
  onOpenHighlightPopover: (callback) => ipcRenderer.on('open-highlight-popover', (event, data) => callback(data)),
  applyHighlight: (payload) => ipcRenderer.send('apply-highlight', payload),
  clearHighlight: (payload) => ipcRenderer.send('clear-highlight', payload),
  onHighlightsUpdated: (callback) => ipcRenderer.on('highlights-updated', (event, data) => callback(data)),
  // Leitura em voz alta (mesmas vozes do QuickWord)
  ttsVoices: () => ipcRenderer.invoke('qw-tts-voices'),
  ttsSpeak: (request) => ipcRenderer.invoke('qw-tts-speak', request),
  ttsGetPrefs: () => ipcRenderer.invoke('tts-get-prefs'),
  ttsSetPrefs: (prefs) => ipcRenderer.invoke('tts-set-prefs', prefs),
  ttsDownload: () => ipcRenderer.invoke('qw-tts-download'),
  ttsDownloadCancel: () => ipcRenderer.invoke('qw-tts-download-cancel'),
  ttsRemoveHd: () => ipcRenderer.invoke('qw-tts-remove-hd'),
  onTtsDownloadProgress: (callback) => ipcRenderer.on('qw-tts-download-progress', (event, data) => callback(data)),
  onTtsVoicesChanged: (callback) => ipcRenderer.on('tts-voices-changed', (event, info) => callback(info)),

  // Ajuste dinâmico da janela de configurações
  resizeSettingsWindow: (height) => ipcRenderer.send('resize-settings-window', height)
});

