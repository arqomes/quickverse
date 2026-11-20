// src/database/bible-library.js - Leitura simultânea de várias versões (QuickWord)
//
// O QuickVerse trabalha com uma versão ativa de cada vez (DatabaseManager).
// O QuickWord precisa de várias ao mesmo tempo (comparação, pesquisa), por isso
// cada versão é carregada uma vez para memória e indexada por livro/capítulo.
// Uma Bíblia completa ocupa poucos MB, e assim a leitura e a pesquisa ficam
// instantâneas e sem depender do nome exato do livro em cada base.

const sqlite3 = require('sqlite3');
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const DatabaseManager = require('./db-manager');
const BOOKS = require('../shared/data/book-catalog');
const { getVersion } = require('../shared/data/bible-versions');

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

// Nome do livro na base -> id do catálogo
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

function openReadOnly(file) {
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(file, sqlite3.OPEN_READONLY, (err) => (err ? reject(err) : resolve(db)));
  });
}

function all(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
  });
}

function closeDb(db) {
  return new Promise((resolve) => db.close(() => resolve()));
}

function getSourceCandidates(filename) {
  if (!app.isPackaged) {
    return [path.join(app.getAppPath(), 'database', filename)];
  }
  return [
    path.join(process.resourcesPath, 'bibles', filename),
    path.join(process.resourcesPath, filename)
  ];
}

class BibleLibrary {
  constructor() {
    this.cache = new Map();   // id -> Promise<LoadedVersion>
  }

  /**
   * Caminho de um ficheiro pronto a ler. Bases antigas (KJA) precisam da view
   * "versiculos", criada pelo DatabaseManager na cópia de userData.
   */
  async resolveFile(version) {
    if (version.requiresCompatibilityView) {
      const copy = path.join(app.getPath('userData'), version.file);
      if (!fs.existsSync(copy)) {
        const manager = new DatabaseManager({ bibleVersion: version.id });
        await manager.initialize();
        await manager.close();
      }
      return copy;
    }
    return getSourceCandidates(version.file).find((candidate) => fs.existsSync(candidate)) || null;
  }

  load(versionId) {
    if (!this.cache.has(versionId)) {
      const promise = this.loadVersion(versionId).catch((error) => {
        this.cache.delete(versionId);
        throw error;
      });
      this.cache.set(versionId, promise);
    }
    return this.cache.get(versionId);
  }

  async loadVersion(versionId) {
    const version = getVersion(versionId);
    if (!version) throw new Error(`Versão desconhecida: ${versionId}`);

    const file = await this.resolveFile(version);
    if (!file) throw new Error(`Ficheiro da versão ${versionId} não encontrado.`);

    const db = await openReadOnly(file);
    let rows;
    try {
      rows = await all(db, 'SELECT livro, capitulo, versiculo, texto FROM versiculos ORDER BY id');
    } finally {
      await closeDb(db);
    }

    const books = new Map();   // bookId -> Map(chapter -> [{ verse, text }])
    const flat = [];           // para pesquisa: { bookId, chapter, verse, text, norm }
    const nameCache = new Map();

    rows.forEach((row) => {
      let bookId = nameCache.get(row.livro);
      if (bookId === undefined) {
        bookId = bookIdFromDbName(row.livro);
        nameCache.set(row.livro, bookId);
      }
      if (!bookId) return;

      const chapter = Number(row.capitulo);
      const verse = Number(row.versiculo);
      const text = (row.texto || '').trim();

      if (!books.has(bookId)) books.set(bookId, new Map());
      const chapters = books.get(bookId);
      if (!chapters.has(chapter)) chapters.set(chapter, []);
      chapters.get(chapter).push({ verse, text });

      flat.push({ bookId, chapter, verse, text, norm: null });
    });

    // Ordem canónica do catálogo (algumas bases ordenam por nome)
    const order = new Map(BOOKS.map((book) => [book.id, book.order]));
    flat.sort((a, b) => (order.get(a.bookId) - order.get(b.bookId)) || (a.chapter - b.chapter) || (a.verse - b.verse));
    books.forEach((chapters) => chapters.forEach((verses) => verses.sort((a, b) => a.verse - b.verse)));

    return { id: version.id, version, books, flat };
  }

  async getChapterCount(versionId, bookId) {
    const loaded = await this.load(versionId);
    const chapters = loaded.books.get(bookId);
    return chapters ? Math.max(...chapters.keys()) : 0;
  }

  async getAvailableBooks(versionId) {
    const loaded = await this.load(versionId);
    return BOOKS.filter((book) => loaded.books.has(book.id)).map((book) => ({
      id: book.id,
      chapters: Math.max(...loaded.books.get(book.id).keys())
    }));
  }

  /** Versículos por capítulo de cada livro: Map(bookId -> [n.º do cap. 1, cap. 2, ...]) */
  async getChapterSizes(versionId) {
    const loaded = await this.load(versionId);
    const sizes = new Map();
    loaded.books.forEach((chapters, bookId) => {
      const list = [];
      chapters.forEach((verses, chapter) => { list[chapter - 1] = verses.length; });
      sizes.set(bookId, Array.from(list, (value) => value || 1));
    });
    return sizes;
  }

  async getChapter(versionId, bookId, chapter) {
    const loaded = await this.load(versionId);
    const verses = loaded.books.get(bookId)?.get(Number(chapter)) || [];
    return verses.map((item) => ({ verse: item.verse, text: item.text }));
  }

  /**
   * Pesquisa de palavras/expressões, sem distinguir maiúsculas nem acentos.
   * mode: 'all' (todas as palavras), 'any' (qualquer palavra), 'phrase' (expressão exata)
   * scope: 'all' | 'ot' | 'nt' | id de um livro
   * Devolve no máximo "limit" versículos (pela ordem da Bíblia); "total" e "byBook"
   * contam todas as ocorrências, para se poder pedir depois um livro de cada vez.
   */
  async search(versionId, { query, mode = 'all', scope = 'all', wholeWord = false, limit = 500 } = {}) {
    const loaded = await this.load(versionId);
    const normalizedQuery = normalizeText(query).replace(/\s+/g, ' ').trim();
    if (normalizedQuery.length < 2) {
      return { total: 0, results: [], terms: [], byBook: {} };
    }

    const terms = mode === 'phrase' ? [normalizedQuery] : normalizedQuery.split(' ').filter(Boolean);
    const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const patterns = terms.map((term) => (wholeWord
      ? new RegExp(`(^|[^\\p{L}\\p{N}])${escape(term)}($|[^\\p{L}\\p{N}])`, 'u')
      : null));
    const matchTerm = (norm, index) => (patterns[index] ? patterns[index].test(norm) : norm.includes(terms[index]));

    const testamentOf = new Map(BOOKS.map((book) => [book.id, book.testament]));
    const inScope = (bookId) => {
      if (scope === 'all') return true;
      if (scope === 'ot') return testamentOf.get(bookId) === 'AT';
      if (scope === 'nt') return testamentOf.get(bookId) !== 'AT';
      return bookId === scope;
    };

    const results = [];
    const byBook = {};   // contagem de TODAS as ocorrências, não só das devolvidas
    let total = 0;
    for (const item of loaded.flat) {
      if (!inScope(item.bookId)) continue;
      if (item.norm === null) item.norm = normalizeText(item.text);
      const ok = mode === 'any'
        ? terms.some((_, i) => matchTerm(item.norm, i))
        : terms.every((_, i) => matchTerm(item.norm, i));
      if (!ok) continue;
      total += 1;
      byBook[item.bookId] = (byBook[item.bookId] || 0) + 1;
      if (results.length < limit) {
        results.push({ bookId: item.bookId, chapter: item.chapter, verse: item.verse, text: item.text });
      }
    }

    return { total, results, terms, byBook };
  }

  /** Contagem de ocorrências por livro (para o resumo da pesquisa) */
  static countByBook(results) {
    const counts = {};
    results.forEach((item) => { counts[item.bookId] = (counts[item.bookId] || 0) + 1; });
    return counts;
  }
}

module.exports = BibleLibrary;
module.exports.normalizeText = normalizeText;
module.exports.bookIdFromDbName = bookIdFromDbName;
module.exports.getSourceCandidates = getSourceCandidates;
