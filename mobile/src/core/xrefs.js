// Referências cruzadas (OpenBible.info, CC BY; baseadas no Treasury of Scripture Knowledge),
// as mesmas do QuickWord do desktop. Um ficheiro por livro em data/xrefs/<livro>.json.

import { BOOKS, bookName } from './refs';
import { ABBREVIATIONS } from '../../../src/shared/data/book-abbreviations';

export const XREF_ATTRIBUTION = 'Referências cruzadas: OpenBible.info (CC BY), baseadas no Treasury of Scripture Knowledge.';

const BY_ORDER = new Map(BOOKS.map((book, index) => [index + 1, book.id]));
// As mesmas abreviaturas curtas do desktop (Gn, 1Jo, Ap…)
const SHORT = new Map(BOOKS.map((book, index) => [book.id, ABBREVIATIONS.pt?.[index] || book.pt.slice(0, 3)]));
const cache = new Map();

function loadBook(bookId) {
  if (!cache.has(bookId)) {
    cache.set(bookId, fetch(`data/xrefs/${bookId}.json`)
      .then((response) => (response.ok ? response.json() : {}))
      .catch(() => ({})));
    // Só os últimos livros ficam em memória
    if (cache.size > 12) cache.delete(cache.keys().next().value);
  }
  return cache.get(bookId);
}

/** { versículo: [{ bookId, chapter, verse, endChapter, endVerse }] } do capítulo, pela relevância */
export async function chapterXrefs(bookId, chapter) {
  const book = await loadBook(bookId);
  const raw = (String(chapter) !== 's' && book[String(chapter)]) || {};
  const out = {};
  Object.entries(raw).forEach(([verse, list]) => {
    out[verse] = list.map(([to, c, v, endChapter, endVerse]) => ({
      bookId: BY_ORDER.get(to), chapter: c, verse: v, endChapter: endChapter || c, endVerse: endVerse || v
    })).filter((x) => x.bookId);
  });
  return out;
}

/** "Rm 5:8", "1Jo 4:9-10", "Is 9:6-7:1" (long = nome completo) */
export function xrefLabel(x, long = false) {
  const name = long ? bookName(x.bookId) : SHORT.get(x.bookId);
  let end = '';
  if (x.endChapter !== x.chapter) end = `-${x.endChapter}:${x.endVerse}`;
  else if (x.endVerse !== x.verse) end = `-${x.endVerse}`;
  return `${name} ${x.chapter}:${x.verse}${end}`;
}

/** Versículos da referência dentro do mesmo capítulo (as que mudam de capítulo mostram só o início) */
export function xrefVerses(x) {
  if (x.endChapter !== x.chapter) return [x.verse];
  const list = [];
  for (let v = x.verse; v <= Math.min(x.endVerse, x.verse + 30); v += 1) list.push(v);
  return list;
}

/** { versículo: pontuação } do capítulo: quanto o versículo é citado no resto da Bíblia (devocional) */
export async function verseScores(bookId, chapter) {
  const book = await loadBook(bookId);
  return book.s?.[String(chapter)] || {};
}
