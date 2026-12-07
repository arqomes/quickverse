// Consulta de versículos vinda de fora (o equivalente ao Ctrl+Alt+A do desktop):
// texto selecionado num navegador, PDF ou documento -> menu "QuickVerse", ou Compartilhar -> QuickVerse.
// Mostra cada referência encontrada no texto, com o versículo, e deixa voltar ao app de origem.

import { Capacitor, registerPlugin } from '@capacitor/core';
import { el, clear, icon, openSheet, toast, verseNodes } from './dom';
import * as bible from '../core/bible';
import * as data from '../core/data';
import { findReferences, label } from '../core/refs';
import { copy } from '../core/native';
import { addToSheet, citation } from './actions';
import * as speech from '../core/speech';
import { openFile } from './docreader';
import { ERRORS as DOC_ERRORS } from '../core/docs-extract';

const Lookup = registerPlugin('QVLookup');
const native = Capacitor.isNativePlatform();

/** Liga a consulta: texto à espera ao abrir o app e o que chegar depois */
export function startLookup(app) {
  if (!native) return;
  setAutoLookup(data.settings().lookupClipboard !== false);
  const take = async () => {
    try {
      const { text, source } = await Lookup.takePending();
      if (source === 'clipboard' && !text) {
        toast('Copie primeiro um texto com a referência (ex.: Jo 3:16) e toque de novo');
        return;
      }
      if (!text) return;
      // Copiou noutro app e voltou ao QuickVerse (como o Ctrl+Alt+A): só se houver referências
      if (source === 'copied' && (!findReferences(text).length || document.querySelector('.lookup-sheet'))) return;
      showLookup(text, { app, fromOutside: true, source });
    } catch (error) {
      console.error(error);
    }
  };
  Lookup.addListener('text', () => take());
  take();
  // Documento vindo de "Abrir com" / "Compartilhar" (PDF, Word, EPUB…): abre no leitor de documentos
  const takeFile = async () => {
    try {
      const file = await Lookup.takePendingFile();
      if (file?.error) { toast(DOC_ERRORS[file.error] || DOC_ERRORS.invalid, 4000); return; }
      if (!file?.path) return;
      const response = await fetch(Capacitor.convertFileSrc(file.path));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      openFile({ name: file.name, bytes: new Uint8Array(await response.arrayBuffer()) });
    } catch (error) {
      console.error(error);
      toast(DOC_ERRORS.invalid, 4000);
    }
  };
  Lookup.addListener('file', () => takeFile());
  takeFile();
}

/** Consultar sozinho o que foi copiado ao voltar ao app (o Android lê-o quando a janela ganha o foco) */
export function setAutoLookup(enabled) {
  if (native) Lookup.setAuto({ enabled }).catch(() => {});
}

/** Folha com as referências do texto (também usada pelo botão "Colar e consultar" da busca) */
export function showLookup(text, { app, fromOutside = false } = {}) {
  const refs = findReferences(text);
  let versionId = data.settings().version;
  const sheet = openSheet({
    title: refs.length ? (refs.length === 1 ? 'Consulta' : `Consulta · ${refs.length} referências`) : 'Consulta',
    tall: refs.length > 1,
    className: 'lookup-sheet',
    content: (body) => {
      const draw = async () => {
        clear(body);
        if (!refs.length) {
          body.append(
            el('p', { class: 'muted', text: 'Não encontrei nenhuma referência bíblica neste texto:' }),
            el('blockquote', { class: 'xref-source', text: text.length > 400 ? `${text.slice(0, 400)}…` : text }),
            el('div', { class: 'dialog-actions' }, [
              el('button', { class: 'btn primary', onclick: () => { sheet.close(); app.searchWords?.(text.slice(0, 120)); } }, [icon('search', 18), el('span', { text: 'Buscar estas palavras na Bíblia' })])
            ])
          );
          return;
        }
        const versions = el('div', { class: 'chips lookup-versions' }, bible.BIBLE_VERSIONS.map((v) => el('button', {
          class: `chip ${v.id === versionId ? '' : 'off'}`, text: v.id,
          onclick: () => { versionId = v.id; draw(); }
        })));
        body.appendChild(versions);
        for (const ref of refs) {
          const name = label(ref.bookId, ref.chapter, ref.verses);
          const card = el('div', { class: 'lookup-card' });
          body.appendChild(card);
          const verses = ref.verses.length
            ? await bible.getVerses(versionId, ref.bookId, ref.chapter, ref.verses).catch(() => [])
            : (await bible.getChapter(versionId, ref.bookId, ref.chapter).catch(() => [])).slice(0, 40);
          const textBox = el('p', { class: 'lookup-text' });
          if (!verses.length) textBox.append(el('span', { class: 'muted', text: `Não está em ${versionId}.` }));
          verses.forEach((v) => textBox.append(...(verses.length > 1 ? [el('sup', { text: v.verse })] : []), ...verseNodes(v.text), ' '));
          card.append(
            el('div', { class: 'lookup-head' }, [el('b', { text: name }), el('small', { class: 'muted', text: versionId })]),
            textBox,
            el('div', { class: 'lookup-actions' }, [
              el('button', { class: 'chip', onclick: async () => { await copy(citation(verses, name, versionId)); toast('Copiado'); } }, [icon('copy', 14), el('span', { text: 'Copiar' })]),
              el('button', { class: 'chip', onclick: () => speech.play({ owner: 'lookup', title: name, language: bible.getVersion(versionId)?.language || 'pt', items: [{ text: speech.speakableRef(name) + '.' }, ...verses.flatMap((v) => speech.itemsFrom(v.text))] }) }, [icon('sound', 14), el('span', { text: 'Ouvir' })]),
              el('button', { class: 'chip', onclick: () => { sheet.close(); addToSheet(ref.bookId, ref.chapter, ref.verses.length ? ref.verses : verses.map((v) => v.verse)); } }, [icon('plus', 14), el('span', { text: 'Adicionar a…' })]),
              el('button', { class: 'chip', onclick: () => { sheet.close(); app.goTo({ bookId: ref.bookId, chapter: ref.chapter, verses: ref.verses }); } }, [icon('book', 14), el('span', { text: 'Abrir na Bíblia' })])
            ])
          );
        }
        if (fromOutside) {
          body.appendChild(el('div', { class: 'dialog-actions' }, [
            el('button', { class: 'btn ghost', onclick: () => { sheet.close(); Lookup.backToSource().catch(() => {}); } }, [icon('back', 18), el('span', { text: 'Voltar ao texto' })])
          ]));
        }
      };
      draw();
    }
  });
}

/** Botão flutuante por cima dos outros apps: { supported, enabled, permitted } */
export async function bubbleStatus() {
  if (!native) return { enabled: false, permitted: false, supported: false };
  try {
    return { supported: true, ...(await Lookup.bubbleStatus()) };
  } catch (error) {
    return { enabled: false, permitted: false, supported: false };
  }
}

/** Liga/desliga o botão flutuante; sem a permissão, o Android abre a página onde ela se dá */
export async function setBubble(enabled) {
  if (!native) return { enabled: false, permitted: false, supported: false };
  try {
    return { supported: true, ...(await Lookup.setBubble({ enabled })) };
  } catch (error) {
    console.error(error);
    return { enabled: false, permitted: false, supported: false };
  }
}

/** Pôr o bloco "Consultar versículo" na cortina do Android (pede confirmação ao usuário) */
export async function requestTile() {
  if (!native) return { supported: false };
  try {
    return await Lookup.requestTile();
  } catch (error) {
    console.error(error);
    return { supported: false };
  }
}
