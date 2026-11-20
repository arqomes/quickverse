// src/modules/quickword/document-store.js - Documentos do editor de texto do QuickWord
//
// Ficam em userData/quickword-documents.json. O HTML vem do editor e é limpo no
// renderer (lista branca de etiquetas) antes de ser mostrado; aqui só se limita o tamanho.

const crypto = require('crypto');
const { JsonCollection, cleanString } = require('./json-collection');

const MAX_HTML = 2 * 1024 * 1024;
const LANGUAGES = ['pt', 'en', 'es'];

function sanitizeDocument(raw, existing = null) {
  const now = new Date().toISOString();
  return {
    id: existing?.id || (typeof raw?.id === 'string' && raw.id) || crypto.randomUUID(),
    title: cleanString(raw?.title, 300),
    html: cleanString(raw?.html, MAX_HTML),
    language: LANGUAGES.includes(raw?.language) ? raw.language : (existing?.language || 'pt'),
    sourceSermonId: cleanString(raw?.sourceSermonId, 80),
    // Documento criado a partir do comentário de um capítulo ("daniel:1"); mantém-se ao gravar
    sourceCommentary: cleanString(raw?.sourceCommentary ?? existing?.sourceCommentary, 80),
    createdAt: existing?.createdAt || cleanString(raw?.createdAt, 40) || now,
    updatedAt: now
  };
}

/** Texto simples de um HTML (para a lista e a contagem), sem precisar de DOM */
function textPreview(html, max = 140) {
  return String(html || '')
    .replace(/<(br|\/p|\/h[1-6]|\/li|\/blockquote|\/div)\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

class DocumentStore extends JsonCollection {
  constructor(file) {
    super({ file, key: 'documents', sanitize: sanitizeDocument });
  }

  list() {
    return this.all()
      .map(({ id, title, html, language, sourceSermonId, updatedAt }) => ({
        id, title, language, sourceSermonId, updatedAt, preview: textPreview(html)
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
}

module.exports = { DocumentStore, sanitizeDocument, textPreview };
