// src/modules/quickword/quickword-topics.js - Assuntos dos versículos no QuickWord
//
// Cada versículo classificado pertence a um ou mais assuntos: temas gerais (promessa,
// oração…) e as 28 crenças adventistas (shared/data/verse-topics.json). Aqui ficam:
// - a cor de cada assunto (a sugerida ou a escolhida nas Configurações);
// - a marcação automática: o versículo é marcado na cor do seu assunto;
// - o estudo por assunto: a lista das passagens de cada assunto (aba Estudo).
// Carregado antes de quickword-renderer.js, que chama window.QWTopics.create(ctx).
(() => {
  function create(ctx) {
    const { api, el, t, toast, getBoot, getState, saveState, getPassage, getLanguage, getVersion, formatRef, goTo, pickTheme, showStudyView, showStudyHome, onColorsChanged } = ctx;

    const data = () => getBoot().topics || { colors: [], groups: [], sections: [], list: [] };
    const get = (id) => data().list.find((topic) => topic.id === id) || null;
    const localized = (name) => name?.[getLanguage()] || name?.pt || '';

    /** Nome do assunto; as crenças levam o número ("20. O Sábado") */
    function name(id) {
      const topic = get(id);
      if (!topic) return '';
      return topic.number ? `${topic.number}. ${localized(topic.name)}` : localized(topic.name);
    }

    /** Cor do assunto: a escolhida pelo utilizador ou a sugerida */
    function color(id) {
      const chosen = getState().hlTopicColors?.[id];
      if (data().colors.includes(chosen)) return chosen;
      return get(id)?.color || null;
    }

    /**
     * Assuntos dos versículos dados (do capítulo aberto), os mais comuns primeiro.
     * `direct` é o assunto a usar sem perguntar: o único, comum a todos os versículos.
     */
    function ofVerses(verses) {
      const map = getPassage()?.topics || {};
      const count = new Map();
      verses.forEach((verse) => (map[verse] || []).forEach((id) => count.set(id, (count.get(id) || 0) + 1)));
      const order = data().list.map((topic) => topic.id);
      const ids = [...count.keys()].filter(get).sort((a, b) => count.get(b) - count.get(a) || order.indexOf(a) - order.indexOf(b));
      const direct = ids.length === 1 && count.get(ids[0]) === verses.length ? ids[0] : null;
      return { ids, direct };
    }

    // ---------- escolha entre vários assuntos ----------
    let menu = null;
    function closeMenu() {
      if (!menu) return;
      menu.remove();
      menu = null;
      document.removeEventListener('mousedown', outside, true);
      document.removeEventListener('keydown', onKey, true);
    }
    const outside = (event) => { if (menu && !menu.contains(event.target)) closeMenu(); };
    const onKey = (event) => { if (event.key === 'Escape') closeMenu(); };

    /** Botão de um assunto (bolinha na cor dele + nome) */
    function topicButton(id, onPick, className = 'topic-option') {
      return el('button', { class: className, type: 'button', 'data-topic': id, onclick: () => onPick(id) }, [
        el('span', { class: `hl-dot hl-dot-${color(id)}` }),
        el('span', { class: 'topic-option-name', text: name(id) })
      ]);
    }

    /** Lista curta dos assuntos, junto do botão: o utilizador escolhe com qual marcar */
    function pickMenu(anchor, ids, onPick) {
      closeMenu();
      menu = el('div', { class: 'topic-menu', id: 'topic-menu', role: 'menu' }, [
        el('div', { class: 'topic-menu-title', text: t('qw.topic.pick') }),
        ...ids.map((id) => topicButton(id, (picked) => { closeMenu(); onPick(picked); }))
      ]);
      document.body.appendChild(menu);
      const box = anchor.getBoundingClientRect();
      const { width, height } = menu.getBoundingClientRect();
      menu.style.left = `${Math.max(8, Math.min(box.left, window.innerWidth - width - 8))}px`;
      menu.style.top = `${box.bottom + height + 8 > window.innerHeight ? Math.max(8, box.top - height - 6) : box.bottom + 6}px`;
      setTimeout(() => {
        document.addEventListener('mousedown', outside, true);
        document.addEventListener('keydown', onKey, true);
      }, 0);
    }

    /**
     * Marcação automática: um só assunto marca direto; vários abrem a lista; nenhum
     * devolve false (quem chama mostra a paleta de cores, como sempre).
     */
    function mark(verses, anchor, apply) {
      const { ids, direct } = ofVerses(verses);
      if (!ids.length) return false;
      if (direct) apply(direct);
      else pickMenu(anchor, ids, apply);
      return true;
    }

    // ---------- cores dos assuntos (Configurações) ----------
    function colorEditor() {
      const root = el('div', { class: 'topic-colors', id: 'topic-colors' });
      let openRow = null;
      const setColor = (id, value) => {
        const next = { ...(getState().hlTopicColors || {}) };
        if (value === get(id).color) delete next[id];
        else next[id] = value;
        saveState({ hlTopicColors: next });
        onColorsChanged();
      };
      const row = (topic) => {
        const dot = el('span', { class: `hl-dot hl-dot-${color(topic.id)}` });
        const palette = el('div', { class: 'topic-color-palette hidden' });
        const paint = () => {
          dot.className = `hl-dot hl-dot-${color(topic.id)}`;
          palette.replaceChildren(...data().colors.map((value) => el('button', {
            class: `hl-dot hl-dot-${value}${color(topic.id) === value ? ' active' : ''}`, type: 'button', 'data-color': value,
            title: t(`qw.hl.color.${value}`), 'aria-label': t(`qw.hl.color.${value}`),
            onclick: () => { setColor(topic.id, value); paint(); }
          })));
        };
        paint();
        const button = el('button', {
          class: 'topic-color-btn', type: 'button', 'data-topic': topic.id, title: t('qw.topic.changeColor'),
          onclick: () => {
            if (openRow && openRow !== palette) openRow.classList.add('hidden');
            palette.classList.toggle('hidden');
            openRow = palette;
          }
        }, [dot, el('span', { class: 'topic-color-name', text: name(topic.id) })]);
        return el('div', { class: 'topic-color-row' }, [button, palette]);
      };
      const block = (title, list) => el('div', { class: 'topic-color-group' }, [
        el('div', { class: 'topic-color-title', text: title }),
        ...list.map(row)
      ]);
      const { list, groups, sections } = data();
      const themes = list.filter((topic) => topic.group === 'tema');
      root.append(
        el('p', { class: 'muted small', text: t('qw.topic.colorsHint') }),
        block(localized(groups.find((g) => g.id === 'tema')?.name), themes),
        ...sections.map((section) => block(
          `${localized(groups.find((g) => g.id === 'crenca')?.name)} · ${localized(section.name)}`,
          list.filter((topic) => topic.section === section.id)
        )),
        el('button', {
          class: 'btn btn-ghost topic-colors-reset', id: 'topic-colors-reset', type: 'button', text: t('qw.topic.resetColors'),
          onclick: () => {
            saveState({ hlTopicColors: {} });
            onColorsChanged();
            root.replaceWith(colorEditor());
          }
        })
      );
      return root;
    }

    // ---------- estudo por assunto ----------
    let currentId = null;
    let loadToken = 0;

    function renderList(view) {
      const { list, groups, sections } = data();
      const item = (topic) => el('button', {
        class: `topic-item${topic.id === currentId ? ' active' : ''}`, type: 'button', 'data-topic': topic.id,
        onclick: () => openTopic(topic.id)
      }, [
        el('span', { class: `hl-dot hl-dot-${color(topic.id)}` }),
        el('span', { class: 'topic-item-name', text: name(topic.id) }),
        el('b', { text: String(topic.count) })
      ]);
      const title = (text) => el('div', { class: 'topic-list-title', text });
      const side = view.querySelector('#topic-list');
      side.replaceChildren(
        title(localized(groups.find((g) => g.id === 'tema')?.name)),
        ...list.filter((topic) => topic.group === 'tema').map(item),
        ...sections.flatMap((section) => [
          title(`${localized(groups.find((g) => g.id === 'crenca')?.name)} · ${localized(section.name)}`),
          ...list.filter((topic) => topic.section === section.id).map(item)
        ])
      );
    }

    async function openTopic(id) {
      const view = document.getElementById('topic-view');
      const topic = get(id);
      if (!view || !topic) return;
      currentId = id;
      renderList(view);
      const main = view.querySelector('#topic-main');
      const token = (loadToken += 1);
      main.replaceChildren(el('div', { class: 'loading', text: t('qw.loading') }));
      const version = getVersion();
      const passages = await api.topicPassages({ topicId: id, version });
      if (token !== loadToken) return;
      const refs = passages.map((p) => formatRef(p.bookId, p.chapter, Array.from({ length: p.to - p.from + 1 }, (_, i) => p.from + i)));
      main.replaceChildren(
        el('div', { class: 'topic-head' }, [
          el('div', {}, [
            el('div', { class: 'eyebrow', text: localized(data().groups.find((g) => g.id === topic.group)?.name) }),
            el('h2', {}, [el('span', { class: `hl-dot hl-dot-${color(id)}` }), el('span', { text: name(id) })]),
            el('p', { class: 'muted small', text: t('qw.topic.summary', { verses: topic.count, passages: passages.length, version }) })
          ]),
          el('button', {
            class: 'btn btn-ghost', id: 'topic-add-theme', type: 'button', icon: 'bookmark', text: t('qw.topic.addToStudy'),
            title: t('qw.topic.addToStudyTitle'),
            onclick: (event) => pickTheme(event.currentTarget, refs)
          })
        ]),
        el('div', { class: 'topic-passages' }, passages.map((p) => el('div', {
          class: 'result topic-passage', 'data-ref': p.ref,
          onclick: () => goTo(p.bookId, p.chapter, p.from, p.to)
        }, [
          el('div', { class: 'result-ref', text: p.ref }),
          el('div', { class: 'result-text' }, p.verses.length
            ? p.verses.flatMap((v) => [p.verses.length > 1 ? el('sup', { text: String(v.verse) }) : null, `${v.text} `])
            : [el('span', { class: 'muted', text: t('qw.bible.notInVersion') })])
        ])))
      );
      main.scrollTop = 0;
    }

    /** Abre a vista dos assuntos na aba Estudo (num assunto, se for dado) */
    function open(id = null) {
      const view = document.getElementById('topic-view');
      showStudyView('topic-view');
      view.replaceChildren(
        el('div', { class: 'topic-top' }, [
          el('button', { class: 'study-back', type: 'button', text: `‹ ${t('qw.nav.study')}`, onclick: showStudyHome }),
          el('h1', { text: t('qw.topic.title') }),
          el('p', { class: 'muted', text: t('qw.topic.subtitle') })
        ]),
        el('div', { class: 'topic-body' }, [
          el('aside', { class: 'panel topic-list', id: 'topic-list' }),
          el('section', { class: 'panel topic-main', id: 'topic-main' })
        ])
      );
      openTopic(id && get(id) ? id : currentId || data().list[0]?.id);
    }

    return { get, name, color, ofVerses, mark, topicButton, colorEditor, open, closeMenu };
  }

  window.QWTopics = { create };
})();
