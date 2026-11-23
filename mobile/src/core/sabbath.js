// Escola Sabatina: lições da API pública da Adventech (a mesma do desktop, sabbath-service.js).
// Cada resposta fica guardada no aparelho (Directory.Library, que o sistema não apaga para
// libertar espaço) para reler a lição sem internet. Ao abrir uma lição, todos os dias dela
// são guardados em segundo plano, não só o dia que se leu.

import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';

export const API_BASE = 'https://sabbath-school.adventech.io/api/v2/';
export const LANGUAGES = [['pt', 'Português'], ['en', 'English'], ['es', 'Español']];
const ID_RE = /^[\w-]{1,40}$/;
const TIMEOUT_MS = 15000;
// Com cópia guardada espera-se pouco pela rede: uma conexão fraca não atrasa a lição
const CACHED_TIMEOUT_MS = 4000;

const str = (value, max = 4000) => (typeof value === 'string' ? value.slice(0, max) : '');
const lang = (value) => (LANGUAGES.some(([id]) => id === value) ? value : 'pt');
const id = (value) => {
  if (typeof value !== 'string' || !ID_RE.test(value)) throw new Error('id inválido');
  return value;
};
const color = (value) => (/^#[0-9a-f]{6}$/i.test(value || '') ? value : '');

async function readFrom(directory, relative) {
  try {
    const result = await Filesystem.readFile({ path: `sabbath/${relative}`, directory, encoding: Encoding.UTF8 });
    return JSON.parse(typeof result.data === 'string' ? result.data : await result.data.text());
  } catch (error) {
    return null;
  }
}

/** Cópia guardada; as versões anteriores do app guardavam em Directory.Cache */
async function readCache(relative) {
  return await readFrom(Directory.Library, relative) || readFrom(Directory.Cache, relative);
}

async function writeCache(relative, data) {
  try {
    await Filesystem.writeFile({ path: `sabbath/${relative}`, data: JSON.stringify(data), directory: Directory.Library, encoding: Encoding.UTF8, recursive: true });
  } catch (error) {
    // a cache é opcional
  }
}

/** JSON da API; sem rede, devolve a cópia em cache (ou lança o erro) */
async function getJson(relative, { preferCache = false } = {}) {
  const cached = await readCache(relative);
  if (cached && (preferCache || navigator.onLine === false)) return cached;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cached ? CACHED_TIMEOUT_MS : TIMEOUT_MS);
  try {
    const response = await fetch(API_BASE + relative, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    await writeCache(relative, data);
    return data;
  } catch (error) {
    if (cached) return cached;
    throw error;
  } finally {
    clearTimeout(timer);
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
      try { await getJson(`${base}/days/${day.id}/read/index.json`, { preferCache: true }); } catch (error) { break; }
    }
  })().finally(() => prefetching.delete(base));
}

export async function quarterlies(language) {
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
    color: color(q.color_primary),
    cover: str(q.cover, 300)
  })).filter((q) => ID_RE.test(q.id));
}

export async function quarterly(language, quarterlyId) {
  const data = await getJson(`${lang(language)}/quarterlies/${id(quarterlyId)}/index.json`);
  const q = data?.quarterly || {};
  return {
    id: str(q.id, 40),
    title: str(q.title, 200),
    description: str(q.description, 2000),
    introduction: str(q.introduction, 40000),
    humanDate: str(q.human_date, 80),
    color: color(q.color_primary),
    cover: str(q.cover, 300),
    lessons: (Array.isArray(data?.lessons) ? data.lessons : []).map((l) => ({
      id: str(l.id, 40),
      title: str(l.title, 200),
      startDate: str(l.start_date, 10),
      endDate: str(l.end_date, 10),
      pdfOnly: !!l.pdfOnly
    })).filter((l) => ID_RE.test(l.id))
  };
}

export async function lesson(language, quarterlyId, lessonId) {
  const base = `${lang(language)}/quarterlies/${id(quarterlyId)}/lessons/${id(lessonId)}`;
  const data = await getJson(`${base}/index.json`);
  const days = (Array.isArray(data?.days) ? data.days : []).map((d) => ({
    id: str(d.id, 40),
    title: str(d.title, 200),
    date: str(d.date, 10)
  })).filter((d) => ID_RE.test(d.id));
  prefetchDays(base, days);
  return {
    id: lessonId,
    title: str(data?.lesson?.title, 200),
    startDate: str(data?.lesson?.start_date, 10),
    endDate: str(data?.lesson?.end_date, 10),
    days
  };
}

/** Texto de um dia (HTML, limpo na interface) e os versículos citados nas versões da lição */
export async function read(language, quarterlyId, lessonId, dayId) {
  const data = await getJson(`${lang(language)}/quarterlies/${id(quarterlyId)}/lessons/${id(lessonId)}/days/${id(dayId)}/read/index.json`, { preferCache: true });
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
}

// Datas da API: "dd/mm/aaaa"
export function parseDate(text) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text || '');
  return m ? Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])) : NaN;
}
export function todayUTC() {
  const now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}
export const contains = (start, end, day = todayUTC()) => parseDate(start) <= day && day <= parseDate(end);

export function isCover(url) {
  return typeof url === 'string' && url.startsWith(API_BASE) && /\.(png|jpe?g|webp)$/i.test(url);
}
