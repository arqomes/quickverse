// src/shared/utils/text-find.js - Localizar e substituir num texto editável (contenteditable)
//
// Procura palavras ou caracteres no texto de um elemento, marca as ocorrências sem mexer no
// HTML (CSS Custom Highlight API: ::highlight(qw-find) e ::highlight(qw-find-current)) e
// substitui uma ou todas. A substituição passa pelo execCommand: entra no desfazer e dispara
// o evento "input", por isso o documento grava como se fosse escrito à mão.
//
// Usado pelo Editor do QuickWord no desktop (janela, por <script>) e pelo app Android (esbuild).

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.QWTextFind = api;
})(typeof window !== 'undefined' ? window : null, () => {
  const BLOCKS = 'p, h1, h2, h3, h4, li, blockquote, div';
  const WORD = '[\\p{L}\\p{N}_]';
  const MAX_PAINTED = 2000;

  /** Texto corrido do elemento, com a posição de cada nó; blocos e <br> viram quebra de linha */
  function indexText(rootNode) {
    const walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    const parts = [];
    let text = '';
    let lastBlock = null;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.tagName === 'BR') text += '\n';
        continue;
      }
      if (!node.data) continue;
      const block = node.parentElement.closest(BLOCKS) || rootNode;
      if (lastBlock && block !== lastBlock && !text.endsWith('\n')) text += '\n';
      lastBlock = block;
      parts.push({ node, start: text.length });
      text += node.data;
    }
    return { text, parts };
  }

  /** Expressão da procura: texto literal; wholeWord só aceita a palavra inteira */
  function buildPattern(query, { matchCase = false, wholeWord = false } = {}) {
    if (!query) return null;
    // O espaço da procura também apanha o espaço fixo (&nbsp;) que o editor às vezes põe
    let source = String(query).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[ \u00a0]/g, '[ \\u00a0]');
    if (wholeWord) source = `(?<!${WORD})${source}(?!${WORD})`;
    return new RegExp(source, matchCase ? 'gu' : 'giu');
  }

  /** [{ start, end }] de todas as ocorrências num texto */
  function findInText(text, pattern) {
    const out = [];
    if (!pattern) return out;
    for (const match of String(text).matchAll(pattern)) {
      if (match[0].length) out.push({ start: match.index, end: match.index + match[0].length });
    }
    return out;
  }

  /** Ocorrência (posições no texto corrido) -> Range no documento */
  function toRange(index, match) {
    let a = null;
    let b = null;
    for (const part of index.parts) {
      const end = part.start + part.node.data.length;
      if (!a && match.start >= part.start && match.start < end) a = part;
      if (match.end > part.start && match.end <= end) { b = part; break; }
    }
    if (!a || !b) return null;
    const range = document.createRange();
    range.setStart(a.node, match.start - a.start);
    range.setEnd(b.node, match.end - b.start);
    return range;
  }

  const canPaint = () => typeof Highlight === 'function' && typeof CSS !== 'undefined' && !!CSS.highlights;

  function clearPaint() {
    if (!canPaint()) return;
    CSS.highlights.delete('qw-find');
    CSS.highlights.delete('qw-find-current');
  }

  /**
   * Uma procura sobre o elemento devolvido por getRoot().
   * search(query, options) começa; step(±1) anda; replaceCurrent/replaceAll trocam o texto.
   */
  function createFinder({ getRoot }) {
    let query = '';
    let options = {};
    let index = null;
    let matches = [];
    let current = -1;

    const state = () => ({ total: matches.length, current, query });
    const pattern = () => buildPattern(query, options);

    function paint() {
      clearPaint();
      if (!canPaint() || !matches.length) return;
      const ranges = matches.slice(0, MAX_PAINTED).map((m) => toRange(index, m)).filter(Boolean);
      CSS.highlights.set('qw-find', new Highlight(...ranges));
      const now = currentRange();
      if (now) CSS.highlights.set('qw-find-current', new Highlight(now));
    }

    /** Volta a procurar; a ocorrência atual fica a primeira a partir de `from` (ou perto da anterior) */
    function refresh(from = null) {
      const rootNode = getRoot();
      const anchor = from ?? (matches[current]?.start ?? 0);
      index = rootNode ? indexText(rootNode) : { text: '', parts: [] };
      matches = findInText(index.text, pattern());
      current = matches.length ? Math.max(0, matches.findIndex((m) => m.start >= anchor)) : -1;
      paint();
      return state();
    }

    function search(nextQuery, nextOptions = {}, from = 0) {
      query = String(nextQuery || '');
      options = { ...nextOptions };
      return refresh(from);
    }

    function currentRange() {
      return matches[current] ? toRange(index, matches[current]) : null;
    }

    function step(delta) {
      if (matches.length) {
        current = (current + delta + matches.length) % matches.length;
        paint();
      }
      return state();
    }

    /** Troca o texto de um Range pelo novo, como se fosse escrito */
    function replaceRange(range, text) {
      getRoot().focus({ preventScroll: true });
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      if (text) document.execCommand('insertText', false, text);
      else document.execCommand('delete', false, null);
    }

    /** Substitui a ocorrência atual e passa para a seguinte. Devolve quantas trocou (0 ou 1). */
    function replaceCurrent(text = '') {
      refresh();
      const match = matches[current];
      const range = match && toRange(index, match);
      if (!range) return 0;
      const focused = document.activeElement;
      replaceRange(range, text);
      window.getSelection().removeAllRanges();
      focused?.focus?.({ preventScroll: true });
      refresh(match.start + text.length);
      return 1;
    }

    /** Substitui todas as ocorrências. Devolve quantas trocou. */
    function replaceAll(text = '') {
      refresh();
      const total = matches.length;
      if (!total) return 0;
      const focused = document.activeElement;
      const expression = pattern();
      // Do fim para o início: o que fica antes de cada troca não muda de posição
      for (let k = total - 1; k >= 0; k -= 1) {
        const fresh = indexText(getRoot());
        const match = findInText(fresh.text, expression)[k];
        const range = match && toRange(fresh, match);
        if (range) replaceRange(range, text);
      }
      window.getSelection().removeAllRanges();
      focused?.focus?.({ preventScroll: true });
      refresh(0);
      return total;
    }

    function clear() {
      query = '';
      matches = [];
      current = -1;
      clearPaint();
    }

    return { search, refresh, step, currentRange, replaceCurrent, replaceAll, clear, state, canPaint };
  }

  return { indexText, buildPattern, findInText, toRange, createFinder, clearPaint };
});
