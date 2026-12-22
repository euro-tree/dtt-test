// Safe localStorage persistence for DriveQuest progress, XP, badges, overrides & history

const STORAGE_KEY = 'drivequest_state_v1';

export const LEVELS = [
  { level: 1, title: 'L-Plate Rookie', minXp: 0 },
  { level: 2, title: 'Clutch Starter', minXp: 300 },
  { level: 3, title: 'City Cruiser', minXp: 750 },
  { level: 4, title: 'Roundabout Pro', minXp: 1400 },
  { level: 5, title: 'Sign Decoder', minXp: 2300 },
  { level: 6, title: 'Motorway Ace', minXp: 3500 },
  { level: 7, title: 'Night Driver', minXp: 5000 },
  { level: 8, title: 'Road Master', minXp: 7000 },
  { level: 9, title: 'DTT Champion', minXp: 9500 },
  { level: 10, title: 'Irish Road Legend', minXp: 12500 },
];

export const BADGE_DEFS = [
  { id: 'first_win', name: 'Green Light', desc: 'Get your first answer right', icon: 'sparkle' },
  { id: 'streak_3', name: 'Hat-Trick', desc: 'Reach a 3x answer streak', icon: 'flame' },
  { id: 'streak_10', name: 'Combo King', desc: 'Hit a 10x streak in a row', icon: 'bolt' },
  { id: 'sign_10', name: 'Sign Spotter', desc: 'Master 10 visual sign questions', icon: 'sign' },
  { id: 'mock_pass', name: 'Test Passer', desc: 'Pass a timed Mock Exam (87.5%+)', icon: 'trophy' },
  { id: 'blitz_500', name: 'Speed Demon', desc: 'Score 500+ in Speed Blitz', icon: 'timer' },
  { id: 'survive_10', name: 'Survivor', desc: 'Answer 10 in a row in Survival', icon: 'shield' },
  { id: 'master_25', name: 'Road Scholar', desc: 'Master 25 unique questions', icon: 'award' },
];

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function yesterdayKey() {
  const d = new Date(Date.now() - 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function defaultState() {
  return {
    xp: 0,
    totalAnswered: 0,
    totalCorrect: 0,
    bestStreak: 0,
    dayStreak: 0,
    lastActiveDay: null,
    bestBlitzScore: 0,
    bestSurvival: 0,
    unlockedBadges: [],
    // per question id: { attempts, correct, wrong, lastCorrect, bookmarked, mastered, lastChoice }
    progress: {},
    // local answer overrides when user fills in missing answers from the Bank
    answerOverrides: {},
    // practice resume session
    practiceSession: null,
    // last 15 exam results
    examHistory: [],
    settings: {
      sound: true,
      theme: 'dark',
    },
  };
}

let state = loadState();

export function loadState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    const base = defaultState();
    return {
      ...base,
      ...parsed,
      settings: { ...base.settings, ...(parsed.settings || {}) },
      progress: parsed.progress || {},
      answerOverrides: parsed.answerOverrides || {},
      examHistory: Array.isArray(parsed.examHistory) ? parsed.examHistory : [],
      unlockedBadges: Array.isArray(parsed.unlockedBadges) ? parsed.unlockedBadges : [],
    };
  } catch {
    return defaultState();
  }
}

export function saveState() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private mode failures
  }
}

export function getState() {
  return state;
}

export function resetAllProgress() {
  const keepTheme = state.settings.theme;
  const keepSound = state.settings.sound;
  state = defaultState();
  state.settings.theme = keepTheme;
  state.settings.sound = keepSound;
  saveState();
  return state;
}

export function updateSettings(patch) {
  state.settings = { ...state.settings, ...patch };
  saveState();
}

export function getLevelInfo(xp = state.xp) {
  let current = LEVELS[0];
  let next = null;
  for (let i = 0; i < LEVELS.length; i++) {
    if (xp >= LEVELS[i].minXp) {
      current = LEVELS[i];
      next = LEVELS[i + 1] || null;
    }
  }
  const into = xp - current.minXp;
  const needed = next ? next.minXp - current.minXp : 1;
  const pct = next ? Math.min(100, Math.round((into / needed) * 100)) : 100;
  return { ...current, next, xp, into, needed, pct };
}

function touchDailyStreak() {
  const today = todayKey();
  if (state.lastActiveDay === today) return;
  if (state.lastActiveDay === yesterdayKey()) {
    state.dayStreak += 1;
  } else {
    state.dayStreak = 1;
  }
  state.lastActiveDay = today;
}

export function getQuestionProgress(id) {
  return state.progress[id] || {
    attempts: 0,
    correct: 0,
    wrong: 0,
    lastCorrect: null,
    bookmarked: false,
    mastered: false,
    lastChoice: null,
  };
}

export function toggleBookmark(id) {
  const p = { ...getQuestionProgress(id) };
  p.bookmarked = !p.bookmarked;
  state.progress[id] = p;
  saveState();
  return p.bookmarked;
}

export function setLocalAnswerOverride(id, answer) {
  if (!answer) {
    delete state.answerOverrides[id];
  } else {
    state.answerOverrides[id] = answer;
  }
  saveState();
}

export function recordAttempt({ id, isCorrect, choice, xpGain = 0, currentStreak = 0, isSign = false }) {
  const prevLevel = getLevelInfo().level;
  touchDailyStreak();

  const p = { ...getQuestionProgress(id) };
  p.attempts += 1;
  p.lastChoice = choice;
  p.lastCorrect = isCorrect;
  if (isCorrect) {
    p.correct += 1;
    p.mastered = true;
    state.totalCorrect += 1;
  } else {
    p.wrong += 1;
    p.mastered = false;
  }
  state.progress[id] = p;
  state.totalAnswered += 1;

  if (xpGain > 0) state.xp += xpGain;
  if (currentStreak > state.bestStreak) state.bestStreak = currentStreak;

  const newLevel = getLevelInfo().level;
  const newlyUnlocked = evaluateBadges({ currentStreak, isCorrect });
  saveState();

  return {
    leveledUp: newLevel > prevLevel,
    newLevel,
    newlyUnlocked,
    isSign,
  };
}

export function addBonusXp(amount) {
  if (amount <= 0) return { leveledUp: false };
  const prevLevel = getLevelInfo().level;
  state.xp += amount;
  const newLevel = getLevelInfo().level;
  saveState();
  return { leveledUp: newLevel > prevLevel, newLevel };
}

export function recordExamResult(entry) {
  state.examHistory.unshift({
    id: Date.now(),
    date: new Date().toISOString(),
    ...entry,
  });
  if (state.examHistory.length > 15) state.examHistory = state.examHistory.slice(0, 15);
  touchDailyStreak();
  const newlyUnlocked = evaluateBadges({ passedExam: entry.passed });
  saveState();
  return newlyUnlocked;
}

export function recordBlitzScore(score) {
  const isNewBest = score > state.bestBlitzScore;
  if (isNewBest) state.bestBlitzScore = score;
  const newlyUnlocked = evaluateBadges({ blitzScore: score });
  saveState();
  return { isNewBest, newlyUnlocked };
}

export function recordSurvivalScore(count) {
  const isNewBest = count > state.bestSurvival;
  if (isNewBest) state.bestSurvival = count;
  const newlyUnlocked = evaluateBadges({ survivalCount: count });
  saveState();
  return { isNewBest, newlyUnlocked };
}

export function savePracticeSession(session) {
  state.practiceSession = session;
  saveState();
}

export function clearPracticeSession() {
  state.practiceSession = null;
  saveState();
}

function unlock(id, list) {
  if (!state.unlockedBadges.includes(id)) {
    state.unlockedBadges.push(id);
    const def = BADGE_DEFS.find((b) => b.id === id);
    if (def) list.push(def);
  }
}

function evaluateBadges({ currentStreak = 0, passedExam = false, blitzScore = 0, survivalCount = 0 } = {}) {
  const newly = [];
  if (state.totalCorrect >= 1) unlock('first_win', newly);
  if (Math.max(state.bestStreak, currentStreak) >= 3) unlock('streak_3', newly);
  if (Math.max(state.bestStreak, currentStreak) >= 10) unlock('streak_10', newly);
  if (passedExam) unlock('mock_pass', newly);
  if (blitzScore >= 500 || state.bestBlitzScore >= 500) unlock('blitz_500', newly);
  if (survivalCount >= 10 || state.bestSurvival >= 10) unlock('survive_10', newly);

  const masteredCount = Object.values(state.progress).filter((p) => p.mastered).length;
  if (masteredCount >= 25) unlock('master_25', newly);
  return newly;
}

export function checkSignBadge(questions) {
  const masteredSigns = questions.filter((q) => q.image && getQuestionProgress(q.id).mastered).length;
  const newly = [];
  if (masteredSigns >= 10) {
    unlock('sign_10', newly);
    if (newly.length) saveState();
  }
  return newly;
}

export function getMistakeIds() {
  return Object.entries(state.progress)
    .filter(([, p]) => p.lastCorrect === false || (p.wrong > 0 && !p.mastered))
    .map(([id]) => id);
}

export function getMasteredCount() {
  return Object.values(state.progress).filter((p) => p.mastered).length;
}
