// src/modules/quickword/user-xref-store.js - Referências cruzadas do utilizador (QuickWord)
//
// Ficam em userData/quickword-user-xrefs.json como { version, refs: { "livro|cap|vers": [passagens] } }
// (formato em src/shared/utils/user-xrefs.js, o mesmo do app Android).
// Gravação atómica (ficheiro temporário + rename), como nas outras coleções do QuickWord.

const fs = require('fs');
const path = require('path');

const UserXrefs = require('../../shared/utils/user-xrefs');

class UserXrefStore {
  constructor(file) {
    this.file = file;
    this.data = null;
  }

  load() {
    if (this.data) return this.data;
    try {
      const raw = fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file, 'utf8')) : {};
      this.data = {};
      UserXrefs.merge(this.data, raw?.refs);
    } catch (error) {
      console.error('[QW] Referências do utilizador: ficheiro inválido', error.message);
      try { fs.copyFileSync(this.file, `${this.file}.bak-${Date.now()}`); } catch {}
      this.data = {};
    }
    return this.data;
  }

  persist() {
    const tmp = `${this.file}.tmp`;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, refs: this.data }, null, 1), 'utf8');
    fs.renameSync(tmp, this.file);
  }

  chapter(bookId, chapter) {
    return UserXrefs.ofChapter(this.load(), bookId, chapter);
  }

  add(bookId, chapter, verse, items) {
    const added = UserXrefs.add(this.load(), bookId, chapter, verse, items);
    if (added) this.persist();
    return added;
  }

  /** Tudo, para sincronizar */
  all() {
    return JSON.parse(JSON.stringify(this.load()));
  }

  /** Substitui tudo (sincronização com o celular) */
  replaceAll(data) {
    this.data = {};
    UserXrefs.merge(this.data, data);
    this.persist();
  }

  remove(bookId, chapter, verse, id) {
    UserXrefs.remove(this.load(), bookId, chapter, verse, id);
    this.persist();
  }
}

module.exports = { UserXrefStore };
