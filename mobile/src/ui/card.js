// Cartão do versículo para publicar (Instagram, WhatsApp, Facebook…).
// O editor é o mesmo do QuickWord do desktop (src/modules/quickword/quickword-card.js):
// modelos, fonte, tamanho, fundos em imagem com filtros, degradês, molduras e figuras.
// Aqui ficam só as peças do telemóvel: fundos (os do app e as imagens do aparelho), textos,
// e o envio da imagem pelo compartilhar do Android.

import '../../../src/modules/quickword/quickword-card.js';
import QW_TEXTS from '../../../src/shared/i18n/quickword.js';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { el as mobileEl, icon, pushPage, toast, confirmDialog } from './dom';
import * as bible from '../core/bible';
import * as data from '../core/data';
import * as storage from '../core/storage';
import { label, bookName } from '../core/refs';
import { shareImage, copy } from '../core/native';

// Fundos incluídos (os mesmos ficheiros do desktop, copiados para www/share-backgrounds no build)
const BUILTIN = ['esperanca', 'amanhecer', 'mar', 'floresta', 'deserto', 'flores', 'ceu', 'agua',
  'oliveira', 'textura', 'bruma', 'nuvens', 'jardim', 'costa', 'chuva', 'campo'];

// Textos do desktop, com os poucos que mudam no telemóvel
const OVERRIDES = {
  'qw.card.addImage': 'Sua imagem',
  'qw.card.addImageTitle': 'Usar uma foto do aparelho',
  'qw.card.yourImage': 'Sua imagem',
  'qw.card.fontsBundled': 'Incluídas no app',
  'qw.card.fontsSystem': 'Do aparelho',
  'qw.card.confirmRemoveImage': 'Remover esta imagem dos seus fundos?'
};
function t(key, vars = {}) {
  const text = OVERRIDES[key] ?? QW_TEXTS.pt[key] ?? key;
  return String(text).replace(/\{(\w+)\}/g, (_m, name) => (vars[name] ?? `{${name}}`));
}

// O editor usa o el() e os ícones do desktop: estes imitam-nos
function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([key, value]) => {
    if (value === undefined || value === null || value === false) return;
    if (key === 'class') node.className = value;
    else if (key === 'icon') return;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  });
  (Array.isArray(children) ? children : [children]).forEach((child) => {
    if (child === null || child === undefined || child === false) return;
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  });
  if (attrs?.icon) node.prepend(icon(attrs.icon, 16));
  return node;
}
window.QWIcons = window.QWIcons || { svg: (name) => icon(name, 16) };

// ---------- fundos do usuário (fotos do aparelho, guardadas na pasta do app) ----------
const BG_DIR = 'quickverse/backgrounds';
const USER_RE = /^user:[a-f0-9-]{36}\.jpg$/;

async function userList() {
  return storage.load('card-backgrounds', []);
}

function resizeTo(image, max) {
  const scale = Math.min(1, max / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', max > 1000 ? 0.9 : 0.8);
}

function pickImage() {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
    input.style.display = 'none';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) { resolve(null); return; }
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => { resolve(image); setTimeout(() => URL.revokeObjectURL(url), 1000); };
      image.onerror = () => { resolve(false); URL.revokeObjectURL(url); };
      image.src = url;
    });
    document.body.appendChild(input);
    input.click();
  });
}

const api = {
  async shareBackgrounds() {
    const builtin = BUILTIN.map((name) => ({ id: `builtin:${name}.jpg`, name, src: `share-backgrounds/${name}.jpg` }));
    const user = (await userList()).map((item) => ({ id: item.id, thumb: item.thumb }));
    return { builtin, user };
  },
  async shareBgGet(id) {
    const value = String(id || '');
    if (value.startsWith('builtin:')) {
      const name = value.slice(8);
      return /^[\w-]+\.(jpe?g|png|webp)$/i.test(name) ? `share-backgrounds/${name}` : null;
    }
    if (!USER_RE.test(value)) return null;
    try {
      const file = await Filesystem.readFile({ path: `${BG_DIR}/${value.slice(5)}`, directory: Directory.Data });
      const base64 = typeof file.data === 'string' ? file.data : await blobToBase64(file.data);
      return `data:image/jpeg;base64,${base64}`;
    } catch (error) {
      console.error(error);
      return null;
    }
  },
  async shareBgImport() {
    const image = await pickImage();
    if (image === null) return { ok: false, canceled: true };
    if (!image) return { ok: false };
    const name = `${data.uuid()}.jpg`;
    const full = resizeTo(image, 2400);
    try {
      await Filesystem.mkdir({ path: BG_DIR, directory: Directory.Data, recursive: true }).catch(() => {});
      await Filesystem.writeFile({ path: `${BG_DIR}/${name}`, data: full.split(',')[1], directory: Directory.Data });
    } catch (error) {
      console.error(error);
      return { ok: false };
    }
    const list = await userList();
    storage.save('card-backgrounds', [{ id: `user:${name}`, thumb: resizeTo(image, 320) }, ...list]);
    return { ok: true, id: `user:${name}` };
  },
  async shareBgDelete(id) {
    if (!USER_RE.test(String(id))) return;
    await Filesystem.deleteFile({ path: `${BG_DIR}/${String(id).slice(5)}`, directory: Directory.Data }).catch(() => {});
    storage.save('card-backgrounds', (await userList()).filter((item) => item.id !== id));
  },
  confirm: (message) => confirmDialog(message, { ok: 'Remover', danger: true })
};

function blobToBase64(blob) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(blob);
  });
}

// ---------- página do cartão ----------

/** Abre o editor do cartão para os versículos escolhidos */
export async function openCard(bookId, chapter, verseNumbers) {
  const state = { version: data.settings().version, verses: [] };
  const reference = () => label(bookId, chapter, verseNumbers);
  const text = () => state.verses.map((v) => v.text.trim()).join(' ').replace(/[[\]]/g, '').replace(/\s+/g, ' ').trim();

  async function load() {
    state.verses = await bible.getVerses(state.version, bookId, chapter, verseNumbers).catch(() => []);
  }
  await load();
  if (!state.verses.length) { toast('Versículo não encontrado nesta versão'); return; }

  const editor = window.QWCard.create({
    api, el, t, toast,
    brand: 'QuickVerse',
    getData: () => (state.verses.length ? { text: text(), label: reference(), version: state.version } : null)
  });

  const share = async () => {
    const canvas = editor.getCanvas();
    if (!canvas) return;
    try {
      await shareImage(`${bookName(bookId)} ${chapter}`, canvas.toDataURL('image/png'));
    } catch (error) {
      console.error(error);
      toast('Não foi possível compartilhar a imagem');
    }
  };

  const versionPick = mobileEl('select', { class: 'field card-version', 'aria-label': 'Versão' },
    bible.BIBLE_VERSIONS.map((v) => mobileEl('option', { value: v.id, text: `${v.id} — ${v.name}` })));
  versionPick.value = state.version;
  versionPick.addEventListener('change', async () => {
    const previous = state.version;
    state.version = versionPick.value;
    await load();
    if (!state.verses.length) {
      toast(`${reference()} não existe em ${state.version}`);
      state.version = previous;
      versionPick.value = previous;
      await load();
    }
    editor.redraw();
  });

  pushPage({
    title: 'Cartão do versículo',
    className: 'card-page',
    actions: [{ icon: 'share', label: 'Compartilhar imagem', onclick: share }],
    render: async (body) => {
      const preview = mobileEl('div', { class: 'card-preview' });
      const inspector = mobileEl('div', { class: 'card-inspector' });
      body.appendChild(mobileEl('div', { class: 'card-layout' }, [
        mobileEl('div', { class: 'card-left' }, [
          preview,
          mobileEl('div', { class: 'card-tools' }, [
            mobileEl('span', { class: 'card-ref', text: reference() }),
            versionPick
          ]),
          editor.formatSwitch(),
          mobileEl('div', { class: 'card-actions' }, [
            mobileEl('button', { class: 'btn primary', onclick: share }, [icon('share', 18), mobileEl('span', { text: 'Compartilhar imagem' })]),
            mobileEl('button', { class: 'btn ghost', onclick: async () => { await copy(`“${text()}”\n— ${reference()} (${state.version})`); toast('Texto copiado'); } }, [icon('copy', 18), mobileEl('span', { text: 'Copiar texto' })])
          ]),
          mobileEl('p', { class: 'muted small', text: 'Arraste as figuras no próprio cartão. O desenho fica guardado para a próxima vez.' })
        ]),
        inspector
      ]));
      editor.mountPreview(preview);
      await editor.mountInspector(inspector);
    }
  });
}
