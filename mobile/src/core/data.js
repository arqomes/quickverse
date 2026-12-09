// Dados do utilizador: configurações, histórico, favoritos, destaques,
// sermões, estudos (temas) e documentos.
// Sermões, estudos e documentos têm os mesmos campos do QuickWord do desktop
// (sermon-store.js, theme-store.js, document-store.js), para o .qwshare funcionar nos dois.

import * as storage from './storage';
import { getVersion, BIBLE_VERSIONS } from './bible';
import SermonRefs from '../../../src/shared/utils/sermon-refs';
import VerseTopics from '../../../src/shared/utils/verse-topics';
import UserXrefs from '../../../src/shared/utils/user-xrefs';
import TOPIC_DATA from '../../../src/shared/data/verse-topics.json';
import { BOOKS, parse as parseRef } from './refs';

export const BLOCK_TYPES = ['intro', 'point', 'text', 'illustration', 'application', 'conclusion', 'note'];
export const THEME_COLORS = ['orange', 'blue', 'green', 'purple', 'red', 'teal', 'yellow', 'gray'];
export const HIGHLIGHT_COLORS = VerseTopics.HIGHLIGHT_COLORS;
// Assuntos dos versículos (temas gerais e as 28 crenças): a mesma classificação do desktop
export const topics = VerseTopics.create(TOPIC_DATA);

const DEFAULT_SETTINGS = {
  version: 'KJA',
  theme: 'auto',            // auto | light | sepia | dark
  fontSize: 19,
  flow: false,              // texto corrido em vez de um versículo por linha
  alerts: true,             // alertas (❗) de textos polêmicos ou mal compreendidos
  compare: ['KJA', 'NBV', 'ALM1911', 'BLP', 'KJV', 'BSB'],
  last: { bookId: 'joao', chapter: 1 },
  scrollY: 0
};

const FILES = ['settings', 'history', 'favorites', 'highlights', 'userXrefs', 'sermons', 'themes', 'documents', 'plans'];

export const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : ((r & 0x3) | 0x8)).toString(16);
  }));

const now = () => new Date().toISOString();
const str = (value, max = 100000) => (typeof value === 'string' ? value : value == null ? '' : String(value)).slice(0, max);
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export async function init() {
  await storage.init();
  await Promise.all([
    storage.load('settings', {}),
    storage.load('history', []),
    storage.load('favorites', []),
    storage.load('highlights', {}),
    storage.load('userXrefs', {}),
    storage.load('sermons', []),
    storage.load('themes', []),
    storage.load('documents', []),
    storage.load('plans', [])
  ]);
  const settings = { ...DEFAULT_SETTINGS, ...storage.get('settings') };
  if (!getVersion(settings.version)) settings.version = DEFAULT_SETTINGS.version;
  settings.compare = (Array.isArray(settings.compare) ? settings.compare : []).filter((id) => getVersion(id));
  storage.save('settings', settings, 0);
}

export const flush = () => storage.flush();

// ---------- configurações ----------

export const settings = () => storage.get('settings');
export function setSettings(partial) {
  storage.save('settings', { ...settings(), ...partial });
}

// ---------- histórico ----------

export const history = () => storage.get('history');
export function addHistory(entry) {
  const list = history().filter((item) => !(item.bookId === entry.bookId && item.chapter === entry.chapter));
  list.unshift({ ...entry, at: now() });
  storage.save('history', list.slice(0, 150));
}
export function clearHistory() {
  storage.save('history', []);
}

// ---------- favoritos ----------

export const favorites = () => storage.get('favorites');
export function findFavorite(ref) {
  return favorites().find((item) => item.ref === ref) || null;
}
export function toggleFavorite(entry) {
  const list = favorites();
  const existing = list.findIndex((item) => item.ref === entry.ref);
  if (existing >= 0) {
    list.splice(existing, 1);
    storage.save('favorites', list);
    return false;
  }
  list.unshift({ id: uuid(), ...entry, at: now() });
  storage.save('favorites', list);
  return true;
}
export function removeFavorite(id) {
  storage.save('favorites', favorites().filter((item) => item.id !== id));
}

// ---------- cores dos assuntos (settings.topicColors: só as que o utilizador trocou) ----------

export const topicColor = (id) => topics.colorOf(id, storage.get('settings').topicColors);
export function setTopicColor(id, color) {
  setSettings({ topicColors: topics.cleanColors({ ...(storage.get('settings').topicColors || {}), [id]: color }) });
}
export const resetTopicColors = () => setSettings({ topicColors: {} });
/** Cor de um destaque: a do assunto com que foi marcado (segue as trocas de cor) ou a escolhida */
export const markColor = (mark) => (mark.topic && topics.has(mark.topic) && topicColor(mark.topic)) || mark.color;

// ---------- destaques ("livro|capítulo|versículo" -> { color, topic?, at }, como no desktop) ----------

export const highlights = () => storage.get('highlights');
export function chapterHighlights(bookId, chapter) {
  const prefix = `${bookId}|${Number(chapter)}|`;
  const out = {};
  Object.entries(highlights()).forEach(([key, mark]) => {
    if (key.startsWith(prefix)) out[Number(key.slice(prefix.length))] = markColor(mark);
  });
  return out;
}
/** { versículo: assunto } dos versículos do capítulo destacados por assunto */
export function chapterHighlightTopics(bookId, chapter) {
  const prefix = `${bookId}|${Number(chapter)}|`;
  const out = {};
  Object.entries(highlights()).forEach(([key, mark]) => {
    if (key.startsWith(prefix) && mark.topic) out[Number(key.slice(prefix.length))] = mark.topic;
  });
  return out;
}
export function setHighlight(bookId, chapter, verses, color, topic = null) {
  const data = highlights();
  verses.forEach((verse) => {
    const key = `${bookId}|${Number(chapter)}|${Number(verse)}`;
    if (color && HIGHLIGHT_COLORS.includes(color)) data[key] = topic && topics.has(topic) ? { color, topic, at: now() } : { color, at: now() };
    else delete data[key];
  });
  storage.save('highlights', data);
}
// ---------- referências cruzadas do utilizador ----------
// Mesmo formato do QuickWord do desktop (src/shared/utils/user-xrefs.js)

export const userXrefs = () => storage.get('userXrefs');
/** { versículo: [passagens com user: true] } do capítulo */
export const chapterUserXrefs = (bookId, chapter) => UserXrefs.ofChapter(userXrefs(), bookId, chapter);
/** Acrescenta passagens já validadas ({ bookId, chapter, verse, endChapter, endVerse }); devolve quantas entraram */
export function addUserXrefs(bookId, chapter, verse, items) {
  const data = userXrefs();
  const added = UserXrefs.add(data, bookId, chapter, verse, items);
  if (added) storage.save('userXrefs', data);
  return added;
}
export function removeUserXref(bookId, chapter, verse, id) {
  const data = userXrefs();
  UserXrefs.remove(data, bookId, chapter, verse, id);
  storage.save('userXrefs', data);
}
export const parseUserXrefs = (text, parseOne) => UserXrefs.parseList(text, parseOne);
/** As do OpenBible sem as que o utilizador também acrescentou (aparecem só entre as dele) */
export const withoutOwnXrefs = (list, own) => UserXrefs.withoutOwn(list, own);

export function highlightList() {
  return Object.entries(highlights()).map(([key, mark]) => {
    const [bookId, chapter, verse] = key.split('|');
    return { bookId, chapter: Number(chapter), verse: Number(verse), color: markColor(mark), topic: mark.topic || null, at: mark.at };
  }).sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

// ---------- sermões ----------

const cleanRefs = (refs) => (Array.isArray(refs) ? refs : []).map((ref) => str(ref, 200).trim()).filter(Boolean).slice(0, 100);

export function sanitizeSermon(raw, existing = null) {
  return {
    id: existing?.id || (typeof raw?.id === 'string' && raw.id) || uuid(),
    title: str(raw?.title, 300),
    mainText: str(raw?.mainText, 300),
    date: str(raw?.date, 40),
    occasion: str(raw?.occasion, 300),
    version: str(raw?.version, 20),
    blocks: (Array.isArray(raw?.blocks) ? raw.blocks : []).slice(0, 200).map((block) => {
      const refs = cleanRefs(block?.refs);
      return {
        id: (typeof block?.id === 'string' && block.id) || uuid(),
        type: BLOCK_TYPES.includes(block?.type) ? block.type : 'point',
        title: str(block?.title, 300),
        body: str(block?.body),
        refs,
        // quantas referências ficam acima das anotações (como no desktop)
        refsBefore: SermonRefs.refsBefore({ refs, refsBefore: block?.refsBefore })
      };
    }),
    createdAt: existing?.createdAt || str(raw?.createdAt, 40) || now(),
    updatedAt: now()
  };
}

export function sanitizeTheme(raw, existing = null) {
  return {
    id: existing?.id || (typeof raw?.id === 'string' && raw.id) || uuid(),
    name: str(raw?.name, 200),
    description: str(raw?.description),
    color: THEME_COLORS.includes(raw?.color) ? raw.color : 'orange',
    version: str(raw?.version, 20),
    refs: (Array.isArray(raw?.refs) ? raw.refs : []).slice(0, 2000).map((item) => ({
      id: (typeof item?.id === 'string' && item.id) || uuid(),
      ref: str(item?.ref, 200).trim(),
      note: str(item?.note, 5000)
    })).filter((item) => item.ref),
    createdAt: existing?.createdAt || str(raw?.createdAt, 40) || now(),
    updatedAt: now()
  };
}

export function sanitizeDocument(raw, existing = null) {
  return {
    id: existing?.id || (typeof raw?.id === 'string' && raw.id) || uuid(),
    title: str(raw?.title, 300),
    html: str(raw?.html, 2 * 1024 * 1024),
    language: ['pt', 'en', 'es'].includes(raw?.language) ? raw.language : (existing?.language || 'pt'),
    sourceSermonId: str(raw?.sourceSermonId, 80),
    sourceCommentary: str(raw?.sourceCommentary ?? existing?.sourceCommentary, 80),
    createdAt: existing?.createdAt || str(raw?.createdAt, 40) || now(),
    updatedAt: now()
  };
}

function collection(name, sanitize) {
  return {
    all: () => storage.get(name),
    get: (id) => storage.get(name).find((item) => item.id === id) || null,
    save(raw) {
      const list = storage.get(name);
      const index = list.findIndex((item) => item.id === raw?.id);
      const item = sanitize(raw, index >= 0 ? list[index] : null);
      if (index >= 0) list[index] = item; else list.push(item);
      storage.save(name, list);
      return item;
    },
    remove(id) {
      storage.save(name, storage.get(name).filter((item) => item.id !== id));
    },
    recent: () => [...storage.get(name)].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
  };
}

export const sermons = collection('sermons', sanitizeSermon);
export const themes = collection('themes', sanitizeTheme);
export const documents = collection('documents', sanitizeDocument);

// ---------- planos de leitura (mesmos campos do plan-store.js do desktop) ----------
const PLAN_DATE = /^\d{4}-\d{2}-\d{2}$/;
const BOOK_IDS = new Set(BOOKS.map((book) => book.id));

export function sanitizePlan(raw, existing = null) {
  const days = (Array.isArray(raw?.days) ? raw.days : []).slice(0, 1500).map((day) => (
    (Array.isArray(day) ? day : []).slice(0, 20)
      .filter((reading) => BOOK_IDS.has(reading?.bookId))
      .map((reading) => ({
        bookId: reading.bookId,
        from: Math.max(1, parseInt(reading.from, 10) || 1),
        to: Math.max(1, parseInt(reading.to, 10) || parseInt(reading.from, 10) || 1)
      }))
  ));
  const done = [...new Set((Array.isArray(raw?.done) ? raw.done : [])
    .filter((key) => typeof key === 'string' && /^\d+\.\d+$/.test(key)))];
  return {
    id: existing?.id || (typeof raw?.id === 'string' && raw.id) || uuid(),
    name: str(raw?.name, 200),
    templateId: str(raw?.templateId, 40),
    startDate: PLAN_DATE.test(raw?.startDate) ? raw.startDate : today(),
    days,
    done,
    createdAt: existing?.createdAt || str(raw?.createdAt, 40) || now(),
    updatedAt: now()
  };
}

export const plans = collection('plans', sanitizePlan);

export const BLOCK_LABELS = {
  intro: 'Introdução', point: 'Ponto', text: 'Texto', illustration: 'Ilustração',
  application: 'Aplicação', conclusion: 'Conclusão', note: 'Nota'
};

export function newSermon(partial = {}) {
  const block = (type) => ({ type, title: '', body: '', refs: [] });
  return sermons.save({
    title: '', mainText: '', date: today(), occasion: '', version: settings().version,
    blocks: [block('intro'), block('point'), block('conclusion')],
    ...partial
  });
}

export function addRefsToTheme(id, refs) {
  const theme = themes.get(id);
  if (!theme) return null;
  const existing = new Set(theme.refs.map((item) => item.ref));
  const added = [];
  refs.forEach((ref) => {
    const clean = str(ref, 200).trim();
    if (clean && !existing.has(clean)) {
      existing.add(clean);
      added.push({ id: uuid(), ref: clean, note: '' });
    }
  });
  const saved = themes.save({ ...theme, refs: [...theme.refs, ...added] });
  return { theme: saved, added: added.length };
}

// ---------- "Adicionar a…" (igual ao addHere do quickword-service.js) ----------

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function quoteHtml(ref, versionId, verses) {
  const body = verses.map((v) => `<sup>${v.verse}</sup>${escapeHtml(v.text.replace(/[[\]]/g, ''))}`).join(' ');
  return `<blockquote><p><b>${escapeHtml(ref)}</b> (${escapeHtml(versionId)})</p><p>${body}</p></blockquote><p><br></p>`;
}

const isBlankHtml = (html) => !String(html || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();

/** kind: sermon | theme | doc; id vazio = criar novo. Devolve { ok, created, already, name, id } */
export function addTo({ kind, id, blockId, ref, version, verses }) {
  if (kind === 'sermon') {
    if (!id) {
      const created = newSermon({ mainText: ref, version });
      return { ok: true, created: true, id: created.id, name: created.mainText };
    }
    const sermon = sermons.get(id);
    if (!sermon) return { ok: false };
    const blocks = sermon.blocks.map((b) => ({ ...b, refs: [...b.refs] }));
    // blockId: parte escolhida; 'new' = nova parte no fim; sem nada = última parte (como o desktop)
    let target = blockId && blockId !== 'new' ? blocks.find((b) => b.id === blockId) : null;
    if (!target && (blockId === 'new' || !blocks.length)) {
      target = { id: uuid(), type: blocks.length ? 'point' : 'text', title: '', body: '', refs: [] };
      const end = blocks.length && blocks[blocks.length - 1].type === 'conclusion' ? blocks.length - 1 : blocks.length;
      blocks.splice(end, 0, target);
    }
    if (!target) target = blocks[blocks.length - 1];
    const already = target.refs.includes(ref);
    if (!already) {
      target.refs.push(ref);
      sermons.save({ ...sermon, blocks });
    }
    const part = BLOCK_LABELS[target.type] || 'Parte';
    return { ok: true, already, id, name: `${sermon.title || sermon.mainText || 'Sermão'} · ${target.title || part}` };
  }
  if (kind === 'theme') {
    const themeId = id || themes.save({ name: ref, refs: [], version }).id;
    const result = addRefsToTheme(themeId, [ref]);
    if (!result) return { ok: false };
    return { ok: true, created: !id, already: !result.added, id: themeId, name: result.theme.name };
  }
  if (kind === 'doc') {
    const html = quoteHtml(ref, version, verses);
    const language = getVersion(version)?.language || 'pt';
    if (!id) {
      const doc = documents.save({ title: ref, html, language });
      return { ok: true, created: true, id: doc.id, name: doc.title };
    }
    const doc = documents.get(id);
    if (!doc) return { ok: false };
    documents.save({ ...doc, html: isBlankHtml(doc.html) ? html : `${doc.html}${html}` });
    return { ok: true, id, name: doc.title };
  }
  return { ok: false };
}

// ---------- .qwshare (mesmo formato do desktop) e backup ----------

const SHARE_FORMAT = 'quickword-share';

export function shareFile(kind, id) {
  const store = kind === 'sermon' ? sermons : kind === 'theme' ? themes : kind === 'plan' ? plans : null;
  const item = store?.get(id);
  if (!item) return null;
  const { id: _id, createdAt, updatedAt, ...data } = item;
  return {
    name: data.name || data.title || data.mainText || 'QuickVerse',
    json: JSON.stringify({ format: SHARE_FORMAT, version: 1, kind, exportedAt: now(), data }, null, 2)
  };
}

/** Lê um .qwshare (sermão, estudo ou plano de leitura, como no desktop) */
export function importShare(text) {
  let payload;
  try {
    payload = JSON.parse(text);
  } catch (error) {
    return { ok: false, reason: 'invalid' };
  }
  if (payload?.format === 'quickverse-backup') return importBackup(payload);
  if (payload?.format !== SHARE_FORMAT || !payload.data || typeof payload.data !== 'object') return { ok: false, reason: 'invalid' };
  const store = payload.kind === 'sermon' ? sermons : payload.kind === 'theme' ? themes : payload.kind === 'plan' ? plans : null;
  if (!store) return { ok: false, reason: 'invalid' };
  const { id: _id, createdAt, updatedAt, ...data } = payload.data;
  const item = store.save(data);
  return { ok: true, kind: payload.kind, id: item.id, name: item.name || item.title || item.mainText || '' };
}

// ---------- sincronização com o computador (src/shared/utils/sync-merge.js) ----------

const SYNC_STORES = { sermons: sanitizeSermon, themes: sanitizeTheme, documents: sanitizeDocument, plans: sanitizePlan };

/** Os dados que vão para o computador */
export function syncSnapshot() {
  return {
    favorites: favorites().map((f) => ({ ref: f.ref, text: f.text || '', at: f.at })),
    highlights: { ...highlights() },
    userXrefs: JSON.parse(JSON.stringify(userXrefs())),
    ...Object.fromEntries(Object.keys(SYNC_STORES).map((name) => [name, storage.get(name)]))
  };
}

/** Grava o resultado da junção (já é o estado completo dos dois lados) */
export function applySync(merged) {
  const previous = new Map(favorites().map((f) => [f.ref, f]));
  storage.save('favorites', (Array.isArray(merged.favorites) ? merged.favorites : []).map((fav) => {
    const old = previous.get(fav.ref);
    if (old) return { ...old, text: fav.text || old.text, at: fav.at || old.at };
    // Favorito vindo do computador: completa o livro/capítulo para o poder abrir
    const parsed = parseRef(fav.ref);
    return {
      id: uuid(), ref: fav.ref, text: fav.text || '', at: fav.at || now(),
      ...(parsed ? { bookId: parsed.bookId, chapter: parsed.chapter, verses: parsed.verses } : {})
    };
  }));

  const marks = {};
  Object.entries(merged.highlights || {}).forEach(([key, mark]) => {
    if (/^[^|]+\|\d+\|\d+$/.test(key) && HIGHLIGHT_COLORS.includes(mark?.color)) {
      marks[key] = { color: mark.color, ...(mark.topic && topics.has(mark.topic) ? { topic: mark.topic } : {}), at: mark.at || now() };
    }
  });
  storage.save('highlights', marks);

  const refs = {};
  UserXrefs.merge(refs, merged.userXrefs || {});
  storage.save('userXrefs', refs);

  Object.entries(SYNC_STORES).forEach(([name, sanitize]) => {
    const seen = new Set();
    storage.save(name, (Array.isArray(merged[name]) ? merged[name] : [])
      .filter((raw) => typeof raw?.id === 'string' && !seen.has(raw.id) && seen.add(raw.id))
      .map((raw) => ({ ...sanitize(raw, raw), updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now() })));
  });
}

export function backupJson() {
  return JSON.stringify({ format: 'quickverse-backup', version: 1, exportedAt: now(), data: storage.snapshot(FILES) });
}

function importBackup(payload) {
  const data = payload.data || {};
  let count = 0;
  ['sermons', 'themes', 'documents', 'plans'].forEach((name) => {
    const store = { sermons, themes, documents, plans }[name];
    (Array.isArray(data[name]) ? data[name] : []).forEach((item) => {
      if (!store.get(item?.id)) { store.save(item); count += 1; }
    });
  });
  (Array.isArray(data.favorites) ? data.favorites : []).forEach((item) => {
    if (item?.ref && !findFavorite(item.ref)) { favorites().push(item); count += 1; }
  });
  storage.save('favorites', favorites());
  if (data.highlights && typeof data.highlights === 'object') {
    storage.save('highlights', { ...data.highlights, ...highlights() });
  }
  // Aceita também o ficheiro do desktop ({ version, refs })
  const incomingRefs = data.userXrefs?.refs || data.userXrefs;
  if (incomingRefs && typeof incomingRefs === 'object') {
    const added = UserXrefs.merge(userXrefs(), incomingRefs);
    if (added) { storage.save('userXrefs', userXrefs()); count += added; }
  }
  return { ok: true, kind: 'backup', count };
}

export { BIBLE_VERSIONS };
