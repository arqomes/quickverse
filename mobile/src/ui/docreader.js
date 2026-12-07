// Leitor de documentos: abrir PDF, Word, EPUB, ODT, TXT, Markdown ou HTML e ler com as
// referências bíblicas sublinhadas (tocar mostra o versículo, como a consulta do QuickVerse).
//
// A página da biblioteca lista os arquivos já abertos; o leitor mostra o texto em pedaços
// (para livros inteiros não pesarem) e lembra onde se parou.

import { el, clear, icon, openSheet, pushPage, toast, confirmDialog, promptDialog, emptyState, formatDate } from './dom';
import * as docs from '../core/docs';
import { KINDS, ACCEPT, ERRORS } from '../core/docs-extract';
import { linkReferences, label, bookName, BOOK_BY_ID } from '../core/refs';
import * as speech from '../core/speech';
import SpeechText from '../../../src/shared/utils/speech-text';
import Papers from '../../../src/shared/data/reading-papers';
import * as data from '../core/data';
import { pickFile } from '../core/native';
import { refSheet } from './actions';

const CHUNK = 80;
const LISTEN_STEP = 40; // parágrafos preparados de cada vez para a leitura em voz alta

function docSummary(doc) {
  const parts = [KINDS[doc.kind] || 'Documento'];
  if (doc.pages) parts.push(`${doc.pages} ${doc.pages === 1 ? 'página' : 'páginas'}`);
  parts.push(doc.refs ? `${doc.refs} ${doc.refs === 1 ? 'referência' : 'referências'}` : 'sem referências');
  return parts.join(' · ');
}

const progressOf = (doc) => (doc.blocks > 1 ? Math.min(100, Math.round((doc.position / (doc.blocks - 1)) * 100)) : 0);

/** Escolher um arquivo no celular e abri-lo */
export async function pickAndOpen({ onChange } = {}) {
  const file = await pickFile({ accept: ACCEPT, maxBytes: 60 * 1024 * 1024 });
  if (!file) return;
  if (file.error) { toast(ERRORS['too-big'], 4000); return; }
  await openFile(file, { onChange });
}

/** Ler um arquivo (escolhido aqui ou vindo de outro app) e abrir o leitor */
export async function openFile(file, { onChange } = {}) {
  let cancelled = false;
  const status = el('p', { class: 'muted center', text: 'A ler o arquivo…' });
  const sheet = openSheet({
    title: file.name || 'Documento',
    onClose: () => { cancelled = true; },
    content: (body) => body.append(el('div', { class: 'doc-loading' }, [el('div', { class: 'spinner' }), status]))
  });
  try {
    const doc = await docs.importFile(file, {
      onProgress: (page, total) => { status.textContent = total > 1 ? `A ler a página ${page} de ${total}…` : 'A ler o arquivo…'; }
    });
    onChange?.();
    if (cancelled) return;
    sheet.close();
    openReader(doc.id, { onChange });
  } catch (error) {
    console.error(error);
    if (cancelled) return;
    clear(sheet.body);
    sheet.body.append(
      emptyState('file', 'Não foi possível abrir', ERRORS[error?.code] || ERRORS.invalid),
      el('div', { class: 'dialog-actions' }, [el('button', { class: 'btn primary', text: 'OK', onclick: () => sheet.close() })])
    );
  }
}

/** Biblioteca: os arquivos já abertos */
export function openLibrary({ onChange } = {}) {
  let changed = () => onChange?.();
  return pushPage({
    title: 'Leitor de documentos',
    className: 'doc-library',
    actions: [{ icon: 'plus', label: 'Abrir arquivo', onclick: () => pickAndOpen({ onChange: () => changed() }) }],
    render: (body, page) => {
      async function paint() {
        const list = await docs.library();
        clear(body);
        body.append(el('button', { class: 'card doc-open-card', onclick: () => pickAndOpen({ onChange: () => changed() }) }, [
          el('div', { class: 'card-icon accent' }, [icon('import', 20)]),
          el('div', { class: 'card-main' }, [
            el('b', { text: 'Abrir um arquivo' }),
            el('span', { class: 'muted', text: 'PDF, Word, EPUB, ODT, TXT, Markdown ou HTML' })
          ])
        ]));
        if (!list.length) {
          body.append(emptyState('file', 'Leia com as referências ligadas',
            'As referências bíblicas do texto (Jo 3:16, Rm 8:28-30…) ficam sublinhadas: toque numa para ler o versículo sem sair do documento.'));
          return;
        }
        body.append(el('h3', { class: 'section-title', text: 'Abertos recentemente' }));
        list.forEach((doc) => {
          const progress = progressOf(doc);
          body.append(el('div', { class: 'card doc-card' }, [
            el('button', { class: 'card-main as-button', onclick: () => openReader(doc.id, { onChange: () => changed() }) }, [
              el('b', { text: doc.title }),
              el('span', { class: 'muted', text: docSummary(doc) }),
              el('span', { class: 'muted small', text: `${progress ? `${progress}% lido · ` : ''}${formatDate(doc.openedAt)}` }),
              progress ? el('div', { class: 'doc-progress' }, [el('i', { style: { width: `${progress}%` } })]) : null
            ]),
            el('button', { class: 'icon-btn', icon: 'more', 'aria-label': 'Opções', onclick: () => docOptions(doc) })
          ]));
        });
      }

      changed = () => { paint(); onChange?.(); };

      function docOptions(doc) {
        const sheet = openSheet({
          title: doc.title,
          content: (sbody) => sbody.append(
            el('p', { class: 'muted small', text: `${doc.name} · ${docSummary(doc)}` }),
            el('button', { class: 'setting-row', onclick: async () => {
              sheet.close();
              const title = await promptDialog('Nome do documento', { value: doc.title, ok: 'Guardar' });
              if (title && title.trim()) { await docs.rename(doc.id, title); changed(); }
            } }, [icon('pen', 20), el('span', { text: 'Mudar o nome' })]),
            el('button', { class: 'setting-row danger', onclick: async () => {
              sheet.close();
              if (!await confirmDialog(`Tirar “${doc.title}” da lista? O arquivo original continua no celular.`, { ok: 'Tirar', danger: true })) return;
              await docs.remove(doc.id);
              changed();
            } }, [icon('trash', 20), el('span', { text: 'Tirar da lista' })])
          )
        });
      }

      page.refresh = paint;
      paint();
    }
  });
}

/** Parágrafo com as referências como ligações */
function blockNode(block, index) {
  const node = el(block.type === 'h' ? 'h3' : 'p', { class: 'doc-block', dataset: { index: String(index) } });
  linkReferences(block.text).forEach((part) => {
    if (!part.ref) { node.appendChild(document.createTextNode(part.text)); return; }
    node.appendChild(el('span', {
      class: 'doc-ref', role: 'link', tabindex: '0',
      dataset: { ref: label(part.ref.bookId, part.ref.chapter, part.ref.verses) },
      text: part.text
    }));
  });
  return node;
}

const fold = (text) => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** O leitor de um documento já guardado */
export async function openReader(id, { onChange } = {}) {
  const doc = await docs.get(id);
  const blocks = doc && await docs.content(id);
  if (!doc || !blocks) {
    toast('O texto deste documento já não está guardado. Abra o arquivo de novo.', 4000);
    if (doc) { await docs.remove(id); onChange?.(); }
    return;
  }
  docs.touch(id);
  let first = 0; // primeiro bloco mostrado
  let last = 0; // depois do último bloco mostrado
  let position = Math.min(doc.position || 0, blocks.length - 1);
  let saveTimer = null;
  let observer = null;

  const text = el('article', { class: 'doc-reader' });
  const top = el('div', { class: 'doc-sentinel' });
  const bottom = el('div', { class: 'doc-sentinel' });
  const pageTag = (page) => el('div', { class: 'doc-page-tag', text: `Página ${page}` });

  // Blocos [from, to) com a indicação de página do PDF quando muda
  const nodesFor = (from, to) => {
    const out = [];
    for (let i = from; i < to; i += 1) {
      const block = blocks[i];
      if (block.page && i > 0 && blocks[i - 1].page !== block.page) out.push(pageTag(block.page));
      else if (block.page && i === 0 && block.page > 1) out.push(pageTag(block.page));
      out.push(blockNode(block, i));
    }
    return out;
  };

  const renderAround = (index) => {
    first = Math.max(0, index - 10);
    last = Math.min(blocks.length, index + CHUNK);
    clear(text);
    text.append(top, ...nodesFor(first, last), bottom);
  };

  const more = (direction) => {
    if (direction > 0 && last < blocks.length) {
      const to = Math.min(blocks.length, last + CHUNK);
      bottom.before(...nodesFor(last, to));
      last = to;
    } else if (direction < 0 && first > 0) {
      const from = Math.max(0, first - CHUNK);
      // O navegador mantém a posição do texto visível ao acrescentar por cima (scroll anchoring)
      top.after(...nodesFor(from, first));
      first = from;
    }
  };

  let scroller = null;
  const actions = (listening) => [
    { icon: listening ? 'stop' : 'sound', label: listening ? 'Parar a leitura' : 'Ouvir o documento', onclick: () => listen() },
    { icon: 'search', label: 'Procurar no texto', onclick: () => searchSheet() },
    { icon: 'link', label: 'Referências do documento', onclick: () => refsSheet() },
    { icon: 'palette', label: 'Cor da folha', onclick: () => paperSheet() }
  ];
  let listening = false;
  let page = null;
  const unsubscribe = speech.subscribe((snap) => {
    const mine = !!snap.active && snap.owner === 'doc';
    if (mine === listening) return;
    listening = mine;
    page?.setActions(actions(mine));
  });

  page = pushPage({
    title: doc.title,
    className: 'doc-reader-page',
    actions: actions(false),
    onClose: () => {
      unsubscribe();
      if (speech.isActive('doc')) speech.stop('doc');
      observer?.disconnect();
      clearTimeout(saveTimer);
      docs.setPosition(id, position);
      onChange?.();
    },
    render: (body, self) => {
      scroller = body;
      applyPaper(self.node);
      body.append(text);
      text.addEventListener('click', (event) => {
        const ref = event.target.closest('.doc-ref');
        if (ref) refSheet(ref.dataset.ref);
      });
      text.addEventListener('keydown', (event) => {
        const ref = event.target.closest?.('.doc-ref');
        if (ref && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); refSheet(ref.dataset.ref); }
      });
      // Onde se está a ler: o primeiro parágrafo no topo do ecrã
      body.addEventListener('scroll', () => {
        if (saveTimer) return;
        saveTimer = setTimeout(() => {
          saveTimer = null;
          if (!listening) position = visibleIndex();
          docs.setPosition(id, position);
        }, 500);
      }, { passive: true });
      observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => { if (entry.isIntersecting) more(entry.target === bottom ? 1 : -1); });
      }, { root: body, rootMargin: '1200px 0px' });
      observer.observe(top);
      observer.observe(bottom);
      renderAround(position);
      requestAnimationFrame(() => text.querySelector(`[data-index="${position}"]`)?.scrollIntoView({ block: 'start' }));
    }
  });

  // ---------- cor da folha ----------
  // A mesma paleta do editor do desktop; '' segue o tema do app
  function applyPaper(node = page?.node) {
    if (!node) return;
    const color = data.settings().docPaper || '';
    node.classList.toggle('doc-paper', !!color);
    node.classList.toggle('doc-paper-dark', !!color && Papers.isDark(color));
    if (color) {
      node.style.setProperty('--doc-paper', color);
      node.style.setProperty('--doc-ink', Papers.inkFor(color));
    } else {
      node.style.removeProperty('--doc-paper');
      node.style.removeProperty('--doc-ink');
    }
  }

  function paperSheet() {
    openSheet({
      title: 'Cor da folha para ler',
      content: (sheetBody) => {
        const current = String(data.settings().docPaper || '').toLowerCase();
        const choose = (color, button) => {
          data.setSettings({ docPaper: color });
          applyPaper();
          sheetBody.querySelectorAll('.paper-swatch').forEach((n) => n.classList.toggle('active', n === button));
        };
        const swatch = (color, name) => {
          const button = el('button', { class: `paper-swatch${current === color ? ' active' : ''}`, onclick: () => choose(color, button) }, [
            el('span', {
              class: `paper-chip${color ? '' : ' paper-chip-theme'}`,
              style: color ? `background:${color};color:${Papers.inkFor(color)}` : '',
              text: 'Aa'
            }),
            el('span', { text: name })
          ]);
          return button;
        };
        sheetBody.append(
          el('p', { class: 'muted paper-hint', text: 'Sem tela branca: as cores de leitura cansam menos a vista.' }),
          el('div', { class: 'paper-grid' }, [
            swatch('', 'Tema do app'),
            ...Papers.PAPERS.map(([key, color]) => swatch(color, Papers.NAMES[key] || key))
          ])
        );
      }
    });
  }

  /** O parágrafo no topo do ecrã */
  function visibleIndex() {
    if (!scroller) return position;
    const box = scroller.getBoundingClientRect();
    const node = document.elementFromPoint(box.left + box.width / 2, box.top + 24)?.closest?.('.doc-block');
    return node ? Number(node.dataset.index) || 0 : position;
  }

  // ---------- ouvir ----------
  // A voz no idioma do documento; as referências ditas por extenso ("João, capítulo 3, versículo 16")
  const language = SpeechText.guessLanguage(blocks.slice(0, 80).map((b) => b.text).join(' '));
  const spokenName = (bookId) => BOOK_BY_ID.get(bookId)?.[language] || bookName(bookId);

  function listenItems(from) {
    const items = [];
    for (let i = from; i < Math.min(blocks.length, from + LISTEN_STEP); i += 1) {
      const spans = [];
      let at = 0;
      linkReferences(blocks[i].text).forEach((part) => {
        if (part.ref) spans.push({ s: at, e: at + part.text.length, bookId: part.ref.bookId });
        at += part.text.length;
      });
      const said = SpeechText.spokenText(blocks[i].text, spans, { bookName: spokenName, language });
      items.push(...speech.itemsFrom(said, { index: i }));
    }
    return items;
  }

  function markReading(index) {
    text.querySelectorAll('.reading-block').forEach((n) => n.classList.remove('reading-block'));
    if (index === null || index === undefined) return;
    if (index < first || index >= last) renderAround(index);
    const node = text.querySelector(`[data-index="${index}"]`);
    if (!node) return;
    node.classList.add('reading-block');
    position = index;
    const box = node.getBoundingClientRect();
    const view = scroller?.getBoundingClientRect();
    if (view && (box.top < view.top + 40 || box.bottom > view.bottom - 120)) node.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  function listen(from = null) {
    if (speech.isActive('doc') && from === null) { speech.stop('doc'); return; }
    let next = from ?? visibleIndex();
    const firstItems = listenItems(next);
    next += LISTEN_STEP;
    const started = speech.play({
      owner: 'doc',
      title: doc.title,
      language,
      items: firstItems,
      onItem: (item) => markReading(item.index),
      onEnd: () => markReading(null),
      // Os parágrafos seguintes, aos poucos (um livro inteiro de uma vez seria muito)
      next: async () => {
        if (next >= blocks.length) return null;
        const items = listenItems(next);
        next += LISTEN_STEP;
        return { title: doc.title, items };
      }
    });
    if (!started) toast('Não há texto para ler a partir daqui.');
  }

  /** Ir a um parágrafo (da procura ou da lista de referências) e destacá-lo */
  function jumpTo(index, { ref } = {}) {
    if (index < first || index >= last) renderAround(index);
    const node = text.querySelector(`[data-index="${index}"]`);
    if (!node) return;
    node.scrollIntoView({ block: 'center' });
    const target = (ref && [...node.querySelectorAll('.doc-ref')].find((span) => span.dataset.ref === ref)) || node;
    target.classList.remove('doc-flash');
    void target.offsetWidth; // reinicia a animação
    target.classList.add('doc-flash');
    position = index;
  }

  function refsSheet() {
    // Cada referência uma vez, pela ordem em que aparece, com quantas vezes aparece
    const found = new Map();
    blocks.forEach((block, index) => {
      linkReferences(block.text).forEach((part) => {
        if (!part.ref) return;
        const name = label(part.ref.bookId, part.ref.chapter, part.ref.verses);
        const entry = found.get(name) || { name, index, count: 0 };
        entry.count += 1;
        found.set(name, entry);
      });
    });
    const list = [...found.values()];
    const sheet = openSheet({
      title: list.length ? `${list.length} ${list.length === 1 ? 'referência' : 'referências'}` : 'Referências',
      tall: list.length > 6,
      content: (body) => {
        if (!list.length) { body.append(emptyState('link', 'Sem referências', 'Não encontrei referências bíblicas neste documento.')); return; }
        body.append(el('p', { class: 'muted small', text: 'Toque para ver onde aparece no texto; o livro abre o versículo.' }));
        list.forEach((entry) => body.append(el('div', { class: 'doc-ref-row' }, [
          el('button', { class: 'doc-ref-main', onclick: () => { sheet.close(); jumpTo(entry.index, { ref: entry.name }); } }, [
            el('b', { text: entry.name }),
            entry.count > 1 ? el('span', { class: 'muted small', text: `${entry.count}×` }) : null
          ]),
          el('button', { class: 'icon-btn', icon: 'book', 'aria-label': `Ler ${entry.name}`, onclick: () => refSheet(entry.name) })
        ])));
      }
    });
  }

  function searchSheet() {
    const input = el('input', { class: 'field', type: 'search', placeholder: 'Palavra ou frase', enterkeyhint: 'search' });
    const results = el('div', { class: 'doc-search-results' });
    let timer = null;
    const run = () => {
      clear(results);
      const query = fold(input.value.trim());
      if (query.length < 2) return;
      let count = 0;
      for (let i = 0; i < blocks.length && count < 120; i += 1) {
        const folded = fold(blocks[i].text);
        const at = folded.indexOf(query);
        if (at < 0) continue;
        count += 1;
        const start = Math.max(0, at - 50);
        const original = blocks[i].text;
        results.append(el('button', { class: 'doc-search-hit', onclick: () => { sheet.close(); jumpTo(i); } }, [
          blocks[i].page ? el('small', { class: 'muted', text: `Página ${blocks[i].page}` }) : null,
          el('span', {}, [
            start > 0 ? '…' : '',
            original.slice(start, at),
            el('mark', { text: original.slice(at, at + query.length) }),
            original.slice(at + query.length, at + query.length + 90),
            at + query.length + 90 < original.length ? '…' : ''
          ])
        ]));
      }
      if (!count) results.append(el('p', { class: 'muted center', text: 'Nada encontrado.' }));
      else if (count >= 120) results.append(el('p', { class: 'muted small center', text: 'Mostrando os primeiros 120 resultados.' }));
    };
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 220); });
    const sheet = openSheet({
      title: 'Procurar no documento',
      tall: true,
      content: (body) => { body.append(input, results); setTimeout(() => input.focus(), 250); }
    });
  }

  return page;
}
