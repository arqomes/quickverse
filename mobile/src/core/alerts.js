// Alertas (❗): correção clara de entendimentos comuns / textos fora de contexto (www/data/alerts.json)

let promise = null;

function pickPt(field) {
  if (!field) return '';
  if (typeof field === 'string') return field;
  return field.pt || field.en || Object.values(field)[0] || '';
}

export function loadAlerts() {
  if (!promise) {
    promise = fetch('data/alerts.json')
      .then((r) => (r.ok ? r.json() : { signs: [] }))
      .then((data) => {
        const list = [];
        const byChapter = new Map();
        (data.signs || []).forEach((raw) => {
          if (!raw || !raw.book || !raw.chapter || !raw.verse) return;
          const item = {
            id: raw.id,
            book: raw.book,
            chapter: Number(raw.chapter),
            verse: Number(raw.verse),
            verseEnd: Number(raw.verseEnd || raw.verse),
            draft: raw.status !== 'reviewed',
            title: pickPt(raw.title),
            common: pickPt(raw.common),
            meaning: pickPt(raw.meaning),
            refs: Array.isArray(raw.refs) ? raw.refs : []
          };
          list.push(item);
          const key = `${item.book}:${item.chapter}`;
          if (!byChapter.has(key)) byChapter.set(key, []);
          byChapter.get(key).push(item);
        });
        byChapter.forEach((items) => items.sort((a, b) => a.verse - b.verse));
        return { list, byChapter };
      })
      .catch(() => ({ list: [], byChapter: new Map() }));
  }
  return promise;
}

/** Lista de alertas (❗) de um capítulo, ordenados pelo versículo */
export async function chapterAlerts(bookId, chapter) {
  const { byChapter } = await loadAlerts();
  return byChapter.get(`${bookId}:${Number(chapter)}`) || [];
}
