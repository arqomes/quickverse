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
 * Só o capítulo ("Salmos 23", "Sl 23") não conta com palavras comuns de duas letras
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
  const pattern = new RegExp(REFERENCE, 'g');
  // "16a", "16b-17a" -> só os números
  const clean = (verses) => verses.replace(/[a-c]/g, '').replace(/\s+/g, '');
  let match;
  while ((match = pattern.exec(source))) {
    const [, digit, roman, word, name, chapter, verses, more] = match;
    const ordinal = digit || (roman ? String(roman.length) : '') || (word ? ORDINAL_WORDS[word.toLowerCase().slice(0, 4)] : '');
    const book = `${ordinal ? `${ordinal} ` : ''}${name}`;
    // Só o capítulo ("Salmos 23", "Sl 23", "3Jo 4"): não com palavras comuns de duas letras
    const chapterOnly = name.length >= 3 || ordinal || (/^[A-ZÀ-Ý]/.test(name) && !COMMON_WORDS.has(name.toLowerCase()));
    const rest = `${chapter}${verses ? `:${clean(verses)}` : ''}`;
    // "Atos dos Apóstolos 2:38": se o nome composto não for um livro, vale a primeira palavra
    const first = `${ordinal ? `${ordinal} ` : ''}${name.split(' ')[0]}`;
    let used = book;
    let parsed = !verses && !chapterOnly ? null : parse(`${book} ${rest}`);
    if (!parsed && (verses || chapterOnly) && name.includes(' ')) { used = first; parsed = parse(`${first} ${rest}`); }
    // Não era referência ("de 1 Coríntios", "capítulo 2 Mateus"): tentar de novo a partir do carácter seguinte
    if (!parsed) { pattern.lastIndex = match.index + 1; continue; }
    add(parsed, `${book} ${chapter}${verses ? `:${verses}` : ''}`);
    // Continuações do mesmo livro: "; 12:1-2" ou ", 4:1"
    (more || '').split(/\s*[;,]\s*(?=\d{1,3}\s*[:.]\s*\d)/).map((part) => part.trim()).filter(Boolean).forEach((part) => {
      add(parse(`${used} ${clean(part).replace('.', ':')}`), `${used} ${part}`);
    });
  }
  // Como no desktop (Ctrl+Alt+A): um texto curto que é só a referência vai inteiro ao parser,
  // para valer tudo o que ele aceita mesmo que a procura acima não o tenha apanhado
  if (!found.length && source.length <= 40) {
    const whole = source.trim().match(/^(.*?[A-Za-zÀ-ÿ]\.?)\s*\d[\d\s:.,;-]*$/);
    if (whole && !COMMON_WORDS.has(whole[1].toLowerCase())) add(parse(source.trim()), source);
  }
  return found;
}

// --- Como uma referência aparece num texto livre ---
// O número do livro pode vir colado ("2Co 13:13", "1Jo 1:9"), separado ("2 Co"), como ordinal
// ("2ª Coríntios", "1º Reis"), em romano separado ("II Co"; colado, "IICo", é o próprio nome)
// ou por extenso ("Segunda Coríntios"). Entre capítulo e versículo: ":", "." ou "," ("Jo 3,16").
const L = 'A-Za-zÀ-ÿ';
const NUMBER = `(?:([1-3])\\s*(?:[ºª°]|[ao](?=[\\s.]))?\\.?\\s*|(I{1,3})(?:\\s*\\.\\s*|\\s+)|((?:[Pp]rimeir|[Ss]egund|[Tt]erceir)[ao]|First|Second|Third)\\s+)`;
const NAME = `([${L}]{2,}(?:\\s+(?:dos|das|de|da|do|of)\\s+[${L}]+)?)`;
const VERSE = '\\d{1,3}(?!\\d)[a-c]?';
// "16", "16-18", "16,18,20-22" — mas não o capítulo ("16, 4:1") nem o livro seguinte ("8, 2Tm 3:16")
const VERSES = `${VERSE}(?:\\s*-\\s*${VERSE})?(?:\\s*,\\s*(?!\\d{1,3}\\s*:|\\d{1,3}\\.\\d|\\d\\s*[${L}]{2,}\\.?\\s*\\d)${VERSE}(?:\\s*-\\s*${VERSE})?)*`;
const REFERENCE = `(?<![\\d${L}])${NUMBER}?${NAME}\\.?\\s*(\\d{1,3})(?!\\d)(?:(?:\\s*:\\s*|[.,])(${VERSES}))?((?:\\s*(?:;\\s*\\d{1,3}\\s*[:.]|,\\s*\\d{1,3}\\s*:)\\s*${VERSES})*)`;
const ORDINAL_WORDS = { prim: '1', segu: '2', terc: '3', firs: '1', seco: '2', thir: '3' };
// Abreviaturas de livros que também são palavras comuns: sozinhas com um número não contam
const COMMON_WORDS = new Set(['os', 'na', 'no', 'se', 'as', 'ao', 'em', 'et']);
