// src/modules/quickword/quickword-themes.js - Estudos temáticos do QuickWord
//
// Carregado antes de quickword-renderer.js. O renderer chama
// window.QWThemes.create(ctx) com os utilitários de que este módulo precisa.
(() => {
  const COLORS = {
    orange: '#e07b39', blue: '#3b82f6', green: '#10b981', purple: '#8b5cf6',
    red: '#ef4444', teal: '#14b8a6', yellow: '#eab308', gray: '#9ca3af'
  };

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function newId() {
    return (crypto.randomUUID && crypto.randomUUID()) || `r${Date.now()}${Math.random().toString(16).slice(2)}`;
  }

  function create(ctx) {
    const { api, el, t, toast, goTo, showSection, getBoot, getDefaultVersion, getLanguage, getThemeId, setThemeId, onThemesChanged, openSermon } = ctx;

    let themes = [];
    let current = null;
    let reading = false;
    let filterText = '';
    let saveTimer = null;
    let saving = Promise.resolve();
    const refCache = new Map();

    const view = () => document.getElementById('theme-view');
    const colorOf = (name) => COLORS[name] || COLORS.orange;
    const themeName = (theme) => theme?.name?.trim() || t('qw.theme.untitled');

    // ---------- dados ----------
    async function refreshList() {
      themes = await api.listThemes();
    }

    function setStatus(key) {
      const node = document.getElementById('theme-status');
      if (node) node.textContent = key ? t(key) : '';
    }

    function scheduleSave() {
      if (!current) return;
      setStatus('qw.sermon.saving');
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => { saveTimer = null; doSave(); }, 600);
    }

    function doSave() {
      if (!current) return saving;
      const snapshot = JSON.parse(JSON.stringify(current));
      saving = saving.then(async () => {
        const saved = await api.saveTheme(snapshot);
        if (current && current.id === saved.id) current.updatedAt = saved.updatedAt;
        await refreshList();
        renderListItems();
        setStatus('qw.sermon.saved');
        onThemesChanged();
      }).catch((error) => console.error('[TEMAS] gravar:', error));
      return saving;
    }

    async function flushSave() {
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
        doSave();
      }
      await saving;
    }

    async function selectTheme(id) {
      await flushSave();
      current = id ? await api.getTheme(id) : null;
      reading = false;
      setThemeId(current ? current.id : null);
      render();
    }

    async function createTheme(name = '') {
      await flushSave();
      current = await api.saveTheme({ name, description: '', color: 'orange', version: getDefaultVersion(), refs: [] });
      setThemeId(current.id);
      await refreshList();
      onThemesChanged();
      return current;
    }

    function referenceText(ref) {
      const version = current?.version || getDefaultVersion();
      const key = `${version}|${ref}`;
      if (!refCache.has(key)) refCache.set(key, api.getReferenceText({ reference: ref, version }));
      return refCache.get(key);
    }

    // ---------- lista ----------
    function renderListItems() {
      const list = document.getElementById('theme-list-items');
      if (!list) return;
      list.innerHTML = '';
      const needle = filterText.trim().toLowerCase();
      const visible = themes.filter((theme) => !needle || themeName(theme).toLowerCase().includes(needle) || theme.description.toLowerCase().includes(needle));
      if (!themes.length) {
        list.appendChild(el('p', { class: 'muted small', text: t('qw.theme.empty') }));
        return;
      }
      visible.forEach((theme) => {
        list.appendChild(el('button', {
          class: `sermon-item theme-item${current && theme.id === current.id ? ' active' : ''}`,
          onclick: () => selectTheme(theme.id)
        }, [
          el('span', { class: 'sermon-item-title' }, [
            el('span', { class: 'theme-dot', style: `background:${colorOf(theme.color)}` }),
            themeName(current && theme.id === current.id ? current : theme)
          ]),
          el('span', { class: 'sermon-item-meta', text: t('qw.theme.refs', { count: theme.refs }) })
        ]));
      });
    }

    // ---------- editor ----------
    function autosize(textarea, min = 38) {
      textarea.style.height = 'auto';
      textarea.style.height = `${Math.max(textarea.scrollHeight, min)}px`;
    }

    function refRow(item, index) {
      const note = el('textarea', { class: 'theme-note', rows: 1, placeholder: t('qw.theme.note') });
      note.value = item.note || '';
      note.addEventListener('input', () => { item.note = note.value; autosize(note); scheduleSave(); });
      setTimeout(() => autosize(note), 0);

      const move = (delta) => {
        const target = index + delta;
        if (target < 0 || target >= current.refs.length) return;
        const [moved] = current.refs.splice(index, 1);
        current.refs.splice(target, 0, moved);
        scheduleSave();
        renderEditor();
      };

      const row = el('div', { class: 'theme-ref' }, [
        el('div', { class: 'sermon-ref-head' }, [
          el('span', { class: 'sermon-ref-label', text: item.ref }),
          el('button', { class: 'icon-mini', title: t('qw.sermon.moveUp'), text: '↑', disabled: index === 0, onclick: () => move(-1) }),
          el('button', { class: 'icon-mini', title: t('qw.sermon.moveDown'), text: '↓', disabled: index === current.refs.length - 1, onclick: () => move(1) }),
          el('button', { class: 'icon-mini', title: t('qw.sermon.openRef'), text: '↗', onclick: async () => {
            const data = await referenceText(item.ref);
            if (data?.ok) goTo(data.bookId, data.chapter, data.verse);
          } }),
          el('button', { class: 'icon-mini danger', title: t('qw.sermon.removeRef'), icon: 'close', onclick: () => {
            current.refs.splice(index, 1);
            scheduleSave();
            renderEditor();
          } })
        ]),
        el('div', { class: 'sermon-ref-text muted', text: t('qw.loading') }),
        note
      ]);

      referenceText(item.ref).then((data) => {
        const box = row.querySelector('.sermon-ref-text');
        if (!data?.ok) {
          box.textContent = t('qw.sermon.refNotFound', { ref: item.ref });
          box.classList.add('error-text');
          return;
        }
        row.querySelector('.sermon-ref-label').textContent = data.label;
        box.textContent = '';
        data.verses.forEach((v) => {
          box.appendChild(el('span', { class: 'vnum', text: String(v.verse) }));
          box.appendChild(document.createTextNode(`${v.text} `));
        });
      });
      return row;
    }

    async function sortBiblical() {
      const order = new Map(getBoot().books.map((book) => [book.id, book.order]));
      const keyed = await Promise.all(current.refs.map(async (item) => {
        const data = await referenceText(item.ref);
        return [item, data?.ok ? [order.get(data.bookId) || 999, data.chapter, data.verse || 0] : [999, 0, 0]];
      }));
      keyed.sort((a, b) => a[1][0] - b[1][0] || a[1][1] - b[1][1] || a[1][2] - b[1][2]);
      current.refs = keyed.map(([item]) => item);
      scheduleSave();
      renderEditor();
    }

    function renderEditor() {
      const pane = document.getElementById('theme-pane');
      if (!pane) return;
      pane.innerHTML = '';
      document.getElementById('theme-actions')?.classList.toggle('hidden', !current);

      if (!current) {
        pane.appendChild(el('div', { class: 'empty' }, [
          el('p', { text: t('qw.theme.empty') }),
          el('button', { class: 'btn', text: t('qw.theme.new'), onclick: async () => { await createTheme(); render(); } })
        ]));
        return;
      }
      if (reading) {
        renderReading(pane);
        return;
      }

      const name = el('input', { type: 'text', class: 'sermon-title-input', value: current.name, placeholder: t('qw.theme.fieldName') });
      name.addEventListener('input', () => { current.name = name.value; scheduleSave(); });

      const colors = el('div', { class: 'theme-colors', title: t('qw.theme.color') }, Object.entries(COLORS).map(([key, value]) => el('button', {
        class: `theme-color${current.color === key ? ' active' : ''}`,
        style: `background:${value}`,
        'aria-label': key,
        onclick: () => {
          current.color = key;
          colors.querySelectorAll('.theme-color').forEach((node) => node.classList.toggle('active', node.getAttribute('aria-label') === key));
          scheduleSave();
        }
      })));

      const description = el('textarea', { class: 'block-body', rows: 3, placeholder: t('qw.theme.fieldDescription') });
      description.value = current.description || '';
      description.addEventListener('input', () => { current.description = description.value; autosize(description, 70); scheduleSave(); });
      setTimeout(() => autosize(description, 70), 0);

      const version = el('select', { title: t('qw.sermon.fieldVersion') });
      getBoot().versions.forEach((v) => version.appendChild(el('option', { value: v.id, selected: v.id === current.version, text: `${v.id} — ${v.name}` })));
      version.addEventListener('change', () => { current.version = version.value; scheduleSave(); renderEditor(); });

      const adder = el('input', { type: 'text', class: 'sermon-ref-input', placeholder: t('qw.theme.addRef') });
      adder.addEventListener('keydown', async (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        const value = adder.value.trim();
        if (!value) return;
        const data = await referenceText(value);
        if (!data?.ok) {
          toast(t('qw.sermon.refNotFound', { ref: value }));
          return;
        }
        if (current.refs.some((item) => item.ref === data.label)) {
          toast(t('qw.theme.alreadyThere', { name: themeName(current) }));
          return;
        }
        current.refs.push({ id: newId(), ref: data.label, note: '' });
        scheduleSave();
        renderEditor();
        document.querySelector('#theme-pane .sermon-ref-input')?.focus();
      });

      const refs = el('div', { class: 'theme-refs' });
      if (!current.refs.length) refs.appendChild(el('p', { class: 'muted', text: t('qw.theme.noRefs') }));
      current.refs.forEach((item, index) => refs.appendChild(refRow(item, index)));

      pane.append(
        el('div', { class: 'theme-name-row' }, [name, colors]),
        description,
        el('div', { class: 'theme-toolbar' }, [
          el('span', { class: 'muted', text: t('qw.theme.refs', { count: current.refs.length }) }),
          el('label', { class: 'theme-version' }, [el('span', { text: t('qw.sermon.fieldVersion') }), version]),
          el('button', { class: 'btn btn-ghost', text: t('qw.theme.sortBible'), disabled: current.refs.length < 2, onclick: sortBiblical })
        ]),
        refs,
        adder
      );
    }

    // ---------- leitura, texto, PDF, sermão ----------
    async function buildDocument() {
      const blocks = await Promise.all(current.refs.map(async (item) => {
        const data = await referenceText(item.ref);
        const quote = data?.ok
          ? `<blockquote><div class="ref">${escapeHtml(data.label)} <span>(${escapeHtml(data.version)})</span></div>${data.verses.map((v) => `<sup>${v.verse}</sup>${escapeHtml(v.text)}`).join(' ')}</blockquote>`
          : `<p class="ref-missing">${escapeHtml(t('qw.sermon.refNotFound', { ref: item.ref }))}</p>`;
        const note = item.note.trim() ? `<p class="note">${escapeHtml(item.note.trim()).replace(/\n/g, '<br>')}</p>` : '';
        return `<section>${quote}${note}</section>`;
      }));
      const description = current.description.trim()
        ? current.description.trim().split(/\n{2,}/).map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('')
        : '';
      const accent = colorOf(current.color);
      return `<!DOCTYPE html><html lang="${getLanguage()}"><head><meta charset="utf-8"><title>${escapeHtml(themeName(current))}</title><style>
        body { font-family: Georgia, "Times New Roman", serif; color: #1d1d1f; background: #fff; margin: 0; padding: 32px 40px; line-height: 1.6; font-size: 13pt; }
        h1 { font-size: 22pt; margin: 0 0 6px; border-bottom: 3px solid ${accent}; padding-bottom: 6px; }
        .count { color: #666; font-size: 10.5pt; margin-bottom: 14px; }
        blockquote { margin: 14px 0 4px; padding: 8px 14px; border-left: 3px solid ${accent}; background: #f8f8f6; font-size: 12pt; }
        blockquote .ref { font-weight: bold; font-size: 10.5pt; margin-bottom: 2px; }
        blockquote .ref span { font-weight: normal; color: #888; }
        sup { color: #888; font-size: 7.5pt; margin-right: 2px; }
        .note { margin: 4px 0 0 17px; font-style: italic; color: #333; }
        .ref-missing { color: #b00; font-style: italic; }
        section { break-inside: avoid-page; }
      </style></head><body><h1>${escapeHtml(themeName(current))}</h1><div class="count">${escapeHtml(t('qw.theme.refs', { count: current.refs.length }))}</div>${description}${blocks.join('')}</body></html>`;
    }

    async function buildPlainText() {
      const lines = [themeName(current).toUpperCase()];
      if (current.description.trim()) lines.push('', current.description.trim());
      for (const item of current.refs) {
        const data = await referenceText(item.ref);
        lines.push('');
        if (data?.ok) lines.push(`${data.label} (${data.version})`, data.verses.map((v) => `${v.verse} ${v.text}`).join(' '));
        else lines.push(item.ref);
        if (item.note.trim()) lines.push(`→ ${item.note.trim()}`);
      }
      return lines.join('\n').replace(/\n/g, '\r\n');
    }

    async function renderReading(pane) {
      pane.appendChild(el('div', { class: 'loading', text: t('qw.loading') }));
      const html = await buildDocument();
      if (!reading) return;
      pane.innerHTML = '';
      const frame = el('iframe', { class: 'sermon-preview', sandbox: '' });
      frame.srcdoc = html;
      pane.appendChild(frame);
    }

    function toggleReading() {
      reading = !reading;
      const button = document.getElementById('theme-read-btn');
      if (button) button.textContent = reading ? t('qw.theme.closeRead') : t('qw.theme.read');
      renderEditor();
    }

    async function exportPdf() {
      await flushSave();
      const result = await api.exportPdf({ html: await buildDocument(), title: themeName(current) });
      if (result?.ok) toast(t('qw.sermon.pdfSaved'));
      else if (!result?.canceled) toast(t('qw.sermon.pdfFailed'));
    }

    async function copyText() {
      api.copy(await buildPlainText());
      toast(t('qw.theme.copied'));
    }

    async function toSermon() {
      await flushSave();
      const blocks = [{ type: 'intro', title: '', body: current.description || '', refs: [] }];
      for (const item of current.refs) {
        const data = await referenceText(item.ref);
        blocks.push({ type: 'point', title: data?.ok ? data.label : item.ref, body: item.note || '', refs: [item.ref] });
      }
      blocks.push({ type: 'conclusion', title: '', body: '', refs: [] });
      const sermon = await api.saveSermon({ title: themeName(current), mainText: '', date: new Date().toISOString().slice(0, 10), occasion: '', version: current.version || getDefaultVersion(), blocks });
      toast(t('qw.theme.sermonCreated'));
      openSermon(sermon.id);
    }

    async function deleteCurrent() {
      if (!current) return;
      if (!(await api.confirm(t('qw.theme.confirmDelete', { name: themeName(current) })))) return;
      clearTimeout(saveTimer);
      saveTimer = null;
      await saving;
      await api.deleteTheme(current.id);
      current = null;
      setThemeId(null);
      await refreshList();
      onThemesChanged();
      if (themes.length) await selectTheme(themes[0].id);
      else render();
    }

    // ---------- vista ----------
    function render() {
      const root = view();
      root.innerHTML = '';
      const filter = el('input', { type: 'search', class: 'theme-filter', placeholder: t('qw.theme.filter'), value: filterText });
      filter.addEventListener('input', () => { filterText = filter.value; renderListItems(); });

      root.append(
        el('div', { class: 'lex-top sermon-top' }, [
          el('button', { class: 'btn btn-ghost', text: t('qw.lex.back'), onclick: async () => { await flushSave(); ctx.showStudyHome(); } }),
          el('h2', { text: t('qw.theme.title') }),
          el('span', { class: 'sermon-status muted', id: 'theme-status' }),
          el('div', { class: 'sermon-actions', id: 'theme-actions' }, [
            el('button', { class: 'btn btn-ghost', id: 'theme-read-btn', text: reading ? t('qw.theme.closeRead') : t('qw.theme.read'), onclick: toggleReading }),
            el('button', { class: 'btn btn-ghost', text: t('qw.sermon.copyText'), onclick: copyText }),
            el('button', { class: 'btn btn-ghost', text: t('qw.theme.toSermon'), onclick: toSermon }),
            el('button', { class: 'btn', text: t('qw.sermon.exportPdf'), onclick: exportPdf }),
            el('button', { class: 'btn btn-ghost danger', text: t('qw.sermon.delete'), onclick: deleteCurrent })
          ])
        ]),
        el('div', { class: 'sermon-layout' }, [
          el('aside', { class: 'sermon-list' }, [
            el('button', { class: 'btn sermon-new', text: t('qw.theme.new'), onclick: async () => { await createTheme(); reading = false; render(); document.querySelector('#theme-pane .sermon-title-input')?.focus(); } }),
            filter,
            el('div', { id: 'theme-list-items' })
          ]),
          el('div', { class: 'sermon-pane', id: 'theme-pane' })
        ])
      );
      renderListItems();
      renderEditor();
    }

    async function open(id = null) {
      showSection('study');
      ctx.hideStudyViews();
      view().classList.remove('hidden');
      await refreshList();
      const wanted = id || (current ? current.id : getThemeId());
      const target = themes.some((theme) => theme.id === wanted) ? wanted : themes[0]?.id;
      current = target ? await api.getTheme(target) : null;
      reading = false;
      render();
    }

    // ---------- "Adicionar a…" (Bíblia e Pesquisa) ----------
    function closePicker() {
      document.getElementById('theme-picker')?.remove();
      document.removeEventListener('mousedown', outsideClick, true);
    }

    function outsideClick(event) {
      const picker = document.getElementById('theme-picker');
      if (picker && !picker.contains(event.target)) closePicker();
    }

    /** Mostra a lista de temas junto ao botão; adiciona as referências ao escolhido */
    async function pickAndAdd(anchor, refs) {
      closePicker();
      if (!refs.length) return;
      await refreshList();

      const finish = async (request) => {
        closePicker();
        const result = await api.addRefsToTheme({ ...request, refs });
        if (!result) return;
        await refreshList();
        onThemesChanged();
        if (current && current.id === result.theme.id) {
          current = result.theme;
          if (!view().classList.contains('hidden')) render();
        }
        const name = themeName(result.theme);
        if (!result.added) toast(t('qw.theme.alreadyThere', { name }));
        else if (refs.length === 1) toast(t('qw.theme.addedTo', { name }));
        else toast(t('qw.theme.addedCount', { count: result.added, name }));
        setThemeId(result.theme.id);
      };

      const nameInput = el('input', { type: 'text', placeholder: t('qw.theme.newThemeName') });
      const createNew = () => {
        const name = nameInput.value.trim();
        if (name) finish({ name });
      };
      nameInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') { event.preventDefault(); createNew(); }
        if (event.key === 'Escape') closePicker();
      });

      const lastId = getThemeId();
      const ordered = [...themes].sort((a, b) => (b.id === lastId) - (a.id === lastId));
      const picker = el('div', { class: 'theme-picker', id: 'theme-picker' }, [
        el('div', { class: 'theme-picker-title', text: t('qw.theme.chooseTheme') }),
        el('div', { class: 'theme-picker-list' }, ordered.map((theme) => el('button', {
          class: 'theme-picker-item',
          onclick: () => finish({ id: theme.id })
        }, [
          el('span', { class: 'theme-dot', style: `background:${colorOf(theme.color)}` }),
          el('span', { class: 'theme-picker-name', text: themeName(theme) }),
          el('span', { class: 'muted small', text: String(theme.refs) })
        ]))),
        el('div', { class: 'theme-picker-new' }, [nameInput, el('button', { class: 'btn', text: t('qw.theme.create'), onclick: createNew })])
      ]);
      document.body.appendChild(picker);

      // Posição: por cima do botão, sem sair da janela
      const box = anchor.getBoundingClientRect();
      const width = 300;
      picker.style.width = `${width}px`;
      picker.style.left = `${Math.max(8, Math.min(window.innerWidth - width - 8, box.right - width))}px`;
      const height = picker.offsetHeight;
      const top = box.top - height - 8 > 8 ? box.top - height - 8 : box.bottom + 8;
      picker.style.top = `${Math.min(top, window.innerHeight - height - 8)}px`;
      setTimeout(() => document.addEventListener('mousedown', outsideClick, true), 0);
      (themes.length ? picker.querySelector('.theme-picker-item') : nameInput).focus();
    }

    /** Vindo do QuickVerse: junta a referência ao tema escolhido (sem id = tema novo com o nome da referência) */
    async function addFromOutside({ id, ref }) {
      await flushSave();
      const result = await api.addRefsToTheme(id ? { id, refs: [ref] } : { name: ref, refs: [ref] });
      if (!result) return { ok: false };
      await refreshList();
      onThemesChanged();
      if (!view().classList.contains('hidden')) {
        if (current && current.id === result.theme.id) {
          current = result.theme;
          if (!reading) render();
        } else {
          renderListItems();
        }
      } else if (current && current.id === result.theme.id) {
        current = result.theme;
      }
      return { ok: true, created: !id, already: !result.added, name: themeName(result.theme) };
    }

    function themeColor(id, info) {
      return colorOf(info?.[id]?.color);
    }

    /** "Novo estudo" na página Estudo: cria um tema vazio e abre-o */
    async function createNew() {
      showSection('study');
      ctx.hideStudyViews();
      view().classList.remove('hidden');
      await createTheme('');
      await open(current.id);
    }

    return {
      open,
      createNew,
      pickAndAdd,
      addFromOutside,
      flushSave,
      themeColor,
      isOpen: () => !view().classList.contains('hidden')
    };
  }

  window.QWThemes = { create };
})();
