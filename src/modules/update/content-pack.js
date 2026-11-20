// src/modules/update/content-pack.js - Conteúdo que se atualiza sem reinstalar
//
// Os comentários vêm dentro do app (src/shared/data/quickword-commentaries.json), mas
// uma versão mais nova pode ser descarregada para userData/content. Usa-se sempre a
// mais recente das duas (campo "version", uma data ISO). Assim, publicar comentários
// novos não obriga a gerar nem a descarregar um instalador.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { app } = require('electron');

const BUNDLED = require('../../shared/data/quickword-commentaries.json');
const FILE_NAME = 'quickword-commentaries.json';
const MAX_BYTES = 40 * 1024 * 1024;

let active = null;        // { data, version, source: 'bundled' | 'downloaded' }
const listeners = new Set();

function contentDir() {
  return path.join(app.getPath('userData'), 'content');
}

function downloadedPath() {
  return path.join(contentDir(), FILE_NAME);
}

function versionOf(data) {
  return typeof data?.version === 'string' ? data.version : '';
}

/** Estrutura mínima esperada: { commentaries: [{ book, chapters: { n: { verses: {...} } } }] } */
function isValid(data) {
  if (!data || !Array.isArray(data.commentaries)) return false;
  return data.commentaries.every((item) => (
    item && typeof item.book === 'string' && item.chapters && typeof item.chapters === 'object'
    && Object.values(item.chapters).every((chapter) => (
      chapter && chapter.verses && typeof chapter.verses === 'object'
      && Object.values(chapter.verses).every((text) => typeof text === 'string')
    ))
  ));
}

function readDownloaded() {
  try {
    const file = downloadedPath();
    if (!fs.existsSync(file)) return null;
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return isValid(data) ? data : null;
  } catch (error) {
    console.error('[CONTEÚDO] Comentários descarregados ilegíveis:', error.message);
    return null;
  }
}

function load() {
  const downloaded = readDownloaded();
  if (downloaded && versionOf(downloaded) > versionOf(BUNDLED)) {
    active = { data: downloaded, version: versionOf(downloaded), source: 'downloaded' };
  } else {
    active = { data: BUNDLED, version: versionOf(BUNDLED), source: 'bundled' };
  }
  return active;
}

/** Comentários em uso (os do app ou os descarregados, os mais recentes) */
function commentaries() {
  return (active || load()).data;
}

function info() {
  const current = active || load();
  const books = (current.data.commentaries || []).map((item) => item.book);
  return { version: current.version, source: current.source, books };
}

/** Avisa quem tem índices montados sobre os comentários (o serviço do QuickWord) */
function onChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Instala um pacote de comentários já descarregado (Buffer).
 * Confere o tamanho, o SHA-256 anunciado e a estrutura antes de gravar.
 */
function install(buffer, { sha256 } = {}) {
  if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_BYTES) {
    throw new Error('tamanho inválido');
  }
  const digest = crypto.createHash('sha256').update(buffer).digest('hex');
  if (!sha256 || digest !== String(sha256).toLowerCase()) {
    throw new Error('o ficheiro descarregado não confere (SHA-256)');
  }
  const data = JSON.parse(buffer.toString('utf8'));
  if (!isValid(data) || !versionOf(data)) throw new Error('formato inválido');

  fs.mkdirSync(contentDir(), { recursive: true });
  const target = downloadedPath();
  const temp = `${target}.part`;
  fs.writeFileSync(temp, buffer);
  fs.renameSync(temp, target);

  load();
  listeners.forEach((listener) => {
    try { listener(info()); } catch (error) { console.error('[CONTEÚDO]', error); }
  });
  return info();
}

module.exports = { commentaries, info, install, onChange, isValid, MAX_BYTES, FILE_NAME };
