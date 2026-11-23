// src/modules/quickword/sabbath-service.js - Escola Sabatina (processo principal)
//
// Lê as lições da API pública da Adventech (sabbath-school.adventech.io/api/v2).
// Cada resposta fica guardada em userData/sabbath-cache para se poder estudar sem
// internet a lição já aberta: ao abrir uma lição, todos os dias dela são guardados
// em segundo plano, não só o dia que se leu. As capas vêm como data: URL, porque a
// janela só carrega imagens locais (Content-Security-Policy).

const { ipcMain, app, net } = require('electron');
const fs = require('fs');
const path = require('path');

const API_BASE = 'https://sabbath-school.adventech.io/api/v2/';
const LANGUAGES = ['pt', 'en', 'es'];
const ID_RE = /^[\w-]{1,40}$/;
const TIMEOUT_MS = 15000;
// Com cópia guardada espera-se pouco pela rede: uma ligação fraca não atrasa a lição
const CACHED_TIMEOUT_MS = 4000;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

function cacheDir() {
  return path.join(app.getPath('userData'), 'sabbath-cache');
}

function cacheFile(relative) {
  // relative já foi validado: só letras, números, "-", "_" e "/"
  return path.join(cacheDir(), ...relative.split('/'));
}

async function fetchWithTimeout(url, timeout = TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await net.fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response;
  } finally {
    clearTimeout(timer);
  }
}

/** JSON da API; em caso de falha devolve a cópia em cache (ou lança o erro) */
async function getJson(relative, { preferCache = false } = {}) {
  const file = cacheFile(relative);
  const readCache = () => {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
  };
  const cached = readCache();
  // Conteúdo das lições não muda: usar a cache primeiro poupa a rede
  if (cached && preferCache) return cached;
  if (cached && typeof net.isOnline === 'function' && !net.isOnline()) return cached;
  try {
    const response = await fetchWithTimeout(API_BASE + relative, cached ? CACHED_TIMEOUT_MS : TIMEOUT_MS);
    const data = await response.json();
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(data));
    } catch (error) { /* cache é opcional */ }
    return data;
  } catch (error) {
    if (cached) return cached;
    throw error;
  }
}

// Guarda todos os dias de uma lição aberta, para a ler depois sem internet
const prefetching = new Set();
function prefetchDays(base, days) {
  if (prefetching.has(base)) return;
  prefetching.add(base);
  (async () => {
    for (const day of days) {
      // Sem rede, para aqui; volta a tentar quando a lição for aberta de novo
      try { await getJson(`${base}/days/${day.id}/read/index.json`, { preferCache: true }); } catch { break; }
    }
  })().finally(() => prefetching.delete(base));
}

const lang = (value) => (LANGUAGES.includes(value) ? value : 'pt');
const id = (value) => {
  if (typeof value !== 'string' || !ID_RE.test(value)) throw new Error('id inválido');
  return value;
};
const str = (value, max = 4000) => (typeof value === 'string' ? value.slice(0, max) : '');

// ---------- capas (data: URL) ----------
const imageMemo = new Map();
async function getImage(url) {
  if (typeof url !== 'string' || !url.startsWith(API_BASE) || !/\.(png|jpe?g|webp)$/i.test(url)) return null;
  if (imageMemo.has(url)) return imageMemo.get(url);
  const relative = `images-cache/${url.slice(API_BASE.length).replace(/[^\w.-]+/g, '_')}`;
  const file = cacheFile(relative);
  const type = /\.png$/i.test(url) ? 'image/png' : /\.webp$/i.test(url) ? 'image/webp' : 'image/jpeg';
  let buffer = null;
  try { buffer = fs.readFileSync(file); } catch { /* ainda não está em cache */ }
  if (!buffer) {
    try {
      const response = await fetchWithTimeout(url);
      buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length > MAX_IMAGE_BYTES) return null;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, buffer);
    } catch {
      return null;
    }
  }
  const dataUrl = `data:${type};base64,${buffer.toString('base64')}`;
  imageMemo.set(url, dataUrl);
  return dataUrl;
}

function register() {
  // Trimestrais de um idioma (Adultos, Jovens, edições locais...)
  ipcMain.handle('ss-quarterlies', async (_event, language) => {
    const list = await getJson(`${lang(language)}/quarterlies/index.json`);
    return (Array.isArray(list) ? list : []).map((q) => ({
      id: str(q.id, 40),
      title: str(q.title, 200),
      description: str(q.description, 2000),
      humanDate: str(q.human_date, 80),
      startDate: str(q.start_date, 10),
      endDate: str(q.end_date, 10),
      group: str(q.quarterly_group?.name, 80),
      groupOrder: Number(q.quarterly_group?.order) || 0,
      color: /^#[0-9a-f]{6}$/i.test(q.color_primary || '') ? q.color_primary : '',
      cover: str(q.cover, 300)
    })).filter((q) => ID_RE.test(q.id));
  });

  ipcMain.handle('ss-quarterly', async (_event, { language, quarterly }) => {
    const data = await getJson(`${lang(language)}/quarterlies/${id(quarterly)}/index.json`);
    const q = data?.quarterly || {};
    return {
      id: str(q.id, 40),
      title: str(q.title, 200),
      description: str(q.description, 2000),
      introduction: str(q.introduction, 40000),
      humanDate: str(q.human_date, 80),
      color: /^#[0-9a-f]{6}$/i.test(q.color_primary || '') ? q.color_primary : '',
      cover: str(q.cover, 300),
      credits: (Array.isArray(q.credits) ? q.credits : []).slice(0, 30).map((c) => ({ name: str(c.name, 80), value: str(c.value, 300) })),
      lessons: (Array.isArray(data?.lessons) ? data.lessons : []).map((l) => ({
        id: str(l.id, 40),
        title: str(l.title, 200),
        startDate: str(l.start_date, 10),
        endDate: str(l.end_date, 10),
        pdfOnly: !!l.pdfOnly,
        cover: str(l.cover, 300)
      })).filter((l) => ID_RE.test(l.id))
    };
  });

  ipcMain.handle('ss-lesson', async (_event, { language, quarterly, lesson }) => {
    const base = `${lang(language)}/quarterlies/${id(quarterly)}/lessons/${id(lesson)}`;
    const data = await getJson(`${base}/index.json`);
    const days = (Array.isArray(data?.days) ? data.days : []).map((d) => ({
      id: str(d.id, 40),
      title: str(d.title, 200),
      date: str(d.date, 10)
    })).filter((d) => ID_RE.test(d.id));
    prefetchDays(base, days);
    return {
      title: str(data?.lesson?.title, 200),
      startDate: str(data?.lesson?.start_date, 10),
      endDate: str(data?.lesson?.end_date, 10),
      days
    };
  });

  // Texto de um dia: HTML (limpo na janela) e os versículos citados nas versões da lição
  ipcMain.handle('ss-read', async (_event, { language, quarterly, lesson, day }) => {
    const data = await getJson(`${lang(language)}/quarterlies/${id(quarterly)}/lessons/${id(lesson)}/days/${id(day)}/read/index.json`, { preferCache: true });
    return {
      title: str(data?.title, 200),
      date: str(data?.date, 10),
      content: str(data?.content, 400000),
      bible: (Array.isArray(data?.bible) ? data.bible : []).slice(0, 6).map((b) => {
        const verses = {};
        Object.entries(b?.verses || {}).slice(0, 400).forEach(([key, html]) => { verses[str(key, 200)] = str(html, 40000); });
        return { name: str(b?.name, 40), verses };
      })
    };
  });

  ipcMain.handle('ss-image', (_event, url) => getImage(url));
}

module.exports = { register };
