// src/modules/quickword/markdown-import.js - Markdown para o editor do QuickWord
//
// Converte Markdown simples (títulos, parágrafos, listas, citações, negrito e itálico)
// no HTML que o editor aceita (h1-h3, p, ul/ol, blockquote, b, i). Serve para abrir um
// ficheiro .md e para montar o comentário de um capítulo como documento (para ouvir).
// O editor limpa o HTML outra vez (lista branca) antes de o mostrar.

const fs = require('fs');
const path = require('path');

const MAX_BYTES = 2 * 1024 * 1024;

const escapeHtml = (text) => String(text)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Negrito, itálico, código e ligações dentro de uma linha */
function inline(text) {
  return escapeHtml(text)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*\*(?=\S)(.+?)(?<=\S)\*\*\*/g, '<b><i>$1</i></b>')
    .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, '<b>$1</b>')
    .replace(/__(?=\S)(.+?)(?<=\S)__/g, '<b>$1</b>')
    .replace(/\*(?=\S)(.+?)(?<=\S)\*/g, '<i>$1</i>')
    .replace(/(^|[\s(“"«])_(?=\S)(.+?)(?<=\S)_(?=$|[\s).,;:!?”"»])/g, '$1<i>$2</i>');
}

function markdownToHtml(markdown) {
  const lines = String(markdown || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let para = [];
  let list = null;      // { tag: 'ul' | 'ol', items: [] }
  let quote = [];
  let fence = false;

  const closePara = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } };
  const closeList = () => {
    if (list) { out.push(`<${list.tag}>${list.items.map((item) => `<li>${inline(item)}</li>`).join('')}</${list.tag}>`); list = null; }
  };
  const closeQuote = () => { if (quote.length) { out.push(`<blockquote><p>${inline(quote.join(' '))}</p></blockquote>`); quote = []; } };
  const closeAll = () => { closePara(); closeList(); closeQuote(); };

  lines.forEach((raw) => {
    const line = raw.trim();
    if (/^(```|~~~)/.test(line)) { closeAll(); fence = !fence; return; }
    if (fence) { if (line) out.push(`<p>${escapeHtml(line)}</p>`); return; }
    if (!line) { closeAll(); return; }

    const heading = /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    if (heading) {
      closeAll();
      const level = Math.min(heading[1].length, 3);
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      return;
    }
    if (/^([-*_])(\s*\1){2,}$/.test(line)) { closeAll(); out.push('<hr>'); return; }

    const quoted = /^>\s?(.*)$/.exec(line);
    if (quoted) {
      closePara(); closeList();
      if (quoted[1].trim()) quote.push(quoted[1].trim());
      else closeQuote();
      return;
    }
    const bullet = /^[-*+]\s+(.+)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.+)$/.exec(line);
    if (bullet || numbered) {
      closePara(); closeQuote();
      const tag = bullet ? 'ul' : 'ol';
      if (list && list.tag !== tag) closeList();
      if (!list) list = { tag, items: [] };
      list.items.push((bullet || numbered)[1]);
      return;
    }
    // Continuação do item da lista (linha recuada) ou do parágrafo
    if (list && /^\s{2,}/.test(raw)) { list.items[list.items.length - 1] += ` ${line}`; return; }
    closeList(); closeQuote();
    para.push(line);
  });
  closeAll();
  return out.join('');
}

/** Lê um ficheiro .md/.txt e devolve { title, html }. Lança { code: 'too-big' | 'empty' | 'invalid' }. */
function markdownFileToHtml(filePath) {
  let text;
  try {
    if (fs.statSync(filePath).size > MAX_BYTES) throw Object.assign(new Error('too-big'), { code: 'too-big' });
    text = fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    if (error.code === 'too-big') throw error;
    throw Object.assign(new Error('invalid'), { code: 'invalid' });
  }
  if (text.includes('\u0000')) throw Object.assign(new Error('invalid'), { code: 'invalid' });
  let title = path.basename(filePath).replace(/\.[^.]+$/, '');
  // O primeiro título do ficheiro passa a título do documento
  const first = /^\s*#\s+(.+?)\s*#*\s*$/m.exec(text);
  if (first && text.slice(0, first.index).trim() === '') {
    title = first[1].replace(/[*_`]/g, '').trim() || title;
    text = text.slice(first.index + first[0].length);
  }
  const html = markdownToHtml(text);
  if (!html.replace(/<[^>]*>/g, '').trim()) throw Object.assign(new Error('empty'), { code: 'empty' });
  return { title: title.slice(0, 200), html };
}

module.exports = { markdownToHtml, markdownFileToHtml, inline };
