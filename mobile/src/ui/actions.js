// Ações sobre versículos: copiar, partilhar, comparar, comentário, "Adicionar a…"
// e a folha que mostra o texto de uma referência guardada num sermão ou estudo.

import { el, openSheet, toast, clear, verseNodes, plainVerse, richText, markdownNodes, emptyState, icon, formatDate } from './dom';
import * as bible from '../core/bible';
import * as data from '../core/data';
import { label, parse, bookName } from '../core/refs';
import { chapterCommentary } from '../core/commentary';
import { chapterAlerts } from '../core/alerts';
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

// ---------- comentário (verso a verso + Comentário Positivo) ----------

function plainMarkdownForSpeech(markdown) {
  return String(markdown || '')
    .replace(/^\|[-:\s|]+\|$/gm, '')
    .replace(/\|/g, ', ')
    .replace(/^>\s?/gm, '')
    .replace(/^[-*]\s+/gm, '')
    .replace(/\*{1,3}([^*]+)\*{1,3}/g, '$1')
    .trim();
}

function positiveStudySpeechItems(study, verse) {
  const items = [];
  if (study.passage) items.push({ verse, text: `${study.passage}.` });
  if (study.title) items.push({ verse, text: `${study.title}.` });
  (study.sections || []).forEach((sec, idx) => {
    if (idx === study.sections.length - 1 && /refer[êe]ncias/i.test(sec.heading)) return;
    items.push({ verse, text: `${sec.heading}.` });
    items.push(...speech.itemsFrom(plainMarkdownForSpeech(sec.markdown), verse ? { verse } : {}));
  });
  return items;
}

function renderPositiveStudyBlock(study) {
  const box = el('div', { class: 'positive-study-block' }, [
    el('h3', { class: 'alert-title', text: study.title }),
    study.passage ? el('p', { class: 'alert-passage muted', text: [study.passage, study.partTitle].filter(Boolean).join(' · ') }) : null
  ]);
  const textBox = el('div', { class: 'commentary-text positive-body' });
  (study.sections || []).forEach((sec, idx) => {
    const isRefs = idx === study.sections.length - 1 && /refer[êe]ncias/i.test(sec.heading);
    if (isRefs) {
      textBox.appendChild(el('details', { class: 'commentary-source alert-refs-box' }, [
        el('summary', { text: sec.heading }),
        ...markdownNodes(sec.markdown)
      ]));
    } else {
      textBox.append(el('h4', { class: 'positive-section-head', text: sec.heading }), ...markdownNodes(sec.markdown));
    }
  });
  box.appendChild(textBox);
  if (study.refs?.length) {
    box.appendChild(el('div', { class: 'alert-related' }, [
      el('h4', { class: 'positive-section-head', text: 'Passagens relacionadas' }),
      el('div', { class: 'alert-ref-chips' }, study.refs.map((ref) => el('button', {
        class: 'xref', text: ref, onclick: () => refSheet(ref)
      })))
    ]));
  }
  if (study.credit) box.appendChild(el('p', { class: 'alert-credit muted small', text: study.credit }));
  return box;
}

function rangeVerses(from, to) {
  const end = Math.max(from, Math.min(to || from, from + 30));
  const out = [];
  for (let v = from; v <= end; v += 1) out.push(v);
  return out;
}

export async function commentarySheet(bookId, chapter, verse) {
  const commentary = await chapterCommentary(bookId, chapter);
  if (!commentary) return toast('Sem comentário para este capítulo');
  const positiveList = commentary.positive || [];
  const verseSet = new Set(Object.keys(commentary.verses || {}).map(Number));
  positiveList.forEach((p) => verseSet.add(Number(p.verse)));
  const verses = [...verseSet].filter(Number.isFinite).sort((a, b) => a - b);
  if (!verses.length) return toast('Sem comentário para este capítulo');

  const requested = Number(verse);
  const matchedPos = positiveList.find((p) => requested >= p.verse && requested <= (p.verseEnd || p.verse));
  let current = verses.includes(requested) ? requested : (matchedPos ? matchedPos.verse : verses[0]);

  openSheet({
    title: 'Comentário',
    tall: true,
    className: 'commentary-sheet',
    content: (body, sheet) => {
      const render = () => {
        clear(body);
        const text = commentary.verses[String(current)] || '';
        const studies = positiveList.filter((p) => p.verse === current);
        const index = verses.indexOf(current);
        const targetRange = !text && studies.length === 1
          ? rangeVerses(studies[0].verse, studies[0].verseEnd)
          : [current];
        const titleRange = targetRange.length > 1 ? `${targetRange[0]}-${targetRange[targetRange.length - 1]}` : `${current}`;
        sheet.setTitle(`Comentário · ${bookName(bookId)} ${chapter}:${titleRange}`);
        const mine = speech.isActive('commentary');
        const nodes = [
          el('button', { class: 'btn ghost listen-row', dataset: { on: mine ? '1' : '0' }, onclick: () => (mine ? speech.stop('commentary') : listenCommentary()) }, [
            icon(mine ? 'stop' : 'sound', 18),
            el('span', { text: mine ? 'Parar a leitura' : (text ? 'Ouvir a partir deste versículo' : 'Ouvir estudo') })
          ])
        ];
        if (text) {
          nodes.push(el('div', { class: 'commentary-text' }, text.split(/\n{2,}/).map((part) => el('p', {}, richText(part)))));
        }
        if (text && studies.length) {
          nodes.push(el('h3', { class: 'sheet-section', text: 'Comentário Positivo — Acervo Prof. Azenilto G. Brito' }));
        }
        studies.forEach((study) => nodes.push(renderPositiveStudyBlock(study)));
        nodes.push(
          el('div', { class: 'commentary-nav' }, [
            el('button', { class: 'btn ghost', disabled: index <= 0, text: index > 0 ? `‹ ${chapter}:${verses[index - 1]}` : '‹', onclick: () => { current = verses[index - 1]; render(); body.scrollTop = 0; } }),
            el('button', { class: 'btn ghost', text: 'Ver no texto', onclick: () => { sheet.close(); app.goTo({ bookId, chapter, verses: targetRange }); } }),
            el('button', { class: 'btn ghost', disabled: index >= verses.length - 1, text: index < verses.length - 1 ? `${chapter}:${verses[index + 1]} ›` : '›', onclick: () => { current = verses[index + 1]; render(); body.scrollTop = 0; } })
          ])
        );
        if (text && commentary.source) {
          nodes.push(el('details', { class: 'commentary-source' }, [
            el('summary', { text: 'Fontes' }),
            el('p', {}, richText(commentary.source))
          ]));
        }
        body.append(...nodes.filter(Boolean));
      };

      const listenCommentary = async () => {
        const versionId = data.settings().version;
        const from = verses.indexOf(current);
        const items = [];
        for (const v of verses.slice(from)) {
          const text = commentary.verses[String(v)] || '';
          const studies = positiveList.filter((p) => p.verse === v);
          if (text) {
            const [verseData] = await bible.getVerses(versionId, bookId, chapter, [v]).catch(() => []);
            items.push({ verse: v, text: `${bookName(bookId)}, capítulo ${chapter}, versículo ${v}.` });
            if (verseData) items.push(...speech.itemsFrom(verseData.text, { verse: v }));
            items.push({ verse: v, text: 'Comentário.' });
            items.push(...speech.itemsFrom(text, { verse: v }));
          }
          studies.forEach((study) => {
            if (text) items.push({ verse: v, text: 'Comentário Positivo.' });
            items.push(...positiveStudySpeechItems(study, v));
          });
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

/** Abre um estudo do Comentário Positivo diretamente do catálogo (Estudo → Comentários) */
export function positiveStudySheet(study, credit = '') {
  if (!study) return;
  const full = { ...study, credit: study.credit || credit };
  const range = full.verseEnd && full.verseEnd !== full.verse ? `${full.verse}-${full.verseEnd}` : `${full.verse}`;
  const refLabel = `${bookName(full.book)} ${full.chapter}:${range}`;
  openSheet({
    title: `Comentário · ${full.passage || refLabel}`,
    tall: true,
    className: 'commentary-sheet',
    content: (body, sheet) => {
      const render = () => {
        clear(body);
        const mine = speech.isActive('commentary');
        body.append(
          el('button', {
            class: 'btn ghost listen-row',
            dataset: { on: mine ? '1' : '0' },
            onclick: () => (mine ? speech.stop('commentary') : listenStudy())
          }, [
            icon(mine ? 'stop' : 'sound', 18),
            el('span', { text: mine ? 'Parar a leitura' : 'Ouvir estudo' })
          ]),
          renderPositiveStudyBlock(full),
          el('div', { class: 'commentary-nav' }, [
            el('button', {
              class: 'btn ghost block',
              text: `Abrir ${refLabel} na Bíblia`,
              onclick: () => { sheet.close(); app.goTo({ bookId: full.book, chapter: full.chapter, verses: rangeVerses(full.verse, full.verseEnd) }); }
            })
          ])
        );
      };
      const listenStudy = () => {
        speech.play({
          owner: 'commentary',
          title: `Comentário · ${full.passage || refLabel}`,
          language: 'pt',
          items: positiveStudySpeechItems(full),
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

// ---------- alertas (❗ correção de entendimentos errados / fora de contexto) ----------

function alertSpeechItems(alert) {
  const items = [];
  if (alert.title) items.push({ text: `${alert.title}.` });
  if (alert.common) {
    items.push({ text: 'Entendimento errado, leitura comum.' });
    items.push(...speech.itemsFrom(alert.common));
  }
  if (alert.meaning) {
    items.push({ text: 'Correção: o que o texto realmente diz.' });
    items.push(...speech.itemsFrom(alert.meaning));
  }
  return items;
}

function openAlertListSheet(list, startIndex = 0) {
  if (!list.length) return;
  let index = Math.max(0, Math.min(startIndex, list.length - 1));
  openSheet({
    title: 'Alerta',
    tall: true,
    className: 'alert-sheet',
    content: (body, sheet) => {
      const render = () => {
        clear(body);
        const item = list[index];
        const range = item.verseEnd && item.verseEnd !== item.verse ? `${item.verse}-${item.verseEnd}` : `${item.verse}`;
        const refLabel = `${bookName(item.book)} ${item.chapter}:${range}`;
        sheet.setTitle(`Alerta · ${refLabel}`);
        const mine = speech.isActive('alert');

        const nodes = [
          el('h3', { class: 'alert-title', text: item.title }),
          el('button', {
            class: 'btn ghost listen-row',
            dataset: { on: mine ? '1' : '0' },
            onclick: () => (mine ? speech.stop('alert') : listenAlert(item, refLabel))
          }, [
            icon(mine ? 'stop' : 'sound', 18),
            el('span', { text: mine ? 'Parar a leitura' : 'Ouvir alerta' })
          ]),
          el('div', { class: 'commentary-text alert-body' }, [
            item.common ? el('div', { class: 'alert-callout wrong' }, [
              el('h4', { class: 'alert-callout-head', text: 'Entendimento errado (leitura comum)' }),
              el('p', { text: item.common })
            ]) : null,
            item.meaning ? el('div', { class: 'alert-callout correct' }, [
              el('h4', { class: 'alert-callout-head', text: 'Correção: o que o texto realmente diz' }),
              el('p', { text: item.meaning })
            ]) : null,
            item.draft ? el('p', { class: 'muted small', text: 'Rascunho — por rever' }) : null
          ])
        ];

        if (item.refs?.length) {
          nodes.push(el('div', { class: 'alert-related' }, [
            el('h4', { class: 'alert-section-head', text: 'Passagens de apoio' }),
            el('div', { class: 'alert-ref-chips' }, item.refs.map((ref) => el('button', {
              class: 'xref', text: ref, onclick: () => refSheet(ref)
            })))
          ]));
        }

        const navButtons = [];
        if (list.length > 1) {
          const prev = list[index - 1];
          const next = list[index + 1];
          navButtons.push(
            el('button', {
              class: 'btn ghost', disabled: !prev,
              text: prev ? `‹ ${prev.chapter}:${prev.verse}` : '‹',
              onclick: () => { index -= 1; render(); body.scrollTop = 0; }
            }),
            el('button', {
              class: 'btn ghost', text: 'Ver no texto',
              onclick: () => { sheet.close(); app.goTo({ bookId: item.book, chapter: item.chapter, verses: rangeVerses(item.verse, item.verseEnd) }); }
            }),
            el('button', {
              class: 'btn ghost', disabled: !next,
              text: next ? `${next.chapter}:${next.verse} ›` : '›',
              onclick: () => { index += 1; render(); body.scrollTop = 0; }
            })
          );
        } else {
          navButtons.push(el('button', {
            class: 'btn ghost block', text: `Abrir ${refLabel} na Bíblia`,
            onclick: () => { sheet.close(); app.goTo({ bookId: item.book, chapter: item.chapter, verses: rangeVerses(item.verse, item.verseEnd) }); }
          }));
        }
        nodes.push(el('div', { class: 'commentary-nav' }, navButtons));

        body.append(...nodes.filter(Boolean));
      };

      const listenAlert = (item, refLabel) => {
        speech.play({
          owner: 'alert',
          title: `Alerta · ${refLabel}`,
          language: 'pt',
          items: alertSpeechItems(item),
          onEnd: () => { if (!sheet.closed) render(); }
        });
        render();
      };

      const unsubscribe = speech.subscribe(() => {
        if (sheet.closed) { unsubscribe(); return; }
        const button = body.querySelector('.listen-row');
        const mine = speech.isActive('alert');
        if (button && (button.dataset.on === '1') !== mine) render();
      });
      render();
    }
  });
}

export async function alertSheet(bookId, chapter, verse = null) {
  const list = await chapterAlerts(bookId, chapter);
  if (!list.length) return toast('Sem alertas neste capítulo');
  const idx = verse != null
    ? Math.max(0, list.findIndex((a) => Number(verse) >= a.verse && Number(verse) <= (a.verseEnd || a.verse)))
    : 0;
  openAlertListSheet(list, idx);
}

export function alertItemSheet(alert) {
  if (!alert) return;
  openAlertListSheet([alert], 0);
}

// ---------- referências cruzadas ----------

/** Valida as passagens digitadas na Bíblia (um capítulo inteiro vira 1 até ao último versículo) */
async function resolveUserXrefs(text, versionId) {
  const { items, invalid } = data.parseUserXrefs(text, parse);
  const valid = [];
  for (const item of items) {
    const verses = await bible.getChapter(versionId, item.bookId, item.chapter).catch(() => []);
    const last = verses.reduce((max, v) => Math.max(max, Number(v.verse) || 0), 0);
    if (!last || (item.verse && item.verse > last)) {
      invalid.push(`${bookName(item.bookId)} ${item.chapter}${item.verse ? `:${item.verse}` : ''}`);
      continue;
    }
    valid.push({ ...item, verse: item.verse || 1, endVerse: Math.min(item.endVerse || last, last) });
  }
  return { valid, invalid };
}

/**
 * Todas as referências de um versículo, com o texto de cada uma (na versão do leitor):
 * primeiro as do utilizador (com o campo para adicionar), depois as do OpenBible.
 * onChange é chamado quando o utilizador acrescenta ou remove uma referência.
 */
export async function xrefSheet(bookId, chapter, verse, list, focusIndex = null, { add = false, onChange } = {}) {
  const versionId = data.settings().version;
  const [source] = await bible.getVerses(versionId, bookId, chapter, [verse]).catch(() => []);
  openSheet({
    title: `Referências · ${bookName(bookId)} ${chapter}:${verse}`,
    tall: true,
    content: (body, sheet) => {
      let first = true;
      const render = (message = '') => {
        clear(body);
        const own = data.chapterUserXrefs(bookId, chapter)[verse] || [];
        const builtin = data.withoutOwnXrefs(list, own);
        const focus = first ? focusIndex : null;
        if (source) body.appendChild(el('blockquote', { class: 'xref-source' }, verseNodes(source.text)));

        // Minhas referências: campo para adicionar e a lista, cada uma com "remover"
        body.appendChild(el('h3', { class: 'xref-section', text: 'Minhas referências' }));
        const input = el('input', {
          type: 'text', class: 'field xref-add-input', placeholder: 'Ex.: Rm 5:8; Is 53:5-6',
          'aria-label': 'Adicionar referência', autocapitalize: 'words', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'done'
        });
        const form = el('form', {
          class: 'xref-add',
          onsubmit: async (event) => {
            event.preventDefault();
            const text = input.value.trim();
            if (!text) { input.focus(); return; }
            const { valid, invalid } = await resolveUserXrefs(text, versionId);
            const added = data.addUserXrefs(bookId, chapter, verse, valid);
            if (added) { toast(added > 1 ? `${added} referências adicionadas` : 'Referência adicionada'); onChange?.(); }
            else if (!invalid.length) toast('Essa referência já estava na lista');
            render(invalid.length ? `Não reconheci: ${invalid.join('; ')}` : '');
            if (invalid.length) {
              const again = body.querySelector('.xref-add-input');
              again.value = invalid.join('; ');
              again.focus();
            }
          }
        }, [
          el('div', { class: 'xref-add-row' }, [
            input,
            el('button', { type: 'submit', class: 'btn primary', 'aria-label': 'Adicionar referência' }, [icon('plus', 18), el('span', { text: 'Adicionar' })])
          ]),
          el('p', { class: 'muted small', text: 'Várias de uma vez, separadas por ponto e vírgula.' }),
          message ? el('p', { class: 'small xref-add-error', text: message }) : null
        ]);
        body.appendChild(form);

        const open = (x) => () => { sheet.close(); app.goTo({ bookId: x.bookId, chapter: x.chapter, verses: xrefVerses(x) }); };
        const items = [];
        const makeItem = (x, index) => {
          const text = el('p', { class: 'xref-text muted', text: '…' });
          const main = el('button', { class: 'xref-item-main', onclick: open(x) }, [el('b', { text: xrefLabel(x, true) }), text]);
          const item = x.user
            ? el('div', { class: `xref-item xref-item-user${index === focus ? ' focus' : ''}` }, [
              main,
              el('button', {
                class: 'icon-btn small xref-remove', icon: 'trash', 'aria-label': `Remover ${xrefLabel(x, true)}`,
                onclick: () => { data.removeUserXref(bookId, chapter, verse, x.id); onChange?.(); render(); }
              })
            ])
            : el('div', { class: `xref-item${index === focus ? ' focus' : ''}` }, [main]);
          items.push({ x, text });
          return item;
        };
        if (own.length) own.forEach((x, i) => body.appendChild(makeItem(x, i)));
        else body.appendChild(el('p', { class: 'muted small', text: 'Ainda não há referências suas neste versículo.' }));

        if (builtin.length) {
          body.appendChild(el('h3', { class: 'xref-section', text: 'Referências cruzadas' }));
          body.appendChild(el('p', { class: 'muted small', text: `${builtin.length} ${builtin.length === 1 ? 'referência' : 'referências'}, da mais votada para a menos votada. Toque para abrir.` }));
          builtin.forEach((x, i) => body.appendChild(makeItem(x, own.length + i)));
          body.appendChild(el('p', { class: 'muted small attribution', text: XREF_ATTRIBUTION }));
        }
        // Texto aos poucos (os mais votados primeiro), sem bloquear a folha
        (async () => {
          for (const { x, text } of items) {
            if (sheet.closed || !text.isConnected) return;
            const verses = await bible.getVerses(versionId, x.bookId, x.chapter, xrefVerses(x)).catch(() => []);
            clear(text);
            text.classList.remove('muted');
            if (!verses.length) { text.textContent = `Não está em ${versionId}.`; text.classList.add('muted'); continue; }
            verses.forEach((v) => text.append(...(verses.length > 1 ? [el('sup', { text: v.verse })] : []), ...verseNodes(v.text), ' '));
          }
        })();
        if (focus !== null) requestAnimationFrame(() => body.querySelector('.xref-item.focus')?.scrollIntoView({ block: 'center' }));
        if (first && (add || (!own.length && !list.length))) setTimeout(() => input.focus(), 260);
        first = false;
      };
      render();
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
