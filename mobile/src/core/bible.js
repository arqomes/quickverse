// Leitura das versões (www/data/bibles, gerado por scripts/build-data.js)

import { BIBLE_VERSIONS, getVersion } from '../../../src/shared/data/bible-versions';
import { BOOKS } from './refs';

export { BIBLE_VERSIONS, getVersion };

const indexCache = new Map();   // versão -> Promise<{ books }>
const bookCache = new Map();    // "versão/livro" -> Promise<capítulos>
const BOOK_CACHE_LIMIT = 40;

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json();
}

export function versionIndex(versionId) {
  if (!indexCache.has(versionId)) {
    const promise = fetchJson(`data/bibles/${versionId}/index.json`).catch((error) => {
      indexCache.delete(versionId);
      throw error;
    });
    indexCache.set(versionId, promise);
  }
  return indexCache.get(versionId);
}

function loadBook(versionId, bookId) {
  const key = `${versionId}/${bookId}`;
  if (bookCache.has(key)) {
    const hit = bookCache.get(key);
    bookCache.delete(key);
    bookCache.set(key, hit);          // mais recente no fim
    return hit;
  }
  const promise = fetchJson(`data/bibles/${versionId}/${bookId}.json`).catch((error) => {
    bookCache.delete(key);
    throw error;
  });
  bookCache.set(key, promise);
  while (bookCache.size > BOOK_CACHE_LIMIT) bookCache.delete(bookCache.keys().next().value);
  return promise;
}

/** Livros que a versão tem: [{ id, chapters }] na ordem canónica */
export async function availableBooks(versionId) {
  const index = await versionIndex(versionId);
  return BOOKS.filter((book) => index.books[book.id]).map((book) => ({ id: book.id, chapters: index.books[book.id].length }));
}

export async function chapterCount(versionId, bookId) {
  const index = await versionIndex(versionId);
  return index.books[bookId]?.length || 0;
}

/** [{ verse, text }] do capítulo; [] se a versão não o tiver */
export async function getChapter(versionId, bookId, chapter) {
  const index = await versionIndex(versionId);
  if (!index.books[bookId]) return [];
  const chapters = await loadBook(versionId, bookId);
  return (chapters[Number(chapter) - 1] || []).map(([verse, text]) => ({ verse, text }));
}

export async function getVerses(versionId, bookId, chapter, verses) {
  const all = await getChapter(versionId, bookId, chapter);
  if (!verses || !verses.length) return all;
  const wanted = new Set(verses.map(Number));
  return all.filter((item) => wanted.has(item.verse));
}

/** Capítulo vizinho (atravessa livros); null no início/fim da Bíblia */
export async function neighbourChapter(versionId, bookId, chapter, step) {
  const books = await availableBooks(versionId);
  let i = books.findIndex((b) => b.id === bookId);
  if (i < 0) return null;
  let c = Number(chapter) + step;
  if (c >= 1 && c <= books[i].chapters) return { bookId, chapter: c };
  i += step;
  if (i < 0 || i >= books.length) return null;
  return { bookId: books[i].id, chapter: step > 0 ? 1 : books[i].chapters };
}

// ---------- pesquisa de palavras (mesma lógica do BibleLibrary do desktop) ----------

export function normalizeText(value) {
  return String(value || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

const flatCache = new Map();   // versão -> Promise<[{ bookId, chapter, verse, text, norm }]>

function loadFlat(versionId, onProgress) {
  if (!flatCache.has(versionId)) {
    const promise = (async () => {
      const books = await availableBooks(versionId);
      const flat = [];
      let done = 0;
      // poucos pedidos em paralelo: rápido sem engasgar o WebView
      const queue = [...books];
      const worker = async () => {
        while (queue.length) {
          const book = queue.shift();
          const chapters = await loadBook(versionId, book.id);
          chapters.forEach((verses, c) => verses.forEach(([verse, text]) => {
            flat.push({ bookId: book.id, chapter: c + 1, verse, text, norm: normalizeText(text) });
          }));
          done += 1;
          onProgress?.(done / books.length);
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
      const order = new Map(BOOKS.map((b) => [b.id, b.order]));
      flat.sort((a, b) => (order.get(a.bookId) - order.get(b.bookId)) || (a.chapter - b.chapter) || (a.verse - b.verse));
      return flat;
    })().catch((error) => {
      flatCache.delete(versionId);
      throw error;
    });
    flatCache.set(versionId, promise);
  }
  return flatCache.get(versionId);
}

/**
 * mode: 'all' | 'any' | 'phrase'; scope: 'all' | 'ot' | 'nt'
 * Devolve { total, results (até limit), terms, byBook }
 */
export async function search(versionId, { query, mode = 'all', scope = 'all', limit = 300 } = {}, onProgress) {
  const normalized = normalizeText(query).replace(/\s+/g, ' ').trim();
  if (normalized.length < 2) return { total: 0, results: [], terms: [], byBook: {} };
  const flat = await loadFlat(versionId, onProgress);
  // "graça e paz": o "e" casaria com quase tudo; palavras de 1-2 letras só contam na expressão exata
  const words = normalized.split(' ').filter(Boolean);
  const longWords = words.filter((w) => w.length > 2);
  const terms = mode === 'phrase' ? [normalized] : (longWords.length ? longWords : words);
  const testament = new Map(BOOKS.map((b) => [b.id, b.testament]));
  const inScope = (bookId) => scope === 'all' || (scope === 'ot' ? testament.get(bookId) === 'AT' : testament.get(bookId) !== 'AT');
  const results = [];
  const byBook = {};
  let total = 0;
  for (const item of flat) {
    if (!inScope(item.bookId)) continue;
    const ok = mode === 'any' ? terms.some((t) => item.norm.includes(t)) : terms.every((t) => item.norm.includes(t));
    if (!ok) continue;
    total += 1;
    byBook[item.bookId] = (byBook[item.bookId] || 0) + 1;
    if (results.length < limit) results.push(item);
  }
  return { total, results, terms, byBook };
}
