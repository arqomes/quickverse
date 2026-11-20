// src/modules/quickword/plan-store.js - Planos de leitura do QuickWord
//
// Cada plano guarda os dias já calculados (para não mudar depois de começado),
// a data de início e as leituras feitas ("dia.leitura", ex.: "12.0").
// Ficam em userData/quickword-plans.json.

const crypto = require('crypto');
const BOOKS = require('../../shared/data/book-catalog');
const { JsonCollection, cleanString } = require('./json-collection');

const BOOK_IDS = new Set(BOOKS.map((book) => book.id));
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function sanitizePlan(raw, existing = null) {
  const now = new Date().toISOString();
  const days = (Array.isArray(raw?.days) ? raw.days : []).slice(0, 1500).map((day) => (
    (Array.isArray(day) ? day : []).slice(0, 20)
      .filter((reading) => BOOK_IDS.has(reading?.bookId))
      .map((reading) => ({
        bookId: reading.bookId,
        from: Math.max(1, parseInt(reading.from, 10) || 1),
        to: Math.max(1, parseInt(reading.to, 10) || parseInt(reading.from, 10) || 1)
      }))
  ));
  const done = [...new Set((Array.isArray(raw?.done) ? raw.done : [])
    .filter((key) => typeof key === 'string' && /^\d+\.\d+$/.test(key)))];
  return {
    id: existing?.id || (typeof raw?.id === 'string' && raw.id) || crypto.randomUUID(),
    name: cleanString(raw?.name, 200),
    templateId: cleanString(raw?.templateId, 40),
    startDate: DATE_RE.test(raw?.startDate) ? raw.startDate : new Date().toISOString().slice(0, 10),
    days,
    done,
    createdAt: existing?.createdAt || cleanString(raw?.createdAt, 40) || now,
    updatedAt: now
  };
}

class PlanStore extends JsonCollection {
  constructor(file) {
    super({ file, key: 'plans', sanitize: sanitizePlan });
  }

  list() {
    return this.all()
      .map(({ id, name, templateId, startDate, days, done, updatedAt }) => {
        const finishedDays = days.filter((day, index) => day.length && day.every((_, r) => done.includes(`${index}.${r}`))).length;
        return { id, name, templateId, startDate, totalDays: days.length, finishedDays, updatedAt };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  /** Marca/desmarca uma leitura sem reenviar o plano inteiro */
  setDone(id, key, value) {
    const plan = this.get(id);
    if (!plan || !/^\d+\.\d+$/.test(key)) return null;
    const done = new Set(plan.done);
    if (value) done.add(key);
    else done.delete(key);
    return this.save({ ...plan, done: [...done] });
  }

  /** Marca/desmarca várias leituras de uma vez (ex.: todos os dias até ontem) */
  setDoneMany(id, keys, value) {
    const plan = this.get(id);
    if (!plan || !Array.isArray(keys)) return null;
    const done = new Set(plan.done);
    keys.filter((key) => typeof key === 'string' && /^\d+\.\d+$/.test(key)).forEach((key) => {
      if (value) done.add(key);
      else done.delete(key);
    });
    return this.save({ ...plan, done: [...done] });
  }
}

module.exports = { PlanStore, sanitizePlan };
