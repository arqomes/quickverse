// src/modules/quickword/theme-store.js - Estudos temáticos do QuickWord
//
// Cada tema junta referências bíblicas (com nota opcional) sobre um assunto.
// Ficam em userData/quickword-themes.json.

const crypto = require('crypto');
const { JsonCollection, cleanString } = require('./json-collection');

const THEME_COLORS = ['orange', 'blue', 'green', 'purple', 'red', 'teal', 'yellow', 'gray'];

function sanitizeTheme(raw, existing = null) {
  const now = new Date().toISOString();
  return {
    id: existing?.id || (typeof raw?.id === 'string' && raw.id) || crypto.randomUUID(),
    name: cleanString(raw?.name, 200),
    description: cleanString(raw?.description),
    color: THEME_COLORS.includes(raw?.color) ? raw.color : 'orange',
    version: cleanString(raw?.version, 20),
    refs: (Array.isArray(raw?.refs) ? raw.refs : []).slice(0, 2000).map((item) => ({
      id: (typeof item?.id === 'string' && item.id) || crypto.randomUUID(),
      ref: cleanString(item?.ref, 200).trim(),
      note: cleanString(item?.note, 5000)
    })).filter((item) => item.ref),
    createdAt: existing?.createdAt || cleanString(raw?.createdAt, 40) || now,
    updatedAt: now
  };
}

class ThemeStore extends JsonCollection {
  constructor(file) {
    super({ file, key: 'themes', sanitize: sanitizeTheme });
  }

  list() {
    return this.all()
      .map(({ id, name, description, color, refs, updatedAt }) => ({
        id, name, description: description.slice(0, 160), color, refs: refs.length, updatedAt
      }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }

  /** Junta referências a um tema, sem repetir as que já lá estão */
  addRefs(id, refs) {
    const theme = this.get(id);
    if (!theme) return null;
    const existing = new Set(theme.refs.map((item) => item.ref));
    const added = [];
    (Array.isArray(refs) ? refs : []).forEach((ref) => {
      const clean = cleanString(ref, 200).trim();
      if (clean && !existing.has(clean)) {
        existing.add(clean);
        added.push({ id: crypto.randomUUID(), ref: clean, note: '' });
      }
    });
    const saved = this.save({ ...theme, refs: [...theme.refs, ...added] });
    return { theme: saved, added: added.length };
  }
}

module.exports = { ThemeStore, THEME_COLORS, sanitizeTheme };
