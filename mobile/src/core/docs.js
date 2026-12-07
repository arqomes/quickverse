// Leitor de documentos: biblioteca dos arquivos abertos (PDF, Word, EPUB, TXT…).
//
// O texto extraído fica guardado (quickverse/docs/<id>.json) para o arquivo abrir logo da
// próxima vez, sem o ler de novo; a lista (storage "library") guarda o título, o tipo e onde
// se parou de ler. Não entra no backup nem na sincronização: o original continua no celular.

import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import * as storage from './storage';
import { uuid } from './data';
import { linkReferences } from './refs';
import { extract } from './docs-extract';

const DIR = 'quickverse/docs';
const MAX_DOCS = 40;
let loaded = null;

async function ensure() {
  if (!loaded) {
    loaded = storage.load('library', []).then(async (list) => {
      try { await Filesystem.mkdir({ path: DIR, directory: Directory.Data, recursive: true }); } catch (error) { /* já existe */ }
      return list;
    });
  }
  return loaded;
}

const save = (list) => storage.save('library', list);

/** Documentos, do aberto mais recentemente para o mais antigo */
export async function library() {
  const list = await ensure();
  return [...list].sort((a, b) => String(b.openedAt).localeCompare(String(a.openedAt)));
}

export async function get(id) {
  return (await ensure()).find((doc) => doc.id === id) || null;
}

/** Quantas referências bíblicas tem o texto (contadas uma vez ao abrir o arquivo) */
function countReferences(blocks) {
  let count = 0;
  blocks.forEach((block) => { count += linkReferences(block.text).filter((part) => part.ref).length; });
  return count;
}

/**
 * Lê um arquivo novo e guarda-o na biblioteca. Um arquivo com o mesmo nome e tamanho
 * que já lá está é substituído (e mantém o sítio onde se parou de ler).
 */
export async function importFile({ name, bytes }, { onProgress } = {}) {
  const result = await extract(name, bytes, { onProgress });
  const list = await ensure();
  const now = new Date().toISOString();
  const existing = list.find((doc) => doc.name === name && doc.size === bytes.length);
  const doc = {
    id: existing?.id || uuid(),
    name: String(name || '').slice(0, 200),
    size: bytes.length,
    title: result.title,
    kind: result.kind,
    pages: result.pages,
    blocks: result.blocks.length,
    refs: countReferences(result.blocks),
    position: existing && existing.blocks === result.blocks.length ? existing.position : 0,
    addedAt: existing?.addedAt || now,
    openedAt: now
  };
  await Filesystem.writeFile({
    path: `${DIR}/${doc.id}.json`,
    data: JSON.stringify({ version: 1, blocks: result.blocks }),
    directory: Directory.Data,
    encoding: Encoding.UTF8
  });
  const next = [doc, ...list.filter((item) => item.id !== doc.id)];
  // Só os mais recentes; os outros perdem o texto guardado
  const sorted = next.sort((a, b) => String(b.openedAt).localeCompare(String(a.openedAt)));
  sorted.slice(MAX_DOCS).forEach((old) => deleteContent(old.id));
  list.splice(0, list.length, ...sorted.slice(0, MAX_DOCS));
  save(list);
  return doc;
}

/** Blocos de texto de um documento já guardado (null se o texto se perdeu) */
export async function content(id) {
  try {
    const result = await Filesystem.readFile({ path: `${DIR}/${id}.json`, directory: Directory.Data, encoding: Encoding.UTF8 });
    const raw = typeof result.data === 'string' ? result.data : await result.data.text();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.blocks) ? parsed.blocks : null;
  } catch (error) {
    return null;
  }
}

async function update(id, partial) {
  const list = await ensure();
  const doc = list.find((item) => item.id === id);
  if (!doc) return;
  Object.assign(doc, partial);
  save(list);
}

export const touch = (id) => update(id, { openedAt: new Date().toISOString() });
export const setPosition = (id, position) => update(id, { position: Math.max(0, Math.floor(position) || 0) });
export const rename = (id, title) => update(id, { title: String(title || '').trim().slice(0, 200) });

function deleteContent(id) {
  return Filesystem.deleteFile({ path: `${DIR}/${id}.json`, directory: Directory.Data }).catch(() => {});
}

export async function remove(id) {
  const list = await ensure();
  const index = list.findIndex((doc) => doc.id === id);
  if (index < 0) return;
  list.splice(index, 1);
  save(list);
  await deleteContent(id);
}
