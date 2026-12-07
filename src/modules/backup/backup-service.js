// src/modules/backup/backup-service.js - Cópia de segurança: canais IPC e cópia automática
//
// Manual: "Guardar cópia…" (ficheiro .qwbackup onde o utilizador quiser) e
// "Restaurar…" (substitui os dados atuais e reinicia o app).
// Automática: uma por dia, se algo mudou, em Documentos\QuickVerse\Backups — fora
// de userData, para sobreviver a uma desinstalação.
const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const Core = require('./backup-core');

const FIRST_AUTO_MS = 60 * 1000;
const AUTO_EVERY_MS = 6 * 60 * 60 * 1000;
const AUTO_MIN_AGE_MS = 20 * 60 * 60 * 1000;   // no máximo uma cópia automática por dia

let deps = {
  getConfig: () => ({}),
  applyRestoredConfig: () => {},
  translate: (key) => key,
  dateLocale: () => undefined,
  restart: () => {}
};
let timer = null;

const tr = (key, vars) => deps.translate(key, vars);
const userDataDir = () => app.getPath('userData');
// Em desenvolvimento pode vir de QUICKVERSE_BACKUP_DIR (testes)
const backupDir = () => ((!app.isPackaged && process.env.QUICKVERSE_BACKUP_DIR)
  || path.join(app.getPath('documents'), 'QuickVerse', 'Backups'));
const autoEnabled = () => deps.getConfig()?.autoBackup !== false;

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(deps.dateLocale(), { dateStyle: 'long', timeStyle: 'short' });
}

function summaryText(summary) {
  return ['favorites', 'notes', 'marks', 'refs', 'documents', 'sermons', 'themes', 'plans', 'images']
    .filter((key) => summary[key] > 0)
    .map((key) => tr(`backup.count.${key}`, { count: summary[key] }))
    .join(' · ');
}

function state() {
  const newest = Core.listAuto(backupDir())[0];
  return {
    auto: autoEnabled(),
    dir: backupDir(),
    lastAuto: newest ? new Date(newest.time).toISOString() : null,
    keep: Core.AUTO_KEEP
  };
}

function runAuto(options = {}) {
  try {
    return Core.autoBackup({
      userDataDir: userDataDir(),
      backupDir: backupDir(),
      config: deps.getConfig(),
      appVersion: app.getVersion(),
      minAgeMs: AUTO_MIN_AGE_MS,
      ...options
    });
  } catch (error) {
    console.error('[BACKUP] Cópia automática:', error.message);
    return { written: false, reason: 'error' };
  }
}

function broadcast() {
  const data = state();
  BrowserWindow.getAllWindows().forEach((win) => {
    if (!win.isDestroyed()) win.webContents.send('backup-state', data);
  });
}

async function exportBackup(owner) {
  const { canceled, filePath } = await dialog.showSaveDialog(owner, {
    title: tr('backup.export'),
    defaultPath: path.join(app.getPath('documents'), `QuickVerse-${Core.stamp().slice(0, 10)}.${Core.EXT}`),
    filters: [{ name: 'QuickVerse', extensions: [Core.EXT] }]
  });
  if (canceled || !filePath) return { ok: false, canceled: true };
  try {
    const payload = Core.collect({
      userDataDir: userDataDir(),
      config: deps.getConfig(),
      includeImages: true,
      appVersion: app.getVersion()
    });
    Core.writeBackup(filePath, payload);
    shell.showItemInFolder(filePath);
    return { ok: true, path: filePath };
  } catch (error) {
    console.error('[BACKUP] Exportação:', error);
    return { ok: false, message: error.message };
  }
}

async function restoreBackup(owner) {
  const { canceled, filePaths } = await dialog.showOpenDialog(owner, {
    title: tr('backup.restore'),
    defaultPath: backupDir(),
    properties: ['openFile'],
    filters: [{ name: 'QuickVerse', extensions: [Core.EXT] }]
  });
  if (canceled || !filePaths?.[0]) return { ok: false, canceled: true };

  let payload;
  try {
    payload = Core.readBackup(filePaths[0]);
  } catch (error) {
    const reason = ['tooLarge', 'invalid', 'newer'].includes(error.code) ? error.code : 'invalid';
    return { ok: false, reason };
  }

  const { response } = await dialog.showMessageBox(owner, {
    type: 'warning',
    buttons: [tr('backup.restoreConfirm'), tr('backup.cancel')],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
    title: tr('backup.restore'),
    message: tr('backup.restoreTitle', { when: formatDate(payload.createdAt) || path.basename(filePaths[0]) }),
    detail: [summaryText(Core.summarize(payload)), tr('backup.restoreDetail')].filter(Boolean).join('\n\n')
  });
  if (response !== 0) return { ok: false, canceled: true };

  try {
    // Os dados atuais ficam guardados antes de serem substituídos
    runAuto({ force: true, label: 'antes-de-restaurar' });
    const restored = Core.restore({ userDataDir: userDataDir(), payload, currentConfig: deps.getConfig() });
    if (restored) deps.applyRestoredConfig(restored);
  } catch (error) {
    console.error('[BACKUP] Restauro:', error);
    return { ok: false, reason: 'failed', message: error.message };
  }
  // As coleções estão em memória: reinicia-se para lerem os ficheiros restaurados
  setTimeout(() => deps.restart(), 300);
  return { ok: true, restarting: true };
}

function register(options) {
  deps = { ...deps, ...options };
  const ownerOf = (event) => BrowserWindow.fromWebContents(event.sender);

  ipcMain.handle('backup-state', () => state());
  ipcMain.handle('backup-export', (event) => exportBackup(ownerOf(event)));
  ipcMain.handle('backup-restore', (event) => restoreBackup(ownerOf(event)));
  ipcMain.handle('backup-now', () => {
    const result = runAuto({ force: true });
    broadcast();
    return { ok: !!result.written, state: state() };
  });
  const openFolder = async () => {
    fs.mkdirSync(backupDir(), { recursive: true });
    const error = await shell.openPath(backupDir());
    return { ok: !error };
  };
  ipcMain.handle('backup-open-folder', () => openFolder());

  return {
    /** Primeira cópia um minuto depois de arrancar; depois verifica de 6 em 6 horas */
    start() {
      const tick = () => {
        if (!autoEnabled()) return;
        if (runAuto().written) broadcast();
      };
      setTimeout(tick, FIRST_AUTO_MS);
      timer = setInterval(tick, AUTO_EVERY_MS);
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
    state,
    openFolder
  };
}

module.exports = { register };
