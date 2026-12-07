// src/modules/quickword/doc-reader-store.js - Leitor de documentos do QuickWord
//
// Os arquivos abertos no leitor (PDF, Word, EPUB, TXT…) ficam em userData/quickword-reader/:
//   index.json   -> { version, docs: [{ id, name, size, title, kind, pages, blocks, refs, position, addedAt, openedAt }] }
//   <id>.json    -> { version, blocks: [{ type, text, page?, refs: [{ s, e, bookId, chapter, verse, endVerse, whole }] }] }
// As referências de cada parágrafo são procuradas uma vez, ao guardar (link(text) vem do serviço).
// Não entra no backup nem na sincronização: o arquivo original continua no computador.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAX_DOCS = 60;
const MAX_BLOCKS = 60000;
const KINDS = new Set(['pdf', 'txt', 'md', 'html', 'docx', 'epub', 'odt']);

class DocReaderStore {
  constructor(dir) {
    this.dir = dir;
    this.index = null;
  }

  file(id) {
    return path.join(this.dir, `${id}.json`);
  }

  load() {
    if (this.index) return this.index;
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(this.dir, 'index.json'), 'utf8'));
      this.index = Array.isArray(raw?.docs) ? raw.docs.filter((d) => d && /^[\w-]{8,64}$/.test(d.id)) : [];
    } catch {
      this.index = [];
    }
    return this.index;
  }

  writeJson(file, value) {
    fs.mkdirSync(this.dir, { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value), 'utf8');
    fs.renameSync(tmp, file);
  }

  persist() {
    this.writeJson(path.join(this.dir, 'index.json'), { version: 1, docs: this.index });
  }

  /** Do aberto mais recentemente para o mais antigo */
  list() {
    return [...this.load()].sort((a, b) => String(b.openedAt).localeCompare(String(a.openedAt)));
  }

  /** { doc, blocks } ou null (o texto guardado perdeu-se) */
  get(id) {
    const doc = this.load().find((d) => d.id === id);
    if (!doc) return null;
    try {
      const data = JSON.parse(fs.readFileSync(this.file(id), 'utf8'));
      if (!Array.isArray(data?.blocks)) return null;
      return { doc: { ...doc }, blocks: data.blocks };
    } catch {
      return null;
    }
  }

  /**
   * Guarda um documento lido no QuickWord. raw = { name, size, title, kind, pages, blocks }.
   * O mesmo arquivo (nome e tamanho) aberto outra vez substitui o anterior e mantém onde se parou.
   */
  save(raw, link) {
    const blocks = (Array.isArray(raw?.blocks) ? raw.blocks : []).slice(0, MAX_BLOCKS)
      .map((b) => ({
        type: b?.type === 'h' ? 'h' : 'p',
        text: String(b?.text || '').replace(/\s+/g, ' ').trim().slice(0, 20000),
        page: Number.isInteger(b?.page) && b.page > 0 ? b.page : undefined
      }))
      .filter((b) => b.text);
    if (!blocks.length) throw Object.assign(new Error('no-text'), { code: 'no-text' });
    let refs = 0;
    blocks.forEach((block) => {
      block.refs = link(block.text);
      refs += block.refs.length;
    });

    const list = this.load();
    const name = String(raw.name || '').slice(0, 200);
    const size = Math.max(0, Number(raw.size) || 0);
    const existing = list.find((d) => d.name === name && d.size === size);
    const now = new Date().toISOString();
    const doc = {
      id: existing?.id || crypto.randomUUID(),
      name,
      size,
      title: String(raw.title || name || 'Documento').replace(/\s+/g, ' ').trim().slice(0, 200),
      kind: KINDS.has(raw.kind) ? raw.kind : 'txt',
      pages: Math.max(0, Math.floor(Number(raw.pages) || 0)),
      blocks: blocks.length,
      refs,
      position: existing && existing.blocks === blocks.length ? existing.position || 0 : 0,
      addedAt: existing?.addedAt || now,
      openedAt: now
    };
    this.writeJson(this.file(doc.id), { version: 1, blocks });
    const next = [doc, ...list.filter((d) => d.id !== doc.id)]
      .sort((a, b) => String(b.openedAt).localeCompare(String(a.openedAt)));
    next.slice(MAX_DOCS).forEach((old) => { try { fs.unlinkSync(this.file(old.id)); } catch {} });
    this.index = next.slice(0, MAX_DOCS);
    this.persist();
    return { ...doc };
  }

  /** Muda só o que pode mudar: onde se parou de ler, o nome e a última abertura */
  update(id, partial = {}) {
    const doc = this.load().find((d) => d.id === id);
    if (!doc) return null;
    if (partial.position !== undefined) doc.position = Math.max(0, Math.min(doc.blocks - 1, Math.floor(Number(partial.position) || 0)));
    if (typeof partial.title === 'string' && partial.title.trim()) doc.title = partial.title.replace(/\s+/g, ' ').trim().slice(0, 200);
    if (partial.opened) doc.openedAt = new Date().toISOString();
    this.persist();
    return { ...doc };
  }

  remove(id) {
    const list = this.load();
    const index = list.findIndex((d) => d.id === id);
    if (index < 0) return false;
    list.splice(index, 1);
    this.persist();
    try { fs.unlinkSync(this.file(id)); } catch {}
    return true;
  }
}

module.exports = { DocReaderStore };
