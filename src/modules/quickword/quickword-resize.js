// src/modules/quickword/quickword-resize.js - Painéis com largura ajustável
//
// Põe um divisor arrastável ao lado de cada painel lateral (listas, painel de
// versículos, painel dos sinais...). Os painéis são criados e recriados pelas
// várias vistas, por isso um MutationObserver liga o divisor sempre que um
// aparece. A largura fica guardada por painel (localStorage); duplo clique no
// divisor volta à largura original.
(() => {
  // edge: lado do painel onde fica o divisor ('right' = painel à esquerda do conteúdo)
  const PANELS = [
    { selector: '#editor-side', key: 'editor-side', edge: 'right', min: 180, max: 460 },
    { selector: '#ss-side', key: 'ss-side', edge: 'right', min: 200, max: 480 },
    { selector: '#ss-panel', key: 'ss-panel', edge: 'left', min: 260, max: 640 },
    { selector: '#pj-side', key: 'pj-side', edge: 'left', min: 300, max: 760 },
    { selector: '#sign-panel', key: 'sign-panel', edge: 'left', min: 260, max: 720 },
    { selector: '.search-books', key: 'search-books', edge: 'right', min: 140, max: 420 },
    { selector: '.lex-results', key: 'lex-results', edge: 'right', min: 220, max: 600 },
    // Listas dos sermões, estudos temáticos e planos (uma largura para cada vista)
    { selector: '#sermon-view .sermon-list', key: 'sermon-list', edge: 'right', min: 180, max: 460 },
    { selector: '#theme-view .sermon-list', key: 'theme-list', edge: 'right', min: 180, max: 460 },
    { selector: '#plan-view .sermon-list', key: 'plan-list', edge: 'right', min: 180, max: 460 }
  ];
  const MIN_CONTENT = 320;   // o conteúdo principal nunca fica mais estreito do que isto
  const MIN_CONTENT_Y = 160; // nem mais baixo do que isto (painéis em baixo)
  const vertical = (config) => config.edge === 'top';

  const storageKey = (key) => `qw-width-${key}`;
  function loadWidth(key) {
    try { return Number(localStorage.getItem(storageKey(key))) || null; } catch { return null; }
  }
  function saveWidth(key, width) {
    try {
      if (width) localStorage.setItem(storageKey(key), String(Math.round(width)));
      else localStorage.removeItem(storageKey(key));
    } catch { /* sem armazenamento: a largura vale só nesta sessão */ }
  }

  function setSize(panel, config, size) {
    const prop = vertical(config) ? 'height' : 'width';
    if (size) {
      panel.style[prop] = `${size}px`;
      panel.style.flexBasis = `${size}px`;
    } else {
      panel.style.removeProperty(prop);
      panel.style.removeProperty('flex-basis');
    }
  }
  const sizeOf = (panel, config) => (vertical(config) ? panel.getBoundingClientRect().height : panel.getBoundingClientRect().width);

  function clamp(config, panel, width) {
    const box = panel.parentElement?.getBoundingClientRect();
    const parent = vertical(config) ? (box?.height || window.innerHeight) : (box?.width || window.innerWidth);
    const max = Math.max(config.min, Math.min(config.max, parent - (vertical(config) ? MIN_CONTENT_Y : MIN_CONTENT)));
    return Math.min(max, Math.max(config.min, width));
  }

  function attach(panel, config) {
    panel.dataset.qwResize = config.key;
    const saved = loadWidth(config.key);
    if (saved) setSize(panel, config, saved);

    const handle = document.createElement('div');
    handle.className = `qw-resizer qw-resizer-${config.edge}`;
    handle.setAttribute('role', 'separator');
    handle.setAttribute('aria-orientation', vertical(config) ? 'horizontal' : 'vertical');
    handle.title = window.QWResize.hint || '';
    if (config.edge === 'right') panel.after(handle);
    else panel.before(handle);

    handle.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      // A captura é só uma ajuda: os movimentos são ouvidos na janela inteira
      try { handle.setPointerCapture(event.pointerId); } catch { /* sem captura */ }
      const startX = event.clientX;
      const startY = event.clientY;
      const startWidth = sizeOf(panel, config);
      document.body.classList.add(vertical(config) ? 'qw-resizing-y' : 'qw-resizing');
      handle.classList.add('active');
      const move = (e) => {
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        const next = config.edge === 'right' ? startWidth + dx : config.edge === 'top' ? startWidth - dy : startWidth - dx;
        setSize(panel, config, clamp(config, panel, next));
      };
      const up = () => {
        window.removeEventListener('pointermove', move, true);
        window.removeEventListener('pointerup', up, true);
        window.removeEventListener('pointercancel', up, true);
        window.removeEventListener('blur', up);
        document.body.classList.remove('qw-resizing', 'qw-resizing-y');
        handle.classList.remove('active');
        saveWidth(config.key, sizeOf(panel, config));
      };
      window.addEventListener('pointermove', move, true);
      window.addEventListener('pointerup', up, true);
      window.addEventListener('pointercancel', up, true);
      window.addEventListener('blur', up);
    });

    // Duplo clique: largura original
    handle.addEventListener('dblclick', () => {
      setSize(panel, config, null);
      saveWidth(config.key, null);
    });

    // Setas do teclado, para quem não usa o rato
    handle.tabIndex = 0;
    handle.addEventListener('keydown', (event) => {
      const keys = vertical(config) ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
      if (!keys.includes(event.key)) return;
      event.preventDefault();
      const grow = event.key === 'ArrowUp' || (event.key === 'ArrowRight' && config.edge === 'right') || (event.key === 'ArrowLeft' && config.edge === 'left');
      const width = clamp(config, panel, sizeOf(panel, config) + (grow ? 20 : -20));
      setSize(panel, config, width);
      saveWidth(config.key, width);
    });
  }

  function scan() {
    PANELS.forEach((config) => {
      document.querySelectorAll(config.selector).forEach((panel) => {
        if (panel.dataset.qwResize) return;
        attach(panel, config);
      });
    });
  }

  let scheduled = false;
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; scan(); });
  });

  function start(hint) {
    window.QWResize.hint = hint || '';
    document.querySelectorAll('.qw-resizer').forEach((node) => { node.title = window.QWResize.hint; });
    scan();
    observer.observe(document.body, { childList: true, subtree: true });
  }

  window.QWResize = { start, hint: '' };
})();
