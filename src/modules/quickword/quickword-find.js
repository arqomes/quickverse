// src/modules/quickword/quickword-find.js - Barra de localizar e substituir do Editor
//
// A procura e a substituição estão em shared/utils/text-find.js (comum ao app Android);
// aqui fica só a barra: campos, contagem, opções e atalhos.
// Carregado antes de quickword-editor.js.
(() => {
  /**
   * ctx: { el, t, toast, getRoot, getScroller, isEditable }
   * Devolve { node, open, close, toggle, isOpen, contentChanged, dispose }.
   */
  function create(ctx) {
    const { el, t, toast, getRoot, getScroller, isEditable } = ctx;
    const finder = window.QWTextFind.createFinder({ getRoot });
    const options = { matchCase: false, wholeWord: false };
    let refreshTimer = null;

    const findInput = el('input', { type: 'text', class: 'find-input', id: 'find-input', placeholder: t('qw.find.placeholder'), 'aria-label': t('qw.find.placeholder') });
    const replaceInput = el('input', { type: 'text', class: 'find-input', id: 'find-replace-input', placeholder: t('qw.find.replacePlaceholder'), 'aria-label': t('qw.find.replacePlaceholder') });
    const count = el('span', { class: 'find-count muted small', id: 'find-count' });
    const optionButton = (key, label, titleKey) => {
      const button = el('button', { class: 'tool-btn find-option', type: 'button', id: `find-${key}`, title: t(titleKey), 'aria-pressed': 'false', text: label });
      button.addEventListener('click', () => {
        options[key] = !options[key];
        button.classList.toggle('active', options[key]);
        button.setAttribute('aria-pressed', String(options[key]));
        search();
      });
      return button;
    };
    const replaceOne = el('button', { class: 'btn btn-ghost', type: 'button', id: 'find-replace-one', text: t('qw.find.replace'), onclick: () => replaceCurrent() });
    const replaceEvery = el('button', { class: 'btn btn-ghost', type: 'button', id: 'find-replace-all', text: t('qw.find.replaceAll'), onclick: () => replaceAll() });
    const replaceGroup = el('div', { class: 'find-group find-replace-group' }, [replaceInput, replaceOne, replaceEvery]);
    const node = el('div', { class: 'editor-find hidden', id: 'editor-find', role: 'search' }, [
      el('div', { class: 'find-group' }, [
        findInput, count,
        el('button', { class: 'icon-btn', type: 'button', id: 'find-prev', icon: 'chevronLeft', title: t('qw.find.prev'), onclick: () => step(-1) }),
        el('button', { class: 'icon-btn', type: 'button', id: 'find-next', icon: 'chevronRight', title: t('qw.find.next'), onclick: () => step(1) }),
        optionButton('matchCase', 'Aa', 'qw.find.matchCase'),
        optionButton('wholeWord', t('qw.find.wholeWordShort'), 'qw.find.wholeWord')
      ]),
      replaceGroup,
      el('button', { class: 'icon-mini find-close', type: 'button', id: 'find-close', icon: 'close', title: t('qw.find.close'), onclick: () => close() })
    ]);

    const isOpen = () => !node.classList.contains('hidden');

    function show({ total, current }) {
      const has = total > 0;
      count.textContent = !findInput.value ? '' : has ? t('qw.find.count', { current: current + 1, total }) : t('qw.find.none');
      count.classList.toggle('find-none', !!findInput.value && !has);
      const editable = isEditable();
      replaceGroup.classList.toggle('hidden', !editable);
      replaceOne.disabled = replaceEvery.disabled = !has || !editable;
    }

    /** Traz a ocorrência atual para a vista */
    function reveal() {
      const range = finder.currentRange();
      const scroller = getScroller();
      if (!range || !scroller) return;
      const box = range.getBoundingClientRect();
      const view = scroller.getBoundingClientRect();
      if (box.top < view.top + 24 || box.bottom > view.bottom - 24) scroller.scrollTop += box.top - view.top - view.height / 3;
      // Sem a API de realce, a ocorrência atual fica selecionada
      if (!finder.canPaint()) {
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }
    }

    function search() {
      show(finder.search(findInput.value, options));
      reveal();
    }

    function step(delta) {
      show(finder.step(delta));
      reveal();
    }

    function replaceCurrent() {
      if (!isEditable()) return;
      finder.replaceCurrent(replaceInput.value);
      show(finder.state());
      reveal();
    }

    function replaceAll() {
      if (!isEditable()) return;
      const scroller = getScroller();
      const scrollBefore = scroller?.scrollTop;
      const total = finder.replaceAll(replaceInput.value);
      if (scroller) scroller.scrollTop = scrollBefore;
      show(finder.state());
      if (total) toast(t(total === 1 ? 'qw.find.replacedOne' : 'qw.find.replacedMany', { count: total }));
    }

    function open({ replace = false } = {}) {
      const root = getRoot();
      if (!root) return;
      const selection = window.getSelection();
      const picked = selection.rangeCount && root.contains(selection.anchorNode) ? selection.toString() : '';
      node.classList.remove('hidden');
      if (picked && !picked.includes('\n') && picked.length <= 200) findInput.value = picked;
      search();
      const target = replace && isEditable() && findInput.value ? replaceInput : findInput;
      target.focus();
      target.select();
    }

    function close() {
      if (!isOpen()) return;
      node.classList.add('hidden');
      clearTimeout(refreshTimer);
      finder.clear();
      getRoot()?.focus?.({ preventScroll: true });
    }

    const toggle = (config) => (isOpen() ? close() : open(config));

    findInput.addEventListener('input', search);
    findInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); step(event.shiftKey ? -1 : 1); }
    });
    replaceInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); replaceCurrent(); }
    });
    node.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    });

    return {
      node, open, close, toggle, isOpen,
      /** O texto mudou (o utilizador escreveu): volta a procurar daqui a pouco */
      contentChanged: () => {
        if (!isOpen()) return;
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(() => { if (isOpen()) show(finder.refresh()); }, 150);
      },
      dispose: () => { clearTimeout(refreshTimer); finder.clear(); }
    };
  }

  window.QWFind = { create };
})();
