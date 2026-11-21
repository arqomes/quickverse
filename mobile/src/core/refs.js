// Referências bíblicas: o texto digitado -> { bookId, chapter, verses } e de volta.
// Usa o mesmo parser e catálogo do desktop (src/shared).

import BOOKS from '../../../src/shared/data/book-catalog';
import { parseReference } from '../../../src/shared/utils/bible-parser';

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

/**
 * Todas as referências num texto livre (artigo, PDF, mensagem): "Leia Jo 3:16 e Rm 8:28; 12:1-2".
 * Uma referência sem livro a seguir a ";" ("12:1-2") continua o livro anterior.
 * Só o capítulo ("Salmos 23") conta quando o nome do livro tem 3 letras ou mais
 * (evita "os 3 discípulos" = Oseias 3).
 * Devolve [{ bookId, chapter, verses, text }] sem repetidos.
 */
export function findReferences(text) {
  const source = String(text || '').replace(/\s+/g, ' ').replace(/[–—]/g, '-');
  const found = [];
  const seen = new Set();
  const add = (parsed, raw) => {
    if (!parsed) return;
    const key = `${parsed.bookId}|${parsed.chapter}|${parsed.verses.join(',')}`;
    if (seen.has(key)) return;
    seen.add(key);
    found.push({ ...parsed, text: raw.trim() });
  };
  const pattern = /(?:(?<![\dA-Za-zÀ-ÿ])([1-3]|I{1,3})\s*\.?\s*)?(?<![\dA-Za-zÀ-ÿ])([A-Za-zÀ-ÿ]{2,}\.?(?:\s+(?:dos|de|da|do)\s+[A-Za-zÀ-ÿ]+)?)\s*(\d{1,3})(?:\s*[:.]\s*(\d{1,3}(?:\s*-\s*\d{1,3})?(?:\s*,\s*\d{1,3}(?!\s*:)(?:\s*-\s*\d{1,3})?)*))?((?:\s*;\s*\d{1,3}\s*:\s*\d{1,3}(?:\s*-\s*\d{1,3})?(?:\s*,\s*\d{1,3}(?!\s*:)(?:\s*-\s*\d{1,3})?)*)*)/g;
  let match;
  while ((match = pattern.exec(source))) {
    const [, number, name, chapter, verses, more] = match;
    const book = `${number ? `${number} ` : ''}${name.replace(/\.$/, '')}`;
    const parsed = !verses && name.replace(/\.$/, '').length < 3 ? null
      : parse(`${book} ${chapter}${verses ? `:${verses.replace(/\s+/g, '')}` : ''}`);
    // Não era referência ("de 1 Coríntios"): tentar de novo a partir do carácter seguinte
    if (!parsed) { pattern.lastIndex = match.index + 1; continue; }
    add(parsed, `${book} ${chapter}${verses ? `:${verses}` : ''}`);
    // Continuações do mesmo livro: "; 12:1-2"
    (more || '').split(';').map((part) => part.trim()).filter(Boolean).forEach((part) => {
      add(parse(`${book} ${part.replace(/\s+/g, '')}`), `${book} ${part}`);
    });
  }
  return found;
}
