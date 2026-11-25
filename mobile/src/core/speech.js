// Leitura em voz alta. No Android usa o motor de voz do Google (plugin próprio QVSpeech,
// android/app/.../SpeechPlugin.java); no navegador (testes) usa a voz do navegador.
// Uma fila de frases; cada uma pode marcar o que está a ser lido no ecrã (onItem).
// O motor não tem pausa: pausar = parar e, ao retomar, repetir a frase atual.

import { Capacitor, registerPlugin } from '@capacitor/core';
import * as data from './data';

const NativeSpeech = registerPlugin('QVSpeech');

const webEngine = {
  speak: ({ text, lang, rate, voice }) => new Promise((resolve, reject) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = rate;
    const chosen = voice && speechSynthesis.getVoices().find((v) => v.name === voice);
    if (chosen) utterance.voice = chosen;
    utterance.onend = () => resolve();
    utterance.onerror = (event) => (['interrupted', 'canceled'].includes(event.error) ? resolve() : reject(new Error(event.error)));
    speechSynthesis.speak(utterance);
  }),
  stop: async () => { speechSynthesis.cancel(); },
  getVoices: async () => ({
    engine: 'navegador',
    google: false,
    voices: speechSynthesis.getVoices().map((v) => ({ name: v.name, lang: v.lang, network: !v.localService, installed: true }))
  }),
  installVoices: async () => {},
  openSettings: async () => {}
};

const engine = Capacitor.isNativePlatform() ? NativeSpeech : webEngine;

export const SPEEDS = [0.8, 0.9, 1, 1.1, 1.25, 1.5];
const LANG_TAGS = { pt: 'pt-BR', en: 'en-US', es: 'es-ES' };

const listeners = new Set();
let session = 0;
let job = null; // { owner, title, items, index, paused, lang, onItem, onEnd, next }

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  const snap = snapshot();
  listeners.forEach((fn) => { try { fn(snap); } catch (error) { console.error(error); } });
}

export function snapshot() {
  if (!job) return { active: false };
  return {
    active: true,
    owner: job.owner,
    title: job.title,
    paused: job.paused,
    index: job.index,
    total: job.items.length,
    text: job.items[job.index]?.text || ''
  };
}

export const isActive = (owner) => !!job && (!owner || job.owner === owner);

// ---------- preferências (Ajustes) ----------

export function prefs() {
  return { rate: 1, voices: {}, autoNext: true, readCited: true, ...(data.settings().speech || {}) };
}

export function setPrefs(partial) {
  const next = { ...prefs(), ...partial };
  data.setSettings({ speech: next });
  // Mudou a voz ou a velocidade a meio da leitura: recomeça a frase atual com o novo valor
  if (job && !job.paused && ('rate' in partial || 'voices' in partial)) restart();
  emit();
}

let voiceCache = null;
/** Motor em uso e as vozes dele: { engine, google, voices: [{ name, lang, network, installed }] } */
export async function engineInfo() {
  if (!voiceCache) {
    try {
      voiceCache = await engine.getVoices();
    } catch (error) {
      console.error(error);
      voiceCache = { engine: '', google: false, voices: [] };
    }
  }
  return voiceCache;
}

/** Vozes da língua ('pt', 'en', 'es'): a variante pedida (pt-BR) primeiro, instaladas e sem internet antes */
export async function voices(language = 'pt') {
  const { voices: list = [] } = await engineInfo();
  const wanted = (LANG_TAGS[language] || language).toLowerCase();
  const norm = (lang) => String(lang).toLowerCase().replace('_', '-');
  const score = (v) => (norm(v.lang) === wanted ? 4 : 0) + (v.installed !== false ? 2 : 0) + (v.network ? 0 : 1);
  return list.filter((v) => norm(v.lang).startsWith(wanted.slice(0, 2)))
    .sort((a, b) => score(b) - score(a) || String(a.name).localeCompare(String(b.name)));
}

export function installVoices() {
  voiceCache = null;
  return engine.installVoices().catch((error) => console.error(error));
}

export function openSystemSettings() {
  voiceCache = null;
  return engine.openSettings().catch((error) => console.error(error));
}

// ---------- texto para a voz ----------

/** "João 3:16-18" -> "João, capítulo 3, versículos 16 a 18" (a voz lê "3:16" como horas) */
export function speakableRef(text) {
  return String(text || '').replace(
    /(\d{1,3}):(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?((?:\s*,\s*\d{1,3}(?:\s*[-–]\s*\d{1,3})?)*)/g,
    (_m, chapter, first, last, more) => {
      const extra = (more || '').split(',').map((s) => s.trim()).filter(Boolean)
        .map((part) => part.replace(/\s*[-–]\s*/, ' a '));
      const verses = [last ? `${first} a ${last}` : first, ...extra];
      const plural = verses.length > 1 || last;
      const list = verses.length > 1 ? `${verses.slice(0, -1).join(', ')} e ${verses[verses.length - 1]}` : verses[0];
      return `, capítulo ${chapter}, ${plural ? 'versículos' : 'versículo'} ${list}`;
    }
  ).replace(/\s+,/g, ',');
}

const RANGE_WORD = { pt: 'a', es: 'a', en: 'to' };

/**
 * Intervalos para a voz: "Mt 3:2-5" lê-se "Mt 3:2 a 5" (a voz diz "menos" no hífen).
 * Só entre dois números; sequências como datas (2026-11-24) ficam como estão.
 */
export function spokenRanges(text, language = 'pt') {
  const word = RANGE_WORD[language] || RANGE_WORD.pt;
  return String(text || '').replace(/\d+(?:\s?[-–]\s?\d+)+/g, (match) => {
    const numbers = match.split(/\s?[-–]\s?/);
    return numbers.length === 2 ? `${numbers[0]} ${word} ${numbers[1]}` : match;
  });
}

/** Texto limpo para a voz: sem colchetes das palavras acrescentadas, sem espaços a mais */
export function clean(text) {
  return String(text || '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<\/?[a-z][^<>]*>/gi, ' ')
    .replace(/[[\]]/g, '')
    .replace(/[*_#`~|\\^<>{}¶•◦▪▫■□●○◆◇►▶➤→]+/g, ' ')
    .replace(/[-–—=+]{2,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Divide em frases curtas (a voz responde mais depressa e dá para saltar) */
export function splitSentences(text, max = 300) {
  const source = clean(text);
  if (!source) return [];
  const sentences = source.match(/[^.!?;:…]+[.!?;:…]*["”»)]*\s*/g) || [source];
  const chunks = [];
  let chunk = '';
  sentences.forEach((sentence) => {
    if ((chunk + sentence).length > max && chunk) { chunks.push(chunk.trim()); chunk = ''; }
    chunk += sentence;
    while (chunk.length > max * 1.5) {
      const cut = chunk.lastIndexOf(' ', max);
      chunks.push(chunk.slice(0, cut > 0 ? cut : max).trim());
      chunk = chunk.slice(cut > 0 ? cut : max);
    }
  });
  if (chunk.trim()) chunks.push(chunk.trim());
  return chunks.filter((c) => /[\p{L}\p{N}]/u.test(c));
}

/** Itens de fala a partir de um texto: [{ text, ...extra }] */
export function itemsFrom(text, extra = {}) {
  return splitSentences(text).map((part) => ({ ...extra, text: part }));
}

// ---------- tocar ----------

/**
 * Começa uma leitura (para a que estiver a tocar).
 * items: [{ text, ... }]; onItem(item, index) marca no ecrã; next() devolve a continuação
 * ({ title, items } ou null) quando a fila acaba, ex.: o capítulo seguinte.
 */
export function play({ owner, title, items, start = 0, language = 'pt', onItem, onEnd, next }) {
  stop();
  const list = (items || []).filter((item) => item && clean(item.text));
  if (!list.length) return false;
  job = { owner, title, items: list, index: Math.max(0, Math.min(start, list.length - 1)), paused: false, lang: LANG_TAGS[language] || language, language, onItem, onEnd, next };
  run();
  return true;
}

async function voiceFor(language) {
  const chosen = prefs().voices?.[language];
  if (!chosen) return undefined;
  const list = await voices(language);
  return list.some((v) => v.name === chosen) ? chosen : undefined;
}

async function run() {
  const current = job;
  const ticket = ++session;
  emit();
  while (current === job && ticket === session) {
    if (current.index >= current.items.length) {
      const more = current.next ? await current.next().catch((error) => { console.error(error); return null; }) : null;
      if (current !== job || ticket !== session) return;
      if (!more?.items?.length) { finish(); return; }
      current.items = more.items.filter((item) => clean(item.text));
      current.title = more.title || current.title;
      current.index = 0;
      emit();
      continue;
    }
    const item = current.items[current.index];
    try { current.onItem?.(item, current.index); } catch (error) { console.error(error); }
    emit();
    try {
      await engine.speak({
        text: clean(spokenRanges(item.text, current.language)),
        lang: current.lang,
        rate: prefs().rate,
        voice: await voiceFor(current.language)
      });
    } catch (error) {
      if (current !== job || ticket !== session) return;
      console.error(error);
      finish();
      return;
    }
    if (current !== job || ticket !== session) return;
    current.index += 1;
  }
}

function restart() {
  session += 1;
  engine.stop().catch(() => {});
  if (job && !job.paused) run();
}

export function pause() {
  if (!job || job.paused) return;
  job.paused = true;
  session += 1;
  engine.stop().catch(() => {});
  emit();
}

export function resume() {
  if (!job || !job.paused) return;
  job.paused = false;
  run();
}

export function toggle() {
  if (!job) return;
  if (job.paused) resume(); else pause();
}

/** Frase anterior/seguinte */
export function skip(delta) {
  if (!job) return;
  job.index = Math.max(0, Math.min(job.index + delta, job.items.length - 1));
  if (job.paused) {
    try { job.onItem?.(job.items[job.index], job.index); } catch (error) { console.error(error); }
    emit();
    return;
  }
  restart();
}

function finish() {
  const ended = job;
  job = null;
  session += 1;
  try { ended?.onEnd?.(); } catch (error) { console.error(error); }
  emit();
}

/** Para tudo (owner: só se a leitura atual for desse dono) */
export function stop(owner) {
  if (!job || (owner && job.owner !== owner)) return;
  engine.stop().catch(() => {});
  finish();
}
