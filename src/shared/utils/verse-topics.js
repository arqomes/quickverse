// src/shared/utils/verse-topics.js - Assuntos dos versículos (temas gerais e crenças adventistas)
//
// Lê a classificação de shared/data/verse-topics.json (gerada por scripts/build-verse-topics.js)
// e responde: que assuntos tem um versículo, que versículos tem um assunto e de que cor se
// marca cada assunto (a sugerida ou a que o utilizador escolheu).
//
// Usado pelo QuickWord do desktop (processo principal) e pelo app Android (esbuild).

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.QWVerseTopics = api;
})(typeof window !== 'undefined' ? window : null, () => {
  // As 6 primeiras são as cores de sempre; as outras 6 vieram com os assuntos
  const HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'pink', 'orange', 'purple', 'red', 'teal', 'lime', 'brown', 'indigo', 'gray'];

  /** "16-18,20" -> [16, 17, 18, 20] */
  function expand(text) {
    const out = [];
    String(text || '').split(',').forEach((piece) => {
      const [a, b] = piece.split('-').map(Number);
      if (!a) return;
      for (let verse = a; verse <= (b || a); verse += 1) out.push(verse);
    });
    return out;
  }

  /** [16,17,18,20] -> [[16,18],[20,20]] */
  function ranges(verses) {
    const out = [];
    [...verses].sort((a, b) => a - b).forEach((verse) => {
      const last = out[out.length - 1];
      if (last && verse === last[1] + 1) last[1] = verse;
      else out.push([verse, verse]);
    });
    return out;
  }

  function create(data) {
    const topics = (data?.topics || []).map(({ verses, ...meta }) => meta);
    const byId = new Map((data?.topics || []).map((topic) => [topic.id, topic]));
    // "livro|capítulo" -> { versículo: [assuntos] }, montado na primeira consulta
    let byChapter = null;

    function index() {
      if (byChapter) return byChapter;
      byChapter = new Map();
      (data?.topics || []).forEach((topic) => {
        Object.entries(topic.verses || {}).forEach(([bookId, chapters]) => {
          Object.entries(chapters).forEach(([chapter, text]) => {
            const key = `${bookId}|${chapter}`;
            if (!byChapter.has(key)) byChapter.set(key, {});
            const map = byChapter.get(key);
            expand(text).forEach((verse) => { (map[verse] = map[verse] || []).push(topic.id); });
          });
        });
      });
      return byChapter;
    }

    /** { versículo: [ids dos assuntos] } de um capítulo */
    const ofChapter = (bookId, chapter) => index().get(`${bookId}|${Number(chapter)}`) || {};

    /** Assuntos de um versículo */
    const ofVerse = (bookId, chapter, verse) => ofChapter(bookId, chapter)[Number(verse)] || [];

    /** Passagens de um assunto, na ordem da Bíblia: [{ bookId, chapter, from, to }] */
    function passages(id) {
      const topic = byId.get(id);
      const out = [];
      Object.entries(topic?.verses || {}).forEach(([bookId, chapters]) => {
        Object.entries(chapters).forEach(([chapter, text]) => {
          ranges(expand(text)).forEach(([from, to]) => out.push({ bookId, chapter: Number(chapter), from, to }));
        });
      });
      return out;
    }

    /** Cor de um assunto: a escolhida pelo utilizador (overrides) ou a sugerida */
    function colorOf(id, overrides) {
      const chosen = overrides?.[id];
      if (HIGHLIGHT_COLORS.includes(chosen)) return chosen;
      return byId.get(id)?.color || null;
    }

    /** Só as escolhas válidas de { assunto: cor } (para gravar nas definições) */
    function cleanColors(input) {
      const out = {};
      Object.entries(input && typeof input === 'object' ? input : {}).forEach(([id, color]) => {
        if (byId.has(id) && HIGHLIGHT_COLORS.includes(color) && color !== byId.get(id).color) out[id] = color;
      });
      return out;
    }

    return {
      topics,
      groups: data?.groups || [],
      sections: data?.sections || [],
      has: (id) => byId.has(id),
      get: (id) => topics.find((topic) => topic.id === id) || null,
      ofChapter, ofVerse, passages, colorOf, cleanColors
    };
  }

  return { HIGHLIGHT_COLORS, create, expand, ranges };
});
