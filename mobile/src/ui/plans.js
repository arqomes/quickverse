// Planos de leitura (como no QuickWord do desktop) e os lembretes ao longo do dia

import { el, clear, icon, pushPage, openSheet, toast, confirmDialog, emptyState } from './dom';
import * as data from '../core/data';
import { BOOKS, bookName } from '../core/refs';
import * as plans from '../core/plans';
import * as reminders from '../core/reminders';
import { shareFile } from '../core/native';

const WEEKDAY = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' });
const dateOf = (plan, index) => {
  const [y, m, d] = plan.startDate.split('-').map(Number);
  return new Date(y, m - 1, d + index);
};

/** Cartão "Leitura de hoje" do plano principal (topo da aba Estudo); null sem plano */
export function todayCard({ goTo, onChange }) {
  const plan = plans.mainPlan();
  if (!plan) return null;
  const index = plans.dayIndex(plan);
  const readings = plans.readingsOf(plan, index);
  const allDone = readings.length && readings.every((r) => r.done);
  const text = readings.length ? readings.map(plans.readingLabel).join(' · ')
    : index < 0 ? `O plano começa em ${WEEKDAY.format(dateOf(plan, 0))}` : 'Plano concluído';
  return el('div', { class: `card plan-today${allDone ? ' done' : ''}` }, [
    el('button', { class: 'card-main as-button', onclick: () => openPlan(plan.id, { goTo, onChange }) }, [
      el('div', { class: 'card-icon plan-icon' }, [icon('check', 20)]),
      el('div', { class: 'card-main' }, [
        el('b', { text: readings.length ? `Leitura de hoje · ${text}` : plan.name }),
        el('span', { class: 'muted', text: readings.length ? `${plan.name} · dia ${index + 1} de ${plan.days.length}${allDone ? ' · lido ✓' : ''}` : text })
      ])
    ]),
    readings.length ? el('button', { class: 'btn primary small', onclick: () => goTo({ bookId: readings[0].bookId, chapter: readings[0].from }) }, [icon('book', 16), el('span', { text: 'Ler' })]) : null
  ]);
}

/** Lista de planos (secção "Planos" da aba Estudo) */
export function renderPlans(list, { goTo, onChange }) {
  const items = data.plans.recent();
  if (!items.length) {
    list.appendChild(emptyState('calendar', 'Nenhum plano de leitura', 'Toque em + para escolher um plano. Você pode receber versículos da leitura do dia ao longo do dia.'));
    return;
  }
  const main = plans.mainPlan();
  items.forEach((plan) => {
    const { finished, total } = plans.progress(plan);
    const index = plans.dayIndex(plan);
    list.appendChild(el('button', { class: 'card', onclick: () => openPlan(plan.id, { goTo, onChange }) }, [
      el('div', { class: 'card-icon plan-icon' }, [icon('calendar', 20)]),
      el('div', { class: 'card-main' }, [
        el('b', { text: plan.name || plans.templateName(plan.templateId) }),
        el('span', { class: 'muted', text: `${finished} de ${total} dias lidos${index >= 0 && index < total ? ` · hoje é o dia ${index + 1}` : ''}${plan.id === main?.id && reminders.prefs().enabled && reminders.prefs().usePlan ? ' · no devocional' : ''}` }),
        el('div', { class: 'plan-bar' }, [el('span', { style: { width: `${total ? Math.round((finished / total) * 100) : 0}%` } })])
      ]),
      icon('right', 18)
    ]));
  });
}

/** Escolher um modelo e criar o plano */
export function newPlanSheet({ goTo, onChange }) {
  const sheet = openSheet({
    title: 'Novo plano de leitura',
    tall: true,
    content: (body) => {
      plans.TEMPLATES.forEach((tpl) => body.appendChild(el('button', {
        class: 'option plan-template',
        onclick: async () => {
          if (tpl.id === 'custom') { sheet.close(); customSheet({ goTo, onChange }); return; }
          sheet.close();
          const plan = await plans.createPlan({ templateId: tpl.id });
          afterCreate(plan, { goTo, onChange });
        }
      }, [icon(tpl.id === 'custom' ? 'pen' : 'calendar', 20), el('span', {}, [
        el('b', { text: plans.templateName(tpl.id) }),
        el('small', { class: 'muted block', text: plans.templateDescription(tpl.id) })
      ])])));
    }
  });
}

function customSheet({ goTo, onChange }) {
  const bookSelect = (value) => el('select', { class: 'field' }, BOOKS.map((b) => el('option', { value: b.id, text: b.pt, selected: b.id === value })));
  const from = bookSelect('mateus');
  const to = bookSelect('joao');
  const days = el('input', { class: 'field', type: 'number', min: 1, max: 1500, value: 30 });
  const start = el('input', { class: 'field', type: 'date', value: plans.isoDate() });
  const sheet = openSheet({
    title: 'Plano personalizado',
    content: (body) => body.append(
      el('label', { class: 'form-field' }, [el('span', { text: 'Do livro' }), from]),
      el('label', { class: 'form-field' }, [el('span', { text: 'Até o livro' }), to]),
      el('label', { class: 'form-field' }, [el('span', { text: 'Em quantos dias' }), days]),
      el('label', { class: 'form-field' }, [el('span', { text: 'Começar em' }), start]),
      el('div', { class: 'dialog-actions' }, [el('button', { class: 'btn primary', text: 'Criar plano', onclick: async () => {
        sheet.close();
        const name = `${bookName(from.value)} – ${bookName(to.value)} em ${days.value} dias`;
        const plan = await plans.createPlan({ templateId: 'custom', custom: { fromBook: from.value, toBook: to.value, days: days.value }, startDate: start.value || plans.isoDate(), name });
        afterCreate(plan, { goTo, onChange });
      } })])
    )
  });
}

function afterCreate(plan, ctx) {
  // O primeiro plano passa a ser o dos lembretes
  if (!reminders.prefs().planId) data.setSettings({ reminders: { ...reminders.prefs(), planId: plan.id } });
  ctx.onChange?.();
  openPlan(plan.id, ctx);
  toast('Plano criado');
}

/** Página do plano: progresso, dias (à volta de hoje) e lembretes */
export function openPlan(id, { goTo, onChange }) {
  let plan = data.plans.get(id);
  if (!plan) return;
  let showAll = false;
  const page = pushPage({
    title: plan.name || 'Plano',
    className: 'plan-page',
    onClose: () => onChange?.(),
    render: (body) => draw(body)
  });
  page.setActions([
    { icon: 'bell', label: 'Lembretes', onclick: () => reminderSheet({ planId: plan.id, onDone: () => draw(page.body) }) },
    { icon: 'more', label: 'Mais', onclick: () => {
      const sheet = openSheet({ content: (b) => b.append(
        el('button', { class: 'option', onclick: () => { sheet.close(); markLate(); } }, [icon('check', 20), el('span', { text: 'Marcar dias atrasados como lidos' })]),
        el('button', { class: 'option', onclick: async () => { sheet.close(); const f = data.shareFile('plan', plan.id); if (f) await shareFile(f.name, 'qwshare', f.json).catch(() => toast('Não foi possível exportar')); } }, [icon('share', 20), el('span', { text: 'Enviar (.qwshare)' })]),
        el('button', { class: 'option danger-text', onclick: async () => {
          sheet.close();
          if (!(await confirmDialog('Apagar este plano de leitura?', { ok: 'Apagar', danger: true }))) return;
          data.plans.remove(plan.id);
          if (reminders.prefs().planId === plan.id) await reminders.setPrefs({ planId: null });
          else reminders.schedule();
          page.close();
          toast('Plano apagado');
        } }, [icon('trash', 20), el('span', { text: 'Apagar plano' })])
      ) });
    } }
  ]);

  function save(next) {
    plan = next;
    reminders.schedule();
  }

  function markLate() {
    const today = plans.dayIndex(plan);
    const keys = [];
    for (let i = 0; i < Math.min(today, plan.days.length); i += 1) plan.days[i].forEach((_, r) => keys.push(`${i}.${r}`));
    save(plans.setDone(plan, keys, true));
    draw(page.body);
  }

  function draw(body) {
    clear(body);
    const today = plans.dayIndex(plan);
    const { finished, total } = plans.progress(plan);
    const r = reminders.prefs();
    const isMain = plans.mainPlan()?.id === plan.id;
    body.append(
      el('div', { class: 'plan-head' }, [
        el('b', { text: `${finished} de ${total} dias lidos` }),
        el('div', { class: 'plan-bar big' }, [el('span', { style: { width: `${total ? Math.round((finished / total) * 100) : 0}%` } })]),
        el('span', { class: 'muted small', text: plans.templateDescription(plan.templateId) || `Começou em ${WEEKDAY.format(dateOf(plan, 0))}` })
      ]),
      el('button', { class: `reminder-row${r.enabled && r.usePlan && isMain ? ' on' : ''}`, onclick: () => reminderSheet({ planId: plan.id, onDone: () => draw(body) }) }, [
        icon('bell', 20),
        el('span', {}, [
          el('b', { text: r.enabled && r.usePlan && isMain ? `Devocional de ${r.every} em ${r.every} horas` : 'Devocional ao longo do dia' }),
          el('small', { class: 'muted block', text: r.enabled && r.usePlan && isMain ? `Das ${r.from}h às ${r.to}h: versículos marcantes da leitura de hoje e do que você estudar` : 'Versículos marcantes da leitura do dia, de algumas em algumas horas' })
        ]),
        icon('right', 18)
      ])
    );
    const from = showAll ? 0 : Math.max(0, Math.min(today, total - 1) - 3);
    const to = showAll ? total : Math.min(total, Math.max(today, 0) + 14);
    if (!showAll && from > 0) body.appendChild(el('button', { class: 'btn ghost block', text: `Ver os ${from} dias anteriores`, onclick: () => { showAll = true; draw(body); } }));
    // No plano sincronizado (Reavivados) entra-se a meio do ciclo: os dias anteriores não são "atrasados"
    const synced = !!plans.TEMPLATES.find((t) => t.id === plan.templateId)?.anchor;
    for (let i = from; i < to; i += 1) {
      const readings = plans.readingsOf(plan, i);
      const dayDone = readings.length && readings.every((x) => x.done);
      const check = el('input', { type: 'checkbox', class: 'switch-check', checked: dayDone, 'aria-label': 'Dia lido' });
      check.addEventListener('change', () => { save(plans.setDone(plan, readings.map((x) => x.key), check.checked)); draw(body); });
      body.appendChild(el('div', { class: `plan-day${i === today ? ' today' : ''}${dayDone ? ' done' : ''}${i < today && !dayDone && !synced ? ' late' : ''}` }, [
        el('div', { class: 'plan-date' }, [el('b', { text: i === today ? 'Hoje' : WEEKDAY.format(dateOf(plan, i)) }), el('small', { class: 'muted', text: `Dia ${i + 1}` })]),
        el('div', { class: 'plan-readings' }, readings.map((x) => el('button', {
          class: `chip${x.done ? ' off' : ''}`, text: plans.readingLabel(x),
          onclick: () => { page.close(); goTo({ bookId: x.bookId, chapter: x.from }); }
        }))),
        check
      ]));
    }
    if (!showAll && to < total) body.appendChild(el('button', { class: 'btn ghost block', text: `Ver todos os ${total} dias`, onclick: () => { showAll = true; draw(body); } }));
    if (!showAll && today > 2) requestAnimationFrame(() => body.querySelector('.plan-day.today')?.scrollIntoView({ block: 'center' }));
  }
}

/** Ajustes do devocional ao longo do dia (também em Ajustes > Devocional) */
export function reminderSheet({ planId = null, onDone } = {}) {
  const sheet = openSheet({
    title: 'Devocional ao longo do dia',
    content: (body) => {
      const draw = async () => {
        clear(body);
        const r = reminders.prefs();
        const list = data.plans.recent();
        const blocked = r.enabled && (await reminders.permission()) === 'denied';
        const enabled = el('input', { type: 'checkbox', class: 'switch', checked: r.enabled });
        enabled.addEventListener('change', async () => {
          if (enabled.checked && !(await reminders.ensurePermission())) {
            enabled.checked = false;
            toast('Permita as notificações do QuickVerse nos ajustes do Android');
            return;
          }
          const result = await reminders.setPrefs({ enabled: enabled.checked });
          toast(enabled.checked ? `Devocional ligado (${result.count} versículos agendados)` : 'Devocional desligado');
          draw();
          onDone?.();
        });
        const select = (values, value, onPick, format) => {
          const node = el('select', { class: 'field' }, values.map((v) => el('option', { value: v, text: format(v), selected: v === value })));
          node.addEventListener('change', async () => { await onPick(Number(node.value)); draw(); onDone?.(); });
          return node;
        };
        const hours = Array.from({ length: 24 }, (_, h) => h);
        const studiedToday = reminders.studied().filter((s) => s.date === plans.isoDate());
        body.append(
          el('label', { class: 'setting-row' }, [el('span', {}, [
            'Versículos marcantes ao longo do dia',
            el('small', { class: 'muted block', text: 'Do que você estudou hoje (e da leitura do plano). Os versículos que você destacou ou favoritou vêm primeiro; depois, os mais citados na Bíblia.' })
          ]), enabled]),
          blocked ? el('p', { class: 'muted small warn', text: 'As notificações do QuickVerse estão bloqueadas no Android. Libere em Ajustes do Android › Apps › QuickVerse › Notificações.' }) : null,
          el('div', { class: 'form-grid three' }, [
            el('label', { class: 'form-field' }, [el('span', { text: 'A cada' }), select([1, 2, 3, 4], r.every, (v) => reminders.setPrefs({ every: v }), (v) => `${v} h`)]),
            el('label', { class: 'form-field' }, [el('span', { text: 'Das' }), select(hours.slice(4, 14), r.from, (v) => reminders.setPrefs({ from: v }), (v) => `${v}h`)]),
            el('label', { class: 'form-field' }, [el('span', { text: 'Até as' }), select(hours.slice(14, 24), r.to, (v) => reminders.setPrefs({ to: v }), (v) => `${v}h`)])
          ]),
          list.length ? (() => {
            const usePlan = el('input', { type: 'checkbox', class: 'switch', checked: r.usePlan });
            usePlan.addEventListener('change', async () => { await reminders.setPrefs({ usePlan: usePlan.checked }); onDone?.(); });
            return el('label', { class: 'setting-row' }, [el('span', {}, ['Incluir a leitura do plano', el('small', { class: 'muted block', text: plans.mainPlan()?.name || '' })]), usePlan]);
          })() : null,
          list.length > 1 ? el('label', { class: 'form-field' }, [el('span', { text: 'Plano usado' }), (() => {
            const chosen = planId || r.planId || list[0].id;
            const node = el('select', { class: 'field' }, list.map((p) => el('option', { value: p.id, text: p.name || plans.templateName(p.templateId), selected: p.id === chosen })));
            node.addEventListener('change', async () => { await reminders.setPrefs({ planId: node.value }); draw(); onDone?.(); });
            return node;
          })()]) : null,
          el('p', { class: 'muted small', text: `Horários: ${reminders.hoursOf(r).map((h) => `${h}h`).join(', ')}. ${studiedToday.length ? `Hoje: ${studiedToday.map((s) => `${bookName(s.bookId)} ${s.chapter}`).join(', ')}.` : 'Um capítulo conta como estudado depois de 30 segundos aberto no leitor.'}` }),
          el('div', { class: 'dialog-actions' }, [
            el('button', { class: 'btn ghost', onclick: async () => {
              if (!(await reminders.ensurePermission())) { toast('Permita as notificações do QuickVerse'); return; }
              toast((await reminders.testNow()) ? 'Versículo de teste em 3 segundos' : 'Leia um capítulo primeiro (ou crie um plano)');
            } }, [icon('bell', 18), el('span', { text: 'Testar agora' })]),
            el('button', { class: 'btn primary', text: 'Pronto', onclick: () => sheet.close() })
          ])
        );
      };
      draw();
    }
  });
}
