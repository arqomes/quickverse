// src/database/original-library.js - Texto hebraico/grego e léxicos (QuickWord)
//
// Base: database/original.sqlite, gerada por scripts/build-original.py a partir
// do STEPBible-Data (Tyndale House, Cambridge — CC BY 4.0).

const sqlite3 = require('sqlite3');
const fs = require('fs');

const BOOKS = require('../shared/data/book-catalog');
const { decodeMorph } = require('../shared/data/morph-decoder');
const { getSourceCandidates } = require('./bible-library');

const FILE = 'original.sqlite';
const BOOK_ORDER = new Map(BOOKS.map((book) => [book.id, book.order]));
const BOOK_BY_ORDER = new Map(BOOKS.map((book) => [book.order, book.id]));
const PSALMS = BOOK_ORDER.get('salmos');

// Comparações sem acentos, pontos vocálicos hebraicos nem sinais de transliteração
function fold(value) {
  return (value || '')
    .toString()
    .normalize('NFD')
    .replace(/[̀-֑ͯ-ׇ]/g, '')
    .toLowerCase()
    .replace(/[.'ʼʾʿ’`]/g, '')
    .trim();
}

// Palavras sem conteúdo próprio (não servem para encontrar a palavra original)
const STOPWORDS = new Set(('a o as os um uma uns umas de da do das dos e em no na nos nas por para pelo pela com que se '
  + 'el la los las un una y en del al por para con que se lo le '
  + 'the of and to in on for with by an is be it that this he she his her '
  + 'ha han hay he has foi era sao son fue').split(' '));

// Fora do emparelhamento por posição: pronomes, demonstrativos e preposições (pt, es, en)
const POSITION_STOP = new Set(('ele ela eles elas nele nela neles nelas dele dela deles delas lhe lhes me te nos vos '
  + 'aquele aquela aqueles aquelas aquilo este esta estes estas isto esse essa esses essas isso seu sua seus suas meu minha teu tua nosso nossa '
  + 'ella ellos ellas aquel aquella aquellos aquellas ese esa esos esas eso estos estas mi mis tu tus su sus nuestro '
  + 'mas mais pero sino porem contudo todavia pois porque nem ni tambem tampoco '
  + 'him them they we you me my your our their its into unto upon from at as so but not no who whom which what there then also now if or all every').split(' '));

function levenshtein(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

/** Semelhança entre uma palavra da tradução e uma palavra de uma glosa (0 a 100) */
function wordScore(token, candidate) {
  if (!token || !candidate) return 0;
  if (token === candidate) return 100;
  let prefix = 0;
  while (prefix < token.length && prefix < candidate.length && token[prefix] === candidate[prefix]) prefix += 1;
  if (prefix >= 4) return 60 + prefix;
  // Formas do mesmo verbo/nome: "amou" ~ "amar", "creu" ~ "crer"
  if (prefix >= 2) {
    const ratio = 1 - levenshtein(token, candidate) / Math.max(token.length, candidate.length);
    if (ratio >= 0.5) return Math.round(40 * ratio + prefix * 3);
  }
  return 0;
}

const tokensOf = (text) => fold(text).split(/[^a-z0-9ñ]+/).filter((w) => w.length > 1 && !STOPWORDS.has(w));

/** "h430", "H0430", "g26", "G0026A" -> "H0430" / "G0026A" */
function normalizeStrong(value) {
  const match = String(value || '').trim().match(/^([HGhg])\s*0*(\d{1,4})([A-Za-z]?)$/);
  if (!match) return null;
  return `${match[1].toUpperCase()}${match[2].padStart(4, '0')}${match[3].toUpperCase()}`;
}

class OriginalLibrary {
  constructor() {
    this.db = null;
    this.opening = null;
    this.lexiconIndex = null;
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
          reject(new Error('original.sqlite não encontrado'));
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

  async get(sql, params = []) {
    const db = await this.open();
    return new Promise((resolve, reject) => db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row || null))));
  }

  /**
   * Glosa na língua da interface: português e espanhol vêm da tradução automática
   * (colunas gloss_pt / gloss_es_auto); em espanhol, a glosa do STEPBible (gloss_es) tem prioridade.
   */
  glossFor(row, lang) {
    if (lang === 'pt' && row.gloss_pt) return { gloss: row.gloss_pt, glossLanguage: 'pt' };
    if (lang === 'es' && row.gloss_es) return { gloss: row.gloss_es, glossLanguage: 'es' };
    if (lang === 'es' && row.gloss_es_auto) return { gloss: row.gloss_es_auto, glossLanguage: 'es' };
    return { gloss: row.gloss, glossLanguage: 'en' };
  }

  /** Colunas existentes (a base pode ainda não ter as traduções) */
  async columns(table) {
    this.columnCache = this.columnCache || {};
    if (!this.columnCache[table]) {
      const rows = await this.all(`PRAGMA table_info(${table})`);
      this.columnCache[table] = new Set(rows.map((r) => r.name));
    }
    return this.columnCache[table];
  }

  mapWord(row, lang) {
    const { gloss, glossLanguage } = this.glossFor(row, lang);
    return {
      glossEn: row.gloss,
      pos: row.pos,
      verse: row.verse,
      lang: row.lang,
      word: row.word,
      translit: row.translit,
      gloss,
      glossLanguage,
      strong: row.strong,
      morph: row.morph,
      morphText: decodeMorph(row.morph, lang),
      lemma: row.lemma || null,
      variant: !!row.variant
    };
  }

  /** Palavras de vários versículos de um capítulo (para a coluna "Original") */
  async getChapter(bookId, chapter, lang) {
    const book = BOOK_ORDER.get(bookId);
    if (!book) return [];
    const rows = await this.all(
      'SELECT * FROM words WHERE book = ? AND chapter = ? ORDER BY verse, pos',
      [book, Number(chapter)]
    );
    const verses = new Map();
    rows.forEach((row) => {
      // Títulos dos salmos (versículo 0) ficam junto do versículo 1
      const target = row.verse === 0 && book === PSALMS ? 1 : row.verse;
      if (!verses.has(target)) verses.set(target, []);
      verses.get(target).push({ ...this.mapWord(row, lang), title: row.verse === 0 });
    });
    return [...verses.entries()].map(([verse, words]) => ({ verse, lang: words[0]?.lang, words }));
  }

  async getVerse(bookId, chapter, verse, lang) {
    const book = BOOK_ORDER.get(bookId);
    if (!book) return null;
    const verses = [Number(verse)];
    if (book === PSALMS && Number(verse) === 1) verses.unshift(0);
    const rows = await this.all(
      `SELECT * FROM words WHERE book = ? AND chapter = ? AND verse IN (${verses.map(() => '?').join(',')}) ORDER BY verse, pos`,
      [book, Number(chapter), ...verses]
    );
    if (!rows.length) return null;
    return {
      bookId,
      chapter: Number(chapter),
      verse: Number(verse),
      lang: rows[0].lang,
      words: rows.map((row) => ({ ...this.mapWord(row, lang), title: row.verse === 0 }))
    };
  }

  /**
   * Versículo "codificado" para a consulta: cada palavra original com o código Strong e a glosa
   * na língua da interface. Com "query" (palavra da tradução), ordena as palavras originais
   * que lhe correspondem (pela glosa da palavra e pela glosa do léxico, nas três línguas).
   */
  async getCodedVerse(bookId, chapter, verse, lang, query = '', text = '') {
    const data = await this.getVerse(bookId, chapter, verse, lang);
    if (!data) return null;
    const index = await this.loadLexiconIndex();
    if (!this.lexiconByStrong) this.lexiconByStrong = new Map(index.map((row) => [row.strong, row]));
    const tokens = tokensOf(query);
    const words = data.words.map((w, i) => {
      const lex = this.lexiconByStrong.get(w.strong) || this.lexiconByStrong.get((w.strong || '').slice(0, 5));
      const lexGloss = (lang !== 'en' && lex?.[`gloss_${lang}`]) || lex?.gloss || '';
      let score = 0;
      if (tokens.length && w.strong) {
        const candidates = [w.gloss, w.glossEn, lexGloss, lex?.gloss].filter(Boolean).flatMap(tokensOf);
        tokens.forEach((t) => candidates.forEach((c) => { score = Math.max(score, wordScore(t, c)); }));
      }
      return { ...w, index: i, lexGloss, score };
    });
    const matches = words.filter((w) => w.score > 0).sort((a, b) => b.score - a.score || a.index - b.index).map((w) => w.index);
    const alignment = text ? this.alignToTranslation(words, text, lang) : null;
    return { ...data, words, matches, alignment };
  }

  /**
   * Liga as palavras da tradução às palavras originais (as traduções não têm códigos Strong):
   * cada par recebe a semelhança entre a palavra e as glosas, menos uma penalização pela
   * distância de posição no versículo; atribui-se do melhor par para o pior, um para um.
   */
  alignToTranslation(words, text, lang) {
    const parts = String(text).split(/([\p{L}\p{M}][\p{L}\p{M}'’-]*)/u);
    const tokens = [];
    for (let i = 1; i < parts.length; i += 2) tokens.push({ before: parts[i - 1], text: parts[i], word: null });
    const tail = parts.length % 2 ? parts[parts.length - 1] : '';
    const n = words.length;
    const m = tokens.length;
    const pairs = [];
    words.forEach((w, i) => {
      if (!w.strong) return;
      const lex = this.lexiconByStrong.get(w.strong) || this.lexiconByStrong.get(w.strong.slice(0, 5));
      const candidates = [w.gloss, w.glossEn, w.lexGloss, lex?.gloss].filter(Boolean).flatMap(tokensOf);
      tokens.forEach((tok, j) => {
        const folded = fold(tok.text);
        if (folded.length < 2 || STOPWORDS.has(folded)) return;
        let score = 0;
        candidates.forEach((c) => { score = Math.max(score, wordScore(folded, c)); });
        if (score < 40) return;
        const distance = Math.abs((n > 1 ? i / (n - 1) : 0) - (m > 1 ? j / (m - 1) : 0));
        pairs.push([score - 30 * distance, i, j]);
      });
    });
    pairs.sort((a, b) => b[0] - a[0]);
    const usedWords = new Set();
    pairs.forEach(([, i, j]) => {
      if (usedWords.has(i) || tokens[j].word !== null) return;
      tokens[j].word = i;
      usedWords.add(i);
    });
    // 2.º passo, pela posição (sinónimos que as glosas não têm: "varão" ~ "homem").
    // Pronomes, artigos e preposições ficam de fora: a ordem das palavras muda entre línguas.
    const isContentToken = (tok) => {
      const f = fold(tok.text);
      return tok.word === null && f.length > 1 && !STOPWORDS.has(f) && !POSITION_STOP.has(f);
    };
    const isContentWord = (w) => w.strong && w.strong !== 'H0853'
      && tokensOf(w.glossEn || '').some((t) => t !== 'obj' && !POSITION_STOP.has(t));
    const free = (i) => !usedWords.has(i);
    const link = (j, i) => { tokens[j].word = i; usedWords.add(i); };

    // (a) intervalo entre duas palavras ligadas, na mesma ordem, com uma só palavra de cada lado
    const anchors = [{ j: -1, i: -1 }, ...tokens.map((tok, j) => ({ j, i: tok.word })).filter((a) => a.i !== null), { j: m, i: n }];
    for (let k = 0; k < anchors.length - 1; k += 1) {
      const a = anchors[k];
      const b = anchors[k + 1];
      if (a.i >= b.i) continue;
      const between = tokens.map((tok, j) => j).filter((j) => j > a.j && j < b.j && isContentToken(tokens[j]));
      const origs = words.filter((w) => w.index > a.i && w.index < b.i && free(w.index) && isContentWord(w)).map((w) => w.index);
      if (between.length === 1 && origs.length === 1) link(between[0], origs[0]);
    }

    // (b) palavra solta junto de uma ligada: a palavra original de conteúdo contígua (antes ou depois)
    const nearestLinked = (j, step) => {
      for (let x = j + step, hops = 0; x >= 0 && x < m && hops < 5; x += step) {
        if (tokens[x].word !== null) return tokens[x].word;
        if (isContentToken(tokens[x])) return null;   // outra palavra de conteúdo pelo meio
        hops += 1;
      }
      return null;
    };
    const contentNeighbours = (i) => {
      const out = [];
      for (const step of [-1, 1]) {
        for (let x = i + step; x >= 0 && x < n; x += step) {
          if (isContentWord(words[x])) { out.push(x); break; }
        }
      }
      return out;
    };
    for (let pass = 0; pass < 2; pass += 1) {
      tokens.forEach((tok, j) => {
        if (!isContentToken(tok)) return;
        const options = new Set();
        [nearestLinked(j, -1), nearestLinked(j, 1)].filter((i) => i !== null)
          .forEach((i) => contentNeighbours(i).filter(free).forEach((x) => options.add(x)));
        if (options.size === 1) link(j, [...options][0]);
      });
    }
    const unmatched = words.filter((w) => w.strong && !usedWords.has(w.index)).map((w) => w.index);
    return { tokens, tail, unmatched };
  }

  /** Entrada do léxico, com frequência, traduções usadas e ocorrências */
  async getEntry(rawStrong, lang) {
    const strong = normalizeStrong(rawStrong) || rawStrong;
    let entry = await this.get('SELECT * FROM lexicon WHERE strong = ?', [strong]);
    if (!entry) {
      const base = strong.slice(0, 5);
      entry = await this.get('SELECT * FROM lexicon WHERE base = ? ORDER BY strong LIMIT 1', [base]);
    }
    if (!entry) return null;

    // Ocorrências pelo número exato; se não houver, por todos os sentidos do número base
    let where = 'strong = ?';
    let param = strong;
    const exact = await this.get('SELECT COUNT(*) AS total FROM words WHERE strong = ?', [strong]);
    if (!exact.total) {
      where = 'strong LIKE ?';
      param = `${entry.base}%`;
    }

    const counts = await this.get(
      `SELECT COUNT(*) AS total, COUNT(DISTINCT book * 1000000 + chapter * 1000 + verse) AS verses FROM words WHERE ${where}`,
      [param]
    );
    const total = counts.total;
    const wordCols = await this.columns('words');
    let glossColumn = 'gloss';
    if (lang === 'pt' && wordCols.has('gloss_pt')) glossColumn = 'COALESCE(gloss_pt, gloss)';
    else if (lang === 'es') glossColumn = wordCols.has('gloss_es_auto') ? 'COALESCE(gloss_es, gloss_es_auto, gloss)' : 'COALESCE(gloss_es, gloss)';
    const rawGlosses = await this.all(
      `SELECT ${glossColumn} AS gloss, COUNT(*) AS total FROM words WHERE ${where}
       GROUP BY ${glossColumn}`,
      [param]
    );
    // "love", "love," e "love." contam como a mesma tradução
    const merged = new Map();
    rawGlosses.forEach(({ gloss, total: count }) => {
      const label = (gloss || '').replace(/^[\s.,;:¶]+|[\s.,;:!?¶]+$/g, '').trim();
      if (!label) return;
      const key = label.toLowerCase();
      const current = merged.get(key) || { gloss: label, total: 0 };
      current.total += count;
      merged.set(key, current);
    });
    const glosses = [...merged.values()].sort((a, b) => b.total - a.total).slice(0, 12);
    const refs = await this.all(
      `SELECT book, chapter, verse, COUNT(*) AS hits FROM words WHERE ${where}
       GROUP BY book, chapter, verse ORDER BY book, chapter, verse LIMIT 1500`,
      [param]
    );
    const byBook = {};
    const occurrences = refs.map((ref) => {
      const bookId = BOOK_BY_ORDER.get(ref.book);
      byBook[bookId] = (byBook[bookId] || 0) + ref.hits;
      return { bookId, chapter: ref.chapter, verse: ref.verse === 0 ? 1 : ref.verse };
    });

    return {
      strong: entry.strong,
      requested: strong,
      lemma: entry.lemma,
      translit: entry.translit,
      morph: entry.morph,
      gloss: (lang !== 'en' && entry[`gloss_${lang}`]) || entry.gloss,
      glossEn: entry.gloss,
      definition: (lang !== 'en' && entry[`def_${lang}`]) || entry.definition,
      definitionEn: entry.definition,
      translated: lang !== 'en' && !!entry[`def_${lang}`],
      language: entry.strong.startsWith('H') ? 'he' : 'gr',
      total,
      verses: counts.verses,
      glosses,
      occurrences,
      byBook
    };
  }

  async loadLexiconIndex() {
    if (!this.lexiconIndex) {
      const cols = await this.columns('lexicon');
      const extra = ['gloss_pt', 'gloss_es'].filter((c) => cols.has(c));
      const rows = await this.all(`SELECT strong, lemma, translit, morph, gloss${extra.map((c) => `, ${c}`).join('')} FROM lexicon`);
      this.lexiconIndex = rows.map((row) => ({
        ...row,
        fLemma: fold(row.lemma),
        fTranslit: fold(row.translit),
        // A pesquisa encontra a palavra pela glosa em qualquer das três línguas
        fGloss: [row.gloss, row.gloss_pt, row.gloss_es].filter(Boolean).map(fold).join(' | ')
      }));
    }
    return this.lexiconIndex;
  }

  /** Pesquisa no léxico por número Strong, palavra original, transliteração ou glosa */
  async searchLexicon(query, { language = 'all', limit = 120, uiLang = 'en' } = {}) {
    const glossOf = (row) => (uiLang !== 'en' && row[`gloss_${uiLang}`]) || row.gloss;
    const text = String(query || '').trim();
    if (!text) return [];
    const index = await this.loadLexiconIndex();
    const strong = normalizeStrong(text);
    const inLanguage = (row) => language === 'all' || (language === 'he' ? row.strong.startsWith('H') : row.strong.startsWith('G'));

    if (strong) {
      const base = strong.slice(0, 5);
      return index
        .filter((row) => inLanguage(row) && (row.strong === strong || row.strong.startsWith(base)))
        .slice(0, limit)
        .map((row) => ({ strong: row.strong, lemma: row.lemma, translit: row.translit, morph: row.morph, gloss: glossOf(row) }));
    }

    const term = fold(text);
    const scored = [];
    index.forEach((row) => {
      if (!inLanguage(row)) return;
      let score = null;
      for (const [field, weight] of [[row.fLemma, 0], [row.fTranslit, 0], [row.fGloss, 1]]) {
        if (!field) continue;
        if (field === term) score = Math.min(score ?? 9, weight);
        else if (field.startsWith(term) || field.includes(`| ${term}`)) score = Math.min(score ?? 9, weight + 2);
        else if (field.includes(term)) score = Math.min(score ?? 9, weight + 4);
      }
      if (score !== null) scored.push([score, row]);
    });
    scored.sort((a, b) => a[0] - b[0] || a[1].strong.localeCompare(b[1].strong));
    return scored.slice(0, limit).map(([, row]) => ({ strong: row.strong, lemma: row.lemma, translit: row.translit, morph: row.morph, gloss: glossOf(row) }));
  }
}

module.exports = OriginalLibrary;
module.exports.normalizeStrong = normalizeStrong;
module.exports.fold = fold;
