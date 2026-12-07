// Referências bíblicas: o texto digitado -> { bookId, chapter, verses } e de volta.
// Usa o mesmo parser e catálogo do desktop (src/shared).

import BOOKS from '../../../src/shared/data/book-catalog';
import { parseReference } from '../../../src/shared/utils/bible-parser';
import RefScan from '../../../src/shared/utils/ref-scan';

export { BOOKS };
export const BOOK_BY_ID = new Map(BOOKS.map((book) => [book.id, book]));
const BOOK_BY_PT = new Map(BOOKS.map((book) => [book.pt, book]));

export function bookName(bookId) {
  return BOOK_BY_ID.get(bookId)?.pt || bookId;
}

export function bookAbbr(bookId) {
  const book = BOOK_BY_ID.get(bookId);
  if (!book) return bookId;
  const abbr = book.abbr?.[0] || book.pt.slice(0, 3);
  return abbr.charAt(0).toUpperCase() + abbr.slice(1);
}

/**
 * No celular é comum digitar "jo 3 16" (sem dois-pontos). O parser leria
 * capítulo 316, por isso o espaço entre dois números vira ":".
 */
function normalizeInput(text) {
  let value = String(text || '').trim().replace(/\s+/g, ' ');
  value = value.replace(/^(.*\D)\s*(\d{1,3})\s+(\d{1,3})(\s*[-–]\s*\d{1,3})?$/, (_, book, ch, v, rest) => `${book.trim()} ${ch}:${v}${(rest || '').replace(/\s/g, '').replace('–', '-')}`);
  value = value.replace(/(\d)\.(\d)/g, '$1:$2');
  return value;
}

/** Texto -> { bookId, chapter, verses: [] (vazio = capítulo inteiro), segments } ou null */
export function parse(text) {
  const parsed = parseReference(normalizeInput(text));
  if (!parsed || !parsed.book || !parsed.chapter) return null;
  const book = BOOK_BY_PT.get(parsed.book);
  if (!book) return null;
  const segments = (parsed.segments || []).map((s) => ({ start: Number(s.start), end: Number(s.end || s.start) }))
    .filter((s) => s.start > 0 && s.end >= s.start && s.end - s.start < 200);
  const verses = [];
  segments.forEach((s) => { for (let v = s.start; v <= s.end; v += 1) verses.push(v); });
  return { bookId: book.id, chapter: Number(parsed.chapter), verses, segments };
}

/** [16,17,18,20] -> "16-18,20" */
export function compactVerses(verses) {
  const sorted = [...new Set(verses.map(Number))].sort((a, b) => a - b);
  const parts = [];
  let start = null;
  let prev = null;
  sorted.forEach((v) => {
    if (start === null) { start = v; prev = v; return; }
    if (v === prev + 1) { prev = v; return; }
    parts.push(start === prev ? `${start}` : `${start}-${prev}`);
    start = v; prev = v;
  });
  if (start !== null) parts.push(start === prev ? `${start}` : `${start}-${prev}`);
  return parts.join(',');
}

/** Rótulo no mesmo formato do desktop: "João 3:16-18" */
export function label(bookId, chapter, verses = []) {
  const range = verses.length ? `:${compactVerses(verses)}` : '';
  return `${bookName(bookId)} ${chapter}${range}`;
}

// Referências dentro de um texto livre (o mesmo código do leitor de documentos do desktop)
const scanner = RefScan.create(parse);

/**
 * Todas as referências num texto livre (artigo, PDF, mensagem): "Leia Jo 3:16 e Rm 8:28; 12:1-2".
 * Devolve [{ bookId, chapter, verses, text }] sem repetidos.
 */
export const findReferences = (text) => scanner.findReferences(text);

/** O texto em pedaços para mostrar com ligações: [{ text }, { text, ref }, …] */
export const linkReferences = (text) => scanner.linkReferences(text);
