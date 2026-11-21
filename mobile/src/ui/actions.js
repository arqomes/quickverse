// Ações sobre versículos: copiar, partilhar, comparar, comentário, "Adicionar a…"
// e a folha que mostra o texto de uma referência guardada num sermão ou estudo.

import { el, openSheet, toast, clear, verseNodes, plainVerse, richText, emptyState, icon, formatDate } from './dom';
import * as bible from '../core/bible';
import * as data from '../core/data';
import { label, parse, bookName } from '../core/refs';
import { chapterCommentary } from '../core/commentary';
import { copy, shareText } from '../core/native';
import * as speech from '../core/speech';
import { xrefLabel, xrefVerses, XREF_ATTRIBUTION } from '../core/xrefs';

let app = null;   // { goTo, switchTab, openSermon, openTheme, openDocument }
export function bindApp(api) { app = api; }

/** Texto para copiar/partilhar, no formato do cartão do desktop */
export function citation(verses, ref, versionId) {
  const text = verses.map((v) => plainVerse(v.text).trim()).join(' ').replace(/\s+/g, ' ');
  return `“${text}”\n— ${ref} (${versionId})`;
}

export async function copyVerses(bookId, chapter, verseNumbers, versionId) {
  const verses = await bible.getVerses(versionId, bookId, chapter, verseNumbers);
  await copy(citation(verses, label(bookId, chapter, verseNumbers), versionId));
  toast('Copiado');
}

export async function shareVerses(bookId, chapter, verseNumbers, versionId) {
  const ref = label(bookId, chapter, verseNumbers);
  const verses = await bible.getVerses(versionId, bookId, chapter, verseNumbers);
  const result = await shareText(citation(verses, ref, versionId), ref);
  if (result === 'copied') toast('Copiado (compartilhamento indisponível aqui)');
}

// ---------- comparar versões ----------

export function compareSheet(bookId, chapter, verseNumbers) {
  const ref = label(bookId, chapter, verseNumbers);
  openSheet({
    title: `Comparar · ${ref}`,
    tall: true,
    content: async (body, sheet) => {
      const settings = data.settings();
      const chosen = settings.compare.length ? settings.compare : bible.BIBLE_VERSIONS.map((v) => v.id);
      const ids = [settings.version, ...chosen.filter((id) => id !== settings.version)];
      const list = el('div', { class: 'compare-list' });
      body.appendChild(list);
      for (const id of ids) {
        const version = bible.getVersion(id);
        const card = el('button', {
          class: `compare-card ${id === settings.version ? 'current' : ''}`,
          onclick: () => { sheet.close(); app.setVersion(id); }
        }, [el('div', { class: 'compare-version' }, [el('b', { text: id }), el('span', { text: version?.name || '' })])]);
        list.appendChild(card);
        try {
          const verses = await bible.getVerses(id, bookId, chapter, verseNumbers);
          card.appendChild(verses.length
            ? el('p', { class: 'compare-text' }, verses.flatMap((v) => [
              verseNumbers.length > 1 ? el('sup', { text: v.verse }) : null, ...verseNodes(v.text), ' '
            ]))
            : el('p', { class: 'muted', text: 'Esta versão não tem este texto.' }));
        } catch (error) {
          card.appendChild(el('p', { class: 'muted', text: 'Não foi possível carregar.' }));
        }
      }
      body.appendChild(el('button', { class: 'btn ghost block', text: 'Escolher versões da comparação', onclick: () => { sheet.close(); app.openCompareSettings(); } }));
    }
  });
}

// ---------- comentário ----------

export async function commentarySheet(bookId, chapter, verse) {
  const commentary = await chapterCommentary(bookId, chapter);
  if (!commentary) return toast('Sem comentário para este capítulo');
  const verses = Object.keys(commentary.verses || {}).map(Number).sort((a, b) => a - b);
  let current = verses.includes(Number(verse)) ? Number(verse) : verses[0];
  openSheet({
    title: 'Comentário',
    tall: true,
    className: 'commentary-sheet',
    content: (body, sheet) => {
      const render = () => {
        clear(body);
        const text = commentary.verses[String(current)] || '';
        const index = verses.indexOf(current);
        sheet.setTitle(`Comentário · ${bookName(bookId)} ${chapter}:${current}`);
        const mine = speech.isActive('commentary');
        body.append(
          el('button', { class: 'btn ghost listen-row', dataset: { on: mine ? '1' : '0' }, onclick: () => (mine ? speech.stop('commentary') : listenCommentary()) }, [
            icon(mine ? 'stop' : 'sound', 18), el('span', { text: mine ? 'Parar a leitura' : 'Ouvir a partir deste versículo' })
          ]),
          el('div', { class: 'commentary-text' }, text.split(/\n{2,}/).map((part) => el('p', {}, richText(part)))),
          el('div', { class: 'commentary-nav' }, [
            el('button', { class: 'btn ghost', disabled: index <= 0, text: index > 0 ? `‹ ${chapter}:${verses[index - 1]}` : '‹', onclick: () => { current = verses[index - 1]; render(); body.scrollTop = 0; } }),
            el('button', { class: 'btn ghost', text: 'Ver no texto', onclick: () => { sheet.close(); app.goTo({ bookId, chapter, verses: [current] }); } }),
            el('button', { class: 'btn ghost', disabled: index >= verses.length - 1, text: index < verses.length - 1 ? `${chapter}:${verses[index + 1]} ›` : '›', onclick: () => { current = verses[index + 1]; render(); body.scrollTop = 0; } })
          ]),
          commentary.source ? el('details', { class: 'commentary-source' }, [
            el('summary', { text: 'Fontes' }),
            el('p', {}, richText(commentary.source))
          ]) : null
        );
      };
      // Lê, versículo a versículo: o texto bíblico e o comentário; a folha acompanha
      const listenCommentary = async () => {
        const versionId = data.settings().version;
        const from = verses.indexOf(current);
        const items = [];
        for (const v of verses.slice(from)) {
          const [verseData] = await bible.getVerses(versionId, bookId, chapter, [v]).catch(() => []);
          items.push({ verse: v, text: `${bookName(bookId)}, capítulo ${chapter}, versículo ${v}.` });
          if (verseData) items.push(...speech.itemsFrom(verseData.text, { verse: v }));
          items.push({ verse: v, text: 'Comentário.' });
          items.push(...speech.itemsFrom(commentary.verses[String(v)] || '', { verse: v }));
        }
        speech.play({
          owner: 'commentary',
          title: `Comentário · ${bookName(bookId)} ${chapter}`,
          language: bible.getVersion(versionId)?.language || 'pt',
          items,
          onItem: (item) => {
            if (sheet.closed || !item.verse || item.verse === current) return;
            current = item.verse;
            render();
            body.scrollTop = 0;
          },
          onEnd: () => { if (!sheet.closed) render(); }
        });
        render();
      };
      const unsubscribe = speech.subscribe(() => {
        if (sheet.closed) { unsubscribe(); return; }
        const button = body.querySelector('.listen-row');
        const mine = speech.isActive('commentary');
        if (button && (button.dataset.on === '1') !== mine) render();
      });
      render();
    }
  });
}

// ---------- referências cruzadas ----------

/** Todas as referências de um versículo, com o texto de cada uma (na versão do leitor) */
export async function xrefSheet(bookId, chapter, verse, list, focusIndex = null) {
  const versionId = data.settings().version;
  const [source] = await bible.getVerses(versionId, bookId, chapter, [verse]).catch(() => []);
  openSheet({
    title: `Referências · ${bookName(bookId)} ${chapter}:${verse}`,
    tall: true,
    content: (body, sheet) => {
      if (source) body.appendChild(el('blockquote', { class: 'xref-source' }, verseNodes(source.text)));
      body.appendChild(el('p', { class: 'muted small', text: `${list.length} ${list.length === 1 ? 'referência' : 'referências'}, da mais votada para a menos votada. Toque para abrir.` }));
      const items = list.map((x, index) => {
        const text = el('p', { class: 'xref-text muted', text: '…' });
        const item = el('button', {
          class: `xref-item${index === focusIndex ? ' focus' : ''}`,
          onclick: () => { sheet.close(); app.goTo({ bookId: x.bookId, chapter: x.chapter, verses: xrefVerses(x) }); }
        }, [el('b', { text: xrefLabel(x, true) }), text]);
        body.appendChild(item);
        return { x, text };
      });
      body.appendChild(el('p', { class: 'muted small attribution', text: XREF_ATTRIBUTION }));
      // Texto aos poucos (os mais votados primeiro), sem bloquear a folha
      (async () => {
        for (const { x, text } of items) {
          if (sheet.closed) return;
          const verses = await bible.getVerses(versionId, x.bookId, x.chapter, xrefVerses(x)).catch(() => []);
          clear(text);
          text.classList.remove('muted');
          if (!verses.length) { text.textContent = `Não está em ${versionId}.`; text.classList.add('muted'); continue; }
          verses.forEach((v) => text.append(...(verses.length > 1 ? [el('sup', { text: v.verse })] : []), ...verseNodes(v.text), ' '));
        }
      })();
      if (focusIndex !== null) requestAnimationFrame(() => body.querySelector('.xref-item.focus')?.scrollIntoView({ block: 'center' }));
    }
  });
}

// ---------- adicionar a sermão / estudo / documento ----------

const KIND_LABELS = {
  sermon: { title: 'Sermão', plural: 'Seus sermões', create: 'Novo sermão', icon: 'mic' },
  theme: { title: 'Estudo', plural: 'Seus estudos', create: 'Novo estudo', icon: 'tag' },
  doc: { title: 'Documento', plural: 'Seus documentos', create: 'Novo documento', icon: 'file' }
};

function targetName(kind, item) {
  if (kind === 'sermon') return item.title || item.mainText || 'Sermão sem título';
  if (kind === 'theme') return item.name || 'Estudo sem nome';
  return item.title || 'Documento sem título';
}

function targetMeta(kind, item) {
  const when = `alterado em ${formatDate(item.updatedAt)}`;
  if (kind === 'sermon') {
    const refs = item.blocks.reduce((n, b) => n + b.refs.length, 0);
    const extra = item.title && item.mainText ? `${item.mainText} · ` : '';
    return `${extra}${refs} ${refs === 1 ? 'referência' : 'referências'} · ${when}`;
  }
  if (kind === 'theme') return `${item.refs.length} ${item.refs.length === 1 ? 'referência' : 'referências'} · ${when}`;
  return when;
}

export function addToSheet(bookId, chapter, verseNumbers) {
  const ref = label(bookId, chapter, verseNumbers);
  const versionId = data.settings().version;
  openSheet({
    title: `Adicionar ${ref} a…`,
    tall: true,
    content: (body, sheet) => {
      const run = async (kind, id, blockId) => {
        // Sermão com mais de uma parte: perguntar em qual entra o versículo
        if (kind === 'sermon' && id && blockId === undefined) {
          const sermon = data.sermons.get(id);
          if (sermon?.blocks.length > 1) return chooseBlock(sermon);
        }
        const verses = await bible.getVerses(versionId, bookId, chapter, verseNumbers);
        const result = data.addTo({ kind, id, blockId, ref, version: versionId, verses });
        sheet.close();
        if (!result.ok) return toast('Não foi possível adicionar');
        const name = result.name || KIND_LABELS[kind].title;
        toast(result.already ? `Já estava em “${name}”` : result.created ? `Criado: “${name}”` : `Adicionado a “${name}”`);
      };
      const chooseBlock = (sermon) => {
        clear(body);
        sheet.setTitle(`Em que parte de “${targetName('sermon', sermon)}”?`);
        // sugere a primeira parte ainda sem referências
        const suggested = sermon.blocks.find((b) => !b.refs.length)?.id;
        let pointNo = 0;
        const list = el('div', { class: 'target-list' }, [
          ...sermon.blocks.map((block) => {
            const kindName = data.BLOCK_LABELS[block.type] || 'Parte';
            const name = block.type === 'point' ? `${kindName} ${++pointNo}` : kindName;
            const already = block.refs.includes(ref);
            const meta = already ? `${ref} já está aqui`
              : block.refs.length ? block.refs.join(' · ') : block.body ? block.body.slice(0, 80) : 'vazia';
            return el('button', { class: `target${block.id === suggested ? ' suggested' : ''}`, onclick: () => run('sermon', sermon.id, block.id) }, [
              el('span', { class: `block-badge t-${block.type}`, text: name.slice(0, 1) }),
              el('span', { class: 'target-text' }, [
                el('span', { class: 'target-name', text: block.title ? `${name}: ${block.title}` : name }),
                el('small', { class: 'target-meta', text: meta })
              ]),
              icon(already ? 'check' : 'plus', 18)
            ]);
          }),
          el('button', { class: 'target new', onclick: () => run('sermon', sermon.id, 'new') }, [icon('plus', 18), el('span', { text: 'Nova parte (Ponto)' })])
        ]);
        body.append(
          el('p', { class: 'muted small sheet-hint', text: 'No esboço, o texto do versículo aparece embaixo da referência.' }),
          list,
          el('button', { class: 'btn ghost block', onclick: () => { sheet.setTitle(`Adicionar ${ref} a…`); clear(body); drawTargets(); } }, [icon('left', 18), el('span', { text: 'Voltar' })])
        );
      };
      const drawTargets = () => {
        const stores = { sermon: data.sermons, theme: data.themes, doc: data.documents };
        Object.entries(KIND_LABELS).forEach(([kind, info]) => {
          const items = stores[kind].recent().slice(0, 8);
          body.appendChild(el('h3', { class: 'sheet-section', text: items.length ? `${info.plural} (${stores[kind].all().length})` : info.title }));
          // Os existentes vêm primeiro (o mais recente no topo); criar um novo fica no fim
          const list = el('div', { class: 'target-list' }, [
            ...items.map((item) => el('button', { class: 'target', onclick: () => run(kind, item.id) }, [
              icon(info.icon, 18),
              el('span', { class: 'target-text' }, [
                el('span', { class: 'target-name', text: targetName(kind, item) }),
                el('small', { class: 'target-meta', text: targetMeta(kind, item) })
              ]),
              icon('plus', 18)
            ])),
            el('button', { class: 'target new', onclick: () => run(kind, null) }, [icon('plus', 18), el('span', { text: info.create })])
          ]);
          body.appendChild(list);
        });
      };
      drawTargets();
    }
  });
}

// ---------- texto de uma referência (sermões, estudos, favoritos) ----------

export async function refText(ref, versionId = data.settings().version) {
  const parsed = parse(ref);
  if (!parsed) return null;
  const verses = await bible.getVerses(versionId, parsed.bookId, parsed.chapter, parsed.verses);
  return { parsed, verses };
}

export function refSheet(ref, { onRemove } = {}) {
  openSheet({
    title: ref,
    content: async (body, sheet) => {
      const versionId = data.settings().version;
      const result = await refText(ref, versionId);
      if (!result || !result.verses.length) {
        body.appendChild(emptyState('book', 'Referência não encontrada', `“${ref}” não existe na versão ${versionId}.`));
      } else {
        body.appendChild(el('p', { class: 'ref-text' }, result.verses.flatMap((v) => [el('sup', { text: v.verse }), ...verseNodes(v.text), ' '])));
        body.appendChild(el('p', { class: 'muted small', text: versionId }));
      }
      body.appendChild(el('div', { class: 'dialog-actions' }, [
        onRemove ? el('button', { class: 'btn ghost danger-text', text: 'Remover', onclick: () => { sheet.close(); onRemove(); } }) : null,
        result ? el('button', { class: 'btn ghost', text: 'Copiar', onclick: async () => { await copy(citation(result.verses, ref, versionId)); toast('Copiado'); } }) : null,
        result ? el('button', { class: 'btn primary', text: 'Abrir', onclick: () => { sheet.close(); app.goTo(result.parsed); } }) : null
      ]));
    }
  });
}

/** Abrir uma passagem no leitor (fecha folhas e páginas) */
export function openInReader(parsed) {
  app.goTo(parsed);
}
