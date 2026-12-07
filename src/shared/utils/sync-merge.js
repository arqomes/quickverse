// src/shared/utils/sync-merge.js - Sincronização entre o desktop e o celular (rede local)
//
// Os dois lados trocam um "pacote" com os dados do utilizador no mesmo formato:
//   favorites:  [{ ref, text, at }]                       (chave: ref)
//   highlights: { "livro|cap|vers": { color, topic?, at } } (chave: a do versículo)
//   userXrefs:  { "livro|cap|vers": [{ id, ..., at }] }       (chave: versículo + id)
//   sermons, themes, documents, plans: [{ id, ..., updatedAt }] (chave: id)
//
// A junção é feita a três: o estado de cada lado e a "base" (chave -> data) do que
// ficou igual nos dois na última sincronização. Assim distingue-se o que foi
// apagado num lado (estava na base e ninguém o mudou depois) do que é novo.
// Quando os dois mudaram o mesmo item, fica a alteração mais recente.

const UserXrefs = require('./user-xrefs');

const FORMAT = 'quickverse-sync';
const VERSION = 1;
const COLLECTIONS = ['sermons', 'themes', 'documents', 'plans'];
const KINDS = ['favorites', 'highlights', 'userXrefs', ...COLLECTIONS];

const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const time = (value) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
};

/** Dados de um tipo -> Map(chave -> { ts, value }) */
function toEntries(kind, data) {
  const out = new Map();
  if (kind === 'favorites') {
    (Array.isArray(data) ? data : []).forEach((fav) => {
      const ref = typeof fav?.ref === 'string' ? fav.ref.trim() : '';
      if (ref) out.set(ref, { ts: time(fav.at), value: { ref, text: typeof fav.text === 'string' ? fav.text : '', at: fav.at } });
    });
  } else if (kind === 'highlights') {
    Object.entries(isObject(data) ? data : {}).forEach(([key, mark]) => {
      if (/^[^|]+\|\d+\|\d+$/.test(key) && isObject(mark) && typeof mark.color === 'string') out.set(key, { ts: time(mark.at), value: mark });
    });
  } else if (kind === 'userXrefs') {
    const clean = {};
    UserXrefs.merge(clean, isObject(data) ? data : {});
    Object.entries(clean).forEach(([key, list]) => list.forEach((item) => out.set(`${key}#${item.id}`, { ts: time(item.at), value: item })));
  } else {
    (Array.isArray(data) ? data : []).forEach((item) => {
      if (typeof item?.id === 'string' && item.id) out.set(item.id, { ts: time(item.updatedAt), value: item });
    });
  }
  return out;
}

/** Map(chave -> { value }) -> dados de um tipo */
function fromEntries(kind, entries) {
  const values = [...entries.values()].map((e) => e.value);
  if (kind === 'favorites') return values.sort((a, b) => time(b.at) - time(a.at));
  if (kind === 'highlights') return Object.fromEntries([...entries].map(([key, e]) => [key, e.value]));
  if (kind === 'userXrefs') {
    const grouped = {};
    [...entries].forEach(([key, e]) => {
      const verseKey = key.slice(0, key.lastIndexOf('#'));
      (grouped[verseKey] = grouped[verseKey] || []).push(e.value);
    });
    Object.values(grouped).forEach((list) => list.sort((a, b) => time(a.at) - time(b.at)));
    const out = {};
    UserXrefs.merge(out, grouped);   // tira repetidos (o mesmo destino acrescentado nos dois lados)
    return out;
  }
  return values;
}

/**
 * Junção a três de um tipo. base: { chave: ts }. Devolve { entries, changedLocal, changedRemote }
 * (quantos itens mudam em cada lado).
 */
function mergeKind(base, local, remote) {
  const result = new Map();
  let changedLocal = 0;
  let changedRemote = 0;
  const keys = new Set([...local.keys(), ...remote.keys()]);
  keys.forEach((key) => {
    const l = local.get(key);
    const r = remote.get(key);
    const known = Object.prototype.hasOwnProperty.call(base, key);
    if (l && r) {
      const winner = r.ts > l.ts ? r : l;
      result.set(key, winner);
      if (winner === r && JSON.stringify(r.value) !== JSON.stringify(l.value)) changedLocal += 1;
      if (winner === l && JSON.stringify(r.value) !== JSON.stringify(l.value)) changedRemote += 1;
    } else if (l) {
      // Só cá: o outro lado apagou-o (se não foi mudado aqui depois) ou é novo
      if (known && l.ts <= base[key]) changedLocal += 1;
      else { result.set(key, l); changedRemote += 1; }
    } else {
      if (known && r.ts <= base[key]) changedRemote += 1;
      else { result.set(key, r); changedLocal += 1; }
    }
  });
  return { entries: result, changedLocal, changedRemote };
}

/**
 * Junta os dados dos dois lados. base: { tipo: { chave: ts } } (vazia na primeira vez:
 * nada se apaga, junta-se tudo). Devolve { data, base, changedLocal, changedRemote }.
 */
function merge(baseAll, localData, remoteData) {
  const data = {};
  const base = {};
  let changedLocal = 0;
  let changedRemote = 0;
  KINDS.forEach((kind) => {
    const kindBase = isObject(baseAll?.[kind]) ? baseAll[kind] : {};
    const result = mergeKind(kindBase, toEntries(kind, localData?.[kind]), toEntries(kind, remoteData?.[kind]));
    data[kind] = fromEntries(kind, result.entries);
    base[kind] = Object.fromEntries([...toEntries(kind, data[kind])].map(([key, e]) => [key, e.ts]));
    changedLocal += result.changedLocal;
    changedRemote += result.changedRemote;
  });
  return { data, base, changedLocal, changedRemote };
}

/** Pacote enviado pelo celular */
function packet(device, data) {
  return { format: FORMAT, version: VERSION, device, data };
}

function isPacket(value) {
  return isObject(value) && value.format === FORMAT && value.version === VERSION && isObject(value.data) && isObject(value.device);
}

// ---------- emparelhamento ----------
// O QR do desktop leva "qvsync:1;h=ip1,ip2;p=porta;k=chave;n=nome". O código para digitar
// é "ip:porta chave" (aceita também o texto completo do QR).
const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function pairingText({ hosts, port, key, name }) {
  return `qvsync:1;h=${hosts.join(',')};p=${port};k=${key};n=${encodeURIComponent(name || '')}`;
}

function parsePairing(text) {
  const value = String(text || '').trim();
  if (value.startsWith('qvsync:1;')) {
    const fields = Object.fromEntries(value.slice(9).split(';').map((part) => {
      const i = part.indexOf('=');
      return [part.slice(0, i), part.slice(i + 1)];
    }));
    const hosts = String(fields.h || '').split(',').map((h) => h.trim()).filter(Boolean);
    const port = Number(fields.p);
    const key = String(fields.k || '').toUpperCase();
    let name = '';
    try { name = decodeURIComponent(fields.n || ''); } catch (error) { name = ''; }
    return hosts.length && port > 0 && port < 65536 && /^[A-Z2-9]{12}$/.test(key) ? { hosts, port, key, name } : null;
  }
  const m = /^(\d{1,3}(?:\.\d{1,3}){3}):(\d{2,5})[\s·,;/-]+([A-Za-z2-9-]{12,16})$/.exec(value.replace(/\s+/g, ' '));
  if (!m) return null;
  const key = m[3].replace(/-/g, '').toUpperCase();
  return /^[A-Z2-9]{12}$/.test(key) ? { hosts: [m[1]], port: Number(m[2]), key, name: '' } : null;
}

/** "K7F9Q2XM8HDP" -> "K7F9-Q2XM-8HDP" (só para mostrar) */
const formatKey = (key) => String(key || '').replace(/(.{4})(?=.)/g, '$1-');

module.exports = {
  FORMAT, VERSION, KINDS, COLLECTIONS, KEY_ALPHABET,
  merge, toEntries, fromEntries, packet, isPacket, pairingText, parsePairing, formatKey, time
};
