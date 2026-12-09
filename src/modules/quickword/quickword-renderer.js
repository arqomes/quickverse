// src/modules/quickword/quickword-renderer.js - Interface do QuickWord
(() => {
  const api = window.qw;
  const $ = (id) => document.getElementById(id);

  let boot = null;           // dados iniciais (textos, livros, versões)
  let strings = {};
  let books = [];
  let booksById = new Map();
  let versionsById = new Map();
  let state = null;          // { versions, bookId, chapter, fontSize, showSigns }
  let passage = null;        // último capítulo carregado
  let selected = new Set();  // versículos selecionados
  let lastClicked = null;
  let currentLanguage = 'pt';
  let librarySection = 'favorites';
  let libraryHighlightFilter = 'all';
  let libraryCategoriesOpen = false;
  let lastSearch = null;
  let searchBookFilter = null;
  let lastSearchParams = null;
  let searchBookResults = new Map();   // livro -> resultados pedidos à parte
  let sermon = null;          // módulo do modo sermão (quickword-sermon.js)
  let themes = null;          // módulo dos estudos temáticos (quickword-themes.js)
  let plans = null;           // módulo dos planos de leitura (quickword-plans.js)
  let tts = null;             // leitura em voz alta (quickword-tts.js)
  let topics = null;          // assuntos dos versículos (quickword-topics.js)
  let share = null;           // partilha (quickword-share.js)
  let editor = null;          // editor de texto (quickword-editor.js)
  let settings = null;        // configurações e apoiar (quickword-settings.js)
  let sabbath = null;         // Escola Sabatina (quickword-sabbath.js)
  let projection = null;      // projeção na igreja (quickword-projection.js)
  let reader = null;          // leitor de documentos: PDF, Word, EPUB… (quickword-reader.js)

  // ---------- utilitários ----------
  function t(key, vars) {
    let text = strings[key] ?? key;
    if (vars) Object.keys(vars).forEach((name) => { text = text.split(`{${name}}`).join(String(vars[name])); });
    return text;
  }

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([key, value]) => {
      if (value === undefined || value === null || value === false) return;
      if (key === 'class') node.className = value;
      else if (key === 'icon') return;
      else if (key === 'text') node.textContent = value;
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? '' : value);
    });
    (Array.isArray(children) ? children : [children]).forEach((child) => {
      if (child === null || child === undefined || child === false) return;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    });
    // Ícone de linha antes do texto (quickword-icons.js)
    if (attrs.icon && window.QWIcons) node.prepend(window.QWIcons.svg(attrs.icon));
    return node;
  }

  // Texto das bases sem marcação HTML
  function plain(text) {
    // DOMParser não executa nem carrega nada do texto
    const doc = new DOMParser().parseFromString(String(text || ''), 'text/html');
    return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
  }

  let toastTimer = null;
  function toast(message, duration = 2200) {
    const node = $('toast');
    node.textContent = message;
    node.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.add('hidden'), duration);
  }

  function bookName(bookId) {
    return booksById.get(bookId)?.name || bookId;
  }

  function formatRef(bookId, chapter, verses) {
    if (!verses || !verses.length) return `${bookName(bookId)} ${chapter}`;
    const sorted = [...verses].sort((a, b) => a - b);
    const parts = [];
    let start = sorted[0];
    let prev = sorted[0];
    for (let i = 1; i <= sorted.length; i += 1) {
      const value = sorted[i];
      if (value === prev + 1) { prev = value; continue; }
      parts.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = value;
      prev = value;
    }
    return `${bookName(bookId)} ${chapter}:${parts.join(',')}`;
  }

  function saveState(partial) {
    Object.assign(state, partial);
    api.saveState(partial).catch(() => {});
  }

  // ---------- tema e textos ----------
  async function applyTheme(themeName) {
    try {
      const css = await api.getThemeCss(themeName);
      let tag = document.getElementById('dynamic-theme');
      if (!tag) {
        tag = document.createElement('style');
        tag.id = 'dynamic-theme';
        document.head.appendChild(tag);
      }
      tag.textContent = css;
      if (themeName) document.documentElement.dataset.appTheme = themeName;
    } catch (error) {
      console.error('[QW] tema:', error);
    }
    syncTitleBar();
  }

  /** Os botões da janela (minimizar/fechar) ficam com o fundo e a cor do texto do tema */
  function syncTitleBar() {
    const toHex = (value) => {
      const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(value || '');
      if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return null;
      return `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
    };
    const bg = [document.querySelector('.content'), document.body, document.documentElement]
      .map((node) => node && toHex(getComputedStyle(node).backgroundColor)).find(Boolean);
    const fg = toHex(getComputedStyle(document.body).color);
    if (bg && fg) api.setTitleBarColors?.({ color: bg, symbolColor: fg });
  }

  function applyTranslations() {
    document.documentElement.lang = currentLanguage;
    document.querySelectorAll('[data-i18n]').forEach((node) => { node.textContent = t(node.dataset.i18n); });
    document.querySelectorAll('[data-i18n-title]').forEach((node) => { node.title = t(node.dataset.i18nTitle); });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => { node.placeholder = t(node.dataset.i18nPlaceholder); });
    document.querySelectorAll('[data-i18n-aria-label]').forEach((node) => { node.setAttribute('aria-label', t(node.dataset.i18nAriaLabel)); });
  }

  // ---------- secções ----------
  function showSection(name) {
    // Sair do editor: pára a leitura e grava o que falta
    if (name !== 'editor' && $('section-editor')?.classList.contains('active')) editor?.leave();
    if (name !== 'reader' && $('section-reader')?.classList.contains('active')) reader?.leave();
    document.querySelectorAll('.rail-item').forEach((item) => item.classList.toggle('active', item.dataset.section === name));
    document.querySelectorAll('.section').forEach((section) => section.classList.toggle('active', section.id === `section-${name}`));
    if (name === 'library') renderLibrary();
    if (name === 'study' && !$('study-home').classList.contains('hidden')) renderStudy();
    if (name === 'search') setTimeout(() => $('search-input').focus(), 0);
    if (name === 'editor' && editor && !$('editor-main').childElementCount) editor.open();
    if (name === 'settings') settings?.renderSettings();
    if (name === 'support') settings?.renderSupport();
    // A aba Projeção monta-se na primeira visita
    if (name === 'projection') projection?.open();
    if (name === 'reader') reader?.open();
    if (name === 'sabbath' && sabbath && !openingSabbath) {
      openingSabbath = true;
      sabbath.open().finally(() => { openingSabbath = false; });
    }
  }
  let openingSabbath = false;

  // ---------- versões ----------
  function versionOptions(select, selectedId, exclude = [], { includeOriginal = false } = {}) {
    select.innerHTML = '';
    if (includeOriginal && boot.original && !exclude.includes(boot.original.id)) {
      const group = el('optgroup', { label: t('qw.orig.group') });
      group.appendChild(el('option', { value: boot.original.id, selected: selectedId === boot.original.id, text: t('qw.orig.name') }));
      select.appendChild(group);
    }
    const groups = { pt: 'Português', en: 'English', es: 'Español' };
    const order = [currentLanguage, ...Object.keys(groups).filter((l) => l !== currentLanguage)];
    order.forEach((lang) => {
      const list = boot.versions.filter((v) => v.language === lang && !exclude.includes(v.id));
      if (!list.length) return;
      const group = el('optgroup', { label: groups[lang] });
      list.forEach((v) => {
        group.appendChild(el('option', { value: v.id, selected: v.id === selectedId, text: `${v.id} — ${v.name}${v.scope === 'nt' ? ' (NT)' : ''}` }));
      });
      select.appendChild(group);
    });
  }

  function renderVersionBar() {
    const chips = $('version-chips');
    chips.innerHTML = '';
    state.versions.forEach((id, index) => {
      const select = el('select', { title: versionLabel(id) });
      versionOptions(select, id, state.versions.filter((v) => v !== id), { includeOriginal: true });
      select.addEventListener('change', () => {
        const versions = [...state.versions];
        versions[index] = select.value;
        saveState({ versions });
        renderVersionBar();
        loadPassage();
      });
      const remove = state.versions.length > 1
        ? el('button', { class: 'chip-remove', title: t('qw.bible.removeVersion'), icon: 'close', onclick: () => {
          saveState({ versions: state.versions.filter((_, i) => i !== index) });
          renderVersionBar();
          loadPassage();
        } })
        : null;
      // Seta entre duas versões: troca-as de lugar (a voz lê a primeira coluna)
      if (index > 0) {
        chips.appendChild(el('button', {
          class: 'chip-swap', type: 'button', icon: 'swap', title: t('qw.bible.swapVersions'), 'aria-label': t('qw.bible.swapVersions'),
          onclick: () => swapVersions(index - 1, index)
        }));
      }
      chips.appendChild(el('span', { class: 'chip' }, [select, remove]));
    });

    const add = $('add-version');
    const canAdd = state.versions.length < boot.maxParallel;
    add.classList.toggle('hidden', !canAdd);
    if (canAdd) {
      versionOptions(add, null, state.versions, { includeOriginal: true });
      add.insertBefore(el('option', { value: '', text: t('qw.bible.addVersion'), selected: true }), add.firstChild);
    }
  }

  function swapVersions(a, b) {
    const versions = [...state.versions];
    if (!versions[a] || !versions[b]) return;
    [versions[a], versions[b]] = [versions[b], versions[a]];
    saveState({ versions });
    renderVersionBar();
    // Mexeu na primeira coluna: a leitura em voz passa para a versão que ficou lá
    if (a === 0 || b === 0) tts?.followFirstColumn();
    loadPassage();
  }

  function versionLabel(id) {
    if (boot.original && id === boot.original.id) return t('qw.orig.name');
    return versionsById.get(id)?.name || id;
  }

  // ---------- navegação ----------
  // Seletor de livro e capítulo: grade colorida por grupo, como na Projeção
  let picker = null;          // { step: 'books' | 'chapters', bookId, fromBooks }
  let pickerSizes = null;
  let pickerSizesVersion = null;
  const foldText = (text) => String(text || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '');
  const groupColor = (bookId) => window.QWProjection.groupOf(books.findIndex((b) => b.id === bookId)).color;

  function updateRefButtons() {
    $('book-btn-name').textContent = booksById.get(state.bookId)?.name || '';
    $('book-btn').style.setProperty('--pj-color', groupColor(state.bookId));
    $('chapter-btn-num').textContent = String(state.chapter);
  }

  async function chapterCountOf(bookId) {
    if (passage && passage.bookId === bookId && passage.chapterCount) return passage.chapterCount;
    const version = state.versions.find((id) => versionsById.has(id)) || boot.versions[0].id;
    if (!pickerSizes || pickerSizesVersion !== version) {
      pickerSizes = await api.chapterSizes(version);
      pickerSizesVersion = version;
    }
    return (pickerSizes[bookId] || []).length || 1;
  }

  function closePicker() {
    if (!picker) return;
    picker = null;
    $('bk-pop').classList.add('hidden');
    $('book-btn').setAttribute('aria-expanded', 'false');
    $('chapter-btn').setAttribute('aria-expanded', 'false');
  }

  function togglePicker(step) {
    const wasOpen = picker && picker.step === step && picker.bookId === state.bookId;
    closePicker();
    if (wasOpen) return;
    picker = { step, bookId: state.bookId, fromBooks: false };
    $('bk-pop').classList.remove('hidden');
    $(step === 'books' ? 'book-btn' : 'chapter-btn').setAttribute('aria-expanded', 'true');
    renderPicker();
  }

  function pickBook(bookId) {
    picker = { step: 'chapters', bookId, fromBooks: true };
    renderPicker();
  }

  function pickerMatches(filter) {
    const f = foldText(filter);
    return books.filter((b) => !f || foldText(b.name).startsWith(f) || foldText(b.short).startsWith(f));
  }

  function renderPickerBooks(filter = '') {
    const body = $('bk-body');
    body.innerHTML = '';
    const matches = new Set(pickerMatches(filter).map((b) => b.id));
    const tile = (book) => el('button', {
      class: `bk-book${matches.has(book.id) ? '' : ' dim'}${book.id === state.bookId ? ' current' : ''}`,
      type: 'button', style: `--pj-color:${groupColor(book.id)}`, title: book.name, 'data-book': book.id,
      onclick: () => pickBook(book.id)
    }, [el('span', { class: 'bk-abbr', text: book.short }), el('span', { class: 'bk-name', text: book.name })]);
    const section = (title, list) => el('div', { class: 'bk-testament' }, [
      el('div', { class: 'eyebrow', text: title }),
      el('div', { class: 'bk-books' }, list.map(tile))
    ]);
    body.append(
      section(t('qw.proj.ot'), books.filter((b) => b.testament === 'ot')),
      section(t('qw.proj.nt'), books.filter((b) => b.testament !== 'ot')),
      el('div', { class: 'pj-legend' }, window.QWProjection.GROUPS.map((g) => el('span', { class: 'pj-legend-item', style: `--pj-color:${g.color}` }, [el('i'), t(`qw.proj.group.${g.key}`)])))
    );
    body.querySelector('.bk-book.current')?.scrollIntoView({ block: 'nearest' });
  }

  async function renderPickerChapters() {
    const { bookId } = picker;
    const count = await chapterCountOf(bookId);
    if (!picker || picker.step !== 'chapters' || picker.bookId !== bookId) return;
    // Livro com um só capítulo: abre direto
    if (count === 1 && picker.fromBooks) { goTo(bookId, 1); return; }
    const body = $('bk-body');
    body.innerHTML = '';
    body.appendChild(el('div', { class: 'bk-numbers' }, Array.from({ length: count }, (_, i) => el('button', {
      class: `bk-number${bookId === state.bookId && i + 1 === state.chapter ? ' current' : ''}`, type: 'button',
      'data-chapter': i + 1, text: String(i + 1), onclick: () => goTo(bookId, i + 1)
    }))));
    $('bk-count').textContent = t('qw.proj.chapters', { count });
    body.querySelector('.bk-number.current')?.scrollIntoView({ block: 'nearest' });
  }

  function renderPicker() {
    const head = $('bk-head');
    head.innerHTML = '';
    const chapters = picker.step === 'chapters';
    const input = el('input', {
      type: 'text', id: 'bk-filter', autocomplete: 'off',
      placeholder: t(chapters ? 'qw.bible.pickChapter' : 'qw.bible.pickBook'),
      oninput: () => {
        if (!picker) return;
        if (picker.step === 'books') { renderPickerBooks(input.value); return; }
        const n = input.value.trim();
        $('bk-body').querySelectorAll('.bk-number').forEach((b) => b.classList.toggle('dim', !!n && !b.dataset.chapter.startsWith(n)));
      },
      onkeydown: (event) => {
        if (!picker) return;
        if (event.key === 'Escape') {
          event.preventDefault(); event.stopPropagation();
          if (picker.step === 'chapters' && picker.fromBooks) { picker = { step: 'books', bookId: state.bookId, fromBooks: false }; renderPicker(); } else closePicker();
        } else if (event.key === 'Backspace' && !input.value && picker.step === 'chapters') {
          event.preventDefault();
          picker = { step: 'books', bookId: state.bookId, fromBooks: false };
          renderPicker();
        } else if (event.key === 'Enter') {
          event.preventDefault();
          if (picker.step === 'books') {
            const first = input.value.trim() ? pickerMatches(input.value)[0] : null;
            if (first) pickBook(first.id);
          } else {
            const target = $('bk-body').querySelector(`.bk-number[data-chapter="${Number(input.value)}"]`);
            if (target) goTo(picker.bookId, Number(input.value));
          }
        }
      }
    });
    if (chapters) {
      head.append(
        el('button', { class: 'bk-back', type: 'button', icon: 'chevronLeft', text: t('qw.proj.books'), onclick: () => { picker = { step: 'books', bookId: state.bookId, fromBooks: false }; renderPicker(); } }),
        el('strong', { class: 'bk-title', style: `--pj-color:${groupColor(picker.bookId)}` }, [el('i', { class: 'ref-dot' }), booksById.get(picker.bookId)?.name || '']),
        el('span', { class: 'muted small', id: 'bk-count' }),
        input
      );
      input.classList.add('bk-filter-short');
      $('bk-body').innerHTML = '';
      renderPickerChapters();
    } else {
      head.append(input);
      renderPickerBooks();
    }
    input.focus();
  }

  async function goTo(bookId, chapter, verse = null, verseEnd = null) {
    if (!booksById.has(bookId)) return;
    closePicker();
    saveState({ bookId, chapter: Math.max(1, Number(chapter) || 1) });
    showSection('bible');
    await loadPassage({ verse, verseEnd });
  }

  async function step(delta) {
    if (!passage) return;
    let { bookId, chapter } = state;
    chapter += delta;
    if (chapter >= 1 && chapter <= passage.chapterCount) {
      return goTo(bookId, chapter);
    }
    // Passa para o livro anterior/seguinte
    const index = books.findIndex((b) => b.id === bookId) + delta;
    if (index < 0 || index >= books.length) return null;
    const next = books[index];
    if (delta > 0) return goTo(next.id, 1);
    // Último capítulo do livro anterior
    const probe = await api.getPassage({ versions: state.versions, bookId: next.id, chapter: 1 });
    return goTo(next.id, probe.chapterCount || 1);
  }

  async function openReferenceText(text) {
    const target = await api.resolveReference(text);
    if (!target) {
      toast(t('qw.bible.notFound', { ref: text }));
      return false;
    }
    await goTo(target.bookId, target.chapter, target.verse, target.verseEnd);
    return true;
  }

  async function handleTarget(target) {
    if (!target) return;
    if (typeof target === 'string') { await openReferenceText(target); return; }
    if (target.reference) { await openReferenceText(target.reference); return; }
    if (target.bookId) await goTo(target.bookId, target.chapter || 1, target.verse, target.verseEnd);
  }

  // ---------- leitura ----------
  async function loadPassage(focus = {}) {
    const reader = $('reader');
    updateRefButtons();

    // Mudar só as versões mantém o capítulo, a seleção e o painel abertos
    const sameChapter = passage && passage.bookId === state.bookId && passage.chapter === state.chapter;
    const keepSelection = sameChapter && !focus.verse ? new Set(selected) : null;
    const scrollBefore = reader.scrollTop;
    if (!sameChapter) {
      reader.innerHTML = '';
      reader.appendChild(el('div', { class: 'loading', text: t('qw.loading') }));
      closeSignPanel();
    }
    clearSelection();

    const asked = { bookId: state.bookId, chapter: state.chapter };
    try {
      const loaded = await api.getPassage({ versions: state.versions, bookId: asked.bookId, chapter: asked.chapter });
      // Entretanto o utilizador foi para outro capítulo: esta resposta já não interessa
      // (senão o capítulo à vista e o guardado no estado ficavam diferentes)
      if (state.bookId !== asked.bookId || state.chapter !== asked.chapter) return;
      passage = loaded;
    } catch (error) {
      console.error('[QW] passagem:', error);
      reader.innerHTML = '';
      reader.appendChild(el('div', { class: 'empty', text: t('qw.error') }));
      return;
    }

    if (passage.chapterCount && state.chapter > passage.chapterCount) {
      saveState({ chapter: passage.chapterCount });
      return loadPassage(focus);
    }

    updateRefButtons();
    renderPassage();
    updateNavButtons();
    tts?.onPassageLoaded();
    // Painel do capítulo: abre em cada capítulo novo (ou atualiza-se se já estiver à vista)
    if (!sameChapter) chapterCardOffset = 0;
    if (state.showChapter !== false && (!sameChapter || panelStack.length <= 1)) openChapterPanel();

    if (focus.verse) {
      const from = focus.verse;
      const to = focus.verseEnd || focus.verse;
      for (let v = from; v <= to; v += 1) selected.add(v);
      refreshSelection();
      const node = reader.querySelector(`[data-verse="${from}"]`);
      if (node) {
        node.scrollIntoView({ block: 'center' });
        node.classList.add('flash');
      }
    } else if (keepSelection) {
      selected = keepSelection;
      refreshSelection();
      reader.scrollTop = scrollBefore;
    } else {
      reader.scrollTop = 0;
    }
    return null;
  }

  function updateNavButtons() {
    const index = books.findIndex((b) => b.id === state.bookId);
    $('btn-prev').disabled = index === 0 && state.chapter <= 1;
    $('btn-next').disabled = index === books.length - 1 && state.chapter >= passage.chapterCount;
  }

  function signsByVerse() {
    const map = new Map();
    (passage.signs || []).forEach((sign) => {
      if (!map.has(sign.verse)) map.set(sign.verse, []);
      map.get(sign.verse).push(sign);
    });
    return map;
  }

  function signButton(type, list) {
    const filtered = list?.filter((s) => s.type === type);
    if (!filtered?.length) return null;
    return el('button', {
      class: `sign-btn ${type}`,
      title: type === 'alert' ? t('qw.sign.alertLong') : t('qw.sign.tipLong'),
      icon: type === 'alert' ? 'signAlert' : 'signTip',
      onclick: (event) => {
        event.stopPropagation();
        openSignPanel(filtered);
      }
    });
  }

  /** Marcas no fim do versículo, depois das referências: dica, comentário e alerta */
  function verseMarks(verse, signMap) {
    const list = signMap.get(verse);
    const marks = [signButton('tip', list), ...commentaryButtons(verse), signButton('alert', list)].filter(Boolean);
    return marks.length ? el('span', { class: 'verse-marks' }, marks) : null;
  }

  // ---------- comentário (verso a verso + Comentário Positivo) ----------
  function commentaryVerses() {
    const nums = new Set(Object.keys(passage?.commentary?.verses || {}).map(Number));
    (passage?.commentary?.positive || []).forEach((item) => nums.add(Number(item.verse)));
    return [...nums].filter(Number.isFinite).sort((a, b) => a - b);
  }

  function positiveAt(verse) {
    return (passage?.commentary?.positive || []).filter((item) => Number(item.verse) === Number(verse));
  }

  function commentaryButtons(verse) {
    if (!passage.commentary?.verses?.[verse] && !positiveAt(verse).length) return [];
    return [el('button', {
      class: 'comment-btn',
      title: t('qw.commentary.open'),
      icon: 'signComment',
      onclick: (event) => {
        event.stopPropagation();
        openCommentary(verse);
      }
    })];
  }

  /** Texto com ***negrito itálico***, **negrito** e *itálico* (Markdown) como nós do DOM */
  function richText(text) {
    return String(text).split(/(\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/).filter(Boolean).map((part) => {
      if (/^\*\*\*[^*]+\*\*\*$/.test(part)) return el('b', {}, [el('i', { text: part.slice(3, -3) })]);
      if (/^\*\*[^*]+\*\*$/.test(part)) return el('b', { text: part.slice(2, -2) });
      if (/^\*[^*]+\*$/.test(part)) return el('i', { text: part.slice(1, -1) });
      return part;
    });
  }

  /** Converte blocos Markdown (parágrafos, citações, listas e tabelas) em nós DOM */
  function markdownBlocks(markdown) {
    const nodes = [];
    const lines = String(markdown || '').replace(/\r\n?/g, '\n').split('\n');
    let i = 0;
    while (i < lines.length) {
      const line = lines[i].trim();
      if (!line) { i += 1; continue; }
      if (line.startsWith('> ')) {
        const parts = [];
        while (i < lines.length && lines[i].trim().startsWith('> ')) {
          parts.push(lines[i].trim().slice(2).trim());
          i += 1;
        }
        nodes.push(el('blockquote', { class: 'sign-quote' }, richText(parts.join(' '))));
        continue;
      }
      if (line.startsWith('|') && i + 1 < lines.length && /^\|[\s:-]+\|/.test(lines[i + 1].trim())) {
        const parseRow = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        const headers = parseRow(lines[i]);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim().startsWith('|')) {
          rows.push(parseRow(lines[i]));
          i += 1;
        }
        nodes.push(el('div', { class: 'sign-table-wrap' }, [
          el('table', { class: 'sign-table' }, [
            el('thead', {}, [el('tr', {}, headers.map((h) => el('th', {}, richText(h))))]),
            el('tbody', {}, rows.map((r) => el('tr', {}, r.map((c) => el('td', {}, richText(c))))))
          ])
        ]));
        continue;
      }
      if (/^\d+\.\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
          i += 1;
        }
        nodes.push(el('ol', { class: 'sign-list' }, items.map((item) => el('li', {}, richText(item)))));
        continue;
      }
      if (/^[-*]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
          i += 1;
        }
        nodes.push(el('ul', { class: 'sign-list' }, items.map((item) => el('li', {}, richText(item)))));
        continue;
      }
      const para = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        if (!cur || cur.startsWith('> ') || /^\d+\.\s+/.test(cur) || /^[-*]\s+/.test(cur) || cur.startsWith('|')) break;
        para.push(cur);
        i += 1;
      }
      if (para.length) nodes.push(el('p', {}, richText(para.join(' '))));
    }
    return nodes;
  }

  /** Abre o comentário do versículo no painel lateral (verso a verso e/ou Comentário Positivo) */
  function openCommentary(verse, replace = false) {
    const { bookId, chapter } = state;
    const build = (panel) => {
      const commentary = passage?.commentary;
      const text = commentary?.verses?.[verse];
      const studies = positiveAt(verse);
      if ((!text && !studies.length) || state.bookId !== bookId || state.chapter !== chapter) return;
      const list = commentaryVerses();
      const index = list.indexOf(Number(verse));
      const go = (target) => {
        highlightVerses(target, target);
        openCommentary(target, true);
      };
      const nav = el('div', { class: 'commentary-nav' }, [
        el('button', { class: 'ref-link', text: index > 0 ? `‹ ${chapter}:${list[index - 1]}` : '‹', title: t('qw.commentary.prev'), disabled: index <= 0 ? '' : null, onclick: () => go(list[index - 1]) }),
        el('button', { class: 'ref-link', text: index < list.length - 1 ? `${chapter}:${list[index + 1]} ›` : '›', title: t('qw.commentary.next'), disabled: index >= list.length - 1 ? '' : null, onclick: () => go(list[index + 1]) })
      ]);

      panel.appendChild(el('div', { class: 'sign-kind', icon: 'message', text: `${t('qw.commentary.title')} · ${bookName(bookId)} ${chapter}:${verse}` }));

      if (text) {
        panel.appendChild(el('div', { class: 'sign-card commentary' }, [
          ...text.split(/\n{2,}/).map((part) => el('p', {}, richText(part))),
          el('button', {
            class: 'btn commentary-listen', icon: 'sound', title: t('qw.commentary.listenTitle'), text: t('qw.commentary.listen'),
            onclick: () => editor?.openCommentary(bookId, chapter, verse)
          }),
          !studies.length ? nav : null
        ].filter(Boolean)));
      }

      studies.forEach((study, sIdx) => {
        const range = study.verseEnd && study.verseEnd !== study.verse ? `${study.verse}-${study.verseEnd}` : `${study.verse}`;
        const refs = study.refs?.length
          ? el('div', { class: 'sign-refs-wrap' }, [
            el('h4', { text: t('qw.commentary.relatedRefs') }),
            el('div', { class: 'sign-refs' }, study.refs.map((ref) => el('button', { class: 'ref-link', text: ref, onclick: () => openReferenceText(ref) })))
          ])
          : null;
        panel.appendChild(el('div', { class: 'sign-card commentary positive-study' }, [
          el('div', { class: 'sign-kind', icon: 'message', text: `${t('qw.commentary.positiveTitle')} · ${bookName(bookId)} ${chapter}:${range}` }),
          el('h3', { text: study.title }),
          study.passage ? el('div', { class: 'sign-passage', text: [study.passage, study.partTitle].filter(Boolean).join(' · ') }) : null,
          study.studyId ? el('button', {
            class: 'btn commentary-listen sign-listen', icon: 'sound', title: t('qw.commentary.positiveListenTitle'), text: t('qw.commentary.listen'),
            onclick: () => editor?.openPositiveCommentary(study.studyId)
          }) : null,
          ...(study.sections || []).flatMap((sec, idx) => {
            const isRefs = idx === study.sections.length - 1 && /refer[êe]ncias/i.test(sec.heading);
            if (isRefs) {
              return [el('details', { class: 'sign-references' }, [
                el('summary', { text: sec.heading }),
                ...markdownBlocks(sec.markdown)
              ])];
            }
            return [el('h4', { text: sec.heading }), ...markdownBlocks(sec.markdown)];
          }),
          refs,
          sIdx === studies.length - 1 && list.length > 1 ? nav : null,
          study.credit ? el('p', { class: 'sign-credit', text: study.credit }) : null
        ].filter(Boolean)));
      });

      if (text && commentary.source) {
        panel.appendChild(el('h4', { text: t('qw.commentary.source') }));
        panel.appendChild(el('p', { class: 'commentary-source' }, richText(commentary.source)));
      }
    };
    build.isCommentary = true;
    if (replace && panelStack[panelStack.length - 1]?.isCommentary) {
      panelStack[panelStack.length - 1] = build;
      renderPanel();
    } else {
      pushPanel(build, true);
    }
  }

  /** Marca nos versículos que pertencem a estudos temáticos */
  function themeButtons(verse) {
    const ids = passage.themeMarks?.[verse];
    if (!ids || !ids.length) return [];
    return [el('button', {
      class: 'theme-mark',
      title: `${t('qw.theme.marksTitle', { count: ids.length })}: ${ids.map((id) => passage.themeInfo[id]?.name || '').join(', ')}`,
      onclick: (event) => {
        event.stopPropagation();
        pushPanel((panel) => {
          panel.appendChild(el('div', { class: 'sign-kind', icon: 'bookmark', text: `${t('qw.theme.inThemes')} · ${bookName(state.bookId)} ${state.chapter}:${verse}` }));
          ids.forEach((id) => {
            const info = passage.themeInfo[id] || {};
            panel.appendChild(el('button', { class: 'theme-picker-item theme-panel-item', onclick: () => themes.open(id) }, [
              el('span', { class: 'theme-dot', style: `background:${themes.themeColor(id, passage.themeInfo)}` }),
              el('span', { class: 'theme-picker-name', text: info.name || t('qw.theme.untitled') }),
              el('span', { class: 'muted small', text: '↗' })
            ]));
          });
        }, true);
      }
    }, ids.slice(0, 4).map((id) => el('span', { class: 'theme-dot', style: `background:${themes.themeColor(id, passage.themeInfo)}` })))];
  }

  // ---------- referências cruzadas ----------
  const XREF_INLINE = 3;
  const xrefTextCache = new Map();

  function xrefLabel(x, long = false) {
    const book = booksById.get(x.bookId);
    const name = long ? (book?.name || x.bookId) : (book?.short || book?.name || x.bookId);
    let end = '';
    if (x.endChapter && x.endChapter !== x.chapter) end = `-${x.endChapter}:${x.endVerse}`;
    else if (x.endVerse && x.endVerse !== x.verse) end = `-${x.endVerse}`;
    return `${name} ${x.chapter}:${x.verse}${end}`;
  }

  function xrefVersion() {
    return state.versions.find((id) => versionsById.has(id)) || boot.versions[0].id;
  }

  /** Texto das passagens (com cache), na versão principal */
  async function xrefTexts(items) {
    const version = xrefVersion();
    const key = (x) => `${version}|${x.bookId}|${x.chapter}|${x.verse}|${x.endChapter}|${x.endVerse}`;
    const missing = items.filter((x) => !xrefTextCache.has(key(x)));
    // O serviço responde a 40 passagens de cada vez
    for (let start = 0; start < missing.length; start += 40) {
      const chunk = missing.slice(start, start + 40);
      const texts = await api.getXrefTexts({ items: chunk, version });
      chunk.forEach((x, i) => xrefTextCache.set(key(x), texts[i]));
    }
    return items.map((x) => xrefTextCache.get(key(x)));
  }

  const xrefPlain = (data) => (data?.verses || []).map((v) => v.text).join(' ').replace(/\s+/g, ' ').trim();

  // Pré-visualização ao passar o rato
  let xrefTip = null;
  let xrefTipTimer = null;
  function hideXrefTip() {
    clearTimeout(xrefTipTimer);
    xrefTip?.remove();
    xrefTip = null;
  }

  // label/only: o leitor de documentos mostra o seu rótulo e só os versículos citados ("11:35,40")
  function showXrefTip(anchor, x, label = null, only = null) {
    clearTimeout(xrefTipTimer);
    xrefTipTimer = setTimeout(async () => {
      const [data] = await xrefTexts([x]);
      if (!anchor.isConnected || !anchor.matches(':hover')) return;
      hideXrefTip();
      const text = xrefPlain(Array.isArray(only) && data ? { ...data, verses: data.verses.filter((v) => only.includes(v.verse)) } : data);
      xrefTip = el('div', { class: 'xref-tip', role: 'tooltip' }, [
        el('div', { class: 'xref-tip-ref', text: `${label || xrefLabel(x, true)} · ${data?.version || ''}` }),
        el('div', { class: 'xref-tip-text', text: text ? (text.length > 420 ? `${text.slice(0, 420)}…` : text) : t('qw.bible.notInVersion') })
      ]);
      document.body.appendChild(xrefTip);
      const rect = anchor.getBoundingClientRect();
      const tipRect = xrefTip.getBoundingClientRect();
      const left = Math.min(window.innerWidth - tipRect.width - 12, Math.max(12, rect.left));
      const top = rect.bottom + 8 + tipRect.height > window.innerHeight ? rect.top - tipRect.height - 8 : rect.bottom + 8;
      xrefTip.style.left = `${left}px`;
      xrefTip.style.top = `${top}px`;
    }, 280);
  }

  // As do utilizador vêm primeiro (são poucas e foram escolhidas por ele); depois as do OpenBible
  const userXrefsOf = (verse) => passage?.userXrefs?.[verse] || [];
  const sameXref = (a, b) => a.bookId === b.bookId && Number(a.chapter) === Number(b.chapter) && Number(a.verse) === Number(b.verse)
    && Number(a.endVerse || a.verse) === Number(b.endVerse || b.verse);
  // As do OpenBible que o utilizador também acrescentou aparecem só uma vez (entre as dele)
  const builtinXrefsOf = (verse) => {
    if (!boot.crossrefs) return [];
    const own = userXrefsOf(verse);
    return (passage?.xrefs?.[verse] || []).filter((x) => !own.some((u) => sameXref(u, x)));
  };
  const xrefsOf = (verse) => [...userXrefsOf(verse), ...builtinXrefsOf(verse)];

  /** Referências no fim do versículo: as próprias, as mais relevantes e "+N" para as restantes */
  function xrefLine(verse) {
    if (state.showXrefs === false) return null;
    const own = userXrefsOf(verse);
    const builtin = builtinXrefsOf(verse);
    if (!own.length && !builtin.length) return null;
    const shown = builtin.slice(0, XREF_INLINE);
    const button = (x, index) => el('button', {
      class: `xref${x.user ? ' xref-user' : ''}`,
      title: x.user ? t('qw.xref.userTitle') : null,
      text: xrefLabel(x),
      onclick: (event) => { event.stopPropagation(); hideXrefTip(); openXrefPanel(verse, index); },
      onmouseenter: (event) => showXrefTip(event.currentTarget, x),
      onmouseleave: hideXrefTip
    });
    return el('span', { class: 'xrefs', 'data-xrefs': verse }, [
      ...own.map((x, i) => button(x, i)),
      ...shown.map((x, i) => button(x, own.length + i)),
      builtin.length > shown.length ? el('button', {
        class: 'xref xref-more',
        title: t('qw.xref.moreTitle', { count: builtin.length }),
        text: `+${builtin.length - shown.length}`,
        onclick: (event) => { event.stopPropagation(); openXrefPanel(verse, null); }
      }) : null
    ]);
  }

  /** Grava as referências próprias de um versículo e atualiza o leitor e o painel */
  async function addUserXrefs(verse, text) {
    const bookId = state.bookId;
    const chapter = state.chapter;
    const result = await api.addUserXref({ bookId, chapter, verse, text, version: xrefVersion() });
    if (!result?.ok) return result;
    if (passage && passage.bookId === bookId && Number(passage.chapter) === Number(chapter)) {
      passage.userXrefs = result.userXrefs || {};
      renderPassage();
      refreshSelection();
    }
    if (result.added) toast(t('qw.xref.added', { count: result.added }));
    return result;
  }

  async function removeUserXref(verse, x) {
    const bookId = state.bookId;
    const chapter = state.chapter;
    const map = await api.removeUserXref({ bookId, chapter, verse, id: x.id });
    if (passage && passage.bookId === bookId && Number(passage.chapter) === Number(chapter)) {
      passage.userXrefs = map || {};
      renderPassage();
      refreshSelection();
      renderPanel();
    }
  }

  /** Campo "Adicionar referência" (Rm 5:8; Is 53:5) do painel de referências */
  function xrefAddForm(verse, autofocus) {
    const input = el('input', {
      type: 'text',
      class: 'xref-add-input',
      placeholder: t('qw.xref.addPlaceholder'),
      'aria-label': t('qw.xref.addLabel'),
      spellcheck: 'false'
    });
    const error = el('div', { class: 'xref-add-error small hidden' });
    const form = el('form', {
      class: 'xref-add',
      onsubmit: async (event) => {
        event.preventDefault();
        const text = input.value.trim();
        if (!text) { input.focus(); return; }
        const result = await addUserXrefs(verse, text);
        const invalid = result?.invalid || [];
        if (result?.ok && !result.added && !invalid.length) toast(t('qw.xref.addNone'));
        // O painel é refeito com a lista nova; o que não foi reconhecido fica no campo para corrigir
        renderPanel();
        const panel = $('sign-panel');
        const again = panel.querySelector('.xref-add-input');
        const message = panel.querySelector('.xref-add-error');
        if (invalid.length && again && message) {
          message.textContent = t('qw.xref.addInvalid', { refs: invalid.join('; ') });
          message.classList.remove('hidden');
          again.value = invalid.join('; ');
        }
        again?.focus();
      }
    }, [
      el('div', { class: 'xref-add-row' }, [
        input,
        el('button', { type: 'submit', class: 'btn', icon: 'plus' }, el('span', { text: t('qw.xref.add') }))
      ]),
      el('div', { class: 'muted small', text: t('qw.xref.addHint') }),
      error
    ]);
    if (autofocus) requestAnimationFrame(() => input.focus());
    return form;
  }

  /** Painel com todas as referências de um versículo, com o texto de cada uma */
  function openXrefPanel(verse, focusIndex, { add = false } = {}) {
    const bookId = state.bookId;
    const chapter = state.chapter;
    const source = passage.columns.find((c) => c.available && !c.original)?.verses.find((v) => v.verse === verse);
    let first = true;
    pushPanel((panel) => {
      // O painel é refeito a cada alteração: as listas leem-se sempre do capítulo atual
      const own = bookId === state.bookId && chapter === state.chapter ? userXrefsOf(verse) : [];
      const builtin = bookId === state.bookId && chapter === state.chapter ? builtinXrefsOf(verse) : [];
      const list = [...own, ...builtin];
      const focus = first ? focusIndex : null;
      panel.appendChild(el('div', { class: 'sign-kind', icon: 'link', text: `${t('qw.xref.title')} · ${bookName(bookId)} ${chapter}:${verse}` }));
      if (source) panel.appendChild(el('blockquote', { class: 'xref-source', text: plain(source.text) }));

      panel.appendChild(el('div', { class: 'eyebrow xref-section', text: t('qw.xref.userSection') }));
      panel.appendChild(xrefAddForm(verse, first && (add || !list.length)));
      first = false;

      const makeItem = (x, index) => {
        const text = el('div', { class: 'xref-item-text muted', text: t('qw.loading') });
        const item = el('div', {
          class: `xref-item${x.user ? ' xref-item-user' : ''}${index === focus ? ' focus' : ''}`,
          'data-xref-index': index,
          title: t('qw.xref.menuHint'),
          oncontextmenu: (event) => openXrefMenu(event, x)
        }, [
          el('div', { class: 'xref-item-head' }, [
            el('span', { class: 'xref-item-ref', text: xrefLabel(x, true) }),
            el('button', {
              class: 'btn btn-ghost xref-open',
              text: `${t('qw.xref.open')} ↗`,
              onclick: () => goTo(x.bookId, x.chapter, x.verse, x.endChapter && x.endChapter !== x.chapter ? null : x.endVerse)
            }),
            x.user ? el('button', {
              class: 'btn btn-ghost icon-only xref-remove',
              icon: 'trash',
              title: t('qw.xref.remove'),
              'aria-label': t('qw.xref.remove'),
              onclick: () => removeUserXref(verse, x)
            }) : null
          ]),
          text
        ]);
        return { item, text, x };
      };
      const items = list.map(makeItem);
      const ownItems = items.slice(0, own.length);
      const builtinItems = items.slice(own.length);
      if (ownItems.length) panel.appendChild(el('div', { class: 'xref-list' }, ownItems.map((i) => i.item)));
      else panel.appendChild(el('p', { class: 'muted small', text: t('qw.xref.userEmpty') }));

      if (builtinItems.length) {
        panel.appendChild(el('div', { class: 'eyebrow xref-section', text: t('qw.xref.title') }));
        panel.appendChild(el('p', { class: 'muted small', text: t('qw.xref.panelHint', { count: builtin.length }) }));
        panel.appendChild(el('div', { class: 'xref-list' }, builtinItems.map((i) => i.item)));
        panel.appendChild(el('p', { class: 'credits', text: boot.crossrefs.attribution }));
      }
      xrefTexts(list).then((texts) => {
        items.forEach(({ text }, i) => {
          const data = texts[i];
          const body = xrefPlain(data);
          text.classList.remove('muted');
          text.textContent = body ? `${body}${data.continues ? ` ${t('qw.xref.continues')}` : ''}` : t('qw.bible.notInVersion');
        });
        if (focus !== null && focus !== undefined) {
          items[focus]?.item.scrollIntoView({ block: 'center' });
        }
      }).catch(() => {});
    }, true);
  }

  function renderPassage() {
    renderPassageRows();
    paintMarks();
  }

  function renderPassageRows() {
    hideXrefTip();
    const reader = $('reader');
    reader.innerHTML = '';
    reader.style.setProperty('--qw-font', `${state.fontSize}px`);
    reader.classList.toggle('hide-signs', !state.showSigns);

    const signMap = signsByVerse();
    const alerts = passage.signs.filter((s) => s.type === 'alert').length;
    const tips = passage.signs.filter((s) => s.type === 'tip').length;
    $('sign-summary').textContent = state.showSigns && (alerts || tips) ? t('qw.sign.count', { alerts, tips }) : '';

    reader.appendChild(el('h2', { class: 'reader-title', text: `${bookName(state.bookId)} ${state.chapter}` }));

    const columns = passage.columns;
    const originalWords = (column, verse) => {
      const item = column.verses.find((v) => v.verse === verse);
      return item ? originalLine(item.words) : null;
    };
    if (!columns.some((c) => c.available && c.verses.length)) {
      reader.appendChild(el('div', { class: 'empty', text: t('qw.bible.notInVersion') }));
      return;
    }

    if (columns.length === 1) {
      reader.classList.add('single');
      const column = columns[0];
      column.verses.forEach(({ verse, text }) => {
        reader.appendChild(el('div', { class: 'verse', 'data-verse': verse, onclick: (e) => toggleVerse(verse, e) }, [
          el('span', { class: 'vnum', text: String(verse) }),
          ...themeButtons(verse),
          column.original ? originalWords(column, verse) : plain(text),
          xrefLine(verse),
          verseMarks(verse, signMap)
        ]));
      });
      return;
    }

    // Comparação em paralelo
    reader.classList.remove('single');
    reader.style.setProperty('--cols', columns.length);
    const head = el('div', { class: 'parallel-head' }, [el('span'), ...columns.map((c) => el('span', { title: versionLabel(c.id), text: c.original ? 'Original' : c.id }))]);
    reader.appendChild(head);

    const verseNumbers = new Set();
    columns.forEach((c) => c.verses.forEach((v) => verseNumbers.add(v.verse)));
    const lookup = columns.map((c) => new Map(c.verses.map((v) => [v.verse, c.original ? v.words : v.text])));

    [...verseNumbers].sort((a, b) => a - b).forEach((verse) => {
      // Referências e marcas ficam no fim da primeira tradução da linha
      let xrefPlaced = false;
      const withXrefs = (cell) => {
        if (xrefPlaced) return cell;
        const line = xrefLine(verse);
        if (line) cell.appendChild(line);
        const marks = verseMarks(verse, signMap);
        if (marks) (line || cell).appendChild(marks);
        xrefPlaced = true;
        return cell;
      };
      const cells = columns.map((column, i) => {
        if (!column.available) return el('div', { class: 'cell missing', text: verse === Math.min(...verseNumbers) ? t('qw.bible.notInVersion') : '' });
        const text = lookup[i].get(verse);
        if (column.original) return el('div', { class: 'cell' }, text ? originalLine(text) : el('span', { class: 'missing', text: '—' }));
        return text ? withXrefs(el('div', { class: 'cell' }, plain(text))) : el('div', { class: 'cell' }, el('span', { class: 'missing', text: '—' }));
      });
      const row = el('div', { class: 'parallel-row', 'data-verse': verse, onclick: (e) => toggleVerse(verse, e) }, [
        el('div', {}, [el('span', { class: 'vnum', text: String(verse) }), ...themeButtons(verse)]),
        ...cells
      ]);
      // Sem tradução nesta linha (só o original): as marcas ficam na última coluna
      if (!xrefPlaced) {
        const marks = verseMarks(verse, signMap);
        if (marks) row.lastElementChild.appendChild(marks);
      }
      reader.appendChild(row);
    });
  }

  // ---------- seleção e cópia ----------
  function toggleVerse(verse, event) {
    if (window.getSelection()?.toString()) return; // o utilizador está a selecionar texto
    if (event.shiftKey && lastClicked !== null) {
      const [a, b] = [Math.min(lastClicked, verse), Math.max(lastClicked, verse)];
      for (let v = a; v <= b; v += 1) selected.add(v);
    } else if (selected.has(verse)) {
      selected.delete(verse);
    } else {
      selected.add(verse);
    }
    lastClicked = verse;
    refreshSelection();
  }

  function refreshSelection() {
    document.querySelectorAll('#reader [data-verse]').forEach((node) => {
      node.classList.toggle('selected', selected.has(Number(node.dataset.verse)));
    });
    const bar = $('selection-bar');
    bar.classList.toggle('hidden', selected.size === 0);
    if (selected.size) renderSelectionPalette();
    if (selected.size) $('selection-info').textContent = formatRef(state.bookId, state.chapter, [...selected]);
  }

  function clearSelection() {
    selected = new Set();
    lastClicked = null;
    refreshSelection();
  }

  function copySelected(versesArg) {
    const verses = Array.isArray(versesArg) ? versesArg : [...selected].sort((a, b) => a - b);
    if (!verses.length || !passage) return;
    const ref = formatRef(state.bookId, state.chapter, verses);
    const blocks = passage.columns.filter((c) => c.available).map((column) => {
      const map = new Map(column.verses.map((v) => [v.verse, column.original ? v.words.map((w) => w.word).join(' ') : plain(v.text)]));
      const body = verses.filter((v) => map.has(v)).map((v) => (verses.length > 1 ? `${v} ${map.get(v)}` : map.get(v))).join(' ');
      return `${ref} (${column.original ? t('qw.orig.name') : column.id})\r\n${body}`;
    });
    api.copy(blocks.join('\r\n\r\n'));
    toast(t('qw.bible.copied'));
  }

  // ---------- painel lateral (sinais, original, léxico) ----------
  // Cada vista do painel é uma função que preenche o painel; "Voltar" desempilha.
  let panelStack = [];

  function renderPanel() {
    const panel = $('sign-panel');
    panel.innerHTML = '';
    const top = panelStack[panelStack.length - 1];
    if (!top) {
      panel.classList.add('hidden');
      return;
    }
    panel.appendChild(el('div', { class: 'panel-bar' }, [
      panelStack.length > 1
        ? el('button', { class: 'panel-back', text: t('qw.lex.back'), onclick: () => { panelStack.pop(); renderPanel(); } })
        : el('span'),
      el('button', { class: 'panel-close', title: t('qw.sign.close'), icon: 'close', onclick: closePanelByUser })
    ]));
    top(panel);
    panel.classList.remove('hidden');
    panel.scrollTop = 0;
  }

  // Com o painel do capítulo aberto, ele fica sempre na base: "Voltar" regressa a ele
  function pushPanel(builder, reset = false) {
    if (reset) panelStack = !builder.isChapter && chapterPanelOpen() ? [panelStack[0]] : [];
    panelStack.push(builder);
    renderPanel();
  }

  function closeSignPanel() {
    panelStack = [];
    $('sign-panel').classList.add('hidden');
    $('btn-chapter')?.classList.remove('active');
  }

  // ✕ do painel: fechar o painel do capítulo fica lembrado até voltar a carregar em 📑
  function closePanelByUser() {
    if (chapterPanelOpen()) saveState({ showChapter: false });
    closeSignPanel();
  }

  // ---------- sinais ❗ / 💡 ----------
  function openSignPanel(list) {
    pushPanel((panel) => {
      list.forEach((sign) => {
        const isAlert = sign.type === 'alert';
        const range = sign.verseEnd && sign.verseEnd !== sign.verse ? `${sign.verse}-${sign.verseEnd}` : `${sign.verse}`;
        const body = isAlert
          ? [
            el('div', { class: 'sign-callout wrong' }, [
              el('h4', { text: t('qw.sign.commonReading') }),
              el('p', { text: sign.common })
            ]),
            el('div', { class: 'sign-callout correct' }, [
              el('h4', { text: t('qw.sign.authorMeaning') }),
              el('p', { text: sign.meaning })
            ])
          ]
          : [el('p', { text: sign.text })];
        const refs = sign.refs.length
          ? el('div', { class: 'sign-refs' }, sign.refs.map((ref) => el('button', { class: 'ref-link', text: ref, onclick: () => openReferenceText(ref) })))
          : null;
        panel.appendChild(el('div', { class: `sign-card ${sign.type}` }, [
          el('div', { class: `sign-kind ${sign.type}`, icon: isAlert ? 'alert' : 'tip', text: [isAlert ? t('qw.sign.alert') : t('qw.sign.tip'), kindLabel(sign.kind), `${bookName(state.bookId)} ${state.chapter}:${range}`].filter(Boolean).join(' · ') }),
          el('h3', { text: sign.title }),
          ...body,
          refs,
          sign.draft ? el('span', { class: 'sign-draft', icon: 'alert', text: t('qw.sign.draft') }) : null
        ]));
      });
    }, true);
  }

  /** Nome do tipo de figura (metáfora, idiomatismo…) na língua da interface */
  function kindLabel(kind) {
    if (!kind) return '';
    const key = `qw.kind.${kind}`;
    const label = t(key);
    return label === key ? kind : label;
  }

  // ---------- painel do capítulo: resumo, estrutura, alertas e dicas ----------
  function chapterPanelOpen() {
    return Boolean(panelStack[0]?.isChapter);
  }

  /** Marca e mostra um intervalo de versículos do capítulo atual */
  function highlightVerses(from, to) {
    clearSelection();
    for (let v = from; v <= to; v += 1) selected.add(v);
    refreshSelection();
    const node = document.querySelector(`#reader [data-verse="${from}"]`);
    if (!node) return;
    node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    document.querySelectorAll('#reader .flash').forEach((n) => n.classList.remove('flash'));
    for (let v = from; v <= to; v += 1) {
      const row = document.querySelector(`#reader [data-verse="${v}"]`);
      if (row) {
        void row.offsetWidth; // reinicia a animação
        row.classList.add('flash');
      }
    }
  }

  // ---------- cartão sugerido para o capítulo ----------
  // Versículo: o mais citado (soma dos votos das referências cruzadas), de preferência
  // de tamanho médio. Fundo: escolhido pelas palavras do resumo e do versículo.
  const BG_RULES = [
    [/\bmar(es)?\b|barco|pesc|peix|ondas|navio|naveg|sea\b|ship|fish|boat|barca/i, ['mar.jpg', 'costa.jpg', 'agua.jpg']],
    [/\brio\b|águas?|fonte|poço|jordão|batiz|batism|river|water|well\b|agua/i, ['agua.jpg', 'chuva.jpg']],
    [/desert|areia|peregrin|egito|sinai|ermo|wilderness|desiert/i, ['deserto.jpg']],
    [/jardim|éden|eden|flor|lírio|garden|flower|lily|jardín/i, ['jardim.jpg', 'flores.jpg']],
    [/olive|oliv|videira|vinha|figueira|árvore|ramo|fruto|vine|tree|fruit|vid\b|árbol/i, ['oliveira.jpg', 'jardim.jpg']],
    [/pastor|ovelha|rebanho|campo|seara|colheita|semente|semeador|trigo|ceif|shepherd|sheep|harvest|field|seed|oveja|cosecha/i, ['campo.jpg']],
    [/genealog|lei\b|mandament|ordenança|sacrifíc|levit|tabernáculo|law\b|command|offering|ley\b/i, ['textura.jpg']],
    [/chuva|dilúvio|tempestade|chover|rain|flood|storm|lluvia|diluvio/i, ['chuva.jpg']],
    [/floresta|bosque|cedro|líbano|forest|cedar|bosque/i, ['floresta.jpg', 'bruma.jpg']],
    [/\bmonte|montanha|sião|mount|zion|monte\b/i, ['bruma.jpg', 'nuvens.jpg']],
    [/noite|estrela|céus?|criação|firmamento|trevas|night|star|heaven|creat|noche|estrella|cielo/i, ['ceu.jpg', 'esperanca.jpg']],
    [/glória|nuvem|trono|anjo|visão|glory|cloud|throne|angel|vision|gloria|nube/i, ['nuvens.jpg', 'esperanca.jpg']],
    [/manhã|ressurrei|ressuscit|aurora|morning|resurrect|risen|mañana|resucit/i, ['amanhecer.jpg', 'esperanca.jpg']]
  ];
  const ALL_BGS = ['esperanca.jpg', 'amanhecer.jpg', 'campo.jpg', 'nuvens.jpg', 'bruma.jpg', 'mar.jpg', 'oliveira.jpg', 'jardim.jpg', 'flores.jpg', 'floresta.jpg', 'agua.jpg', 'ceu.jpg', 'costa.jpg', 'deserto.jpg', 'chuva.jpg'];
  let chapterCardOffset = 0;

  function chapterCardCandidates() {
    const column = passage?.columns.find((c) => c.available && !c.original);
    if (!column) return [];
    const scored = column.verses.map(({ verse, text }) => {
      const clean = plain(text).replace(/[[\]]/g, '');
      const votes = (passage.xrefs?.[verse] || []).reduce((sum, x) => sum + (x.votes || 0), 0);
      let score = votes + 1;
      if (clean.length > 240) score *= 0.3;
      else if (clean.length < 35) score *= 0.5;
      return { verse, text: clean, score, version: column.id };
    }).filter((c) => c.text);
    return scored.sort((a, b) => b.score - a.score || a.verse - b.verse);
  }

  function chapterBackground(text) {
    const seed = (booksById.get(state.bookId)?.order || 1) * 31 + state.chapter;
    const source = `${passage?.chapterInfo?.summary || ''} ${text}`;
    const rule = BG_RULES.find(([pattern]) => pattern.test(source));
    const list = rule ? rule[1] : ALL_BGS;
    return `builtin:${list[seed % list.length]}`;
  }

  function chapterCardSection() {
    const candidates = chapterCardCandidates();
    const box = el('div', { class: 'chapter-card' });
    if (!candidates.length || !window.QWCard?.renderPreview) return box;
    const pick = candidates[chapterCardOffset % Math.min(candidates.length, 6)];
    const label = `${bookName(state.bookId)} ${state.chapter}:${pick.verse}`;
    const image = chapterBackground(pick.text);
    const canvas = el('canvas', { class: 'chapter-card-canvas', id: 'chapter-card-canvas', width: 720, height: 720 });
    window.QWCard.renderPreview(api, canvas, { image, text: pick.text, label, version: pick.version }).catch(() => {});
    box.append(
      el('div', { class: 'aside-head chapter-card-head' }, [el('h3', { text: t('qw.chapter.cardTitle') }), el('span', { text: t('qw.chapter.cardTag') })]),
      el('div', { class: 'chapter-card-stage', 'data-ref': label, title: t('qw.chapter.cardCreateTitle'), onclick: () => share.open({ reference: label, version: pick.version, design: { bg: { type: 'image', image, zoom: 100, posX: 50, posY: 50 } } }) }, canvas),
      el('div', { class: 'share-bottom' }, [
        el('button', {
          class: 'btn ghost-link', id: 'chapter-card-next', icon: 'sparkle', text: t('qw.chapter.cardAnother'),
          onclick: () => { chapterCardOffset += 1; box.replaceWith(chapterCardSection()); }
        }),
        el('button', {
          class: 'btn outline', id: 'chapter-card-create', text: `${t('qw.chapter.cardCreate')} ↗`,
          onclick: () => share.open({ reference: label, version: pick.version, design: { bg: { type: 'image', image, zoom: 100, posX: 50, posY: 50 } } })
        })
      ])
    );
    return box;
  }

  function openChapterPanel() {
    const info = passage?.chapterInfo;
    const view = (panel) => {
      panel.appendChild(el('div', { class: 'aside-head' }, [
        el('h3', { text: t('qw.chapter.about') }),
        el('span', { text: `${bookName(state.bookId)} ${state.chapter}`.toLocaleUpperCase(currentLanguage) })
      ]));

      if (!info) {
        panel.appendChild(el('p', { class: 'muted', text: t('qw.chapter.none') }));
      } else {
        if (info.language && info.language !== currentLanguage) {
          panel.appendChild(el('div', { class: 'chapter-lang-note', text: t('qw.chapter.ptOnly') }));
        }
        panel.appendChild(el('div', { class: 'eyebrow', text: t('qw.chapter.summary') }));
        panel.appendChild(el('p', { class: 'chapter-summary', text: info.summary }));

        if (info.topics.length) {
          panel.appendChild(el('div', { class: 'eyebrow chapter-eyebrow', text: t('qw.chapter.structure') }));
          panel.appendChild(el('ol', { class: 'chapter-outline' }, info.topics.map((topic) => el('li', {}, [
            topic.from
              ? el('button', {
                class: 'outline-item',
                title: t('qw.chapter.goToVerses', { range: topic.label }),
                onclick: () => highlightVerses(topic.from, topic.to)
              }, [el('span', { class: 'outline-range', text: topic.label }), el('span', { class: 'outline-title', text: topic.title })])
              : el('div', { class: 'outline-item static' }, [el('span', { class: 'outline-range', text: topic.label }), el('span', { class: 'outline-title', text: topic.title })])
          ]))));
        }
      }

      const signs = [...(passage?.signs || [])].sort((a, b) => a.verse - b.verse || (a.type === 'alert' ? -1 : 1));
      if (signs.length) {
        panel.appendChild(el('div', { class: 'eyebrow chapter-eyebrow', text: t('qw.chapter.signs', { count: signs.length }) }));
        panel.appendChild(el('div', { class: 'chapter-signs' }, signs.map((sign) => el('button', {
          class: `chapter-sign ${sign.type}`,
          onclick: () => {
            highlightVerses(sign.verse, sign.verseEnd || sign.verse);
            openSignPanel([sign]);
          }
        }, [
          el('span', { class: `chapter-sign-icon ${sign.type}`, icon: sign.type === 'alert' ? 'alert' : 'tip' }),
          el('span', { class: 'chapter-sign-verse', text: sign.verseEnd && sign.verseEnd !== sign.verse ? `${sign.verse}-${sign.verseEnd}` : String(sign.verse) }),
          el('span', { class: 'chapter-sign-title', text: sign.title }),
          sign.kind ? el('span', { class: 'chapter-sign-kind', text: kindLabel(sign.kind) }) : null
        ]))));
      }

      // Cartão sugerido para partilhar: no fim do painel
      panel.appendChild(chapterCardSection());
    };
    view.isChapter = true;
    pushPanel(view, true);
    $('btn-chapter').classList.add('active');
  }

  function toggleChapterPanel() {
    if (chapterPanelOpen()) {
      closeSignPanel();
      saveState({ showChapter: false });
    } else {
      saveState({ showChapter: true });
      openChapterPanel();
    }
  }

  // ---------- marcadores de cor e favoritos do QuickVerse ----------
  const HL_COLORS = ['yellow', 'green', 'blue', 'pink', 'orange', 'purple', 'red', 'teal', 'lime', 'brown', 'indigo', 'gray'];

  // Um marcador feito por assunto segue a cor atual do assunto; os outros, a cor escolhida
  const markTopic = (mark) => (mark?.topic && topics?.get(mark.topic) ? mark.topic : null);
  const markColor = (mark) => (markTopic(mark) && topics.color(mark.topic)) || mark?.color || null;
  const markLabel = (mark) => (markTopic(mark) ? topics.name(mark.topic) : categoryName(mark.color));

  /** Cada cor é uma categoria: o nome escolhido pelo utilizador ou o sugerido */
  function categoryName(color) {
    return state.hlCategories?.[color]?.trim() || t(`qw.hl.cat.${color}`);
  }

  /** Editor dos nomes das categorias (Biblioteca e Configurações) */
  function categoryEditor(onChange = () => {}) {
    const rows = HL_COLORS.map((color) => {
      const input = el('input', {
        type: 'text', class: 'hl-cat-input', 'data-category': color, maxlength: '40',
        value: state.hlCategories?.[color] || '', placeholder: t(`qw.hl.cat.${color}`)
      });
      input.addEventListener('change', () => {
        const next = { ...(state.hlCategories || {}) };
        if (input.value.trim()) next[color] = input.value.trim();
        else delete next[color];
        saveState({ hlCategories: next });
        onChange();
      });
      return el('label', { class: 'hl-cat-row' }, [el('span', { class: `hl-dot hl-dot-${color}` }), input]);
    });
    return el('div', { class: 'hl-cat-editor' }, [
      el('p', { class: 'muted small', text: t('qw.hl.categoriesHint') }),
      ...rows
    ]);
  }

  function paintMarks() {
    const marks = passage?.highlights || {};
    const byTopic = passage?.highlightTopics || {};
    const favs = new Set(passage?.favorites || []);
    document.querySelectorAll('#reader [data-verse]').forEach((row) => {
      const verse = Number(row.dataset.verse);
      const color = marks[verse] ? markColor({ color: marks[verse], topic: byTopic[verse] }) : null;
      HL_COLORS.forEach((c) => row.classList.toggle(`hl-${c}`, color === c));
      row.classList.toggle('is-favorite', favs.has(verse));
    });
  }

  async function applyHighlight(verses, color, topic = null) {
    if (!verses.length || !passage) return;
    const result = await api.setHighlight({ bookId: state.bookId, chapter: state.chapter, verses, color, topic });
    passage.highlights = result.marks;
    passage.highlightTopics = result.topics;
    paintMarks();
    refreshSelection();
    toast(color ? t('qw.hl.marked', { category: markLabel({ color, topic }) }) : t('qw.hl.cleared'));
    if ($('section-library').classList.contains('active')) renderLibrary();
  }

  async function toggleFavorite(verses) {
    if (!verses.length || !passage) return;
    const ref = formatRef(state.bookId, state.chapter, verses);
    const column = passage.columns.find((c) => c.available && !c.original);
    const text = (column?.verses || []).filter((v) => verses.includes(v.verse)).map((v) => plain(v.text)).join(' ');
    const result = await api.toggleFavorite({ ref, text });
    if (!result?.ok) return;
    const favs = new Set(passage.favorites || []);
    verses.forEach((v) => (result.favorite ? favs.add(v) : favs.delete(v)));
    passage.favorites = [...favs];
    paintMarks();
    toast(result.favorite ? t('qw.hl.favoriteAdded', { ref }) : t('qw.hl.favoriteRemoved', { ref }));
  }

  /** Bolinhas de cor (e "sem cor") que aplicam o marcador aos versículos dados */
  function highlightPalette(getVerses, after = () => {}) {
    const current = () => {
      const verses = getVerses();
      const colors = new Set(verses.map((v) => passage?.highlights?.[v] || null));
      return colors.size === 1 ? [...colors][0] : undefined;
    };
    const active = current();
    return [
      ...HL_COLORS.map((color) => el('button', {
        class: `hl-dot hl-dot-${color}${active === color ? ' active' : ''}`, type: 'button', 'data-color': color,
        title: categoryName(color),
        onmouseenter: (event) => {
          const label = event.currentTarget.parentElement?.querySelector('.ctx-palette-label span');
          if (label) label.textContent = categoryName(color);
        },
        onmouseleave: (event) => {
          const label = event.currentTarget.parentElement?.querySelector('.ctx-palette-label span');
          if (label) label.textContent = t('qw.hl.mark');
        },
        onclick: () => { applyHighlight(getVerses(), color); after(); }
      })),
      el('button', {
        class: 'hl-dot hl-dot-none', type: 'button', 'data-color': 'none', title: t('qw.hl.clear'), icon: 'close',
        onclick: () => { applyHighlight(getVerses(), null); after(); }
      })
    ];
  }

  /** Marca os versículos com um assunto, na cor que o utilizador definiu para ele */
  const applyTopic = (verses, id) => applyHighlight(verses, topics.color(id), id);

  /**
   * Botões da marcação automática para os versículos dados: um por assunto quando são
   * poucos, senão um só botão que abre a lista. Sem assunto classificado, nenhum (fica a paleta).
   */
  function topicMarkButtons(getVerses, { className, after = () => {}, max = 1 } = {}) {
    const { ids } = topics.ofVerses(getVerses());
    if (!ids.length) return [];
    const pick = (id) => { applyTopic(getVerses(), id); after(); };
    if (ids.length <= max) {
      return ids.map((id) => {
        const button = topics.topicButton(id, pick, className);
        button.title = t('qw.topic.markAs', { topic: topics.name(id) });
        return button;
      });
    }
    return [el('button', {
      class: className, type: 'button', 'data-topic': 'choose', icon: 'marker', title: t('qw.topic.pick'),
      text: t('qw.topic.markChoose', { count: ids.length }),
      onclick: (event) => topics.mark(getVerses(), event.currentTarget, pick)
    })];
  }

  function renderSelectionPalette() {
    const box = $('sel-highlight');
    if (!box) return;
    const verses = () => [...selected].sort((a, b) => a - b);
    box.replaceChildren(...topicMarkButtons(verses, { className: 'hl-auto' }), ...highlightPalette(verses));
    const favs = new Set(passage?.favorites || []);
    const all = selected.size && [...selected].every((v) => favs.has(v));
    $('btn-favorite').classList.toggle('active', !!all);
  }

  // ---------- botão direito: menu do versículo e consulta do léxico ----------
  // Como no theWord: clicar com o botão direito numa palavra (ou numa seleção) e consultar.
  // As traduções não têm códigos Strong; a palavra liga-se ao original pela glosa (serviço).
  let ctxMenu = null;
  const foldTerm = (text) => String(text || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const shortStrong = (strong) => String(strong || '').replace(/^([HG])0+(?=\d)/, '$1');

  function closeContextMenu() {
    ctxMenu?.remove();
    ctxMenu = null;
  }

  /** Palavra debaixo do cursor (quando não há texto selecionado) */
  function wordAtPoint(x, y) {
    const range = document.caretRangeFromPoint?.(x, y);
    const node = range?.startContainer;
    if (!node || node.nodeType !== Node.TEXT_NODE) return '';
    const text = node.textContent;
    const isLetter = (ch) => /[\p{L}\p{M}'’-]/u.test(ch || '');
    let start = range.startOffset;
    let end = start;
    while (start > 0 && isLetter(text[start - 1])) start -= 1;
    while (end < text.length && isLetter(text[end])) end += 1;
    return text.slice(start, end).replace(/^['’-]+|['’-]+$/g, '');
  }

  function verseText(verse) {
    const column = passage?.columns.find((c) => c.available && !c.original);
    const item = column?.verses.find((v) => v.verse === verse);
    return item ? { text: plain(item.text), version: column.id } : null;
  }

  function openContextMenu(event) {
    const row = event.target.closest('#reader [data-verse]');
    if (!row || !passage) return;
    event.preventDefault();
    closeContextMenu();
    const verse = Number(row.dataset.verse);
    const sel = window.getSelection();
    let selection = sel && !sel.isCollapsed && row.contains(sel.anchorNode) ? sel.toString().replace(/\s+/g, ' ').trim() : '';
    if (selection.length > 80) selection = `${selection.slice(0, 80)}…`;
    const originalWord = event.target.closest('.ow');
    const word = selection || (originalWord ? '' : wordAtPoint(event.clientX, event.clientY));
    const ref = formatRef(state.bookId, state.chapter, [verse]);
    const verses = selected.has(verse) ? [...selected].sort((a, b) => a - b) : [verse];
    const refs = formatRef(state.bookId, state.chapter, verses);
    const xrefCount = xrefsOf(verse).length;
    const mainVersion = state.versions.find((id) => versionsById.has(id));
    const quoted = word.length > 28 ? `${word.slice(0, 28)}…` : word;

    const items = [];
    const add = (id, icon, label, action, hint = '') => items.push({ id, icon, label, action, hint });
    if (originalWord) add('ctx-original-word', 'search', t('qw.ctx.lookupOriginal', { word: originalWord.textContent }), () => originalWord.click());
    if (word && boot.original) add('ctx-lookup', 'search', t('qw.ctx.lookupWord', { word: quoted }), () => openConsultPanel(verse, word));
    if (boot.original) add('ctx-coded', 'languages', t('qw.ctx.codedVerse'), () => openConsultPanel(verse, ''), ref);
    if (boot.original) add('ctx-interlinear', 'layers', t('qw.ctx.interlinear'), () => showOriginalVerse(verse));
    if (xrefCount) add('ctx-xrefs', 'link', t('qw.ctx.xrefs', { count: xrefCount }), () => openXrefPanel(verse, null));
    add('ctx-xref-add', 'plus', t('qw.ctx.addXref'), () => openXrefPanel(verse, null, { add: true }), ref);
    if (word) add('ctx-search', 'search', t('qw.ctx.searchBible', { word: quoted }), () => {
      $('search-input').value = selection || word;
      showSection('search');
      runSearch();
    });
    items.push('-');
    add('ctx-listen', 'sound', t('qw.ctx.listenFrom'), async () => { await tts.open(); tts.start(verse); });
    if (selection) add('ctx-copy-selection', 'copy', t('qw.ctx.copySelection'), () => { api.copy(`${sel.toString().trim()}\r\n(${ref})`); toast(t('qw.bible.copied')); });
    add('ctx-copy', 'copy', verses.length > 1 ? t('qw.ctx.copyVerses', { ref: refs }) : t('qw.ctx.copyVerse'), () => copySelected(verses));
    add('ctx-select', 'check', selected.has(verse) ? t('qw.ctx.unselect') : t('qw.ctx.select'), () => toggleVerse(verse, { shiftKey: false }));
    items.push('-');
    add('ctx-theme', 'bookmark', t('qw.ctx.addTheme'), (anchor) => themes.pickAndAdd(anchor, [refs]), refs);
    add('ctx-sermon', 'mic', t('qw.ctx.addSermon'), () => sermon.addReference(refs));
    add('ctx-card', 'image', t('qw.ctx.card'), () => share.open({ reference: refs, version: mainVersion }));
    add('ctx-quickverse', 'external', t('qw.ctx.openQuickVerse'), () => api.openInQuickVerse(ref));

    const favs = new Set(passage.favorites || []);
    const isFav = verses.every((v) => favs.has(v));
    items.splice(items.findIndex((it) => it.id === 'ctx-theme'), 0, {
      id: 'ctx-favorite', icon: 'star',
      label: isFav ? t('qw.hl.removeFavorite') : t('qw.hl.addFavorite'),
      action: () => toggleFavorite(verses), hint: ''
    });
    showContextMenu(event, word ? `«${quoted}» · ${ref}` : ref, items, el('div', { class: 'ctx-mark' }, [
      // Marcar pelo assunto do versículo (cor definida nas Configurações) ou por uma cor à escolha
      ...topicMarkButtons(() => verses, { className: 'ctx-item ctx-topic', after: () => closeContextMenu(), max: 4 }),
      el('div', { class: 'ctx-palette', title: t('qw.hl.paletteTitle') }, [
        el('span', { class: 'ctx-palette-label', icon: 'marker' }, el('span', { text: t('qw.hl.mark') })),
        ...highlightPalette(() => verses, () => closeContextMenu())
      ])
    ]));
  }

  /** Botão direito numa referência cruzada da barra lateral: levar a passagem para o sermão ou estudo */
  function openXrefMenu(event, x) {
    event.preventDefault();
    event.stopPropagation();
    const ref = xrefLabel(x, true);
    const sameChapter = !x.endChapter || x.endChapter === x.chapter;
    const items = [];
    const add = (id, icon, label, action, hint = '') => items.push({ id, icon, label, action, hint });
    add('ctx-xref-sermon', 'mic', t('qw.ctx.addSermon'), () => sermon.addReference(ref));
    add('ctx-xref-theme', 'bookmark', t('qw.ctx.addTheme'), (anchor) => themes.pickAndAdd(anchor, [ref]));
    items.push('-');
    add('ctx-xref-copy', 'copy', t('qw.ctx.copyVerse'), async () => {
      const [data] = await xrefTexts([x]);
      const text = xrefPlain(data);
      if (!text) { toast(t('qw.bible.notInVersion')); return; }
      api.copy(`${text}\r\n(${ref})`);
      toast(t('qw.bible.copied'));
    });
    add('ctx-xref-open', 'external', t('qw.xref.open'), () => goTo(x.bookId, x.chapter, x.verse, sameChapter ? x.endVerse : null));
    showContextMenu(event, ref, items);
  }

  /** Desenha o menu de contexto no sítio do clique */
  function showContextMenu(event, head, items, extra = null) {
    closeContextMenu();
    ctxMenu = el('div', { class: 'ctx-menu', id: 'ctx-menu', role: 'menu' }, [
      el('div', { class: 'ctx-head', text: head }),
      extra,
      ...items.map((item) => (item === '-' ? el('div', { class: 'ctx-sep' }) : el('button', {
        class: 'ctx-item', id: item.id, role: 'menuitem', icon: item.icon, type: 'button',
        onclick: () => {
          // Âncora no sítio do clique (o seletor de temas abre junto dela)
          const anchor = el('div', { class: 'ctx-anchor', style: `left:${event.clientX}px;top:${event.clientY}px` });
          document.body.appendChild(anchor);
          setTimeout(() => anchor.remove(), 1500);
          closeContextMenu();
          item.action(anchor);
        }
      }, [el('span', { class: 'ctx-label', text: item.label }), item.hint ? el('span', { class: 'ctx-hint', text: item.hint }) : null])))
    ]);
    document.body.appendChild(ctxMenu);
    const { width, height } = ctxMenu.getBoundingClientRect();
    ctxMenu.style.left = `${Math.max(8, Math.min(event.clientX, window.innerWidth - width - 8))}px`;
    ctxMenu.style.top = `${Math.max(8, Math.min(event.clientY, window.innerHeight - height - 8))}px`;
    ctxMenu.querySelector('.ctx-item')?.focus();
  }

  /**
   * Consulta: o versículo da tradução e, por baixo, o versículo "codificado": cada palavra
   * original com a glosa e o código Strong (clicar no código abre o léxico).
   */
  let consultOrder = 'verse';   // 'verse' (ordem da tradução) | 'original'

  async function openConsultPanel(verse, word = '') {
    const source = verseText(verse);
    const data = await api.getCodedVerse({ bookId: state.bookId, chapter: state.chapter, verse, query: word, text: source?.text || '' });
    pushPanel((panel) => {
      panel.appendChild(el('div', { class: 'sign-kind', icon: 'search', text: `${t('qw.ctx.consultTitle')} · ${bookName(state.bookId)} ${state.chapter}:${verse}` }));
      if (source) {
        panel.appendChild(el('blockquote', { class: 'consult-verse' }, [
          ...(word ? highlight(source.text, [foldTerm(word)]) : [source.text]),
          el('span', { class: 'consult-version', text: ` ${source.version}` })
        ]));
      }
      if (!data) {
        panel.appendChild(el('p', { class: 'muted', text: t('qw.orig.notAvailable') }));
        return;
      }
      const best = data.matches.map((i) => data.words[i]);
      const topScore = best[0]?.score || 0;
      const matchSet = new Set(best.filter((w) => w.score >= topScore - 5).map((w) => w.index));
      if (word) {
        panel.appendChild(el('div', { class: 'eyebrow chapter-eyebrow', text: t('qw.ctx.matchesFor', { word }) }));
        if (best.length) {
          panel.appendChild(el('div', { class: 'consult-matches' }, best.slice(0, 4).map((w) => el('button', {
            class: `consult-match${matchSet.has(w.index) ? ' best' : ''}`, 'data-strong': w.strong,
            onclick: () => openLexiconPanel(w.strong)
          }, [
            el('span', { class: `consult-match-word ${w.lang === 'he' ? 'heb' : 'grk'}`, dir: w.lang === 'he' ? 'rtl' : 'ltr', text: w.word }),
            el('span', { class: 'consult-match-gloss', text: w.lexGloss || w.gloss }),
            el('span', { class: 'strong-code', text: shortStrong(w.strong) })
          ]))));
        } else {
          panel.appendChild(el('p', { class: 'muted small', text: t('qw.ctx.noMatch') }));
        }
      }
      const isHebrew = data.lang === 'he';
      const codeButton = (w) => el('button', {
        class: `strong-code${matchSet.has(w.index) ? ' match' : ''}`, 'data-strong': w.strong, dir: 'ltr',
        title: `${w.word} · ${w.translit} · ${w.gloss}${w.morphText ? ` · ${w.morphText}` : ''}`,
        text: shortStrong(w.strong), onclick: () => openLexiconPanel(w.strong)
      });
      const token = (w) => el('span', {
        class: `coded-token${matchSet.has(w.index) ? ' match' : ''}`,
        title: `${w.word} · ${w.translit} · ${w.morphText || w.morph || ''}`
      }, [
        el('span', { class: 'coded-gloss', dir: 'ltr', text: w.gloss }),
        codeButton(w),
        el('span', { class: `coded-orig ${isHebrew ? 'heb' : 'grk'}`, dir: isHebrew ? 'rtl' : 'ltr', text: w.word })
      ]);

      panel.appendChild(el('div', { class: 'consult-head' }, [
        el('div', { class: 'eyebrow', text: t('qw.ctx.codedTitle') }),
        el('div', { class: 'consult-order' }, ['verse', 'original'].map((mode) => el('button', {
          class: `consult-order-btn${consultOrder === mode ? ' active' : ''}`, 'data-order': mode, type: 'button',
          text: t(mode === 'verse' ? 'qw.ctx.orderVerse' : 'qw.ctx.orderOriginal'),
          onclick: () => { consultOrder = mode; renderPanel(); }
        })))
      ]));

      if (consultOrder === 'verse' && data.alignment) {
        // Ordem do versículo lido: o código fica a seguir à palavra da tradução
        const { tokens, tail, unmatched } = data.alignment;
        panel.appendChild(el('p', { class: 'coded-text', id: 'coded-verse', 'data-order': 'verse' }, [
          ...tokens.flatMap((tok) => {
            const w = tok.word !== null ? data.words[tok.word] : null;
            return [tok.before, el('span', { class: `coded-w${w ? ' linked' : ''}${w && matchSet.has(w.index) ? ' match' : ''}`, text: tok.text }), w ? codeButton(w) : null];
          }),
          tail
        ]));
        if (unmatched.length) {
          panel.appendChild(el('div', { class: 'eyebrow chapter-eyebrow', text: t('qw.ctx.unmatched') }));
          panel.appendChild(el('div', { class: 'coded-verse', dir: isHebrew ? 'rtl' : 'ltr' }, unmatched.map((i) => token(data.words[i]))));
        }
      } else {
        // Ordem do texto original (o hebraico lê-se da direita para a esquerda)
        panel.appendChild(el('div', { class: 'coded-verse', id: 'coded-verse', 'data-order': 'original', dir: isHebrew ? 'rtl' : 'ltr' },
          data.words.filter((w) => w.strong).map(token)));
      }
      panel.appendChild(el('p', { class: 'muted small', text: t('qw.ctx.codedHint') }));
      panel.appendChild(el('button', { class: 'btn outline', icon: 'layers', text: t('qw.ctx.interlinear'), onclick: () => showOriginalVerse(verse) }));
      panel.appendChild(el('p', { class: 'credits', text: t('qw.lex.credits') }));
      // A palavra procurada fica à vista
      setTimeout(() => panel.querySelector('.coded-token.match')?.scrollIntoView({ block: 'nearest' }), 0);
    }, true);
  }

  // ---------- línguas originais ----------
  const langClass = (lang) => (lang === 'he' ? 'heb' : 'grk');

  /** Linha de palavras originais (coluna "Original"): cada palavra abre o léxico */
  function originalLine(words) {
    const lang = words[0]?.lang;
    // Espaços reais entre palavras, para que copiar o texto saia correto
    // (o maqqef hebraico "־" já liga as palavras, por isso aí não há espaço)
    const nodes = [];
    words.forEach((w, index) => {
      if (index > 0 && !words[index - 1].word.endsWith('־')) nodes.push(' ');
      nodes.push(w);
    });
    return el('span', { class: `orig-line ${langClass(lang)}`, dir: lang === 'he' ? 'rtl' : 'ltr' },
      nodes.map((w) => (typeof w === 'string' ? w : el('span', {
        class: `ow${w.variant ? ' variant' : ''}${w.title ? ' title-word' : ''}`,
        title: `${w.translit} · ${w.gloss} · ${w.strong}${w.variant ? ' · ' + t('qw.orig.variantTR') : ''}`,
        text: w.word,
        onclick: (event) => {
          event.stopPropagation();
          if (w.strong) openLexiconPanel(w.strong, true);
        }
      }))));
  }

  /** Interlinear de um versículo: palavra, transliteração, glosa, Strong e morfologia */
  async function showOriginalVerse(verse) {
    const data = await api.getOriginalVerse({ bookId: state.bookId, chapter: state.chapter, verse });
    pushPanel((panel) => {
      panel.appendChild(el('div', { class: 'sign-kind', text: `${t('qw.orig.name')} · ${bookName(state.bookId)} ${state.chapter}:${verse}` }));
      if (!data) {
        panel.appendChild(el('p', { class: 'muted', text: t('qw.orig.notAvailable') }));
        return;
      }
      const glossNote = t('qw.orig.glossNote');
      panel.appendChild(el('p', { class: 'muted small', text: `${t('qw.orig.clickWord')} ${glossNote}.` }));

      const renderGroup = (words, heading) => {
        if (!words.length) return;
        if (heading) panel.appendChild(el('h4', { class: 'orig-heading', text: heading }));
        panel.appendChild(el('div', { class: `interlinear ${langClass(data.lang)}`, dir: data.lang === 'he' ? 'rtl' : 'ltr' },
          words.map((w) => el('button', {
            class: `il-word${w.variant ? ' variant' : ''}`,
            title: w.variant ? t('qw.orig.variantTR') : (w.morphText || w.morph || ''),
            onclick: () => openLexiconPanel(w.strong)
          }, [
            el('span', { class: 'il-orig', text: w.word }),
            el('span', { class: 'il-translit', dir: 'ltr', text: w.translit }),
            el('span', { class: 'il-gloss', dir: 'ltr', text: w.gloss }),
            el('span', { class: 'il-strong', dir: 'ltr', text: w.strong }),
            el('span', { class: 'il-morph', dir: 'ltr', text: w.morphText || w.morph || '' })
          ]))));
      };
      renderGroup(data.words.filter((w) => w.title), t('qw.orig.psalmTitle'));
      renderGroup(data.words.filter((w) => !w.title), data.words.some((w) => w.title) ? `${state.chapter}:${verse}` : null);
      panel.appendChild(el('p', { class: 'credits', text: t('qw.lex.credits') }));
    }, true);
  }

  /** Converte a definição (HTML restrito gerado no build) em nós, só com tags permitidas */
  function definitionNodes(html) {
    const doc = new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html');
    const walk = (node) => {
      if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent);
      if (node.nodeType !== Node.ELEMENT_NODE) return null;
      const tag = node.tagName.toLowerCase();
      if (tag === 'br') return document.createElement('br');
      const children = [...node.childNodes].map(walk).filter(Boolean);
      if (tag === 'b' || tag === 'i') {
        const out = document.createElement(tag);
        children.forEach((child) => out.appendChild(child));
        return out;
      }
      if (tag === 'a' && node.dataset.ref) {
        const target = parseStepRef(node.dataset.ref);
        if (target) {
          return el('button', { class: 'ref-inline', text: node.textContent, onclick: () => goTo(target.bookId, target.chapter, target.verse) });
        }
      }
      const fragment = document.createDocumentFragment();
      children.forEach((child) => fragment.appendChild(child));
      return fragment;
    };
    return [...doc.body.firstChild.childNodes].map(walk).filter(Boolean);
  }

  /** "Jhn.3.16", "1Jn.2.5", "Jude.12" -> { bookId, chapter, verse } */
  function parseStepRef(ref) {
    const match = String(ref).match(/^([1-3]?[A-Za-z]+)\.(\d+)(?:\.(\d+))?/);
    if (!match) return null;
    const bookId = boot.stepCodes?.[match[1].toLowerCase()];
    if (!bookId) return null;
    if (!match[3]) return { bookId, chapter: 1, verse: Number(match[2]) };
    return { bookId, chapter: Number(match[2]), verse: Number(match[3]) };
  }

  /** Entrada do léxico, usada no painel lateral e na secção Estudo */
  function renderLexiconEntry(container, entry) {
    if (!entry) {
      container.appendChild(el('p', { class: 'muted', text: t('qw.lex.none') }));
      return;
    }
    const isHebrew = entry.language === 'he';
    container.appendChild(el('div', { class: 'lex-head' }, [
      el('div', { class: `lex-lemma ${isHebrew ? 'heb' : 'grk'}`, dir: isHebrew ? 'rtl' : 'ltr', text: entry.lemma }),
      el('div', { class: 'lex-meta' }, [
        el('span', { class: 'lex-translit', text: entry.translit }),
        el('span', { class: 'lex-strong', text: entry.strong }),
        el('span', { class: 'lex-morph', title: entry.morph, text: entry.morph })
      ]),
      el('div', { class: 'lex-gloss', text: entry.gloss })
    ]));

    container.appendChild(el('p', { class: 'muted', text: t('qw.lex.occurrences', { total: entry.total, verses: entry.verses }) }));

    if (entry.glosses.length) {
      container.appendChild(el('h4', { text: t('qw.lex.translatedAs') }));
      container.appendChild(el('div', { class: 'gloss-chips' }, entry.glosses.map((g) => el('span', { class: 'gloss-chip', text: `${g.gloss} ` }, [el('b', { text: String(g.total) })]))));
    }

    container.appendChild(el('h4', { text: t('qw.lex.definition') }));
    const definition = el('div', { class: 'lex-definition', lang: entry.translated ? currentLanguage : 'en' }, definitionNodes(entry.definition));
    container.appendChild(definition);
    // Tradução automática: aviso e botão para ver o original em inglês
    if (entry.translated) {
      let showingOriginal = false;
      const toggle = el('button', { class: 'ref-link small lex-original-toggle', id: 'lex-original-toggle', text: t('qw.lex.showOriginal') });
      toggle.addEventListener('click', () => {
        showingOriginal = !showingOriginal;
        definition.replaceChildren(...definitionNodes(showingOriginal ? entry.definitionEn : entry.definition));
        definition.lang = showingOriginal ? 'en' : currentLanguage;
        toggle.textContent = showingOriginal ? t('qw.lex.showTranslation') : t('qw.lex.showOriginal');
      });
      container.appendChild(el('div', { class: 'lex-mt-note' }, [el('span', { class: 'muted small', icon: 'globe', text: t('qw.lex.machineNote') }), toggle]));
    }

    // Ocorrências agrupadas por livro
    if (entry.occurrences.length) {
      const groups = new Map();
      entry.occurrences.forEach((ref) => {
        if (!groups.has(ref.bookId)) groups.set(ref.bookId, []);
        groups.get(ref.bookId).push(ref);
      });
      const list = el('div', { class: 'occ-list' });
      groups.forEach((refs, bookId) => {
        const shown = refs.slice(0, 40);
        const row = el('div', { class: 'occ-book' }, [
          el('div', { class: 'occ-book-name' }, [el('span', { text: bookName(bookId) }), el('b', { text: String(entry.byBook[bookId] || refs.length) })]),
          el('div', { class: 'occ-refs' }, shown.map((ref) => el('button', {
            class: 'ref-link small',
            text: `${ref.chapter}:${ref.verse}`,
            onclick: () => goTo(ref.bookId, ref.chapter, ref.verse)
          })))
        ]);
        if (refs.length > shown.length) {
          const more = el('button', { class: 'ref-link small more', text: t('qw.lex.showAll', { count: refs.length }) });
          more.addEventListener('click', () => {
            const box = row.querySelector('.occ-refs');
            box.innerHTML = '';
            refs.forEach((ref) => box.appendChild(el('button', { class: 'ref-link small', text: `${ref.chapter}:${ref.verse}`, onclick: () => goTo(ref.bookId, ref.chapter, ref.verse) })));
          });
          row.querySelector('.occ-refs').appendChild(more);
        }
        list.appendChild(row);
      });
      container.appendChild(list);
    }
    container.appendChild(el('p', { class: 'credits', text: t('qw.lex.credits') }));
  }

  async function openLexiconPanel(strong, reset = false) {
    if (!strong) return;
    const entry = await api.getLexiconEntry(strong);
    pushPanel((panel) => renderLexiconEntry(panel, entry), reset);
  }

  // ---------- estudo: léxico ----------
  function renderLexiconView() {
    const view = $('lexicon-view');
    view.innerHTML = '';
    if (!boot.original) {
      view.appendChild(el('p', { class: 'muted', text: t('qw.lex.unavailable') }));
      return;
    }
    const input = el('input', { type: 'search', id: 'lex-input', placeholder: t('qw.lex.search'), autocomplete: 'off' });
    const filter = el('select', { id: 'lex-lang' }, [
      el('option', { value: 'all', text: t('qw.lex.all') }),
      el('option', { value: 'he', text: t('qw.lex.he') }),
      el('option', { value: 'gr', text: t('qw.lex.gr') })
    ]);
    const results = el('div', { class: 'lex-results', id: 'lex-results' }, [el('p', { class: 'muted', text: t('qw.lex.hint') })]);
    const entryBox = el('div', { class: 'lex-entry', id: 'lex-entry' });

    const run = async () => {
      const query = input.value.trim();
      if (!query) return;
      const list = await api.searchLexicon({ query, language: filter.value });
      results.innerHTML = '';
      if (!list.length) {
        results.appendChild(el('p', { class: 'muted', text: t('qw.lex.none') }));
        return;
      }
      list.forEach((item) => {
        const isHebrew = item.strong.startsWith('H');
        results.appendChild(el('button', { class: 'lex-item', onclick: async (event) => {
          results.querySelectorAll('.lex-item').forEach((node) => node.classList.remove('active'));
          event.currentTarget.classList.add('active');
          const entry = await api.getLexiconEntry(item.strong);
          entryBox.innerHTML = '';
          renderLexiconEntry(entryBox, entry);
          entryBox.scrollTop = 0;
        } }, [
          el('span', { class: 'lex-item-strong', text: item.strong }),
          el('span', { class: `lex-item-lemma ${isHebrew ? 'heb' : 'grk'}`, dir: isHebrew ? 'rtl' : 'ltr', text: item.lemma }),
          el('span', { class: 'lex-item-translit', text: item.translit }),
          el('span', { class: 'lex-item-gloss', text: item.gloss })
        ]));
      });
      results.querySelector('.lex-item')?.click();
    };

    const form = el('form', { class: 'search-form lex-form', onsubmit: (event) => { event.preventDefault(); run(); } }, [
      input, filter, el('button', { class: 'btn', type: 'submit', text: t('qw.search.button') })
    ]);
    view.append(
      el('div', { class: 'lex-top' }, [
        el('button', { class: 'btn btn-ghost', text: t('qw.lex.back'), onclick: () => showStudyHome() }),
        el('h2', { text: t('qw.lex.title') })
      ]),
      form,
      el('div', { class: 'lex-layout' }, [results, entryBox])
    );
    setTimeout(() => input.focus(), 0);
  }

  function hideStudyViews() {
    ['study-home', 'lexicon-view', 'sermon-view', 'theme-view', 'plan-view', 'share-view', 'topic-view'].forEach((id) => $(id).classList.add('hidden'));
  }

  function showStudyHome() {
    hideStudyViews();
    $('study-home').classList.remove('hidden');
    renderStudy();
  }

  function openLexiconView(query) {
    showSection('study');
    hideStudyViews();
    $('lexicon-view').classList.remove('hidden');
    renderLexiconView();
    if (query) {
      $('lex-input').value = query;
      $('lex-input').form.requestSubmit();
    }
  }

  // ---------- estudo ----------
  // Página como no estudo de interface: título, resumo em números, conteúdos com filtros
  // e pesquisa (estudos temáticos, sermões e documentos) e ferramentas ao lado.
  const studyState = { filter: 'all', query: '', detail: null };
  let studyItems = [];

  const KIND_ICON = { theme: 'bookmark', sermon: 'mic', doc: 'fileText' };

  function formatShortDate(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(boot.dateLocale, { dateStyle: 'medium' }).format(date);
  }

  async function loadStudyItems() {
    const [themeList, sermonList, docList] = await Promise.all([api.listThemes(), api.listSermons(), api.listDocuments()]);
    studyItems = [
      ...themeList.map((x) => ({ kind: 'theme', id: x.id, title: x.name || t('qw.theme.untitled'), meta: [x.description, t('qw.share.refsCount', { count: x.refs || 0 })].filter(Boolean).join(' · '), updated: x.updatedAt })),
      ...sermonList.map((x) => ({ kind: 'sermon', id: x.id, title: x.title || t('qw.sermon.untitled'), meta: [x.mainText, x.date].filter(Boolean).join(' · '), updated: x.updatedAt })),
      ...docList.map((x) => ({ kind: 'doc', id: x.id, title: x.title || t('qw.editor.untitled'), meta: x.preview || '', updated: x.updatedAt }))
    ].sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
    return { themes: themeList.length, sermons: sermonList.length, docs: docList.length };
  }

  function openStudyItem(item) {
    if (item.kind === 'theme') themes.open(item.id);
    else if (item.kind === 'sermon') sermon.open(item.id);
    else editor.open({ documentId: item.id });
  }

  async function showStudyDetail(item) {
    studyState.detail = item;
    const box = $('study-detail');
    box.classList.remove('hidden');
    box.innerHTML = '';
    let refs = [];
    let note = '';
    if (item.kind === 'theme') {
      const full = await api.getTheme(item.id);
      refs = (full?.refs || []).map((r) => r.ref);
      note = full?.description || '';
    } else if (item.kind === 'sermon') {
      const full = await api.getSermon(item.id);
      refs = [full?.mainText, ...(full?.blocks || []).flatMap((b) => b.refs)].filter(Boolean);
      note = [full?.occasion, full?.date].filter(Boolean).join(' · ');
    } else {
      note = item.meta;
    }
    box.append(
      el('button', { class: 'study-back', text: `← ${t('qw.study.closeDetails')}`, onclick: () => { box.classList.add('hidden'); studyState.detail = null; } }),
      el('div', { class: 'eyebrow', style: 'margin-top:16px', text: t(`qw.study.kindLong.${item.kind}`) }),
      el('h3', { text: item.title }),
      note ? el('p', { text: note }) : null,
      item.kind !== 'doc' ? el('p', { text: t('qw.study.savedRefs') }) : null,
      item.kind !== 'doc' ? el('div', { class: 'detail-ref' }, refs.length
        ? refs.map((ref) => el('button', { class: 'detail-ref-link', text: ref, onclick: () => openReferenceText(ref) }))
        : [el('span', { class: 'muted', text: t('qw.study.noRefs') })]) : null,
      el('div', { class: 'detail-actions' }, [el('button', { class: 'btn primary', icon: 'external', text: t('qw.study.open'), onclick: () => openStudyItem(item) })])
    );
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function renderStudyItems() {
    const list = $('study-items');
    if (!list) return;
    const query = studyState.query.trim().toLocaleLowerCase(currentLanguage);
    const visible = studyItems.filter((item) => (studyState.filter === 'all' || item.kind === studyState.filter)
      && `${item.title} ${item.meta}`.toLocaleLowerCase(currentLanguage).includes(query));
    $('items-count').textContent = t('qw.study.count', { count: visible.length });
    list.innerHTML = '';
    if (!visible.length) {
      list.appendChild(el('div', { class: 'empty-study', text: t('qw.study.empty') }));
      return;
    }
    visible.forEach((item) => list.appendChild(el('div', { class: 'study-row', 'data-kind': item.kind, 'data-id': item.id }, [
      el('div', { class: `study-row-icon kind-${item.kind}`, icon: KIND_ICON[item.kind] }),
      el('div', { class: 'study-row-body' }, [
        el('h3', { text: item.title }),
        el('p', { text: [item.meta, formatShortDate(item.updated)].filter(Boolean).join(' · ') || t('qw.study.noRefs') })
      ]),
      el('span', { class: 'study-kind', text: t(`qw.study.kind.${item.kind}`) }),
      el('button', { class: 'btn outline item-open', text: t('qw.study.details'), onclick: () => showStudyDetail(item) })
    ])));
  }

  async function renderStudy() {
    const root = $('study-home');
    if (!root) return;
    const counts = await loadStudyItems();
    root.innerHTML = '';
    const statCard = (titleKey, icon, value, noteKey) => el('div', { class: 'panel stat-card' }, [
      el('div', { class: 'stat-top' }, [el('span', { text: t(titleKey) }), el('span', { class: 'stat-icon', icon })]),
      el('strong', { text: String(value) }),
      el('p', { text: t(noteKey) })
    ]);
    const tool = (icon, titleKey, descKey, action, id) => el('button', { class: 'tool-link', id, disabled: !action, onclick: action || null }, [
      el('span', { class: 'stat-icon', icon }),
      el('span', {}, [el('strong', { text: t(titleKey) }), el('small', { text: t(descKey) })]),
      el('b', { class: 'tool-arrow', text: '›' })
    ]);
    const filters = ['all', 'theme', 'sermon', 'doc'].map((key) => el('button', {
      class: `filter${studyState.filter === key ? ' active' : ''}`, 'data-filter': key, text: t(`qw.study.filter.${key}`),
      onclick: (event) => {
        studyState.filter = key;
        event.currentTarget.parentElement.querySelectorAll('.filter').forEach((b) => b.classList.toggle('active', b.dataset.filter === key));
        $('study-detail').classList.add('hidden');
        renderStudyItems();
      }
    }));
    const search = el('input', { class: 'study-search', id: 'study-search', type: 'search', placeholder: t('qw.study.searchPlaceholder'), value: studyState.query });
    search.addEventListener('input', () => { studyState.query = search.value; renderStudyItems(); });

    root.append(
      el('div', { class: 'study-heading' }, [
        el('div', {}, [
          el('div', { class: 'eyebrow', text: t('qw.study.eyebrow') }),
          el('h1', { text: t('qw.nav.study') }),
          el('p', { text: t('qw.study.subtitle') })
        ]),
        el('button', { class: 'btn primary', id: 'study-new', icon: 'plus', text: t('qw.study.newStudy'), onclick: () => themes.createNew() })
      ]),
      el('div', { class: 'study-overview' }, [
        el('div', { class: 'study-intro' }, [
          el('div', { class: 'eyebrow', text: t('qw.study.introEyebrow') }),
          el('h2', { text: t('qw.study.introTitle') }),
          el('p', { text: t('qw.study.introText') })
        ]),
        statCard('qw.study.themes', 'bookmark', counts.themes, 'qw.study.statThemesNote'),
        statCard('qw.study.statSermons', 'mic', counts.sermons, 'qw.study.statSermonsNote')
      ]),
      el('div', { class: 'section-title' }, [
        el('div', {}, [el('h2', { text: t('qw.study.contents') }), el('p', { text: t('qw.study.contentsNote') })]),
        el('span', { class: 'study-count', id: 'items-count' })
      ]),
      el('div', { class: 'study-columns' }, [
        el('div', {}, [
          el('section', { class: 'panel study-list' }, [
            el('div', { class: 'list-toolbar' }, [...filters, search]),
            el('div', { id: 'study-items' })
          ]),
          el('div', { class: 'panel study-detail hidden', id: 'study-detail' })
        ]),
        el('aside', { class: 'panel aside-panel' }, [
          el('div', { class: 'aside-head' }, [el('h3', { text: t('qw.study.tools') }), el('span', { text: t('qw.study.toolsTag') })]),
          el('div', { class: 'tools-grid' }, [
            tool('languages', 'qw.study.tool.lexicon', 'qw.study.tool.lexiconDesc', boot.original ? () => openLexiconView() : null, 'tool-lexicon'),
            tool('flag', 'qw.topic.title', 'qw.topic.toolDesc', () => topics.open(), 'tool-topics'),
            tool('bookmark', 'qw.study.themes', 'qw.study.tool.themesDesc', () => themes.open(), 'tool-themes'),
            tool('mic', 'qw.study.sermon', 'qw.study.tool.sermonDesc', () => sermon.open(), 'tool-sermon'),
            tool('calendar', 'qw.study.plans', 'qw.study.tool.plansDesc', () => plans.open(), 'tool-plans'),
            tool('share', 'qw.study.share', 'qw.study.tool.shareDesc', () => share.open(), 'tool-share'),
            tool('sound', 'qw.study.tool.tts', 'qw.study.tool.ttsDesc', () => tts.open(), 'tool-tts')
          ])
        ])
      ])
    );
    renderStudyItems();
  }

  // ---------- pesquisa ----------
  function normalizeWithMap(text) {
    let norm = '';
    const map = [];
    for (let i = 0; i < text.length; i += 1) {
      const piece = text[i].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      for (let j = 0; j < piece.length; j += 1) { norm += piece[j]; map.push(i); }
    }
    return { norm, map };
  }

  function highlight(text, terms) {
    const { norm, map } = normalizeWithMap(text);
    const ranges = [];
    terms.forEach((term) => {
      if (!term) return;
      let from = 0;
      while (true) {
        const index = norm.indexOf(term, from);
        if (index === -1) break;
        ranges.push([map[index], map[index + term.length - 1] + 1]);
        from = index + term.length;
      }
    });
    ranges.sort((a, b) => a[0] - b[0]);
    const nodes = [];
    let cursor = 0;
    ranges.forEach(([start, end]) => {
      if (start < cursor) return;
      nodes.push(text.slice(cursor, start));
      nodes.push(el('mark', { text: text.slice(start, end) }));
      cursor = end;
    });
    nodes.push(text.slice(cursor));
    return nodes;
  }

  async function runSearch() {
    const query = $('search-input').value.trim();
    if (!query) return;
    $('search-summary').textContent = t('qw.loading');
    $('search-results').innerHTML = '';
    $('search-books').innerHTML = '';

    const params = {
      query,
      version: $('search-version').value,
      scope: $('search-scope').value,
      mode: $('search-mode').value,
      wholeWord: $('search-whole').checked
    };
    const outcome = await api.search(params);

    if (outcome.type === 'reference') {
      $('search-summary').textContent = '';
      const r = outcome.reference;
      await goTo(r.bookId, r.chapter, r.verse, r.verseEnd);
      return;
    }

    lastSearch = outcome;
    lastSearchParams = params;
    searchBookResults = new Map();
    searchBookFilter = null;
    renderSearchResults();
  }

  // Com mais ocorrências do que as mostradas, cada livro é pedido à parte (e guardado)
  async function pickSearchBook(id) {
    searchBookFilter = id;
    const outcome = lastSearch;
    const truncated = outcome && outcome.total > outcome.results.length;
    if (id && truncated && !searchBookResults.has(id)) {
      const inBook = await api.search({ ...lastSearchParams, scope: id });
      if (lastSearch !== outcome) return;   // entretanto fez-se outra pesquisa
      searchBookResults.set(id, inBook.type === 'results' ? inBook : { total: 0, results: [] });
    }
    renderSearchResults();
  }

  function renderSearchResults() {
    const outcome = lastSearch;
    const summary = $('search-summary');
    const list = $('search-results');
    const side = $('search-books');
    list.innerHTML = '';
    side.innerHTML = '';

    $('btn-search-theme').classList.toggle('hidden', !(outcome && outcome.total));
    if (!outcome || !outcome.total) {
      summary.textContent = t('qw.search.none');
      return;
    }
    // Resultados a mostrar: os do livro escolhido (pedidos à parte, se a lista geral veio cortada)
    const inBook = searchBookFilter ? searchBookResults.get(searchBookFilter) : null;
    const shown = inBook
      ? inBook.results
      : outcome.results.filter((r) => !searchBookFilter || r.bookId === searchBookFilter);
    const available = searchBookFilter ? (outcome.byBook[searchBookFilter] || shown.length) : outcome.total;
    const truncated = outcome.total > outcome.results.length;
    summary.textContent = available > shown.length
      ? t('qw.search.resultsLimited', { total: available, shown: shown.length })
      : t('qw.search.results', { total: available });

    // Filtro por livro
    const bookIds = Object.keys(outcome.byBook);
    if (bookIds.length > 1) {
      side.appendChild(el('button', { class: `book-filter ${searchBookFilter ? '' : 'active'}`, onclick: () => pickSearchBook(null) },
        [el('span', { text: t('qw.search.allBooks') }), el('span', { text: String(outcome.total) })]));
      bookIds.forEach((id) => {
        side.appendChild(el('button', { class: `book-filter ${searchBookFilter === id ? 'active' : ''}`, 'data-book': id, onclick: () => pickSearchBook(id) },
          [el('span', { text: bookName(id) }), el('span', { text: String(outcome.byBook[id]) })]));
      });
    }

    if (truncated && !searchBookFilter && bookIds.length > 1) {
      list.appendChild(el('div', { class: 'search-more', id: 'search-more', text: t('qw.search.moreHint') }));
    }
    shown
      .forEach((r) => {
        list.appendChild(el('div', { class: 'result', onclick: () => {
          if (!state.versions.includes(outcome.version)) {
            const versions = [outcome.version, ...state.versions.filter((v) => v !== outcome.version)].slice(0, boot.maxParallel);
            saveState({ versions });
            renderVersionBar();
          }
          goTo(r.bookId, r.chapter, r.verse);
        } }, [
          el('div', { class: 'result-ref', text: `${bookName(r.bookId)} ${r.chapter}:${r.verse}` }),
          el('div', { class: 'result-text' }, highlight(plain(r.text), outcome.terms))
        ]));
      });
  }

  // ---------- biblioteca ----------
  async function renderLibrary() {
    const data = await api.getLibrary();
    const list = $('library-list');
    list.innerHTML = '';
    document.querySelectorAll('.tab').forEach((tab) => tab.classList.toggle('active', tab.dataset.tab === librarySection));
    let items = data[librarySection] || [];
    if (librarySection === 'highlights') {
      // Filtros: uma categoria por assunto marcado e por cor escolhida à mão, só as que têm versículos
      const keyOf = (mark) => markTopic(mark) || `c:${mark.color}`;
      const groups = new Map();
      items.forEach((mark) => {
        const key = keyOf(mark);
        if (!groups.has(key)) groups.set(key, { key, mark, count: 0 });
        groups.get(key).count += 1;
      });
      if (libraryHighlightFilter !== 'all' && !groups.has(libraryHighlightFilter)) libraryHighlightFilter = 'all';
      const chips = [{ key: 'all' }, ...[...groups.values()].sort((a, b) => b.count - a.count)];
      list.appendChild(el('div', { class: 'hl-filter' }, chips.map(({ key, mark, count }) => el('button', {
        class: `hl-filter-btn${libraryHighlightFilter === key ? ' active' : ''}`, 'data-filter-color': key, type: 'button',
        onclick: () => { libraryHighlightFilter = key; renderLibrary(); }
      }, key === 'all'
        ? [el('span', { text: t('qw.hl.all') }), el('b', { text: String(items.length) })]
        : [el('span', { class: `hl-dot hl-dot-${markColor(mark)}` }), el('span', { text: markLabel(mark) }), el('b', { text: String(count) })]))
        .concat(el('button', {
          class: 'btn btn-ghost hl-edit-categories', id: 'hl-edit-categories', type: 'button', icon: 'edit', text: t('qw.hl.editCategories'),
          onclick: () => {
            const box = $('hl-cat-box');
            libraryCategoriesOpen = box.classList.toggle('hidden') === false;
            if (!box.childElementCount) box.appendChild(categoryEditor(() => renderLibrary()));
          }
        }))));
      const catBox = el('div', { class: `hl-cat-box${libraryCategoriesOpen ? '' : ' hidden'}`, id: 'hl-cat-box' });
      if (libraryCategoriesOpen) catBox.appendChild(categoryEditor(() => renderLibrary()));
      list.appendChild(catBox);
      if (libraryHighlightFilter !== 'all') items = items.filter((i) => keyOf(i) === libraryHighlightFilter);
    }
    if (!items.length) {
      list.appendChild(el('div', { class: 'empty', text: librarySection === 'highlights' ? t('qw.hl.empty') : t('qw.library.empty') }));
      return;
    }
    const dateFormat = new Intl.DateTimeFormat(boot.dateLocale, { dateStyle: 'medium', timeStyle: 'short' });
    items.forEach((item) => {
      const snippet = plain(item.text);
      const isMark = librarySection === 'highlights';
      list.appendChild(el('div', {
        class: `result${isMark ? ` hl-result hl-${markColor(item)}` : ''}`,
        onclick: () => (isMark ? goTo(item.bookId, item.chapter, item.verse) : openReferenceText(item.ref))
      }, [
        isMark ? el('button', {
          class: 'icon-mini hl-remove', title: t('qw.hl.clear'), icon: 'close',
          onclick: async (event) => {
            event.stopPropagation();
            await api.setHighlight({ bookId: item.bookId, chapter: item.chapter, verses: [item.verse], color: null });
            if (passage && passage.bookId === item.bookId && passage.chapter === item.chapter) {
              delete passage.highlights[item.verse];
              if (passage.highlightTopics) delete passage.highlightTopics[item.verse];
              paintMarks();
            }
            renderLibrary();
          }
        }) : null,
        el('div', { class: 'result-ref' }, [
          el('span', { text: item.ref + (item.timestamp ? `  ·  ${dateFormat.format(new Date(item.timestamp))}` : '') }),
          isMark ? el('span', { class: `hl-cat-badge hl-badge-${markColor(item)}`, text: markLabel(item) }) : null
        ]),
        el('div', { class: 'result-text', text: snippet.length > 260 ? snippet.slice(0, 260) + '…' : snippet })
      ]));
    });
  }

  // ---------- arranque ----------
  function bindEvents() {
    document.querySelectorAll('.rail-item').forEach((item) => item.addEventListener('click', () => showSection(item.dataset.section)));
    $('book-btn').addEventListener('click', () => togglePicker('books'));
    $('chapter-btn').addEventListener('click', () => togglePicker('chapters'));
    document.addEventListener('mousedown', (event) => {
      if (picker && !$('bk-pop').contains(event.target) && !event.target.closest('#book-btn, #chapter-btn')) closePicker();
    }, true);
    window.addEventListener('blur', closePicker);
    $('btn-prev').addEventListener('click', () => step(-1));
    $('btn-next').addEventListener('click', () => step(1));
    $('goto-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const value = $('goto-input').value.trim();
      if (value && await openReferenceText(value)) $('goto-input').value = '';
    });
    $('btn-font-down').addEventListener('click', () => { saveState({ fontSize: Math.max(12, state.fontSize - 1) }); $('reader').style.setProperty('--qw-font', `${state.fontSize}px`); });
    $('btn-font-up').addEventListener('click', () => { saveState({ fontSize: Math.min(30, state.fontSize + 1) }); $('reader').style.setProperty('--qw-font', `${state.fontSize}px`); });
    $('toggle-signs').addEventListener('change', (e) => {
      saveState({ showSigns: e.target.checked });
      if (!e.target.checked) closeSignPanel();
      if (passage) renderPassage();
      refreshSelection();
    });
    $('add-version').addEventListener('change', (e) => {
      const id = e.target.value;
      if (!id) return;
      if (state.versions.length >= boot.maxParallel) { toast(t('qw.bible.maxVersions', { max: boot.maxParallel })); return; }
      saveState({ versions: [...state.versions, id] });
      renderVersionBar();
      loadPassage();
    });
    $('btn-copy-selected').addEventListener('click', copySelected);
    $('btn-tts').addEventListener('click', () => tts.toggle());
    $('btn-chapter').addEventListener('click', toggleChapterPanel);
    $('btn-xrefs').addEventListener('click', () => {
      saveState({ showXrefs: !state.showXrefs });
      $('btn-xrefs').classList.toggle('active', state.showXrefs);
      if (passage) renderPassage();
      refreshSelection();
    });
    $('reader').addEventListener('scroll', hideXrefTip);
    // Botão direito no texto bíblico
    $('reader').addEventListener('contextmenu', openContextMenu);
    document.addEventListener('mousedown', (event) => { if (ctxMenu && !ctxMenu.contains(event.target)) closeContextMenu(); }, true);
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeContextMenu(); });
    window.addEventListener('blur', closeContextMenu);
    window.addEventListener('resize', closeContextMenu);
    $('reader').addEventListener('scroll', closeContextMenu);
    $('btn-theme').addEventListener('click', (event) => {
      if (!selected.size) return;
      themes.pickAndAdd(event.currentTarget, [formatRef(state.bookId, state.chapter, [...selected])]);
    });
    $('btn-search-theme').addEventListener('click', (event) => {
      if (!lastSearch?.results?.length) return;
      const refs = lastSearch.results
        .filter((r) => !searchBookFilter || r.bookId === searchBookFilter)
        .slice(0, 300)
        .map((r) => formatRef(r.bookId, r.chapter, [r.verse]));
      themes.pickAndAdd(event.currentTarget, refs);
    });
    $('btn-sermon').addEventListener('click', () => {
      if (!selected.size) return;
      sermon.addReference(formatRef(state.bookId, state.chapter, [...selected]));
    });
    $('btn-share').addEventListener('click', () => {
      if (!selected.size) return;
      const version = state.versions.find((id) => versionsById.has(id));
      share.open({ reference: formatRef(state.bookId, state.chapter, [...selected]), version });
    });
    // Referência própria para o (primeiro) versículo selecionado
    $('btn-add-xref').addEventListener('click', () => {
      const first = [...selected].sort((x, y) => x - y)[0];
      if (first) openXrefPanel(first, null, { add: true });
    });
    $('btn-original').addEventListener('click', () => {
      const first = [...selected].sort((x, y) => x - y)[0];
      if (first) showOriginalVerse(first);
    });
    $('btn-clear-selection').addEventListener('click', clearSelection);
    $('btn-favorite').addEventListener('click', () => toggleFavorite([...selected].sort((a, b) => a - b)));
    $('search-form').addEventListener('submit', (e) => { e.preventDefault(); runSearch(); });
    document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => { librarySection = tab.dataset.tab; renderLibrary(); }));

    document.addEventListener('keydown', (e) => {
      const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName);
      // No Editor, Ctrl+F e Ctrl+H são o localizar e substituir do documento
      if (e.ctrlKey && ['f', 'h'].includes(e.key.toLowerCase()) && $('section-editor').classList.contains('active')
        && editor?.openFind({ replace: e.key.toLowerCase() === 'h' })) { e.preventDefault(); return; }
      if (e.ctrlKey && e.key.toLowerCase() === 'f') { e.preventDefault(); showSection('search'); return; }
      if (e.ctrlKey && e.key.toLowerCase() === 'c' && selected.size && $('section-bible').classList.contains('active') && !window.getSelection()?.toString()) { e.preventDefault(); copySelected(); return; }
      if (typing || !$('section-bible').classList.contains('active')) return;
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'Escape') { clearSelection(); closeSignPanel(); }
    });

    api.onNavigate((target) => handleTarget(target));
    api.onThemeChanged((data) => {
      if (data?.name) boot.theme = data.name;
      applyTheme(data?.name).then(() => settings?.applyPrefs());
    });
    // Comentários novos descarregados: mostrar já, sem reiniciar
    api.onContentUpdated(() => {
      toast(t('update.contentUpdated'), 3500);
      if (passage) loadPassage();
    });
    api.onConfigUpdated((config) => {
      if (config?.language && config.language !== currentLanguage) {
        Promise.all([sermon?.flushSave(), themes?.flushSave(), editor?.flushSave()]).finally(() => window.location.reload());
      }
    });
    api.onLibraryChanged(async () => {
      if ($('section-library').classList.contains('active')) renderLibrary();
      if (passage) {
        const fresh = await api.getPassage({ versions: state.versions, bookId: state.bookId, chapter: state.chapter });
        if (fresh && fresh.bookId === passage.bookId && fresh.chapter === passage.chapter) {
          passage.favorites = fresh.favorites;
          paintMarks();
          if (selected.size) renderSelectionPalette();
        }
      }
    });
    // Sincronização com o celular: destaques, referências e listas podem ter mudado.
    // O editor aberto não é recarregado (para não perder o que se está a escrever).
    api.onSyncApplied(async () => {
      if (passage) {
        const fresh = await api.getPassage({ versions: state.versions, bookId: state.bookId, chapter: state.chapter });
        if (fresh && fresh.bookId === passage.bookId && fresh.chapter === passage.chapter) {
          Object.assign(passage, {
            highlights: fresh.highlights,
            highlightTopics: fresh.highlightTopics,
            favorites: fresh.favorites,
            userXrefs: fresh.userXrefs
          });
          renderPassage();
          refreshSelection();
          renderPanel();
        }
      }
      if ($('section-library').classList.contains('active')) renderLibrary();
      if ($('section-study').classList.contains('active') && !$('study-home').classList.contains('hidden')) renderStudy();
    });
  }

  async function init() {
    boot = await api.bootstrap();
    strings = boot.strings;
    currentLanguage = boot.language;
    books = boot.books;
    booksById = new Map(books.map((b) => [b.id, b]));
    versionsById = new Map(boot.versions.map((v) => [v.id, v]));
    state = boot.state;

    await applyTheme(boot.theme);
    applyTranslations();
    renderVersionBar();
    versionOptions($('search-version'), state.versions[0]);
    $('toggle-signs').checked = state.showSigns !== false;
    $('btn-original').classList.toggle('hidden', !boot.original);
    $('btn-xrefs').classList.toggle('hidden', !boot.crossrefs);
    $('btn-xrefs').classList.toggle('active', state.showXrefs !== false);
    sermon = window.QWSermon.create({
      api, el, t, toast, goTo, showSection, showStudyHome, hideStudyViews, showContextMenu,
      getBoot: () => boot,
      getLanguage: () => currentLanguage,
      getDefaultVersion: () => state.versions.find((id) => versionsById.has(id)) || boot.versions[0].id,
      getSermonId: () => state.sermonId || null,
      setSermonId: (id) => saveState({ sermonId: id }),
      openInEditor: (id) => editor.openSermon(id)
    });
    tts = window.QWTts.create({
      api, el, t, toast, showSection, bookName,
      getBoot: () => boot,
      getPassage: () => passage,
      getState: () => state,
      saveState,
      getSelectedVerses: () => [...selected].sort((a, b) => a - b),
      versionLanguage: (id) => versionsById.get(id)?.language || currentLanguage,
      nextChapter: async () => {
        const before = `${state.bookId}|${state.chapter}`;
        await step(1);
        return `${state.bookId}|${state.chapter}` !== before;
      }
    });
    plans = window.QWPlans.create({
      api, el, t, toast, goTo, showSection, showStudyHome, hideStudyViews, bookName,
      getBoot: () => boot,
      getPlanId: () => state.planId || null,
      setPlanId: (id) => saveState({ planId: id }),
      getPinned: () => (Array.isArray(state.pinnedPlans) ? state.pinnedPlans : []),
      setPinned: (ids) => saveState({ pinnedPlans: ids })
    });
    themes = window.QWThemes.create({
      api, el, t, toast, goTo, showSection, showStudyHome, hideStudyViews,
      getBoot: () => boot,
      getLanguage: () => currentLanguage,
      getDefaultVersion: () => state.versions.find((id) => versionsById.has(id)) || boot.versions[0].id,
      getThemeId: () => state.themeId || null,
      setThemeId: (id) => saveState({ themeId: id }),
      onThemesChanged: () => { if (passage) loadPassage(); },
      openSermon: (id) => sermon.open(id)
    });
    share = window.QWShare.create({
      api, el, t, toast, showSection, showStudyHome, hideStudyViews, versionOptions,
      getBoot: () => boot,
      getDefaultVersion: () => state.versions.find((id) => versionsById.has(id)) || boot.versions[0].id,
      openTheme: (id) => themes.open(id),
      openSermon: (id) => sermon.open(id),
      openPlan: (id) => plans.open(id)
    });
    topics = window.QWTopics.create({
      api, el, t, toast, saveState, formatRef, goTo,
      getBoot: () => boot,
      getState: () => state,
      getPassage: () => passage,
      getLanguage: () => currentLanguage,
      getVersion: () => state.versions.find((id) => versionsById.has(id)) || boot.versions[0].id,
      pickTheme: (anchor, refs) => themes.pickAndAdd(anchor, refs),
      showStudyView: (id) => { showSection('study'); hideStudyViews(); $(id).classList.remove('hidden'); },
      showStudyHome,
      // Cor de um assunto trocada: os versículos marcados por assunto mudam de cor
      onColorsChanged: () => { if (passage) { paintMarks(); refreshSelection(); } }
    });
    editor = window.QWEditor.create({
      api, el, t, toast, showSection, versionOptions,
      getBoot: () => boot,
      getLanguage: () => currentLanguage,
      getDefaultVersion: () => state.versions.find((id) => versionsById.has(id)) || boot.versions[0].id,
      sermonDocument: (id) => sermon.documentFor(id),
      // Cor da folha (leitura): a mesma das Configurações
      getPaper: () => state.editorPaper || window.QWSettings.defaultPaper(),
      setPaper: (color) => { saveState({ editorPaper: color }); settings?.applyPrefs(); },
      openSermon: async (id) => { await editor.leave(); sermon.open(id); }
    });
    settings = window.QWSettings.create({
      api, el, t, toast,
      getBoot: () => boot,
      getState: () => state,
      saveState,
      openShare: () => share.open(),
      categoryEditor: () => categoryEditor(() => { if (passage) paintMarks(); }),
      topicColorEditor: () => topics.colorEditor(),
      // Uma camada da leitura mudou nas Configurações: refletir na barra e no texto
      onReaderChanged: (partial) => {
        $('toggle-signs').checked = state.showSigns !== false;
        $('btn-xrefs').classList.toggle('active', state.showXrefs !== false);
        if ('showChapter' in partial && !partial.showChapter) closeSignPanel();
        if (passage) loadPassage();
      }
    });
    projection = window.QWProjection.create({
      api, el, t, toast, plain, bookName, formatRef, versionOptions,
      getBoot: () => boot,
      getState: () => state,
      saveState
    });
    reader = window.QWReader?.create({
      api, el, t, toast, showSection, bookName,
      getState: () => state,
      saveState,
      verseTexts: (items) => xrefTexts(items),
      previewRef: (anchor, item, label, only) => showXrefTip(anchor, item, label, only),
      hidePreview: () => hideXrefTip(),
      stopOtherSpeech: () => tts?.stop(),
      // Cor da folha para ler: a mesma do editor e das Configurações
      getPaper: () => state.editorPaper || window.QWSettings.defaultPaper(),
      setPaper: (color) => { saveState({ editorPaper: color }); settings?.applyPrefs(); },
      openReference: (text) => openReferenceText(text),
      addToSermon: (ref) => sermon.addReference(ref),
      addToTheme: (anchor, refs) => themes.pickAndAdd(anchor, refs),
      showContextMenu
    }) || null;
    sabbath = window.QWSabbath.create({
      api, el, t, toast, showSection, plain,
      getBoot: () => boot,
      getLanguage: () => currentLanguage,
      getState: () => state,
      saveState,
      openReference: (text) => openReferenceText(text),
      addToSermon: (ref) => sermon.addReference(ref),
      addToTheme: (anchor, refs) => themes.pickAndAdd(anchor, refs),
      showContextMenu
    });
    // Botão direito do QuickVerse: "Adicionar ao sermão / estudo / documento"
    api.onExternalAdd?.(async (request) => {
      let result = { ok: false };
      try {
        const handlers = { sermon, theme: themes, doc: editor };
        const target = handlers[request?.kind];
        if (target) result = await target.addFromOutside(request);
        // Página inicial do Estudo à vista: contagens e lista ficam em dia
        if (result?.ok && !$('study-home')?.classList.contains('hidden')) renderStudy();
      } catch (error) {
        console.error('[QW] Adicionar a partir do QuickVerse:', error);
      }
      api.externalAddDone(request?.requestId, result);
    });
    api.externalReady?.();
    settings.applyPrefs();
    window.QWResize?.start(t('qw.resize.hint'));
    renderStudy();
    bindEvents();
    plans.renderShortcuts().catch(() => {});

    if (boot.target) {
      await handleTarget(boot.target);
    } else {
      await loadPassage();
    }
  }

  init().catch((error) => {
    console.error('[QW] arranque:', error);
    document.body.appendChild(el('div', { class: 'empty', text: String(error) }));
  });
})();
