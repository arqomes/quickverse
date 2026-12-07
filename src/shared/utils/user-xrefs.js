// src/shared/utils/user-xrefs.js - Referências cruzadas do próprio utilizador
//
// Usado pelo QuickWord (desktop) e pelo app Android, com o mesmo formato, para que
// as cópias de segurança e uma futura sincronização sirvam aos dois:
//   { "livro|capítulo|versículo": [{ id, bookId, chapter, verse, endChapter, endVerse, at }] }
// O versículo de origem é a chave; cada item é a passagem de destino.

const MAX_PER_VERSE = 60;
const MAX_INPUT = 20;

const key = (bookId, chapter, verse) => `${bookId}|${Number(chapter)}|${Number(verse)}`;
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const sameTarget = (a, b) => a.bookId === b.bookId && a.chapter === b.chapter && a.verse === b.verse
  && a.endChapter === b.endChapter && a.endVerse === b.endVerse;

/**
 * "Rm 5:8; Is 53:5-6, Sl 23" -> passagens. parseOne(texto) devolve
 * { bookId, chapter, segments: [{ start, end }] } ou null (cada plataforma usa o seu parser).
 * Um capítulo sem versículos vem com verse = null: quem chama completa com o último versículo.
 */
function parseList(text, parseOne) {
  const items = [];
  const invalid = [];
  // ";" e quebras de linha separam sempre; a vírgula só quando vem a seguir um livro ("Rm 5:8, Jo 3:16")
  const parts = String(text || '')
    .split(/[;\n]+|,(?=\s*(?:[1-3]\s*)?\p{L})/u)
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, MAX_INPUT);
  parts.forEach((part) => {
    const parsed = parseOne(part);
    if (!parsed?.bookId || !(Number(parsed.chapter) > 0)) { invalid.push(part); return; }
    const chapter = Number(parsed.chapter);
    const segments = (parsed.segments || []).filter((s) => Number(s.start) > 0);
    if (!segments.length) {
      items.push({ bookId: parsed.bookId, chapter, verse: null, endChapter: chapter, endVerse: null });
      return;
    }
    segments.forEach((s) => {
      const start = Number(s.start);
      const end = Math.max(start, Number(s.end || start));
      items.push({ bookId: parsed.bookId, chapter, verse: start, endChapter: chapter, endVerse: end });
    });
  });
  return { items, invalid };
}

/** Acrescenta passagens a um versículo; as repetidas ficam de fora. Devolve quantas entraram. */
function add(data, bookId, chapter, verse, items) {
  const k = key(bookId, chapter, verse);
  const list = Array.isArray(data[k]) ? data[k] : [];
  const at = new Date().toISOString();
  let added = 0;
  items.forEach((raw) => {
    const item = clean({ ...raw, id: newId(), at });
    if (!item || list.length >= MAX_PER_VERSE || list.some((x) => sameTarget(x, item))) return;
    if (item.bookId === bookId && item.chapter === Number(chapter) && item.verse === Number(verse) && item.endVerse === item.verse) return;
    list.push(item);
    added += 1;
  });
  if (list.length) data[k] = list;
  return added;
}

function remove(data, bookId, chapter, verse, id) {
  const k = key(bookId, chapter, verse);
  const list = (Array.isArray(data[k]) ? data[k] : []).filter((x) => x.id !== id);
  if (list.length) data[k] = list;
  else delete data[k];
}

/** { versículo: [passagens] } de um capítulo, com user: true */
function ofChapter(data, bookId, chapter) {
  const prefix = `${bookId}|${Number(chapter)}|`;
  const out = {};
  Object.entries(data || {}).forEach(([k, list]) => {
    if (!k.startsWith(prefix) || !Array.isArray(list) || !list.length) return;
    out[Number(k.slice(prefix.length))] = list.map((x) => ({ ...x, user: true }));
  });
  return out;
}

function clean(raw) {
  const chapter = Number(raw?.chapter);
  const verse = Number(raw?.verse);
  if (typeof raw?.bookId !== 'string' || !(chapter > 0) || !(verse > 0)) return null;
  const endChapter = Number(raw.endChapter) >= chapter ? Number(raw.endChapter) : chapter;
  const endVerse = Number(raw.endVerse) > 0 && (endChapter > chapter || Number(raw.endVerse) >= verse) ? Number(raw.endVerse) : verse;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 40) : newId(),
    bookId: raw.bookId.slice(0, 40),
    chapter,
    verse,
    endChapter,
    endVerse,
    at: typeof raw.at === 'string' ? raw.at : new Date().toISOString()
  };
}

/** Junta dados vindos de uma cópia ou de outro aparelho, sem duplicar (por id e por destino) */
function merge(target, incoming) {
  let count = 0;
  Object.entries(incoming && typeof incoming === 'object' ? incoming : {}).forEach(([k, list]) => {
    if (!/^[^|]+\|\d+\|\d+$/.test(k) || !Array.isArray(list)) return;
    const current = Array.isArray(target[k]) ? target[k] : [];
    list.map(clean).filter(Boolean).forEach((item) => {
      if (current.length >= MAX_PER_VERSE || current.some((x) => x.id === item.id || sameTarget(x, item))) return;
      current.push(item);
      count += 1;
    });
    if (current.length) target[k] = current;
  });
  return count;
}

/** As referências de "list" (p. ex. as do OpenBible) que o utilizador ainda não tem em "own" */
function withoutOwn(list, own) {
  const same = (a, b) => a.bookId === b.bookId && Number(a.chapter) === Number(b.chapter) && Number(a.verse) === Number(b.verse)
    && Number(a.endVerse || a.verse) === Number(b.endVerse || b.verse);
  return (list || []).filter((x) => !(own || []).some((u) => same(u, x)));
}

module.exports = { key, parseList, add, remove, ofChapter, merge, clean, withoutOwn, MAX_PER_VERSE };
