// Página Apoiar: doação e contacto, com os mesmos dados do desktop (src/shared/data/support.json)

import { el, icon, pushPage, toast } from './dom';
import SUPPORT from '../../../src/shared/data/support.json';
import { copy, openExternal, shareText } from '../core/native';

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
