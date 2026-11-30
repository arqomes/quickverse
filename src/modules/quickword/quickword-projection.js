// src/modules/quickword/quickword-projection.js - Aba "Projeção" (igreja)
//
// O técnico encontra o versículo (escrevendo a referência ou pela tabela dos livros),
// vê-o na pré-visualização e projeta-o no ecrã escolhido. Cada versículo é um
// diapositivo; as setas (ou o comando de apresentações) passam ao seguinte.
// Carregado antes de quickword-renderer.js, que chama window.QWProjection.create(ctx).
(() => {
  // Grupos de livros, como na "tabela periódica da Bíblia" (índices no catálogo 0..65)
  const GROUPS = [
    { key: 'law', from: 0, to: 4, color: '#8fb35a' },
    { key: 'history', from: 5, to: 16, color: '#c9a94a' },
    { key: 'poetry', from: 17, to: 21, color: '#5b9bd5' },
    { key: 'major', from: 22, to: 26, color: '#c0679a' },
    { key: 'minor', from: 27, to: 38, color: '#9a7cc7' },
    { key: 'gospels', from: 39, to: 42, color: '#e0703c' },
    { key: 'acts', from: 43, to: 43, color: '#e39a3b' },
    { key: 'pauline', from: 44, to: 56, color: '#d9b02f' },
    { key: 'general', from: 57, to: 64, color: '#4fa6a0' },
    { key: 'prophecy', from: 65, to: 65, color: '#b8574e' }
  ];
  const groupOf = (index) => GROUPS.find((g) => index >= g.from && index <= g.to) || GROUPS[0];

  const FONTS = ['Lora', 'Playfair Display', 'Cormorant Garamond', 'Montserrat', 'Cinzel', 'Georgia', 'Segoe UI', 'Arial'];
  const COLORS = ['#101418', '#000000', '#1d2b4a', '#2a1f3d', '#3a2a1a', '#12352a', '#5a1e1e'];
  const MAX_PART = 360;   // caracteres por diapositivo antes de partir um versículo longo

  const DEFAULT_STYLE = {
    background: { type: 'image', id: 'builtin:ceu.jpg' }, dim: 0.5, font: 'Lora', size: 7.5,
    color: '#ffffff', align: 'center', refPosition: 'bottom', shadow: true, liveOnEnter: true
  };

  const fold = (text) => String(text || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '');

  /** Parte um versículo longo em pedaços (por frases) */
  function splitLong(text) {
    if (text.length <= MAX_PART) return [text];
    const sentences = text.match(/[^.!?;:]+[.!?;:]*["”»)]*\s*/g) || [text];
    const parts = [];
    let chunk = '';
    sentences.forEach((s) => {
      if ((chunk + s).length > MAX_PART && chunk) { parts.push(chunk.trim()); chunk = ''; }
      chunk += s;
    });
    if (chunk.trim()) parts.push(chunk.trim());
    return parts;
  }

  function create(ctx) {
    const { api, el, t, toast, getBoot, getState, saveState, bookName, formatRef, plain } = ctx;

    /** Realça os termos (palavras inteiras, sem acentos nem maiúsculas) no texto */
    function highlight(text, terms) {
      let norm = '';
      const map = [];
      for (let i = 0; i < text.length; i += 1) {
        const piece = text[i].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
        for (let j = 0; j < piece.length; j += 1) { norm += piece[j]; map.push(i); }
      }
      const ranges = [];
      terms.filter(Boolean).forEach((term) => {
        const re = new RegExp(`(?<![\\p{L}\\p{N}])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu');
        for (const m of norm.matchAll(re)) ranges.push([map[m.index], map[m.index + m[0].length - 1] + 1]);
      });
      ranges.sort((a, b) => a[0] - b[0]);
      const nodes = [];
      let cursor = 0;
      ranges.forEach(([start, end]) => {
        if (start < cursor) return;
        nodes.push(text.slice(cursor, start), el('mark', { text: text.slice(start, end) }));
        cursor = end;
      });
      nodes.push(text.slice(cursor));
      return nodes;
    }
    const $ = (id) => document.getElementById(id);

    let built = false;
    let status = { open: false, displayId: null, displays: [] };
    let sizes = null;              // { bookId: [versos por capítulo] }
    let sizesVersion = null;
    let view = { level: 'books', bookId: null, chapter: null };
    let chapterCache = new Map();  // `${versão}|${livro}|${cap}` -> [{ verse, text }]
    // Diapositivos do capítulo em uso: [{ verse, part, total, text }]
    let deck = { key: null, bookId: null, chapter: null, slides: [] };
    let previewIndex = -1;
    let liveIndex = -1;
    let liveDeck = null;
    let blank = false;
    let clearText = false;
    const bgCache = new Map();
    // Caixa de procura: 'ref' (referência) ou 'words' (palavras no texto)
    let mode = 'ref';
    // Última pesquisa por palavras: { query, params, outcome, book, byBookCache }
    let search = null;

    const books = () => getBoot().books;
    const prefs = () => ({ ...DEFAULT_STYLE, ...(getState().projection || {}) });
    const savePrefs = (partial) => saveState({ projection: { ...prefs(), ...partial } });
    const version = () => {
      const wanted = prefs().version || getState().versions?.find((id) => getBoot().versions.some((v) => v.id === id));
      return getBoot().versions.find((v) => v.id === wanted)?.id || getBoot().versions[0].id;
    };
    const versionName = (id) => id;

    // ---------- dados ----------
    async function ensureSizes() {
      if (sizes && sizesVersion === version()) return sizes;
      sizesVersion = version();
      sizes = await api.chapterSizes(sizesVersion);
      return sizes;
    }

    async function chapterVerses(bookId, chapter) {
      const key = `${version()}|${bookId}|${chapter}`;
      if (!chapterCache.has(key)) {
        const passage = await api.getPassage({ versions: [version()], bookId, chapter });
        const column = passage.columns.find((c) => c.available);
        chapterCache.set(key, (column?.verses || []).map((v) => ({ verse: v.verse, text: plain(v.text) })));
      }
      return chapterCache.get(key);
    }

    async function loadDeck(bookId, chapter) {
      const key = `${version()}|${bookId}|${chapter}`;
      if (deck.key === key) return deck;
      const verses = await chapterVerses(bookId, chapter);
      const slides = [];
      verses.forEach(({ verse, text }) => {
        const parts = splitLong(text);
        parts.forEach((part, i) => slides.push({ verse, part: i + 1, total: parts.length, text: part }));
      });
      deck = { key, bookId, chapter, slides };
      return deck;
    }

    // ---------- diapositivos ----------
    async function backgroundSrc(bg) {
      if (bg?.type !== 'image' || !bg.id) return null;
      if (bg.id.startsWith('builtin:')) return `share-backgrounds/${bg.id.slice(8)}`;
      if (!bgCache.has(bg.id)) bgCache.set(bg.id, await api.shareBgGet(bg.id));
      return bgCache.get(bg.id);
    }

    function styleForWire() {
      const p = prefs();
      return { background: p.background, dim: p.dim, font: p.font, size: p.size, color: p.color, align: p.align, refPosition: p.refPosition, shadow: p.shadow };
    }

    function slideOf(d, index) {
      const s = d?.slides[index];
      if (!s) return null;
      return {
        reference: `${bookName(d.bookId)} ${d.chapter}:${s.verse}`,
        version: versionName(version()),
        text: s.text,
        part: s.total > 1 ? `${s.part}/${s.total}` : ''
      };
    }

    /** Desenha um palco de pré-visualização (o fundo com caminho local) */
    async function paint(stage, slide, extra = {}) {
      if (!stage) return;
      const style = styleForWire();
      const src = await backgroundSrc(style.background);
      const local = { ...style, background: src ? { type: 'image', src } : style.background.type === 'color' ? style.background : { type: 'color', value: '#101418' } };
      window.QWStage.render(stage, { ...(slide || {}), style: local, ...extra }, { animate: extra.animate });
    }

    function sendLive() {
      const slide = liveIndex >= 0 ? slideOf(liveDeck, liveIndex) : null;
      api.projShow({ ...(slide || { text: '' }), style: styleForWire(), blank, clear: clearText || !slide });
      // Na aba, o "No ecrã" muda logo (a transição suave fica só no ecrã projetado)
      paint($('pj-live-stage'), slide, { blank, clear: clearText || !slide });
      renderLiveInfo();
    }

    function renderPreview() {
      const slide = previewIndex >= 0 ? slideOf(deck, previewIndex) : null;
      paint($('pj-preview-stage'), slide, { clear: !slide });
      const info = $('pj-preview-ref');
      if (info) info.textContent = slide ? `${slide.reference}${slide.part ? ` (${slide.part})` : ''}` : t('qw.proj.nothingSelected');
      const go = $('pj-go');
      if (go) go.disabled = !slide;
      document.querySelectorAll('.pj-verse').forEach((node) => {
        node.classList.toggle('selected', deck.slides[previewIndex]?.verse === Number(node.dataset.verse) && deck.bookId === view.bookId && deck.chapter === view.chapter);
      });
      markResults();
    }

    /** Resultados da pesquisa: marca o que está na pré-visualização e no ecrã */
    function markResults() {
      const keyOf = (d, i) => (d && d.slides[i] ? `${d.bookId}|${d.chapter}|${d.slides[i].verse}` : '');
      const selected = keyOf(deck, previewIndex);
      const live = liveIndex >= 0 ? keyOf(liveDeck, liveIndex) : '';
      document.querySelectorAll('.pj-result').forEach((node) => {
        node.classList.toggle('selected', node.dataset.key === selected);
        node.classList.toggle('live', node.dataset.key === live);
      });
    }

    function renderLiveInfo() {
      const slide = liveIndex >= 0 ? slideOf(liveDeck, liveIndex) : null;
      const info = $('pj-live-ref');
      if (info) {
        info.textContent = slide ? `${slide.reference}${slide.part ? ` (${slide.part})` : ''}` : t('qw.proj.nothingLive');
      }
      const pos = $('pj-live-pos');
      if (pos) pos.textContent = slide ? `${liveIndex + 1} / ${liveDeck.slides.length}` : '';
      $('pj-prev')?.toggleAttribute('disabled', !slide || liveIndex <= 0);
      $('pj-next')?.toggleAttribute('disabled', !slide || liveIndex >= liveDeck.slides.length - 1);
      $('pj-black')?.classList.toggle('active', blank);
      $('pj-clear')?.classList.toggle('active', clearText);
      document.querySelectorAll('.pj-verse').forEach((node) => {
        node.classList.toggle('live', !!slide && liveDeck.bookId === view.bookId && liveDeck.chapter === view.chapter && liveDeck.slides[liveIndex]?.verse === Number(node.dataset.verse));
      });
      markResults();
    }

    /** Seleciona (pré-visualização) um versículo; live: projeta logo.
     *  navigate: false mantém a lista atual (ex.: resultados da pesquisa) */
    async function select(bookId, chapter, verse = 1, { live = false, history = true, verseEnd = null, navigate = true } = {}) {
      const d = await loadDeck(bookId, chapter);
      if (!d.slides.length) { toast(t('qw.bible.notInVersion')); return; }
      const index = Math.max(0, d.slides.findIndex((s) => s.verse >= (verse || 1)));
      previewIndex = index;
      if (navigate && (view.level !== 'verses' || view.bookId !== bookId || view.chapter !== chapter)) await showVerses(bookId, chapter);
      renderPreview();
      if (navigate) $(`pj-v-${d.slides[index].verse}`)?.scrollIntoView({ block: 'nearest' });
      if (live) project({ history, verseEnd });
    }

    /** Leva a pré-visualização para o ecrã */
    function project({ history = true, verseEnd = null } = {}) {
      if (previewIndex < 0 || !deck.slides[previewIndex]) return;
      liveDeck = deck;
      liveIndex = previewIndex;
      blank = false;
      clearText = false;
      if (!status.open) openProjection();
      sendLive();
      if (history) addHistory(deck.bookId, deck.chapter, deck.slides[liveIndex].verse, verseEnd);
      // A pré-visualização passa a mostrar o que vem a seguir
      if (liveIndex < deck.slides.length - 1) {
        previewIndex = liveIndex + 1;
        renderPreview();
      }
    }

    function step(delta) {
      if (!liveDeck || liveIndex < 0) return;
      const next = Math.min(liveDeck.slides.length - 1, Math.max(0, liveIndex + delta));
      if (next === liveIndex) return;
      liveIndex = next;
      clearText = false;
      sendLive();
      // A pré-visualização acompanha (mostra o que vem a seguir)
      if (deck === liveDeck) {
        previewIndex = Math.min(liveDeck.slides.length - 1, liveIndex + 1);
        renderPreview();
      }
    }

    // ---------- histórico ----------
    function addHistory(bookId, chapter, verse, verseEnd) {
      const list = (getState().projHistory || []).filter((h) => !(h.bookId === bookId && h.chapter === chapter && h.verse === verse));
      list.unshift({ bookId, chapter, verse, verseEnd, at: new Date().toISOString() });
      saveState({ projHistory: list.slice(0, 40) });
      renderHistory();
    }

    async function clearHistory() {
      if (!(getState().projHistory || []).length) return;
      if (!(await api.confirm(t('qw.proj.historyClearConfirm')))) return;
      saveState({ projHistory: [] });
      renderHistory();
      toast(t('qw.proj.historyCleared'));
    }

    function renderHistory() {
      const box = $('pj-history');
      if (!box) return;
      const list = getState().projHistory || [];
      box.innerHTML = '';
      if (!list.length) { box.appendChild(el('p', { class: 'muted small pj-empty', text: t('qw.proj.historyEmpty') })); return; }
      box.appendChild(el('div', { class: 'pj-history-head' }, [
        el('span', { class: 'muted small', text: t('qw.proj.historyCount', { count: list.length }) }),
        el('button', { class: 'btn btn-ghost', id: 'pj-history-clear', icon: 'trash', text: t('qw.proj.historyClear'), onclick: clearHistory })
      ]));
      list.forEach((h) => {
        const verses = !h.verse ? [] : h.verseEnd && h.verseEnd > h.verse
          ? Array.from({ length: h.verseEnd - h.verse + 1 }, (_, k) => h.verse + k)
          : [h.verse];
        const label = formatRef(h.bookId, h.chapter, verses);
        const time = h.at ? new Date(h.at).toLocaleTimeString(getBoot().dateLocale, { hour: '2-digit', minute: '2-digit' }) : '';
        box.appendChild(el('div', { class: 'pj-history-item' }, [
          el('button', { class: 'pj-history-ref', title: t('qw.proj.historyPreview'), text: label, onclick: () => select(h.bookId, h.chapter, h.verse || 1, { history: false }) }),
          el('span', { class: 'muted small', text: time }),
          el('button', { class: 'icon-btn', title: t('qw.proj.projectNow'), icon: 'play', onclick: () => select(h.bookId, h.chapter, h.verse || 1, { live: true, history: true, verseEnd: h.verseEnd }) })
        ]));
      });
    }

    // ---------- navegação: livros, capítulos, versículos ----------
    function crumbs() {
      const box = $('pj-crumbs');
      if (!box) return;
      box.innerHTML = '';
      const add = (text, onclick) => box.appendChild(el('button', { class: 'pj-crumb', text, onclick }));
      add(t('qw.proj.books'), () => showBooks());
      if (view.level === 'search' && search) {
        box.appendChild(el('span', { class: 'pj-crumb-sep', text: '›' }));
        add(t('qw.proj.searchCrumb', { query: search.query }), () => showResults());
        return;
      }
      if (view.bookId) { box.appendChild(el('span', { class: 'pj-crumb-sep', text: '›' })); add(bookName(view.bookId), () => showChapters(view.bookId)); }
      if (view.chapter) { box.appendChild(el('span', { class: 'pj-crumb-sep', text: '›' })); add(String(view.chapter), () => showVerses(view.bookId, view.chapter)); }
    }

    function showBooks(filter = '') {
      view = { level: 'books', bookId: null, chapter: null };
      crumbs();
      const box = $('pj-browser');
      box.innerHTML = '';
      const f = fold(filter);
      const tile = (book, index) => {
        const g = groupOf(index);
        const match = !f || fold(book.name).startsWith(f) || fold(book.short).startsWith(f);
        return el('button', {
          class: `pj-book${match ? '' : ' dim'}`, style: `--pj-color:${g.color}`, title: book.name,
          'data-book': book.id,
          onclick: () => showChapters(book.id)
        }, [
          el('span', { class: 'pj-book-abbr', text: book.short }),
          el('span', { class: 'pj-book-name', text: book.name })
        ]);
      };
      const all = books();
      const section = (title, list, offset) => el('div', { class: 'pj-testament' }, [
        el('div', { class: 'eyebrow', text: title }),
        el('div', { class: 'pj-books' }, list.map((b, i) => tile(b, i + offset)))
      ]);
      box.append(
        section(t('qw.proj.ot'), all.slice(0, 39), 0),
        section(t('qw.proj.nt'), all.slice(39), 39),
        el('div', { class: 'pj-legend' }, GROUPS.map((g) => el('span', { class: 'pj-legend-item', style: `--pj-color:${g.color}` }, [el('i'), t(`qw.proj.group.${g.key}`)])))
      );
    }

    async function showChapters(bookId) {
      await ensureSizes();
      view = { level: 'chapters', bookId, chapter: null };
      crumbs();
      const box = $('pj-browser');
      box.innerHTML = '';
      const count = (sizes[bookId] || []).length;
      const index = books().findIndex((b) => b.id === bookId);
      box.appendChild(el('div', { class: 'pj-grid-title', style: `--pj-color:${groupOf(index).color}` }, [el('h2', { text: bookName(bookId) }), el('span', { class: 'muted', text: t('qw.proj.chapters', { count }) })]));
      // Livro com um só capítulo: vai direto aos versículos
      if (count === 1) { showVerses(bookId, 1); return; }
      box.appendChild(el('div', { class: 'pj-numbers' }, Array.from({ length: count }, (_, i) => el('button', {
        class: 'pj-number', text: String(i + 1), onclick: () => showVerses(bookId, i + 1)
      }))));
    }

    async function showVerses(bookId, chapter) {
      view = { level: 'verses', bookId, chapter };
      crumbs();
      const box = $('pj-browser');
      box.innerHTML = '';
      const verses = await chapterVerses(bookId, chapter);
      const chapters = (await ensureSizes())[bookId]?.length || 0;
      box.appendChild(el('div', { class: 'pj-grid-title' }, [
        el('h2', { text: `${bookName(bookId)} ${chapter}` }),
        el('div', { class: 'pj-chapter-nav' }, [
          chapter > 1 ? el('button', { class: 'btn btn-ghost', icon: 'chevronLeft', title: t('qw.bible.prev'), onclick: () => showVerses(bookId, chapter - 1) }) : null,
          chapter < chapters ? el('button', { class: 'btn btn-ghost', icon: 'chevronRight', title: t('qw.bible.next'), onclick: () => showVerses(bookId, chapter + 1) }) : null
        ])
      ]));
      box.appendChild(el('p', { class: 'muted small pj-hint', text: t('qw.proj.versesHint') }));
      box.appendChild(el('div', { class: 'pj-verses' }, verses.map(({ verse, text }) => el('button', {
        class: 'pj-verse', id: `pj-v-${verse}`, 'data-verse': verse,
        onclick: () => select(bookId, chapter, verse, { history: false }),
        ondblclick: () => select(bookId, chapter, verse, { live: true })
      }, [el('span', { class: 'pj-verse-num', text: String(verse) }), el('span', { class: 'pj-verse-text', text })]))));
      renderPreview();
      renderLiveInfo();
    }

    // ---------- pesquisa por palavras ----------
    async function runWordSearch(text) {
      const query = text.trim();
      if (!query) return;
      // Entre aspas: procura a frase exata
      const phrase = /^["“«].+["”»]$/.test(query);
      // Palavras inteiras: "do" não deve apanhar "todos" ou "dor"
      const params = { query: phrase ? query.slice(1, -1) : query, version: version(), scope: 'all', mode: phrase ? 'phrase' : 'all', wholeWord: true };
      view = { level: 'search', bookId: null, chapter: null };
      search = { query, params, outcome: null, book: null, byBook: new Map() };
      crumbs();
      const box = $('pj-browser');
      box.replaceChildren(el('p', { class: 'muted pj-hint', text: t('qw.loading') }));
      const current = search;
      const outcome = await api.search(params);
      if (search !== current) return;   // entretanto fez-se outra pesquisa
      if (outcome.type === 'reference') {
        // Algo como "Rm 8:28" escrito no modo palavras: vai direto ao versículo
        const r = outcome.reference;
        await select(r.bookId, r.chapter || 1, r.verse || 1, { live: !!r.verse && prefs().liveOnEnter, verseEnd: r.verseEnd, history: !!r.verse });
        return;
      }
      search.outcome = outcome;
      showResults();
    }

    async function pickResultBook(id) {
      const s = search;
      if (!s?.outcome) return;
      s.book = id;
      const truncated = s.outcome.total > s.outcome.results.length;
      if (id && truncated && !s.byBook.has(id)) {
        const inBook = await api.search({ ...s.params, scope: id });
        if (search !== s) return;
        s.byBook.set(id, inBook.type === 'results' ? inBook : { total: 0, results: [] });
      }
      showResults();
    }

    function showResults() {
      if (!search) { showBooks(); return; }
      view = { level: 'search', bookId: null, chapter: null };
      crumbs();
      const box = $('pj-browser');
      box.innerHTML = '';
      const { outcome, book } = search;
      if (!outcome) { box.appendChild(el('p', { class: 'muted pj-hint', text: t('qw.loading') })); return; }
      if (!outcome.total) {
        box.appendChild(el('div', { class: 'pj-noresults' }, [
          el('p', { text: t('qw.search.none') }),
          el('p', { class: 'muted small', text: t('qw.proj.wordsTip') })
        ]));
        return;
      }
      const inBook = book ? search.byBook.get(book) : null;
      const shown = inBook ? inBook.results : outcome.results.filter((r) => !book || r.bookId === book);
      const available = book ? (outcome.byBook[book] || shown.length) : outcome.total;
      box.appendChild(el('div', { class: 'pj-grid-title' }, [
        el('h2', { text: `“${search.query.replace(/^["“«]|["”»]$/g, '')}”` }),
        el('span', { class: 'muted', text: available > shown.length ? t('qw.search.resultsLimited', { total: available, shown: shown.length }) : t('qw.search.results', { total: available }) })
      ]));
      // Filtro por livro (com os livros pela ordem da Bíblia)
      const ids = Object.keys(outcome.byBook);
      if (ids.length > 1) {
        const order = new Map(books().map((b, i) => [b.id, i]));
        ids.sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99));
        const chip = (id, label, count) => el('button', {
          class: `pj-chip${(book || null) === id ? ' active' : ''}`, title: id ? bookName(id) : '',
          onclick: () => pickResultBook(id)
        }, [el('span', { text: label }), el('b', { text: String(count) })]);
        box.appendChild(el('div', { class: 'pj-chips' }, [
          chip(null, t('qw.search.allBooks'), outcome.total),
          ...ids.map((id) => chip(id, books().find((b) => b.id === id)?.short || bookName(id), outcome.byBook[id]))
        ]));
      }
      box.appendChild(el('p', { class: 'muted small pj-hint', text: t('qw.proj.versesHint') }));
      const terms = outcome.terms || [];
      box.appendChild(el('div', { class: 'pj-results' }, shown.map((r) => {
        const text = plain(r.text);
        return el('div', {
          class: 'pj-result', 'data-key': `${r.bookId}|${r.chapter}|${r.verse}`, tabindex: '0',
          onclick: () => select(r.bookId, r.chapter, r.verse, { history: false, navigate: false }),
          ondblclick: () => select(r.bookId, r.chapter, r.verse, { live: true, navigate: false }),
          onkeydown: (event) => { if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); select(r.bookId, r.chapter, r.verse, { live: true, navigate: false }); } }
        }, [
          el('div', { class: 'pj-result-head' }, [
            el('span', { class: 'pj-result-ref', text: `${bookName(r.bookId)} ${r.chapter}:${r.verse}` }),
            el('button', {
              class: 'pj-result-open', text: t('qw.proj.openChapter'), title: t('qw.proj.openChapter'),
              onclick: (event) => { event.stopPropagation(); select(r.bookId, r.chapter, r.verse, { history: false }); }
            })
          ]),
          el('div', { class: 'pj-result-text' }, highlight(text, terms))
        ]);
      })));
      markResults();
    }

    function setMode(next, { focus = true } = {}) {
      mode = next;
      document.querySelectorAll('.pj-mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
      const input = $('pj-ref');
      if (input) {
        input.placeholder = t(mode === 'words' ? 'qw.proj.wordsPlaceholder' : 'qw.proj.refPlaceholder');
        if (focus) { input.focus(); input.select(); }
      }
      if (mode === 'ref' && view.level === 'books') showBooks(input?.value || '');
    }

    function submit() {
      const text = $('pj-ref').value.trim();
      if (!text) return;
      if (mode === 'words') { $('pj-ref').select(); runWordSearch(text); return; }
      submitReference();
    }

    // ---------- referência escrita ----------
    async function submitReference() {
      const input = $('pj-ref');
      const text = input.value.trim();
      if (!text) return;
      const target = await api.resolveReference(text);
      if (target?.bookId) {
        input.select();
        if (!target.verse) {
          // Só o capítulo (ou só o livro): mostrar os versículos para escolher
          await showVerses(target.bookId, target.chapter || 1);
          await select(target.bookId, target.chapter || 1, 1, { history: false });
          return;
        }
        await select(target.bookId, target.chapter, target.verse, { live: prefs().liveOnEnter, verseEnd: target.verseEnd });
        return;
      }
      // Só o nome de um livro ("Jo", "Romanos")
      const f = fold(text);
      const book = books().find((b) => fold(b.short) === f) || books().find((b) => fold(b.name).startsWith(f));
      if (book) { input.select(); showChapters(book.id); return; }
      // Não é referência nem livro: procura as palavras no texto
      if (/\p{L}{2,}/u.test(text)) {
        setMode('words', { focus: false });
        input.select();
        runWordSearch(text);
        return;
      }
      toast(t('qw.bible.notFound', { ref: text }));
    }

    // ---------- ecrã de projeção ----------
    function renderDisplays() {
      const select = $('pj-display');
      if (!select) return;
      const wanted = status.displayId ?? prefs().displayId;
      select.innerHTML = '';
      status.displays.forEach((d) => select.appendChild(el('option', {
        value: String(d.id),
        selected: d.id === wanted || (!wanted && !d.primary),
        text: `${t('qw.proj.screen', { n: d.index })}${d.primary ? ` (${t('qw.proj.primary')})` : ''} · ${d.width}×${d.height}`
      })));
      const toggle = $('pj-open');
      if (toggle) {
        toggle.replaceChildren(window.QWIcons.svg(status.open ? 'close' : 'play'), document.createTextNode(t(status.open ? 'qw.proj.close' : 'qw.proj.open')));
        toggle.classList.toggle('active', status.open);
      }
      const dot = $('pj-status');
      if (dot) {
        dot.classList.toggle('on', status.open);
        dot.textContent = status.open ? t('qw.proj.onAir') : t('qw.proj.offAir');
      }
      const warn = $('pj-same-screen');
      if (warn) {
        const chosen = status.displays.find((d) => String(d.id) === select.value);
        warn.classList.toggle('hidden', !(chosen?.primary && status.displays.length > 1));
      }
    }

    async function openProjection() {
      const id = Number($('pj-display')?.value) || null;
      savePrefs({ displayId: id });
      status = await api.projOpen(id);
      renderDisplays();
      sendLive();
    }

    async function toggleProjection() {
      if (status.open) { status = await api.projClose(); renderDisplays(); return; }
      openProjection();
    }

    // ---------- aparência ----------
    async function renderAppearance() {
      const box = $('pj-appearance');
      if (!box) return;
      const p = prefs();
      box.innerHTML = '';
      const bgs = await api.shareBackgrounds().catch(() => ({ builtin: [], user: [] }));
      const isBg = (bg) => p.background?.type === bg.type && (bg.type === 'image' ? p.background.id === bg.id : p.background.value === bg.value);
      const setStyle = (partial) => { savePrefs(partial); sendLive(); renderPreview(); renderAppearance(); };
      const thumbs = [
        ...bgs.builtin.map((b) => ({ bg: { type: 'image', id: b.id }, src: b.src, name: b.name })),
        ...bgs.user.map((b) => ({ bg: { type: 'image', id: b.id }, src: b.thumb, name: '' })),
        ...COLORS.map((c) => ({ bg: { type: 'color', value: c }, color: c }))
      ];
      const range = (value, min, max, stepValue, onInput) => {
        const input = el('input', { type: 'range', min, max, step: stepValue, value });
        input.addEventListener('input', () => onInput(Number(input.value)));
        input.addEventListener('change', () => renderAppearance());
        return input;
      };
      const fontSelect = el('select', {}, FONTS.map((f) => el('option', { value: f, text: f, selected: f === p.font, style: `font-family:"${f}"` })));
      fontSelect.addEventListener('change', () => setStyle({ font: fontSelect.value }));
      const color = el('input', { type: 'color', value: p.color });
      color.addEventListener('input', () => { savePrefs({ color: color.value }); sendLive(); renderPreview(); });
      const choice = (key, value, options) => el('div', { class: 'pj-seg' }, options.map(([v, label]) => el('button', {
        class: `pj-seg-btn${value === v ? ' active' : ''}`, text: label, onclick: () => setStyle({ [key]: v })
      })));
      const check = (key, value, label) => {
        const input = el('input', { type: 'checkbox', checked: value });
        input.addEventListener('change', () => setStyle({ [key]: input.checked }));
        return el('label', { class: 'pj-check' }, [input, el('span', { text: label })]);
      };

      box.append(
        el('div', { class: 'pj-field-title', text: t('qw.proj.background') }),
        el('div', { class: 'pj-bgs' }, [
          ...thumbs.map((item) => el('button', {
            class: `pj-bg${isBg(item.bg) ? ' active' : ''}`, title: item.name || '',
            style: item.color ? `background:${item.color}` : `background-image:url("${item.src}")`,
            onclick: () => setStyle({ background: item.bg })
          })),
          el('button', { class: 'pj-bg pj-bg-add', title: t('qw.proj.importBg'), text: '+', onclick: async () => {
            const result = await api.shareBgImport();
            if (result?.ok) setStyle({ background: { type: 'image', id: result.item.id } });
          } })
        ]),
        el('label', { class: 'pj-row' }, [el('span', { text: t('qw.proj.dim') }), range(p.dim, 0, 0.9, 0.05, (v) => { savePrefs({ dim: v }); sendLive(); renderPreview(); })]),
        el('div', { class: 'pj-field-title', text: t('qw.proj.text') }),
        el('label', { class: 'pj-row' }, [el('span', { text: t('qw.proj.font') }), fontSelect]),
        el('label', { class: 'pj-row' }, [el('span', { text: t('qw.proj.size') }), range(p.size, 3, 14, 0.5, (v) => { savePrefs({ size: v }); sendLive(); renderPreview(); })]),
        el('label', { class: 'pj-row' }, [el('span', { text: t('qw.proj.color') }), color]),
        el('div', { class: 'pj-row' }, [el('span', { text: t('qw.proj.align') }), choice('align', p.align, [['center', t('qw.proj.alignCenter')], ['left', t('qw.proj.alignLeft')]])]),
        el('div', { class: 'pj-row' }, [el('span', { text: t('qw.proj.reference') }), choice('refPosition', p.refPosition, [['bottom', t('qw.proj.refBottom')], ['top', t('qw.proj.refTop')], ['none', t('qw.proj.refNone')]])]),
        check('shadow', p.shadow, t('qw.proj.shadow')),
        check('liveOnEnter', p.liveOnEnter, t('qw.proj.liveOnEnter'))
      );
    }

    // ---------- instruções ----------
    // Cada secção: um título e uma lista (uma linha por passo); [Tecla] vira <kbd>
    function renderHelp() {
      const box = $('pj-help');
      if (!box || box.childElementCount) return;
      const line = (text) => el('li', {}, text.split(/(\[[^\]]+\])/).filter(Boolean).map((part) => (/^\[.+\]$/.test(part) ? el('kbd', { text: part.slice(1, -1) }) : part)));
      ['project', 'esc', 'same'].forEach((key) => {
        box.append(
          el('div', { class: 'pj-field-title', text: t(`qw.proj.help.${key}Title`) }),
          el(key === 'project' ? 'ol' : 'ul', { class: 'pj-help-list' }, t(`qw.proj.help.${key}`).split('\n').map(line))
        );
      });
    }

    // ---------- construção da aba ----------
    function build() {
      const root = $('projection-view');
      const versionSelect = el('select', { id: 'pj-version', title: t('qw.search.version') });
      ctx.versionOptions(versionSelect, version());
      versionSelect.addEventListener('change', async () => {
        savePrefs({ version: versionSelect.value });
        deck = { key: null, slides: [] };
        if (view.level === 'verses') await showVerses(view.bookId, view.chapter);
        else if (view.level === 'chapters') await showChapters(view.bookId);
        else if (view.level === 'search' && search) await runWordSearch(search.query);
        if (liveDeck && liveIndex >= 0) {
          const verse = liveDeck.slides[liveIndex].verse;
          liveDeck = await loadDeck(liveDeck.bookId, liveDeck.chapter);
          liveIndex = Math.max(0, liveDeck.slides.findIndex((s) => s.verse >= verse));
          sendLive();
        }
      });
      const refInput = el('input', { type: 'text', id: 'pj-ref', autocomplete: 'off', spellcheck: 'false', placeholder: t('qw.proj.refPlaceholder') });
      refInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') { event.preventDefault(); submit(); }
        if (event.key === 'Escape') {
          refInput.value = '';
          if (view.level === 'books' || view.level === 'search') { search = null; showBooks(); }
        }
        // Tab alterna entre referência e palavras (sem sair da caixa)
        if (event.key === 'Tab' && !event.shiftKey && !event.ctrlKey && !event.altKey) {
          event.preventDefault();
          setMode(mode === 'ref' ? 'words' : 'ref');
        }
      });
      // Escrever o início de um nome destaca os livros na tabela
      refInput.addEventListener('input', () => {
        if (mode === 'ref' && view.level === 'books' && !/\d.*\s*\d/.test(refInput.value)) showBooks(/^\d?\s*[^\d\s:]*$/.test(refInput.value.trim()) ? refInput.value : '');
      });
      const modeBtn = (value, label, icon) => el('button', {
        type: 'button', class: `pj-mode-btn${mode === value ? ' active' : ''}`, 'data-mode': value, icon, text: label,
        title: t('qw.proj.modeTitle'), onclick: () => setMode(value)
      });
      const display = el('select', { id: 'pj-display', title: t('qw.proj.screenTitle') });
      display.addEventListener('change', () => {
        savePrefs({ displayId: Number(display.value) });
        if (status.open) openProjection();
        else renderDisplays();
      });

      // Em cima: pré-visualização · comandos · no ecrã. Em baixo: procura e livros.
      // À direita, a toda a altura: histórico e aparência (com scroll próprio, para
      // nunca empurrar os palcos).
      const monitor = (label, refId, stageId, live = false) => el('div', { class: `pj-monitor${live ? ' live' : ''}` }, [
        el('div', { class: 'pj-stage-head' }, [
          el('span', { class: 'pj-stage-label' }, [
            el('span', { class: `eyebrow${live ? ' pj-live-label' : ''}`, text: label }),
            live ? el('span', { class: 'pj-status', id: 'pj-status' }) : null
          ]),
          el('span', { class: 'muted small pj-stage-ref' }, [
            el('span', { id: refId }),
            live ? el('span', { class: 'pj-pos', id: 'pj-live-pos' }) : null
          ])
        ]),
        el('div', { class: `pj-stage-box${live ? ' live' : ''}` }, [el('div', { id: stageId })])
      ]);

      root.replaceChildren(el('div', { class: 'pj-layout' }, [
        el('div', { class: 'pj-top' }, [
          monitor(t('qw.proj.preview'), 'pj-preview-ref', 'pj-preview-stage'),
          el('div', { class: 'pj-console' }, [
            el('div', { class: 'pj-screen' }, [display]),
            el('button', { class: 'btn btn-ghost pj-open', id: 'pj-open', onclick: toggleProjection }),
            el('p', { class: 'pj-warn small hidden', id: 'pj-same-screen', text: t('qw.proj.sameScreen') }),
            el('button', { class: 'btn pj-go', id: 'pj-go', icon: 'play', text: t('qw.proj.project'), title: t('qw.proj.projectTitle'), onclick: () => project() }),
            el('div', { class: 'pj-controls' }, [
              el('button', { class: 'btn btn-ghost pj-prev', id: 'pj-prev', icon: 'chevronLeft', title: t('qw.proj.prevTitle'), onclick: () => step(-1) }),
              el('button', { class: 'btn pj-next', id: 'pj-next', title: t('qw.proj.nextTitle'), onclick: () => step(1) }, [t('qw.proj.next'), window.QWIcons.svg('chevronRight')])
            ]),
            el('div', { class: 'pj-toggles' }, [
              el('button', { class: 'btn btn-ghost', id: 'pj-clear', title: t('qw.proj.clearTitle'), text: t('qw.proj.clear'), onclick: () => { clearText = !clearText; sendLive(); } }),
              el('button', { class: 'btn btn-ghost', id: 'pj-black', title: t('qw.proj.blackTitle'), text: t('qw.proj.black'), onclick: () => { blank = !blank; sendLive(); } })
            ])
          ]),
          monitor(t('qw.proj.live'), 'pj-live-ref', 'pj-live-stage', true)
        ]),
        el('div', { class: 'pj-main' }, [
          el('form', { class: 'pj-bar', onsubmit: (event) => { event.preventDefault(); submit(); } }, [
            el('div', { class: 'pj-mode', role: 'group' }, [
              modeBtn('ref', t('qw.proj.modeRef'), 'book'),
              modeBtn('words', t('qw.proj.modeWords'), 'fileText')
            ]),
            refInput,
            el('button', { class: 'btn', type: 'submit', icon: 'search', text: t('qw.proj.find') }),
            versionSelect
          ]),
          el('div', { class: 'pj-crumbs', id: 'pj-crumbs' }),
          el('div', { class: 'pj-browser', id: 'pj-browser' })
        ]),
        el('aside', { class: 'pj-side', id: 'pj-side' }, [
          el('div', { class: 'pj-tabs' }, [
            el('button', { class: 'pj-tab active', 'data-tab': 'history', text: t('qw.proj.history'), onclick: () => tab('history') }),
            el('button', { class: 'pj-tab', 'data-tab': 'appearance', text: t('qw.proj.appearance'), onclick: () => tab('appearance') }),
            el('button', { class: 'pj-tab', 'data-tab': 'help', text: t('qw.proj.help'), onclick: () => tab('help') })
          ]),
          el('div', { class: 'pj-tab-body', id: 'pj-history' }),
          el('div', { class: 'pj-tab-body hidden', id: 'pj-appearance' }),
          el('div', { class: 'pj-tab-body pj-help hidden', id: 'pj-help' })
        ])
      ]));
      // Os palcos mudam de tamanho com a janela: voltar a ajustar a letra
      if (window.ResizeObserver) {
        const observer = new ResizeObserver((entries) => entries.forEach((entry) => window.QWStage.refit(entry.target)));
        ['pj-preview-stage', 'pj-live-stage'].forEach((id) => observer.observe($(id)));
      }
      built = true;
    }

    function tab(name) {
      document.querySelectorAll('.pj-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
      $('pj-history').classList.toggle('hidden', name !== 'history');
      $('pj-appearance').classList.toggle('hidden', name !== 'appearance');
      $('pj-help').classList.toggle('hidden', name !== 'help');
      if (name === 'appearance') renderAppearance();
      if (name === 'help') renderHelp();
    }

    // Atalhos (fora das caixas de texto): setas / PageDown / espaço, B = preto, Esc = só fundo
    document.addEventListener('keydown', (event) => {
      if (!$('section-projection')?.classList.contains('active')) return;
      const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName) || event.target.isContentEditable;
      if (event.key === '/' && !typing) { event.preventDefault(); $('pj-ref')?.focus(); $('pj-ref')?.select(); return; }
      if (typing && !(event.target.id === 'pj-ref' && (event.key === 'PageDown' || event.key === 'PageUp'))) return;
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(event.key)) { event.preventDefault(); step(1); }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(event.key)) { event.preventDefault(); step(-1); }
      else if (event.key === 'Enter' && previewIndex >= 0) { event.preventDefault(); project(); }
      else if (event.key.toLowerCase() === 'b') { blank = !blank; sendLive(); }
      else if (event.key === 'Escape') { clearText = !clearText; sendLive(); }
    });

    api.onProjStatus((next) => { status = next; renderDisplays(); });

    async function open() {
      if (!built) {
        build();
        showBooks();
        renderHistory();
        status = await api.projStatus();
        renderDisplays();
        paint($('pj-live-stage'), null, { clear: true });
        renderPreview();
        renderLiveInfo();
      } else {
        status = await api.projStatus();
        renderDisplays();
      }
      setTimeout(() => $('pj-ref')?.focus(), 0);
    }

    return { open };
  }

  window.QWProjection = { create, GROUPS, groupOf };
})();
