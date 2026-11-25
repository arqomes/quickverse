// src/modules/quickword/quickword-icons.js - Ícones de linha do QuickWord
//
// O mesmo estilo do estudo de interface (estudos-ui/quickword-estudo.html): traço de 1,7,
// pontas arredondadas, sem preenchimento. Os ícones são injetados uma vez como <symbol> e
// usados com <use>. Em HTML: <span data-icon="book"></span>; em JS: QWIcons.svg('book').
// Carregado antes de todos os outros scripts do QuickWord.
(() => {
  const PATHS = {
    book: 'M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1m0-14c3-2 6-2 9-1v14c-3-1-6-1-9 1m0-14v14',
    layers: 'm12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5',
    search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 4 4',
    library: 'M4 5h4v14H4zM9 5h4v14H9zM15 6l3-1 3 13-3 1z',
    screen: 'M3 4h18v12H3zM8 20h8m-4-4v4',
    church:'M12 2v4m-2-2h4M5 21V11l7-5 7 5v10M3 21h18m-11 0v-4a2 2 0 0 1 4 0v4',
    edit: 'm4 20 4-.8L19 8l-3-3L5 16l-1 4Zm10-13 3 3',
    share: 'M12 16V3m-5 5 5-5 5 5M5 14v6h14v-6',
    copy: 'M10 8h9v12h-9a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Zm6 0V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2',
    bookmark: 'M6 4h12v16l-6-4-6 4z',
    sound: 'M4 10v4h4l5 4V6l-5 4H4Zm12-1a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12',
    link: 'm10 13 4-4m-6 7H7a4 4 0 0 1 0-8h3m4 0h3a4 4 0 0 1 0 8h-3',
    list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
    alert: 'M12 4 2.8 19.5h18.4L12 4Zm0 6v4.5m0 2.5v.01',
    tip: 'M9 18h6m-5 3h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3Z',
    folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z',
    mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm-7 9a7 7 0 0 0 14 0m-7 7v3',
    languages: 'M4 5h8M8 3v2m2.5 0C9.6 9 7.5 11.6 5 13m2-4c1 2 2.7 3.4 4.5 4M13 21l4-10 4 10m-6.6-3h5.2',
    calendar: 'M5 5h14v15H5zM5 10h14M9 3v4m6-4v4',
    image: 'M4 5h16v14H4zm0 11 5-5 4 4 3-3 4 4M15.5 9h.01',
    download: 'M12 4v11m-5-5 5 5 5-5M5 20h14',
    upload: 'M12 15V4M7 9l5-5 5 5M5 20h14',
    trash: 'M4 7h16m-10 4v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3',
    close: 'M6 6l12 12M18 6 6 18',
    check: 'm5 12.5 4.5 4.5L19 7.5',
    plus: 'M12 5v14M5 12h14',
    mail: 'M4 6h16v12H4zm0 1 8 6 8-6',
    message: 'M20.5 11.5a8.5 8.5 0 0 1-12.4 7.6L3.5 20.5l1.4-4.4A8.5 8.5 0 1 1 20.5 11.5Z',
    camera: 'M4 8h3l2-3h6l2 3h3v11H4zm8 9a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
    facebook: 'M15 3h-2.5A3.5 3.5 0 0 0 9 6.5V10H6.5v3.5H9V21h3.5v-7.5H15l.5-3.5h-3V7a1 1 0 0 1 1-1H15Z',
    xlogo: 'M4 4l16 16m0-16L4 20',
    play: 'M7 5v14l11-7Z',
    pause: 'M8 5v14m8-14v14',
    stop: 'M6.5 6.5h11v11h-11z',
    skipBack: 'M18 6v12L9.5 12Zm-12 0v12',
    skipForward: 'M6 6v12l8.5-6Zm12 0v12',
    file: 'M6 3h8l4 4v14H6zm8 0v4h4',
    fileText: 'M6 3h8l4 4v14H6zm8 0v4h4M9 12h6m-6 4h6',
    target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-5a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0-4h.01',
    flag: 'M5 21V4m0 0h11l-2 4 2 4H5',
    pin: 'M12 16v6M8 3h8l-1 6 3 4H6l3-4z',
    door: 'M10 17l5-5-5-5m5 5H3m10-9h6v18h-6',
    sliders: 'M4 6h9m4 0h3M4 12h3m4 0h9M4 18h11m4 0h1M15 4v4M9 10v4m8 2v4',
    cross: 'M12 3v18M7 8.5h10',
    feather: 'M20 4c-8 0-14 6-14 14v2h2c8 0 14-6 14-14V4ZM4 20 14 10',
    music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
    eraser: 'M8 20h12M4 15.5 13.5 6l4.5 4.5-8.5 9.5H7.5Z',
    highlighter: 'm9 11-5 5v4h4l5-5m-4-4 6-6 4 4-6 6m-4-4 4 4',
    undo: 'M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
    redo: 'm15 14 5-5-5-5m5 5H9a5 5 0 0 0 0 10h3',
    alignLeft: 'M4 6h16M4 10h10M4 14h16M4 18h10',
    alignCenter: 'M4 6h16M7 10h10M4 14h16M7 18h10',
    alignRight: 'M4 6h16M10 10h10M4 14h16M10 18h10',
    justify: 'M4 6h16M4 10h16M4 14h16M4 18h16',
    bullets: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
    numbers: 'M10 6h10m-10 6h10m-10 6h10M4 4v4M3 17.5h3l-3 3h3',
    indent: 'M4 6h16m-10 6h10M4 18h16M4 9l3 3-3 3',
    outdent: 'M4 6h16m-10 6h10M4 18h16M7 9l-3 3 3 3',
    rule: 'M4 12h16',
    print: 'M7 9V4h10v5M7 17H4v-7h16v7h-3M7 14h10v6H7z',
    swap: 'M7 4 3 8l4 4M3 8h18M17 12l4 4-4 4M21 16H3',
    replace: 'M4 7h9a4 4 0 0 1 0 8H9m3-3-3 3 3 3M4 4v6m16 4v6',
    chevronLeft: 'm15 18-6-6 6-6',
    chevronRight: 'm9 18 6-6-6-6',
    external: 'M14 4h6v6m0-6-9 9M18 14v6H4V6h6',
    sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z',
    heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z',
    star: 'm12 3.5 2.6 5.3 5.9.9-4.3 4.2 1 5.8L12 16.9l-5.2 2.8 1-5.8-4.3-4.2 5.9-.9Z',
    marker: 'm15 4 5 5-9 9H6v-5Zm-2 2 5 5M4 21h8',
    settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z',
    globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9Z'
  };

  // Marcas do fim do versículo (dica, comentário e alerta): desenhos próprios, com a caixa
  // e o preenchimento de cada um. A cor vem do botão (currentColor).
  const SHAPES = {
    signTip: {
      viewBox: '11 11 18 18',
      body: '<g fill="currentColor" stroke="none">'
        + '<path d="M21.8,26.5h-3.5c-0.8,0-1.4-0.6-1.4-1.4c0-1.7-0.5-3.2-1.4-4.3c-1-1.3-1.4-2.9-1.2-4.5c0.4-2.5,2.5-4.5,5-4.8c3.5-0.4,6.4,2.3,6.4,5.7c0,1.2-0.4,2.4-1.1,3.4c-1,1.3-1.5,2.8-1.5,4.2v0.3C23.1,25.9,22.5,26.5,21.8,26.5z M20,12.5c-0.2,0-0.4,0-0.6,0c-2.1,0.2-3.8,1.9-4.1,4c-0.2,1.4,0.1,2.7,1,3.7c1,1.3,1.6,3,1.6,4.9c0,0.3,0.2,0.4,0.4,0.4h3.5c0.2,0,0.4-0.2,0.4-0.4v-0.3c0-1.6,0.6-3.3,1.7-4.8c0.6-0.8,0.9-1.8,0.9-2.8C24.8,14.6,22.6,12.5,20,12.5z"/>'
        + '<path d="M22.4,25.7c0.1,0.1,0.1,0.3,0,0.5l-1,2c-0.1,0.2-0.3,0.3-0.4,0.3h-2c-0.2,0-0.4-0.1-0.4-0.3l-1-2c-0.1-0.2-0.1-0.3,0-0.5H22.4z M19.3,27.5h1.4l0.5-1h-2.4L19.3,27.5z"/>'
        + '<rect x="17" y="22" width="6.1" height="1"/></g>'
    },
    signComment: {
      viewBox: '0 0 121.86 122.88',
      body: '<path fill="currentColor" stroke="none" d="M30.28,110.09,49.37,91.78A3.84,3.84,0,0,1,52,90.72h60a2.15,2.15,0,0,0,2.16-2.16V9.82a2.16,2.16,0,0,0-.64-1.52A2.19,2.19,0,0,0,112,7.66H9.82A2.24,2.24,0,0,0,7.65,9.82V88.55a2.19,2.19,0,0,0,2.17,2.16H26.46a3.83,3.83,0,0,1,3.82,3.83v15.55ZM28.45,63.56a3.83,3.83,0,1,1,0-7.66h53a3.83,3.83,0,0,1,0,7.66Zm0-24.86a3.83,3.83,0,1,1,0-7.65h65a3.83,3.83,0,0,1,0,7.65ZM53.54,98.36,29.27,121.64a3.82,3.82,0,0,1-6.64-2.59V98.36H9.82A9.87,9.87,0,0,1,0,88.55V9.82A9.9,9.9,0,0,1,9.82,0H112a9.87,9.87,0,0,1,9.82,9.82V88.55A9.85,9.85,0,0,1,112,98.36Z"/>'
    },
    signAlert: {
      viewBox: '0 0 24 24',
      body: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">'
        + '<circle cx="12" cy="12" r="9.44" stroke-width="1.1"/>'
        + '<path d="M12 6.9v6.7" stroke-width="1.5"/><path d="M12 16.9v.01" stroke-width="1.8"/></g>'
    }
  };

  const NS = 'http://www.w3.org/2000/svg';

  function injectSprite() {
    if (document.getElementById('qw-icon-sprite')) return;
    const sprite = document.createElementNS(NS, 'svg');
    sprite.setAttribute('id', 'qw-icon-sprite');
    sprite.setAttribute('aria-hidden', 'true');
    sprite.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    Object.entries(PATHS).forEach(([name, d]) => {
      const symbol = document.createElementNS(NS, 'symbol');
      symbol.setAttribute('id', `i-${name}`);
      symbol.setAttribute('viewBox', '0 0 24 24');
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d);
      symbol.appendChild(path);
      sprite.appendChild(symbol);
    });
    Object.entries(SHAPES).forEach(([name, shape]) => {
      const symbol = document.createElementNS(NS, 'symbol');
      symbol.setAttribute('id', `i-${name}`);
      symbol.setAttribute('viewBox', shape.viewBox);
      symbol.innerHTML = shape.body;
      sprite.appendChild(symbol);
    });
    document.body.prepend(sprite);
  }

  /** <svg class="qi"><use href="#i-name"/></svg> */
  function svg(name, extraClass = '') {
    const node = document.createElementNS(NS, 'svg');
    node.setAttribute('class', `qi qi-${name}${extraClass ? ` ${extraClass}` : ''}`);
    node.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(NS, 'use');
    use.setAttribute('href', `#i-${PATHS[name] || SHAPES[name] ? name : 'sparkle'}`);
    node.appendChild(use);
    return node;
  }

  /** Substitui os <... data-icon="nome"> do HTML estático pelo ícone (fica antes do texto) */
  function hydrate(root = document) {
    root.querySelectorAll('[data-icon]:not([data-icon-done])').forEach((node) => {
      node.prepend(svg(node.dataset.icon));
      node.setAttribute('data-icon-done', '');
    });
  }

  function init() {
    injectSprite();
    hydrate();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.QWIcons = { svg, hydrate, names: Object.keys(PATHS) };
})();
