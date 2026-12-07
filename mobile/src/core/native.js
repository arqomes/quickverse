// Funções do aparelho (Capacitor), com alternativa no navegador para testes

import { Capacitor } from '@capacitor/core';
import { Clipboard } from '@capacitor/clipboard';
import { Share } from '@capacitor/share';
import { App } from '@capacitor/app';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { Browser } from '@capacitor/browser';

export const isNative = Capacitor.isNativePlatform();

export async function copy(text) {
  await Clipboard.write({ string: text });
}

/** Texto da área de transferência (consulta: copiar a referência noutro app e colar aqui) */
export async function paste() {
  try {
    const { value, type } = await Clipboard.read();
    return /^text/.test(type || 'text/plain') ? String(value || '') : '';
  } catch (error) {
    return '';
  }
}

export async function shareText(text, title = 'QuickVerse') {
  try {
    if (isNative || navigator.share) {
      await Share.share({ title, text, dialogTitle: title });
      return true;
    }
  } catch (error) {
    if (/cancel/i.test(String(error?.message || error))) return false;
  }
  await copy(text);
  return 'copied';
}

const safeName = (name) => String(name || 'QuickVerse').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'QuickVerse';

/** Envia um ficheiro de texto (.qwshare, backup) pela folha de partilha do Android */
export async function shareFile(name, ext, text) {
  const filename = `${safeName(name)}.${ext}`;
  if (!isNative) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: filename });
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return true;
  }
  const written = await Filesystem.writeFile({ path: filename, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
  try {
    await Share.share({ title: filename, files: [written.uri], dialogTitle: filename });
  } catch (error) {
    if (!/cancel/i.test(String(error?.message || error))) throw error;
  }
  return true;
}

/** Compartilhar uma imagem PNG (cartão do versículo): WhatsApp, Instagram, galeria… */
export async function shareImage(name, dataUrl) {
  const filename = `${safeName(name)}.png`;
  if (!isNative) {
    const link = Object.assign(document.createElement('a'), { href: dataUrl, download: filename });
    document.body.appendChild(link);
    link.click();
    link.remove();
    return true;
  }
  const written = await Filesystem.writeFile({ path: filename, data: String(dataUrl).split(',')[1], directory: Directory.Cache });
  try {
    await Share.share({ title: name, files: [written.uri], dialogTitle: 'Compartilhar o cartão' });
  } catch (error) {
    if (!/cancel/i.test(String(error?.message || error))) throw error;
  }
  return true;
}

/** Escolher um ficheiro (.qwshare ou backup) e devolver o texto */
/** Escolher um arquivo qualquer (binário): { name, type, bytes } ou { error: 'tooLarge' } ou null */
export function pickFile({ accept = '*/*', maxBytes = 60 * 1024 * 1024 } = {}) {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept });
    input.style.display = 'none';
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) return resolve(null);
      if (file.size > maxBytes) return resolve({ error: 'tooLarge' });
      resolve({ name: file.name, type: file.type, bytes: new Uint8Array(await file.arrayBuffer()) });
    });
    input.addEventListener('cancel', () => { input.remove(); resolve(null); });
    // WebViews antigas não avisam quando se cancela: o input fica e é apagado na próxima vez
    document.querySelectorAll('input[data-picker]').forEach((old) => old.remove());
    input.dataset.picker = '1';
    document.body.appendChild(input);
    input.click();
  });
}

export function pickTextFile() {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.qwshare,.json,application/json,application/octet-stream,*/*' });
    input.style.display = 'none';
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) return resolve(null);
      if (file.size > 20 * 1024 * 1024) return resolve({ error: 'tooLarge' });
      resolve({ name: file.name, text: await file.text() });
    });
    document.body.appendChild(input);
    input.click();
  });
}

export function onBack(handler) {
  if (!isNative) return;
  App.addListener('backButton', () => {
    if (!handler()) App.exitApp();
  });
}

export function onPause(handler) {
  if (isNative) App.addListener('pause', handler);
  document.addEventListener('visibilitychange', () => { if (document.hidden) handler(); });
}

export async function setStatusBar(dark, color) {
  if (!isNative) return;
  try {
    await StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light });
    await StatusBar.setBackgroundColor({ color });
  } catch (error) {
    // Android 15+ (edge-to-edge) ignora a cor; o CSS trata das margens
  }
}

export function hideSplash() {
  if (isNative) SplashScreen.hide().catch(() => {});
}

/** Abre um link fora do app: https no navegador (Custom Tab), mailto no app de e-mail */
export async function openExternal(url) {
  if (/^https:\/\//i.test(url)) {
    if (isNative) await Browser.open({ url });
    else window.open(url, '_blank', 'noopener');
    return;
  }
  if (/^mailto:/i.test(url)) window.location.href = url;
}
