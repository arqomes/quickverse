// src/modules/backup/backup-core.js - Cópia de segurança dos dados do utilizador
//
// Um ficheiro .qwbackup é um JSON comprimido (gzip) com:
//   - config.json (favoritos, notas, histórico, preferências);
//   - os ficheiros do QuickWord (documentos, sermões, estudos temáticos, planos,
//     marcadores, sinais do utilizador);
//   - opcionalmente, os fundos de cartão importados (share-backgrounds/*.jpg).
// Não leva as Bíblias, as vozes nem as caches: isso vem com o instalador ou é
// descarregado de novo.
//
// Este módulo não depende do Electron (recebe as pastas), para poder ser testado.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const FORMAT = 'quickverse-backup';
const VERSION = 1;
const EXT = 'qwbackup';
const CONFIG_FILE = 'config.json';
// Ficheiro -> chave onde estão os itens (para o resumo mostrado antes de restaurar)
const DATA_FILES = {
  'quickword-documents.json': 'documents',
  'quickword-sermons.json': 'sermons',
  'quickword-themes.json': 'themes',
  'quickword-plans.json': 'plans',
  'quickword-highlights.json': 'marks',
  'quickword-user-xrefs.json': 'refs',
  'quickword-signs.json': 'signs'
};
const IMAGE_DIR = 'share-backgrounds';
const IMAGE_RE = /^[a-f0-9-]{36}\.jpg$/;
const MAX_BACKUP_BYTES = 300 * 1024 * 1024;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const AUTO_PREFIX = 'QuickVerse-auto-';
const AUTO_KEEP = 10;
// Mudam só por usar o app; não justificam uma cópia automática nova
const VOLATILE_CONFIG_KEYS = ['lastPosition', 'lastReference', 'firstRun', 'supportNudge'];

class BackupError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

const isPlainObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

function readJson(file) {
  try {
    if (!fs.existsSync(file)) return null;
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return isPlainObject(data) ? data : null;
  } catch (error) {
    return null;   // ficheiro estragado: fica fora da cópia
  }
}

function writeAtomic(file, content) {
  const tmp = `${file}.tmp`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, file);
}

function contentHash(files) {
  const config = { ...(files[CONFIG_FILE] || {}) };
  VOLATILE_CONFIG_KEYS.forEach((key) => delete config[key]);
  return crypto.createHash('sha256').update(JSON.stringify({ ...files, [CONFIG_FILE]: config })).digest('hex');
}

/** Junta os dados do utilizador. "config" é a configuração em memória (mais atual do que o ficheiro). */
function collect({ userDataDir, config, includeImages = true, appVersion = '', auto = false }) {
  const files = {};
  if (isPlainObject(config)) files[CONFIG_FILE] = JSON.parse(JSON.stringify(config));
  else {
    const stored = readJson(path.join(userDataDir, CONFIG_FILE));
    if (stored) files[CONFIG_FILE] = stored;
  }
  Object.keys(DATA_FILES).forEach((name) => {
    const data = readJson(path.join(userDataDir, name));
    if (data) files[name] = data;
  });

  const images = {};
  const imageDir = path.join(userDataDir, IMAGE_DIR);
  if (includeImages && fs.existsSync(imageDir)) {
    fs.readdirSync(imageDir).filter((name) => IMAGE_RE.test(name)).forEach((name) => {
      const file = path.join(imageDir, name);
      if (fs.statSync(file).size <= MAX_IMAGE_BYTES) images[name] = fs.readFileSync(file).toString('base64');
    });
  }

  return {
    format: FORMAT,
    version: VERSION,
    createdAt: new Date().toISOString(),
    appVersion,
    auto: !!auto,
    hash: contentHash(files),
    files,
    images
  };
}

/** Quantos itens há de cada tipo (para o utilizador saber o que vai gravar ou restaurar) */
function summarize(payload) {
  const files = payload?.files || {};
  const config = files[CONFIG_FILE] || {};
  const count = (value) => (Array.isArray(value) ? value.length : isPlainObject(value) ? Object.keys(value).length : 0);
  const summary = {
    favorites: count(config.favoritos),
    notes: Object.values(isPlainObject(config.notas) ? config.notas : {}).filter((v) => v && String(v).trim()).length,
    images: count(payload?.images)
  };
  Object.entries(DATA_FILES).forEach(([name, key]) => { summary[key] = count(files[name]?.[key]); });
  return summary;
}

function writeBackup(file, payload) {
  writeAtomic(file, zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8')));
  return file;
}

/** Lê e valida um .qwbackup. Lança BackupError('tooLarge' | 'invalid' | 'newer'). */
function readBackup(file) {
  const stat = fs.statSync(file);
  if (stat.size > MAX_BACKUP_BYTES) throw new BackupError('tooLarge');
  let payload;
  try {
    const raw = fs.readFileSync(file);
    // Aceita também o JSON sem compressão (para quem abrir e editar à mão)
    const text = raw[0] === 0x1f && raw[1] === 0x8b
      ? zlib.gunzipSync(raw, { maxOutputLength: MAX_BACKUP_BYTES * 4 }).toString('utf8')
      : raw.toString('utf8');
    payload = JSON.parse(text);
  } catch (error) {
    throw new BackupError('invalid');
  }
  if (!isPlainObject(payload) || payload.format !== FORMAT || !isPlainObject(payload.files)) throw new BackupError('invalid');
  if (Number(payload.version) > VERSION) throw new BackupError('newer');

  // Só passam os ficheiros conhecidos e com a forma esperada
  const files = {};
  if (isPlainObject(payload.files[CONFIG_FILE])) files[CONFIG_FILE] = payload.files[CONFIG_FILE];
  Object.keys(DATA_FILES).forEach((name) => {
    if (isPlainObject(payload.files[name])) files[name] = payload.files[name];
  });
  if (!Object.keys(files).length) throw new BackupError('invalid');
  const images = {};
  Object.entries(isPlainObject(payload.images) ? payload.images : {}).forEach(([name, data]) => {
    if (IMAGE_RE.test(name) && typeof data === 'string' && /^[A-Za-z0-9+/=]+$/.test(data)) images[name] = data;
  });
  return {
    format: FORMAT,
    version: VERSION,
    createdAt: typeof payload.createdAt === 'string' ? payload.createdAt : '',
    appVersion: typeof payload.appVersion === 'string' ? payload.appVersion : '',
    auto: !!payload.auto,
    hash: typeof payload.hash === 'string' ? payload.hash : '',
    files,
    images
  };
}

/**
 * Substitui os dados do utilizador pelos da cópia. Os ficheiros que a cópia não
 * tem são apagados (a cópia é o estado completo daquele momento); as imagens só
 * são mexidas se a cópia as trouxer. Devolve a configuração restaurada (ou null).
 */
function restore({ userDataDir, payload, currentConfig = null }) {
  Object.keys(DATA_FILES).forEach((name) => {
    const target = path.join(userDataDir, name);
    if (payload.files[name]) writeAtomic(target, JSON.stringify(payload.files[name], null, 2));
    else if (fs.existsSync(target)) fs.unlinkSync(target);
  });

  const names = Object.keys(payload.images || {});
  if (names.length) {
    const imageDir = path.join(userDataDir, IMAGE_DIR);
    fs.mkdirSync(imageDir, { recursive: true });
    names.forEach((name) => writeAtomic(path.join(imageDir, name), Buffer.from(payload.images[name], 'base64')));
  }

  const stored = payload.files[CONFIG_FILE];
  if (!stored) return null;
  // A posição das janelas é deste computador; a cópia pode vir de outro
  const config = { ...stored, firstRun: false };
  if (currentConfig?.lastPosition) config.lastPosition = currentConfig.lastPosition;
  else delete config.lastPosition;
  writeAtomic(path.join(userDataDir, CONFIG_FILE), JSON.stringify(config, null, 2));
  return config;
}

// ---------- cópias automáticas ----------
function stamp(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}`;
}

/** Cópias automáticas existentes, da mais recente para a mais antiga */
function listAuto(backupDir) {
  if (!fs.existsSync(backupDir)) return [];
  return fs.readdirSync(backupDir)
    .filter((name) => name.startsWith(AUTO_PREFIX) && name.endsWith(`.${EXT}`))
    .map((name) => {
      const file = path.join(backupDir, name);
      return { file, name, time: fs.statSync(file).mtimeMs };
    })
    .sort((a, b) => b.time - a.time);
}

/**
 * Grava uma cópia automática (sem imagens) se os dados mudaram desde a última e
 * esta já tem mais de "minAgeMs". Guarda as AUTO_KEEP mais recentes.
 * Devolve { written, file?, reason? }.
 */
function autoBackup({ userDataDir, backupDir, config, appVersion = '', minAgeMs = 0, force = false, label = '' }) {
  const existing = listAuto(backupDir);
  const newest = existing[0];
  if (!force && newest && Date.now() - newest.time < minAgeMs) return { written: false, reason: 'recent' };

  const payload = collect({ userDataDir, config, includeImages: false, appVersion, auto: true });
  if (!force && newest) {
    try {
      if (readBackup(newest.file).hash === payload.hash) return { written: false, reason: 'unchanged' };
    } catch (error) { /* última cópia ilegível: grava-se outra */ }
  }
  const safeLabel = label ? `-${String(label).replace(/[^\w-]/g, '').slice(0, 30)}` : '';
  let file = path.join(backupDir, `${AUTO_PREFIX}${stamp()}${safeLabel}.${EXT}`);
  for (let n = 2; fs.existsSync(file); n += 1) file = path.join(backupDir, `${AUTO_PREFIX}${stamp()}${safeLabel}-${n}.${EXT}`);
  writeBackup(file, payload);
  listAuto(backupDir).slice(AUTO_KEEP).forEach((old) => { try { fs.unlinkSync(old.file); } catch {} });
  return { written: true, file };
}

module.exports = {
  EXT,
  FORMAT,
  AUTO_KEEP,
  BackupError,
  collect,
  summarize,
  writeBackup,
  readBackup,
  restore,
  listAuto,
  autoBackup,
  stamp
};
