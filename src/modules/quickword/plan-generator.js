// src/modules/quickword/plan-generator.js - Geração de planos de leitura
//
// Os planos são calculados aqui (sem conteúdo de terceiros). A divisão é feita
// por capítulos inteiros, mas equilibrada pelo número de versículos, para que
// um dia com o Salmo 119 não tenha também mais cinco capítulos.

const BOOKS = require('../../shared/data/book-catalog');

const ORDER = BOOKS.map((book) => book.id);
const OT = BOOKS.filter((book) => book.testament === 'AT').map((book) => book.id);
const NT = BOOKS.filter((book) => book.testament !== 'AT').map((book) => book.id);
const range = (from, to) => ORDER.slice(ORDER.indexOf(from), ORDER.indexOf(to) + 1);

// Cada modelo tem uma ou mais "faixas" lidas em paralelo, todas com os mesmos dias
//
// "rpsp" (Reavivados por Sua Palavra) é um plano sincronizado: um capítulo por
// dia, de Gênesis a Apocalipse, com o mesmo capítulo para todos em cada data.
// "anchor" é o dia em que o ciclo atual leu Gênesis 1 (conferido com o
// calendário oficial: 18/11/2026 = Salmo 103). A data de início não se escolhe.
const TEMPLATES = [
  { id: 'rpsp', days: 1189, tracks: [ORDER], daily: true, anchor: '2025-04-17' },
  { id: 'bible-year', days: 365, tracks: [ORDER] },
  { id: 'ot-nt', days: 365, tracks: [OT.filter((id) => id !== 'salmos'), [...NT, 'salmos']] },
  { id: 'nt-90', days: 90, tracks: [NT] },
  { id: 'gospels-30', days: 30, tracks: [range('mateus', 'joao')] },
  { id: 'psalms-proverbs', days: 31, tracks: [['salmos'], ['proverbios']] },
  { id: 'custom', days: null, tracks: null }
];

/**
 * Divide capítulos (com peso = versículos) em "days" dias seguidos.
 * Devolve uma lista de dias; cada dia é uma lista de unidades { bookId, chapter }.
 */
function splitUnits(units, days) {
  const result = [];
  let index = 0;
  let remainingWeight = units.reduce((sum, unit) => sum + unit.weight, 0);

  for (let day = 0; day < days && index < units.length; day += 1) {
    const daysLeft = days - day;
    const target = remainingWeight / daysLeft;
    const chunk = [];
    let weight = 0;

    // Cada dia leva pelo menos um capítulo; o último dia leva tudo o que sobra
    while (index < units.length) {
      const unit = units[index];
      if (chunk.length > 0 && daysLeft > 1) {
        if (units.length - index <= daysLeft - 1) break;   // deixar um capítulo a cada dia restante
        if (weight + unit.weight / 2 > target) break;      // o próximo passaria demasiado do alvo
      }
      chunk.push(unit);
      weight += unit.weight;
      index += 1;
    }
    remainingWeight -= weight;
    result.push(chunk);
  }
  return result;
}

/** Junta capítulos seguidos do mesmo livro: Gn 1, Gn 2, Gn 3 -> { genesis, 1, 3 } */
function groupReadings(units) {
  const readings = [];
  units.forEach(({ bookId, chapter }) => {
    const last = readings[readings.length - 1];
    if (last && last.bookId === bookId && last.to === chapter - 1) last.to = chapter;
    else readings.push({ bookId, from: chapter, to: chapter });
  });
  return readings;
}

/**
 * chapterSizes: Map(bookId -> [versículos do cap. 1, cap. 2, ...])
 * Devolve { days: [[{ bookId, from, to }]] }
 */
function buildPlan({ templateId, custom }, chapterSizes) {
  const template = TEMPLATES.find((item) => item.id === templateId);
  if (!template) throw new Error(`Modelo de plano desconhecido: ${templateId}`);

  let tracks = template.tracks;
  let days = template.days;
  if (template.id === 'custom') {
    const from = ORDER.includes(custom?.fromBook) ? custom.fromBook : 'genesis';
    const to = ORDER.includes(custom?.toBook) ? custom.toBook : 'apocalipse';
    const [a, b] = ORDER.indexOf(from) <= ORDER.indexOf(to) ? [from, to] : [to, from];
    tracks = [range(a, b)];
    days = Math.min(1500, Math.max(1, parseInt(custom?.days, 10) || 30));
  }

  const trackDays = tracks.map((books) => {
    const units = [];
    books.forEach((bookId) => {
      (chapterSizes.get(bookId) || []).forEach((verses, i) => {
        units.push({ bookId, chapter: i + 1, weight: Math.max(1, verses || 1) });
      });
    });
    // Planos "daily": exatamente um capítulo por dia
    return splitUnits(units, template.daily ? units.length : days);
  });

  const totalDays = Math.max(...trackDays.map((list) => list.length));
  const plan = [];
  for (let day = 0; day < totalDays; day += 1) {
    plan.push(trackDays.flatMap((list) => groupReadings(list[day] || [])));
  }
  return { days: plan };
}

/**
 * Para planos sincronizados, devolve a data (AAAA-MM-DD) em que começou o ciclo
 * que contém "todayIso"; null para os outros modelos. Terminado um ciclo,
 * assume-se que o seguinte recomeça em Gênesis 1 no dia a seguir.
 */
function syncedStartDate(templateId, todayIso) {
  const template = TEMPLATES.find((item) => item.id === templateId);
  if (!template?.anchor) return null;
  const toUTC = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const elapsed = Math.round((toUTC(todayIso) - toUTC(template.anchor)) / 86400000);
  const cycles = Math.floor(elapsed / template.days);
  return new Date(toUTC(template.anchor) + cycles * template.days * 86400000).toISOString().slice(0, 10);
}

module.exports = { TEMPLATES, buildPlan, splitUnits, groupReadings, syncedStartDate };
