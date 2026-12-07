// src/main.js - Entry Point Principal (Menu de Contexto Inteligente + Janela de Boas-vindas)
const { app, BrowserWindow, globalShortcut, ipcMain, shell, clipboard, Menu, Tray, nativeImage, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const AutoLaunch = require('auto-launch');
const TRAY_ICON_FALLBACK = 'iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAARgSURBVGhD7dhPbBJZHMBxjx49euTY4x731ibKANKR4W+HP/XRDhONB21jExtPJEaJiUmPHHrYePKgLRpjPPZYE016kAIulukf6Ah0mUKLbLvWt/nNlk15wvAeC3Gzyzf5pZcWPsPMvHn03Llhw4YN+0+Wslp/TlssY2m7fSx7OuTv/Ks6BS9krFYlY7NhmI9XruBf7XZ9suPj+BPP4yzPqxs8H8+Ojwvka/yQkmZzeJ3jlLTFgjNWqw7vhIfZuHpVn5zDgXOCoCmCMK8gdJ583YGXvHTJmjKb0ymLBfeCVwTh79kUBFVxOkXyPQbWutkcTXEc7obfvnULF+7dw/m5uc54pxNvuVz6bLtc8YGejbXR0QvJy5cT3fBZpxMfrq7is3358AFvBgKd8W433vF48LbHs6o4HBfI9+5LNHiY+vv3LfhmR7kc3vR6O+Jh8l4vzGrfz8S62RyjwWsvXpDulupv3xrjfT5c8Pnw7sTEU9LQc/oNS4HPTU7ib0dHpPm71Dt3uuHxrijivCjeIC3MKaOj52lXm/LiImltW+3Vq654GFUUtaLXe5E0MZXiuBkaPCyTxzs7pLVtJ4eHOO/3G+P9fqwGArgYCCyQJur0T5/jVBr8httNOg1Tb9/uiv/81wE0igj1dhaSHGelwcNs37xJGg3be/CgOz4YxMVQCH8OBmdIG1UZjovT4OEBpUajpNEwbXGRCg9TmpxcIW1UZSwWlQYPU47HSaNhtWfPaPG4HAo1NITYHm5pi8VEi4ftQTEWI42GVZ88ocPDXLuGywixbcdhe0yLhydrYXaWNBpWefyYGr+HEC4hxLbZy9hsAi0eZisYJI2Gle/epcb/hhD8ZLuR0zbbDVp8c28D6ztN346PcVGSqPGnEyWNhn2020UWPGwN4AlLU+PdOyZ8JRzGFYTmSaNh+vdYBjwM7HFoqjx6xIafmsIaQmHSaFja4TCx4Jt7m9+TSdLb0h+FAjseRpLYViHYRmR5vsGCh1FlGX8tlUi33km9jvfm5pjx+9PTcAZMpLFrGzz/lAXf3NsUZ2f1G7VVf4Ir9+/3hN+fnl4jbVR94vkwK765PTh8+bLFX3/9uje8JOFqJBIjbVTBd9OcIDRY8fCAOnj+vOUADpeWesLDMF//Z8sJwgIrvu0BLC/3hK9GIm9IE1OK13txUxAaLHh4wh4sLX13AD3gsRaJ/ESamFOczhkWPDyk4JI5W315mRl/IMtx0tJzW273G1o8rPNtD4ABX5PlNdzPf63ADb3j8aRp8LDawCXTcgCJBDW+Ksuqdv06+7rfrYLLNZL3epVueLhZyQP4kkhQ4WuyrPXluu8UnIldn2/FCA+jPXyoXzbwyQO+FovR4NcG8sm3a1cUY6ooNtrhe1ltarL8S1+veZrUiQlTMRBI/EP8ykAvGZoKfv9IKRSKFUOhNCVeqUpSfF+SrORr/fBUhEzwBbyM0Dx8i9JnaiqqwUjSWA2hEfJvhg0b9j/uT629tMstJNgpAAAAAElFTkSuQmCC';

function isHttpUrl(url) {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch (error) {
    return false;
  }
}

function normalizeBookKey(value) {
  return (value || '')
    .toString()
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function buildBookLookup(books) {
  const map = new Map();
  books.forEach((book, index) => {
    const candidates = [
      book.id,
      book.pt,
      book.en,
      book.es,
      ...(book.abbr || []),
      ...(book.db || []),
      index.toString()
    ];

    candidates
      .map(normalizeBookKey)
      .filter(Boolean)
      .forEach((key) => {
        if (!map.has(key)) {
          map.set(key, book);
        }
      });
  });
  return map;
}

// Importar gerenciadores
const ConfigManager = require('./config/config');
const { generateThemeCSS } = require('./config/themes');
const DatabaseManager = require('./database/db-manager');
const Modulo1Window = require('./modules/modulo1/modulo1-window');
const ShortcutsManager = require('./shared/utils/shortcuts');
const FavoritosWindow = require('./modules/modulo1/favoritos-window');
const HistoricoWindow = require('./modules/modulo1/historico-window');
const SettingsWindow = require('./modules/modulo1/settings-window');
const WelcomeWindow = require('./modules/welcome/welcome-window');
const QuickWordWindow = require('./modules/quickword/quickword-window');
const QuickWordService = require('./modules/quickword/quickword-service');
const QuickWordTts = require('./modules/quickword/tts-service');
const SabbathSchool = require('./modules/quickword/sabbath-service');
const Projection = require('./modules/quickword/projection-service');
const UpdateService = require('./modules/update/update-service');
const BackupService = require('./modules/backup/backup-service');
const SyncService = require('./modules/sync/sync-service');

const ReferenceService = require('./shared/utils/reference-service');
const { parseReference } = require('./shared/utils/bible-parser');
const BOOKS = require('./shared/data/book-catalog');
const { BIBLE_VERSIONS, getVersion, getDefaultVersion, isValidVersion } = require('./shared/data/bible-versions');
const I18n = require('./shared/i18n');
const BOOKS_BY_ID = new Map(BOOKS.map(book => [book.id, book]));
const BOOKS_BY_KEY = buildBookLookup(BOOKS);

// Variáveis globais
let modulo1Window = null;
let favoritosWindow = null;
let historicoWindow = null;
let settingsWindow = null;
let modulo2Window = null;
let welcomeWindow = null; // ← NOVO
let dbManager = null;
let config = null;

let tray = null;

let isQuitting = false;

// Idioma atual da interface e atalho para traduzir textos no processo principal
function currentLanguage() {
  return I18n.normalizeLanguage(config?.language);
}

function tr(key, vars) {
  return I18n.t(currentLanguage(), key, vars);
}

function getBookDisplayName(book) {
  return book?.[currentLanguage()] || book?.pt || '';
}

// Conteúdo enviado à janela principal sempre que um texto bíblico é mostrado
function buildVersePayload(resolution, extra = {}) {
  const version = getVersion(dbManager?.getActiveVersionId());
  return {
    reference: resolution.reference,
    text: resolution.text,
    isChapter: !!resolution.isChapter,
    version: version ? version.id : null,
    ...extra
  };
}

app.setName('QuickVerse');

// ========== MÓDULO 2 - QUICKWORD ==========
// Abre-se pelo seu próprio atalho (QuickVerse.exe --quickword), pela bandeja
// ou pela janela do QuickVerse.
const QUICKWORD_FLAG = '--quickword';
const quickword = new QuickWordWindow({
  getConfig: () => config,
  saveConfig: (updated) => ConfigManager.save(updated)
});
const quickWordService = QuickWordService.register({
  getConfig: () => config,
  saveConfig: (updated) => ConfigManager.save(updated),
  getWindow: () => quickword
});
SabbathSchool.register();
// Projeção na igreja: fecha junto com a janela do QuickWord (que a controla)
const projection = Projection.register({ getQuickWord: () => quickword, t: tr });
quickword.onClosed = () => projection.close();
QuickWordTts.register({
  getConfig: () => config,
  saveConfig: (updated) => ConfigManager.save(updated)
});

// Atualizações (app e comentários) sem desinstalar
const updates = UpdateService.register({
  getConfig: () => config,
  translate: (key, vars) => tr(key, vars),
  beforeInstall: () => { isQuitting = true; }
});

// Cópia de segurança dos dados do utilizador (manual e automática)
const backups = BackupService.register({
  getConfig: () => config,
  translate: (key, vars) => tr(key, vars),
  dateLocale: () => I18n.DATE_LOCALES[currentLanguage()],
  // Depois de restaurar: a configuração em memória passa a ser a da cópia, para
  // que o fecho do app (que grava a configuração) não a volte a substituir.
  applyRestoredConfig: (restored) => {
    config = ConfigManager.validate(restored);
    ConfigManager.save(config);
    [favoritosWindow, historicoWindow, settingsWindow, modulo1Window].forEach((win) => {
      if (win) win.config = config;
    });
  },
  restart: () => {
    const args = process.argv.slice(1).filter((arg) => String(arg).toLowerCase() !== QUICKWORD_FLAG);
    if (quickword.isOpen()) args.push(QUICKWORD_FLAG);
    isQuitting = true;
    app.relaunch({ args });
    app.quit();
  }
});

// Sincronização com o celular pela rede local (QR nas Configurações do QuickWord).
// Favoritos: { ref, texto, timestamp } aqui, { ref, text, at } no pacote de sincronização.
SyncService.register({
  collect: () => ({
    ...quickWordService.syncData.collect(),
    favorites: (config.favoritos || []).map((fav) => ({
      ref: fav.ref,
      text: fav.texto || fav.text || '',
      at: fav.timestamp ? new Date(fav.timestamp).toISOString() : (fav.at || null)
    }))
  }),
  apply: (data) => {
    quickWordService.syncData.apply(data);
    const previous = new Map((config.favoritos || []).map((fav) => [fav.ref, fav]));
    config.favoritos = (data.favorites || [])
      .map((fav) => {
        const old = previous.get(fav.ref) || {};
        const at = Date.parse(fav.at);
        return { ...old, ref: fav.ref, texto: fav.text || old.texto || '', timestamp: Number.isNaN(at) ? (old.timestamp || Date.now()) : at };
      })
      .sort((a, b) => a.timestamp - b.timestamp);
    ConfigManager.save(config);
    broadcastToAllWindows('favorites-updated', config.favoritos);
  }
});

function wantsQuickWord(argv) {
  return Array.isArray(argv) && argv.some((arg) => String(arg).toLowerCase() === QUICKWORD_FLAG);
}

function openQuickWord(target = null) {
  return quickword.open(target).catch((error) => {
    console.error('[QW] Falha ao abrir o QuickWord:', error);
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    if (wantsQuickWord(argv)) {
      openQuickWord();
      return;
    }
    showMainWindow().catch((error) => {
      console.error('[APP] Falha ao focar a instância principal:', error);
    });
  });
}

// Auto-launch
const autoLauncher = new AutoLaunch({
  name: 'QuickVerse',
  path: app.getPath('exe'),
});

// Inicialização do aplicativo
app.whenReady().then(async () => {
  try {
    // Inicializar configurações
    config = ConfigManager.load();

    // Idioma da interface: na primeira vez segue o idioma do Windows.
    // Numa instalação nova, a versão da Bíblia acompanha esse idioma.
    if (!config.language) {
      config.language = I18n.languageFromLocale(app.getLocale());
      if (config.firstRun) {
        config.bibleVersion = getDefaultVersion(config.language);
      }
      ConfigManager.save(config);
      console.log(`[I18N] Idioma definido pelo sistema: ${config.language}`);
    }

    // Primeira execução: a janela de boas-vindas abre mais abaixo, depois da base
    // da Bíblia e do atalho Ctrl+Alt+A (que ela ensina a experimentar)
    const showWelcome = !!config.firstRun;
    if (showWelcome) {
      config.firstRun = false;
      ConfigManager.save(config);
    }
    
    // Configurar auto-launch
    if (config.autoLaunch) {
      await applyAutoLaunchSetting(true);
    } else {
      await applyAutoLaunchSetting(false);
    }
    
    // Inicializar banco de dados
    dbManager = new DatabaseManager(config);
    await dbManager.initialize();

    // Criar janela do Módulo 1 (visualizador rápido)
    modulo1Window = new Modulo1Window(config, dbManager);
    await modulo1Window.create();
    setupMainWindowBehavior();
    
    // Registrar atalhos globais
    ShortcutsManager.register({
      getModulo1Window: () => modulo1Window,
      dbManager,
      ensureMainWindow,
      translate: tr,
      buildVersePayload,
      // O exercício das boas-vindas mostra se o atalho funcionou
      onResult: (result) => welcomeWindow?.notifyTried(result)
    });
    
    // Criar ícone de bandeja
    createTray();

    // ========== JANELA DE BOAS-VINDAS (PRIMEIRA EXECUÇÃO) ==========
    // Painel das primeiras configurações (idioma, versão, tema) + exercício do atalho
    if (showWelcome) {
      console.log('🎉 Primeira execução detectada! Mostrando janela de boas-vindas...');
      welcomeWindow = new WelcomeWindow(() => config);
      welcomeWindow.create();
    }

    // Arranque pelo atalho do QuickWord
    if (wantsQuickWord(process.argv)) {
      openQuickWord();
    }
    
    updates.start();
    backups.start();

    console.log('✅ Aplicativo iniciado com sucesso!');
    console.log('⌨️  Atalho: Ctrl + Alt + A');
    console.log('💡 Copie uma referência (ex: João 3:16) e pressione o atalho!');
    
  } catch (error) {
    console.error('❌ Erro ao inicializar aplicativo:', error);
    isQuitting = true;

    app.quit();
  }
});

// ========== IPC HANDLERS - JANELA ==========
ipcMain.on('close-window', () => {

  hideMainWindow();

});

ipcMain.on('minimize-window', (event) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (window) {
    window.minimize();
  }
});

// ========== IPC HANDLERS - CONFIGURAÇÕES ==========
ipcMain.handle('get-config', () => config);

ipcMain.handle('update-config', async (event, rawUpdates) => {
  const updates = { ...(rawUpdates || {}) };
  const previousTheme = config.theme;
  const previousLanguage = config.language;
  const previousVersion = config.bibleVersion;

  if (updates.language !== undefined) {
    updates.language = I18n.normalizeLanguage(updates.language);
  }

  // Troca de versão da Bíblia: só grava se a base abrir corretamente
  if (updates.bibleVersion !== undefined && updates.bibleVersion !== previousVersion) {
    if (!isValidVersion(updates.bibleVersion) || !dbManager) {
      delete updates.bibleVersion;
    } else {
      try {
        await dbManager.switchVersion(updates.bibleVersion);
      } catch (error) {
        console.error('[CONFIG] Falha ao trocar versão da Bíblia:', error.message);
        delete updates.bibleVersion;
        event.sender.send('feedback', tr('settings.switchError'));
      }
    }
  }

  config = { ...config, ...updates };
  ConfigManager.save(config);

  if (favoritosWindow) favoritosWindow.config = config;
  if (historicoWindow) historicoWindow.config = config;
  if (settingsWindow) settingsWindow.config = config;
  if (modulo1Window) modulo1Window.config = config;

  if (updates.alwaysOnTop !== undefined && modulo1Window?.window) {
    modulo1Window.window.setAlwaysOnTop(updates.alwaysOnTop);

    if (favoritosWindow?.window && !favoritosWindow.window.isDestroyed()) {
      favoritosWindow.window.setAlwaysOnTop(updates.alwaysOnTop);
    }

    if (historicoWindow?.window && !historicoWindow.window.isDestroyed()) {
      historicoWindow.window.setAlwaysOnTop(updates.alwaysOnTop);
    }

    if (settingsWindow?.window && !settingsWindow.window.isDestroyed()) {
      settingsWindow.window.setAlwaysOnTop(updates.alwaysOnTop);
    }
  }

  if (updates.autoLaunch !== undefined) {
    await applyAutoLaunchSetting(updates.autoLaunch);
  }

  if (updates.autoUpdateCheck !== undefined) {
    UpdateService.reschedule();
  }

  if (updates.theme && updates.theme !== previousTheme) {
    broadcastToAllWindows('theme-changed', { name: config.theme, css: generateThemeCSS(config.theme, config) });
  }

  broadcastToAllWindows('config-updated', config);

  // As janelas geradas no processo principal são refeitas no novo idioma
  if (config.language !== previousLanguage) {
    if (favoritosWindow?.window && !favoritosWindow.window.isDestroyed()) {
      favoritosWindow.updateFavorites(config.favoritos || []);
    }
    if (historicoWindow?.window && !historicoWindow.window.isDestroyed()) {
      historicoWindow.updateHistory(config.historico || []);
    }
    if (settingsWindow?.window && !settingsWindow.window.isDestroyed()) {
      settingsWindow.reload();
    }
    welcomeWindow?.reload();
  }

  refreshTrayMenu();
  return config;
});

// ========== IPC HANDLERS - IDIOMA E VERSÕES ==========
ipcMain.handle('get-i18n', () => {
  const language = currentLanguage();
  return {
    language,
    dateLocale: I18n.DATE_LOCALES[language],
    strings: I18n.getStrings(language)
  };
});

ipcMain.handle('get-bible-versions', () => {
  return {
    active: dbManager?.getActiveVersionId() || config.bibleVersion,
    versions: BIBLE_VERSIONS.map(({ id, name, language, scope, license, attribution }) => ({
      id, name, language, scope, license, attribution
    }))
  };
});

// ========== IPC HANDLERS - CATÁLOGO DE LIVROS ==========
ipcMain.handle('get-book-list', () => {
  return BOOKS.map(book => ({
    id: book.id,
    name: getBookDisplayName(book),
    pt: book.pt,
    en: book.en,
    es: book.es,
    testament: book.testament,
    order: book.order,
    abbr: book.abbr || [],
    short: (book.abbr?.[0] || book.pt.slice(0, 3)).toUpperCase(),
    search: book.search || ''
  }));
});

ipcMain.handle('get-theme-css', (event, themeName) => {
  return generateThemeCSS(themeName || config.theme, config);
});

ipcMain.on('manual-reference-select', async (event, payload) => {
  if (!dbManager) {
    return;
  }

  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) {
    return;
  }

  const selectedBook = findBookFromPayload(payload);
  if (!selectedBook) {
    window.webContents.send('manual-reference-error', { message: tr('errors.bookNotFound') });
    return;
  }

  const chapterNumber = parseInt(payload.chapter, 10);
  if (Number.isNaN(chapterNumber)) {
    window.webContents.send('manual-reference-error', { message: tr('errors.invalidChapter') });
    return;
  }

  const displayName = getBookDisplayName(selectedBook);
  const parsed = {
    original: `${displayName} ${chapterNumber}`,
    book: selectedBook.pt,
    bookOriginal: displayName,
    chapter: chapterNumber,
    segments: Array.isArray(payload.segments) ? payload.segments : []
  };

  const resolution = await ReferenceService.resolveReference(dbManager, parsed);

  if (!resolution.ok || !resolution.text) {
    window.webContents.send('manual-reference-error', { message: tr('errors.verseNotFound') });
    return;
  }

  window.webContents.send('update-verse', buildVersePayload(resolution));
});


function findBookFromPayload(payload) {
  if (!payload) {
    return null;
  }

  if (payload.bookId && BOOKS_BY_ID.has(payload.bookId)) {
    return BOOKS_BY_ID.get(payload.bookId);
  }

  const keyCandidate = payload.book || payload.bookName || payload.name;
  const normalized = normalizeBookKey(keyCandidate);
  if (normalized && BOOKS_BY_KEY.has(normalized)) {
    return BOOKS_BY_KEY.get(normalized);
  }

  if (Number.isInteger(payload.bookIndex) && payload.bookIndex >= 0 && payload.bookIndex < BOOKS.length) {
    return BOOKS[payload.bookIndex];
  }

  return null;
}

// ========== IPC HANDLERS - NAVEGA��O DIRETA ==========
ipcMain.on('open-verse-ref', async (_event, reference, options = {}) => {
  const skipHistory = !!options?.skipHistory;
  if (!dbManager) {
    return;
  }

  const rawReference = typeof reference === 'string' ? reference.trim() : '';
  if (!rawReference) {
    return;
  }

  const mainWindow = await ensureMainWindow();
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }

  const escapeHtml = (value = '') => value.replace(/[&<>"]/g, (char) => {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char] || char;
  });

  const revealMainWindow = () => {
    if (typeof mainWindow.isMinimized === 'function' && mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.show();
    mainWindow.focus();
  };

  const sendErrorToMain = (title, message) => {
    revealMainWindow();
    mainWindow.webContents.send('update-verse', {
      reference: title,
      text: `<div class="error">${message}</div>`,
      error: true
    });
  };

  const parsed = parseReference(rawReference);
  const safeReference = escapeHtml(rawReference);

  if (!parsed) {
    sendErrorToMain(tr('errors.invalidReferenceTitle'), tr('errors.invalidReference', { ref: safeReference }));
    return;
  }

  try {
    const resolution = await ReferenceService.resolveReference(dbManager, parsed);
    if (!resolution.ok || !resolution.text) {
      sendErrorToMain(tr('errors.notFoundTitle'), tr('errors.notFoundFor', { ref: safeReference }));
      return;
    }

    revealMainWindow();
    mainWindow.webContents.send('update-verse', buildVersePayload(resolution, { skipHistory }));
  } catch (error) {
    console.error('[IPC] Falha ao abrir referência direta:', error);
    sendErrorToMain(tr('errors.errorTitle'), tr('errors.openFailed'));
  }
});

// ========== IPC HANDLERS - FAVORITOS ==========
ipcMain.on('add-favorite', (event, data) => {
  if (!config.favoritos) config.favoritos = [];
  if (!config.favoritos.find(f => f.ref === data.ref)) {
    config.favoritos.push(data);
    ConfigManager.save(config);
  }
  broadcastToAllWindows('favorites-updated', config.favoritos);
});

ipcMain.on('remove-favorite', (event, ref) => {
  if (Array.isArray(config.favoritos)) {
    config.favoritos = config.favoritos.filter(f => f.ref !== ref);
    ConfigManager.save(config);
  }
  broadcastToAllWindows('favorites-updated', config.favoritos);
});

ipcMain.handle('get-favorites', () => config.favoritos || []);

// ========== IPC HANDLERS - HISTÓRICO ==========
ipcMain.on('add-to-history', (event, data) => {
  if (!config.historico) config.historico = [];
  
  // Adicionar ao início do histórico
  config.historico.unshift({
    ref: data.ref,
    texto: data.texto,
    timestamp: new Date().toISOString()
  });
  
  // Limitar histórico a 50 itens
  if (config.historico.length > 50) {
    config.historico = config.historico.slice(0, 50);
  }
  
  ConfigManager.save(config);
  broadcastToAllWindows('history-updated', config.historico);
});

ipcMain.handle('get-history', () => config.historico || []);

ipcMain.on('clear-history', () => {
  config.historico = [];
  ConfigManager.save(config);
  broadcastToAllWindows('history-updated', []);
});

ipcMain.on('copy-history', (event, items) => {
  const text = items.map(item => `${item.ref}\n${item.texto}`).join('\n\n---\n\n');
  clipboard.writeText(text);
  event.reply('feedback', tr('feedback.historyCopied'));
});

// ========== IPC HANDLERS - NOTAS ==========
ipcMain.on('save-note', (event, { ref, nota }) => {
  if (!config.notas) config.notas = {};
  if (nota && nota.trim() !== '') {
    config.notas[ref] = nota;
  } else {
    delete config.notas[ref];
  }
  ConfigManager.save(config);
  broadcastToAllWindows('note-updated', { ref, nota });
});

ipcMain.handle('get-note', (event, ref) => {
  return config.notas?.[ref] || '';
});

// ========== IPC HANDLERS - CONFIRMAÇÃO ==========
// Substitui o window.confirm() das janelas: no Windows, depois desse diálogo do
// navegador a página ficava sem foco de teclado (os campos não aceitavam texto)
// até a janela ser desativada e reativada. Este diálogo pertence à janela que o
// pediu e, ao fechar, devolve-lhe o foco.
ipcMain.handle('confirm-dialog', async (event, payload) => {
  const message = String(payload?.message || '').slice(0, 2000);
  const owner = BrowserWindow.fromWebContents(event.sender);
  const options = {
    type: 'question',
    buttons: [tr('common.ok'), tr('common.cancel')],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
    title: owner?.getTitle() || app.getName(),
    message
  };
  const { response } = owner && !owner.isDestroyed()
    ? await dialog.showMessageBox(owner, options)
    : await dialog.showMessageBox(options);
  if (owner && !owner.isDestroyed()) {
    owner.focus();
    if (!event.sender.isDestroyed()) event.sender.focus();
  }
  return response === 0;
});

// ========== IPC HANDLERS - CLIPBOARD ==========
ipcMain.on('copy-text', (event, text) => {
  clipboard.writeText(text);
  event.reply('feedback', tr('feedback.textCopied'));
});

// ========== IPC HANDLERS - LINKS EXTERNOS ==========
ipcMain.on('open-external', (event, url) => {
  // Só abre páginas web e e-mail; outros protocolos podiam executar programas
  if (isHttpUrl(url) || (typeof url === 'string' && url.startsWith('mailto:'))) {
    shell.openExternal(url);
  }
});

// ========== IPC HANDLERS - MÓDULO 2 ==========
ipcMain.on('open-modulo2', (_event, reference) => {
  const target = typeof reference === 'string' && reference.trim() ? { reference: reference.trim() } : null;
  openQuickWord(target);
});

// ========== IPC HANDLERS - MENU DE CONTEXTO INTELIGENTE ==========
ipcMain.on('show-context-menu', (event, data) => {
  const { reference, text, hasSelection, selectedText, isChapter, version } = data;
  const referenceWithVersion = version ? `${reference} (${version})` : reference;

  const menuTemplate = [];
  
  // ========== OPÇÕES DE CÓPIA ==========
  
  if (hasSelection && selectedText) {
    menuTemplate.push({
      label: tr('menu.copySelection'),
      click: () => {
        clipboard.writeText(selectedText);
        event.reply('feedback', tr('feedback.selectionCopied'));
      }
    });
    menuTemplate.push({ type: 'separator' });
  }
  
  const copyLabel = isChapter ? tr('menu.copyChapter') : tr('menu.copyVerse');
  menuTemplate.push({
    label: copyLabel,
    click: () => {
      const plainText = text.replace(/<[^>]*>/g, '').replace(/\n+/g, ' ');
      const fullText = referenceWithVersion + '\r\n\r\n' + plainText;
      clipboard.writeText(fullText);
      const feedback = isChapter ? tr('feedback.chapterCopied') : tr('feedback.verseCopied');
      event.reply('feedback', feedback);
    }
  });
  
  menuTemplate.push({
    label: tr('menu.copyReference'),
    click: () => {
      clipboard.writeText(reference);
      event.reply('feedback', tr('feedback.referenceCopied'));
    }
  });
  
  menuTemplate.push({ type: 'separator' });
  
  // ========== OPÇÕES DE MARCAÇÃO ==========
  
  const isBookmarked = config.favoritos?.some(f => f.ref === reference);
  menuTemplate.push({
    label: isBookmarked ? tr('menu.unbookmark') : tr('menu.bookmark'),
    click: () => {
      event.reply('toggle-bookmark-from-menu');
    }
  });
  
  menuTemplate.push({ type: 'separator' });
  
  // ========== OPÇÕES DE DESTAQUE ==========
  menuTemplate.push({
    label: tr('menu.highlight'),
    click: () => {
      event.reply('open-highlight-popover', {
        reference,
        mode: hasSelection && selectedText ? 'selection' : 'verse'
      });
    }
  });
  
  menuTemplate.push({ type: 'separator' });
  
  // ========== ADICIONAR AO SERMÃO / ESTUDO / DOCUMENTO DO QUICKWORD ==========
  // Para quem estuda fora do app: junta o texto consultado ao seu sermão ou estudo
  const sender = event.sender;
  const notify = (message) => {
    if (!sender.isDestroyed()) sender.send('feedback', message);
  };
  const addTo = (kind, id, blockId = null) => {
    quickWordService.addFromQuickVerse({ kind, id, blockId, reference, version, text })
      .then((result) => {
        if (!result?.ok) notify(tr('feedback.addFailed'));
        else notify(tr(result.already ? 'feedback.alreadyIn' : 'feedback.addedTo', { name: result.name }));
      })
      .catch(() => notify(tr('feedback.addFailed')));
  };
  // No Windows, "&" num item de menu marca a tecla de atalho: escreve-se "&&"
  const menuName = (name) => {
    const clean = String(name).replace(/\s+/g, ' ').trim();
    return (clean.length > 48 ? `${clean.slice(0, 47)}…` : clean).replace(/&/g, '&&');
  };
  // Sermão com várias partes: um submenu para escolher onde entra o versículo
  const sermonPartsMenu = (item) => [
    ...item.parts.map((part) => ({
      label: menuName(part.refs ? `${part.name}  (${part.refs})` : `${part.name}  (${tr('menu.emptyPart')})`),
      click: () => addTo('sermon', item.id, part.id)
    })),
    { type: 'separator' },
    { label: tr('menu.newPart'), click: () => addTo('sermon', item.id, 'new') }
  ];
  const targetMenu = (kind, items, newKey) => [
    ...items.map((item) => (kind === 'sermon' && item.parts?.length > 1
      ? { label: menuName(item.name), submenu: sermonPartsMenu(item) }
      : { label: menuName(item.name), click: () => addTo(kind, item.id) })),
    ...(items.length ? [{ type: 'separator' }] : []),
    { label: tr(newKey), click: () => addTo(kind, null) }
  ];
  let targets = { sermons: [], themes: [], docs: [] };
  try {
    targets = quickWordService.quickVerseTargets();
  } catch (error) {
    console.error('[QV] Lista de sermões e estudos:', error);
  }
  menuTemplate.push(
    { label: tr('menu.addToSermon'), submenu: targetMenu('sermon', targets.sermons, 'menu.newSermon') },
    { label: tr('menu.addToTheme'), submenu: targetMenu('theme', targets.themes, 'menu.newTheme') },
    { label: tr('menu.addToDocument'), submenu: targetMenu('doc', targets.docs, 'menu.newDocument') }
  );

  menuTemplate.push({ type: 'separator' });

// ========== OPÇÕES DE NAVEGAÇÃO ==========
  menuTemplate.push({
    label: tr('menu.openBible'),
    click: () => {
      ipcMain.emit('open-modulo2', event, reference);
    }
  });
  
  const contextMenu = Menu.buildFromTemplate(menuTemplate);
  const window = BrowserWindow.fromWebContents(event.sender);
  contextMenu.popup({ window });
});

// ========== IPC HANDLERS - DESTAQUES ==========
ipcMain.on('apply-highlight', (event, payload) => {
  const { reference, mode, color, start, end } = payload || {};
  if (!reference || !color) {
    return;
  }

  if (!config.highlights || typeof config.highlights !== 'object') {
    config.highlights = {};
  }

  const entry = config.highlights[reference] || {};

  if (mode === 'verse') {
    entry.verseColor = color;
  } else if (mode === 'selection') {
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      return;
    }

    const selections = Array.isArray(entry.selections) ? entry.selections : [];
    const existingIndex = selections.findIndex(sel => sel.start === start && sel.end === end);
    const highlightData = {
      id: existingIndex >= 0 ? selections[existingIndex].id : `hl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      color,
      start,
      end
    };

    if (existingIndex >= 0) {
      selections[existingIndex] = { ...selections[existingIndex], ...highlightData };
    } else {
      selections.push(highlightData);
    }

    entry.selections = selections;
  }

  config.highlights[reference] = entry;
  ConfigManager.save(config);
  broadcastHighlightUpdate(reference);
});

ipcMain.on('clear-highlight', (event, payload) => {
  const { reference, mode, start, end } = payload || {};
  if (!reference || !config.highlights || !config.highlights[reference]) {
    return;
  }

  const entry = config.highlights[reference];

  if (mode === 'verse') {
    delete entry.verseColor;
  } else if (mode === 'selection') {
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      return;
    }

    entry.selections = (entry.selections || []).filter(sel => !(sel.start === start && sel.end === end));
  }

  if (!entry.verseColor && (!entry.selections || entry.selections.length === 0)) {
    delete config.highlights[reference];
  } else {
    config.highlights[reference] = entry;
  }

  ConfigManager.save(config);
  broadcastHighlightUpdate(reference);
});

// ========== IPC HANDLERS - FEEDBACK ==========
ipcMain.on('show-feedback', (event, message) => {
  event.reply('feedback', message);
});

// ========== IPC HANDLERS - JANELA DE FAVORITOS ==========
ipcMain.on('open-favorites-window', (event) => {
  if (!favoritosWindow) {
    favoritosWindow = new FavoritosWindow(config);
  }
  favoritosWindow.create(config.favoritos || []);
});

ipcMain.on('update-favorites-window', () => {
  if (favoritosWindow) {
    favoritosWindow.updateFavorites(config.favoritos || []);
  }
});

// ========== IPC HANDLERS - JANELA DE HISTÓRICO ==========
ipcMain.on('open-history-window', (event) => {
  if (!historicoWindow) {
    historicoWindow = new HistoricoWindow(config);
  }
  historicoWindow.create(config.historico || []);
});

ipcMain.on('update-history-window', () => {
  if (historicoWindow) {
    historicoWindow.updateHistory(config.historico || []);
  }
});

// ========== IPC HANDLERS - JANELA DE CONFIGURAÇÕES ==========
ipcMain.on('open-settings-window', () => {
  if (!settingsWindow) {
    settingsWindow = new SettingsWindow(config);
  } else {
    settingsWindow.config = config;
  }
  settingsWindow.create();
});

ipcMain.on('resize-settings-window', (event, height) => {
  const targetWindow = settingsWindow?.window;
  if (!targetWindow || targetWindow.isDestroyed()) {
    return;
  }

  if (event.sender !== targetWindow.webContents) {
    return;
  }

  const numericHeight = Number(height);
  if (!Number.isFinite(numericHeight)) {
    return;
  }

  const safeHeight = Math.max(420, Math.round(numericHeight));
  const [currentWidth] = targetWindow.getContentSize();
  targetWindow.setContentSize(currentWidth, safeHeight);
});

// ========== JANELA / TRAY AUXILIARES ==========
async function ensureMainWindow() {
  if (!modulo1Window?.window || modulo1Window.window.isDestroyed()) {
    modulo1Window = new Modulo1Window(config, dbManager);
    await modulo1Window.create();
    setupMainWindowBehavior();
  }
  return modulo1Window?.window || null;
}

async function showMainWindow() {
  const win = await ensureMainWindow();
  if (win) {
    win.show();
    win.focus();
    refreshTrayMenu();
  }
}

function hideMainWindow() {
  const win = modulo1Window?.window;
  if (win && !win.isDestroyed()) {
    win.hide();
    refreshTrayMenu();
  }
}

async function toggleMainWindowVisibility() {
  const win = await ensureMainWindow();
  if (!win) return;
  if (win.isVisible()) {
    hideMainWindow();
  } else {
    showMainWindow();
  }
}

function createTray() {
  if (tray) {
    refreshTrayMenu();
    return tray;
  }

  const icon = getTrayIcon();
  tray = new Tray(icon);
  tray.setToolTip('QuickVerse');
  tray.on('click', () => {
    toggleMainWindowVisibility().catch((error) => {
      console.error('[TRAY] Falha ao alternar a janela principal:', error);
    });
  });
  refreshTrayMenu();
  return tray;
}

function refreshTrayMenu() {
  if (!tray) return;

  const isVisible = modulo1Window?.window?.isVisible();
  const template = [
    {
      label: isVisible ? tr('tray.hide') : tr('tray.show'),
      click: () => {
        toggleMainWindowVisibility().catch((error) => {
          console.error('[TRAY] Falha ao alternar janela principal pelo menu de bandeja:', error);
        });
      }
    },
    {
      label: tr('qw.openQuickWord'),
      click: () => openQuickWord()
    },
    {
      label: tr('update.check'),
      click: () => {
        UpdateService.check({ manual: true, interactive: true }).catch((error) => {
          console.error('[UPDATE] Falha ao verificar:', error);
        });
      }
    },
    {
      label: tr('backup.openFolder'),
      click: () => { backups.openFolder(); }
    },
    { type: 'separator' },
    {
      label: tr('tray.quit'),
      click: () => {
        isQuitting = true;
        if (tray) {
          tray.destroy();
          tray = null;
        }
        app.quit();
      }
    }
  ];

  tray.setContextMenu(Menu.buildFromTemplate(template));
}

function getTrayIcon() {
  const candidates = [
    path.join(process.resourcesPath || '', 'quickverse-app.ico'),
    path.join(app.getAppPath(), 'src', 'assets', 'quickverse-app.ico'),
    path.join(app.getAppPath(), 'src', 'assets', 'icon.ICO'),
    path.join(app.getAppPath(), 'assets', 'icon.ico'),
    path.join(app.getAppPath(), 'assets', 'icon.ICO'),
    path.join(app.getAppPath(), 'assets', 'tray-icon.png')
  ];

  for (const candidate of candidates) {
    const icon = nativeImage.createFromPath(candidate);
    if (icon && !icon.isEmpty()) {
      return icon.resize({ width: 22, height: 22, quality: 'best' });
    }
  }

  const fallback = nativeImage.createFromBuffer(Buffer.from(TRAY_ICON_FALLBACK, 'base64'));
  return fallback.resize({ width: 22, height: 22, quality: 'best' });
}

function broadcastToAllWindows(channel, data) {
  BrowserWindow.getAllWindows().forEach((window) => {
    if (window && !window.isDestroyed()) {
      window.webContents.send(channel, data);
    }
  });
}

function broadcastHighlightUpdate(reference) {
  if (!reference) return;
  const highlights = config.highlights?.[reference] || null;
  broadcastToAllWindows('highlights-updated', { reference, highlights });
}

async function applyAutoLaunchSetting(enabled) {
  try {
    // Em desenvolvimento o "exe" é o electron.exe do node_modules: não registar.
    if (!app.isPackaged) return;
    const isEnabled = await autoLauncher.isEnabled();
    if (enabled) {
      // Regravar sempre: a entrada pode apontar para uma instalação antiga
      // (ex.: mudança de pasta entre versões), e isEnabled() só vê o nome.
      await autoLauncher.enable();
      console.log('[AUTO-LAUNCH] Enabled');
    } else if (isEnabled) {
      await autoLauncher.disable();
      console.log('[AUTO-LAUNCH] Disabled');
    }
  } catch (error) {
    console.error('[AUTO-LAUNCH] Error:', error);
  }
}

function setupMainWindowBehavior() {
  if (!modulo1Window?.window) return;
  modulo1Window.window.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      hideMainWindow();
    }
  });
}

// ========== EVENTOS DO APLICATIVO ==========
// ========== EVENTOS DO APLICATIVO ==========
// ========== EVENTOS DO APLICATIVO ==========
app.on('window-all-closed', () => {
  if (isQuitting || process.platform === 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  app.isQuiting = true;
});

// ========== SEGURANÇA DAS JANELAS ==========
// Nenhuma janela navega para outro endereço nem abre janelas novas: o conteúdo é
// sempre o do próprio app. Assim, um link num texto importado (PDF, lição, estudo
// partilhado) nunca carrega uma página de fora com acesso às pontes do preload.
app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(({ url }) => {
    if (isHttpUrl(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, url) => {
    if (url !== contents.getURL()) event.preventDefault();
  });
  contents.on('will-attach-webview', (event) => event.preventDefault());
});

// O app não usa câmara, microfone, localização nem notificações da web
app.whenReady().then(() => {
  const { session } = require('electron');
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
});

app.on('activate', () => {
  showMainWindow().catch((error) => {
    console.error('[WINDOW] Nao foi possivel exibir a janela principal ao reativar o app:', error);
  });
});

app.on('will-quit', () => {
  // Salvar posição final das janelas COM VERIFICAÇÃO
  if (modulo1Window?.window && !modulo1Window.window.isDestroyed()) {
    modulo1Window.savePosition();
  }
  if (favoritosWindow?.window && !favoritosWindow.window.isDestroyed()) {
    favoritosWindow.savePosition();
  }
  if (historicoWindow?.window && !historicoWindow.window.isDestroyed()) {
    historicoWindow.savePosition();
  }
  if (welcomeWindow?.window && !welcomeWindow.window.isDestroyed()) {
    welcomeWindow.close();
  }
  if (quickword.isOpen()) {
    quickword.savePosition();
  }

  ConfigManager.save(config);
  
  // Remover atalhos
  ShortcutsManager.unregisterAll();
  
  // Fechar banco de dados
  if (dbManager) {
    dbManager.close();
  }
  
  if (tray) {
    tray.destroy();
    tray = null;
  }
});

// ========== TRATAMENTO DE ERROS ==========
process.on('uncaughtException', (error) => {
  console.error('❌ Erro não capturado:', error);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('❌ Promise rejeitada:', promise, 'Razão:', reason);
});
