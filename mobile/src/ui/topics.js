// Assuntos dos versículos: temas gerais e as 28 crenças adventistas.
// A classificação é a mesma do desktop (src/shared/data/verse-topics.json). Aqui ficam
// a lista de assuntos da aba Estudo, a página de um assunto e a folha das cores.

import { el, clear, icon, pushPage, openSheet } from './dom';
import * as data from '../core/data';
import * as bible from '../core/bible';
import { label } from '../core/refs';

export const COLOR_NAMES = {
  yellow: 'Amarelo', green: 'Verde', blue: 'Azul', pink: 'Rosa', orange: 'Laranja', purple: 'Roxo',
  red: 'Vermelho', teal: 'Turquesa', lime: 'Verde-limão', brown: 'Castanho', indigo: 'Anil', gray: 'Cinza'
};

const index = data.topics;

/** Nome do assunto; as crenças levam o número ("20. O Sábado") */
export function topicName(id) {
  const topic = index.get(id);
  if (!topic) return '';
  return topic.number ? `${topic.number}. ${topic.name.pt}` : topic.name.pt;
}

/** Nome de um destaque: o assunto com que foi marcado ou o nome da cor */
export const markLabel = (mark) => (mark.topic && index.has(mark.topic) ? topicName(mark.topic) : COLOR_NAMES[mark.color] || '');

/** Assuntos agrupados: temas gerais e depois as crenças por secção */
function grouped() {
  const groupName = (id) => index.groups.find((g) => g.id === id)?.name.pt || '';
  return [
    { title: groupName('tema'), list: index.topics.filter((t) => t.group === 'tema') },
    ...index.sections.map((section) => ({
      title: `${groupName('crenca')} · ${section.name.pt}`,
      list: index.topics.filter((t) => t.section === section.id)
    }))
  ];
}

/** Aba "Assuntos" do Estudo: toque num assunto para ver as passagens */
export function renderTopics(list, { goTo }) {
  grouped().forEach(({ title, list: topics }) => {
    list.appendChild(el('h2', { class: 'section-title', text: title }));
    topics.forEach((topic) => list.appendChild(el('button', { class: 'card topic-card', onclick: () => openTopic(topic.id, { goTo }) }, [
      el('span', { class: `topic-dot hl-${data.topicColor(topic.id)}` }),
      el('div', { class: 'card-main' }, [el('b', { text: topicName(topic.id) })]),
      el('span', { class: 'muted small', text: String(topic.count) }),
      icon('right', 18)
    ])));
  });
}

/** Página de um assunto: as passagens com o texto, na versão do leitor */
export function openTopic(id, { goTo }) {
  const topic = index.get(id);
  if (!topic) return;
  const versionId = data.settings().version;
  const passages = index.passages(id);
  const page = pushPage({
    title: topicName(id),
    className: 'topic-page',
    render: (body) => {
      body.appendChild(el('p', { class: 'muted small topic-summary' }, [
        el('span', { class: `topic-dot hl-${data.topicColor(id)}` }),
        `${topic.count} versículos em ${passages.length} passagens · ${versionId}`
      ]));
      const list = el('div', { class: 'list' });
      body.appendChild(list);
      passages.forEach((p) => {
        const verses = Array.from({ length: p.to - p.from + 1 }, (_, i) => p.from + i);
        const text = el('span', { class: 'topic-text', text: '…' });
        list.appendChild(el('button', {
          class: 'card topic-passage',
          onclick: () => { page.close(); goTo({ bookId: p.bookId, chapter: p.chapter, verses }); }
        }, [el('div', { class: 'card-main' }, [el('b', { text: label(p.bookId, p.chapter, verses) }), text])]));
        bible.getVerses(versionId, p.bookId, p.chapter, verses)
          .then((found) => { text.textContent = found.map((v) => v.text.replace(/[[\]]/g, '')).join(' ') || 'Este livro não existe nesta versão.'; })
          .catch(() => { text.textContent = ''; });
      });
    }
  });
}

/** Ajustes › Cores dos assuntos: toque num assunto para escolher a cor */
export function topicColorsSheet({ onClose } = {}) {
  openSheet({
    title: 'Cores dos assuntos',
    tall: true,
    onClose,
    content: (body) => {
      const render = () => {
        // Trocar uma cor redesenha a lista: fica onde estava
        const scroller = body.scrollHeight > body.clientHeight ? body : body.parentElement;
        const y = scroller.scrollTop;
        requestAnimationFrame(() => { scroller.scrollTop = y; });
        clear(body);
        body.appendChild(el('p', { class: 'muted small', text: 'Ao destacar um versículo, ele recebe a cor do seu assunto. Toque num assunto para trocar a cor.' }));
        grouped().forEach(({ title, list }) => {
          body.appendChild(el('h2', { class: 'section-title', text: title }));
          list.forEach((topic) => {
            const palette = el('div', { class: 'swatches small hidden' }, data.HIGHLIGHT_COLORS.map((color) => el('button', {
              class: `swatch hl-${color} ${data.topicColor(topic.id) === color ? 'on' : ''}`, 'aria-label': COLOR_NAMES[color], title: COLOR_NAMES[color],
              onclick: () => { data.setTopicColor(topic.id, color); render(); }
            })));
            body.appendChild(el('button', {
              class: 'option topic-color-option',
              onclick: () => {
                body.querySelectorAll('.swatches.small').forEach((node) => { if (node !== palette) node.classList.add('hidden'); });
                palette.classList.toggle('hidden');
              }
            }, [el('span', { class: `topic-dot hl-${data.topicColor(topic.id)}` }), el('span', { text: topicName(topic.id) })]));
            body.appendChild(palette);
          });
        });
        body.appendChild(el('button', { class: 'btn ghost block', text: 'Repor as cores sugeridas', onclick: () => { data.resetTopicColors(); render(); } }));
      };
      render();
    }
  });
}
