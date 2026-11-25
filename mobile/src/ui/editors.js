// Editores: sermão, estudo temático e documento (gravam sozinhos a cada alteração)

import { el, clear, icon, pushPage, openSheet, toast, confirmDialog, promptDialog, verseNodes, plainVerse, emptyState, formatDate } from './dom';
import * as data from '../core/data';
import * as bible from '../core/bible';
import { parse, label } from '../core/refs';
import { refSheet, refText } from './actions';
import SermonRefs from '../../../src/shared/utils/sermon-refs';
import TextFind from '../../../src/shared/utils/text-find';
import { listenArticle } from './listen';
import { shareFile, shareText, copy } from '../core/native';

export const BLOCK_LABELS = data.BLOCK_LABELS;
export const THEME_COLOR_HEX = {
  orange: '#ff7856', blue: '#2b5a9e', green: '#3f9b6b', purple: '#7d5bb5',
  red: '#d2493f', teal: '#2a9d9a', yellow: '#e2b33c', gray: '#8a8f98'
};

function autogrow(textarea) {
  const fit = () => { textarea.style.height = 'auto'; textarea.style.height = `${textarea.scrollHeight + 2}px`; };
  textarea.addEventListener('input', fit);
  requestAnimationFrame(fit);
  return textarea;
}

function debounce(fn, ms = 500) {
  let timer = null;
  const run = () => { clearTimeout(timer); timer = null; fn(); };
  const call = () => { clearTimeout(timer); timer = setTimeout(run, ms); };
  call.flush = () => { if (timer) run(); };
  return call;
}

/** Pede uma referência e devolve o rótulo normalizado ("João 3:16") ou null */
async function askReference(title = 'Adicionar referência') {
  const value = await promptDialog(title, { placeholder: 'ex.: jo 3 16, Rm 8:28-30', ok: 'Adicionar' });
  if (!value) return null;
  const ref = parse(value);
  if (!ref) { toast(`Não reconheci “${value}”`); return null; }
  return label(ref.bookId, ref.chapter, ref.verses);
}

function versionSelect(value, onChange) {
  const select = el('select', { class: 'field' }, bible.BIBLE_VERSIONS.map((v) => el('option', { value: v.id, text: `${v.id} — ${v.name}` })));
  select.value = bible.getVersion(value) ? value : data.settings().version;
  select.addEventListener('change', () => onChange(select.value));
  return select;
}

function moreSheet(items, title) {
  const sheet = openSheet({
    title,
    content: (body) => items.filter(Boolean).forEach((item) => body.appendChild(el('button', {
      class: `option ${item.danger ? 'danger-text' : ''}`, onclick: () => { sheet.close(); item.onclick(); }
    }, [icon(item.icon, 20), el('span', { text: item.label })])))
  });
}

async function exportShare(kind, id) {
  const file = data.shareFile(kind, id);
  if (!file) return;
  try {
    await shareFile(file.name, 'qwshare', file.json);
  } catch (error) {
    console.error(error);
    toast('Não foi possível exportar');
  }
}

// =====================================================================
// Sermão
// =====================================================================

export function openSermon(id, onChange) {
  const sermon = structuredClone(data.sermons.get(id) || null);
  if (!sermon) return;
  const save = debounce(() => { data.sermons.save(sermon); onChange?.(); });
  const blockOfCard = new WeakMap(); // cartão da parte -> parte (para largar versículos arrastados)

  const page = pushPage({
    title: sermon.title || 'Sermão',
    className: 'editor-page',
    onClose: () => { save.flush(); onChange?.(); },
    render: (body) => draw(body)
  });
  page.setActions([
    { icon: 'sound', label: 'Ouvir o sermão', onclick: () => { save.flush(); previewSermon(sermon.id, { listen: true }); } },
    { icon: 'eye', label: 'Ver sermão', onclick: () => { save.flush(); previewSermon(sermon.id); } },
    { icon: 'more', label: 'Mais', onclick: () => moreSheet([
      { icon: 'share', label: 'Enviar (.qwshare)', onclick: () => { save.flush(); exportShare('sermon', sermon.id); } },
      { icon: 'file', label: 'Criar documento com o sermão', onclick: async () => { save.flush(); const doc = await sermonToDocument(sermon.id); if (doc) openDocument(doc.id, onChange); } },
      { icon: 'trash', label: 'Apagar sermão', danger: true, onclick: async () => {
        if (await confirmDialog('Apagar este sermão? Não é possível desfazer.', { ok: 'Apagar', danger: true })) {
          save.flush(); data.sermons.remove(sermon.id); page.beforeClose = null; page.close(); toast('Sermão apagado');
        }
      } }
    ]) }
  ]);

  function field(labelText, node) {
    return el('label', { class: 'form-field' }, [el('span', { text: labelText }), node]);
  }

  // declaração de função (não const): o draw corre dentro do pushPage, antes de chegar aqui
  function sermonVersion() { return bible.getVersion(sermon.version) ? sermon.version : data.settings().version; }

  /**
   * Referência com o texto do versículo. Tocar no cabeçalho abre a folha (abrir, copiar, remover);
   * com place = { block, index } (versículo de uma parte do esboço) há alça para arrastar e o menu tem "mover".
   */
  function refQuote(ref, { onRemove, place } = {}) {
    const text = el('p', { class: 'ref-quote-text muted', text: '…' });
    const grip = place ? el('span', { class: 'ref-grip', 'aria-label': 'Arrastar para mudar a posição' }, [icon('grip', 18)]) : null;
    const node = el('div', { class: 'ref-quote' }, [
      el('div', { class: 'ref-quote-row' }, [
        grip,
        el('button', { class: 'ref-quote-head', onclick: () => (place ? refMenu(place) : refSheet(ref, { onRemove })) }, [
          icon('book', 15), el('b', { text: ref }), el('small', { class: 'muted', text: sermonVersion() }), el('span', { class: 'spacer' }), icon('more', 16)
        ])
      ]),
      text
    ]);
    if (place) enableRefDrag(node, grip, place);
    refText(ref, sermonVersion()).then((result) => {
      clear(text);
      text.classList.remove('muted');
      if (!result?.verses.length) { text.textContent = 'Referência não encontrada nesta versão.'; text.classList.add('muted'); return; }
      result.verses.forEach((v) => text.append(...(result.verses.length > 1 ? [el('sup', { text: v.verse })] : []), ...verseNodes(v.text), ' '));
    }).catch(() => { text.textContent = ''; });
    return node;
  }

  // ---------- mover versículos dentro da parte e entre partes ----------

  function partName(block) {
    let point = 0;
    for (const b of sermon.blocks) {
      const kind = BLOCK_LABELS[b.type] || 'Parte';
      const name = b.type === 'point' ? `${kind} ${++point}` : kind;
      if (b === block) return b.title ? `${name}: ${b.title}` : name;
    }
    return '';
  }

  /** Desenha de novo o esboço mantendo o sítio da página */
  function redraw() {
    const top = page.body.scrollTop;
    draw(page.body);
    page.body.scrollTop = top;
  }

  const STEP_LABELS = {
    up: 'Subir', down: 'Descer',
    'above-notes': 'Subir para cima das anotações', 'below-notes': 'Descer para baixo das anotações',
    'previous-part': 'Subir para a parte anterior', 'next-part': 'Descer para a parte seguinte'
  };

  /** to = { block, top, pos }: top = acima das anotações (logo abaixo do título); pos = lugar nesse grupo */
  function moveRef(fromBlock, fromIndex, to) {
    const result = SermonRefs.moveRef(fromBlock, fromIndex, to);
    if (result.reason === 'duplicate') toast(`${result.ref} já está em ${partName(to.block)}`);
    if (!result.ok) return;
    save();
    redraw();
  }

  function stepRef(block, index, delta) {
    const to = SermonRefs.stepTarget(sermon.blocks, block, index, delta);
    if (to) moveRef(block, index, to);
  }

  function removeRef(block, index) {
    SermonRefs.removeRef(block, index);
    save();
    redraw();
  }

  function refMenu({ block, index }) {
    const ref = block.refs[index];
    const up = SermonRefs.stepKind(sermon.blocks, block, index, -1);
    const down = SermonRefs.stepKind(sermon.blocks, block, index, 1);
    const { top, pos } = SermonRefs.slotOf(block, index);
    const others = sermon.blocks.filter((b) => b !== block);
    moreSheet([
      { icon: 'book', label: 'Ver texto e abrir na Bíblia', onclick: () => refSheet(ref) },
      up ? { icon: 'up', label: STEP_LABELS[up], onclick: () => stepRef(block, index, -1) } : null,
      down ? { icon: 'down', label: STEP_LABELS[down], onclick: () => stepRef(block, index, 1) } : null,
      top && pos === 0 ? null : { icon: 'up', label: 'Pôr logo abaixo do título', onclick: () => moveRef(block, index, { block, top: true, pos: 0 }) },
      top ? { icon: 'down', label: 'Pôr abaixo das anotações', onclick: () => moveRef(block, index, { block, top: false, pos: 0 }) } : null,
      others.length ? { icon: 'move', label: 'Mover para outra parte…', onclick: () => moveSheet(block, index) } : null,
      { icon: 'trash', label: 'Remover do esboço', danger: true, onclick: () => removeRef(block, index) }
    ], ref);
  }

  function moveSheet(block, index) {
    const ref = block.refs[index];
    const sheet = openSheet({
      title: `Mover ${ref} para…`,
      content: (body) => sermon.blocks.forEach((b) => {
        if (b === block) return;
        const go = (top) => { sheet.close(); moveRef(block, index, { block: b, top, pos: top ? SermonRefs.refsBefore(b) : b.refs.length }); };
        body.appendChild(el('div', { class: 'move-part' }, [
          el('div', { class: 'move-part-name' }, [
            el('span', { class: `block-badge t-${b.type}`, text: (BLOCK_LABELS[b.type] || 'P').slice(0, 1) }),
            el('span', { text: partName(b) }),
            el('small', { class: 'muted', text: b.refs.length ? `${b.refs.length}` : 'vazia' })
          ]),
          el('div', { class: 'move-part-actions' }, [
            el('button', { class: 'chip', onclick: () => go(true) }, [icon('up', 14), el('span', { text: 'Abaixo do título' })]),
            el('button', { class: 'chip', onclick: () => go(false) }, [icon('down', 14), el('span', { text: 'No fim' })])
          ])
        ]));
      })
    });
  }

  // Arrastar pela alça (dedo ou rato): uma cópia segue o dedo e a linha mostra onde vai ficar.
  // Dentro da parte há dois lugares: acima das anotações (logo abaixo do título) e abaixo delas.

  function dropSpot(x, y) {
    const card = document.elementFromPoint(x, y)?.closest('.block-card');
    const block = card && blockOfCard.get(card);
    if (!block) return null;
    const notes = card.querySelector('.block-notes');
    const topQuotes = [...card.querySelectorAll('.block-refs.top > .ref-quote')];
    const bottomQuotes = [...card.querySelectorAll('.block-refs.bottom > .ref-quote')];
    const order = [
      ...topQuotes.map((node, pos) => ({ node, top: true, pos })),
      { node: notes, top: true, pos: topQuotes.length },
      ...bottomQuotes.map((node, pos) => ({ node, top: false, pos }))
    ];
    const area = notes.getBoundingClientRect();
    for (const item of order) {
      const box = item.node.getBoundingClientRect();
      if (y < box.top + box.height / 2) return { block, top: item.top, pos: item.pos, line: box.top - 5, box: area };
    }
    const last = bottomQuotes.length ? bottomQuotes[bottomQuotes.length - 1] : notes;
    return { block, top: false, pos: bottomQuotes.length, line: last.getBoundingClientRect().bottom + 3, box: area };
  }

  function enableRefDrag(node, grip, place) {
    grip.addEventListener('pointerdown', (event) => {
      if (event.button > 0) return;
      event.preventDefault();
      try { grip.setPointerCapture(event.pointerId); } catch (error) { /* ponteiro sintético */ }
      const rect = node.getBoundingClientRect();
      const offset = event.clientY - rect.top;
      const ghost = node.cloneNode(true);
      ghost.classList.add('ref-ghost');
      Object.assign(ghost.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px` });
      const line = el('div', { class: 'drop-line', hidden: true });
      document.body.append(ghost, line);
      node.classList.add('dragging');
      let x = event.clientX;
      let y = event.clientY;
      let spot = null;
      let frame = 0;

      const update = () => {
        ghost.style.top = `${y - offset}px`;
        spot = dropSpot(x, y);
        line.hidden = !spot;
        if (spot) Object.assign(line.style, { top: `${spot.line}px`, left: `${spot.box.left}px`, width: `${spot.box.width}px` });
      };
      // Junto às bordas, a página rola sozinha para se chegar às outras partes
      const autoScroll = () => {
        const area = page.body.getBoundingClientRect();
        const edge = 70;
        let delta = 0;
        if (y < area.top + edge) delta = -Math.ceil((area.top + edge - y) / 5);
        else if (y > area.bottom - edge) delta = Math.ceil((y - (area.bottom - edge)) / 5);
        if (delta) { page.body.scrollTop += delta; update(); }
        frame = requestAnimationFrame(autoScroll);
      };
      const onMove = (e) => { x = e.clientX; y = e.clientY; update(); };
      const finish = (drop) => {
        cancelAnimationFrame(frame);
        grip.removeEventListener('pointermove', onMove);
        grip.removeEventListener('pointerup', onUp);
        grip.removeEventListener('pointercancel', onCancel);
        ghost.remove();
        line.remove();
        node.classList.remove('dragging');
        if (drop && spot) moveRef(place.block, place.index, { block: spot.block, top: spot.top, pos: spot.pos });
      };
      const onUp = () => finish(true);
      const onCancel = () => finish(false);
      grip.addEventListener('pointermove', onMove);
      grip.addEventListener('pointerup', onUp);
      grip.addEventListener('pointercancel', onCancel);
      update();
      frame = requestAnimationFrame(autoScroll);
    });
  }

  function draw(body) {
    clear(body);
    const title = el('input', { class: 'field big', value: sermon.title, placeholder: 'Título do sermão' });
    title.addEventListener('input', () => { sermon.title = title.value; page.setTitle(title.value || 'Sermão'); save(); });
    const mainText = el('input', { class: 'field', value: sermon.mainText, placeholder: 'ex.: Romanos 8:28' });
    mainText.addEventListener('input', () => { sermon.mainText = mainText.value; save(); });
    const mainQuote = el('div', { class: 'main-quote' });
    const drawMainQuote = () => {
      clear(mainQuote);
      if (parse(sermon.mainText)) mainQuote.appendChild(refQuote(sermon.mainText));
    };
    mainText.addEventListener('change', () => {
      const ref = parse(mainText.value);
      if (ref) { sermon.mainText = label(ref.bookId, ref.chapter, ref.verses); mainText.value = sermon.mainText; save(); }
      drawMainQuote();
    });
    drawMainQuote();
    const date = el('input', { class: 'field', type: 'date', value: sermon.date });
    date.addEventListener('input', () => { sermon.date = date.value; save(); });
    const occasion = el('input', { class: 'field', value: sermon.occasion, placeholder: 'Culto, estudo, casamento…' });
    occasion.addEventListener('input', () => { sermon.occasion = occasion.value; save(); });

    body.append(
      title,
      el('div', { class: 'form-grid' }, [
        field('Texto principal', el('div', { class: 'input-with-btn' }, [
          mainText,
          el('button', { class: 'icon-btn', icon: 'eye', 'aria-label': 'Ver texto principal', onclick: () => { if (parse(sermon.mainText)) refSheet(sermon.mainText); } })
        ])),
        field('Data', date),
        field('Ocasião', occasion),
        field('Versão', versionSelect(sermon.version, (v) => { sermon.version = v; save(); draw(body); }))
      ]),
      mainQuote,
      el('h2', { class: 'section-title', text: 'Esboço' })
    );

    const blocks = el('div', { class: 'blocks' });
    sermon.blocks.forEach((block, index) => blocks.appendChild(blockCard(block, index, body)));
    body.append(
      blocks,
      el('button', { class: 'btn ghost block', onclick: () => {
        sermon.blocks.push({ id: data.uuid(), type: 'point', title: '', body: '', refs: [] });
        save(); draw(body);
        requestAnimationFrame(() => body.querySelector('.block-card:last-child .field')?.focus());
      } }, [icon('plus', 18), el('span', { text: 'Adicionar parte' })])
    );
  }

  function blockCard(block, index, body) {
    const type = el('select', { class: `block-type t-${block.type}` }, Object.entries(BLOCK_LABELS).map(([value, text]) => el('option', { value, text })));
    type.value = block.type;
    type.addEventListener('change', () => { block.type = type.value; type.className = `block-type t-${block.type}`; save(); });
    const title = el('input', { class: 'field', value: block.title, placeholder: 'Título (opcional)' });
    title.addEventListener('input', () => { block.title = title.value; save(); });
    const text = autogrow(el('textarea', { class: 'field block-notes', rows: 3, placeholder: 'Anotações…' }));
    text.value = block.body;
    text.addEventListener('input', () => { block.body = text.value; save(); });

    // Cada referência aparece com o texto do versículo, na versão do sermão:
    // as primeiras refsBefore logo abaixo do título, as outras depois das anotações
    const topRefs = el('div', { class: 'block-refs top' });
    const chips = el('div', { class: 'block-refs bottom' });
    const cut = SermonRefs.refsBefore(block);
    block.refs.forEach((ref, i) => (i < cut ? topRefs : chips).appendChild(refQuote(ref, {
      onRemove: () => removeRef(block, i),
      place: { block, index: i }
    })));
    chips.appendChild(el('div', { class: 'chips' }, [el('button', { class: 'chip add', onclick: async () => {
      const ref = await askReference();
      if (ref && !block.refs.includes(ref)) { block.refs.push(ref); save(); redraw(); }
    } }, [icon('plus', 14), el('span', { text: 'Referência' })])]));

    const move = (delta) => {
      const target = index + delta;
      if (target < 0 || target >= sermon.blocks.length) return;
      const [item] = sermon.blocks.splice(index, 1);
      sermon.blocks.splice(target, 0, item);
      save(); draw(body);
    };
    const card = el('div', { class: 'block-card' }, [
      el('div', { class: 'block-head' }, [
        type,
        el('div', { class: 'spacer' }),
        el('button', { class: 'icon-btn small', icon: 'up', 'aria-label': 'Subir', disabled: index === 0, onclick: () => move(-1) }),
        el('button', { class: 'icon-btn small', icon: 'down', 'aria-label': 'Descer', disabled: index === sermon.blocks.length - 1, onclick: () => move(1) }),
        el('button', { class: 'icon-btn small', icon: 'trash', 'aria-label': 'Apagar parte', onclick: async () => {
          if (block.title || block.body || block.refs.length) {
            if (!(await confirmDialog('Apagar esta parte do esboço?', { ok: 'Apagar', danger: true }))) return;
          }
          sermon.blocks.splice(index, 1); save(); draw(body);
        } })
      ]),
      title, cut ? topRefs : null, text, chips
    ]);
    blockOfCard.set(card, block);
    return card;
  }
}

/** HTML do sermão completo, com o texto dos versículos (como o documentFor do desktop) */
async function sermonHtml(sermon) {
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const versionId = bible.getVersion(sermon.version) ? sermon.version : data.settings().version;
  const quote = async (ref) => {
    const result = await refText(ref, versionId).catch(() => null);
    if (!result?.verses.length) return `<p><b>${esc(ref)}</b></p>`;
    return data.quoteHtml(ref, versionId, result.verses).replace(/<p><br><\/p>$/, '');
  };
  const parts = [`<h1>${esc(sermon.title || sermon.mainText || 'Sermão')}</h1>`];
  const meta = [formatDate(sermon.date), sermon.occasion].filter(Boolean).join(' · ');
  if (meta) parts.push(`<p><i>${esc(meta)}</i></p>`);
  if (sermon.mainText && parse(sermon.mainText)) parts.push(await quote(sermon.mainText));
  for (const block of sermon.blocks) {
    const heading = [BLOCK_LABELS[block.type], block.title].filter(Boolean).join(': ');
    parts.push(`<h2>${esc(heading)}</h2>`);
    const { top, bottom } = SermonRefs.groups(block);
    for (const ref of top) parts.push(await quote(ref));
    block.body.split(/\n{2,}/).filter((p) => p.trim()).forEach((p) => parts.push(`<p>${esc(p).replace(/\n/g, '<br>')}</p>`));
    for (const ref of bottom) parts.push(await quote(ref));
  }
  return parts.join('');
}

async function sermonToDocument(id) {
  const sermon = data.sermons.get(id);
  if (!sermon) return null;
  const html = await sermonHtml(sermon);
  const doc = data.documents.save({ title: sermon.title || sermon.mainText || 'Sermão', html, sourceSermonId: sermon.id, language: bible.getVersion(sermon.version)?.language || 'pt' });
  toast('Documento criado');
  return doc;
}

const languageOf = (versionId) => bible.getVersion(versionId)?.language || bible.getVersion(data.settings().version)?.language || 'pt';

function previewSermon(id, { listen = false } = {}) {
  const sermon = data.sermons.get(id);
  if (!sermon) return;
  const box = el('article', { class: 'doc-view' });
  const listenNow = () => listenArticle(box, { owner: `sermon:${id}`, title: sermon.title || sermon.mainText || 'Sermão', language: languageOf(sermon.version) });
  pushPage({
    title: 'Sermão',
    className: 'preview-page',
    actions: [
      { icon: 'sound', label: 'Ouvir o sermão', onclick: listenNow },
      { icon: 'copy', label: 'Copiar texto', onclick: async () => { await copy(htmlToText(await sermonHtml(sermon))); toast('Copiado'); } }
    ],
    render: async (body) => {
      box.innerHTML = sanitizeHtml(await sermonHtml(sermon));
      body.appendChild(box);
      if (listen) listenNow();
    }
  });
}

// =====================================================================
// Estudo temático
// =====================================================================

export function openTheme(id, onChange) {
  const theme = structuredClone(data.themes.get(id) || null);
  if (!theme) return;
  const save = debounce(() => { data.themes.save(theme); onChange?.(); });
  const page = pushPage({
    title: theme.name || 'Estudo',
    className: 'editor-page',
    onClose: () => { save.flush(); onChange?.(); },
    render: (body) => draw(body)
  });
  page.setActions([
    { icon: 'sound', label: 'Ouvir o estudo', onclick: () => { save.flush(); readTheme(theme.id, { listen: true }); } },
    { icon: 'eye', label: 'Ler o estudo', onclick: () => { save.flush(); readTheme(theme.id); } },
    { icon: 'more', label: 'Mais', onclick: () => moreSheet([
      { icon: 'share', label: 'Enviar (.qwshare)', onclick: () => { save.flush(); exportShare('theme', theme.id); } },
      { icon: 'trash', label: 'Apagar estudo', danger: true, onclick: async () => {
        if (await confirmDialog('Apagar este estudo? Não é possível desfazer.', { ok: 'Apagar', danger: true })) {
          save.flush(); data.themes.remove(theme.id); page.close(); toast('Estudo apagado');
        }
      } }
    ]) }
  ]);

  function draw(body) {
    clear(body);
    const name = el('input', { class: 'field big', value: theme.name, placeholder: 'Assunto do estudo (ex.: Graça)' });
    name.addEventListener('input', () => { theme.name = name.value; page.setTitle(name.value || 'Estudo'); save(); });
    const description = autogrow(el('textarea', { class: 'field', rows: 2, placeholder: 'Descrição (opcional)' }));
    description.value = theme.description;
    description.addEventListener('input', () => { theme.description = description.value; save(); });
    const colors = el('div', { class: 'color-row' }, data.THEME_COLORS.map((color) => el('button', {
      class: `color-dot ${theme.color === color ? 'on' : ''}`, style: { background: THEME_COLOR_HEX[color] }, 'aria-label': color,
      onclick: (e) => { theme.color = color; save(); colors.querySelectorAll('.color-dot').forEach((d) => d.classList.remove('on')); e.currentTarget.classList.add('on'); }
    })));
    const list = el('div', { class: 'theme-refs' });
    theme.refs.forEach((item, index) => list.appendChild(refCard(item, index, body)));
    body.append(
      name, description, colors,
      el('h2', { class: 'section-title', text: `Referências (${theme.refs.length})` }),
      theme.refs.length ? list : emptyState('book', 'Nenhuma referência ainda', 'Adicione aqui ou, no leitor, selecione versículos e toque em “Adicionar a…”.'),
      el('button', { class: 'btn ghost block', onclick: async () => {
        const ref = await askReference();
        if (!ref) return;
        if (theme.refs.some((r) => r.ref === ref)) return toast('Já está no estudo');
        theme.refs.push({ id: data.uuid(), ref, note: '' });
        save(); draw(body);
      } }, [icon('plus', 18), el('span', { text: 'Adicionar referência' })])
    );
  }

  function refCard(item, index, body) {
    const preview = el('p', { class: 'ref-snippet muted', text: '…' });
    const versionId = bible.getVersion(theme.version) ? theme.version : data.settings().version;
    refText(item.ref, versionId).then((result) => {
      preview.textContent = result?.verses.length ? result.verses.map((v) => plainVerse(v.text)).join(' ') : 'Referência não encontrada nesta versão.';
    });
    const note = autogrow(el('textarea', { class: 'field note', rows: 1, placeholder: 'Nota…' }));
    note.value = item.note;
    note.addEventListener('input', () => { item.note = note.value; save(); });
    const move = (delta) => {
      const target = index + delta;
      if (target < 0 || target >= theme.refs.length) return;
      const [moved] = theme.refs.splice(index, 1);
      theme.refs.splice(target, 0, moved);
      save(); draw(body);
    };
    return el('div', { class: 'ref-card-edit' }, [
      el('div', { class: 'block-head' }, [
        el('button', { class: 'ref-link', text: item.ref, onclick: () => refSheet(item.ref, { onRemove: () => { theme.refs.splice(index, 1); save(); draw(body); } }) }),
        el('div', { class: 'spacer' }),
        el('button', { class: 'icon-btn small', icon: 'up', 'aria-label': 'Subir', disabled: index === 0, onclick: () => move(-1) }),
        el('button', { class: 'icon-btn small', icon: 'down', 'aria-label': 'Descer', disabled: index === theme.refs.length - 1, onclick: () => move(1) })
      ]),
      preview, note
    ]);
  }
}

function readTheme(id, { listen = false } = {}) {
  const theme = data.themes.get(id);
  if (!theme) return;
  const box = el('article', { class: 'doc-view' });
  const listenNow = () => listenArticle(box, { owner: `theme:${id}`, title: theme.name || 'Estudo', language: languageOf(theme.version) });
  pushPage({
    title: theme.name || 'Estudo',
    className: 'preview-page',
    actions: [{ icon: 'sound', label: 'Ouvir o estudo', onclick: listenNow }],
    render: async (body) => {
      const versionId = bible.getVersion(theme.version) ? theme.version : data.settings().version;
      box.appendChild(el('h1', { text: theme.name || 'Estudo' }));
      if (theme.description) box.appendChild(el('p', { text: theme.description }));
      body.appendChild(box);
      for (const item of theme.refs) {
        const result = await refText(item.ref, versionId).catch(() => null);
        box.appendChild(el('blockquote', {}, [
          el('p', {}, [el('b', { text: item.ref }), ` (${versionId})`]),
          el('p', {}, result?.verses.length ? result.verses.flatMap((v) => [el('sup', { text: v.verse }), ...verseNodes(v.text), ' ']) : ['—'])
        ]));
        if (item.note) box.appendChild(el('p', { class: 'note-text', text: item.note }));
      }
      if (listen) listenNow();
    }
  });
}

// =====================================================================
// Documento
// =====================================================================

/** Documento só para ler/ouvir (a marca do que se lê não entra no texto editável) */
function readDocument(doc) {
  const box = el('article', { class: 'doc-view' });
  const listenNow = () => listenArticle(box, { owner: `doc:${doc.id}`, title: doc.title || 'Documento', language: doc.language || 'pt' });
  pushPage({
    title: doc.title || 'Documento',
    className: 'preview-page',
    actions: [{ icon: 'sound', label: 'Ouvir o documento', onclick: listenNow }],
    render: (body) => {
      if (doc.title) box.appendChild(el('h1', { text: doc.title }));
      const content = el('div');
      content.innerHTML = sanitizeHtml(doc.html);
      box.appendChild(content);
      body.appendChild(box);
      listenNow();
    }
  });
}

const ALLOWED = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'UL', 'OL', 'LI', 'SUP', 'SUB', 'HR', 'DIV', 'SPAN', 'S', 'MARK']);

/** Lista branca de etiquetas, sem atributos (o HTML pode vir do desktop) */
export function sanitizeHtml(html) {
  const doc = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html');
  const walk = (node) => {
    [...node.childNodes].forEach((child) => {
      if (child.nodeType === Node.ELEMENT_NODE) {
        if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE', 'svg', 'SVG', 'MATH'].includes(child.tagName)) { child.remove(); return; }
        walk(child);
        if (!ALLOWED.has(child.tagName)) {
          child.replaceWith(...child.childNodes);
          return;
        }
        [...child.attributes].forEach((attr) => child.removeAttribute(attr.name));
      } else if (child.nodeType !== Node.TEXT_NODE) {
        child.remove();
      }
    });
  };
  walk(doc.body);
  return doc.body.innerHTML;
}

export function htmlToText(html) {
  const box = document.createElement('div');
  box.innerHTML = sanitizeHtml(String(html || '').replace(/<\/(p|h[1-6]|li|blockquote|div)>/gi, '</$1>\n').replace(/<br\s*\/?>/gi, '\n'));
  return box.textContent.replace(/\n{3,}/g, '\n\n').trim();
}

/** Localizar e substituir no documento: fica preso por baixo da barra de formatação */
function findPanel(getRoot) {
  const finder = TextFind.createFinder({ getRoot });
  const options = { matchCase: false, wholeWord: false };
  let timer = null;

  const findInput = el('input', { class: 'field', type: 'search', enterkeyhint: 'search', autocapitalize: 'off', placeholder: 'Localizar…', 'aria-label': 'Localizar' });
  const replaceInput = el('input', { class: 'field', type: 'text', enterkeyhint: 'done', autocapitalize: 'off', placeholder: 'Substituir por…', 'aria-label': 'Substituir por' });
  const count = el('span', { class: 'find-count muted small' });
  const replaceOne = el('button', { class: 'btn ghost', text: 'Substituir', onclick: () => { finder.replaceCurrent(replaceInput.value); show(); reveal(); } });
  const replaceEvery = el('button', { class: 'btn ghost', text: 'Substituir tudo', onclick: () => {
    const total = finder.replaceAll(replaceInput.value);
    show();
    if (total) toast(total === 1 ? '1 ocorrência substituída' : `${total} ocorrências substituídas`);
  } });
  const option = (key, label, name) => {
    const button = el('button', { class: 'find-option', text: label, 'aria-label': name, 'aria-pressed': 'false' });
    button.addEventListener('click', () => {
      options[key] = !options[key];
      button.classList.toggle('active', options[key]);
      button.setAttribute('aria-pressed', String(options[key]));
      search();
    });
    return button;
  };
  const node = el('div', { class: 'doc-find hidden', role: 'search' }, [
    el('div', { class: 'doc-find-row' }, [
      findInput,
      el('button', { class: 'icon-btn small', icon: 'up', 'aria-label': 'Ocorrência anterior', onclick: () => { finder.step(-1); show(); reveal(); } }),
      el('button', { class: 'icon-btn small', icon: 'down', 'aria-label': 'Próxima ocorrência', onclick: () => { finder.step(1); show(); reveal(); } }),
      el('button', { class: 'icon-btn small', icon: 'close', 'aria-label': 'Fechar', onclick: () => close() })
    ]),
    el('div', { class: 'doc-find-row' }, [replaceInput]),
    el('div', { class: 'doc-find-row doc-find-actions' }, [
      count,
      option('matchCase', 'Aa', 'Diferenciar maiúsculas de minúsculas'),
      option('wholeWord', 'Palavra', 'Só a palavra inteira'),
      replaceOne, replaceEvery
    ])
  ]);

  const isOpen = () => !node.classList.contains('hidden');

  function show() {
    const { total, current } = finder.state();
    count.textContent = !findInput.value ? '' : total ? `${current + 1} de ${total}` : 'Nada encontrado';
    count.classList.toggle('find-none', !!findInput.value && !total);
    replaceOne.disabled = replaceEvery.disabled = !total;
  }

  /** Traz a ocorrência atual para a vista (por baixo do painel, que fica preso no topo) */
  function reveal() {
    const range = finder.currentRange();
    if (!range) return;
    const box = range.getBoundingClientRect();
    const top = node.getBoundingClientRect().bottom + 12;
    const bottom = (window.visualViewport?.height || window.innerHeight) - 24;
    if (box.top < top || box.bottom > bottom) range.startContainer.parentElement?.scrollIntoView({ block: 'center' });
  }

  function search() {
    finder.search(findInput.value, options);
    show();
    reveal();
  }

  function open() {
    const root = getRoot();
    const selection = window.getSelection();
    const picked = selection.rangeCount && root.contains(selection.anchorNode) ? selection.toString() : '';
    node.classList.remove('hidden');
    if (picked && !picked.includes('\n') && picked.length <= 200) findInput.value = picked;
    search();
    findInput.focus();
  }

  function close() {
    node.classList.add('hidden');
    clearTimeout(timer);
    finder.clear();
  }

  findInput.addEventListener('input', search);
  findInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') { event.preventDefault(); finder.step(event.shiftKey ? -1 : 1); show(); reveal(); }
  });

  return {
    node,
    close,
    toggle: () => (isOpen() ? close() : open()),
    /** O texto mudou: volta a procurar daqui a pouco */
    contentChanged: () => {
      if (!isOpen()) return;
      clearTimeout(timer);
      timer = setTimeout(() => { if (isOpen()) { finder.refresh(); show(); } }, 200);
    }
  };
}

export function openDocument(id, onChange) {
  const doc = structuredClone(data.documents.get(id) || null);
  if (!doc) return;
  let editor = null;
  let find = null;
  const save = debounce(() => {
    doc.html = sanitizeHtml(editor.innerHTML);
    data.documents.save(doc);
    onChange?.();
  }, 700);

  const page = pushPage({
    title: doc.title || 'Documento',
    className: 'editor-page doc-page',
    onClose: () => { find?.close(); save.flush(); onChange?.(); },
    render: (body) => {
      const title = el('input', { class: 'field big', value: doc.title, placeholder: 'Título' });
      title.addEventListener('input', () => { doc.title = title.value; page.setTitle(title.value || 'Documento'); save(); });
      editor = el('div', { class: 'doc-editor doc-view', contenteditable: 'true', spellcheck: 'true', 'aria-label': 'Texto do documento' });
      editor.innerHTML = sanitizeHtml(doc.html) || '<p><br></p>';
      editor.addEventListener('input', () => { save(); find?.contentChanged(); });
      const cmd = (command, value = null) => (e) => {
        e.preventDefault();
        editor.focus();
        document.execCommand(command, false, value);
        save();
      };
      const toolbar = el('div', { class: 'doc-toolbar' }, [
        el('button', { class: 'icon-btn small', icon: 'bold', 'aria-label': 'Negrito', onmousedown: cmd('bold') }),
        el('button', { class: 'icon-btn small', icon: 'italic', 'aria-label': 'Itálico', onmousedown: cmd('italic') }),
        el('button', { class: 'icon-btn small', icon: 'heading', 'aria-label': 'Título', onmousedown: cmd('formatBlock', 'H2') }),
        el('button', { class: 'icon-btn small', icon: 'type', 'aria-label': 'Parágrafo', onmousedown: cmd('formatBlock', 'P') }),
        el('button', { class: 'icon-btn small', icon: 'quote', 'aria-label': 'Citação', onmousedown: cmd('formatBlock', 'BLOCKQUOTE') }),
        el('button', { class: 'icon-btn small', icon: 'list', 'aria-label': 'Lista', onmousedown: cmd('insertUnorderedList') }),
        el('button', { class: 'icon-btn small', icon: 'book', 'aria-label': 'Inserir versículo', onmousedown: (e) => { e.preventDefault(); insertVerse(); } }),
        el('button', { class: 'icon-btn small', icon: 'replace', 'aria-label': 'Localizar e substituir', onmousedown: (e) => { e.preventDefault(); find.toggle(); } })
      ]);
      find = findPanel(() => editor);
      body.append(title, toolbar, find.node, editor);
    }
  });
  page.setActions([
    { icon: 'sound', label: 'Ouvir o documento', onclick: () => { save.flush(); readDocument(doc); } },
    { icon: 'more', label: 'Mais', onclick: () => moreSheet([
      { icon: 'share', label: 'Enviar como texto', onclick: async () => { save.flush(); const r = await shareText(`${doc.title ? `${doc.title}\n\n` : ''}${htmlToText(doc.html)}`, doc.title || 'Documento'); if (r === 'copied') toast('Copiado'); } },
      { icon: 'copy', label: 'Copiar texto', onclick: async () => { save.flush(); await copy(htmlToText(doc.html)); toast('Copiado'); } },
      { icon: 'trash', label: 'Apagar documento', danger: true, onclick: async () => {
        if (await confirmDialog('Apagar este documento? Não é possível desfazer.', { ok: 'Apagar', danger: true })) {
          save.flush(); data.documents.remove(doc.id); page.close(); toast('Documento apagado');
        }
      } }
    ]) }
  ]);

  async function insertVerse() {
    const selection = window.getSelection();
    const range = selection.rangeCount && editor.contains(selection.anchorNode) ? selection.getRangeAt(0).cloneRange() : null;
    const ref = await askReference('Inserir versículo');
    if (!ref) return;
    const versionId = data.settings().version;
    const result = await refText(ref, versionId);
    if (!result?.verses.length) return toast('Referência não encontrada');
    const html = data.quoteHtml(ref, versionId, result.verses);
    editor.focus();
    if (range) { selection.removeAllRanges(); selection.addRange(range); document.execCommand('insertHTML', false, html); } else editor.insertAdjacentHTML('beforeend', html);
    save();
  }
}
