// src/modules/quickword/json-collection.js - Coleção de documentos num ficheiro JSON
//
// Usado pelos sermões e pelos estudos temáticos. Cada item tem id, createdAt e
// updatedAt; o "sanitize" de cada coleção aceita só os campos conhecidos.

const fs = require('fs');
const path = require('path');

class JsonCollection {
  constructor({ file, key, sanitize }) {
    this.file = file;
    this.key = key;              // nome da lista dentro do ficheiro ("sermons", "themes")
    this.sanitize = sanitize;    // (raw, existing) => item limpo
    this.items = null;
    this.listeners = new Set();
  }

  onChange(listener) {
    this.listeners.add(listener);
  }

  load() {
    if (this.items) return this.items;
    try {
      if (fs.existsSync(this.file)) {
        const data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        this.items = (Array.isArray(data?.[this.key]) ? data[this.key] : []).map((raw) => ({
          ...this.sanitize(raw, raw),
          updatedAt: raw.updatedAt || new Date().toISOString()
        }));
      } else {
        this.items = [];
      }
    } catch (error) {
      // Ficheiro estragado: guarda-se uma cópia e começa-se de novo, sem perder o original
      console.error(`[${this.key}] Ficheiro inválido:`, error.message);
      try { fs.copyFileSync(this.file, `${this.file}.bak-${Date.now()}`); } catch {}
      this.items = [];
    }
    return this.items;
  }

  persist() {
    const tmp = `${this.file}.tmp`;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, [this.key]: this.items }, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
    this.listeners.forEach((listener) => listener());
  }

  all() {
    return this.load();
  }

  get(id) {
    return this.load().find((item) => item.id === id) || null;
  }

  save(raw) {
    const items = this.load();
    const index = items.findIndex((item) => item.id === raw?.id);
    const item = this.sanitize(raw, index >= 0 ? items[index] : null);
    if (index >= 0) items[index] = item;
    else items.push(item);
    this.persist();
    return item;
  }

  /**
   * Substitui a coleção inteira (sincronização com o celular). Cada item passa pelo
   * sanitize da coleção, mas guarda o seu updatedAt (a data de quem o mudou por último).
   */
  replaceAll(rawItems) {
    const seen = new Set();
    this.items = (Array.isArray(rawItems) ? rawItems : [])
      .filter((raw) => typeof raw?.id === 'string' && raw.id && !seen.has(raw.id) && seen.add(raw.id))
      .map((raw) => ({ ...this.sanitize(raw, raw), updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString() }));
    this.persist();
    return this.items;
  }

  remove(id) {
    const items = this.load();
    const index = items.findIndex((item) => item.id === id);
    if (index < 0) return false;
    items.splice(index, 1);
    this.persist();
    return true;
  }
}

function cleanString(value, max = 20000) {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

module.exports = { JsonCollection, cleanString };
