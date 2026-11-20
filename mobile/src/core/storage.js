// Dados do utilizador em ficheiros JSON na pasta privada do app (Directory.Data).
// No navegador (testes), o plugin Filesystem usa IndexedDB, por isso o mesmo código serve.
// Tudo fica em memória; as gravações são agrupadas e feitas por ficheiro temporário + rename.

import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';

const DIR = 'quickverse';
const cache = new Map();
const timers = new Map();
const writing = new Map();

async function readFile(path) {
  const result = await Filesystem.readFile({ path, directory: Directory.Data, encoding: Encoding.UTF8 });
  return typeof result.data === 'string' ? result.data : await result.data.text();
}

export async function init() {
  try {
    await Filesystem.mkdir({ path: DIR, directory: Directory.Data, recursive: true });
  } catch (error) {
    // já existe
  }
}

/** Lê um ficheiro para memória (uma vez); devolve o valor por omissão se não existir ou estiver estragado */
export async function load(name, fallback) {
  if (cache.has(name)) return cache.get(name);
  let value = fallback;
  for (const path of [`${DIR}/${name}.json`, `${DIR}/${name}.json.tmp`]) {
    try {
      const parsed = JSON.parse(await readFile(path));
      if (parsed !== null && typeof parsed === typeof fallback) { value = parsed; break; }
    } catch (error) {
      // segue para o próximo candidato
    }
  }
  cache.set(name, value);
  return value;
}

export function get(name) {
  return cache.get(name);
}

async function write(name) {
  const data = JSON.stringify(cache.get(name));
  const path = `${DIR}/${name}.json`;
  const tmp = `${path}.tmp`;
  await Filesystem.writeFile({ path: tmp, data, directory: Directory.Data, encoding: Encoding.UTF8 });
  try {
    await Filesystem.deleteFile({ path, directory: Directory.Data });
  } catch (error) {
    // primeira gravação
  }
  await Filesystem.rename({ from: tmp, to: path, directory: Directory.Data, toDirectory: Directory.Data });
}

/** Marca o ficheiro para gravar (agrupa alterações seguidas) */
export function save(name, value, delay = 400) {
  if (value !== undefined) cache.set(name, value);
  clearTimeout(timers.get(name));
  timers.set(name, setTimeout(() => flush(name), delay));
}

export async function flush(name) {
  if (!name) {
    await Promise.all([...timers.keys()].map((key) => flush(key)));
    return;
  }
  clearTimeout(timers.get(name));
  timers.delete(name);
  const previous = writing.get(name) || Promise.resolve();
  const next = previous.then(() => write(name)).catch((error) => console.error('[storage]', name, error));
  writing.set(name, next);
  await next;
}

/** Cópia de tudo (para backup) */
export function snapshot(names) {
  const out = {};
  names.forEach((name) => { if (cache.has(name)) out[name] = cache.get(name); });
  return out;
}
