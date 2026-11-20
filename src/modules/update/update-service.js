// src/modules/update/update-service.js - Atualizações sem desinstalar
//
// Dois canais, na mesma origem (package.json → build.publish):
//   1. Conteúdo (comentários): um JSON pequeno, descarregado e aplicado na hora,
//      sem reiniciar. Manifesto "content.json" (gerado por scripts/make-update.js).
//   2. Aplicação: instalador novo, via electron-updater. Só descarrega depois de o
//      utilizador aceitar; instala ao reiniciar ou ao fechar o app.
//
// Os dados do utilizador (userData) não são tocados por nenhum dos dois.
const { app, BrowserWindow, dialog, ipcMain, net } = require('electron');
const ContentPack = require('./content-pack');
const pkg = require('../../../package.json');

const FIRST_CHECK_MS = 20 * 1000;
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
const CONTENT_TAG = 'conteudo';   // GitHub: release fixa (pré-lançamento) com o conteúdo

let deps = { getConfig: () => ({}), translate: (key) => key, beforeInstall: () => {} };
let updater = null;
let updaterReady = false;
let timer = null;
let busy = false;
let askedVersion = null;       // versão para a qual já se perguntou nesta sessão

const state = {
  phase: 'idle',               // idle | checking | current | available | downloading | ready | error | unconfigured
  appVersion: app.getVersion(),
  newVersion: null,
  percent: 0,
  error: '',
  lastCheck: null,
  canUpdateApp: false,
  content: null,               // { version, source, books }
  contentUpdated: false
};

const tr = (key, vars) => deps.translate(key, vars);

/** Mensagem curta para mostrar (o electron-updater devolve a pilha toda) */
function brief(error) {
  const text = String(error?.message || error || '').split('\n')[0].trim();
  if (/ENOTFOUND|ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ETIMEDOUT|ECONNREFUSED|ERR_CONNECTION/i.test(String(error?.message || error))) return tr('update.offline');
  return text.length > 160 ? text.slice(0, 157) + '…' : text;
}

/** Origem das atualizações. Em desenvolvimento pode vir de QUICKVERSE_UPDATE_URL (testes). */
function source() {
  if (!app.isPackaged && process.env.QUICKVERSE_UPDATE_URL) {
    return { provider: 'generic', url: process.env.QUICKVERSE_UPDATE_URL };
  }
  const publish = Array.isArray(pkg.build?.publish) ? pkg.build.publish[0] : pkg.build?.publish;
  if (!publish || typeof publish !== 'object') return null;
  if (publish.provider === 'github' && publish.owner && publish.repo) return publish;
  if (publish.provider === 'generic' && /^https:\/\//i.test(publish.url || '')) return publish;
  return null;
}

function contentBase(origin) {
  if (origin.provider === 'github') {
    return `https://github.com/${origin.owner}/${origin.repo}/releases/download/${CONTENT_TAG}/`;
  }
  return origin.url.endsWith('/') ? origin.url : `${origin.url}/`;
}

function snapshot() {
  return { ...state, content: ContentPack.info(), auto: deps.getConfig()?.autoUpdateCheck !== false };
}

function publish(patch) {
  Object.assign(state, patch);
  const data = snapshot();
  BrowserWindow.getAllWindows().forEach((win) => {
    if (win.isDestroyed()) return;
    win.webContents.send('update-status', data);
    if (state.phase === 'downloading') win.setProgressBar(Math.max(0.01, state.percent / 100));
    else win.setProgressBar(-1);
  });
  return data;
}

function parentWindow() {
  return BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible()) || null;
}

function ask(options) {
  const parent = parentWindow();
  const full = { noLink: true, title: 'QuickVerse', ...options };
  return parent ? dialog.showMessageBox(parent, full) : dialog.showMessageBox(full);
}

function compareVersions(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

// ---------- canal 1: conteúdo ----------
async function fetchBuffer(url, maxBytes) {
  const response = await net.fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > maxBytes) throw new Error('ficheiro demasiado grande');
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > maxBytes) throw new Error('ficheiro demasiado grande');
  return buffer;
}

/** Devolve true se foram instalados comentários novos */
async function checkContent(origin) {
  const base = contentBase(origin);
  let manifest;
  try {
    manifest = JSON.parse((await fetchBuffer(new URL('content.json', base).href, 64 * 1024)).toString('utf8'));
  } catch (error) {
    // Sem manifesto publicado ainda: não é um erro para o utilizador
    console.log('[UPDATE] Sem conteúdo publicado:', error.message);
    return false;
  }
  const entry = manifest?.commentaries;
  if (!entry || typeof entry.version !== 'string' || typeof entry.file !== 'string') return false;
  if (entry.minApp && compareVersions(app.getVersion(), entry.minApp) < 0) return false;
  if (entry.version <= ContentPack.info().version) return false;
  // O ficheiro tem de estar na mesma pasta do manifesto (nada de endereços externos)
  if (!/^[\w.-]+$/.test(entry.file)) return false;

  const buffer = await fetchBuffer(new URL(entry.file, base).href, ContentPack.MAX_BYTES);
  ContentPack.install(buffer, { sha256: entry.sha256 });
  console.log(`[UPDATE] Comentários atualizados: ${entry.version}`);
  return true;
}

// ---------- canal 2: aplicação ----------
function setupUpdater(origin) {
  if (updaterReady) return updater;
  updaterReady = true;
  try {
    ({ autoUpdater: updater } = require('electron-updater'));
  } catch (error) {
    console.error('[UPDATE] electron-updater indisponível:', error.message);
    updater = null;
    return null;
  }
  updater.autoDownload = false;
  updater.autoInstallOnAppQuit = true;
  updater.allowDowngrade = false;
  updater.logger = { info: (m) => console.log('[UPDATE]', m), warn: (m) => console.warn('[UPDATE]', m), error: (m) => console.error('[UPDATE]', m), debug: () => {} };
  if (!app.isPackaged) {
    // Só em testes: sem instalador real, serve para confirmar a deteção
    updater.forceDevUpdateConfig = true;
    updater.setFeedURL(origin);
  }

  updater.on('download-progress', (progress) => publish({ phase: 'downloading', percent: Math.round(progress.percent || 0) }));
  updater.on('update-downloaded', (info) => {
    publish({ phase: 'ready', newVersion: info.version, percent: 100 });
    offerRestart(info.version);
  });
  updater.on('error', (error) => {
    if (state.phase === 'downloading') publish({ phase: 'error', error: brief(error) });
  });
  return updater;
}

async function offerDownload(version) {
  askedVersion = version;
  const { response } = await ask({
    type: 'info',
    message: tr('update.availableTitle', { version }),
    detail: tr('update.availableDetail', { current: app.getVersion() }),
    buttons: [tr('update.download'), tr('update.later')],
    defaultId: 0,
    cancelId: 1
  });
  if (response === 0) await download();
}

async function offerRestart(version) {
  const { response } = await ask({
    type: 'info',
    message: tr('update.readyTitle', { version }),
    detail: tr('update.readyDetail'),
    buttons: [tr('update.restartNow'), tr('update.onQuit')],
    defaultId: 0,
    cancelId: 1
  });
  if (response === 0) install();
}

async function download() {
  if (!updater || state.phase === 'downloading' || state.phase === 'ready') return snapshot();
  publish({ phase: 'downloading', percent: 0, error: '' });
  try {
    await updater.downloadUpdate();
  } catch (error) {
    publish({ phase: 'error', error: brief(error) });
  }
  return snapshot();
}

function install() {
  if (!updater || state.phase !== 'ready') return false;
  deps.beforeInstall();
  // isSilent = false (mostra o progresso da instalação), reabre o app no fim
  setImmediate(() => updater.quitAndInstall(false, true));
  return true;
}

/**
 * Verifica as duas coisas. manual = pedido pelo utilizador (mostra sempre o resultado
 * quando interactive = true, por exemplo a partir do menu da bandeja).
 */
async function check({ manual = false, interactive = false } = {}) {
  if (busy || state.phase === 'downloading') return snapshot();
  const origin = source();
  if (!origin) {
    publish({ phase: 'unconfigured', canUpdateApp: false });
    if (interactive) await ask({ type: 'info', message: tr('update.unconfigured') });
    return snapshot();
  }

  busy = true;
  const wasReady = state.phase === 'ready';
  if (!wasReady) publish({ phase: 'checking', error: '', contentUpdated: false });
  let contentUpdated = false;
  let failure = '';

  try {
    contentUpdated = await checkContent(origin);
  } catch (error) {
    failure = brief(error);
    console.error('[UPDATE] Conteúdo:', failure);
  }

  let found = null;
  const engine = setupUpdater(origin);
  const active = !!engine && (app.isPackaged || !!process.env.QUICKVERSE_UPDATE_URL);
  if (active && !wasReady) {
    try {
      const result = await engine.checkForUpdates();
      const version = result?.updateInfo?.version;
      if (version && compareVersions(version, app.getVersion()) > 0) found = version;
    } catch (error) {
      failure = brief(error);
      console.error('[UPDATE] Aplicação:', failure);
    }
  }
  busy = false;

  const lastCheck = new Date().toISOString();
  if (contentUpdated) {
    BrowserWindow.getAllWindows().forEach((win) => !win.isDestroyed() && win.webContents.send('content-updated', ContentPack.info()));
  }
  if (wasReady) {
    publish({ lastCheck, contentUpdated });
    if (interactive) offerRestart(state.newVersion);
    return snapshot();
  }
  if (found) {
    publish({ phase: 'available', newVersion: found, canUpdateApp: true, lastCheck, contentUpdated });
    if (manual || askedVersion !== found) offerDownload(found);
    return snapshot();
  }
  if (failure && !contentUpdated) {
    publish({ phase: 'error', error: failure, canUpdateApp: active, lastCheck });
    if (interactive) await ask({ type: 'warning', message: tr('update.errorTitle'), detail: failure });
    return snapshot();
  }
  publish({ phase: 'current', newVersion: null, canUpdateApp: active, lastCheck, contentUpdated });
  if (interactive) {
    await ask({
      type: 'info',
      message: contentUpdated ? tr('update.contentUpdated') : tr('update.currentTitle'),
      detail: tr('update.currentDetail', { version: app.getVersion() })
    });
  }
  return snapshot();
}

function schedule() {
  clearInterval(timer);
  timer = null;
  if (deps.getConfig()?.autoUpdateCheck === false) return;
  timer = setInterval(() => { check().catch(() => {}); }, CHECK_EVERY_MS);
  if (typeof timer.unref === 'function') timer.unref();
}

function register(options = {}) {
  deps = { ...deps, ...options };
  ipcMain.handle('update-state', () => snapshot());
  ipcMain.handle('update-check', () => check({ manual: true }));
  ipcMain.handle('update-download', () => download());
  ipcMain.handle('update-install', () => install());
  return { check, start, reschedule: schedule, getState: snapshot };
}

/** Chamar depois de o app arrancar: primeira verificação e as seguintes */
function start() {
  if (!source()) { state.phase = 'unconfigured'; return; }
  if (deps.getConfig()?.autoUpdateCheck !== false) {
    const first = setTimeout(() => { check().catch(() => {}); }, FIRST_CHECK_MS);
    if (typeof first.unref === 'function') first.unref();
  }
  schedule();
}

module.exports = { register, start, check, reschedule: schedule, source, contentBase };
