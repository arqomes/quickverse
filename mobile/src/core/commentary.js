// Comentários verso a verso (www/data/commentaries.json, vindo do desktop)

let promise = null;

export function loadCommentaries() {
  if (!promise) {
    promise = fetch('data/commentaries.json')
      .then((r) => (r.ok ? r.json() : { commentaries: [] }))
      .then((data) => {
        const byBook = new Map();
        (data.commentaries || []).forEach((c) => byBook.set(c.book, c));
        return { list: data.commentaries || [], byBook, version: data.version || '' };
      })
      .catch(() => ({ list: [], byBook: new Map(), version: '' }));
  }
  return promise;
}

/** { source, verses: { "1": "texto" } } do capítulo, ou null */
export async function chapterCommentary(bookId, chapter) {
  const { byBook } = await loadCommentaries();
  return byBook.get(bookId)?.chapters?.[String(chapter)] || null;
}

export async function hasCommentary(bookId) {
  const { byBook } = await loadCommentaries();
  return byBook.has(bookId);
}
