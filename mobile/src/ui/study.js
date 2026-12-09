// Aba Estudo: sermões, estudos temáticos, documentos e comentários

import { el, clear, icon, segmented, emptyState, openSheet, toast, formatDate } from './dom';
import * as data from '../core/data';
import * as bible from '../core/bible';
import { loadCommentaries } from '../core/commentary';
import { loadAlerts } from '../core/alerts';
import { positiveStudySheet, alertItemSheet } from './actions';
import { bookName } from '../core/refs';
import { openSermon, openTheme, openDocument, htmlToText, THEME_COLOR_HEX } from './editors';
import { pickTextFile } from '../core/native';
import { openSabbath, todaySummary } from './sabbath';
import { renderPlans, newPlanSheet, todayCard } from './plans';
import { renderTopics, markLabel } from './topics';
import { openLibrary } from './docreader';

export function createStudy(root, { goTo }) {
  let section = 'sermons';
  const list = el('div', { class: 'list' });
  const fab = el('button', { class: 'fab', 'aria-label': 'Novo', onclick: () => createNew() }, [icon('plus', 26)]);
  // Escola Sabatina: cartão com a lição da semana (abre a página da lição)
  const ssText = el('span', { class: 'muted', text: 'Lição de hoje' });
  const ssCard = el('button', { class: 'card ss-card', onclick: () => openSabbath() }, [
    el('div', { class: 'card-icon ss-icon' }, [icon('calendar', 20)]),
    el('div', { class: 'card-main' }, [el('b', { text: 'Escola Sabatina' }), ssText]),
    icon('right', 18)
  ]);
  // Leitor de documentos: PDF, Word, EPUB e TXT com as referências bíblicas ligadas
  const readerCard = el('button', { class: 'card', onclick: () => openLibrary() }, [
    el('div', { class: 'card-icon' }, [icon('file', 20)]),
    el('div', { class: 'card-main' }, [el('b', { text: 'Leitor de documentos' }), el('span', { class: 'muted', text: 'PDF, Word, EPUB e TXT com as referências ligadas' })]),
    icon('right', 18)
  ]);
  // Plano de leitura: cartão com a leitura de hoje
  const planSlot = el('div', { class: 'plan-slot' });
  const refreshPlan = () => {
    clear(planSlot);
    const card = todayCard({ goTo, onChange: () => render() });
    if (card) planSlot.appendChild(card);
  };
  let ssLoaded = 0;
  const refreshSabbath = () => {
    if (Date.now() - ssLoaded < 30 * 60 * 1000) return;
    ssLoaded = Date.now();
    todaySummary().then((info) => {
      if (info) ssText.textContent = info.lesson ? `${info.lesson} · ${info.dates}` : info.quarterly;
    }).catch(() => { ssLoaded = 0; ssText.textContent = 'Lição da semana (precisa de internet na primeira vez)'; });
  };
  root.append(
    el('header', { class: 'top-bar' }, [
      el('h1', { class: 'top-title', text: 'Estudo' }),
      el('div', { class: 'spacer' }),
      el('button', { class: 'icon-btn', icon: 'import', 'aria-label': 'Importar .qwshare', title: 'Importar .qwshare', onclick: () => importFile() })
    ]),
    el('div', { class: 'tab-strip' }, [segmented([
      ['sermons', 'Sermões'], ['themes', 'Estudos'], ['topics', 'Assuntos'], ['plans', 'Planos'], ['docs', 'Documentos'], ['commentaries', 'Comentários']
    ], section, (value) => { section = value; render(); })]),
    el('div', { class: 'scroll' }, [el('div', { class: 'ss-card-wrap' }, [ssCard, readerCard, planSlot]), list]),
    fab
  );

  function render() {
    clear(list);
    refreshSabbath();
    refreshPlan();
    fab.hidden = section === 'commentaries' || section === 'topics';
    if (section === 'plans') renderPlans(list, { goTo, onChange: () => render() });
    else if (section === 'topics') renderTopics(list, { goTo });
    else if (section === 'sermons') renderSermons();
    else if (section === 'themes') renderThemes();
    else if (section === 'docs') renderDocs();
    else renderCommentaries();
  }

  function renderSermons() {
    const items = data.sermons.recent();
    if (!items.length) {
      list.appendChild(emptyState('mic', 'Nenhum sermão', 'Toque em + para criar um esboço, ou no leitor use “Adicionar a…” num versículo.'));
      return;
    }
    items.forEach((s) => list.appendChild(el('button', { class: 'card', onclick: () => openSermon(s.id, render) }, [
      el('div', { class: 'card-icon' }, [icon('mic', 20)]),
      el('div', { class: 'card-main' }, [
        el('b', { text: s.title || s.mainText || 'Sermão sem título' }),
        el('span', { class: 'muted', text: [s.title ? s.mainText : '', s.occasion, formatDate(s.date)].filter(Boolean).join(' · ') || `${s.blocks.length} partes` })
      ])
    ])));
  }

  function renderThemes() {
    const items = [...data.themes.all()].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt', { sensitivity: 'base' }));
    if (!items.length) {
      list.appendChild(emptyState('tag', 'Nenhum estudo', 'Um estudo junta passagens sobre um assunto, com uma nota em cada uma.'));
      return;
    }
    items.forEach((t) => list.appendChild(el('button', { class: 'card', onclick: () => openTheme(t.id, render) }, [
      el('div', { class: 'card-icon', style: { background: THEME_COLOR_HEX[t.color] || THEME_COLOR_HEX.orange, color: '#fff' } }, [icon('tag', 20)]),
      el('div', { class: 'card-main' }, [
        el('b', { text: t.name || 'Estudo sem nome' }),
        el('span', { class: 'muted', text: `${t.refs.length} referência${t.refs.length === 1 ? '' : 's'}${t.description ? ` · ${t.description.slice(0, 80)}` : ''}` })
      ])
    ])));
  }

  function renderDocs() {
    const items = data.documents.recent();
    if (!items.length) {
      list.appendChild(emptyState('file', 'Nenhum documento', 'Escreva textos com citações bíblicas. Também é possível criar um documento a partir de um sermão.'));
      return;
    }
    items.forEach((d) => list.appendChild(el('button', { class: 'card', onclick: () => openDocument(d.id, render) }, [
      el('div', { class: 'card-icon' }, [icon('file', 20)]),
      el('div', { class: 'card-main' }, [
        el('b', { text: d.title || 'Documento sem título' }),
        el('span', { class: 'muted clamp', text: htmlToText(d.html).slice(0, 140) || formatDate(d.updatedAt) })
      ])
    ])));
  }

  async function renderCommentaries() {
    const [{ list: commentaries, positive }, { list: alerts }] = await Promise.all([loadCommentaries(), loadAlerts()]);
    if (section !== 'commentaries') return;
    const studies = positive?.studies || [];
    if (!commentaries.length && !studies.length && !alerts.length) {
      list.appendChild(emptyState('message', 'Sem comentários', 'Os comentários aparecem aqui quando forem incluídos no app.'));
      return;
    }
    list.appendChild(el('p', { class: 'muted intro', text: 'Comentários bíblicos e alertas de entendimentos comuns. No leitor, o balão abre o comentário e o triângulo mostra a correção.' }));
    commentaries.forEach((c) => {
      const chapters = Object.keys(c.chapters).map(Number).sort((a, b) => a - b);
      list.appendChild(el('button', { class: 'card', onclick: () => chapterSheet(c, chapters) }, [
        el('div', { class: 'card-icon accent' }, [icon('message', 20)]),
        el('div', { class: 'card-main' }, [
          el('b', { text: c.name || bookName(c.book) }),
          el('span', { class: 'muted', text: `${chapters.length} capítulo${chapters.length === 1 ? '' : 's'}${c.description ? ` · ${c.description}` : ''}` })
        ])
      ]));
    });
    if (studies.length) {
      list.appendChild(el('button', { class: 'card', onclick: () => positiveCatalogSheet(studies, positive.credit) }, [
        el('div', { class: 'card-icon accent' }, [icon('message', 20)]),
        el('div', { class: 'card-main' }, [
          el('b', { text: 'Comentário Positivo — Textos Polêmicos' }),
          el('span', { class: 'muted', text: `${studies.length} passagens-chave de Gênesis a Apocalipse · Acervo Prof. Azenilto G. Brito` })
        ]),
        icon('right', 18)
      ]));
    }
    if (alerts.length) {
      list.appendChild(el('button', { class: 'card', onclick: () => alertsCatalogSheet(alerts) }, [
        el('div', { class: 'card-icon alert-icon' }, [icon('alert', 20)]),
        el('div', { class: 'card-main' }, [
          el('b', { text: 'Alertas — Correção de Entendimentos Comuns' }),
          el('span', { class: 'muted', text: `${alerts.length} passagens frequentemente tiradas do contexto` })
        ]),
        icon('right', 18)
      ]));
    }
  }

  function positiveCatalogSheet(studies, credit) {
    openSheet({
      title: `Comentário Positivo (${studies.length})`,
      tall: true,
      content: (body, sheet) => {
        const parts = new Map();
        studies.forEach((s) => {
          const key = s.partTitle || 'Estudos';
          if (!parts.has(key)) parts.set(key, []);
          parts.get(key).push(s);
        });
        parts.forEach((items, partTitle) => {
          body.appendChild(el('h3', { class: 'sheet-section alert-part-head', text: `${partTitle} (${items.length})` }));
          items.forEach((s) => {
            body.appendChild(el('button', {
              class: 'card alert-catalog-item',
              onclick: () => { sheet.close(); positiveStudySheet(s, credit); }
            }, [
              el('div', { class: 'card-main' }, [
                el('b', { text: `${s.code}. ${s.passage}` }),
                el('span', { class: 'muted', text: s.title })
              ]),
              icon('right', 18)
            ]));
          });
        });
      }
    });
  }

  function alertsCatalogSheet(alerts) {
    openSheet({
      title: `Alertas (${alerts.length})`,
      tall: true,
      content: (body, sheet) => {
        alerts.forEach((a) => {
          const range = a.verseEnd && a.verseEnd !== a.verse ? `${a.verse}-${a.verseEnd}` : `${a.verse}`;
          body.appendChild(el('button', {
            class: 'card alert-catalog-item',
            onclick: () => { sheet.close(); alertItemSheet(a); }
          }, [
            el('div', { class: 'card-main' }, [
              el('b', { text: `${bookName(a.book)} ${a.chapter}:${range}` }),
              el('span', { class: 'muted', text: a.title })
            ]),
            icon('right', 18)
          ]));
        });
      }
    });
  }

  function chapterSheet(commentary, chapters) {
    openSheet({
      title: commentary.name || bookName(commentary.book),
      content: (body, sheet) => {
        body.appendChild(el('div', { class: 'chapter-grid' }, chapters.map((c) => el('button', {
          class: 'chapter-cell', text: c,
          onclick: () => { sheet.close(); goTo({ bookId: commentary.book, chapter: c }); }
        }))));
      }
    });
  }

  function createNew() {
    if (section === 'plans') { newPlanSheet({ goTo, onChange: () => render() }); return; }
    if (section === 'sermons') openSermon(data.newSermon().id, render);
    else if (section === 'themes') openTheme(data.themes.save({ name: '', refs: [], version: data.settings().version }).id, render);
    else if (section === 'docs') openDocument(data.documents.save({ title: '', html: '' }).id, render);
    render();
  }

  async function importFile() {
    const file = await pickTextFile();
    if (!file) return;
    if (file.error) return toast('Arquivo grande demais');
    const result = data.importShare(file.text);
    if (!result.ok) {
      toast('Arquivo inválido');
      return;
    }
    if (result.kind === 'backup') { toast(`Backup restaurado (${result.count} itens novos)`); render(); return; }
    section = { sermon: 'sermons', theme: 'themes', plan: 'plans' }[result.kind];
    const order = ['sermons', 'themes', 'plans', 'docs', 'commentaries'];
    root.querySelectorAll('.tab-strip button').forEach((b, i) => b.classList.toggle('active', order[i] === section));
    render();
    toast(`Importado: “${result.name || 'sem título'}”`);
    if (result.kind === 'sermon') openSermon(result.id, render);
    else if (result.kind === 'theme') openTheme(result.id, render);
    else import('./plans').then((m) => m.openPlan(result.id, { goTo, onChange: () => render() }));
  }

  render();
  return { refresh: render };
}

// =====================================================================
// Salvos: favoritos, destaques e histórico
// =====================================================================


export function createSaved(root, { goTo }) {
  let section = 'favorites';
  const list = el('div', { class: 'list' });
  root.append(
    el('header', { class: 'top-bar' }, [el('h1', { class: 'top-title', text: 'Salvos' })]),
    el('div', { class: 'tab-strip' }, [segmented([['favorites', 'Favoritos'], ['highlights', 'Destaques'], ['history', 'Histórico']], section, (v) => { section = v; render(); })]),
    el('div', { class: 'scroll' }, [list])
  );

  function render() {
    clear(list);
    if (section === 'favorites') renderFavorites();
    else if (section === 'highlights') renderHighlights();
    else renderHistory();
  }

  function renderFavorites() {
    const items = data.favorites();
    if (!items.length) {
      list.appendChild(emptyState('star', 'Nenhum favorito', 'No leitor, toque num versículo e depois em “Favorito”.'));
      return;
    }
    items.forEach((f) => list.appendChild(el('div', { class: 'card' }, [
      el('button', { class: 'card-main as-button', onclick: () => goTo({ bookId: f.bookId, chapter: f.chapter, verses: f.verses || [] }) }, [
        el('b', {}, [f.ref, f.version ? el('span', { class: 'muted', text: ` · ${f.version}` }) : null]),
        el('span', { class: 'clamp', text: String(f.text || '').replace(/[[\]]/g, '') })
      ]),
      el('button', { class: 'icon-btn small', icon: 'trash', 'aria-label': 'Remover favorito', onclick: () => { data.removeFavorite(f.id); render(); } })
    ])));
  }

  async function renderHighlights() {
    const items = data.highlightList();
    if (!items.length) {
      list.appendChild(emptyState('pen', 'Nenhum destaque', 'No leitor, toque num versículo e depois em “Destacar”.'));
      return;
    }
    const versionId = data.settings().version;
    for (const h of items.slice(0, 300)) {
      const text = el('span', { class: 'clamp', text: '…' });
      list.appendChild(el('div', { class: `card hl-card hl-${h.color}` }, [
        el('button', { class: 'card-main as-button', onclick: () => goTo({ bookId: h.bookId, chapter: h.chapter, verses: [h.verse] }) }, [
          el('b', {}, [`${bookName(h.bookId)} ${h.chapter}:${h.verse}`, el('span', { class: 'muted', text: ` · ${markLabel(h)}` })]), text
        ]),
        el('button', { class: 'icon-btn small', icon: 'trash', 'aria-label': `Remover destaque ${markLabel(h)}`, onclick: () => { data.setHighlight(h.bookId, h.chapter, [h.verse], null); render(); } })
      ]));
      bible.getVerses(versionId, h.bookId, h.chapter, [h.verse]).then((v) => { text.textContent = v[0] ? v[0].text.replace(/[[\]]/g, '') : ''; }).catch(() => {});
    }
  }

  function renderHistory() {
    const items = data.history();
    if (!items.length) {
      list.appendChild(emptyState('clock', 'Histórico vazio', 'Os capítulos que você ler aparecem aqui.'));
      return;
    }
    items.forEach((h) => list.appendChild(el('button', { class: 'card', onclick: () => goTo({ bookId: h.bookId, chapter: h.chapter }) }, [
      el('div', { class: 'card-icon' }, [icon('clock', 20)]),
      el('div', { class: 'card-main' }, [el('b', { text: `${bookName(h.bookId)} ${h.chapter}` }), el('span', { class: 'muted', text: `${h.version || ''} · ${formatDate(h.at)}` })])
    ])));
    list.appendChild(el('button', { class: 'btn ghost block', text: 'Limpar histórico', onclick: () => { data.clearHistory(); render(); } }));
  }

  render();
  return { refresh: render };
}
