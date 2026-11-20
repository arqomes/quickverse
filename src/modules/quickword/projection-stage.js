// src/modules/quickword/projection-stage.js - Desenha um diapositivo no "palco"
//
// O mesmo código serve a janela de projeção e as pré-visualizações da aba Projeção.
// slide = { reference, version, text, part, blank, clear, style: { background, dim,
//   font, size, color, refPosition, align, shadow } }
// background = { type: 'image', src } | { type: 'color', value }
(() => {
  const FONT_FALLBACK = 'Georgia, serif';
  const MIN_SIZE = 2.8;   // cqh: abaixo disto o texto já não se lê na igreja

  function build(stage) {
    stage.classList.add('qws-stage');
    stage.innerHTML = '';
    const make = (cls) => { const node = document.createElement('div'); node.className = cls; return node; };
    const bg = make('qws-bg');
    const dim = make('qws-dim');
    const box = make('qws-box');
    const text = make('qws-text');
    const ref = make('qws-ref');
    const part = make('qws-part');
    const black = make('qws-black');
    box.append(text, ref);
    stage.append(bg, dim, box, part, black);
    stage._qws = { bg, dim, box, text, ref, part };
    return stage._qws;
  }

  /** Diminui a letra até o texto caber no palco */
  function fit(stage, wanted) {
    const { box, text } = stage._qws;
    let size = wanted;
    stage.style.setProperty('--qws-size', `${size}cqh`);
    // Sem tamanho (janela ainda escondida): nada a ajustar
    if (!box.clientHeight) return;
    let guard = 60;
    while (guard > 0 && size > MIN_SIZE && (box.scrollHeight > box.clientHeight + 1 || text.scrollWidth > text.clientWidth + 1)) {
      size = Math.max(MIN_SIZE, size - 0.25);
      stage.style.setProperty('--qws-size', `${size}cqh`);
      guard -= 1;
    }
  }

  function applyStyle(stage, style = {}) {
    const parts = stage._qws;
    const background = style.background || { type: 'color', value: '#101418' };
    const css = background.type === 'image' && background.src
      ? `#000 url("${String(background.src).replace(/"/g, '%22')}") center / cover no-repeat`
      : (/^#[0-9a-f]{6}$/i.test(background.value || '') ? background.value : '#101418');
    if (parts.bgCss !== css) {
      // Fundo novo: o anterior fica por cima e desvanece (só onde há animação)
      if (parts.bgCss && stage._qwsAnimate) {
        const old = document.createElement('div');
        old.className = 'qws-bg-old';
        old.style.background = parts.bgCss;
        parts.bg.after(old);
        requestAnimationFrame(() => requestAnimationFrame(() => old.classList.add('gone')));
        setTimeout(() => old.remove(), 900);
      }
      parts.bg.style.background = css;
      parts.bgCss = css;
    }
    parts.dim.style.opacity = String(Math.min(0.9, Math.max(0, Number(style.dim ?? 0.45))));
    stage.style.setProperty('--qws-font', `"${String(style.font || 'Lora').replace(/"/g, '')}", ${FONT_FALLBACK}`);
    stage.style.color = /^#[0-9a-f]{6}$/i.test(style.color || '') ? style.color : '#ffffff';
    stage.classList.toggle('align-left', style.align === 'left');
    stage.classList.toggle('shadow', style.shadow !== false);
    stage.classList.toggle('ref-top', style.refPosition === 'top');
    stage.classList.toggle('ref-none', style.refPosition === 'none');
  }

  /** Mostra um diapositivo; animate: esbate o texto anterior */
  const FADE_OUT = 420;   // ms: igual à transição de .qws-box (--qws-fade)

  function render(stage, slide = {}, { animate = false } = {}) {
    const parts = stage._qws || build(stage);
    stage._qwsAnimate = animate;
    // Sem animação (pré-visualizações), sem transições: muda logo
    stage.style.setProperty('--qws-fade', animate ? `${FADE_OUT}ms` : '0s');
    applyStyle(stage, slide.style);
    stage.classList.toggle('blank', !!slide.blank);
    const hidden = !!slide.clear || !slide.text;
    const wasHidden = stage.classList.contains('clear');
    stage.classList.toggle('clear', hidden);
    const draw = () => {
      parts.text.textContent = slide.text || '';
      parts.ref.textContent = slide.reference || '';
      if (slide.version) {
        const version = document.createElement('span');
        version.className = 'qws-version';
        version.textContent = slide.version;
        parts.ref.appendChild(version);
      }
      parts.part.textContent = slide.part || '';
      fit(stage, Number(slide.style?.size) || 7);
    };
    const key = `${slide.reference}|${slide.text}`;
    clearTimeout(stage._qwsTimer);
    if (animate && !hidden && wasHidden) {
      // Entrada: o texto novo aparece a desvanecer (depois de "só fundo" ou ecrã vazio)
      parts.box.classList.add('fading');
      draw();
      requestAnimationFrame(() => requestAnimationFrame(() => parts.box.classList.remove('fading')));
    } else if (animate && !hidden && stage._qwsKey && stage._qwsKey !== key) {
      // Troca de versículo: o anterior sai a desvanecer e o novo entra
      parts.box.classList.add('fading');
      stage._qwsTimer = setTimeout(() => {
        draw();
        requestAnimationFrame(() => parts.box.classList.remove('fading'));
      }, FADE_OUT);
    } else if (animate && hidden) {
      // Saída: o texto desvanece (classe "clear") e só depois é trocado
      parts.box.classList.remove('fading');
      stage._qwsTimer = setTimeout(draw, FADE_OUT);
    } else {
      parts.box.classList.remove('fading');
      draw();
    }
    stage._qwsKey = key;
    stage._qwsSlide = slide;
  }

  /** Volta a ajustar a letra (ex.: a janela mudou de tamanho) */
  function refit(stage) {
    if (stage._qwsSlide) fit(stage, Number(stage._qwsSlide.style?.size) || 7);
  }

  window.QWStage = { render, refit };
})();
