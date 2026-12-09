// Comentários (www/data/commentaries.json, vindo do desktop):
// comentários verso a verso (Daniel, Apocalipse) + Comentário Positivo (Acervo Prof. Azenilto G. Brito)

let promise = null;

export function loadCommentaries() {
  if (!promise) {
    promise = fetch('data/commentaries.json')
      .then((r) => (r.ok ? r.json() : { commentaries: [], positive: null }))
      .then((data) => {
        const byBook = new Map();
        (data.commentaries || []).forEach((c) => byBook.set(c.book, c));

        const pos = data.positive || {};
        const studiesMap = pos.studies || {};
        const studies = Object.values(studiesMap);
        const byStudyId = new Map(studies.map((s) => [s.id, s]));
        const positiveByChapter = new Map();
        const credit = pos.credit || '';

        (pos.entries || []).forEach((entry) => {
          const study = byStudyId.get(entry.studyId);
          if (!study || !entry.book || !entry.chapter || !entry.verse) return;
          const item = {
            id: entry.id,
            studyId: study.id,
            code: study.code || '',
            part: study.part || 0,
            partTitle: study.partTitle || '',
            passage: study.passage || '',
            book: entry.book,
            chapter: Number(entry.chapter),
            verse: Number(entry.verse),
            verseEnd: Number(entry.verseEnd || entry.verse),
            title: study.title || '',
            sections: study.sections || [],
            refs: Array.isArray(entry.refs) ? entry.refs : [],
            credit
          };
          const key = `${item.book}:${item.chapter}`;
          if (!positiveByChapter.has(key)) positiveByChapter.set(key, []);
          positiveByChapter.get(key).push(item);
        });
        positiveByChapter.forEach((list) => list.sort((a, b) => a.verse - b.verse));

        return {
          list: data.commentaries || [],
          byBook,
          positive: { title: pos.title || '', credit, studies, byStudyId, byChapter: positiveByChapter },
          version: data.version || ''
        };
      })
      .catch(() => ({
        list: [],
        byBook: new Map(),
        positive: { title: '', credit: '', studies: [], byStudyId: new Map(), byChapter: new Map() },
        version: ''
      }));
  }
  return promise;
}

/** { source, verses: { "1": "texto" }, positive: [...] } do capítulo, ou null */
export async function chapterCommentary(bookId, chapter) {
  const { byBook, positive } = await loadCommentaries();
  const base = byBook.get(bookId)?.chapters?.[String(chapter)] || null;
  const posList = positive.byChapter.get(`${bookId}:${Number(chapter)}`) || [];
  if (!base && !posList.length) return null;
  return {
    source: base?.source || '',
    verses: base?.verses || {},
    positive: posList
  };
}

export async function hasCommentary(bookId) {
  const { byBook } = await loadCommentaries();
  return byBook.has(bookId);
}
