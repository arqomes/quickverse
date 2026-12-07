// Página Apoiar: doação e contacto, com os mesmos dados do desktop (src/shared/data/support.json)

import { el, icon, pushPage, toast, hasLayers } from './dom';
import SUPPORT from '../../../src/shared/data/support.json';
import { copy, openExternal, shareText } from '../core/native';
import * as data from '../core/data';

// ---------- convite para apoiar ----------
// Aparece a cada 14 dias (pelo menos duas vezes por mês), a partir do 3.º dia de uso, uma vez
// por sessão e nunca por cima de uma folha ou página aberta. Mesmo critério do desktop
// (modulo1-renderer.js); as datas ficam em settings.supportNudge.
const NUDGE_EVERY_DAYS = 14;
const NUDGE_FIRST_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
let nudgeShown = false;

function nudgeDue() {
  const nudge = data.settings().supportNudge || {};
  const now = Date.now();
  if (!nudge.since) {
    data.setSettings({ supportNudge: { ...nudge, since: new Date(now).toISOString() } });
    return false;
  }
  const since = Date.parse(nudge.since) || now;
  const last = Date.parse(nudge.last) || 0;
  return now - since >= NUDGE_FIRST_DAYS * DAY_MS && now - last >= NUDGE_EVERY_DAYS * DAY_MS;
}

function markNudge() {
  nudgeShown = true;
  data.setSettings({ supportNudge: { ...(data.settings().supportNudge || {}), last: new Date().toISOString() } });
}

/** Chamado ao abrir o app e ao voltar a ele */
export function maybeSupportNudge(delay = 4000) {
  if (nudgeShown || document.hidden || !nudgeDue()) return;
  nudgeShown = true;
  setTimeout(function tryShow() {
    if (document.hidden) { nudgeShown = false; return; }
    if (hasLayers() || document.body.classList.contains('selecting')) { setTimeout(tryShow, 5000); return; }
    showNudge();
  }, delay);
}

function showNudge() {
  if (document.querySelector('.support-nudge')) return;
  markNudge();
  const close = () => {
    card.classList.remove('show');
    setTimeout(() => card.remove(), 300);
  };
  const card = el('div', { class: 'support-nudge', role: 'dialog', 'aria-label': 'Apoie o QuickVerse' }, [
    el('div', { class: 'support-nudge-head' }, [icon('heart', 22), el('b', { text: 'Apoie o QuickVerse' })]),
    el('p', { text: 'O QuickVerse é gratuito. Se ele tem ajudado você a ler e estudar a Bíblia, considere apoiar o projeto.' }),
    el('div', { class: 'support-nudge-actions' }, [
      el('button', { class: 'btn ghost', onclick: close }, [el('span', { text: 'Agora não' })]),
      el('button', { class: 'btn primary', onclick: () => { close(); openSupport(); } }, [icon('heart', 16), el('span', { text: 'Apoiar' })])
    ])
  ]);
  document.body.appendChild(card);
  requestAnimationFrame(() => card.classList.add('show'));
  // Some sozinho se for ignorado
  setTimeout(() => { if (card.isConnected) close(); }, 20000);
}

/** Só seguem as entradas preenchidas (url https ou valor para copiar), como no loadSupport do desktop */
export function supportData() {
  const donate = (Array.isArray(SUPPORT.donate) ? SUPPORT.donate : [])
    .filter((d) => d && typeof d.id === 'string' && ((typeof d.url === 'string' && /^https:\/\//i.test(d.url)) || (typeof d.value === 'string' && d.value.trim())))
    .map((d) => ({ id: d.id, label: String(d.label || d.id), url: d.url || '', value: d.url ? '' : String(d.value).trim() }));
  const email = typeof SUPPORT.contactEmail === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(SUPPORT.contactEmail) ? SUPPORT.contactEmail : '';
  const website = typeof SUPPORT.website === 'string' && /^https:\/\//i.test(SUPPORT.website) ? SUPPORT.website : '';
  return { donate, email, website };
}

const RECOMMEND = 'Tenho usado o QuickVerse para ler e estudar a Bíblia: várias versões, comentários verso a verso, lição da Escola Sabatina, sermões e estudos. Recomendo!';

export function openSupport() {
  markNudge();
  const { donate, email, website } = supportData();
  pushPage({
    title: 'Apoiar',
    className: 'support-page',
    render: (body) => {
      const card = (iconName, title, text, actions) => el('section', { class: 'support-card' }, [
        el('div', { class: 'support-card-head' }, [el('div', { class: 'card-icon accent' }, [icon(iconName, 20)]), el('h2', { text: title })]),
        el('p', { text }),
        actions?.length ? el('div', { class: 'support-actions' }, actions) : null
      ]);
      body.append(
        el('div', { class: 'support-hero' }, [
          icon('heart', 36),
          el('span', { class: 'eyebrow', text: 'Apoie o projeto' }),
          el('h1', { text: 'Apoiar o QuickVerse' }),
          el('p', { text: 'O QuickVerse é gratuito e feito com dedicação para ajudar a ler, estudar e compartilhar a Palavra. Se ele faz bem a você, pode ajudar a mantê-lo e a fazê-lo crescer.' })
        ]),
        donate.length ? card('heart', 'Fazer uma doação', 'Qualquer valor ajuda a cobrir o tempo e os custos de desenvolvimento.', donate.map((d) => (d.url
          ? el('button', { class: 'btn primary', onclick: () => openExternal(d.url) }, [el('span', { text: d.label }), icon('external', 16)])
          : el('button', { class: 'btn ghost', onclick: async () => { await copy(d.value); toast(`${d.label} copiado`); } }, [el('span', { text: d.label }), icon('copy', 16)])
        ))) : null,
        card('star', 'Orar pelo projeto', 'Ore para que esta ferramenta chegue a quem precisa e ajude muitos a conhecer melhor a Palavra.'),
        card('share', 'Recomendar a alguém', 'Conte a um amigo, ao seu grupo de estudo ou à sua igreja.', [
          el('button', { class: 'btn ghost', onclick: async () => { const r = await shareText(RECOMMEND, 'QuickVerse'); if (r === 'copied') toast('Mensagem copiada'); } }, [icon('share', 16), el('span', { text: 'Enviar mensagem' })])
        ]),
        email ? card('message', 'Enviar sugestões', 'Ideias, erros encontrados ou pedidos: sua opinião melhora o QuickVerse.', [
          el('button', { class: 'btn ghost', onclick: () => openExternal(`mailto:${email}?subject=${encodeURIComponent('QuickVerse (Android)')}`) }, [icon('message', 16), el('span', { text: 'Escrever e-mail' })])
        ]) : null,
        website ? card('external', 'Site do projeto', 'Novidades, versões e mais formas de apoiar.', [
          el('button', { class: 'btn ghost', onclick: () => openExternal(website) }, [el('span', { text: 'Abrir site' }), icon('external', 16)])
        ]) : null,
        el('p', { class: 'support-thanks', text: 'Obrigado por fazer parte desta caminhada.' })
      );
    }
  });
}
