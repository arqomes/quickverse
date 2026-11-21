// Devocional ao longo do dia: de 2 em 2 horas (por omissão), uma notificação com um versículo
// marcante do(s) capítulo(s) que a pessoa estudou hoje — e, se tiver um plano de leitura,
// da leitura do dia. É opcional: vem ligado e desliga-se em Ajustes.
//
// "Marcante": primeiro os versículos que a pessoa destacou ou guardou nos favoritos; depois os
// mais citados no resto da Bíblia (votos das referências cruzadas do OpenBible.info).
// As notificações ficam agendadas no Android para os próximos dias (funcionam com o app fechado)
// e são refeitas quando a pessoa estuda um capítulo novo e sempre que o app abre.

import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import * as bible from './bible';
import * as data from './data';
import { label, bookName, parse } from './refs';
import { verseScores } from './xrefs';
import { mainPlan, dayIndex, chaptersOf, readingsOf, readingLabel, isoDate } from './plans';

const CHANNEL = 'devocional';
const DAYS_AHEAD = 7;          // dias agendados de cada vez
const ID_BASE = 70000;         // ids destes lembretes: ID_BASE + dia * 24 + hora
const STUDY_SECONDS = 30;      // tempo no capítulo para contar como estudado
const native = Capacitor.isNativePlatform();

export function prefs() {
  return { enabled: true, every: 2, from: 7, to: 21, usePlan: true, ...(data.settings().reminders || {}) };
}

export function setPrefs(partial) {
  data.setSettings({ reminders: { ...prefs(), ...partial } });
  return schedule();
}

/** Horas do dia com lembrete: 7, 9, 11… até "to" */
export function hoursOf(p = prefs()) {
  const hours = [];
  for (let h = p.from; h <= p.to; h += Math.max(1, p.every)) hours.push(h);
  return hours;
}

// ---------- o que a pessoa estudou ----------

const devotional = () => data.settings().devotional || {};

/** Capítulos estudados (mais recente primeiro): [{ bookId, chapter, date }] */
export function studied() {
  return Array.isArray(devotional().studied) ? devotional().studied : [];
}

let studyTimer = null;
let rescheduleTimer = null;
/**
 * Chamado pelo leitor ao abrir um capítulo (e pela leitura em voz alta): se o capítulo
 * ficar aberto STUDY_SECONDS segundos, conta como estudado e os lembretes são refeitos.
 */
export function noteReading(bookId, chapter, { now = false } = {}) {
  clearTimeout(studyTimer);
  const record = () => {
    const date = isoDate();
    const list = [{ bookId, chapter: Number(chapter), date },
      ...studied().filter((s) => !(s.bookId === bookId && s.chapter === Number(chapter) && s.date === date))].slice(0, 60);
    data.setSettings({ devotional: { ...devotional(), studied: list } });
    clearTimeout(rescheduleTimer);
    rescheduleTimer = setTimeout(() => schedule(), 3000);
  };
  if (now) record(); else studyTimer = setTimeout(record, STUDY_SECONDS * 1000);
}

/** Capítulos de um dia: estudados hoje, a leitura do plano e, sem nada disso, os últimos estudados */
function sourcesFor(offset, p) {
  const date = isoDate(offset);
  const chapters = [];
  const add = ({ bookId, chapter }) => {
    if (!chapters.some((c) => c.bookId === bookId && c.chapter === chapter)) chapters.push({ bookId, chapter });
  };
  if (offset === 0) studied().filter((s) => s.date === date).reverse().forEach(add);
  const plan = p.usePlan ? mainPlan() : null;
  const planChapters = plan ? chaptersOf(plan, dayIndex(plan, date)) : [];
  planChapters.forEach(add);
  let kind = offset === 0 && chapters.length > planChapters.length ? 'studied' : planChapters.length ? 'plan' : 'studied';
  if (!chapters.length) {
    const last = studied()[0]?.date;
    studied().filter((s) => s.date === last).reverse().forEach(add);
    kind = 'last';
  }
  const planLabel = plan && planChapters.length ? readingsOf(plan, dayIndex(plan, date)).map(readingLabel).join(' · ') : '';
  return { chapters, kind, planLabel };
}

// ---------- versículos marcantes ----------

const favoriteKeys = () => {
  const keys = new Set();
  (data.favorites() || []).forEach((f) => {
    const ref = f.bookId && f.chapter ? { bookId: f.bookId, chapter: Number(f.chapter), verses: f.verses || [] } : parse(f.ref);
    (ref?.verses || []).forEach((v) => keys.add(`${ref.bookId}|${ref.chapter}|${v}`));
  });
  return keys;
};

/** Versículos dos capítulos, do mais marcante para o menos: [{ bookId, chapter, verse, text, score }] */
async function rankedVerses(chapters) {
  const versionId = data.settings().version;
  const favorites = favoriteKeys();
  const out = [];
  for (const { bookId, chapter } of chapters) {
    const [verses, scores] = await Promise.all([
      bible.getChapter(versionId, bookId, chapter).catch(() => []),
      verseScores(bookId, chapter).catch(() => ({}))
    ]);
    const marks = data.chapterHighlights(bookId, chapter);
    verses.forEach((v) => {
      const text = v.text.replace(/[[\]]/g, '').replace(/\s+/g, ' ').trim();
      if (text.length < 20) return;
      // Destacados e favoritos primeiro; depois os mais citados no resto da Bíblia
      const score = (marks[v.verse] ? 1e7 : 0) + (favorites.has(`${bookId}|${chapter}|${v.verse}`) ? 5e6 : 0)
        + (scores[String(v.verse)] || 0);
      out.push({ bookId, chapter, verse: v.verse, text, score });
    });
  }
  return out.sort((a, b) => b.score - a.score || a.verse - b.verse);
}

/** n versículos marcantes; "turn" faz mudar de versículos nos dias seguintes com os mesmos capítulos */
function pick(ranked, n, turn = 0) {
  if (!ranked.length) return [];
  const start = (turn * n) % ranked.length;
  const chosen = [];
  for (let i = 0; i < Math.min(n, ranked.length); i += 1) chosen.push(ranked[(start + i) % ranked.length]);
  return chosen;
}

const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);
const chaptersLabel = (chapters) => {
  const byBook = [];
  chapters.forEach(({ bookId, chapter }) => {
    const last = byBook[byBook.length - 1];
    if (last && last.bookId === bookId) last.list.push(chapter); else byBook.push({ bookId, list: [chapter] });
  });
  return byBook.map((b) => `${bookName(b.bookId)} ${b.list.join(', ')}`).join(' · ');
};

/** Lembretes dos próximos dias (sem agendar): [{ id, at, title, body, largeBody, extra }] */
export async function planned(p = prefs()) {
  const hours = hoursOf(p);
  const now = new Date();
  const out = [];
  let previousKey = null;
  let turn = 0;
  for (let offset = 0; offset < DAYS_AHEAD; offset += 1) {
    const { chapters, kind, planLabel } = sourcesFor(offset, p);
    if (!chapters.length) continue;
    // Os mesmos capítulos que o dia anterior: outros versículos
    const key = chapters.map((c) => `${c.bookId}${c.chapter}`).join();
    turn = key === previousKey ? turn + 1 : 0;
    previousKey = key;
    // Só os horários que ainda faltam; os versículos mais marcantes vão para eles, pela ordem do texto
    const slots = hours
      .map((hour) => ({ hour, at: new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour, 0, 0) }))
      .filter((slot) => slot.at > now);
    if (!slots.length) continue;
    const ranked = await rankedVerses(chapters);
    const order = (v) => chapters.findIndex((c) => c.bookId === v.bookId && c.chapter === v.chapter);
    const verses = pick(ranked, slots.length, turn).sort((a, b) => order(a) - order(b) || a.verse - b.verse);
    const intro = kind === 'plan' && planLabel ? `Leitura de hoje: ${planLabel}`
      : kind === 'last' ? `Do que você leu: ${chaptersLabel(chapters)}` : `Do que você estudou hoje: ${chaptersLabel(chapters)}`;
    slots.forEach(({ hour, at }, slot) => {
      const verse = verses[slot % Math.max(1, verses.length)];
      if (!verse) return;
      const ref = label(verse.bookId, verse.chapter, [verse.verse]);
      out.push({
        id: ID_BASE + offset * 24 + hour,
        at,
        title: slot === 0 ? intro : ref,
        body: slot === 0 ? `${ref} — ${cut(verse.text, 170)}` : cut(verse.text, 230),
        largeBody: `${verse.text}\n— ${ref}`,
        extra: { kind: 'devotional', bookId: verse.bookId, chapter: verse.chapter, verse: verse.verse }
      });
    });
  }
  return out;
}

// ---------- Android ----------

export async function permission() {
  if (!native) return 'granted';
  try {
    return (await LocalNotifications.checkPermissions()).display;
  } catch (error) {
    return 'denied';
  }
}

export async function ensurePermission() {
  if (!native) return true;
  let status = await LocalNotifications.checkPermissions();
  if (status.display !== 'granted') status = await LocalNotifications.requestPermissions();
  return status.display === 'granted';
}

let channelReady = false;
async function ensureChannel() {
  if (!native || channelReady) return;
  await LocalNotifications.createChannel({
    id: CHANNEL,
    name: 'Devocional ao longo do dia',
    description: 'Versículos marcantes do que você estudou, de algumas em algumas horas',
    importance: 3,
    visibility: 1
  }).catch(() => {});
  channelReady = true;
}

const toNotification = (n) => ({
  id: n.id,
  title: n.title,
  body: n.body,
  largeBody: n.largeBody,
  summaryText: 'Devocional',
  channelId: CHANNEL,
  smallIcon: 'ic_stat_quickverse',
  iconColor: '#2B5A9E',
  extra: n.extra,
  schedule: { at: n.at, allowWhileIdle: true }
});

/** Volta a agendar tudo (ao abrir o app, ao estudar um capítulo, ao mudar os horários) */
export async function schedule() {
  if (!native) return { count: 0 };
  try {
    const pending = await LocalNotifications.getPending();
    const ours = pending.notifications.filter((n) => n.id >= ID_BASE && n.id < ID_BASE + DAYS_AHEAD * 24 + 24);
    if (ours.length) await LocalNotifications.cancel({ notifications: ours.map((n) => ({ id: n.id })) });
    const p = prefs();
    if (!p.enabled || (await permission()) !== 'granted') return { count: 0 };
    const list = await planned(p);
    if (!list.length) return { count: 0 };
    await ensureChannel();
    await LocalNotifications.schedule({ notifications: list.map(toNotification) });
    return { count: list.length };
  } catch (error) {
    console.error(error);
    return { count: 0, error };
  }
}

/**
 * Ao abrir o app: o devocional vem ligado; na primeira vez pede-se a permissão do Android
 * (uma só vez — se a pessoa recusar, fica desligado até o ligar em Ajustes).
 */
export async function start() {
  if (!native) return;
  const p = prefs();
  if (p.enabled && !devotional().asked) {
    data.setSettings({ devotional: { ...devotional(), asked: true } });
    const granted = await ensurePermission().catch(() => false);
    if (!granted) data.setSettings({ reminders: { ...prefs(), enabled: false } });
  }
  return schedule();
}

/** Tocar na notificação: abre o versículo no leitor */
export function onOpen(handler) {
  if (!native) return;
  LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
    const extra = event?.notification?.extra;
    if (extra?.bookId && (extra.kind === 'devotional' || extra.kind === 'plan')) handler(extra);
  });
}

/** Mostra daqui a 3 segundos um lembrete de teste (o próximo da lista) */
export async function testNow() {
  if (!native) return false;
  const [next] = await planned({ ...prefs(), from: 0, to: 23, every: 1 });
  if (!next) return false;
  await ensureChannel();
  await LocalNotifications.schedule({ notifications: [toNotification({ ...next, id: ID_BASE - 1, at: new Date(Date.now() + 3000) })] });
  return true;
}
