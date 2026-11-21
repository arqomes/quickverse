// Buscar: uma referência ("jo 3 16", "1Co 13") abre direto; palavras pesquisam na versão atual

import { el, clear, icon, segmented, emptyState, plainVerse } from './dom';
import * as bible from '../core/bible';
import * as data from '../core/data';
import { parse, label, bookName, BOOK_BY_ID } from '../core/refs';
import { paste } from '../core/native';
import { showLookup } from './lookup';

export function createSearch(root, { goTo, app = { goTo } }) {
  const opts = { mode: 'all', scope: 'all' };
  const input = el('input', {
    class: 'search-input', type: 'search', placeholder: 'Referência ou palavras (ex.: jo 3 16, graça)',
    enterkeyhint: 'search', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Buscar'
  });
  const preview = el('div', { class: 'ref-preview' });
  const results = el('div', { class: 'results' });
  const filters = el('div', { class: 'search-filters' }, [
    segmented([['all', 'Todas as palavras'], ['phrase', 'Expressão'], ['any', 'Qualquer']], opts.mode, (v) => { opts.mode = v; runWords(); }),
    segmented([['all', 'Bíblia'], ['ot', 'AT'], ['nt', 'NT']], opts.scope, (v) => { opts.scope = v; runWords(); })
  ]);

  root.append(
    el('header', { class: 'top-bar search-bar' }, [
      el('div', { class: 'search-box' }, [icon('search', 20), input]),
      // Como o Ctrl+Alt+A do desktop: copiar a referência noutro app e consultar aqui
      el('button', { class: 'icon-btn', 'aria-label': 'Colar e consultar', title: 'Colar e consultar', onclick: async () => {
        const text = (await paste()).trim();
        if (!text) return;
        showLookup(text, { app });
      } }, [icon('clipboard')])
    ]),
    el('div', { class: 'scroll' }, [preview, filters, results])
  );

  let refTimer = null;
  input.addEventListener('input', () => {
    clearTimeout(refTimer);
    refTimer = setTimeout(showReference, 120);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const ref = parse(input.value);
    if (ref) { input.blur(); goTo(ref); return; }
    input.blur();
    runWords();
  });

  filters.hidden = true;
  showRecent();

  async function showReference() {
    clear(preview);
    const value = input.value.trim();
    if (!value) { filters.hidden = true; clear(results); showRecent(); return; }
    const ref = parse(value);
    if (!ref) {
      // Palavras: a pesquisa corre ao tocar em Buscar (carregar a Bíblia inteira leva um momento)
      filters.hidden = false;
      if (!results.querySelector('.result-count')) {
        clear(results);
        results.appendChild(el('button', { class: 'btn primary block', onclick: () => { input.blur(); runWords(); } }, [
          icon('search', 18), el('span', { text: `Buscar “${value}” na ${data.settings().version}` })
        ]));
      }
      return;
    }
    filters.hidden = true;
    clear(results);
    const versionId = data.settings().version;
    const verses = await bible.getVerses(versionId, ref.bookId, ref.chapter, ref.verses.length ? ref.verses : null).catch(() => []);
    if (input.value.trim() !== value) return;
    const shown = ref.verses.length ? verses : verses.slice(0, 3);
    preview.appendChild(el('button', { class: 'ref-card', onclick: () => goTo(ref) }, [
      el('div', { class: 'ref-card-head' }, [el('b', { text: label(ref.bookId, ref.chapter, ref.verses) }), el('span', { class: 'muted', text: versionId }), icon('right', 18)]),
      shown.length
        ? el('p', {}, shown.map((v) => `${v.verse} ${plainVerse(v.text)} `).join('') + (!ref.verses.length && verses.length > 3 ? '…' : ''))
        : el('p', { class: 'muted', text: 'Não encontrado nesta versão.' })
    ]));
  }

  let searchTicket = 0;
  async function runWords() {
    const query = input.value.trim();
    if (!query || parse(query)) return;
    const ticket = ++searchTicket;
    clear(results);
    const status = el('p', { class: 'muted center', text: 'Buscando…' });
    results.appendChild(status);
    const versionId = data.settings().version;
    const found = await bible.search(versionId, { query, mode: opts.mode, scope: opts.scope }, (p) => {
      if (ticket === searchTicket) status.textContent = `Carregando a Bíblia… ${Math.round(p * 100)}%`;
    }).catch(() => null);
    if (ticket !== searchTicket) return;
    clear(results);
    if (!found || !found.total) {
      results.appendChild(emptyState('search', 'Nada encontrado', `Nenhum versículo com “${query}” na ${versionId}.`));
      return;
    }
    const books = Object.entries(found.byBook).sort((a, b) => BOOK_BY_ID.get(a[0]).order - BOOK_BY_ID.get(b[0]).order);
    results.appendChild(el('p', { class: 'result-count' }, [
      el('b', { text: `${found.total} versículo${found.total === 1 ? '' : 's'}` }),
      ` em ${books.length} livro${books.length === 1 ? '' : 's'} · ${versionId}`,
      found.total > found.results.length ? ` (mostrando ${found.results.length})` : ''
    ]));
    const pattern = new RegExp(found.terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi');
    let lastBook = null;
    found.results.forEach((item) => {
      if (item.bookId !== lastBook) {
        lastBook = item.bookId;
        results.appendChild(el('h3', { class: 'result-book', text: `${bookName(item.bookId)} · ${found.byBook[item.bookId]}` }));
      }
      results.appendChild(el('button', {
        class: 'result', onclick: () => goTo({ bookId: item.bookId, chapter: item.chapter, verses: [item.verse] })
      }, [el('b', { text: `${item.chapter}:${item.verse}` }), el('span', {}, mark(plainVerse(item.text), pattern))]));
    });
  }

  /** Marca os termos no texto (comparação sem acentos, como na pesquisa) */
  function mark(text, pattern) {
    const norm = bible.normalizeText(text);
    const nodes = [];
    let last = 0;
    norm.replace(pattern, (match, offset) => {
      if (offset > last) nodes.push(text.slice(last, offset));
      nodes.push(el('mark', { text: text.slice(offset, offset + match.length) }));
      last = offset + match.length;
      return match;
    });
    if (last < text.length) nodes.push(text.slice(last));
    return nodes;
  }

  function showRecent() {
    const recent = data.history().slice(0, 8);
    if (!recent.length) {
      results.appendChild(emptyState('search', 'Busque uma passagem', 'Digite uma referência como “jo 3 16” ou “Sl 23”, ou palavras como “amor de Deus”.'));
      return;
    }
    results.appendChild(el('h3', { class: 'result-book', text: 'Lidos recentemente' }));
    recent.forEach((item) => results.appendChild(el('button', {
      class: 'result', onclick: () => goTo({ bookId: item.bookId, chapter: item.chapter })
    }, [icon('clock', 18), el('span', { text: label(item.bookId, item.chapter) })])));
  }

  return {
    focus: () => setTimeout(() => input.focus(), 80),
    /** Pesquisar estas palavras (vindo da consulta sem referências) */
    searchWords: (text) => { input.value = text; clear(preview); runWords(); },
    refresh: () => { if (!input.value.trim()) { clear(results); showRecent(); } }
  };
}
