// Leitor: capítulo, seleção de versículos, barra de ações, escolha de livro/capítulo/versão

import { el, icon, clear, openSheet, toast, verseNodes, segmented } from './dom';
import * as bible from '../core/bible';
import * as data from '../core/data';
import { BOOKS, BOOK_BY_ID, bookName, bookAbbr, label } from '../core/refs';
import { chapterCommentary, loadCommentaries } from '../core/commentary';
import { chapterAlerts } from '../core/alerts';
import * as actions from './actions';
import * as speech from '../core/speech';
import { openCard } from './card';
import { chapterXrefs, xrefLabel } from '../core/xrefs';
import { noteReading } from '../core/reminders';
import { topicName, COLOR_NAMES } from './topics';

export function createReader(root) {
  const state = {
    bookId: data.settings().last?.bookId || 'joao',
    chapter: data.settings().last?.chapter || 1,
    verses: [],
    selected: new Set(),
    target: new Set(), // versículos pedidos (busca, favoritos…): ficam marcados até mudar de capítulo
    commentary: null,
    alerts: [],
    loading: 0
  };

  const bookButton = el('button', { class: 'pill strong', onclick: () => bookPicker() });
  const versionButton = el('button', { class: 'pill', onclick: () => versionPicker() });
  const listenButton = el('button', { class: 'icon-btn', 'aria-label': 'Ouvir o capítulo', onclick: () => (speech.isActive('reader') ? speech.stop('reader') : listen()) }, [icon('sound')]);
  const header = el('header', { class: 'top-bar' }, [
    bookButton,
    el('div', { class: 'spacer' }),
    versionButton,
    listenButton,
    el('button', { class: 'icon-btn', icon: 'type', 'aria-label': 'Tamanho do texto', onclick: () => textSheet() })
  ]);
  const scroller = el('div', { class: 'scroll reader-scroll' });
  const content = el('article', { class: 'chapter' });
  scroller.appendChild(content);

  const navPrev = el('button', { class: 'chapter-arrow prev', icon: 'left', 'aria-label': 'Capítulo anterior', onclick: () => step(-1) });
  const navNext = el('button', { class: 'chapter-arrow next', icon: 'right', 'aria-label': 'Próximo capítulo', onclick: () => step(1) });

  const actionLabel = el('div', { class: 'action-label' });
  const favButton = el('button', { class: 'act', onclick: () => toggleFavorite() }, [icon('star'), el('span', { text: 'Favorito' })]);
  const commentButton = el('button', { class: 'act', onclick: () => openSelectedCommentary() }, [icon('message'), el('span', { text: 'Comentário' })]);
  const alertButton = el('button', { class: 'act', onclick: () => openSelectedAlert() }, [icon('alert'), el('span', { text: 'Alerta' })]);
  const actionBar = el('div', { class: 'action-bar', 'aria-hidden': 'true' }, [
    el('div', { class: 'action-head' }, [
      actionLabel,
      el('button', { class: 'icon-btn small', icon: 'close', 'aria-label': 'Limpar seleção', onclick: () => clearSelection() })
    ]),
    el('div', { class: 'action-row' }, [
      el('button', { class: 'act', onclick: () => withSelection(actions.copyVerses) }, [icon('copy'), el('span', { text: 'Copiar' })]),
      el('button', { class: 'act', onclick: () => withSelection(actions.shareVerses) }, [icon('share'), el('span', { text: 'Compartilhar' })]),
      el('button', { class: 'act', onclick: () => highlightSheet() }, [icon('pen'), el('span', { text: 'Destacar' })]),
      favButton,
      el('button', { class: 'act', onclick: () => { const v = selectedList(); actions.compareSheet(state.bookId, state.chapter, v); } }, [icon('layers'), el('span', { text: 'Comparar' })]),
      commentButton,
      alertButton,
      el('button', { class: 'act', onclick: () => openSelectedXrefs() }, [icon('link'), el('span', { text: 'Referências' })]),
      el('button', { class: 'act', onclick: () => addSelectedXref() }, [icon('plus'), el('span', { text: 'Nova referência' })]),
      el('button', { class: 'act', onclick: () => { const v = selectedList(); clearSelection(); listen({ only: v }); } }, [icon('sound'), el('span', { text: 'Ouvir' })]),
      el('button', { class: 'act', onclick: () => { const v = selectedList(); clearSelection(); openCard(state.bookId, state.chapter, v); } }, [icon('image'), el('span', { text: 'Cartão' })]),
      el('button', { class: 'act accent', onclick: () => { const v = selectedList(); actions.addToSheet(state.bookId, state.chapter, v); clearSelection(); } }, [icon('plus'), el('span', { text: 'Adicionar a…' })])
    ])
  ]);

  root.append(header, scroller, navPrev, navNext, actionBar);

  // ---------- gestos: deslizar para mudar de capítulo ----------
  let touch = null;
  scroller.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { touch = null; return; }
    touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
  }, { passive: true });
  scroller.addEventListener('touchend', (e) => {
    if (!touch) return;
    const dx = e.changedTouches[0].clientX - touch.x;
    const dy = e.changedTouches[0].clientY - touch.y;
    const fast = Date.now() - touch.t < 600;
    touch = null;
    if (fast && Math.abs(dx) > 80 && Math.abs(dy) < 50 && !window.getSelection()?.toString()) step(dx < 0 ? 1 : -1);
  }, { passive: true });

  // ---------- carregar e desenhar ----------

  async function load({ verses = [], keepScroll = false } = {}) {
    const key = `${state.bookId}:${state.chapter}`;
    if (!readingNav && state.loadedKey && state.loadedKey !== key) speech.stop('reader');
    state.loadedKey = key;
    const ticket = ++state.loading;
    const versionId = data.settings().version;
    bookButton.textContent = `${bookName(state.bookId)} ${state.chapter}`;
    bookButton.appendChild(icon('down', 16));
    versionButton.textContent = versionId;
    clearSelection(true);

    let chapterVerses = [];
    let missing = false;
    try {
      const count = await bible.chapterCount(versionId, state.bookId);
      if (!count) missing = true;
      else {
        if (state.chapter > count) state.chapter = count;
        chapterVerses = await bible.getChapter(versionId, state.bookId, state.chapter);
      }
    } catch (error) {
      console.error(error);
      if (ticket === state.loading) renderError();
      return;
    }
    const [commentary, alerts, xrefs] = await Promise.all([
      chapterCommentary(state.bookId, state.chapter),
      chapterAlerts(state.bookId, state.chapter).catch(() => []),
      chapterXrefs(state.bookId, state.chapter).catch(() => ({}))
    ]);
    if (ticket !== state.loading) return;

    state.verses = chapterVerses;
    state.commentary = commentary;
    state.alerts = alerts || [];
    state.xrefs = xrefs || {};
    bookButton.firstChild.textContent = `${bookName(state.bookId)} ${state.chapter}`;
    data.setSettings({ last: { bookId: state.bookId, chapter: state.chapter } });
    if (!missing) {
      data.addHistory({ bookId: state.bookId, chapter: state.chapter, version: versionId });
      noteReading(state.bookId, state.chapter);
    }

    if (verses.length) state.target = new Set(verses.map(Number));
    else if (!keepScroll) state.target = new Set();

    if (missing) renderMissing(versionId); else render();
    if (verses.length && !missing) {
      const first = Math.min(...state.target);
      content.querySelectorAll('.v.target').forEach((n) => n.classList.add('flash'));
      setTimeout(() => content.querySelectorAll('.flash').forEach((n) => n.classList.remove('flash')), 2400);
      pinTo(first);
    } else if (!keepScroll) {
      unpin();
      scroller.scrollTop = 0;
    }
    updateArrows();
  }

  // ---------- ouvir (vozes do Android) ----------
  let readingNav = false; // a própria leitura está a passar para o capítulo seguinte

  function chapterItems(only = null) {
    const items = [];
    if (!only) items.push({ text: `${bookName(state.bookId)}, capítulo ${state.chapter}.` });
    state.verses.forEach(({ verse, text }) => {
      if (only && !only.includes(verse)) return;
      items.push(...speech.itemsFrom(text, { verse }));
    });
    return items;
  }

  function clearReading() {
    content.querySelectorAll('.v.reading').forEach((n) => n.classList.remove('reading'));
  }

  function markReading(item) {
    clearReading();
    if (!item?.verse) return;
    const node = content.querySelector(`[data-v="${item.verse}"]`);
    if (!node) return;
    node.classList.add('reading');
    const box = node.getBoundingClientRect();
    const area = scroller.getBoundingClientRect();
    if (box.top < area.top + 8 || box.bottom > area.bottom - 90) node.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  /** Lê o capítulo (e segue para o seguinte) ou só os versículos escolhidos */
  function listen({ only = null } = {}) {
    if (!state.verses.length) return;
    const versionId = data.settings().version;
    const language = bible.getVersion(versionId)?.language || 'pt';
    const titleOf = () => `${bookName(state.bookId)} ${state.chapter} · ${data.settings().version}`;
    speech.play({
      owner: 'reader',
      title: only ? `${label(state.bookId, state.chapter, only)} · ${versionId}` : titleOf(),
      language,
      items: chapterItems(only),
      onItem: markReading,
      onEnd: clearReading,
      next: only ? null : async () => {
        if (!speech.prefs().autoNext) return null;
        const target = await bible.neighbourChapter(data.settings().version, state.bookId, state.chapter, 1);
        if (!target) return null;
        readingNav = true;
        try {
          state.bookId = target.bookId;
          state.chapter = target.chapter;
          await load();
        } finally {
          readingNav = false;
        }
        return { title: titleOf(), items: chapterItems() };
      }
    });
  }

  speech.subscribe((snap) => {
    const mine = snap.active && snap.owner === 'reader';
    listenButton.replaceChildren(icon(mine ? 'stop' : 'sound'));
    listenButton.setAttribute('aria-label', mine ? 'Parar a leitura' : 'Ouvir o capítulo');
    listenButton.classList.toggle('on', mine);
  });

  // ---------- levar o versículo pedido para o topo ----------
  // No aparelho, a altura da área de leitura muda logo depois de abrir o capítulo
  // (o teclado da busca fecha, a janela ajusta-se, a fonte acaba de carregar).
  // Por isso a posição é reaplicada enquanto o layout mexer, até o usuário tocar no texto.
  let pin = null;

  function unpin() {
    if (!pin) return;
    pin.observer?.disconnect();
    clearTimeout(pin.timer);
    pin = null;
  }

  function revealVerse(verse) {
    const node = content.querySelector(`[data-v="${verse}"]`);
    if (!node) return;
    const offset = node.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    const margin = Math.min(96, scroller.clientHeight * 0.12);
    scroller.scrollTop = Math.max(0, scroller.scrollTop + offset - margin);
  }

  function pinTo(verse) {
    unpin();
    const current = { verse };
    pin = current;
    const apply = () => { if (pin === current) revealVerse(verse); };
    apply();
    requestAnimationFrame(apply);
    if ('ResizeObserver' in window) {
      current.observer = new ResizeObserver(apply);
      current.observer.observe(scroller);
      current.observer.observe(content);
    }
    document.fonts?.ready?.then(apply);
    current.timer = setTimeout(() => { if (pin === current) unpin(); }, 1500);
  }

  ['touchstart', 'wheel', 'keydown'].forEach((type) => scroller.addEventListener(type, unpin, { passive: true }));

  function render() {
    const settings = data.settings();
    const marks = data.chapterHighlights(state.bookId, state.chapter);
    state.userXrefs = data.chapterUserXrefs(state.bookId, state.chapter);
    const commented = state.commentary?.verses || {};
    const positiveList = state.commentary?.positive || [];
    const positiveByVerse = new Map();
    positiveList.forEach((p) => { if (!positiveByVerse.has(p.verse)) positiveByVerse.set(p.verse, p); });
    const hasVerseByVerse = Object.keys(commented).length > 0;
    const showAlerts = settings.alerts !== false;
    const alertByVerse = new Map();
    if (showAlerts) {
      (state.alerts || []).forEach((a) => { if (!alertByVerse.has(a.verse)) alertByVerse.set(a.verse, a); });
    }
    clear(content);
    content.classList.toggle('flow', !!settings.flow);
    content.appendChild(el('h1', { class: 'chapter-title' }, [
      el('span', { class: 'chapter-book', text: bookName(state.bookId) }),
      el('span', { class: 'chapter-number', text: state.chapter })
    ]));
    if (hasVerseByVerse || positiveList.length) {
      const firstVerse = hasVerseByVerse ? Object.keys(commented)[0] : positiveList[0].verse;
      const bannerText = hasVerseByVerse
        ? (positiveList.length
          ? 'Comentário verso a verso e Comentário Positivo neste capítulo. Toque aqui ou no balão ao lado do versículo.'
          : 'Comentário verso a verso neste capítulo. Toque aqui ou no balão ao lado do versículo.')
        : (positiveList.length === 1
          ? `Comentário Positivo neste capítulo (${positiveList[0].title}). Toque para ler.`
          : `${positiveList.length} estudos do Comentário Positivo neste capítulo. Toque para ler.`);
      content.appendChild(el('button', {
        class: 'commentary-banner',
        onclick: () => actions.commentarySheet(state.bookId, state.chapter, firstVerse)
      }, [icon('message', 18), el('span', { text: bannerText })]));
    }
    if (showAlerts && state.alerts.length) {
      const count = state.alerts.length;
      content.appendChild(el('button', {
        class: 'alert-banner',
        onclick: () => actions.alertSheet(state.bookId, state.chapter, state.alerts[0].verse)
      }, [icon('alert', 18), el('span', { text: count === 1 ? `Alerta de leitura comum neste capítulo (${state.alerts[0].title}). Toque para ver a correção.` : `${count} alertas de entendimentos comuns neste capítulo. Toque para ver as correções.` })]));
    }
    const body = el(settings.flow ? 'p' : 'div', { class: 'verses' });
    state.verses.forEach(({ verse, text }) => {
      const hasComment = Boolean(commented[String(verse)] || positiveByVerse.has(verse));
      const node = el(settings.flow ? 'span' : 'p', {
        class: `v${marks[verse] ? ` hl-${marks[verse]}` : ''}${state.target.has(verse) ? ' target' : ''}`,
        dataset: { v: verse },
        onclick: () => toggleVerse(verse)
      }, [
        el('sup', { class: 'vn', text: verse }),
        ...verseNodes(text),
        xrefLine(verse, settings),
        hasComment ? el('button', {
          class: 'cm', 'aria-label': `Comentário do versículo ${verse}`,
          onclick: (e) => { e.stopPropagation(); actions.commentarySheet(state.bookId, state.chapter, verse); }
        }, [icon('message', 15)]) : null,
        alertByVerse.has(verse) ? el('button', {
          class: 'al', 'aria-label': `Alerta de entendimento comum do versículo ${verse}`,
          onclick: (e) => { e.stopPropagation(); actions.alertSheet(state.bookId, state.chapter, verse); }
        }, [icon('alert', 15)]) : null
      ]);
      body.appendChild(node);
      if (settings.flow) body.appendChild(document.createTextNode(' '));
    });
    content.appendChild(body);
    const version = bible.getVersion(settings.version);
    content.appendChild(el('footer', { class: 'chapter-foot' }, [
      el('div', { class: 'chapter-nav' }, [
        el('button', { class: 'btn ghost', onclick: () => step(-1) }, [icon('left', 18), el('span', { text: 'Anterior' })]),
        el('button', { class: 'btn ghost', onclick: () => step(1) }, [el('span', { text: 'Próximo' }), icon('right', 18)])
      ]),
      version ? el('p', { class: 'attribution', text: version.attribution }) : null
    ]));
  }

  function renderMissing(versionId) {
    clear(content);
    const version = bible.getVersion(versionId);
    content.appendChild(el('div', { class: 'empty' }, [
      icon('book', 40),
      el('h3', { text: `${version?.name || versionId} não tem ${bookName(state.bookId)}` }),
      el('p', { text: version?.scope === 'nt' ? 'Esta versão só tem o Novo Testamento.' : 'Escolha outra versão para ler este livro.' }),
      el('button', { class: 'btn primary', text: 'Escolher versão', onclick: () => versionPicker() })
    ]));
  }

  function renderError() {
    clear(content);
    content.appendChild(el('div', { class: 'empty' }, [
      icon('book', 40), el('h3', { text: 'Não foi possível abrir o capítulo' }),
      el('button', { class: 'btn primary', text: 'Tentar de novo', onclick: () => load() })
    ]));
  }

  async function updateArrows() {
    const versionId = data.settings().version;
    const [prev, next] = await Promise.all([
      bible.neighbourChapter(versionId, state.bookId, state.chapter, -1).catch(() => null),
      bible.neighbourChapter(versionId, state.bookId, state.chapter, 1).catch(() => null)
    ]);
    navPrev.disabled = !prev;
    navNext.disabled = !next;
  }

  async function step(direction) {
    const target = await bible.neighbourChapter(data.settings().version, state.bookId, state.chapter, direction);
    if (!target) return;
    state.bookId = target.bookId;
    state.chapter = target.chapter;
    load();
  }

  // ---------- seleção ----------

  const selectedList = () => [...state.selected].sort((a, b) => a - b);

  function toggleVerse(verse) {
    if (window.getSelection()?.toString()) return;
    if (state.selected.has(verse)) state.selected.delete(verse); else state.selected.add(verse);
    content.querySelector(`[data-v="${verse}"]`)?.classList.toggle('sel', state.selected.has(verse));
    updateActionBar();
  }

  function clearSelection(silent = false) {
    state.selected.clear();
    content.querySelectorAll('.v.sel').forEach((n) => n.classList.remove('sel'));
    if (!silent) updateActionBar(); else actionBar.classList.remove('open');
  }

  function updateActionBar() {
    const verses = selectedList();
    const open = verses.length > 0;
    actionBar.classList.toggle('open', open);
    actionBar.setAttribute('aria-hidden', String(!open));
    document.body.classList.toggle('selecting', open);
    if (!open) return;
    const ref = label(state.bookId, state.chapter, verses);
    actionLabel.textContent = `${ref} · ${data.settings().version}`;
    favButton.classList.toggle('on', !!data.findFavorite(ref));
    const commented = state.commentary?.verses || {};
    const positiveList = state.commentary?.positive || [];
    const hasComment = verses.some((v) => commented[String(v)] || positiveList.some((p) => v >= p.verse && v <= (p.verseEnd || p.verse)));
    commentButton.hidden = !hasComment;
    const hasAlert = state.alerts.some((a) => verses.some((v) => v >= a.verse && v <= (a.verseEnd || a.verse)));
    alertButton.hidden = !hasAlert;
  }

  function withSelection(fn) {
    const verses = selectedList();
    if (!verses.length) return;
    fn(state.bookId, state.chapter, verses, data.settings().version).catch((error) => {
      console.error(error);
      toast('Não foi possível concluir');
    });
    clearSelection();
  }

  async function toggleFavorite() {
    const verses = selectedList();
    const ref = label(state.bookId, state.chapter, verses);
    const versionId = data.settings().version;
    const texts = await bible.getVerses(versionId, state.bookId, state.chapter, verses);
    const added = data.toggleFavorite({ ref, bookId: state.bookId, chapter: state.chapter, verses, version: versionId, text: texts.map((v) => v.text).join(' ') });
    toast(added ? 'Adicionado aos favoritos' : 'Removido dos favoritos');
    clearSelection();
  }

  function openSelectedCommentary() {
    const commented = state.commentary?.verses || {};
    const positiveList = state.commentary?.positive || [];
    const verse = selectedList().find((v) => commented[String(v)] || positiveList.some((p) => v >= p.verse && v <= (p.verseEnd || p.verse)));
    if (verse) actions.commentarySheet(state.bookId, state.chapter, verse);
  }

  function openSelectedAlert() {
    const verse = selectedList().find((v) => state.alerts.some((a) => v >= a.verse && v <= (a.verseEnd || a.verse)));
    if (verse) actions.alertSheet(state.bookId, state.chapter, verse);
  }

  /**
   * Destacar: o versículo recebe a cor do seu assunto (definida nos Ajustes). Com um só
   * assunto marca direto; com vários, ou sem nenhum, abre a folha para escolher.
   */
  function highlightSheet() {
    const verses = selectedList();
    const names = COLOR_NAMES;
    // Assuntos dos versículos escolhidos, os mais comuns primeiro
    const chapterTopics = data.topics.ofChapter(state.bookId, state.chapter);
    const count = new Map();
    verses.forEach((v) => (chapterTopics[v] || []).forEach((id) => count.set(id, (count.get(id) || 0) + 1)));
    const order = data.topics.topics.map((t) => t.id);
    const ids = [...count.keys()].sort((a, b) => count.get(b) - count.get(a) || order.indexOf(a) - order.indexOf(b));
    const marked = data.chapterHighlightTopics(state.bookId, state.chapter);
    const direct = ids.length === 1 && count.get(ids[0]) === verses.length ? ids[0] : null;
    if (direct && !verses.every((v) => marked[v] === direct)) {
      data.setHighlight(state.bookId, state.chapter, verses, data.topicColor(direct), direct);
      toast(`Destacado como «${topicName(direct)}»`);
      clearSelection();
      render();
      return;
    }
    const sheet = openSheet({
      title: `Destacar ${label(state.bookId, state.chapter, verses)}`,
      content: (body) => {
        if (ids.length) {
          body.appendChild(el('p', { class: 'muted small', text: 'Destacar com qual assunto?' }));
          ids.forEach((id) => body.appendChild(el('button', { class: 'option topic-option', onclick: () => apply(data.topicColor(id), id) }, [
            el('span', { class: `topic-dot hl-${data.topicColor(id)}` }), el('span', { text: topicName(id) })
          ])));
          body.appendChild(el('p', { class: 'muted small', text: 'Ou uma cor à escolha:' }));
        }
        body.appendChild(el('div', { class: 'swatches' }, [
          ...data.HIGHLIGHT_COLORS.map((color) => el('button', {
            class: `swatch hl-${color}`, 'aria-label': names[color], title: names[color],
            onclick: () => apply(color)
          })),
          el('button', { class: 'swatch none', 'aria-label': 'Remover destaque', onclick: () => apply(null) }, [icon('close', 18)])
        ]));
      }
    });
    function apply(color, topic = null) {
      data.setHighlight(state.bookId, state.chapter, verses, color, topic);
      sheet.close();
      clearSelection();
      render();
    }
  }

  // ---------- escolher livro e capítulo ----------

  async function bookPicker() {
    const versionId = data.settings().version;
    const available = new Map((await bible.availableBooks(versionId)).map((b) => [b.id, b.chapters]));
    const { byBook } = await loadCommentaries();
    openSheet({
      title: 'Livros',
      tall: true,
      className: 'book-sheet',
      content: (body, sheet) => {
        let testament = BOOK_BY_ID.get(state.bookId)?.testament === 'AT' ? 'AT' : 'NT';
        const grid = el('div', { class: 'book-grid' });
        const draw = () => {
          clear(grid);
          BOOKS.filter((b) => (testament === 'AT' ? b.testament === 'AT' : b.testament !== 'AT')).forEach((book) => {
            const chapters = available.get(book.id);
            grid.appendChild(el('button', {
              class: `book-cell ${book.id === state.bookId ? 'current' : ''} ${byBook.has(book.id) ? 'has-commentary' : ''}`,
              disabled: !chapters,
              onclick: () => chapterGrid(book.id, chapters)
            }, [el('b', { text: bookAbbr(book.id) }), el('span', { text: book.pt })]));
          });
        };
        const chapterGrid = (bookId, count) => {
          sheet.setTitle(bookName(bookId));
          clear(body);
          const chapterBox = el('div', { class: 'chapter-grid' });
          for (let c = 1; c <= count; c += 1) {
            chapterBox.appendChild(el('button', {
              class: `chapter-cell ${bookId === state.bookId && c === state.chapter ? 'current' : ''}`,
              text: c,
              onclick: () => { sheet.close(); goTo({ bookId, chapter: c }); }
            }));
          }
          body.append(
            el('button', { class: 'btn ghost back-link', onclick: () => { sheet.setTitle('Livros'); clear(body); body.append(tabs, grid); } }, [icon('left', 18), el('span', { text: 'Livros' })]),
            chapterBox
          );
          if (count === 1) { sheet.close(); goTo({ bookId, chapter: 1 }); }
        };
        const tabs = segmented([['AT', 'Antigo Testamento'], ['NT', 'Novo Testamento']], testament, (value) => { testament = value; draw(); });
        draw();
        body.append(tabs, grid);
      }
    });
  }

  function versionPicker() {
    const current = data.settings().version;
    const groups = { pt: 'Português', en: 'English', es: 'Español' };
    openSheet({
      title: 'Versão',
      tall: true,
      content: (body, sheet) => {
        Object.entries(groups).forEach(([lang, title]) => {
          body.appendChild(el('h3', { class: 'sheet-section', text: title }));
          bible.BIBLE_VERSIONS.filter((v) => v.language === lang).forEach((version) => {
            body.appendChild(el('button', {
              class: `option ${version.id === current ? 'current' : ''}`,
              onclick: () => { sheet.close(); setVersion(version.id); }
            }, [
              el('b', { text: version.id }),
              el('span', { text: version.name + (version.scope === 'nt' ? ' (só NT)' : '') }),
              version.id === current ? icon('check', 18) : null
            ]));
          });
        });
      }
    });
  }

  function setVersion(id) {
    if (!bible.getVersion(id)) return;
    data.setSettings({ version: id });
    load({ keepScroll: true });
  }

  // Referências cruzadas debaixo do versículo (como no QuickWord do desktop): as 3 mais votadas e "+N"
  const XREF_INLINE = 3;
  // As referências do utilizador vêm antes das do OpenBible e aparecem todas
  function xrefLine(verse, settings) {
    const own = state.userXrefs?.[verse] || [];
    const list = data.withoutOwnXrefs(state.xrefs?.[String(verse)], own);
    if (settings.xrefs === false || settings.flow || (!own.length && !list.length)) return null;
    const shown = list.slice(0, XREF_INLINE);
    const open = (index) => (event) => { event.stopPropagation(); openXrefs(verse, index); };
    return el('span', { class: 'xrefs' }, [
      ...own.map((x, i) => el('button', { class: 'xref user', text: xrefLabel(x), onclick: open(i) })),
      ...shown.map((x, i) => el('button', { class: 'xref', text: xrefLabel(x), onclick: open(own.length + i) })),
      list.length > shown.length ? el('button', { class: 'xref more', text: `+${list.length - shown.length}`, onclick: open(null) }) : null
    ]);
  }

  function openXrefs(verse, index = null, options = {}) {
    const bookId = state.bookId;
    const chapter = state.chapter;
    actions.xrefSheet(bookId, chapter, verse, state.xrefs?.[String(verse)] || [], index, {
      ...options,
      onChange: () => { if (state.bookId === bookId && state.chapter === chapter) render(); }
    });
  }

  async function openSelectedXrefs() {
    const [verse] = selectedList();
    if (!verse) return;
    clearSelection();
    openXrefs(verse, null);
  }

  /** Botão "Adicionar referência" da barra de seleção */
  function addSelectedXref() {
    const [verse] = selectedList();
    if (!verse) return;
    clearSelection();
    openXrefs(verse, null, { add: true });
  }

  function textSheet() {
    openSheet({
      title: 'Texto',
      content: (body) => {
        const settings = data.settings();
        const size = el('input', { type: 'range', min: 14, max: 30, step: 1, value: settings.fontSize, 'aria-label': 'Tamanho do texto' });
        size.addEventListener('input', () => {
          data.setSettings({ fontSize: Number(size.value) });
          document.documentElement.style.setProperty('--reader-size', `${size.value}px`);
        });
        const flow = el('input', { type: 'checkbox', checked: settings.flow });
        flow.addEventListener('change', () => { data.setSettings({ flow: flow.checked }); render(); });
        const xrefs = el('input', { type: 'checkbox', checked: settings.xrefs !== false });
        xrefs.addEventListener('change', () => { data.setSettings({ xrefs: xrefs.checked }); render(); });
        const alertsToggle = el('input', { type: 'checkbox', checked: settings.alerts !== false });
        alertsToggle.addEventListener('change', () => { data.setSettings({ alerts: alertsToggle.checked }); render(); });
        body.append(
          el('label', { class: 'setting' }, [el('span', { text: 'Tamanho' }), el('div', { class: 'range-row' }, [el('small', { text: 'A' }), size, el('b', { text: 'A' })])]),
          el('label', { class: 'setting row' }, [el('span', { text: 'Texto corrido (sem quebra entre versículos)' }), flow]),
          el('label', { class: 'setting row' }, [el('span', { text: 'Referências cruzadas debaixo de cada versículo' }), xrefs]),
          el('label', { class: 'setting row' }, [el('span', { text: 'Alertas de textos mal compreendidos' }), alertsToggle])
        );
      }
    });
  }

  function goTo({ bookId, chapter, verses = [] }) {
    if (!BOOK_BY_ID.has(bookId)) return;
    state.bookId = bookId;
    state.chapter = Number(chapter) || 1;
    load({ verses });
  }

  return {
    listen,
    goTo,
    setVersion,
    refresh: () => load({ keepScroll: true }),
    rerender: () => render(),
    clearSelection: () => { if (state.selected.size) { clearSelection(); return true; } return false; },
    current: () => ({ bookId: state.bookId, chapter: state.chapter }),
    scrollTop: () => scroller.scrollTop,
    restoreScroll: (y) => { scroller.scrollTop = y || 0; },
    start: async () => { await load({ keepScroll: true }); scroller.scrollTop = data.settings().scrollY || 0; }
  };
}
