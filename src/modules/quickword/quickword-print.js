// src/modules/quickword/quickword-print.js - Estilo comum dos PDFs de sermões e estudos
//
// Carregado antes dos módulos que exportam PDF. Dá:
//   QWPrint.css({ accent, size })  -> folha de estilo de impressão (A4 ou A5)
//   QWPrint.pickSize(anchor, t)    -> pergunta o tamanho da folha (Promise 'A4' | 'A5' | null)
//
// Os blocos correm seguidos, sem saltos de página entre eles: só se evita
// deixar um título sozinho no fundo da página ou partir a referência do texto.
(() => {
  const SIZES = ['A4', 'A5'];
  const STORE_KEY = 'qw.pdfPageSize';

  function lastSize() {
    try {
      const value = localStorage.getItem(STORE_KEY);
      return SIZES.includes(value) ? value : 'A4';
    } catch (error) {
      return 'A4';
    }
  }

  function rememberSize(size) {
    try { localStorage.setItem(STORE_KEY, size); } catch (error) { /* sem armazenamento */ }
  }

  function css({ accent = '#e07b39', size = 'A4' } = {}) {
    const a5 = size === 'A5';
    return `
      :root {
        --accent: ${accent};
        --accent-ink: color-mix(in srgb, ${accent} 62%, #000);
        --tint: color-mix(in srgb, ${accent} 10%, #fff);
        --tint-strong: color-mix(in srgb, ${accent} 20%, #fff);
        --line: color-mix(in srgb, ${accent} 30%, #fff);
      }
      @page { size: ${a5 ? 'A5' : 'A4'}; }
      html { font-size: ${a5 ? '10.5pt' : '12pt'}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      body { font-family: Georgia, "Times New Roman", serif; color: #1d1d1f; background: #fff; margin: 0; line-height: 1.55; font-size: 1rem; }
      @media screen { body { padding: 28px 36px; max-width: ${a5 ? '560px' : '760px'}; margin: 0 auto; } }
      p { margin: 0 0 .7em; orphans: 3; widows: 3; }

      /* Título do documento */
      h1 { font-size: 1.9rem; line-height: 1.2; margin: 0 0 .35em; padding-bottom: .3em; color: var(--accent-ink); border-bottom: 3px solid var(--accent); }
      .meta, .count { color: #555; font-size: .85rem; margin: 0 0 1.1em; }

      /* Títulos dos blocos: faixa com cor */
      h2, h3 { break-after: avoid; page-break-after: avoid; break-inside: avoid; }
      h2 { font-size: 1.16rem; line-height: 1.3; margin: 1.3em 0 .55em; padding: .38em .75em; color: var(--accent-ink); background: var(--tint-strong); border-left: 5px solid var(--accent); border-radius: 0 5px 5px 0; }
      h3 { font-size: 1.05rem; margin: 1.1em 0 .45em; padding-bottom: .15em; color: var(--accent-ink); border-bottom: 1.5px solid var(--line); }

      /* Textos bíblicos: caixa destacada */
      blockquote { margin: .55em 0 .95em; padding: .6em .95em .5em; background: var(--tint); border: 1px solid var(--line); border-left: 5px solid var(--accent); border-radius: 0 6px 6px 0; font-size: .97rem; font-style: italic; }
      /* referência: .ref (sermões, estudos) ou 1.º parágrafo com <b> (versículo inserido no editor) */
      blockquote .ref, blockquote > p:first-child:has(> b:first-child) { font-family: "Segoe UI", Arial, sans-serif; font-style: normal; font-size: .8rem; color: #777; margin: 0 0 .3em; break-after: avoid; page-break-after: avoid; }
      blockquote .ref { font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: var(--accent-ink); }
      blockquote > p:first-child > b:first-child { font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: var(--accent-ink); }
      blockquote .ref span { font-weight: 400; text-transform: none; letter-spacing: 0; color: #777; }
      blockquote p:last-child { margin-bottom: 0; }
      sup { color: var(--accent-ink); font-weight: 700; font-style: normal; font-size: .62em; margin-right: 2px; }

      .note { margin: .3em 0 .8em 1.1em; padding-left: .7em; border-left: 2px dotted var(--line); font-style: italic; color: #333; }
      .ref-missing { color: #b00; font-style: italic; }
      ul, ol { margin: 0 0 .7em; padding-left: 1.4em; } li { margin-bottom: .25em; }
      hr { border: 0; border-top: 1px solid var(--line); margin: 1.2em 0; }
    `;
  }

  /** Menu pequeno junto ao botão para escolher A4 ou A5 */
  function pickSize(anchor, t) {
    return new Promise((resolve) => {
      document.querySelector('.pdf-size-popup')?.remove();
      const popup = document.createElement('div');
      popup.className = 'paper-popup pdf-size-popup';
      const title = document.createElement('div');
      title.className = 'paper-popup-title';
      title.textContent = t('qw.pdf.sizeTitle');
      popup.appendChild(title);

      let done = false;
      const finish = (value) => {
        if (done) return;
        done = true;
        popup.remove();
        document.removeEventListener('mousedown', outside, true);
        document.removeEventListener('keydown', onKey, true);
        if (value) rememberSize(value);
        resolve(value);
      };
      const outside = (event) => { if (!popup.contains(event.target)) finish(null); };
      const onKey = (event) => { if (event.key === 'Escape') { event.preventDefault(); finish(null); } };

      const preferred = lastSize();
      const options = document.createElement('div');
      options.className = 'pdf-size-options';
      SIZES.forEach((size) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `pdf-size-option${size === preferred ? ' active' : ''}`;
        const sheet = document.createElement('span');
        sheet.className = `pdf-size-sheet ${size.toLowerCase()}`;
        sheet.textContent = size;
        const label = document.createElement('span');
        label.className = 'pdf-size-label';
        const name = document.createElement('strong');
        name.textContent = size;
        const hint = document.createElement('small');
        hint.textContent = t(`qw.pdf.${size.toLowerCase()}`);
        label.append(name, hint);
        button.append(sheet, label);
        button.addEventListener('click', () => finish(size));
        options.appendChild(button);
      });
      popup.appendChild(options);
      document.body.appendChild(popup);

      const box = anchor?.getBoundingClientRect?.() || { bottom: 80, right: window.innerWidth - 20 };
      const top = box.bottom + popup.offsetHeight + 12 > window.innerHeight ? Math.max(8, box.top - popup.offsetHeight - 6) : box.bottom + 6;
      popup.style.top = `${top}px`;
      popup.style.left = `${Math.max(8, Math.min(window.innerWidth - popup.offsetWidth - 8, box.right - popup.offsetWidth))}px`;
      popup.querySelector('.pdf-size-option.active')?.focus();
      setTimeout(() => {
        document.addEventListener('mousedown', outside, true);
        document.addEventListener('keydown', onKey, true);
      }, 0);
    });
  }

  window.QWPrint = { css, pickSize, lastSize, SIZES };
})();
