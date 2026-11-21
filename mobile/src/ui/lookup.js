// Consulta de versículos vinda de fora (o equivalente ao Ctrl+Alt+A do desktop):
// texto selecionado num navegador, PDF ou documento -> menu "QuickVerse", ou Compartilhar -> QuickVerse.
// Mostra cada referência encontrada no texto, com o versículo, e deixa voltar ao app de origem.

import { Capacitor, registerPlugin } from '@capacitor/core';
import { el, clear, icon, openSheet, toast, verseNodes } from './dom';
import * as bible from '../core/bible';
import * as data from '../core/data';
import { findReferences, label } from '../core/refs';
import { copy, paste } from '../core/native';
import { addToSheet, citation } from './actions';
import * as speech from '../core/speech';

const Lookup = registerPlugin('QVLookup');
const native = Capacitor.isNativePlatform();

/** Liga a consulta: texto à espera ao abrir o app e o que chegar depois */
export function startLookup(app) {
  if (!native) return;
  const take = async () => {
    try {
      const { text, source } = await Lookup.takePending();
      if (source === 'clipboard') {
        // Bloco dos Ajustes rápidos ou atalho do ícone: o que estiver copiado
        const copied = await clipboardWhenFocused();
        if (copied) showLookup(copied, { app, fromOutside: true, source });
        else toast('Copie primeiro um texto com a referência (ex.: Jo 3:16) e toque de novo');
        return;
      }
      if (text) showLookup(text, { app, fromOutside: true, source });
    } catch (error) {
      console.error(error);
    }
  };
  Lookup.addListener('text', () => take());
  take();
}

/** O Android só deixa ler a área de transferência com o app em primeiro plano e com foco */
async function clipboardWhenFocused() {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  for (let i = 0; i < 15 && !document.hasFocus(); i += 1) await wait(100);
  let text = (await paste()).trim();
  if (!text) { await wait(500); text = (await paste()).trim(); }
  return text;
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
