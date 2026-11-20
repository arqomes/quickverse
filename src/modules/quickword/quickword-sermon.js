// src/modules/quickword/quickword-sermon.js - Modo sermão do QuickWord
//
// Carregado antes de quickword-renderer.js. O renderer chama
// window.QWSermon.create(ctx) com os utilitários de que este módulo precisa.
(() => {
  const BLOCK_TYPES = ['intro', 'point', 'text', 'illustration', 'application', 'conclusion', 'note'];
  // Ícones de linha de cada tipo de bloco (quickword-icons.js)
  const BLOCK_ICONS = { intro: 'door', point: 'pin', text: 'book', illustration: 'image', application: 'target', conclusion: 'flag', note: 'fileText' };

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function newId() {
    return (crypto.randomUUID && crypto.randomUUID()) || `b${Date.now()}${Math.random().toString(16).slice(2)}`;
  }

  function create(ctx) {
    const { api, el, t, toast, goTo, showSection, getBoot, getDefaultVersion, getLanguage, setSermonId, getSermonId } = ctx;

    let sermons = [];
    let current = null;
    let previewing = false;
    let saveTimer = null;
    let saving = Promise.resolve();
    const refCache = new Map();

    const view = () => document.getElementById('sermon-view');

    // ---------- dados ----------
    async function refreshList() {
      sermons = await api.listSermons();
    }

    function blankSermon() {
      return {
        id: null,
        title: '',
        mainText: '',
        date: new Date().toISOString().slice(0, 10),
        occasion: '',
        version: getDefaultVersion(),
        blocks: [
          { id: newId(), type: 'intro', title: '', body: '', refs: [] },
          { id: newId(), type: 'point', title: '', body: '', refs: [] },
          { id: newId(), type: 'conclusion', title: '', body: '', refs: [] }
        ]
      };
    }

    async function createSermon() {
      await flushSave();
      current = await api.saveSermon(blankSermon());
      setSermonId(current.id);
      await refreshList();
      return current;
    }

    async function selectSermon(id) {
      await flushSave();
      const sermon = id ? await api.getSermon(id) : null;
      current = sermon;
      previewing = false;
      setSermonId(sermon ? sermon.id : null);
      render();
    }

    function setStatus(key) {
      const node = document.getElementById('sermon-status');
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
        const saved = await api.saveSermon(snapshot);
        if (current && current.id === saved.id) current.updatedAt = saved.updatedAt;
        const item = sermons.find((s) => s.id === saved.id);
        if (item) {
          Object.assign(item, { title: saved.title, mainText: saved.mainText, date: saved.date, updatedAt: saved.updatedAt, blocks: saved.blocks.length });
        }
        renderListItems();
        setStatus('qw.sermon.saved');
      }).catch((error) => console.error('[SERMÃO] gravar:', error));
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

    async function referenceText(ref, sermonVersion = current?.version) {
      const version = sermonVersion || getDefaultVersion();
      const key = `${version}|${ref}`;
      if (!refCache.has(key)) {
        refCache.set(key, api.getReferenceText({ reference: ref, version }));
      }
      return refCache.get(key);
    }

    // ---------- lista ----------
    function sermonTitle(sermon) {
      return sermon?.title?.trim() || t('qw.sermon.untitled');
    }

    function renderListItems() {
      const list = document.getElementById('sermon-list-items');
      if (!list) return;
      list.innerHTML = '';
      if (!sermons.length) {
        list.appendChild(el('p', { class: 'muted small', text: t('qw.sermon.empty') }));
        return;
      }
      sermons.forEach((sermon) => {
        list.appendChild(el('button', {
          class: `sermon-item${current && sermon.id === current.id ? ' active' : ''}`,
          onclick: () => selectSermon(sermon.id)
        }, [
          el('span', { class: 'sermon-item-title', text: sermonTitle(current && sermon.id === current.id ? current : sermon) }),
          el('span', { class: 'sermon-item-meta', text: [sermon.mainText, sermon.date].filter(Boolean).join(' · ') || t('qw.sermon.blocks', { count: sermon.blocks }) })
        ]));
      });
    }

    // ---------- editor ----------
    function autosize(textarea) {
      textarea.style.height = 'auto';
      textarea.style.height = `${Math.max(textarea.scrollHeight, 70)}px`;
    }

    function versionSelect() {
      const select = el('select', { class: 'sermon-version', title: t('qw.sermon.fieldVersion') });
      getBoot().versions.forEach((v) => {
        select.appendChild(el('option', { value: v.id, selected: v.id === current.version, text: `${v.id} — ${v.name}` }));
      });
      select.addEventListener('change', () => {
        current.version = select.value;
        scheduleSave();
        renderEditor();
      });
      return select;
    }

    function input(value, placeholder, onChange, extra = {}) {
      const node = el('input', { type: extra.type || 'text', value: value || '', placeholder, class: extra.class || '' });
      node.addEventListener('input', () => { onChange(node.value); scheduleSave(); });
      return node;
    }

    function refCard(ref, onRemove) {
      const card = el('div', { class: 'sermon-ref' }, [
        el('div', { class: 'sermon-ref-head' }, [
          el('span', { class: 'sermon-ref-label', text: ref }),
          el('button', { class: 'icon-mini', title: t('qw.sermon.openRef'), text: '↗', onclick: async () => {
            const data = await referenceText(ref);
            if (data?.ok) goTo(data.bookId, data.chapter, data.verse);
          } }),
          onRemove ? el('button', { class: 'icon-mini', title: t('qw.sermon.removeRef'), icon: 'close', onclick: onRemove }) : null
        ]),
        el('div', { class: 'sermon-ref-text muted', text: t('qw.loading') })
      ]);
      referenceText(ref).then((data) => {
        const box = card.querySelector('.sermon-ref-text');
        if (!data?.ok) {
          box.textContent = t('qw.sermon.refNotFound', { ref });
          box.classList.add('error-text');
          return;
        }
        card.querySelector('.sermon-ref-label').textContent = data.label;
        box.textContent = '';
        data.verses.forEach((v) => {
          box.appendChild(el('span', { class: 'vnum', text: String(v.verse) }));
          box.appendChild(document.createTextNode(`${v.text} `));
        });
        box.appendChild(el('span', { class: 'sermon-ref-version', text: `(${data.version})` }));
      });
      return card;
    }

    function refAdder(onAdd) {
      const field = el('input', { type: 'text', class: 'sermon-ref-input', placeholder: t('qw.sermon.addRef') });
      field.addEventListener('keydown', async (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        const value = field.value.trim();
        if (!value) return;
        const data = await referenceText(value);
        if (!data?.ok) {
          toast(t('qw.sermon.refNotFound', { ref: value }));
          return;
        }
        field.value = '';
        onAdd(data.label);
      });
      return field;
    }

    function moveBlock(index, delta) {
      const target = index + delta;
      if (target < 0 || target >= current.blocks.length) return;
      const [block] = current.blocks.splice(index, 1);
      current.blocks.splice(target, 0, block);
      scheduleSave();
      renderEditor();
    }

    function blockCard(block, index) {
      const typeSelect = el('select', { class: 'block-type' }, BLOCK_TYPES.map((type) => el('option', {
        value: type, selected: type === block.type, text: t(`qw.sermon.block.${type}`)
      })));
      typeSelect.addEventListener('change', () => {
        block.type = typeSelect.value;
        card.className = `sermon-block type-${block.type}`;
        scheduleSave();
      });

      const body = el('textarea', { class: 'block-body', placeholder: t('qw.sermon.blockBody'), rows: 3 });
      body.value = block.body || '';
      body.addEventListener('input', () => { block.body = body.value; autosize(body); scheduleSave(); });
      setTimeout(() => autosize(body), 0);

      const refs = el('div', { class: 'block-refs' });
      const drawRefs = () => {
        refs.innerHTML = '';
        block.refs.forEach((ref, refIndex) => refs.appendChild(refCard(ref, () => {
          block.refs.splice(refIndex, 1);
          scheduleSave();
          drawRefs();
        })));
        refs.appendChild(refAdder((label) => {
          block.refs.push(label);
          scheduleSave();
          drawRefs();
          refs.querySelector('.sermon-ref-input')?.focus();
        }));
      };
      drawRefs();

      const card = el('div', { class: `sermon-block type-${block.type}`, 'data-block': block.id }, [
        el('div', { class: 'block-head' }, [
          el('span', { class: 'block-number', text: String(index + 1) }),
          typeSelect,
          input(block.title, t('qw.sermon.blockTitle'), (value) => { block.title = value; }, { class: 'block-title' }),
          el('button', { class: 'icon-mini', title: t('qw.sermon.moveUp'), text: '↑', disabled: index === 0, onclick: () => moveBlock(index, -1) }),
          el('button', { class: 'icon-mini', title: t('qw.sermon.moveDown'), text: '↓', disabled: index === current.blocks.length - 1, onclick: () => moveBlock(index, 1) }),
          el('button', { class: 'icon-mini danger', title: t('qw.sermon.removeBlock'), icon: 'close', onclick: () => {
            current.blocks.splice(index, 1);
            scheduleSave();
            renderEditor();
          } })
        ]),
        body,
        refs
      ]);
      return card;
    }

    function renderEditor() {
      const pane = document.getElementById('sermon-pane');
      if (!pane) return;
      pane.innerHTML = '';
      document.getElementById('sermon-actions')?.classList.toggle('hidden', !current);

      if (!current) {
        pane.appendChild(el('div', { class: 'empty' }, [
          el('p', { text: t('qw.sermon.empty') }),
          el('button', { class: 'btn', text: t('qw.sermon.new'), onclick: async () => { await createSermon(); render(); } })
        ]));
        return;
      }
      if (previewing) {
        renderPreview(pane);
        return;
      }

      const mainTextBox = el('div', { class: 'sermon-main-ref' });
      const drawMainText = () => {
        mainTextBox.innerHTML = '';
        if (current.mainText.trim()) mainTextBox.appendChild(refCard(current.mainText.trim(), null));
      };
      let mainTimer = null;

      pane.append(
        input(current.title, t('qw.sermon.fieldTitle'), (value) => {
          current.title = value;
          renderListItems();
        }, { class: 'sermon-title-input' }),
        el('div', { class: 'sermon-meta' }, [
          el('label', {}, [el('span', { text: t('qw.sermon.mainTextLabel') }), input(current.mainText, t('qw.sermon.fieldMainText'), (value) => {
            current.mainText = value;
            clearTimeout(mainTimer);
            mainTimer = setTimeout(drawMainText, 700);
          })]),
          el('label', {}, [el('span', { text: t('qw.sermon.fieldDate') }), input(current.date, '', (value) => { current.date = value; }, { type: 'date' })]),
          el('label', {}, [el('span', { text: t('qw.sermon.fieldOccasion') }), input(current.occasion, t('qw.sermon.fieldOccasion'), (value) => { current.occasion = value; })]),
          el('label', {}, [el('span', { text: t('qw.sermon.fieldVersion') }), versionSelect()])
        ]),
        mainTextBox
      );
      drawMainText();

      const blocks = el('div', { class: 'sermon-blocks' });
      current.blocks.forEach((block, index) => blocks.appendChild(blockCard(block, index)));
      pane.appendChild(blocks);

      const newType = el('select', {}, BLOCK_TYPES.map((type) => el('option', { value: type, selected: type === 'point', text: t(`qw.sermon.block.${type}`) })));
      pane.appendChild(el('div', { class: 'sermon-add' }, [
        newType,
        el('button', { class: 'btn btn-ghost', text: t('qw.sermon.addBlock'), onclick: () => {
          current.blocks.push({ id: newId(), type: newType.value, title: '', body: '', refs: [] });
          scheduleSave();
          renderEditor();
          const last = pane.querySelector('.sermon-block:last-child .block-body');
          last?.focus();
          last?.scrollIntoView({ block: 'center' });
        } })
      ]));
    }

    // ---------- pré-visualização, texto e PDF ----------
    async function collectRefs(s = current) {
      const refs = new Set();
      if (s.mainText.trim()) refs.add(s.mainText.trim());
      s.blocks.forEach((block) => block.refs.forEach((ref) => refs.add(ref)));
      const entries = await Promise.all([...refs].map(async (ref) => [ref, await referenceText(ref, s.version)]));
      return new Map(entries);
    }

    function formatDate(value) {
      if (!value) return '';
      const date = new Date(`${value}T12:00:00`);
      if (Number.isNaN(date.getTime())) return value;
      return new Intl.DateTimeFormat(getBoot().dateLocale, { dateStyle: 'long' }).format(date);
    }

    function paragraphs(text) {
      return String(text || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    }

    /** HTML completo do sermão (usado na pré-visualização e no PDF) */
    async function buildDocument(s = current) {
      const refs = await collectRefs(s);
      const verseHtml = (ref) => {
        const data = refs.get(ref);
        if (!data?.ok) return `<p class="ref-missing">${escapeHtml(t('qw.sermon.refNotFound', { ref }))}</p>`;
        const text = data.verses.map((v) => `<sup>${v.verse}</sup>${escapeHtml(v.text)}`).join(' ');
        return `<blockquote><div class="ref">${escapeHtml(data.label)} <span>(${escapeHtml(data.version)})</span></div>${text}</blockquote>`;
      };
      const meta = [s.mainText && `${escapeHtml(t('qw.sermon.mainTextLabel'))}: ${escapeHtml(s.mainText)}`, formatDate(s.date) && escapeHtml(formatDate(s.date)), s.occasion && escapeHtml(s.occasion)].filter(Boolean).join(' · ');

      let pointNumber = 0;
      const blocks = s.blocks.map((block) => {
        const typeLabel = t(`qw.sermon.block.${block.type}`);
        const heading = block.type === 'point'
          ? `${++pointNumber}. ${escapeHtml(block.title || typeLabel)}`
          : `${escapeHtml(typeLabel)}${block.title ? ` — ${escapeHtml(block.title)}` : ''}`;
        return `<section class="block ${block.type}"><h2>${heading}</h2>${paragraphs(block.body).map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('')}${block.refs.map(verseHtml).join('')}</section>`;
      }).join('');

      return `<!DOCTYPE html><html lang="${getLanguage()}"><head><meta charset="utf-8"><title>${escapeHtml(sermonTitle(s))}</title><style>
        body { font-family: Georgia, "Times New Roman", serif; color: #1d1d1f; background: #fff; margin: 0; padding: 32px 40px; line-height: 1.6; font-size: 13pt; }
        h1 { font-size: 22pt; margin: 0 0 4px; }
        .meta { color: #666; font-size: 10.5pt; margin-bottom: 18px; border-bottom: 1px solid #ddd; padding-bottom: 10px; }
        h2 { font-size: 14pt; margin: 22px 0 6px; color: #9a4a12; }
        section.point h2 { color: #1d1d1f; }
        p { margin: 0 0 10px; }
        blockquote { margin: 8px 0 12px; padding: 8px 14px; border-left: 3px solid #e07b39; background: #faf6f1; font-size: 11.5pt; }
        blockquote .ref { font-weight: bold; font-size: 10pt; color: #9a4a12; margin-bottom: 2px; }
        blockquote .ref span { font-weight: normal; color: #888; }
        sup { color: #9a4a12; font-size: 7.5pt; margin-right: 2px; }
        .ref-missing { color: #b00; font-style: italic; }
        section { break-inside: avoid-page; }
      </style></head><body><h1>${escapeHtml(sermonTitle(s))}</h1>${meta ? `<div class="meta">${meta}</div>` : ''}${s.mainText.trim() ? verseHtml(s.mainText.trim()) : ''}${blocks}</body></html>`;
    }

    async function buildPlainText() {
      const refs = await collectRefs();
      const lines = [sermonTitle(current).toUpperCase()];
      const meta = [current.mainText, formatDate(current.date), current.occasion].filter(Boolean).join(' · ');
      if (meta) lines.push(meta);
      const verseText = (ref) => {
        const data = refs.get(ref);
        if (!data?.ok) return `  ${ref}`;
        return `  ${data.label} (${data.version})\n  ${data.verses.map((v) => `${v.verse} ${v.text}`).join(' ')}`;
      };
      if (current.mainText.trim()) lines.push('', verseText(current.mainText.trim()));
      let pointNumber = 0;
      current.blocks.forEach((block) => {
        const typeLabel = t(`qw.sermon.block.${block.type}`);
        const heading = block.type === 'point' ? `${++pointNumber}. ${block.title || typeLabel}` : `${typeLabel}${block.title ? ` — ${block.title}` : ''}`;
        lines.push('', heading.toUpperCase());
        if (block.body.trim()) lines.push(block.body.trim());
        block.refs.forEach((ref) => lines.push('', verseText(ref)));
      });
      return lines.join('\n').replace(/\n/g, '\r\n');
    }

    async function renderPreview(pane) {
      pane.appendChild(el('div', { class: 'loading', text: t('qw.loading') }));
      const html = await buildDocument();
      if (!previewing) return;
      pane.innerHTML = '';
      // Pré-visualização isolada: iframe sem scripts com o mesmo HTML do PDF
      const frame = el('iframe', { class: 'sermon-preview', sandbox: '' });
      frame.srcdoc = html;
      pane.appendChild(frame);
    }

    async function exportPdf() {
      await flushSave();
      const result = await api.exportPdf({ html: await buildDocument(), title: sermonTitle(current) });
      if (result?.ok) toast(t('qw.sermon.pdfSaved'));
      else if (!result?.canceled) toast(t('qw.sermon.pdfFailed'));
    }

    async function copyText() {
      api.copy(await buildPlainText());
      toast(t('qw.sermon.copied'));
    }

    async function deleteCurrent() {
      if (!current) return;
      if (!window.confirm(t('qw.sermon.confirmDelete', { title: sermonTitle(current) }))) return;
      clearTimeout(saveTimer);
      saveTimer = null;
      await saving;
      await api.deleteSermon(current.id);
      current = null;
      setSermonId(null);
      await refreshList();
      if (sermons.length) await selectSermon(sermons[0].id);
      else render();
    }

    function togglePreview() {
      previewing = !previewing;
      const button = document.getElementById('sermon-preview-btn');
      if (button) button.textContent = previewing ? t('qw.sermon.closePreview') : t('qw.sermon.preview');
      renderEditor();
    }

    // ---------- vista ----------
    function render() {
      const root = view();
      root.innerHTML = '';
      root.append(
        el('div', { class: 'lex-top sermon-top' }, [
          el('button', { class: 'btn btn-ghost', text: t('qw.lex.back'), onclick: async () => { await flushSave(); ctx.showStudyHome(); } }),
          el('h2', { text: t('qw.sermon.title') }),
          el('span', { class: 'sermon-status muted', id: 'sermon-status' }),
          el('div', { class: 'sermon-actions', id: 'sermon-actions' }, [
            el('button', { class: 'btn btn-ghost', id: 'sermon-preview-btn', text: previewing ? t('qw.sermon.closePreview') : t('qw.sermon.preview'), onclick: togglePreview }),
            el('button', {
              class: 'btn btn-ghost', id: 'sermon-to-editor', title: t('qw.editor.fromSermonTitle'), icon: 'sound', text: t('qw.editor.fromSermon'),
              onclick: async () => { if (!current) return; await flushSave(); ctx.openInEditor?.(current.id); }
            }),
            el('button', { class: 'btn btn-ghost', text: t('qw.sermon.copyText'), onclick: copyText }),
            el('button', { class: 'btn', text: t('qw.sermon.exportPdf'), onclick: exportPdf }),
            el('button', { class: 'btn btn-ghost danger', text: t('qw.sermon.delete'), onclick: deleteCurrent })
          ])
        ]),
        el('div', { class: 'sermon-layout' }, [
          el('aside', { class: 'sermon-list' }, [
            el('button', { class: 'btn sermon-new', text: t('qw.sermon.new'), onclick: async () => { await createSermon(); previewing = false; render(); } }),
            el('div', { id: 'sermon-list-items' })
          ]),
          el('div', { class: 'sermon-pane', id: 'sermon-pane' })
        ])
      );
      renderListItems();
      renderEditor();
    }

    async function open(id = null) {
      showSection('study');
      ctx.hideStudyViews();
      view().classList.remove('hidden');
      await flushSave();
      await refreshList();
      if (id) {
        current = await api.getSermon(id);
        previewing = false;
        setSermonId(id);
      }
      if (!current) {
        const wanted = getSermonId();
        const id = sermons.some((s) => s.id === wanted) ? wanted : sermons[0]?.id;
        if (id) current = await api.getSermon(id);
      }
      render();
    }

    /** Chamado pela Bíblia: junta a referência ao último bloco do sermão atual */
    async function addReference(ref) {
      await refreshList();
      if (!current) {
        const wanted = getSermonId();
        const id = sermons.some((s) => s.id === wanted) ? wanted : sermons[0]?.id;
        current = id ? await api.getSermon(id) : await createSermon();
      }
      let block = current.blocks[current.blocks.length - 1];
      if (!block) {
        block = { id: newId(), type: 'text', title: '', body: '', refs: [] };
        current.blocks.push(block);
      }
      if (!block.refs.includes(ref)) block.refs.push(ref);
      await flushSave();
      doSave();
      await saving;
      toast(t('qw.sermon.addedTo', { title: sermonTitle(current) }));
      if (!view().classList.contains('hidden')) render();
    }

    /** Vindo do QuickVerse: junta a referência ao último bloco do sermão escolhido (sem id = sermão novo) */
    async function addFromOutside({ id, ref, version }) {
      await flushSave();
      const visible = !view().classList.contains('hidden');
      if (!id) {
        const created = await api.saveSermon({ ...blankSermon(), mainText: ref, version: version || getDefaultVersion() });
        await refreshList();
        if (visible) renderListItems();
        return { ok: true, created: true, name: created.title?.trim() || created.mainText || sermonTitle(created) };
      }
      const isCurrent = !!current && current.id === id;
      const target = isCurrent ? current : await api.getSermon(id);
      if (!target) return { ok: false };
      if (!target.blocks.length) target.blocks.push({ id: newId(), type: 'text', title: '', body: '', refs: [] });
      const block = target.blocks[target.blocks.length - 1];
      const already = block.refs.includes(ref);
      if (!already) {
        block.refs.push(ref);
        if (isCurrent) {
          doSave();
          await saving;
          if (visible && !previewing) render();
        } else {
          await api.saveSermon(target);
          await refreshList();
          if (visible) renderListItems();
        }
      }
      return { ok: true, already, name: target.title?.trim() || target.mainText?.trim() || sermonTitle(target) };
    }

    /** Sermão já montado (HTML completo, com o texto dos versículos), para o editor de texto */
    async function documentFor(id) {
      await flushSave();
      const sermon = await api.getSermon(id);
      if (!sermon) return null;
      return { id: sermon.id, title: sermonTitle(sermon), version: sermon.version, html: await buildDocument(sermon) };
    }

    return { open, addReference, addFromOutside, flushSave, documentFor, isOpen: () => !view().classList.contains('hidden') };
  }

  window.QWSermon = { create };
})();
