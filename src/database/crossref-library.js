// src/database/crossref-library.js - Referências cruzadas (QuickWord)
//
// Base: database/crossrefs.sqlite, gerada por scripts/build-crossrefs.py a partir das
// referências cruzadas do OpenBible.info (CC BY), ordenadas pelos votos de relevância.

const sqlite3 = require('sqlite3');
const fs = require('fs');

const BOOKS = require('../shared/data/book-catalog');
const { getSourceCandidates } = require('./bible-library');

const FILE = 'crossrefs.sqlite';
const BOOK_ORDER = new Map(BOOKS.map((book) => [book.id, book.order]));
const BOOK_BY_ORDER = new Map(BOOKS.map((book) => [book.order, book.id]));

class CrossRefLibrary {
  constructor() {
    this.db = null;
    this.opening = null;
  }

  static isAvailable() {
    return getSourceCandidates(FILE).some((candidate) => fs.existsSync(candidate));
  }

  open() {
    if (this.db) return Promise.resolve(this.db);
    if (!this.opening) {
      this.opening = new Promise((resolve, reject) => {
        const file = getSourceCandidates(FILE).find((candidate) => fs.existsSync(candidate));
        if (!file) {
          reject(new Error('crossrefs.sqlite não encontrado'));
          return;
        }
        const db = new sqlite3.Database(file, sqlite3.OPEN_READONLY, (err) => {
          if (err) reject(err);
          else {
            this.db = db;
            resolve(db);
          }
        });
      }).finally(() => { this.opening = null; });
    }
    return this.opening;
  }

  async all(sql, params = []) {
    const db = await this.open();
    return new Promise((resolve, reject) => db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows))));
  }

  /**
   * Referências de todos os versículos de um capítulo:
   * { [verse]: [{ bookId, chapter, verse, endChapter, endVerse, votes }] } (já ordenadas pelos votos)
   */
  async getChapter(bookId, chapter) {
    const book = BOOK_ORDER.get(bookId);
    if (!book) return {};
    const rows = await this.all(
      'SELECT verse, to_book, to_chapter, to_verse, to_end_chapter, to_end_verse, votes FROM xref WHERE book = ? AND chapter = ? ORDER BY verse, rank',
      [book, Number(chapter)]
    );
    const out = {};
    rows.forEach((row) => {
      const target = BOOK_BY_ORDER.get(row.to_book);
      if (!target) return;
      (out[row.verse] = out[row.verse] || []).push({
        bookId: target,
        chapter: row.to_chapter,
        verse: row.to_verse,
        endChapter: row.to_end_chapter,
        endVerse: row.to_end_verse,
        votes: row.votes
      });
    });
    return out;
  }
}

module.exports = CrossRefLibrary;
