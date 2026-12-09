// Peças da interface: criação de elementos, ícones, avisos, folhas inferiores e páginas

const ICONS = {
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35',
  study: 'M2 4h7a3 3 0 0 1 3 3v14a2 2 0 0 0-2-2H2zM22 4h-7a3 3 0 0 0-3 3v14a2 2 0 0 1 2-2h8z',
  bookmark: 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
  back: 'M19 12H5M12 19l-7-7 7-7',
  palette: 'M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z',
  sound: 'M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14',
  image: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 21',
  link: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
  clipboard: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 2h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z',
  bell: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0',
  play: 'M7 4l13 8-13 8V4z',
  pause: 'M7 4h3v16H7zM14 4h3v16h-3z',
  stop: 'M6 6h12v12H6z',
  prev: 'M19 20L9 12l10-8v16zM5 19V5',
  next: 'M5 4l10 8-10 8V4zM19 5v14',
  lesson: 'M3 5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM8 12h8M8 16h5',
  close: 'M18 6L6 18M6 6l12 12',
  left: 'M15 18l-6-6 6-6',
  right: 'M9 18l6-6-6-6',
  down: 'M6 9l6 6 6-6',
  copy: 'M20 9h-9a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2zM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
  share: 'M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13',
  pen: 'M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z',
  star: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z',
  layers: 'M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
  message: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  plus: 'M12 5v14M5 12h14',
  trash: 'M3 6h18M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2',
  mic: 'M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M16 13H8M16 17H8',
  tag: 'M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82zM7 7h.01',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  more: 'M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM12 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM12 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  up: 'M18 15l-6-6-6 6',
  grip: 'M9 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM9 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM15 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM15 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM15 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  move: 'M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20',
  check: 'M20 6L9 17l-5-5',
  import: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  type: 'M4 7V4h16v3M9 20h6M12 4v16',
  bold: 'M6 4h8a4 4 0 0 1 0 8H6zM6 12h9a4 4 0 0 1 0 8H6z',
  italic: 'M19 4h-9M14 20H5M15 4L9 20',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  quote: 'M3 21c3 0 7-1 7-8V5H3v7h4c0 3-2 5-4 5zM14 21c3 0 7-1 7-8V5h-7v7h4c0 3-2 5-4 5z',
  heading: 'M6 4v16M18 4v16M6 12h12',
  replace: 'M4 7h9a4 4 0 0 1 0 8H9M12 12l-3 3 3 3M4 4v6M20 14v6',
  heart: 'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z',
  calendar: 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM16 2v4M8 2v4M3 10h18',
  external: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3',
  alert: 'M12 3.5L2.5 20h19L12 3.5zM12 10v4.5M12 17.5h.01'
};

export function icon(name, size = 22) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'icon');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name] || '');
  svg.appendChild(path);
  return svg;
}

/** el('button', { class, text, icon, onclick, ... }, [filhos]) */
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([key, value]) => {
    if (value === null || value === undefined || value === false) return;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'icon') node.appendChild(icon(value, attrs.iconSize || 22));
    else if (key === 'iconSize') return;
    else if (key === 'style' && typeof value === 'object') Object.assign(node.style, value);
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
    else if (key === 'value') node.value = value;
    else if (key === 'checked') node.checked = !!value;
    else node.setAttribute(key, value === true ? '' : value);
  });
  (Array.isArray(children) ? children : [children]).flat().forEach((child) => {
    if (child === null || child === undefined || child === false) return;
    node.appendChild(typeof child === 'string' || typeof child === 'number' ? document.createTextNode(String(child)) : child);
  });
  return node;
}

export const $ = (selector, root = document) => root.querySelector(selector);

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

// ---------- aviso rápido ----------

let toastTimer = null;
export function toast(message, ms = 2400) {
  let node = $('#toast');
  if (!node) {
    node = el('div', { id: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.appendChild(node);
  }
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('show'), ms);
}

// ---------- camadas (folhas e páginas) com o botão Voltar do Android ----------

const layers = [];   // { node, close }

export function backLayer() {
  const top = layers[layers.length - 1];
  if (!top) return false;
  top.close();
  return true;
}

export const hasLayers = () => layers.length > 0;

function pushLayer(layer) {
  layers.push(layer);
}

function dropLayer(layer) {
  const index = layers.indexOf(layer);
  if (index >= 0) layers.splice(index, 1);
}

/** Folha que sobe do fundo. content: nó ou função (body, sheet) => void */
export function openSheet({ title, content, onClose, tall = false, className = '' } = {}) {
  const body = el('div', { class: 'sheet-body' });
  const head = title ? el('div', { class: 'sheet-head' }, [
    el('h2', { text: title }),
    el('button', { class: 'icon-btn', icon: 'close', 'aria-label': 'Fechar', onclick: () => sheet.close() })
  ]) : null;
  const panel = el('div', { class: `sheet ${tall ? 'tall' : ''} ${className}`, role: 'dialog', 'aria-modal': 'true' }, [
    el('div', { class: 'sheet-grip' }), head, body
  ]);
  const backdrop = el('div', { class: 'backdrop', onclick: () => sheet.close() });
  const sheet = {
    body,
    panel,
    setTitle: (text) => { const h = panel.querySelector('.sheet-head h2'); if (h) h.textContent = text; },
    close() {
      if (sheet.closed) return;
      sheet.closed = true;
      dropLayer(sheet);
      panel.classList.remove('open');
      backdrop.classList.remove('open');
      setTimeout(() => { panel.remove(); backdrop.remove(); }, 220);
      onClose?.();
    }
  };
  document.body.append(backdrop, panel);
  pushLayer(sheet);
  if (typeof content === 'function') content(body, sheet); else if (content) body.appendChild(content);
  requestAnimationFrame(() => { panel.classList.add('open'); backdrop.classList.add('open'); });
  enableSwipeDown(panel, sheet);
  return sheet;
}

function enableSwipeDown(panel, sheet) {
  const grip = panel.querySelector('.sheet-grip');
  const head = panel.querySelector('.sheet-head');
  let startY = null;
  let dy = 0;
  [grip, head].filter(Boolean).forEach((zone) => {
    zone.addEventListener('touchstart', (e) => { startY = e.touches[0].clientY; dy = 0; panel.style.transition = 'none'; }, { passive: true });
    zone.addEventListener('touchmove', (e) => {
      if (startY === null) return;
      dy = Math.max(0, e.touches[0].clientY - startY);
      panel.style.transform = `translateY(${dy}px)`;
    }, { passive: true });
    zone.addEventListener('touchend', () => {
      panel.style.transition = '';
      panel.style.transform = '';
      if (dy > 90) sheet.close();
      startY = null;
    });
  });
}

/** Página de ecrã inteiro por cima dos separadores */
export function pushPage({ title, actions = [], render, onClose, className = '' }) {
  const body = el('div', { class: 'page-body' });
  const titleNode = el('h1', { class: 'page-title', text: title || '' });
  const actionBox = el('div', { class: 'page-actions' });
  const node = el('section', { class: `page ${className}`, role: 'dialog' }, [
    el('header', { class: 'page-head' }, [
      el('button', { class: 'icon-btn', icon: 'back', 'aria-label': 'Voltar', onclick: () => page.close() }),
      titleNode,
      actionBox
    ]),
    body
  ]);
  const page = {
    node,
    body,
    setTitle: (text) => { titleNode.textContent = text; },
    setActions(list) {
      clear(actionBox);
      list.filter(Boolean).forEach((a) => actionBox.appendChild(el('button', {
        class: 'icon-btn', icon: a.icon, 'aria-label': a.label, title: a.label, onclick: a.onclick
      })));
    },
    close() {
      if (page.closed) return;
      if (page.beforeClose && page.beforeClose() === false) return;
      page.closed = true;
      dropLayer(page);
      node.classList.remove('open');
      setTimeout(() => node.remove(), 220);
      onClose?.();
    }
  };
  page.setActions(actions);
  document.body.appendChild(node);
  pushLayer(page);
  render?.(body, page);
  requestAnimationFrame(() => node.classList.add('open'));
  return page;
}

// ---------- diálogos ----------

export function confirmDialog(message, { ok = 'OK', cancel = 'Cancelar', danger = false } = {}) {
  return new Promise((resolve) => {
    const sheet = openSheet({
      onClose: () => resolve(false),
      content: (body) => {
        body.append(
          el('p', { class: 'dialog-text', text: message }),
          el('div', { class: 'dialog-actions' }, [
            el('button', { class: 'btn ghost', text: cancel, onclick: () => sheet.close() }),
            el('button', { class: `btn ${danger ? 'danger' : 'primary'}`, text: ok, onclick: () => { resolve(true); sheet.close(); } })
          ])
        );
      }
    });
  });
}

export function promptDialog(title, { value = '', placeholder = '', ok = 'OK' } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const input = el('input', { class: 'field', type: 'text', value, placeholder, enterkeyhint: 'done' });
    const submit = () => { done = true; resolve(input.value.trim()); sheet.close(); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    const sheet = openSheet({
      title,
      onClose: () => { if (!done) resolve(null); },
      content: (body) => body.append(input, el('div', { class: 'dialog-actions' }, [
        el('button', { class: 'btn ghost', text: 'Cancelar', onclick: () => sheet.close() }),
        el('button', { class: 'btn primary', text: ok, onclick: submit })
      ]))
    });
    setTimeout(() => input.focus(), 250);
  });
}

/** Segmentos (separadores pequenos dentro de uma vista) */
export function segmented(options, current, onChange) {
  const box = el('div', { class: 'segmented', role: 'tablist' });
  options.forEach(([value, text]) => {
    box.appendChild(el('button', {
      role: 'tab', 'aria-selected': String(value === current), class: value === current ? 'active' : '', text,
      onclick: () => {
        box.querySelectorAll('button').forEach((b) => { b.classList.remove('active'); b.setAttribute('aria-selected', 'false'); });
        const button = [...box.children][options.findIndex(([v]) => v === value)];
        button.classList.add('active');
        button.setAttribute('aria-selected', 'true');
        onChange(value);
      }
    }));
  });
  return box;
}

export function emptyState(iconName, title, text) {
  return el('div', { class: 'empty' }, [icon(iconName, 40), el('h3', { text: title }), text ? el('p', { text }) : null]);
}

/** Texto do versículo: [palavras acrescentadas] em itálico, sem os colchetes */
export function verseNodes(text) {
  return String(text).split(/(\[[^\]]*\])/).filter(Boolean).map((part) => (
    /^\[.*\]$/.test(part) ? el('i', { class: 'added', text: part.slice(1, -1) }) : document.createTextNode(part)
  ));
}

export const plainVerse = (text) => String(text).replace(/[[\]]/g, '');

/** ***negrito itálico***, **negrito** e *itálico* (como o richText do desktop) */
export function richText(text) {
  return String(text).split(/(\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/).filter(Boolean).map((part) => {
    if (/^\*\*\*[^*]+\*\*\*$/.test(part)) return el('b', {}, [el('i', { text: part.slice(3, -3) })]);
    if (/^\*\*[^*]+\*\*$/.test(part)) return el('b', { text: part.slice(2, -2) });
    if (/^\*[^*]+\*$/.test(part)) return el('i', { text: part.slice(1, -1) });
    return document.createTextNode(part);
  });
}

/** Converte blocos Markdown (parágrafos, citações, listas e tabelas) em nós DOM */
export function markdownNodes(markdown) {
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
      nodes.push(el('blockquote', { class: 'alert-quote' }, richText(parts.join(' '))));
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
      nodes.push(el('div', { class: 'alert-table-wrap' }, [
        el('table', { class: 'alert-table' }, [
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
      nodes.push(el('ol', { class: 'alert-list' }, items.map((item) => el('li', {}, richText(item)))));
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i += 1;
      }
      nodes.push(el('ul', { class: 'alert-list' }, items.map((item) => el('li', {}, richText(item)))));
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

export function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
}
