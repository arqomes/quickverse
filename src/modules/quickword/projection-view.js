// src/modules/quickword/projection-view.js - Janela de projeção (ecrã inteiro)
(() => {
  const stage = document.getElementById('stage');
  const cache = new Map();   // id do fundo -> data: URL

  async function resolveBackground(style) {
    const bg = style?.background;
    if (!bg || bg.type !== 'image' || !bg.id) return style;
    if (!cache.has(bg.id)) cache.set(bg.id, await window.proj.background(bg.id));
    return { ...style, background: { type: 'image', src: cache.get(bg.id) } };
  }

  let latest = 0;
  window.proj.onSlide(async (slide) => {
    const ticket = ++latest;
    const style = await resolveBackground(slide.style || {});
    if (ticket !== latest) return;   // chegou outro entretanto
    window.QWStage.render(stage, { ...slide, style }, { animate: true });
  });

  window.addEventListener('resize', () => window.QWStage.refit(stage));
  // Com um só monitor a projeção cobre tudo: Esc ou duplo clique fecham-na
  window.addEventListener('keydown', (event) => { if (event.key === 'Escape') window.proj.close(); });
  window.addEventListener('dblclick', () => window.proj.close());
  // Projeção por cima do QuickWord (um só monitor ou ecrã errado): aviso de como sair,
  // ao abrir e sempre que o rato se mexe. Num ecrã à parte nunca aparece.
  const hintBox = document.getElementById('exit-hint');
  let hintText = null;
  let hintTimer = null;
  function showHint(ms) {
    if (!hintText) return;
    hintBox.textContent = hintText;
    document.body.classList.add('hinting');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => document.body.classList.remove('hinting'), ms);
  }
  window.proj.onHint((text) => {
    hintText = text || null;
    if (hintText) showHint(8000);
    else { clearTimeout(hintTimer); document.body.classList.remove('hinting'); }
  });
  window.addEventListener('mousemove', () => showHint(3000));
  // Ecrã preto até chegar o primeiro diapositivo
  window.QWStage.render(stage, { blank: true });
  window.proj.ready();
})();
