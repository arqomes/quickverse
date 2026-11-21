// Planos de leitura: os mesmos modelos e a mesma divisão do QuickWord do desktop
// (src/modules/quickword/plan-generator.js), incluindo o "Reavivados por Sua Palavra",
// sincronizado com o calendário da igreja.

import { TEMPLATES, buildPlan, syncedStartDate } from '../../../src/modules/quickword/plan-generator';
import QW_TEXTS from '../../../src/shared/i18n/quickword.js';
import * as bible from './bible';
import * as data from './data';
import { bookName } from './refs';

export { TEMPLATES };

export const templateName = (id) => QW_TEXTS.pt[`qw.plan.tpl.${id}`] || id;
export const templateDescription = (id) => QW_TEXTS.pt[`qw.plan.tpl.${id}Desc`] || '';

/** Data local AAAA-MM-DD (hoje ou daqui a n dias) */
export function isoDate(offset = 0, base = new Date()) {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function daysBetween(fromIso, toIso) {
  const [a, b] = [fromIso, toIso].map((iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); });
  return Math.round((b - a) / 86400000);
}

/** Índice do dia do plano numa data (0 = primeiro dia); pode ser < 0 ou >= total */
export function dayIndex(plan, iso = isoDate()) {
  return daysBetween(plan.startDate, iso);
}

/** Leituras de um dia: [{ bookId, from, to, key: "dia.leitura", done }] */
export function readingsOf(plan, index) {
  const day = plan.days[index];
  if (!day) return [];
  return day.map((reading, r) => ({ ...reading, key: `${index}.${r}`, done: plan.done.includes(`${index}.${r}`) }));
}

/** "Salmos 103", "Gênesis 1-3" */
export function readingLabel(reading) {
  return `${bookName(reading.bookId)} ${reading.from}${reading.to > reading.from ? `-${reading.to}` : ''}`;
}

/** Capítulos do dia, um a um: [{ bookId, chapter }] */
export function chaptersOf(plan, index) {
  const out = [];
  (plan.days[index] || []).forEach((reading) => {
    for (let c = reading.from; c <= reading.to; c += 1) out.push({ bookId: reading.bookId, chapter: c });
  });
  return out;
}

export function progress(plan) {
  const finished = plan.days.filter((day, index) => day.length && day.every((_, r) => plan.done.includes(`${index}.${r}`))).length;
  return { finished, total: plan.days.length };
}

/** Cria um plano a partir de um modelo (como o desktop): { templateId, startDate, custom, name } */
export async function createPlan({ templateId, startDate = isoDate(), custom = null, name = '' }) {
  const index = await bible.versionIndex(data.settings().version);
  const sizes = new Map(Object.entries(index.books || {}));
  const built = buildPlan({ templateId, custom }, sizes);
  const synced = syncedStartDate(templateId, isoDate());
  return data.plans.save({
    name: name || templateName(templateId),
    templateId,
    startDate: synced || startDate,
    days: built.days,
    done: []
  });
}

export function setDone(plan, keys, value) {
  const done = new Set(plan.done);
  keys.forEach((key) => (value ? done.add(key) : done.delete(key)));
  return data.plans.save({ ...plan, done: [...done] });
}

/** Plano dos lembretes: o escolhido em Ajustes ou o mais recente */
export function mainPlan() {
  const chosen = data.settings().reminders?.planId;
  return (chosen && data.plans.get(chosen)) || data.plans.recent()[0] || null;
}
