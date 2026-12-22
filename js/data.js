// Dynamic JSON loader, normalizer, smart categorizer, and export helper

import { getState } from './storage.js';

export const JSON_URL = './questions-with-answers.json';

let rawQuestions = [];

function detectCategory(q) {
  const text = `${q.question || ''}`.toLowerCase();
  if (text.includes('garda')) return 'garda';
  if (q.image) return 'signs';
  if (text.includes('motorway') || text.includes('dual carriageway')) return 'motorway';
  if (text.includes('speed') || text.includes('km/h') || text.includes('mph')) return 'speed';
  if (text.includes('tyre') || text.includes('brake') || text.includes('seatbelt') || text.includes('helmet') || text.includes('alcohol') || text.includes('fatigue') || text.includes('first aid') || text.includes('collision')) return 'safety';
  return 'general';
}

export const CATEGORY_LABELS = {
  signs: 'Road Signs',
  garda: 'Garda Signals',
  motorway: 'Motorway',
  speed: 'Speed & Limits',
  safety: 'Safety',
  general: 'Rules of Road',
};

function normalizeList(items) {
  if (!Array.isArray(items)) throw new Error('JSON root must be an array of questions.');
  return items
    .filter((it) => it && typeof it.question === 'string' && Array.isArray(it.options) && it.options.length > 0)
    .map((it, idx) => ({
      id: it.id || `q_${idx}`,
      question: it.question.trim(),
      options: it.options.map((o) => String(o)),
      image: it.image || null,
      jsonAnswer: it.answer && String(it.answer).trim() !== '' ? String(it.answer) : null,
      category: detectCategory(it),
      index: idx,
    }));
}

export async function loadQuestionsFromJson() {
  const res = await fetch(JSON_URL, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status} loading ${JSON_URL}`);
  const data = await res.json();
  rawQuestions = normalizeList(data);
  return getAllQuestions();
}

export function loadQuestionsFromParsed(data) {
  rawQuestions = normalizeList(data);
  return getAllQuestions();
}

export function getAllQuestions() {
  const overrides = getState().answerOverrides || {};
  return rawQuestions.map((q) => {
    const localAns = overrides[q.id] || null;
    const answer = localAns && q.options.includes(localAns)
      ? localAns
      : (q.jsonAnswer && q.options.includes(q.jsonAnswer) ? q.jsonAnswer : null);
    const answerSource = localAns && q.options.includes(localAns)
      ? 'local'
      : (answer ? 'json' : 'missing');
    return {
      ...q,
      answer,
      answerSource,
    };
  });
}

export function getDatasetStats(questions = getAllQuestions()) {
  const total = questions.length;
  const graded = questions.filter((q) => q.answer !== null).length;
  const localAdded = questions.filter((q) => q.answerSource === 'local').length;
  const signs = questions.filter((q) => q.image).length;
  const gradedSigns = questions.filter((q) => q.image && q.answer !== null).length;
  const pending = total - graded;
  return { total, graded, localAdded, signs, gradedSigns, pending };
}

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function exportQuestionsJson() {
  const overrides = getState().answerOverrides || {};
  const payload = rawQuestions.map((q) => ({
    id: q.id,
    question: q.question,
    options: q.options,
    image: q.image,
    answer: overrides[q.id] || q.jsonAnswer || null,
  }));
  const blob = new Blob([JSON.stringify(payload, null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'questions-with-answers.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
