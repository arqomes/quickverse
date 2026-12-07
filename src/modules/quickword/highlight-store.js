// src/modules/quickword/highlight-store.js - Marcadores de cor dos versículos (QuickWord)
//
// Ficam em userData/quickword-highlights.json como { "livro|capítulo|versículo": { color, topic?, at } }.
// `topic` é o assunto com que o versículo foi marcado (shared/data/verse-topics.json), quando houve.
// Gravação atómica (ficheiro temporário + rename), como nas outras coleções do QuickWord.

const fs = require('fs');
const path = require('path');

const { HIGHLIGHT_COLORS: COLORS } = require('../../shared/utils/verse-topics');

class HighlightStore {
  constructor(file) {
    this.file = file;
    this.data = null;
  }

  load() {
    if (this.data) return this.data;
    try {
      const raw = fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file, 'utf8')) : {};
      this.data = raw && typeof raw.marks === 'object' ? raw.marks : {};
    } catch (error) {
      console.error('[QW] Marcadores: ficheiro inválido', error.message);
      try { fs.copyFileSync(this.file, `${this.file}.bak-${Date.now()}`); } catch {}
      this.data = {};
    }
    return this.data;
  }

  persist() {
    const tmp = `${this.file}.tmp`;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, marks: this.data }, null, 1), 'utf8');
    fs.renameSync(tmp, this.file);
  }

  /** { versículo: cor } de um capítulo */
  chapter(bookId, chapter) {
    const prefix = `${bookId}|${Number(chapter)}|`;
    const out = {};
    Object.entries(this.load()).forEach(([key, mark]) => {
      if (key.startsWith(prefix)) out[Number(key.slice(prefix.length))] = mark.color;
    });
    return out;
  }

  /** { versículo: assunto } dos versículos do capítulo marcados por assunto */
  chapterTopics(bookId, chapter) {
    const prefix = `${bookId}|${Number(chapter)}|`;
    const out = {};
    Object.entries(this.load()).forEach(([key, mark]) => {
      if (key.startsWith(prefix) && mark.topic) out[Number(key.slice(prefix.length))] = mark.topic;
    });
    return out;
  }

  /** Marca (ou desmarca, com color = null) vários versículos de um capítulo */
  set(bookId, chapter, verses, color, topic = null) {
    const data = this.load();
    const now = new Date().toISOString();
    (Array.isArray(verses) ? verses : []).slice(0, 200).forEach((verse) => {
      const key = `${bookId}|${Number(chapter)}|${Number(verse)}`;
      if (color && COLORS.includes(color)) data[key] = topic ? { color, topic, at: now } : { color, at: now };
      else delete data[key];
    });
    this.persist();
    return this.chapter(bookId, chapter);
  }

  /** Todos os marcadores como estão gravados (sincronização) */
  all() {
    return { ...this.load() };
  }

  /** Substitui todos os marcadores (sincronização com o celular); só passam os válidos */
  replaceAll(marks) {
    const out = {};
    Object.entries(marks && typeof marks === 'object' ? marks : {}).forEach(([key, mark]) => {
      if (!/^[^|]+\|\d+\|\d+$/.test(key) || !COLORS.includes(mark?.color)) return;
      out[key] = { color: mark.color, ...(typeof mark.topic === 'string' && mark.topic ? { topic: mark.topic } : {}), at: typeof mark.at === 'string' ? mark.at : new Date().toISOString() };
    });
    this.data = out;
    this.persist();
  }

  /** Todos os marcadores, do mais recente para o mais antigo */
  list() {
    return Object.entries(this.load())
      .map(([key, mark]) => {
        const [bookId, chapter, verse] = key.split('|');
        return { bookId, chapter: Number(chapter), verse: Number(verse), color: mark.color, topic: mark.topic || null, at: mark.at };
      })
      .sort((a, b) => String(b.at).localeCompare(String(a.at)));
  }
}

module.exports = { HighlightStore, HIGHLIGHT_COLORS: COLORS };
