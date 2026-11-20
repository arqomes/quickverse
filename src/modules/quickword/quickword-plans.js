// src/modules/quickword/quickword-plans.js - Planos de leitura do QuickWord
//
// Carregado antes de quickword-renderer.js. O renderer chama
// window.QWPlans.create(ctx) com os utilitários de que este módulo precisa.
(() => {
  const TEMPLATE_ICONS = { rpsp: 'sparkle', 'bible-year': 'book', 'ot-nt': 'library', 'nt-90': 'cross', 'gospels-30': 'feather', 'psalms-proverbs': 'music', custom: 'sliders' };

  // ---------- datas (sempre no fuso local, no formato AAAA-MM-DD) ----------
  function todayISO() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }

  function toUTC(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  }

  function addDays(iso, days) {
    const date = new Date(toUTC(iso) + days * 86400000);
    return date.toISOString().slice(0, 10);
  }

  function diffDays(fromIso, toIso) {
    return Math.round((toUTC(toIso) - toUTC(fromIso)) / 86400000);
  }

  function create(ctx) {
    const { api, el, t, toast, goTo, showSection, getBoot, getPlanId, setPlanId, bookName } = ctx;

    let templates = [];
    let plans = [];
    let current = null;
    let creating = false;
    let draft = null;
    let banner = null;   // { planId, dayIndex, readingIndex }

    const view = () => document.getElementById('plan-view');
    const planName = (plan) => plan?.name?.trim() || t(`qw.plan.tpl.${plan?.templateId}`) || t('qw.plan.title');

    // Planos sincronizados (ex.: Reavivados por Sua Palavra): o capítulo de cada data é fixo
    const isSynced = (plan) => templates.some((tpl) => tpl.synced && tpl.id === plan?.templateId);

    function dateLabel(iso, style = 'medium') {
      const date = new Date(toUTC(iso));
      return new Intl.DateTimeFormat(getBoot().dateLocale, { dateStyle: style, timeZone: 'UTC' }).format(date);
    }

    function readingLabel(reading) {
      const name = bookName(reading.bookId);
      return reading.from === reading.to ? `${name} ${reading.from}` : `${name} ${reading.from}-${reading.to}`;
    }

    // ---------- estado de um plano ----------
    const isDone = (plan, day, reading) => plan.done.includes(`${day}.${reading}`);
    const dayFinished = (plan, day) => plan.days[day].length > 0 && plan.days[day].every((_, r) => isDone(plan, day, r));

    function status(plan) {
      const total = plan.days.length;
      const finished = plan.days.filter((_, i) => dayFinished(plan, i)).length;
      const firstOpen = plan.days.findIndex((_, i) => !dayFinished(plan, i));
      const todayIndex = diffDays(plan.startDate, todayISO());
      return {
        total,
        finished,
        percent: total ? Math.round((finished / total) * 100) : 0,
        firstOpen,                          // -1 = tudo lido
        todayIndex,                         // pode ser negativo (ainda não começou) ou >= total
        complete: firstOpen === -1
      };
    }

    function statusText(plan, info) {
      if (info.complete) return t('qw.plan.finished');
      if (isSynced(plan)) {
        if (info.todayIndex >= info.total) return t('qw.plan.syncedOver');
        return t(dayFinished(plan, info.todayIndex) ? 'qw.plan.syncedDone' : 'qw.plan.syncedPending');
      }
      if (info.todayIndex < 0) return t('qw.plan.notStarted', { date: dateLabel(plan.startDate, 'long') });
      const delta = info.todayIndex - info.firstOpen;
      if (delta > 0) return t('qw.plan.behind', { count: delta });
      if (delta < 0) return t('qw.plan.ahead', { count: -delta });
      return t('qw.plan.onTrack');
    }

    // ---------- dados ----------
    async function refreshList() {
      plans = await api.listPlans();
    }

    async function selectPlan(id) {
      current = id ? await api.getPlan(id) : null;
      creating = false;
      setPlanId(current ? current.id : null);
      render();
    }

    async function toggleReading(day, reading, value) {
      current = await api.setPlanDone({ id: current.id, key: `${day}.${reading}`, value });
      if (value && dayFinished(current, day)) toast(t('qw.plan.dayDone', { n: day + 1 }));
      await afterChange();
    }

    async function afterChange() {
      await refreshList();
      renderList();
      renderPlan();
      renderShortcuts();
    }

    // ---------- marcar vários de uma vez ----------
    let lastClicked = null;   // { day, index } da última caixa clicada (para Shift+clique)

    /** Chaves "dia.leitura" de todas as leituras entre dois pontos (inclusive) */
    function keysBetween(a, b) {
      const order = (p) => p.day * 1000 + p.index;
      const [from, to] = order(a) <= order(b) ? [a, b] : [b, a];
      const keys = [];
      for (let day = from.day; day <= to.day; day += 1) {
        current.days[day].forEach((_, index) => {
          if (day === from.day && index < from.index) return;
          if (day === to.day && index > to.index) return;
          keys.push(`${day}.${index}`);
        });
      }
      return keys;
    }

    /** Todas as leituras dos dias 0..lastDay */
    function keysUpTo(lastDay) {
      const keys = [];
      for (let day = 0; day <= Math.min(lastDay, current.days.length - 1); day += 1) {
        current.days[day].forEach((_, index) => keys.push(`${day}.${index}`));
      }
      return keys;
    }

    async function markMany(keys, value) {
      if (!keys.length) return;
      current = await api.setPlanDoneMany({ id: current.id, keys, value });
      toast(t(value ? 'qw.plan.markedMany' : 'qw.plan.unmarkedMany', { count: keys.length }));
      await afterChange();
    }

    async function markUpTo(day) {
      const keys = keysUpTo(day).filter((key) => !current.done.includes(key));
      if (!keys.length) { toast(t('qw.plan.nothingToMark')); return; }
      await markMany(keys, true);
    }

    async function markPast() {
      const info = status(current);
      const lastDay = Math.min(info.todayIndex, info.total) - 1;
      if (lastDay < 0) { toast(t('qw.plan.nothingToMark')); return; }
      const keys = keysUpTo(lastDay).filter((key) => !current.done.includes(key));
      if (!keys.length) { toast(t('qw.plan.nothingToMark')); return; }
      const days = new Set(keys.map((key) => key.split('.')[0])).size;
      if (!(await api.confirm(t('qw.plan.confirmMarkPast', { count: days })))) return;
      await markMany(keys, true);
    }

    // ---------- lista ----------
    function renderList() {
      const list = document.getElementById('plan-list-items');
      if (!list) return;
      list.innerHTML = '';
      plans.forEach((plan) => {
        const percent = plan.totalDays ? Math.round((plan.finishedDays / plan.totalDays) * 100) : 0;
        list.appendChild(el('button', {
          class: `sermon-item${current && plan.id === current.id && !creating ? ' active' : ''}`,
          onclick: () => selectPlan(plan.id)
        }, [
          el('span', { class: 'sermon-item-title', icon: TEMPLATE_ICONS[plan.templateId] || 'calendar', text: planName(plan) }),
          el('span', { class: 'plan-mini-bar' }, [el('span', { style: `width:${percent}%` })]),
          el('span', { class: 'sermon-item-meta', text: `${plan.finishedDays}/${plan.totalDays} · ${percent}%` })
        ]));
      });
    }

    // ---------- criar ----------
    function renderCreate(pane) {
      const books = getBoot().books;
      draft = draft || { templateId: templates[0]?.id || 'bible-year', startDate: todayISO(), name: '', custom: { fromBook: 'mateus', toBook: 'apocalipse', days: 60 } };

      const cards = el('div', { class: 'plan-templates' }, templates.map((tpl) => el('button', {
        class: `plan-template${draft.templateId === tpl.id ? ' active' : ''}`,
        onclick: () => { draft.templateId = tpl.id; renderPlan(); }
      }, [
        el('span', { class: 'plan-template-icon', icon: TEMPLATE_ICONS[tpl.id] || 'calendar' }),
        el('span', { class: 'plan-template-name', text: t(`qw.plan.tpl.${tpl.id}`) }),
        el('span', { class: 'plan-template-desc', text: t(`qw.plan.tpl.${tpl.id}Desc`) }),
        tpl.days ? el('span', { class: 'badge', text: t('qw.plan.days', { count: tpl.days }) }) : null
      ])));

      const bookSelect = (value, onChange) => {
        const select = el('select', {}, books.map((book) => el('option', { value: book.id, selected: book.id === value, text: book.name })));
        select.addEventListener('change', () => onChange(select.value));
        return select;
      };

      const custom = draft.templateId === 'custom'
        ? el('div', { class: 'sermon-meta' }, [
          el('label', {}, [el('span', { text: t('qw.plan.customFrom') }), bookSelect(draft.custom.fromBook, (v) => { draft.custom.fromBook = v; })]),
          el('label', {}, [el('span', { text: t('qw.plan.customTo') }), bookSelect(draft.custom.toBook, (v) => { draft.custom.toBook = v; })]),
          el('label', {}, [el('span', { text: t('qw.plan.customDays') }), (() => {
            const input = el('input', { type: 'number', min: 1, max: 1500, value: draft.custom.days });
            input.addEventListener('input', () => { draft.custom.days = parseInt(input.value, 10) || 1; });
            return input;
          })()])
        ])
        : null;

      const synced = templates.some((tpl) => tpl.synced && tpl.id === draft.templateId);
      const start = el('input', { type: 'date', value: draft.startDate });
      start.addEventListener('input', () => { draft.startDate = start.value || todayISO(); });
      const name = el('input', { type: 'text', value: draft.name, placeholder: t(`qw.plan.tpl.${draft.templateId}`) });
      name.addEventListener('input', () => { draft.name = name.value; });

      const createButton = el('button', { class: 'btn', text: t('qw.plan.create'), onclick: async () => {
        createButton.disabled = true;
        try {
          current = await api.createPlan({
            templateId: draft.templateId,
            // Sem nome escolhido, fica vazio e mostra-se o nome do modelo na língua da interface
            name: draft.name.trim(),
            startDate: draft.startDate,
            custom: draft.custom
          });
          setPlanId(current.id);
          creating = false;
          draft = null;
          await refreshList();
          render();
        } finally {
          createButton.disabled = false;
        }
      } });

      pane.append(
        el('h3', { class: 'plan-heading', text: t('qw.plan.choose') }),
        cards,
        custom,
        el('div', { class: 'sermon-meta' }, [
          el('label', {}, [el('span', { text: t('qw.plan.planName') }), name]),
          synced
            ? el('p', { class: 'muted', text: t('qw.plan.syncedNote') })
            : el('label', {}, [el('span', { text: t('qw.plan.startDate') }), start])
        ]),
        el('div', { class: 'sermon-add' }, [
          createButton,
          plans.length ? el('button', { class: 'btn btn-ghost', text: t('qw.plan.cancel'), onclick: () => { creating = false; draft = null; render(); } }) : null
        ])
      );
    }

    // ---------- plano ----------
    function readingRow(day, index, reading) {
      const checkbox = el('input', { type: 'checkbox', checked: isDone(current, day, index), title: t('qw.plan.shiftHint') });
      // Shift+clique: aplica o mesmo estado a todas as leituras desde a última caixa clicada
      checkbox.addEventListener('click', (event) => {
        const value = checkbox.checked;
        const here = { day, index };
        if (event.shiftKey && lastClicked) {
          markMany(keysBetween(lastClicked, here), value);
        } else {
          toggleReading(day, index, value);
        }
        lastClicked = here;
      });
      return el('div', { class: `plan-reading${isDone(current, day, index) ? ' done' : ''}` }, [
        el('label', { class: 'plan-reading-label' }, [checkbox, el('span', { text: readingLabel(reading) })]),
        el('button', { class: 'btn btn-ghost plan-read-btn', text: t('qw.plan.read'), onclick: () => read(current.id, day, index) })
      ]);
    }

    function renderPlan() {
      const pane = document.getElementById('plan-pane');
      if (!pane) return;
      pane.innerHTML = '';
      document.getElementById('plan-actions')?.classList.toggle('hidden', !current || creating);

      if (creating || !current) {
        renderCreate(pane);
        return;
      }

      const info = status(current);
      const name = el('input', { type: 'text', class: 'sermon-title-input', value: current.name, placeholder: planName(current) });
      let nameTimer = null;
      name.addEventListener('input', () => {
        clearTimeout(nameTimer);
        nameTimer = setTimeout(async () => {
          current = await api.updatePlan({ id: current.id, name: name.value });
          await refreshList();
          renderList();
        }, 500);
      });

      // Dia em foco: hoje (se ainda não estiver lido), senão o primeiro por ler
      // Num plano sincronizado é sempre o dia de hoje, mesmo com dias anteriores por ler
      const synced = isSynced(current);
      document.getElementById('plan-catch-up')?.classList.toggle('hidden', synced);
      const pin = document.getElementById('plan-pin');
      if (pin) pin.textContent = isPinned(current.id) ? t('qw.plan.unpin') : t('qw.plan.pin');
      const focusDay = info.complete ? null
        : synced ? (info.todayIndex >= 0 && info.todayIndex < info.total ? info.todayIndex : null)
        : (info.todayIndex >= 0 && info.todayIndex < info.total && !dayFinished(current, info.todayIndex) ? Math.min(info.todayIndex, info.firstOpen) : info.firstOpen);

      pane.append(
        name,
        el('div', { class: 'plan-progress' }, [
          el('div', { class: 'plan-bar' }, [el('span', { style: `width:${info.percent}%` })]),
          el('div', { class: 'plan-progress-text' }, [
            el('span', { text: t('qw.plan.progress', { done: info.finished, total: info.total, percent: info.percent }) }),
            el('span', { class: `plan-status${info.todayIndex - info.firstOpen > 0 && !info.complete && !synced ? ' behind' : ''}`, text: statusText(current, info) })
          ])
        ])
      );

      if (focusDay !== null && focusDay >= 0) {
        const isToday = focusDay === info.todayIndex;
        pane.appendChild(el('div', { class: 'plan-today' }, [
          el('div', { class: 'plan-today-head' }, [
            el('span', { class: 'plan-today-title', text: isToday ? t('qw.plan.todayReading') : t('qw.plan.nextUnread') }),
            el('span', { class: 'muted', text: `${t('qw.plan.day', { n: focusDay + 1 })} · ${dateLabel(addDays(current.startDate, focusDay), 'full')}` })
          ]),
          ...current.days[focusDay].map((reading, index) => readingRow(focusDay, index, reading))
        ]));
      }

      // Todos os dias
      const days = el('div', { class: 'plan-days' });
      current.days.forEach((readings, day) => {
        const finished = dayFinished(current, day);
        days.appendChild(el('div', {
          class: `plan-day${finished ? ' finished' : ''}${day === info.todayIndex ? ' today' : ''}`,
          'data-day': day
        }, [
          el('div', { class: 'plan-day-head' }, [
            el('span', { class: 'plan-day-number', text: t('qw.plan.day', { n: day + 1 }) }),
            el('span', { class: 'plan-day-date', text: day === info.todayIndex ? t('qw.plan.today') : dateLabel(addDays(current.startDate, day)) }),
            finished ? null : el('button', {
              class: 'plan-upto', type: 'button', title: t('qw.plan.upToTitle', { n: day + 1 }), text: t('qw.plan.upTo'),
              onclick: () => markUpTo(day)
            })
          ]),
          el('div', { class: 'plan-day-readings' }, readings.map((reading, index) => readingRow(day, index, reading)))
        ]));
      });
      pane.append(el('h3', { class: 'plan-heading', text: t('qw.plan.allDays') }), days);

      // Levar a lista até perto do dia em foco
      if (focusDay !== null && focusDay > 2) {
        setTimeout(() => {
          const node = days.querySelector(`[data-day="${Math.max(0, focusDay - 1)}"]`);
          if (node) days.scrollTop = node.offsetTop - days.offsetTop;
        }, 0);
      }
    }

    async function catchUp() {
      const info = status(current);
      if (info.complete || info.firstOpen < 0) return;
      current = await api.updatePlan({ id: current.id, startDate: addDays(todayISO(), -info.firstOpen) });
      await refreshList();
      render();
      renderShortcuts();
    }

    async function deleteCurrent() {
      if (!current) return;
      if (!(await api.confirm(t('qw.plan.confirmDelete', { name: planName(current) })))) return;
      await api.deletePlan(current.id);
      if (banner?.planId === current.id) closeBanner();
      if (isPinned(current.id)) ctx.setPinned(pinned().filter((id) => id !== current.id));
      renderShortcuts();
      current = null;
      setPlanId(null);
      await refreshList();
      if (plans.length) await selectPlan(plans[0].id);
      else { creating = true; render(); }
    }

    // ---------- vista ----------
    function render() {
      const root = view();
      root.innerHTML = '';
      root.append(
        el('div', { class: 'lex-top sermon-top' }, [
          el('button', { class: 'btn btn-ghost', text: t('qw.lex.back'), onclick: () => ctx.showStudyHome() }),
          el('h2', { text: t('qw.plan.title') }),
          el('div', { class: 'sermon-actions', id: 'plan-actions' }, [
            el('button', { class: 'btn btn-ghost', id: 'plan-pin', onclick: togglePin }),
            el('button', { class: 'btn btn-ghost', title: t('qw.plan.markPastTitle'), text: t('qw.plan.markPast'), onclick: markPast }),
            el('button', { class: 'btn btn-ghost', id: 'plan-catch-up', title: t('qw.plan.catchUpTitle'), text: t('qw.plan.catchUp'), onclick: catchUp }),
            el('button', { class: 'btn btn-ghost danger', text: t('qw.plan.delete'), onclick: deleteCurrent })
          ])
        ]),
        el('div', { class: 'sermon-layout' }, [
          el('aside', { class: 'sermon-list' }, [
            el('button', { class: 'btn sermon-new', text: t('qw.plan.new'), onclick: () => { creating = true; draft = null; renderList(); renderPlan(); } }),
            el('div', { id: 'plan-list-items' })
          ]),
          el('div', { class: 'sermon-pane', id: 'plan-pane' })
        ])
      );
      renderList();
      renderPlan();
    }

    async function open(id = null) {
      showSection('study');
      ctx.hideStudyViews();
      view().classList.remove('hidden');
      if (!templates.length) templates = await api.getPlanTemplates();
      await refreshList();
      const wanted = id || current?.id || getPlanId();
      const target = plans.some((plan) => plan.id === wanted) ? wanted : plans[0]?.id;
      current = target ? await api.getPlan(target) : null;
      creating = !current;
      render();
    }

    // ---------- leitura do dia fixada na barra lateral ----------
    const pinned = () => (ctx.getPinned ? ctx.getPinned() : []);
    const isPinned = (id) => pinned().includes(id);

    async function togglePin() {
      if (!current) return;
      const list = pinned();
      const next = isPinned(current.id) ? list.filter((id) => id !== current.id) : [...list, current.id];
      ctx.setPinned(next);
      toast(t(isPinned(current.id) ? 'qw.plan.pinned' : 'qw.plan.unpinned'));
      renderPlan();
      renderShortcuts();
    }

    /** Dia a mostrar no atalho: hoje nos planos sincronizados; nos outros, o mesmo dia em foco do plano */
    function shortcutDay(plan) {
      const info = status(plan);
      if (info.complete) return null;
      if (isSynced(plan)) return info.todayIndex >= 0 && info.todayIndex < info.total ? info.todayIndex : null;
      if (info.todayIndex >= 0 && info.todayIndex < info.total && !dayFinished(plan, info.todayIndex)) return Math.min(info.todayIndex, info.firstOpen);
      return info.firstOpen;
    }

    let shortcutsBusy = null;
    async function renderShortcuts() {
      const node = document.getElementById('plan-shortcuts');
      if (!node) return;
      // Evita desenhar duas vezes ao mesmo tempo (chamadas seguidas)
      if (shortcutsBusy) { await shortcutsBusy; }
      shortcutsBusy = (async () => {
        const ids = pinned();
        if (ids.length && !templates.length) templates = await api.getPlanTemplates();
        const loaded = (await Promise.all(ids.map((id) => api.getPlan(id)))).filter(Boolean);
        // Planos apagados saem da lista
        if (loaded.length !== ids.length) ctx.setPinned(loaded.map((plan) => plan.id));
        node.innerHTML = '';
        node.classList.toggle('hidden', !loaded.length);
        if (!loaded.length) return;
        node.appendChild(el('div', { class: 'nav-label', text: t('qw.plan.todayReading') }));
        loaded.forEach((plan) => {
          const day = shortcutDay(plan);
          const readings = day === null ? [] : plan.days[day];
          const finished = day !== null && dayFinished(plan, day);
          const label = day === null ? t('qw.plan.finished') : readings.map(readingLabel).join(' · ');
          const firstOpen = day === null ? -1 : readings.findIndex((_, i) => !isDone(plan, day, i));
          node.appendChild(el('button', {
            class: `rail-item plan-shortcut${finished ? ' done' : ''}`,
            icon: finished ? 'check' : (TEMPLATE_ICONS[plan.templateId] || 'calendar'),
            title: `${planName(plan)} — ${label}`,
            onclick: () => (day === null ? open(plan.id) : read(plan.id, day, Math.max(0, firstOpen)))
          }, [
            el('span', { class: 'plan-shortcut-text' }, [
              el('span', { class: 'plan-shortcut-reading', text: label }),
              el('span', { class: 'plan-shortcut-plan', text: planName(plan) })
            ])
          ]));
        });
      })();
      try { await shortcutsBusy; } finally { shortcutsBusy = null; }
    }

    // A data muda à meia-noite: atualizar ao voltar à janela e de tempos a tempos
    window.addEventListener('focus', () => renderShortcuts());
    setInterval(() => renderShortcuts(), 10 * 60 * 1000);

    // ---------- barra do plano na Bíblia ----------
    function closeBanner() {
      banner = null;
      const node = document.getElementById('plan-banner');
      node.classList.add('hidden');
      node.innerHTML = '';
    }

    async function renderBanner() {
      const node = document.getElementById('plan-banner');
      if (!banner) { closeBanner(); return; }
      const plan = await api.getPlan(banner.planId);
      if (!plan || !plan.days[banner.dayIndex]) { closeBanner(); return; }
      if (current && current.id === plan.id) current = plan;

      const readings = plan.days[banner.dayIndex];
      const reading = readings[banner.readingIndex];
      const done = isDone(plan, banner.dayIndex, banner.readingIndex);
      const nextIndex = readings.findIndex((_, i) => i !== banner.readingIndex && !isDone(plan, banner.dayIndex, i));
      const finished = dayFinished(plan, banner.dayIndex);

      node.innerHTML = '';
      // append() escreveria "null" para os botões que não se aplicam
      node.append(...[
        el('span', { class: 'plan-banner-title', icon: 'calendar', text: t('qw.plan.banner', { plan: planName(plan), n: banner.dayIndex + 1 }) }),
        el('span', { class: 'plan-banner-reading', text: readingLabel(reading) }),
        el('span', { class: 'plan-banner-spacer' }),
        finished ? el('span', { class: 'plan-banner-done', text: t('qw.plan.dayDone', { n: banner.dayIndex + 1 }) }) : null,
        !done ? el('button', { class: 'btn', text: t('qw.plan.markRead'), onclick: async () => {
          await api.setPlanDone({ id: plan.id, key: `${banner.dayIndex}.${banner.readingIndex}`, value: true });
          await refreshList();
          renderShortcuts();
          if (current && current.id === plan.id) {
            current = await api.getPlan(plan.id);
            if (!view().classList.contains('hidden')) render();
          }
          renderBanner();
        } }) : null,
        done && nextIndex >= 0 ? el('button', { class: 'btn btn-ghost', text: t('qw.plan.nextInDay', { label: readingLabel(readings[nextIndex]) }), onclick: () => read(plan.id, banner.dayIndex, nextIndex) }) : null,
        el('button', { class: 'icon-mini', title: t('qw.plan.closeBanner'), icon: 'close', onclick: closeBanner })
      ].filter(Boolean));
      node.classList.remove('hidden');
    }

    /** Abre uma leitura do plano na Bíblia, com a barra do plano por cima */
    async function read(planId, dayIndex, readingIndex) {
      const plan = current && current.id === planId ? current : await api.getPlan(planId);
      const reading = plan?.days[dayIndex]?.[readingIndex];
      if (!reading) return;
      banner = { planId, dayIndex, readingIndex };
      setPlanId(planId);
      showSection('bible');
      await renderBanner();
      goTo(reading.bookId, reading.from);
    }

    return { open, read, closeBanner, renderShortcuts, isOpen: () => !view().classList.contains('hidden') };
  }

  window.QWPlans = { create, todayISO, addDays, diffDays };
})();
