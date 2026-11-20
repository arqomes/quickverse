// src/modules/quickword/sermon-store.js - Sermões do QuickWord
//
// Ficam num ficheiro próprio (userData/quickword-sermons.json), e não no
// config.json, porque podem crescer muito e não são configurações.

const crypto = require('crypto');
const { JsonCollection, cleanString } = require('./json-collection');
const { refsBefore } = require('../../shared/utils/sermon-refs');

const BLOCK_TYPES = ['intro', 'point', 'text', 'illustration', 'application', 'conclusion', 'note'];

function cleanRefs(refs) {
  return (Array.isArray(refs) ? refs : [])
    .map((ref) => cleanString(ref, 200).trim())
    .filter(Boolean)
    .slice(0, 100);
}

/** Aceita só os campos conhecidos (o ficheiro pode ser editado à mão) */
function sanitizeSermon(raw, existing = null) {
  const now = new Date().toISOString();
  return {
    id: existing?.id || (typeof raw?.id === 'string' && raw.id) || crypto.randomUUID(),
    title: cleanString(raw?.title, 300),
    mainText: cleanString(raw?.mainText, 300),
    date: cleanString(raw?.date, 40),
    occasion: cleanString(raw?.occasion, 300),
    version: cleanString(raw?.version, 20),
    blocks: (Array.isArray(raw?.blocks) ? raw.blocks : []).slice(0, 200).map((block) => {
      const refs = cleanRefs(block?.refs);
      return {
        id: (typeof block?.id === 'string' && block.id) || crypto.randomUUID(),
        type: BLOCK_TYPES.includes(block?.type) ? block.type : 'point',
        title: cleanString(block?.title, 300),
        body: cleanString(block?.body),
        refs,
        // quantas referências ficam acima das anotações (logo abaixo do título)
        refsBefore: refsBefore({ refs, refsBefore: block?.refsBefore })
      };
    }),
    createdAt: existing?.createdAt || cleanString(raw?.createdAt, 40) || now,
    updatedAt: now
  };
}

class SermonStore extends JsonCollection {
  constructor(file) {
    super({ file, key: 'sermons', sanitize: sanitizeSermon });
  }

  list() {
    return this.all()
      .map(({ id, title, mainText, date, occasion, updatedAt, blocks }) => ({
        id, title, mainText, date, occasion, updatedAt, blocks: blocks.length
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
}

module.exports = { SermonStore, BLOCK_TYPES, sanitizeSermon };
