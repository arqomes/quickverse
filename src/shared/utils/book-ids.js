// src/shared/utils/book-ids.js - Nome do livro numa base bíblica -> id do catálogo
//
// Usado pelo BibleLibrary (desktop) e pelo build de dados do app mobile, para que
// os dois reconheçam os livros da mesma forma. Sem dependências de Node/Electron.

const BOOKS = require('../data/book-catalog');

function normalizeText(value) {
  return (value || '')
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

function normalizeKey(value) {
  return normalizeText(value).replace(/[^a-z0-9]/g, '');
}

const EXACT_BOOK_KEYS = new Map();
BOOKS.forEach((book) => {
  [book.pt, book.en, book.es, ...(book.db || [])].forEach((name) => {
    const key = normalizeKey(name);
    if (key && !EXACT_BOOK_KEYS.has(key)) EXACT_BOOK_KEYS.set(key, book.id);
  });
});

function bookIdFromDbName(name) {
  const key = normalizeKey(name);
  if (EXACT_BOOK_KEYS.has(key)) return EXACT_BOOK_KEYS.get(key);
  // Nomes longos como "Atos dos Apóstolos": o nome do catálogo é o início
  let best = null;
  BOOKS.forEach((book) => {
    const base = normalizeKey(book.pt);
    if (base.length >= 4 && key.startsWith(base) && (!best || base.length > best.length)) {
      best = { id: book.id, length: base.length };
    }
  });
  return best ? best.id : null;
}

module.exports = { normalizeText, normalizeKey, bookIdFromDbName };
