// src/shared/utils/pdf-blocks.js - Do texto de um PDF (pdf.js) a parágrafos e títulos
//
// Partilhado pelo QuickWord do desktop (importar PDF) e pelo leitor de documentos do celular.
// pageLines(items) recebe os itens de page.getTextContent(); linesToBlocks(pages) junta as
// linhas de todas as páginas em blocos { type: 'h' ou 'p', text, page } (page conta a partir de 1),
// sem cabeçalhos/rodapés repetidos nem números de página.

const median = (values) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

/** Linhas de uma página: { text, y, size } (y cresce para cima, como no PDF) */
function pageLines(items) {
  const lines = [];
  let current = null;
  items.forEach((item) => {
    if (typeof item.str !== 'string') return;
    const y = item.transform ? item.transform[5] : 0;
    const size = Math.abs(item.height || (item.transform ? item.transform[3] : 0)) || 0;
    // Nova linha quando a posição vertical muda (ou o pdf.js a marca como fim de linha)
    if (!current || Math.abs(y - current.y) > Math.max(2, size * 0.5)) {
      current = { text: '', y, size: 0 };
      lines.push(current);
    }
    // U+00AD: tracinho desenhado no PDF (ver pdf-worker-patch.js)
    current.text += item.str.replace(/­/g, '-');
    current.size = Math.max(current.size, size);
    if (item.hasEOL) current = null;
  });
  return lines
    .map((line) => ({ ...line, text: line.text.replace(/\s+/g, ' ').trim() }))
    .filter((line) => line.text);
}

/** Junta as linhas em parágrafos e títulos */
function linesToBlocks(pages) {
  const all = pages.flat();
  const bodySize = median(all.map((l) => l.size).filter(Boolean)) || 10;
  const gaps = [];
  pages.forEach((lines) => {
    for (let i = 1; i < lines.length; i += 1) {
      const gap = lines[i - 1].y - lines[i].y;
      if (gap > 0 && gap < bodySize * 4) gaps.push(gap);
    }
  });
  const lineGap = median(gaps) || bodySize * 1.2;

  // Cabeçalhos/rodapés repetidos e números de página: linhas iguais em muitas páginas
  const counts = new Map();
  pages.forEach((lines) => {
    new Set([...lines.slice(0, 2), ...lines.slice(-2)].map((l) => l.text)).forEach((text) => counts.set(text, (counts.get(text) || 0) + 1));
  });
  const repeated = (text) => pages.length >= 4 && (counts.get(text) || 0) >= Math.max(3, pages.length * 0.5);

  const blocks = [];
  let para = null;
  const close = () => { if (para) { blocks.push(para); para = null; } };

  pages.forEach((lines, pageIndex) => {
    const page = pageIndex + 1;
    lines.forEach((line, index) => {
      const edge = index < 2 || index >= lines.length - 2;
      if (edge && (/^\d{1,4}$/.test(line.text) || repeated(line.text))) return;
      const heading = line.size > bodySize * 1.25 && line.text.length < 160;
      const prev = lines[index - 1];
      const gap = prev ? prev.y - line.y : Infinity;
      if (heading) {
        // Títulos seguidos (em duas linhas) ficam juntos
        if (para && para.type === 'h' && gap < line.size * 2) { para.text += ` ${line.text}`; return; }
        close();
        para = { type: 'h', text: line.text, page };
        return;
      }
      const newParagraph = !para || para.type === 'h' || gap > lineGap * 1.45 || gap < 0;
      if (newParagraph) {
        // Mudança de página a meio de uma frase: continua o mesmo parágrafo
        const continues = para && para.type === 'p' && gap < 0 && !/[.!?:"”»)]$/.test(para.text);
        if (!continues) { close(); para = { type: 'p', text: line.text, page }; return; }
      }
      // Palavra partida com hífen (ou o hífen tipográfico U+2010) no fim da linha
      if (/[A-Za-zÀ-ÿ][-‐]$/.test(para.text) && /^[a-zà-ÿ]/.test(line.text)) para.text = para.text.slice(0, -1) + line.text;
      else para.text += ` ${line.text}`;
    });
  });
  close();
  return blocks;
}

module.exports = { pageLines, linesToBlocks };
