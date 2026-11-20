// Ouvir um texto já desenhado (sermão, estudo, documento, lição): lê os blocos pela ordem,
// marca o que está a ser lido e mantém-no à vista.

import * as speech from '../core/speech';

const BLOCKS = 'h1, h2, h3, h4, p, li, td, th, pre';

/** Texto de um bloco para a voz: sem números de versículo, sem a sigla da versão entre parênteses */
export function blockText(node) {
  const copy = node.cloneNode(true);
  copy.querySelectorAll('sup, .no-speech').forEach((n) => n.remove());
  return speech.speakableRef(
    (copy.textContent || '')
      .replace(/\(\s*[A-Z][A-Z0-9-]{1,11}\s*\)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/** Itens de fala de um artigo: cada bloco de texto, dividido em frases */
export function articleItems(root) {
  const nodes = [...root.querySelectorAll(BLOCKS)].filter((node) => !node.querySelector(BLOCKS));
  const items = [];
  nodes.forEach((node) => {
    const text = blockText(node);
    // Títulos terminam com pausa
    const spoken = /^H[1-4]$/.test(node.tagName) && !/[.!?:]$/.test(text) ? `${text}.` : text;
    items.push(...speech.itemsFrom(spoken, { node }));
  });
  return items;
}

export function clearMarks(root) {
  root.querySelectorAll('.reading-block').forEach((n) => n.classList.remove('reading-block'));
}

/** Marca o bloco lido e rola até ele, se estiver fora da área visível */
export function markBlock(root, node) {
  clearMarks(root);
  if (!node?.isConnected) return;
  node.classList.add('reading-block');
  const scroller = node.closest('.page-body, .scroll, .sheet-body');
  if (!scroller) return;
  const box = node.getBoundingClientRect();
  const area = scroller.getBoundingClientRect();
  if (box.top < area.top + 10 || box.bottom > area.bottom - 100) node.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

/** Começa a ler o artigo (ou para, se já for este a ler) */
export function listenArticle(root, { owner, title, language = 'pt' }) {
  if (speech.isActive(owner)) { speech.stop(owner); return; }
  speech.play({
    owner,
    title,
    language,
    items: articleItems(root),
    onItem: (item) => markBlock(root, item.node),
    onEnd: () => clearMarks(root)
  });
}
