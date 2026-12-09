// QuickVerse mobile - arranque e navegação entre separadores

import { el, icon, backLayer, hasLayers, toast } from './ui/dom';
import * as data from './core/data';
import * as native from './core/native';
import { createReader } from './ui/reader';
import { createSearch } from './ui/search';
import { createStudy, createSaved } from './ui/study';
import { createSettings } from './ui/settings';
import { bindApp } from './ui/actions';
import { loadCommentaries } from './core/commentary';
import { loadAlerts } from './core/alerts';
import { createSabbath } from './ui/sabbath';
import { mountPlayer } from './ui/player';
import { startLookup } from './ui/lookup';
import * as reminders from './core/reminders';
import { maybeSupportNudge } from './ui/support';
import * as sync from './core/sync';

const TABS = [
  ['read', 'Ler', 'book'],
  ['search', 'Buscar', 'search'],
  ['study', 'Estudo', 'study'],
  ['sabbath', 'Lição', 'lesson'],
  ['saved', 'Salvos', 'bookmark'],
  ['settings', 'Ajustes', 'settings']
];

const THEME_BARS = { light: '#f7f3ea', sepia: '#efe3c8', dark: '#15171c' };

function resolvedTheme() {
  const choice = data.settings().theme;
  if (choice === 'auto') return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  return choice;
}

function applyTheme() {
  const theme = resolvedTheme();
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.setProperty('--reader-size', `${data.settings().fontSize}px`);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_BARS[theme]);
  native.setStatusBar(theme === 'dark', THEME_BARS[theme]);
}

async function start() {
  await data.init();
  applyTheme();
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (data.settings().theme === 'auto') applyTheme(); });

  const app = document.getElementById('app');
  const views = {};
  const tabButtons = {};
  let active = 'read';
  TABS.forEach(([id]) => { views[id] = el('main', { class: `view view-${id}`, id: `view-${id}`, hidden: id !== 'read' }); });
  const nav = el('nav', { class: 'tab-bar', 'aria-label': 'Seções' }, TABS.map(([id, text, iconName]) => {
    tabButtons[id] = el('button', { class: id === 'read' ? 'active' : '', 'aria-label': text, onclick: () => show(id) }, [icon(iconName, 24), el('span', { text })]);
    return tabButtons[id];
  }));
  app.append(...Object.values(views), nav);

  function show(id) {
    if (active === id) {
      if (id === 'search') search.focus();
      return;
    }
    if (active === 'read') reader.clearSelection();
    active = id;
    Object.entries(views).forEach(([key, view]) => { view.hidden = key !== id; });
    Object.entries(tabButtons).forEach(([key, button]) => button.classList.toggle('active', key === id));
    ({ search, study, sabbath, saved, settings }[id])?.refresh?.();
    if (id === 'search') search.focus();
  }

  /** Abrir uma passagem a partir de qualquer lado: fecha folhas/páginas e vai para o leitor */
  function goTo(ref) {
    document.activeElement?.blur?.(); // fecha o teclado antes de medir o capítulo
    while (hasLayers()) backLayer();
    show('read');
    reader.goTo(ref);
  }

  const reader = createReader(views.read);
  const lookupApp = { goTo, searchWords: (text) => { while (hasLayers()) backLayer(); show('search'); search.searchWords(text); } };
  const search = createSearch(views.search, { goTo, app: lookupApp });
  const study = createStudy(views.study, { goTo });
  const saved = createSaved(views.saved, { goTo });
  // Escola Sabatina: módulo próprio (como a secção do desktop); o cartão da aba Estudo abre-a
  const sabbath = createSabbath(views.sabbath, { show: () => { while (hasLayers()) backLayer(); show('sabbath'); } });
  const settings = createSettings(views.settings, {
    applyTheme,
    onDataChanged: () => { reader.refresh(); study.refresh(); saved.refresh(); }
  });

  bindApp({
    goTo,
    setVersion: (id) => reader.setVersion(id),
    openCompareSettings: () => { show('settings'); }
  });

  // Botão Voltar do Android: folha/página aberta -> seleção -> separador Ler -> sair
  native.onBack(() => {
    if (backLayer()) return true;
    if (active === 'read' && reader.clearSelection()) return true;
    if (active !== 'read') { show('read'); return true; }
    return false;
  });

  native.onPause(() => {
    if (active === 'read') data.setSettings({ scrollY: reader.scrollTop() });
    data.flush();
  });

  mountPlayer();
  startLookup(lookupApp);
  // Lembretes do plano: tocar abre o versículo; reagendar ao abrir e ao voltar ao app
  reminders.onOpen((extra) => goTo({ bookId: extra.bookId, chapter: extra.chapter, verses: [extra.verse] }));
  reminders.start();
  let lastSchedule = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { maybeSupportNudge(); sync.autoSync(); }
    if (document.hidden || Date.now() - lastSchedule < 60 * 60 * 1000) return;
    lastSchedule = Date.now();
    reminders.schedule();
  });
  await reader.start();
  loadCommentaries();
  loadAlerts();
  native.hideSplash();
  document.body.classList.add('ready');
  maybeSupportNudge();
  // Sincronização com o computador: ao abrir e ao voltar ao app; o que chegar aparece logo
  sync.onSynced((result) => {
    if (!result.changed) return;
    reader.refresh(); study.refresh(); saved.refresh(); settings.refresh?.();
    toast(`Sincronizado com o computador (${result.changed} ${result.changed === 1 ? 'alteração' : 'alterações'})`);
  });
  sync.autoSync();
}

start().catch((error) => {
  console.error(error);
  native.hideSplash();
  document.getElementById('app').textContent = 'Não foi possível iniciar o QuickVerse.';
  toast(String(error?.message || error), 8000);
});
