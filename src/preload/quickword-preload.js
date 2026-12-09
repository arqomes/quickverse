// src/preload/quickword-preload.js - Ponte segura para a janela do QuickWord
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('qw', {
  bootstrap: () => ipcRenderer.invoke('qw-bootstrap'),
  saveState: (state) => ipcRenderer.invoke('qw-save-state', state),
  getPassage: (request) => ipcRenderer.invoke('qw-get-passage', request),
  resolveReference: (text) => ipcRenderer.invoke('qw-resolve-reference', text),
  search: (params) => ipcRenderer.invoke('qw-search', params),
  getLibrary: () => ipcRenderer.invoke('qw-get-library'),
  getOriginalVerse: (request) => ipcRenderer.invoke('qw-original-verse', request),
  getXrefTexts: (request) => ipcRenderer.invoke('qw-xref-texts', request),
  addUserXref: (request) => ipcRenderer.invoke('qw-user-xref-add', request),
  removeUserXref: (request) => ipcRenderer.invoke('qw-user-xref-remove', request),
  getCodedVerse: (request) => ipcRenderer.invoke('qw-coded-verse', request),
  setHighlight: (request) => ipcRenderer.invoke('qw-highlight-set', request),
  topicPassages: (request) => ipcRenderer.invoke('qw-topic-passages', request),
  toggleFavorite: (request) => ipcRenderer.invoke('qw-favorite-toggle', request),
  getLexiconEntry: (strong) => ipcRenderer.invoke('qw-lexicon-entry', strong),
  searchLexicon: (params) => ipcRenderer.invoke('qw-lexicon-search', params),
  listSermons: () => ipcRenderer.invoke('qw-sermons-list'),
  getSermon: (id) => ipcRenderer.invoke('qw-sermon-get', id),
  saveSermon: (sermon) => ipcRenderer.invoke('qw-sermon-save', sermon),
  deleteSermon: (id) => ipcRenderer.invoke('qw-sermon-delete', id),
  getReferenceText: (request) => ipcRenderer.invoke('qw-reference-text', request),
  exportPdf: (request) => ipcRenderer.invoke('qw-export-pdf', request),
  listThemes: () => ipcRenderer.invoke('qw-themes-list'),
  getTheme: (id) => ipcRenderer.invoke('qw-theme-get', id),
  saveTheme: (theme) => ipcRenderer.invoke('qw-theme-save', theme),
  deleteTheme: (id) => ipcRenderer.invoke('qw-theme-delete', id),
  addRefsToTheme: (request) => ipcRenderer.invoke('qw-theme-add-refs', request),
  getPlanTemplates: () => ipcRenderer.invoke('qw-plan-templates'),
  listPlans: () => ipcRenderer.invoke('qw-plans-list'),
  getPlan: (id) => ipcRenderer.invoke('qw-plan-get', id),
  createPlan: (request) => ipcRenderer.invoke('qw-plan-create', request),
  updatePlan: (request) => ipcRenderer.invoke('qw-plan-update', request),
  setPlanDone: (request) => ipcRenderer.invoke('qw-plan-set-done', request),
  setPlanDoneMany: (request) => ipcRenderer.invoke('qw-plan-set-done-many', request),
  deletePlan: (id) => ipcRenderer.invoke('qw-plan-delete', id),
  // Projeção (igreja): janela em ecrã inteiro no monitor escolhido
  chapterSizes: (version) => ipcRenderer.invoke('qw-chapter-sizes', version),
  projStatus: () => ipcRenderer.invoke('proj-status'),
  projOpen: (displayId) => ipcRenderer.invoke('proj-open', displayId),
  projClose: () => ipcRenderer.invoke('proj-close'),
  projShow: (slide) => ipcRenderer.send('proj-show', slide),
  onProjStatus: (callback) => ipcRenderer.on('proj-status', (_event, status) => callback(status)),
  // Escola Sabatina (API Adventech, com cache local)
  ssQuarterlies: (language) => ipcRenderer.invoke('ss-quarterlies', language),
  ssQuarterly: (request) => ipcRenderer.invoke('ss-quarterly', request),
  ssLesson: (request) => ipcRenderer.invoke('ss-lesson', request),
  ssRead: (request) => ipcRenderer.invoke('ss-read', request),
  ssImage: (url) => ipcRenderer.invoke('ss-image', url),
  ttsVoices: () => ipcRenderer.invoke('qw-tts-voices'),
  ttsSpeak: (request) => ipcRenderer.invoke('qw-tts-speak', request),
  ttsDownload: () => ipcRenderer.invoke('qw-tts-download'),
  ttsDownloadCancel: () => ipcRenderer.invoke('qw-tts-download-cancel'),
  ttsRemoveHd: () => ipcRenderer.invoke('qw-tts-remove-hd'),
  onTtsDownloadProgress: (callback) => ipcRenderer.on('qw-tts-download-progress', (_event, data) => callback(data)),
  ttsGetPrefs: () => ipcRenderer.invoke('tts-get-prefs'),
  ttsSetPrefs: (prefs) => ipcRenderer.invoke('tts-set-prefs', prefs),
  onTtsPrefsChanged: (callback) => ipcRenderer.on('tts-prefs-changed', (_event, prefs) => callback(prefs)),
  onTtsVoicesChanged: (callback) => ipcRenderer.on('tts-voices-changed', (_event, info) => callback(info)),
  getThemeCss: (theme) => ipcRenderer.invoke('get-theme-css', theme),
  copy: (text) => ipcRenderer.send('qw-copy', text),
  setTitleBarColors: (colors) => ipcRenderer.send('qw-titlebar-colors', colors),
  supportOpen: (id) => ipcRenderer.invoke('qw-support-open', id),
  // Só o tema e o idioma da aplicação podem ser mudados a partir do QuickWord
  updateAppConfig: (updates) => {
    const allowed = {};
    if (['dark', 'light', 'soft'].includes(updates?.theme)) allowed.theme = updates.theme;
    if (['pt', 'en', 'es'].includes(updates?.language)) allowed.language = updates.language;
    if (typeof updates?.autoUpdateCheck === 'boolean') allowed.autoUpdateCheck = updates.autoUpdateCheck;
    if (typeof updates?.autoBackup === 'boolean') allowed.autoBackup = updates.autoBackup;
    return ipcRenderer.invoke('update-config', allowed);
  },
  listDocuments: () => ipcRenderer.invoke('qw-docs-list'),
  getDocument: (id) => ipcRenderer.invoke('qw-doc-get', id),
  saveDocument: (doc) => ipcRenderer.invoke('qw-doc-save', doc),
  deleteDocument: (id) => ipcRenderer.invoke('qw-doc-delete', id),
  importPdf: (request) => ipcRenderer.invoke('qw-pdf-import', request),
  // Leitor de documentos (PDF, Word, EPUB, TXT…)
  readerPick: () => ipcRenderer.invoke('qw-reader-pick'),
  readerPdf: (bytes) => ipcRenderer.invoke('qw-reader-pdf', bytes),
  readerSave: (doc) => ipcRenderer.invoke('qw-reader-save', doc),
  readerList: () => ipcRenderer.invoke('qw-reader-list'),
  readerGet: (id) => ipcRenderer.invoke('qw-reader-get', id),
  readerUpdate: (request) => ipcRenderer.invoke('qw-reader-update', request),
  readerRemove: (id) => ipcRenderer.invoke('qw-reader-remove', id),
  onReaderProgress: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('qw-reader-progress', listener);
    return () => ipcRenderer.removeListener('qw-reader-progress', listener);
  },
  importMarkdown: (request) => ipcRenderer.invoke('qw-markdown-import', request),
  openCommentaryDocument: (request) => ipcRenderer.invoke('qw-commentary-document', request),
  openPositiveCommentaryDocument: (request) => ipcRenderer.invoke('qw-positive-commentary-document', request),
  shareCopyImage: (dataUrl) => ipcRenderer.invoke('qw-share-copy-image', dataUrl),
  shareSaveImage: (request) => ipcRenderer.invoke('qw-share-save-image', request),
  shareOpen: (request) => ipcRenderer.invoke('qw-share-open', request),
  shareSaveAuto: (request) => ipcRenderer.invoke('qw-share-save-auto', request),
  shareBackgrounds: () => ipcRenderer.invoke('qw-share-bgs'),
  shareBgImport: () => ipcRenderer.invoke('qw-share-bg-import'),
  shareBgGet: (id) => ipcRenderer.invoke('qw-share-bg-get', id),
  shareBgDelete: (id) => ipcRenderer.invoke('qw-share-bg-delete', id),
  shareExport: (request) => ipcRenderer.invoke('qw-share-export', request),
  shareImport: (filePath) => ipcRenderer.invoke('qw-share-import', filePath),
  openInQuickVerse: (reference) => ipcRenderer.send('open-verse-ref', reference, {}),

  // Cópia de segurança dos dados do utilizador
  backupState: () => ipcRenderer.invoke('backup-state'),
  backupExport: () => ipcRenderer.invoke('backup-export'),
  backupRestore: () => ipcRenderer.invoke('backup-restore'),
  backupNow: () => ipcRenderer.invoke('backup-now'),
  backupOpenFolder: () => ipcRenderer.invoke('backup-open-folder'),
  onBackupState: (callback) => ipcRenderer.on('backup-state', (_event, state) => callback(state)),
  syncState: () => ipcRenderer.invoke('sync-state'),
  syncPair: () => ipcRenderer.invoke('sync-pair'),
  syncDisable: () => ipcRenderer.invoke('sync-disable'),
  syncNewKey: () => ipcRenderer.invoke('sync-new-key'),
  syncForgetDevice: (id) => ipcRenderer.invoke('sync-forget-device', id),
  onSyncState: (callback) => ipcRenderer.on('sync-state', (_event, state) => callback(state)),
  onSyncApplied: (callback) => ipcRenderer.on('qw-sync-applied', () => callback()),

  // Atualizações (app e comentários)
  updateState: () => ipcRenderer.invoke('update-state'),
  updateCheck: () => ipcRenderer.invoke('update-check'),
  updateDownload: () => ipcRenderer.invoke('update-download'),
  updateInstall: () => ipcRenderer.invoke('update-install'),
  onUpdateStatus: (callback) => ipcRenderer.on('update-status', (_event, status) => callback(status)),
  onContentUpdated: (callback) => ipcRenderer.on('content-updated', (_event, info) => callback(info)),
  // Confirmação (Sim/Cancelar) num diálogo do processo principal: o confirm() do
  // navegador deixava a página sem foco de teclado no Windows
  confirm: (message) => ipcRenderer.invoke('confirm-dialog', { message }),
  onNavigate: (callback) => ipcRenderer.on('qw-navigate', (_event, target) => callback(target)),
  // "Inserir versículo" escolhido no menu do botão direito do editor
  onInsertVerse: (callback) => ipcRenderer.on('qw-insert-verse', (_event, point) => callback(point)),
  // "Adicionar a…" vindo do botão direito do QuickVerse
  onExternalAdd: (callback) => ipcRenderer.on('qw-external-add', (_event, request) => callback(request)),
  externalAddDone: (requestId, result) => ipcRenderer.send('qw-external-add-done', { requestId, result }),
  externalReady: () => ipcRenderer.send('qw-external-ready'),
  onConfigUpdated: (callback) => ipcRenderer.on('config-updated', (_event, config) => callback(config)),
  onThemeChanged: (callback) => ipcRenderer.on('theme-changed', (_event, data) => callback(data)),
  onLibraryChanged: (callback) => {
    ipcRenderer.on('favorites-updated', () => callback());
    ipcRenderer.on('history-updated', () => callback());
    ipcRenderer.on('note-updated', () => callback());
  }
});
