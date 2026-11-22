// src/modules/quickword/quickword-card.js - Editor de cartões de versículos (Partilha)
//
// Desenha o cartão num <canvas>: fundo (imagem com zoom/posição/filtros, degradê ou cor),
// película de cor e vinheta, moldura, caixa e texto do versículo (fonte, tamanho,
// alinhamento, sombra…), ornamento e referência, figuras arrastáveis e a marca QuickWord.
// O desenho fica guardado no navegador (localStorage) para a próxima vez.
// Carregado antes de quickword-share.js, que usa window.QWCard.create(ctx).
(() => {
  const FORMATS = {
    square: { w: 1080, h: 1080 },
    portrait: { w: 1080, h: 1350 },
    story: { w: 1080, h: 1920 },
    wide: { w: 1200, h: 630 }
  };

  // Fontes incluídas na aplicação (OFL) e fontes habituais do Windows
  const BUNDLED_FONTS = ['Playfair Display', 'Lora', 'Cormorant Garamond', 'Montserrat', 'Cinzel', 'Dancing Script', 'Great Vibes'];
  const SYSTEM_FONTS = ['Georgia', 'Times New Roman', 'Palatino Linotype', 'Book Antiqua', 'Cambria', 'Constantia', 'Garamond',
    'Segoe UI', 'Calibri', 'Candara', 'Corbel', 'Arial', 'Verdana', 'Trebuchet MS', 'Gabriola', 'Segoe Script', 'Segoe Print',
    'Lucida Handwriting', 'Ink Free', 'Impact'];
  const SYMBOL_FONT = '"Segoe UI Symbol", "Noto Sans Symbols 2", sans-serif';
  const EMOJI_FONT = '"Segoe UI Emoji", "Noto Color Emoji", sans-serif';

  const GRADIENTS = {
    night: ['#0f1c3f', '#1f3b70'], dawn: ['#fbe3b0', '#f6a77e'], paper: ['#f7f1e3', '#ece2cc'], forest: ['#123d2f', '#2b6d52'],
    sunset: ['#3d1a4f', '#b8455a'], minimal: ['#ffffff', '#f1f1f1'], ocean: ['#0a2a43', '#1c7c8c'], royal: ['#2b1055', '#7597de'],
    gold: ['#3a2a0f', '#c99a3b'], wine: ['#3b0d1a', '#8c2f39'], sky: ['#cfe8ff', '#fef6e4'], ember: ['#141414', '#5a2a12']
  };

  // Amostras de cores (texto, referência, película, moldura, figuras, fundo liso)
  const PALETTE = ['#ffffff', '#f7f1e3', '#fde68a', '#f5d27a', '#f5a04a', '#e07b39', '#c0392b', '#8a3b12',
    '#5b3a1a', '#3a2f22', '#1b1b1b', '#000000', '#0f1c3f', '#1f3b70', '#2980b9', '#7fb3d5',
    '#123d2f', '#27ae60', '#a3c585', '#8e44ad', '#d4a5c6', '#c99a3b'];

  const FILTERS = {
    none: '',
    soft: 'brightness(1.05) contrast(0.92) saturate(0.9)',
    warm: 'sepia(0.25) saturate(1.25) brightness(1.03)',
    cool: 'saturate(0.85) hue-rotate(14deg) brightness(1.03)',
    bw: 'grayscale(1) contrast(1.1)',
    sepia: 'sepia(0.8) contrast(0.95)',
    vintage: 'sepia(0.35) contrast(0.88) brightness(1.06) saturate(0.8)',
    dramatic: 'contrast(1.35) brightness(0.9) saturate(1.15)',
    fade: 'contrast(0.78) brightness(1.12) saturate(0.7)',
    dream: 'blur(3px) brightness(1.1) saturate(1.15)'
  };

  const FRAMES = ['none', 'line', 'double', 'rounded', 'dashed', 'corners', 'ornate', 'gold', 'polaroid'];
  const ORNAMENTS = { none: '', line: '', flourish: '❦', dots: '•  •  •', stars: '✦  ✦  ✦', cross: '✝', leaf: '❧' };

  // Figuras por tema: [glifo, monocromático (aceita cor)]
  const FIGURES = {
    faith: [['✝', 1], ['✞', 1], ['☩', 1], ['☧', 1], ['✠', 1], ['⛪', 0]],
    spirit: [['🕊', 1], ['🔥', 0], ['💧', 0], ['🕯', 0], ['✨', 0], ['☁', 1]],
    love: [['❤', 1], ['♥', 1], ['❦', 1], ['❧', 1], ['💕', 0], ['🤍', 0]],
    hope: [['⚓', 1], ['☀', 1], ['★', 1], ['✦', 1], ['🌈', 0], ['🌅', 0]],
    creation: [['🌿', 0], ['🌾', 0], ['✿', 1], ['❀', 1], ['🌸', 0], ['⛰', 1], ['🌊', 0], ['🐑', 0], ['🐟', 0], ['🦁', 0]],
    church: [['📖', 0], ['🙏', 0], ['🍞', 0], ['🍷', 0], ['👑', 0], ['♛', 1], ['🔔', 0], ['🎵', 0]],
    ornaments: [['❖', 1], ['✥', 1], ['❈', 1], ['✺', 1], ['❋', 1], ['⁂', 1], ['☙', 1], ['❁', 1]]
  };

  const STORAGE_KEY = 'qw.card.design.v1';
  // Marca no canto do cartão (o app Android chama-se QuickVerse: ctx.brand)
  let BRAND = 'QuickWord';
  // Nome do ficheiro incluído -> chave do nome traduzido (qw.share.background.*)
  const BG_NAMES = {
    amanhecer: 'sunrise', mar: 'sea', floresta: 'woods', deserto: 'desert', flores: 'flowers', ceu: 'stars', agua: 'river', esperanca: 'hope',
    oliveira: 'olive', textura: 'texture', bruma: 'mist', nuvens: 'clouds', jardim: 'garden', costa: 'coast', chuva: 'rain', campo: 'meadow'
  };

  function defaultDesign() {
    return {
      format: 'square',
      bg: {
        type: 'image', image: 'builtin:esperanca.jpg', gradient: 'night', colors: ['#0f1c3f', '#1f3b70'], angle: 135, solid: '#1b1b1b',
        zoom: 100, posX: 50, posY: 50, filter: 'none', brightness: 100, contrast: 100, saturate: 100, blur: 0,
        tint: '#000000', tintOpacity: 30, vignette: true
      },
      text: {
        font: 'Playfair Display', auto: true, size: 64, lineHeight: 1.4, align: 'center', color: '#ffffff',
        bold: false, italic: false, upper: false, shadow: true, box: 'none', boxOpacity: 45, position: 'middle', offset: 0, width: 82
      },
      ref: { show: true, version: true, color: '#f5d27a', font: 'Montserrat', scale: 50, ornament: 'line' },
      frame: { style: 'none', color: '#ffffff', width: 4, margin: 4 },
      stickers: [],
      brand: true
    };
  }

  // Modelos prontos (só mudam o que definem)
  const TEMPLATES = {
    hope: { bg: { type: 'image', image: 'builtin:esperanca.jpg', filter: 'none', tint: '#000000', tintOpacity: 30, vignette: true }, text: { font: 'Playfair Display', color: '#ffffff', align: 'center', shadow: true, box: 'none', italic: false, upper: false, bold: false }, ref: { color: '#f5d27a', font: 'Montserrat', ornament: 'line' }, frame: { style: 'none' }, stickers: [] },
    parchment: { bg: { type: 'image', image: 'builtin:textura.jpg', filter: 'none', tint: '#000000', tintOpacity: 0, vignette: true }, text: { font: 'Cormorant Garamond', color: '#3a2f22', align: 'center', shadow: false, box: 'none', italic: true, upper: false, bold: true }, ref: { color: '#8a3b12', font: 'Cinzel', ornament: 'flourish' }, frame: { style: 'ornate', color: '#8a3b12', width: 4, margin: 5 }, stickers: [{ glyph: '✝', mono: true, x: 0.5, y: 0.13, size: 9, color: '#8a3b12', opacity: 85, rotate: 0 }] },
    starry: { bg: { type: 'image', image: 'builtin:ceu.jpg', filter: 'none', tint: '#000000', tintOpacity: 15, vignette: true }, text: { font: 'Cinzel', color: '#ffffff', align: 'center', shadow: true, box: 'none', italic: false, upper: false, bold: false }, ref: { color: '#fde68a', font: 'Cinzel', ornament: 'stars' }, frame: { style: 'line', color: '#fde68a', width: 3, margin: 4 }, stickers: [{ glyph: '★', mono: true, x: 0.5, y: 0.12, size: 6, color: '#fde68a', opacity: 90, rotate: 0 }] },
    olive: { bg: { type: 'image', image: 'builtin:oliveira.jpg', filter: 'soft', tint: '#ffffff', tintOpacity: 10, vignette: false }, text: { font: 'Lora', color: '#123d2f', align: 'center', shadow: false, box: 'light', boxOpacity: 55, italic: true, upper: false, bold: false }, ref: { color: '#2b6d52', font: 'Lora', ornament: 'leaf' }, frame: { style: 'rounded', color: '#ffffff', width: 6, margin: 4 }, stickers: [] },
    modern: { bg: { type: 'gradient', gradient: 'night', colors: GRADIENTS.night, angle: 135, tintOpacity: 0, vignette: false }, text: { font: 'Montserrat', color: '#ffffff', align: 'left', shadow: false, box: 'none', italic: false, upper: true, bold: true }, ref: { color: '#f5a04a', font: 'Montserrat', ornament: 'line' }, frame: { style: 'none' }, stickers: [] },
    script: { bg: { type: 'image', image: 'builtin:flores.jpg', filter: 'dream', tint: '#ffffff', tintOpacity: 20, vignette: false }, text: { font: 'Dancing Script', color: '#3a2f22', align: 'center', shadow: false, box: 'light', boxOpacity: 50, italic: false, upper: false, bold: true }, ref: { color: '#8e44ad', font: 'Lora', ornament: 'flourish' }, frame: { style: 'none' }, stickers: [] },
    sea: { bg: { type: 'image', image: 'builtin:mar.jpg', filter: 'cool', tint: '#000000', tintOpacity: 20, vignette: true }, text: { font: 'Lora', color: '#ffffff', align: 'center', shadow: true, box: 'none', italic: false, upper: false, bold: false }, ref: { color: '#fde68a', font: 'Montserrat', ornament: 'dots' }, frame: { style: 'none' }, stickers: [{ glyph: '⚓', mono: true, x: 0.5, y: 0.12, size: 8, color: '#ffffff', opacity: 80, rotate: 0 }] },
    classic: { bg: { type: 'solid', solid: '#f7f1e3', tintOpacity: 0, vignette: false }, text: { font: 'Georgia', color: '#1b1b1b', align: 'center', shadow: false, box: 'none', italic: false, upper: false, bold: false }, ref: { color: '#8a3b12', font: 'Georgia', ornament: 'cross' }, frame: { style: 'gold', color: '#c99a3b', width: 5, margin: 4 }, stickers: [] },
    desert: { bg: { type: 'image', image: 'builtin:deserto.jpg', filter: 'warm', tint: '#000000', tintOpacity: 25, vignette: true }, text: { font: 'Cormorant Garamond', color: '#fff6e8', align: 'center', shadow: true, box: 'none', italic: false, upper: false, bold: true }, ref: { color: '#fde68a', font: 'Cinzel', ornament: 'line' }, frame: { style: 'corners', color: '#fde68a', width: 4, margin: 5 }, stickers: [] }
  };

  const clone = (value) => JSON.parse(JSON.stringify(value));

  function mergeDesign(base, patch) {
    const out = clone(base);
    Object.entries(patch || {}).forEach(([key, value]) => {
      if (value && typeof value === 'object' && !Array.isArray(value) && out[key] && typeof out[key] === 'object' && !Array.isArray(out[key])) {
        out[key] = { ...out[key], ...value };
      } else if (value !== undefined) {
        out[key] = clone(value);
      }
    });
    return out;
  }

  function loadStoredDesign() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? mergeDesign(defaultDesign(), JSON.parse(raw)) : defaultDesign();
    } catch (error) {
      return defaultDesign();
    }
  }

  function storeDesign(design) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(design)); } catch (error) { /* sem armazenamento */ }
  }

  /** Fonte instalada? (compara larguras com as fontes genéricas) */
  const fontCache = new Map();
  function fontAvailable(family) {
    if (BUNDLED_FONTS.includes(family)) return true;
    if (fontCache.has(family)) return fontCache.get(family);
    const g = document.createElement('canvas').getContext('2d');
    const sample = 'mmmmmmmmmmlliWWQ@#ãç';
    const ok = ['monospace', 'serif', 'sans-serif'].some((fallback) => {
      g.font = `48px ${fallback}`;
      const base = g.measureText(sample).width;
      g.font = `48px "${family}", ${fallback}`;
      return g.measureText(sample).width !== base;
    });
    fontCache.set(family, ok);
    return ok;
  }

  function wrapLines(g, text, maxWidth) {
    const words = text.split(/\s+/).filter(Boolean);
    const lines = [];
    let line = '';
    words.forEach((word) => {
      const attempt = line ? `${line} ${word}` : word;
      if (g.measureText(attempt).width <= maxWidth || !line) line = attempt;
      else { lines.push(line); line = word; }
    });
    if (line) lines.push(line);
    return lines;
  }

  function hexToRgba(hex, alpha) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    const n = m ? parseInt(m[1], 16) : 0;
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  const fontString = (family, size, { bold = false, italic = false } = {}) => `${italic ? 'italic ' : ''}${bold ? 700 : 400} ${Math.round(size)}px "${family}", Georgia, serif`;

  // ---------- desenho ----------
  function filterString(bg) {
    const parts = [FILTERS[bg.filter] || ''];
    if (bg.brightness !== 100) parts.push(`brightness(${bg.brightness / 100})`);
    if (bg.contrast !== 100) parts.push(`contrast(${bg.contrast / 100})`);
    if (bg.saturate !== 100) parts.push(`saturate(${bg.saturate / 100})`);
    if (bg.blur > 0) parts.push(`blur(${bg.blur}px)`);
    return parts.filter(Boolean).join(' ') || 'none';
  }

  function drawBackground(g, w, h, bg, image) {
    if (bg.type === 'image' && image) {
      const scale = Math.max(w / image.width, h / image.height) * (bg.zoom / 100);
      const dw = image.width * scale;
      const dh = image.height * scale;
      const dx = (w - dw) * (bg.posX / 100);
      const dy = (h - dh) * (bg.posY / 100);
      g.save();
      g.filter = filterString(bg);
      const bleed = bg.blur > 0 || bg.filter === 'dream' ? Math.max(bg.blur, 3) * 3 : 0;   // evita margens transparentes do desfoque
      g.drawImage(image, dx - bleed, dy - bleed, dw + bleed * 2, dh + bleed * 2);
      g.restore();
    } else if (bg.type === 'solid') {
      g.fillStyle = bg.solid;
      g.fillRect(0, 0, w, h);
    } else {
      const colors = bg.colors || GRADIENTS[bg.gradient] || GRADIENTS.night;
      const angle = ((bg.angle ?? 135) - 90) * (Math.PI / 180);
      const r = Math.hypot(w, h) / 2;
      const cx = w / 2;
      const cy = h / 2;
      const gradient = g.createLinearGradient(cx - Math.cos(angle) * r, cy - Math.sin(angle) * r, cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
      gradient.addColorStop(0, colors[0]);
      gradient.addColorStop(1, colors[1]);
      g.fillStyle = gradient;
      g.fillRect(0, 0, w, h);
    }
    if (bg.tintOpacity > 0) {
      g.fillStyle = hexToRgba(bg.tint, bg.tintOpacity / 100);
      g.fillRect(0, 0, w, h);
    }
    if (bg.vignette) {
      const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.62);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, 'rgba(0,0,0,0.55)');
      g.fillStyle = v;
      g.fillRect(0, 0, w, h);
    }
  }

  /** Desenha a moldura; devolve o espaço que ocupa (para afastar o texto) */
  function drawFrame(g, w, h, frame) {
    const min = Math.min(w, h);
    const m = min * (frame.margin / 100);
    const lw = Math.max(1, frame.width * (min / 1080));
    g.save();
    g.strokeStyle = frame.color;
    g.fillStyle = frame.color;
    g.lineWidth = lw;
    switch (frame.style) {
      case 'line':
        g.strokeRect(m, m, w - 2 * m, h - 2 * m);
        break;
      case 'double':
        g.lineWidth = lw;
        g.strokeRect(m, m, w - 2 * m, h - 2 * m);
        g.lineWidth = Math.max(1, lw / 2);
        g.strokeRect(m + lw * 3, m + lw * 3, w - 2 * (m + lw * 3), h - 2 * (m + lw * 3));
        break;
      case 'rounded':
        roundRect(g, m, m, w - 2 * m, h - 2 * m, min * 0.045);
        g.stroke();
        break;
      case 'dashed':
        g.setLineDash([lw * 5, lw * 3]);
        g.strokeRect(m, m, w - 2 * m, h - 2 * m);
        break;
      case 'corners': {
        const len = min * 0.13;
        [[m, m, 1, 1], [w - m, m, -1, 1], [m, h - m, 1, -1], [w - m, h - m, -1, -1]].forEach(([x, y, sx, sy]) => {
          g.beginPath();
          g.moveTo(x, y + sy * len);
          g.lineTo(x, y);
          g.lineTo(x + sx * len, y);
          g.stroke();
          g.fillRect(x + sx * lw * 2.5 - (sx < 0 ? lw * 2 : 0), y + sy * lw * 2.5 - (sy < 0 ? lw * 2 : 0), lw * 2, lw * 2);
        });
        break;
      }
      case 'ornate': {
        const inset = m + lw * 2;
        g.strokeRect(m, m, w - 2 * m, h - 2 * m);
        g.lineWidth = Math.max(1, lw / 2);
        g.strokeRect(inset + lw * 2, inset + lw * 2, w - 2 * (inset + lw * 2), h - 2 * (inset + lw * 2));
        g.font = `${Math.round(min * 0.05)}px ${SYMBOL_FONT}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        [[m, m], [w - m, m], [m, h - m], [w - m, h - m]].forEach(([x, y]) => {
          g.save();
          g.fillStyle = frame.color;
          g.translate(x, y);
          g.fillText('✥', 0, 0);
          g.restore();
        });
        break;
      }
      case 'gold': {
        const gold = g.createLinearGradient(0, 0, w, h);
        gold.addColorStop(0, '#9c6b16');
        gold.addColorStop(0.3, '#f5d27a');
        gold.addColorStop(0.55, '#b8862b');
        gold.addColorStop(0.8, '#f8e3a1');
        gold.addColorStop(1, '#9c6b16');
        g.strokeStyle = gold;
        g.lineWidth = lw * 1.4;
        g.strokeRect(m, m, w - 2 * m, h - 2 * m);
        g.lineWidth = Math.max(1, lw / 2);
        g.strokeRect(m + lw * 3.5, m + lw * 3.5, w - 2 * (m + lw * 3.5), h - 2 * (m + lw * 3.5));
        break;
      }
      case 'polaroid': {
        const t = m * 1.4;
        g.fillRect(0, 0, w, t);
        g.fillRect(0, h - t * 2.2, w, t * 2.2);
        g.fillRect(0, 0, t, h);
        g.fillRect(w - t, 0, t, h);
        g.restore();
        return { top: t, bottom: t * 2.2, side: t };
      }
      default:
        g.restore();
        return { top: 0, bottom: 0, side: 0 };
    }
    g.restore();
    const used = m + lw * 4;
    return { top: used, bottom: used, side: used };
  }

  function drawSticker(g, w, h, s) {
    const min = Math.min(w, h);
    g.save();
    g.translate(s.x * w, s.y * h);
    g.rotate((s.rotate || 0) * (Math.PI / 180));
    g.globalAlpha = (s.opacity ?? 100) / 100;
    g.fillStyle = s.color || '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `${Math.round(min * (s.size / 100))}px ${s.mono ? SYMBOL_FONT : EMOJI_FONT}`;
    g.fillText(s.mono ? `${s.glyph}︎` : s.glyph, 0, 0);
    g.restore();
  }

  /**
   * Desenha um cartão completo.
   * data: { text, label, version } (texto já limpo); image: HTMLImageElement do fundo (ou null)
   */
  function drawCard(g, w, h, design, data, image, emptyLabel) {
    const { text: tx, ref, frame } = design;
    const min = Math.min(w, h);
    g.clearRect(0, 0, w, h);
    drawBackground(g, w, h, design.bg, image);
    const used = drawFrame(g, w, h, frame);

    const pad = min * 0.075 + used.side;
    const footer = design.brand ? min * 0.05 : 0;
    const boxW = Math.min(w - pad * 2, w * (tx.width / 100));
    const left = (w - boxW) / 2;
    const anchorX = tx.align === 'left' ? left : tx.align === 'right' ? left + boxW : w / 2;

    let body = (data?.text || '').trim();
    if (!body) {
      g.fillStyle = hexToRgba(tx.color, 0.7);
      g.font = fontString(tx.font, min * 0.04);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(emptyLabel || '', w / 2, h / 2);
      return;
    }
    body = `“${body}”`;
    if (tx.upper) body = body.toUpperCase();

    const refSize = ref.show ? min * 0.035 * (ref.scale / 50) : 0;
    const ornament = ref.show && ref.ornament !== 'none' ? refSize * 1.5 : 0;
    const refBlock = ref.show ? refSize * 1.25 + ornament + refSize * 0.6 : 0;
    const topLimit = pad + used.top - used.side;
    const bottomLimit = h - pad - (used.bottom - used.side) - footer;
    const availH = bottomLimit - topLimit - refBlock;

    // Tamanho: automático (o maior que cabe) ou escolhido pelo utilizador
    let size = tx.auto ? min * 0.085 : tx.size * (min / 1080);
    const minSize = min * 0.022;
    let lines;
    for (;;) {
      g.font = fontString(tx.font, size, tx);
      lines = wrapLines(g, body, boxW);
      if (!tx.auto || lines.length * size * tx.lineHeight <= availH * 0.94 || size <= minSize) break;
      size -= Math.max(1, size * 0.04);
    }
    const lineH = size * tx.lineHeight;
    const maxLines = Math.max(1, Math.floor(availH / lineH));
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      lines[maxLines - 1] = `${lines[maxLines - 1].replace(/[\s,.;:]+\S*$/, '')}…”`;
    }

    const blockH = lines.length * lineH + refBlock;
    let y;
    if (tx.position === 'top') y = topLimit;
    else if (tx.position === 'bottom') y = bottomLimit - blockH;
    else y = topLimit + (bottomLimit - topLimit - blockH) / 2;
    y += h * (tx.offset / 100);

    // Caixa por trás do texto
    if (tx.box !== 'none') {
      const widest = Math.max(...lines.map((line) => { g.font = fontString(tx.font, size, tx); return g.measureText(line).width; }));
      const bw = Math.min(boxW, Math.max(widest, boxW * 0.5)) + size * 1.4;
      const bx = tx.align === 'left' ? left - size * 0.7 : tx.align === 'right' ? left + boxW - bw + size * 0.7 : (w - bw) / 2;
      g.save();
      g.fillStyle = tx.box === 'light' ? `rgba(255,255,255,${tx.boxOpacity / 100})` : `rgba(0,0,0,${tx.boxOpacity / 100})`;
      roundRect(g, bx, y - size * 0.7, bw, blockH + size * 1.1, min * 0.03);
      g.fill();
      g.restore();
    }

    g.save();
    if (tx.shadow) {
      g.shadowColor = 'rgba(0,0,0,0.55)';
      g.shadowBlur = size * 0.25;
      g.shadowOffsetY = Math.max(1, size * 0.04);
    }
    g.fillStyle = tx.color;
    g.textAlign = tx.align;
    g.textBaseline = 'top';
    g.font = fontString(tx.font, size, tx);
    lines.forEach((line, index) => g.fillText(line, anchorX, y + index * lineH + (lineH - size) / 2));
    g.restore();
    y += lines.length * lineH;

    if (ref.show) {
      y += refSize * 0.6;
      g.save();
      if (tx.shadow) {
        g.shadowColor = 'rgba(0,0,0,0.5)';
        g.shadowBlur = refSize * 0.3;
      }
      g.fillStyle = ref.color;
      g.strokeStyle = ref.color;
      g.textBaseline = 'middle';
      g.textAlign = tx.align;
      if (ref.ornament === 'line') {
        const lw = refSize * 1.8;
        const lx = tx.align === 'left' ? anchorX : tx.align === 'right' ? anchorX - lw : anchorX - lw / 2;
        g.fillRect(lx, y + ornament / 2 - refSize * 0.05, lw, Math.max(2, refSize * 0.1));
      } else if (ornament) {
        g.font = `${Math.round(refSize * 1.15)}px ${SYMBOL_FONT}`;
        g.fillText(ORNAMENTS[ref.ornament], anchorX, y + ornament / 2);
      }
      y += ornament;
      const label = data.label || '';
      const version = ref.version && data.version ? data.version : '';
      g.font = `600 ${Math.round(refSize)}px "${ref.font}", "Segoe UI", sans-serif`;
      const labelW = g.measureText(label).width;
      g.font = `600 ${Math.round(refSize * 0.68)}px "${ref.font}", "Segoe UI", sans-serif`;
      const versionW = version ? g.measureText(version).width + refSize * 0.5 : 0;
      const total = labelW + versionW;
      const startX = tx.align === 'left' ? anchorX : tx.align === 'right' ? anchorX - total : anchorX - total / 2;
      g.textAlign = 'left';
      g.font = `600 ${Math.round(refSize)}px "${ref.font}", "Segoe UI", sans-serif`;
      g.fillText(label, startX, y + refSize * 0.6);
      if (version) {
        g.globalAlpha = 0.75;
        g.font = `600 ${Math.round(refSize * 0.68)}px "${ref.font}", "Segoe UI", sans-serif`;
        g.fillText(version, startX + labelW + refSize * 0.5, y + refSize * 0.66);
      }
      g.restore();
    }

    design.stickers.forEach((s) => drawSticker(g, w, h, s));

    if (design.brand) {
      g.save();
      g.fillStyle = hexToRgba(frame.style === 'polaroid' ? '#555555' : tx.color, 0.6);
      g.font = `600 ${Math.round(min * 0.022)}px "Montserrat", "Segoe UI", sans-serif`;
      // Alinhada com o texto (ao centro, por omissão) e sempre por dentro da moldura,
      // para nunca ficar por cima das linhas nem dos cantos
      g.textAlign = tx.align;
      g.textBaseline = 'bottom';
      const bottom = frame.style === 'polaroid' ? h - used.bottom * 0.35 : h - Math.max(min * 0.04, used.bottom + min * 0.02);
      g.fillText(BRAND, anchorX, bottom);
      g.restore();
    }
  }

  // ---------- editor ----------
  function create(ctx) {
    const { api, el, t, toast } = ctx;
    if (ctx.brand) BRAND = ctx.brand;
    let design = loadStoredDesign();
    let tab = 'templates';
    let canvas = null;
    let overlay = null;
    let selected = null;            // índice da figura selecionada
    let backgrounds = { builtin: [], user: [] };
    const images = new Map();       // id -> Promise<HTMLImageElement|null>
    let drawToken = 0;
    let storeTimer = null;

    const getData = () => ctx.getData();

    function loadImage(id) {
      if (!id) return Promise.resolve(null);
      if (!images.has(id)) {
        images.set(id, api.shareBgGet(id).then((url) => new Promise((resolve) => {
          if (!url) { resolve(null); return; }
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = url;
        })));
      }
      return images.get(id);
    }

    async function ensureFonts(d) {
      const wanted = new Set([
        fontString(d.text.font, 40, d.text),
        `600 40px "${d.ref.font}"`
      ]);
      await Promise.all([...wanted].map((font) => document.fonts.load(font).catch(() => null)));
    }

    async function render(target, d, w, h, data) {
      await ensureFonts(d);
      const image = d.bg.type === 'image' ? await loadImage(d.bg.image) : null;
      const g = target.getContext('2d');
      drawCard(g, w, h, d, data, image, t('qw.share.empty'));
    }

    async function redraw() {
      if (!canvas) return;
      const token = ++drawToken;
      const { w, h } = FORMATS[design.format] || FORMATS.square;
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      await render(off, design, w, h, getData());
      if (token !== drawToken) return;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        canvas.className = `share-canvas format-${design.format}`;
      }
      canvas.getContext('2d').drawImage(off, 0, 0);
      updateHandle();
      ctx.onDrawn?.();
    }

    function changed(rebuild = false) {
      clearTimeout(storeTimer);
      storeTimer = setTimeout(() => storeDesign(design), 300);
      if (rebuild) renderInspector();
      redraw();
    }

    // ---------- figuras: arrastar no cartão ----------
    function stickerAt(px, py) {
      const { w, h } = FORMATS[design.format];
      const min = Math.min(w, h);
      for (let i = design.stickers.length - 1; i >= 0; i -= 1) {
        const s = design.stickers[i];
        const half = (min * s.size) / 100 / 2 * 1.1;
        if (Math.abs(px * w - s.x * w) <= half && Math.abs(py * h - s.y * h) <= half) return i;
      }
      return null;
    }

    function updateHandle() {
      if (!overlay) return;
      overlay.innerHTML = '';
      const s = design.stickers[selected];
      if (!s) return;
      const { w, h } = FORMATS[design.format];
      const min = Math.min(w, h);
      const sizeW = ((min * s.size) / 100 / w) * 100;
      const sizeH = ((min * s.size) / 100 / h) * 100;
      overlay.appendChild(el('div', {
        class: 'sticker-handle',
        style: `left:${s.x * 100 - sizeW / 2}%;top:${s.y * 100 - sizeH / 2}%;width:${sizeW}%;height:${sizeH}%`
      }));
    }

    function bindOverlay() {
      let drag = null;
      const rel = (event) => {
        const rect = overlay.getBoundingClientRect();
        return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
      };
      overlay.addEventListener('pointerdown', (event) => {
        const p = rel(event);
        const hit = stickerAt(p.x, p.y);
        if (hit === null) {
          if (selected !== null) { selected = null; updateHandle(); if (tab === 'figures') renderInspector(); }
          return;
        }
        selected = hit;
        const s = design.stickers[hit];
        drag = { dx: p.x - s.x, dy: p.y - s.y };
        overlay.setPointerCapture(event.pointerId);
        tab = 'figures';
        renderInspector();
        updateHandle();
      });
      overlay.addEventListener('pointermove', (event) => {
        const p = rel(event);
        overlay.style.cursor = drag || stickerAt(p.x, p.y) !== null ? 'move' : 'default';
        if (!drag || selected === null) return;
        const s = design.stickers[selected];
        s.x = Math.min(1, Math.max(0, p.x - drag.dx));
        s.y = Math.min(1, Math.max(0, p.y - drag.dy));
        redraw();
      });
      const end = () => {
        if (drag) changed(false);
        drag = null;
      };
      overlay.addEventListener('pointerup', end);
      overlay.addEventListener('pointercancel', end);
    }

    document.addEventListener('keydown', (event) => {
      if (selected === null || !overlay?.isConnected) return;
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
      if (event.key === 'Delete' || event.key === 'Backspace') {
        design.stickers.splice(selected, 1);
        selected = null;
        changed(true);
      }
    });

    // ---------- controlos ----------
    const section = (titleKey, children) => el('div', { class: 'ce-section' }, [el('div', { class: 'ce-title', text: t(titleKey) }), ...children]);

    function slider(labelKey, value, min, max, step, onInput, format = (v) => v) {
      const out = el('span', { class: 'ce-value', text: format(value) });
      const input = el('input', { type: 'range', min, max, step, value });
      input.addEventListener('input', () => {
        const v = Number(input.value);
        out.textContent = format(v);
        onInput(v);
        changed(false);
      });
      return el('label', { class: 'ce-slider' }, [el('span', { class: 'ce-label', text: t(labelKey) }), input, out]);
    }

    function toggle(labelKey, checked, onChange, id = null) {
      const input = el('input', { type: 'checkbox', id });
      input.checked = checked;
      input.addEventListener('change', () => { onChange(input.checked); changed(false); });
      return el('label', { class: 'ce-toggle' }, [input, el('span', { text: t(labelKey) })]);
    }

    function segmented(values, current, onPick, labelOf, attr = 'data-value') {
      return el('div', { class: 'share-options' }, values.map((value) => el('button', {
        class: `share-option${current === value ? ' active' : ''}`,
        [attr]: value,
        type: 'button',
        onclick: () => { onPick(value); changed(true); }
      }, labelOf(value))));
    }

    function swatches(current, onPick, { custom = true, attr = 'data-color' } = {}) {
      const row = el('div', { class: 'ce-swatches' }, PALETTE.map((color) => el('button', {
        class: `ce-swatch${current?.toLowerCase() === color ? ' active' : ''}`,
        type: 'button',
        style: `background:${color}`,
        title: color,
        [attr]: color,
        onclick: () => { onPick(color); changed(true); }
      })));
      if (custom) {
        const input = el('input', { type: 'color', class: 'ce-custom-color', value: /^#[0-9a-f]{6}$/i.test(current || '') ? current : '#ffffff', title: t('qw.card.customColor') });
        input.addEventListener('input', () => { onPick(input.value); changed(false); });
        input.addEventListener('change', () => changed(true));
        row.appendChild(input);
      }
      return row;
    }

    function fontSelect(current, onPick, id) {
      const select = el('select', { id, class: 'ce-font-select' });
      const group = (labelKey, list) => {
        const og = el('optgroup', { label: t(labelKey) });
        list.filter(fontAvailable).forEach((family) => og.appendChild(el('option', { value: family, text: family, style: `font-family:"${family}"` })));
        return og;
      };
      select.append(group('qw.card.fontsBundled', BUNDLED_FONTS), group('qw.card.fontsSystem', SYSTEM_FONTS));
      select.value = current;
      select.style.fontFamily = `"${current}"`;
      select.addEventListener('change', () => { onPick(select.value); changed(true); });
      return select;
    }

    // ---------- separadores ----------
    function templatesTab(root) {
      root.appendChild(el('p', { class: 'muted small', text: t('qw.card.templatesHint') }));
      const grid = el('div', { class: 'ce-templates' });
      Object.entries(TEMPLATES).forEach(([key, tpl]) => {
        const preview = el('canvas', { width: 240, height: 240 });
        const merged = mergeDesign({ ...design, format: 'square', stickers: [] }, tpl);
        render(preview, merged, 240, 240, { text: t('qw.card.sampleText'), label: t('qw.card.sampleRef'), version: '' }).catch(() => {});
        grid.appendChild(el('button', {
          class: 'ce-template', type: 'button', 'data-template': key,
          onclick: () => {
            design = mergeDesign(design, tpl);
            selected = null;
            changed(true);
          }
        }, [preview, el('span', { text: t(`qw.card.tpl.${key}`) })]));
      });
      root.appendChild(grid);
    }

    function textTab(root) {
      const tx = design.text;
      root.appendChild(section('qw.card.font', [
        fontSelect(tx.font, (v) => { tx.font = v; }, 'ce-font'),
        el('div', { class: 'ce-row' }, [
          toggle('qw.card.bold', tx.bold, (v) => { tx.bold = v; }, 'ce-bold'),
          toggle('qw.card.italic', tx.italic, (v) => { tx.italic = v; }, 'ce-italic'),
          toggle('qw.card.upper', tx.upper, (v) => { tx.upper = v; }),
          toggle('qw.card.shadow', tx.shadow, (v) => { tx.shadow = v; })
        ])
      ]));
      const sizeSlider = slider('qw.card.size', tx.size, 20, 160, 1, (v) => { tx.size = v; tx.auto = false; autoToggle.querySelector('input').checked = false; }, (v) => `${v}px`);
      sizeSlider.querySelector('input').id = 'ce-size';
      const autoToggle = toggle('qw.card.autoSize', tx.auto, (v) => { tx.auto = v; }, 'ce-auto');
      root.appendChild(section('qw.card.sizeTitle', [
        autoToggle, sizeSlider,
        slider('qw.card.lineHeight', tx.lineHeight, 1, 2.2, 0.05, (v) => { tx.lineHeight = v; }, (v) => v.toFixed(2)),
        slider('qw.card.width', tx.width, 45, 96, 1, (v) => { tx.width = v; }, (v) => `${v}%`)
      ]));
      root.appendChild(section('qw.card.align', [
        segmented(['left', 'center', 'right'], tx.align, (v) => { tx.align = v; }, (v) => [window.QWIcons.svg({ left: 'alignLeft', center: 'alignCenter', right: 'alignRight' }[v]), t(`qw.card.align.${v}`)], 'data-align'),
        segmented(['top', 'middle', 'bottom'], tx.position, (v) => { tx.position = v; }, (v) => t(`qw.card.pos.${v}`), 'data-position'),
        slider('qw.card.offset', tx.offset, -30, 30, 1, (v) => { tx.offset = v; }, (v) => `${v > 0 ? '+' : ''}${v}`)
      ]));
      root.appendChild(section('qw.card.textColor', [swatches(tx.color, (v) => { tx.color = v; }, { attr: 'data-text-color' })]));
      root.appendChild(section('qw.card.box', [
        segmented(['none', 'dark', 'light'], tx.box, (v) => { tx.box = v; }, (v) => t(`qw.card.box.${v}`), 'data-box'),
        slider('qw.card.boxOpacity', tx.boxOpacity, 10, 90, 1, (v) => { tx.boxOpacity = v; }, (v) => `${v}%`)
      ]));
      const ref = design.ref;
      root.appendChild(section('qw.card.reference', [
        el('div', { class: 'ce-row' }, [
          toggle('qw.card.showRef', ref.show, (v) => { ref.show = v; }),
          toggle('qw.card.showVersion', ref.version, (v) => { ref.version = v; }),
          toggle('qw.share.brand', design.brand, (v) => { design.brand = v; }, 'share-brand')
        ]),
        fontSelect(ref.font, (v) => { ref.font = v; }, 'ce-ref-font'),
        slider('qw.card.refSize', ref.scale, 25, 110, 1, (v) => { ref.scale = v; }, (v) => `${v}`),
        segmented(Object.keys(ORNAMENTS), ref.ornament, (v) => { ref.ornament = v; }, (v) => (v === 'none' ? t('qw.card.none') : v === 'line' ? '——' : ORNAMENTS[v].replace(/\s+/g, ' ')), 'data-ornament'),
        swatches(ref.color, (v) => { ref.color = v; }, { attr: 'data-ref-color' })
      ]));
    }

    function bgThumb(item, isUser) {
      const active = design.bg.type === 'image' && design.bg.image === item.id;
      const img = el('img', { src: item.src || item.thumb, alt: '', loading: 'lazy' });
      return el('div', { class: `ce-bg${active ? ' active' : ''}` }, [
        el('button', {
          class: 'ce-bg-pick', type: 'button', 'data-bg': item.id, title: item.name ? t(`qw.share.background.${BG_NAMES[item.name] || item.name}`) : t('qw.card.yourImage'),
          onclick: () => { design.bg.type = 'image'; design.bg.image = item.id; design.bg.zoom = 100; design.bg.posX = 50; design.bg.posY = 50; changed(true); }
        }, img),
        isUser ? el('button', {
          class: 'ce-bg-remove', type: 'button', title: t('qw.card.removeImage'),
          onclick: async () => {
            if (!(await api.confirm(t('qw.card.confirmRemoveImage')))) return;
            await api.shareBgDelete(item.id);
            images.delete(item.id);
            if (design.bg.image === item.id) design.bg.image = 'builtin:esperanca.jpg';
            await refreshBackgrounds();
            changed(true);
          }
        }, window.QWIcons.svg('close')) : null
      ]);
    }

    function currentThumbSrc() {
      const item = [...backgrounds.builtin, ...backgrounds.user].find((b) => b.id === design.bg.image);
      return item?.src || item?.thumb || '';
    }

    function backgroundTab(root) {
      const bg = design.bg;
      root.appendChild(section('qw.card.bgType', [
        segmented(['image', 'gradient', 'solid'], bg.type, (v) => { bg.type = v; }, (v) => [window.QWIcons.svg({ image: 'image', gradient: 'sparkle', solid: 'stop' }[v]), t(`qw.card.bgType.${v}`)], 'data-bg-type')
      ]));
      if (bg.type === 'image') {
        const grid = el('div', { class: 'ce-bg-grid' }, [
          el('button', {
            class: 'ce-bg ce-bg-add', type: 'button', id: 'ce-bg-import', title: t('qw.card.addImageTitle'),
            onclick: async () => {
              const result = await api.shareBgImport();
              if (result?.ok) {
                await refreshBackgrounds();
                bg.image = result.item.id;
                bg.zoom = 100; bg.posX = 50; bg.posY = 50;
                changed(true);
                toast(t('qw.card.imageAdded'));
              } else if (result && !result.canceled) {
                toast(t('qw.card.imageInvalid'));
              }
            }
          }, [el('span', { class: 'ce-bg-plus', icon: 'plus' }), el('span', { text: t('qw.card.addImage') })]),
          ...backgrounds.user.map((item) => bgThumb(item, true)),
          ...backgrounds.builtin.map((item) => bgThumb(item, false))
        ]);
        root.appendChild(section('qw.card.images', [grid]));
        root.appendChild(section('qw.card.framing', [
          slider('qw.card.zoom', bg.zoom, 100, 300, 1, (v) => { bg.zoom = v; }, (v) => `${v}%`),
          slider('qw.card.posX', bg.posX, 0, 100, 1, (v) => { bg.posX = v; }, (v) => `${v}%`),
          slider('qw.card.posY', bg.posY, 0, 100, 1, (v) => { bg.posY = v; }, (v) => `${v}%`)
        ]));
        const src = currentThumbSrc();
        root.appendChild(section('qw.card.filters', [
          el('div', { class: 'ce-filters' }, Object.keys(FILTERS).map((key) => el('button', {
            class: `ce-filter${bg.filter === key ? ' active' : ''}`, type: 'button', 'data-filter': key,
            onclick: () => { bg.filter = key; changed(true); }
          }, [
            el('span', { class: 'ce-filter-img', style: `background-image:url("${src}");filter:${FILTERS[key] || 'none'}` }),
            el('span', { text: t(`qw.card.filter.${key}`) })
          ]))),
          slider('qw.card.brightness', bg.brightness, 50, 150, 1, (v) => { bg.brightness = v; }, (v) => `${v}%`),
          slider('qw.card.contrast', bg.contrast, 50, 150, 1, (v) => { bg.contrast = v; }, (v) => `${v}%`),
          slider('qw.card.saturation', bg.saturate, 0, 200, 1, (v) => { bg.saturate = v; }, (v) => `${v}%`),
          slider('qw.card.blur', bg.blur, 0, 20, 1, (v) => { bg.blur = v; }, (v) => `${v}px`)
        ]));
      } else if (bg.type === 'gradient') {
        root.appendChild(section('qw.card.gradients', [
          el('div', { class: 'ce-gradients' }, Object.entries(GRADIENTS).map(([key, colors]) => el('button', {
            class: `ce-gradient${bg.gradient === key && bg.colors[0] === colors[0] && bg.colors[1] === colors[1] ? ' active' : ''}`,
            type: 'button', 'data-value': key, title: t(`qw.card.grad.${key}`),
            style: `background:linear-gradient(135deg, ${colors[0]}, ${colors[1]})`,
            onclick: () => { bg.gradient = key; bg.colors = [...colors]; changed(true); }
          }))),
          el('div', { class: 'ce-row' }, [0, 1].map((i) => {
            const input = el('input', { type: 'color', value: bg.colors[i], class: 'ce-custom-color' });
            input.addEventListener('input', () => { bg.colors[i] = input.value; bg.gradient = 'custom'; changed(false); });
            return el('label', { class: 'ce-color-label' }, [el('span', { text: t(i ? 'qw.card.color2' : 'qw.card.color1') }), input]);
          })),
          slider('qw.card.angle', bg.angle, 0, 360, 5, (v) => { bg.angle = v; }, (v) => `${v}°`)
        ]));
      } else {
        root.appendChild(section('qw.card.solid', [swatches(bg.solid, (v) => { bg.solid = v; }, { attr: 'data-solid' })]));
      }
      root.appendChild(section('qw.card.tint', [
        swatches(bg.tint, (v) => { bg.tint = v; }, { attr: 'data-tint' }),
        slider('qw.card.tintOpacity', bg.tintOpacity, 0, 85, 1, (v) => { bg.tintOpacity = v; }, (v) => `${v}%`),
        toggle('qw.card.vignette', bg.vignette, (v) => { bg.vignette = v; })
      ]));
    }

    function frameTab(root) {
      const frame = design.frame;
      root.appendChild(section('qw.card.frameStyle', [
        el('div', { class: 'ce-frames' }, FRAMES.map((style) => el('button', {
          class: `ce-frame${frame.style === style ? ' active' : ''}`, type: 'button', 'data-frame': style,
          onclick: () => { frame.style = style; if (style === 'polaroid' && frame.color === '#ffffff') frame.margin = Math.max(frame.margin, 4); changed(true); }
        }, [el('span', { class: `ce-frame-icon frame-${style}` }), el('span', { text: t(`qw.card.frame.${style}`) })])))
      ]));
      if (frame.style !== 'none') {
        root.appendChild(section('qw.card.frameColor', [swatches(frame.color, (v) => { frame.color = v; }, { attr: 'data-frame-color' })]));
        root.appendChild(section('qw.card.frameSize', [
          slider('qw.card.thickness', frame.width, 1, 20, 1, (v) => { frame.width = v; }, (v) => `${v}`),
          slider('qw.card.margin', frame.margin, 1, 12, 0.5, (v) => { frame.margin = v; }, (v) => `${v}%`)
        ]));
      }
    }

    function figuresTab(root) {
      root.appendChild(el('p', { class: 'muted small', text: t('qw.card.figuresHint') }));
      Object.entries(FIGURES).forEach(([group, list]) => {
        root.appendChild(section(`qw.card.fig.${group}`, [
          el('div', { class: 'ce-figures' }, list.map(([glyph, mono]) => el('button', {
            class: `ce-figure${mono ? ' mono' : ''}`, type: 'button', 'data-figure': glyph, title: mono ? t('qw.card.figureMono') : t('qw.card.figureColor'),
            onclick: () => {
              const count = design.stickers.length;
              design.stickers.push({ glyph, mono: !!mono, x: 0.5, y: Math.min(0.9, 0.12 + (count % 4) * 0.06), size: 9, color: design.text.color, opacity: 90, rotate: 0 });
              selected = design.stickers.length - 1;
              changed(true);
            }
          }, el('span', { text: mono ? `${glyph}︎` : glyph }))))
        ]));
      });
      const s = design.stickers[selected];
      if (s) {
        root.prepend(section('qw.card.selectedFigure', [
          el('div', { class: 'ce-row ce-selected' }, [
            el('span', { class: `ce-selected-glyph${s.mono ? ' mono' : ''}`, text: s.mono ? `${s.glyph}︎` : s.glyph }),
            el('button', { class: 'btn btn-ghost', type: 'button', text: t('qw.card.duplicate'), onclick: () => { design.stickers.push({ ...s, x: Math.min(1, s.x + 0.06), y: Math.min(1, s.y + 0.06) }); selected = design.stickers.length - 1; changed(true); } }),
            el('button', { class: 'btn btn-ghost danger', type: 'button', id: 'ce-remove-figure', text: t('qw.card.remove'), onclick: () => { design.stickers.splice(selected, 1); selected = null; changed(true); } })
          ]),
          slider('qw.card.figureSize', s.size, 3, 45, 0.5, (v) => { s.size = v; }, (v) => `${v}`),
          slider('qw.card.rotation', s.rotate, -180, 180, 1, (v) => { s.rotate = v; }, (v) => `${v}°`),
          slider('qw.card.opacity', s.opacity, 10, 100, 1, (v) => { s.opacity = v; }, (v) => `${v}%`),
          s.mono ? swatches(s.color, (v) => { s.color = v; }, { attr: 'data-figure-color' }) : el('p', { class: 'muted small', text: t('qw.card.colorFigureNote') })
        ]));
      }
      if (design.stickers.length) {
        root.appendChild(el('button', { class: 'btn btn-ghost danger ce-clear', type: 'button', text: t('qw.card.removeAll'), onclick: () => { design.stickers = []; selected = null; changed(true); } }));
      }
    }

    let inspector = null;
    function renderInspector() {
      if (!inspector) return;
      const scroll = inspector.querySelector('.ce-body')?.scrollTop || 0;
      inspector.innerHTML = '';
      const tabs = ['templates', 'text', 'background', 'frame', 'figures'];
      inspector.appendChild(el('div', { class: 'ce-tabs' }, tabs.map((key) => el('button', {
        class: `ce-tab${tab === key ? ' active' : ''}`, type: 'button', 'data-card-tab': key,
        onclick: () => { tab = key; renderInspector(); }
      }, t(`qw.card.tab.${key}`)))));
      const body = el('div', { class: 'ce-body' });
      inspector.appendChild(body);
      ({ templates: templatesTab, text: textTab, background: backgroundTab, frame: frameTab, figures: figuresTab })[tab](body);
      body.scrollTop = scroll;
    }

    async function refreshBackgrounds() {
      backgrounds = await api.shareBackgrounds();
    }

    /** Monta o inspetor (opções) num contentor */
    async function mountInspector(container) {
      inspector = el('div', { class: 'card-editor', id: 'card-editor' });
      container.appendChild(inspector);
      renderInspector();
      await refreshBackgrounds();
      if (design.bg.type === 'image' && ![...backgrounds.builtin, ...backgrounds.user].some((b) => b.id === design.bg.image)) {
        design.bg.image = backgrounds.builtin[0]?.id || null;
        if (!design.bg.image) design.bg.type = 'gradient';
      }
      renderInspector();
      redraw();
    }

    /** Monta a pré-visualização (canvas + camada para arrastar as figuras) */
    function mountPreview(container) {
      const { w, h } = FORMATS[design.format];
      canvas = el('canvas', { id: 'share-canvas', class: `share-canvas format-${design.format}`, width: w, height: h });
      overlay = el('div', { class: 'card-overlay', id: 'card-overlay' });
      container.appendChild(el('div', { class: 'card-stage' }, [canvas, overlay]));
      bindOverlay();
      redraw();
    }

    function formatSwitch() {
      return el('div', { class: 'share-options card-formats' }, Object.keys(FORMATS).map((key) => el('button', {
        class: `share-option${design.format === key ? ' active' : ''}`, type: 'button', 'data-value': key,
        onclick: (event) => {
          design.format = key;
          event.currentTarget.parentElement.querySelectorAll('.share-option').forEach((b) => b.classList.toggle('active', b.dataset.value === key));
          changed(false);
        }
      }, t(`qw.share.format.${key}`))));
    }

    function reset() {
      design = defaultDesign();
      selected = null;
      storeDesign(design);
      renderInspector();
      redraw();
    }

    return {
      mountInspector,
      mountPreview,
      formatSwitch,
      redraw,
      reset,
      toDataURL: () => canvas.toDataURL('image/png'),
      getDesign: () => design,
      setDesign: (patch) => { design = mergeDesign(design, patch); changed(true); },
      selectTab: (key) => { tab = key; renderInspector(); },
      getCanvas: () => canvas
    };
  }

  // ---------- pré-visualização avulsa (cartão sugerido no painel do capítulo) ----------
  const previewImages = new Map();
  function previewImage(api, id) {
    if (!previewImages.has(id)) {
      previewImages.set(id, api.shareBgGet(id).then((url) => new Promise((resolve) => {
        if (!url) { resolve(null); return; }
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = url;
      })));
    }
    return previewImages.get(id);
  }

  /** Desenha um cartão "Esperança" com a imagem e o versículo indicados, no canvas dado */
  async function renderPreview(api, canvas, { image, text, label, version }) {
    const design = mergeDesign(defaultDesign(), {
      format: 'square',
      bg: { type: 'image', image, tint: '#000000', tintOpacity: 38, vignette: true, filter: 'none' },
      text: { font: 'Playfair Display', color: '#ffffff', shadow: true, align: 'center', width: 86 },
      ref: { color: '#f5d27a', font: 'Montserrat', ornament: 'line', scale: 55 },
      frame: { style: 'none' },
      brand: false,
      stickers: []
    });
    await Promise.all([document.fonts.load('400 40px "Playfair Display"'), document.fonts.load('600 40px "Montserrat"')].map((p) => p.catch(() => null)));
    const img = await previewImage(api, image);
    drawCard(canvas.getContext('2d'), canvas.width, canvas.height, design, { text, label, version }, img, '');
  }

  window.QWCard = { create, renderPreview, FORMATS, FILTERS, FRAMES, TEMPLATES, defaultDesign };
})();
