// DriveQuest — Main Game Controller & View Renderer

import { Icons } from './icons.js';
import { audio } from './audio.js';
import { fx } from './fx.js';
import {
  CATEGORY_LABELS,
  exportQuestionsJson,
  getAllQuestions,
  getDatasetStats,
  loadQuestionsFromJson,
  loadQuestionsFromParsed,
  shuffle,
} from './data.js';
import {
  BADGE_DEFS,
  addBonusXp,
  checkSignBadge,
  clearPracticeSession,
  getLevelInfo,
  getMasteredCount,
  getMistakeIds,
  getQuestionProgress,
  getState,
  recordAttempt,
  recordBlitzScore,
  recordExamResult,
  recordSurvivalScore,
  resetAllProgress,
  savePracticeSession,
  setLocalAnswerOverride,
  toggleBookmark,
  updateSettings,
} from './storage.js';

const PASS_MARK = 87.5; // Official Irish DTT car theory test: 35 / 40 = 87.5%
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

const appEl = document.getElementById('app');
const modalRoot = document.getElementById('modal-root');
const toastContainer = document.getElementById('toast-container');

let questions = [];
let timerHandle = null;
let blitzAdvanceHandle = null;

// Active view state
let currentView = 'home'; // home | quiz | examSetup | results | bank
let quiz = null;
let examSetup = { count: 20, minutes: 15, onlySigns: false, shuffleOpts: true };
let resultsData = null;
let bankState = { search: '', filter: 'all', limit: 36, editId: null };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function formatDateShort(iso) {
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function clearTimers() {
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }
  if (blitzAdvanceHandle) {
    clearTimeout(blitzAdvanceHandle);
    blitzAdvanceHandle = null;
  }
}

function showToast(text, variant = '', icon = Icons.sparkle) {
  if (!toastContainer) return;
  const el = document.createElement('div');
  el.className = `toast ${variant ? `toast--${variant}` : ''}`;
  el.innerHTML = `<span style="display:grid;color:${variant === 'badge' ? 'var(--amber-bright)' : variant === 'danger' ? 'var(--coral-bright)' : 'var(--emerald-bright)'}">${icon}</span><span>${esc(text)}</span>`;
  toastContainer.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const meta = document.getElementById('theme-color-meta');
  if (meta) meta.setAttribute('content', theme === 'light' ? '#eef3f8' : '#0b1220');
}

function refreshQuestions() {
  questions = getAllQuestions();
}

function getGradedQuestions(onlySigns = false) {
  return questions.filter((q) => q.answer !== null && (!onlySigns || q.image));
}

function celebrateUnlocks(res) {
  if (res?.leveledUp) {
    audio.levelUp();
    const lv = getLevelInfo();
    showToast(`Level Up! Lv.${lv.level} ${lv.title}`, 'badge', Icons.trophy);
  }
  const newly = res?.newlyUnlocked || [];
  newly.forEach((b) => {
    showToast(`Badge Unlocked: ${b.name}!`, 'badge', Icons[b.icon] || Icons.award);
  });
}

function pickCorrectQuote(streak) {
  if (streak >= 10) return 'UNSTOPPABLE! Road Legend mode!';
  if (streak >= 5) return `On fire! ${streak} in a row!`;
  if (streak >= 3) return `Combo streak x${streak}! Keep rolling!`;
  const lines = ['Nailed it! Green light ahead.', 'Spot on! Smooth driving.', 'Clean answer! +XP banked.', 'Correct! Locked in your memory.'];
  return lines[Math.floor(Math.random() * lines.length)];
}

// ---------------------------------------------------------------------------
// Modals
// ---------------------------------------------------------------------------
function openModal(html, cardClass = '') {
  modalRoot.innerHTML = `<div class="modal-card ${cardClass}" role="dialog" aria-modal="true">${html}</div>`;
  modalRoot.hidden = false;
  modalRoot.onclick = (e) => {
    if (e.target === modalRoot) closeModal();
  };
}

function closeModal() {
  modalRoot.hidden = true;
  modalRoot.innerHTML = '';
}

function openImageZoom(src, caption = 'Road sign preview') {
  openModal(`
    <div class="modal-head">
      <h3 class="modal-title">${esc(caption)}</h3>
      <button class="icon-btn" data-close-modal aria-label="Close">${Icons.cross}</button>
    </div>
    <img src="${esc(src)}" alt="${esc(caption)}">
  `, 'modal-card--image');
  modalRoot.querySelector('[data-close-modal]')?.addEventListener('click', closeModal);
}

function openBadgesModal() {
  const st = getState();
  const lv = getLevelInfo();
  const acc = st.totalAnswered > 0 ? Math.round((st.totalCorrect / st.totalAnswered) * 100) : 0;
  const mastered = getMasteredCount();

  openModal(`
    <div class="modal-head">
      <h3 class="modal-title" style="display:flex;align-items:center;gap:8px">${Icons.trophy} Driver Profile & Badges</h3>
      <button class="icon-btn" data-close-modal aria-label="Close">${Icons.cross}</button>
    </div>
    <div style="display:flex;align-items:center;gap:14px;padding:14px;border-radius:18px;background:var(--bg-elev);border:2px solid var(--border);margin-bottom:14px">
      <div class="l-plate" style="width:52px;height:52px;font-size:1.8rem">L</div>
      <div style="flex:1;min-width:0">
        <div style="font-weight:900;font-size:1.1rem">Lv.${lv.level} · ${esc(lv.title)}</div>
        <div class="muted" style="font-size:0.82rem;font-weight:700;margin:2px 0 6px">${lv.xp} XP ${lv.next ? `· ${lv.next.minXp - lv.xp} XP to Lv.${lv.next.level}` : '· MAX LEVEL'}</div>
        <div class="xp-bar" style="width:100%"><div class="xp-bar__fill" style="width:${lv.pct}%"></div></div>
      </div>
    </div>
    <div class="results-stats" style="margin:12px 0 16px">
      <div class="mini-stat"><div class="mini-stat__val mini-stat__val--emerald">${mastered}</div><div class="mini-stat__label">Mastered</div></div>
      <div class="mini-stat"><div class="mini-stat__val mini-stat__val--sky">${acc}%</div><div class="mini-stat__label">Accuracy</div></div>
      <div class="mini-stat"><div class="mini-stat__val mini-stat__val--amber">${st.bestStreak}</div><div class="mini-stat__label">Best Streak</div></div>
      <div class="mini-stat"><div class="mini-stat__val mini-stat__val--coral">${st.dayStreak}</div><div class="mini-stat__label">Day Streak</div></div>
    </div>
    <div style="font-weight:800;font-size:0.9rem;color:var(--text-2)">Trophies (${st.unlockedBadges.length}/${BADGE_DEFS.length})</div>
    <div class="badges-grid">
      ${BADGE_DEFS.map((b) => {
        const unlocked = st.unlockedBadges.includes(b.id);
        return `
          <div class="badge-tile ${unlocked ? 'badge-tile--unlocked' : ''}">
            <div class="badge-tile__icon">${Icons[b.icon] || Icons.award}</div>
            <div>
              <div class="badge-tile__name">${esc(b.name)}</div>
              <div class="badge-tile__desc">${esc(b.desc)}</div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:18px;padding-top:14px;border-top:2px solid var(--border);flex-wrap:wrap">
      <button class="btn btn--surface btn--sm" data-export-json>${Icons.download} Export JSON</button>
      <button class="btn btn--ghost btn--sm" style="color:var(--coral-bright)" data-reset-ask>${Icons.trash} Reset Progress</button>
    </div>
  `);
  modalRoot.querySelector('[data-close-modal]')?.addEventListener('click', closeModal);
  modalRoot.querySelector('[data-export-json]')?.addEventListener('click', () => {
    exportQuestionsJson();
    showToast('Exported questions-with-answers.json', 'success', Icons.download);
  });
  modalRoot.querySelector('[data-reset-ask]')?.addEventListener('click', openResetConfirm);
}

function openResetConfirm() {
  openModal(`
    <div class="modal-head">
      <h3 class="modal-title">Reset all local progress?</h3>
      <button class="icon-btn" data-close-modal aria-label="Close">${Icons.cross}</button>
    </div>
    <p style="color:var(--text-2);line-height:1.5;margin:0 0 18px">This clears your XP, streaks, mastered questions, badges, exam history, and any locally saved answer overrides in this browser. Your original JSON file is never modified.</p>
    <div style="display:flex;gap:10px;justify-content:flex-end">
      <button class="btn btn--surface" data-close-modal>Cancel</button>
      <button class="btn btn--coral" data-confirm-reset>${Icons.trash} Yes, Reset</button>
    </div>
  `);
  modalRoot.querySelector('[data-close-modal]')?.addEventListener('click', closeModal);
  modalRoot.querySelector('[data-confirm-reset]')?.addEventListener('click', () => {
    resetAllProgress();
    refreshQuestions();
    closeModal();
    showToast('Progress cleared — fresh start!', 'success', Icons.refresh);
    renderHome();
  });
}

function openExamNavigator() {
  if (!quiz || quiz.mode !== 'exam') return;
  const answeredCount = Object.keys(quiz.examAnswers).length;
  openModal(`
    <div class="modal-head">
      <h3 class="modal-title">Question Navigator (${answeredCount}/${quiz.items.length})</h3>
      <button class="icon-btn" data-close-modal aria-label="Close">${Icons.cross}</button>
    </div>
    <div class="nav-grid">
      ${quiz.items.map((item, i) => {
        const isAns = quiz.examAnswers[i] !== undefined;
        const isCur = i === quiz.index;
        const isFlag = quiz.flagged.has(i);
        return `<button class="nav-tile ${isAns ? 'nav-tile--answered' : ''} ${isCur ? 'nav-tile--current' : ''}" data-jump-idx="${i}">
          ${i + 1}${isFlag ? '<span class="nav-tile__flag" aria-label="Flagged"></span>' : ''}
        </button>`;
      }).join('')}
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:16px;flex-wrap:wrap">
      <span class="muted" style="font-size:0.8rem;font-weight:700">Amber dot = flagged for review</span>
      <button class="btn btn--primary" data-submit-from-nav>${Icons.checkCircle} Submit Test</button>
    </div>
  `);
  modalRoot.querySelector('[data-close-modal]')?.addEventListener('click', closeModal);
  modalRoot.querySelectorAll('[data-jump-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      quiz.index = Number(btn.dataset.jumpIdx);
      closeModal();
      renderQuiz();
    });
  });
  modalRoot.querySelector('[data-submit-from-nav]')?.addEventListener('click', () => {
    closeModal();
    finishExam(false);
  });
}

function openSubmitExamConfirm() {
  const unanswered = quiz.items.length - Object.keys(quiz.examAnswers).length;
  openModal(`
    <div class="modal-head">
      <h3 class="modal-title">Finish & grade your test?</h3>
      <button class="icon-btn" data-close-modal aria-label="Close">${Icons.cross}</button>
    </div>
    <p style="color:var(--text-2);line-height:1.5;margin:0 0 18px">
      ${unanswered > 0
        ? `You still have <strong>${unanswered}</strong> unanswered question${unanswered === 1 ? '' : 's'}. Submitting now will mark them skipped.`
        : 'All questions answered! Ready to check your official-style result?'}
    </p>
    <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap">
      <button class="btn btn--surface" data-close-modal>Keep Checking</button>
      <button class="btn btn--primary" data-do-submit>${Icons.checkCircle} Show Results</button>
    </div>
  `);
  modalRoot.querySelector('[data-close-modal]')?.addEventListener('click', closeModal);
  modalRoot.querySelector('[data-do-submit]')?.addEventListener('click', () => {
    closeModal();
    finishExam(false);
  });
}

// ---------------------------------------------------------------------------
// Home / Arcade Lobby
// ---------------------------------------------------------------------------
function renderHome() {
  clearTimers();
  currentView = 'home';
  quiz = null;
  refreshQuestions();

  const st = getState();
  const lv = getLevelInfo();
  const stats = getDatasetStats(questions);
  const mistakes = getMistakeIds().filter((id) => questions.some((q) => q.id === id && q.answer !== null));
  const mastered = getMasteredCount();
  const masteryPct = stats.graded > 0 ? Math.min(100, Math.round((mastered / stats.graded) * 100)) : 0;
  const resume = st.practiceSession && st.practiceSession.ids && st.practiceSession.ids.length > 0 && st.practiceSession.index < st.practiceSession.ids.length
    ? st.practiceSession
    : null;

  appEl.innerHTML = `
    <div class="view-enter">
      <header class="top-hud">
        <div class="hud-brand">
          <div class="l-plate">L</div>
          <div class="hud-brand__text">
            <div class="hud-brand__title">DriveQuest <span class="pill pill--emerald" style="font-size:0.65rem;padding:2px 7px">DTT</span></div>
            <div class="hud-level">
              <span class="hud-level__label">Lv.${lv.level}</span>
              <div class="xp-bar"><div class="xp-bar__fill" style="width:${lv.pct}%"></div></div>
            </div>
          </div>
        </div>
        <div class="hud-actions">
          <div class="hud-stat-chip hud-stat-chip--streak" title="Daily study streak">${Icons.flame}<span>${st.dayStreak}</span></div>
          <div class="hud-stat-chip hud-stat-chip--xp" title="Total XP">${Icons.sparkle}<span>${st.xp}</span></div>
          <button class="icon-btn" data-open-badges aria-label="Profile and badges" title="Profile & Badges">${Icons.trophy}</button>
          <button class="icon-btn" data-toggle-sound aria-label="Toggle sound" title="Toggle sound">${st.settings.sound ? Icons.volumeOn : Icons.volumeOff}</button>
          <button class="icon-btn" data-toggle-theme aria-label="Toggle theme" title="Toggle theme">${st.settings.theme === 'dark' ? Icons.sun : Icons.moon}</button>
        </div>
      </header>

      <section class="hero">
        <div>
          <div class="hero__eyebrow">${Icons.sparkle} Arcade Theory Arena</div>
          <h1 class="hero__title">Level up your <span class="hero__accent">driving test</span></h1>
          <p class="hero__sub">Master Irish Driver Theory questions with instant confetti feedback, timed random mock exams, 60s speed blitz, survival runs, and full JSON bank control — all saved locally.</p>
          <div class="hero__cta-row">
            <button class="btn btn--primary btn--lg" data-launch="practice">${Icons.play} Start Practice</button>
            <button class="btn btn--sky btn--lg" data-launch="examSetup">${Icons.timer} Timed Mock Test</button>
          </div>
        </div>
        <div class="hero__stats">
          <div class="mini-stat">
            <div class="mini-stat__val mini-stat__val--emerald">${stats.graded}</div>
            <div class="mini-stat__label">Ready Qs</div>
          </div>
          <div class="mini-stat">
            <div class="mini-stat__val mini-stat__val--sky">${stats.total}</div>
            <div class="mini-stat__label">In JSON</div>
          </div>
          <div class="mini-stat">
            <div class="mini-stat__val mini-stat__val--amber">${masteryPct}%</div>
            <div class="mini-stat__label">Mastery</div>
          </div>
          <div class="mini-stat">
            <div class="mini-stat__val mini-stat__val--coral">${stats.signs}</div>
            <div class="mini-stat__label">Sign Photos</div>
          </div>
        </div>
      </section>

      ${resume ? `
        <div class="resume-banner">
          <div class="resume-banner__info">
            <div class="resume-banner__icon">${Icons.play}</div>
            <div>
              <div class="resume-banner__title">Continue Practice Session</div>
              <div class="resume-banner__meta">Question ${resume.index + 1} of ${resume.ids.length} · ${resume.correctCount || 0} right so far · Progress saved locally</div>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn--surface btn--sm" data-discard-resume>Start Fresh</button>
            <button class="btn btn--primary btn--sm" data-resume-practice>${Icons.play} Resume</button>
          </div>
        </div>
      ` : ''}

      <div class="section-head">
        <h2 class="section-head__title">${Icons.grid} Choose Your Mode</h2>
        <span class="pill">${st.unlockedBadges.length}/${BADGE_DEFS.length} Badges</span>
      </div>

      <section class="modes-grid">
        <button class="mode-card mode-card--emerald" data-launch="practice">
          <div class="mode-card__top">
            <div class="mode-card__icon">${Icons.checkCircle}</div>
            <span class="pill pill--emerald">Instant FX</span>
          </div>
          <div>
            <h3 class="mode-card__title">Practice Garage</h3>
            <p class="mode-card__desc">See right answers immediately with confetti bursts, combo XP, and auto-saved progress.</p>
          </div>
          <div class="mode-card__foot">
            <span>${mastered}/${stats.graded} mastered</span>
            <span class="mode-card__go">Play ${Icons.arrowRight}</span>
          </div>
        </button>

        <button class="mode-card mode-card--sky" data-launch="examSetup">
          <div class="mode-card__top">
            <div class="mode-card__icon">${Icons.clipboard}</div>
            <span class="pill pill--sky">Timed Exam</span>
          </div>
          <div>
            <h3 class="mode-card__title">Mock Test Mode</h3>
            <p class="mode-card__desc">Random questions, countdown timer, flag & jump review, and full pass/fail breakdown at the end.</p>
          </div>
          <div class="mode-card__foot">
            <span>Pass mark: ${PASS_MARK}%</span>
            <span class="mode-card__go">Start ${Icons.arrowRight}</span>
          </div>
        </button>

        <button class="mode-card mode-card--amber" data-launch="blitz">
          <div class="mode-card__top">
            <div class="mode-card__icon">${Icons.bolt}</div>
            <span class="pill pill--amber">60s Arcade</span>
          </div>
          <div>
            <h3 class="mode-card__title">Speed Blitz</h3>
            <p class="mode-card__desc">Beat the 60-second turbo clock! 3x streaks earn +3s time bonuses and huge score multipliers.</p>
          </div>
          <div class="mode-card__foot">
            <span>Best: ${st.bestBlitzScore} pts</span>
            <span class="mode-card__go">Race ${Icons.arrowRight}</span>
          </div>
        </button>

        <button class="mode-card mode-card--coral" data-launch="survival">
          <div class="mode-card__top">
            <div class="mode-card__icon">${Icons.heart}</div>
            <span class="pill pill--coral">3 Hearts</span>
          </div>
          <div>
            <h3 class="mode-card__title">Survival Run</h3>
            <p class="mode-card__desc">Three shields, endless random questions. One slip costs a heart — how far can you drive?</p>
          </div>
          <div class="mode-card__foot">
            <span>Best: ${st.bestSurvival} streak</span>
            <span class="mode-card__go">Survive ${Icons.arrowRight}</span>
          </div>
        </button>

        <button class="mode-card mode-card--violet" data-launch="signs">
          <div class="mode-card__top">
            <div class="mode-card__icon">${Icons.sign}</div>
            <span class="pill pill--violet">Visual</span>
          </div>
          <div>
            <h3 class="mode-card__title">Sign Spotter</h3>
            <p class="mode-card__desc">Dedicated road signs & Garda signals arena with tap-to-zoom plates for crisp mobile study.</p>
          </div>
          <div class="mode-card__foot">
            <span>${stats.gradedSigns} graded · ${stats.signs} total</span>
            <span class="mode-card__go">Spot ${Icons.arrowRight}</span>
          </div>
        </button>

        <button class="mode-card mode-card--slate" data-launch="mistakes">
          <div class="mode-card__top">
            <div class="mode-card__icon" style="color:${mistakes.length ? 'var(--coral-bright)' : 'var(--emerald-bright)'}">${Icons.garage}</div>
            <span class="pill ${mistakes.length ? 'pill--coral' : 'pill--emerald'}">${mistakes.length} to fix</span>
          </div>
          <div>
            <h3 class="mode-card__title">Mistakes Garage</h3>
            <p class="mode-card__desc">Every wrong answer lands here automatically so you can drill weak spots until mastered.</p>
          </div>
          <div class="mode-card__foot">
            <span>Auto-tracked</span>
            <span class="mode-card__go">Review ${Icons.arrowRight}</span>
          </div>
        </button>
      </section>

      <section class="home-footer-grid">
        <div class="panel-card">
          <div class="panel-card__head">
            <h3 class="panel-card__title">${Icons.trophy} Recent Mock Exams</h3>
            <button class="btn btn--ghost btn--sm" data-open-badges>View Profile</button>
          </div>
          ${st.examHistory.length === 0 ? `
            <p class="muted" style="margin:6px 0;font-size:0.88rem">No timed exams completed yet. Take a Mock Test to record your first result here!</p>
          ` : `
            <div class="history-list">
              ${st.examHistory.slice(0, 4).map((h) => `
                <div class="history-row">
                  <div style="display:flex;align-items:center;gap:8px;min-width:0">
                    <span class="pill ${h.passed ? 'pill--emerald' : 'pill--coral'}">${h.passed ? 'PASS' : 'RETRY'}</span>
                    <span class="muted" style="font-size:0.8rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${formatDateShort(h.date)}</span>
                  </div>
                  <div class="history-row__score">${h.correct}/${h.total} · ${h.pct}%</div>
                </div>
              `).join('')}
            </div>
          `}
        </div>

        <div class="panel-card">
          <div class="panel-card__head">
            <h3 class="panel-card__title">${Icons.database} Full JSON Bank</h3>
            <button class="btn btn--surface btn--sm" data-launch="bank">Browse ${stats.total}</button>
          </div>
          <div style="font-size:0.88rem;color:var(--text-2);line-height:1.45">
            Loaded dynamically from <code>questions-with-answers.json</code>. <strong>${stats.graded}</strong> have answers ready${stats.localAdded ? ` (+${stats.localAdded} added locally)` : ''}, and <strong>${stats.pending}</strong> are waiting for answers.
          </div>
          <div class="coverage-bar" title="Answered question coverage">
            <div class="coverage-bar__fill" style="width:${stats.total ? Math.max(4, Math.round((stats.graded / stats.total) * 100)) : 0}%"></div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:0.76rem;font-weight:700;color:var(--text-muted)">
            <span>${stats.graded} answered</span>
            <span>${stats.total} total loaded</span>
          </div>
        </div>
      </section>
    </div>
  `;

  bindCommonHudEvents();
  appEl.querySelectorAll('[data-launch]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.tap();
      const target = btn.dataset.launch;
      if (target === 'practice') startPractice({ resume: false });
      else if (target === 'examSetup') renderExamSetup();
      else if (target === 'blitz') startBlitz();
      else if (target === 'survival') startSurvival();
      else if (target === 'signs') startSignsMode();
      else if (target === 'mistakes') startMistakesMode();
      else if (target === 'bank') renderBank();
    });
  });

  appEl.querySelector('[data-resume-practice]')?.addEventListener('click', () => {
    audio.tap();
    startPractice({ resume: true });
  });
  appEl.querySelector('[data-discard-resume]')?.addEventListener('click', () => {
    clearPracticeSession();
    showToast('Cleared saved session', '', Icons.refresh);
    renderHome();
  });
}

function bindCommonHudEvents() {
  appEl.querySelector('[data-toggle-sound]')?.addEventListener('click', (e) => {
    const next = !getState().settings.sound;
    updateSettings({ sound: next });
    audio.setEnabled(next);
    if (next) audio.tap();
    e.currentTarget.innerHTML = next ? Icons.volumeOn : Icons.volumeOff;
  });

  appEl.querySelector('[data-toggle-theme]')?.addEventListener('click', (e) => {
    audio.tap();
    const next = getState().settings.theme === 'dark' ? 'light' : 'dark';
    updateSettings({ theme: next });
    applyTheme(next);
    e.currentTarget.innerHTML = next === 'dark' ? Icons.sun : Icons.moon;
  });

  appEl.querySelector('[data-open-badges]')?.addEventListener('click', () => {
    audio.tap();
    openBadgesModal();
  });
}

// ---------------------------------------------------------------------------
// Quiz Engine (Shared across Practice, Exam, Blitz, Survival, Signs, Mistakes)
// ---------------------------------------------------------------------------
function startPractice({ resume = false, filter = 'graded', shuffled = false } = {}) {
  refreshQuestions();
  const st = getState();

  if (resume && st.practiceSession?.ids?.length) {
    const map = new Map(questions.map((q) => [q.id, q]));
    const items = st.practiceSession.ids.map((id) => map.get(id)).filter(Boolean);
    if (items.length) {
      quiz = {
        mode: 'practice',
        title: 'Practice Garage',
        accent: 'emerald',
        items,
        index: Math.min(st.practiceSession.index || 0, items.length - 1),
        streak: st.practiceSession.streak || 0,
        correctCount: st.practiceSession.correctCount || 0,
        wrongCount: st.practiceSession.wrongCount || 0,
        answered: st.practiceSession.answered || {},
        filter: st.practiceSession.filter || 'graded',
        shuffled: !!st.practiceSession.shuffled,
      };
      renderQuiz();
      return;
    }
  }

  let pool;
  if (filter === 'all') pool = questions.slice();
  else if (filter === 'signs') pool = getGradedQuestions(true);
  else if (filter === 'unseen') {
    const g = getGradedQuestions(false);
    const unseen = g.filter((q) => getQuestionProgress(q.id).attempts === 0);
    pool = unseen.length ? unseen : g;
  } else {
    pool = getGradedQuestions(false);
  }

  if (shuffled) pool = shuffle(pool);
  if (!pool.length) {
    showToast('No graded questions match this filter yet.', 'danger', Icons.cross);
    return;
  }

  quiz = {
    mode: 'practice',
    title: 'Practice Garage',
    accent: 'emerald',
    items: pool,
    index: 0,
    streak: 0,
    correctCount: 0,
    wrongCount: 0,
    answered: {},
    filter,
    shuffled,
  };
  persistPractice();
  renderQuiz();
}

function persistPractice() {
  if (!quiz || quiz.mode !== 'practice') return;
  savePracticeSession({
    ids: quiz.items.map((q) => q.id),
    index: quiz.index,
    streak: quiz.streak,
    correctCount: quiz.correctCount,
    wrongCount: quiz.wrongCount,
    answered: quiz.answered,
    filter: quiz.filter,
    shuffled: quiz.shuffled,
  });
}

function startSignsMode() {
  refreshQuestions();
  const pool = shuffle(getGradedQuestions(true));
  if (!pool.length) {
    showToast('No answered road sign questions yet.', 'danger', Icons.sign);
    return;
  }
  quiz = {
    mode: 'signs',
    title: 'Sign Spotter',
    accent: 'violet',
    items: pool,
    index: 0,
    streak: 0,
    correctCount: 0,
    wrongCount: 0,
    answered: {},
  };
  renderQuiz();
}

function startMistakesMode() {
  refreshQuestions();
  const ids = new Set(getMistakeIds());
  const pool = shuffle(questions.filter((q) => ids.has(q.id) && q.answer !== null));
  if (!pool.length) {
    currentView = 'quiz';
    appEl.innerHTML = `
      <div class="quiz-shell view-enter">
        <div class="empty-state" style="margin-top:40px">
          <div style="width:64px;height:64px;border-radius:20px;background:var(--emerald-soft);color:var(--emerald-bright);display:grid;place-items:center;margin:0 auto">${Icons.checkCircle}</div>
          <h3>Mistakes Garage is sparkling clean!</h3>
          <p>You currently have no unmastered wrong answers. Keep practicing or take a timed Mock Test to challenge yourself.</p>
          <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap">
            <button class="btn btn--primary" data-go-practice>${Icons.play} Practice</button>
            <button class="btn btn--surface" data-go-home>${Icons.arrowLeft} Lobby</button>
          </div>
        </div>
      </div>
    `;
    appEl.querySelector('[data-go-practice]')?.addEventListener('click', () => startPractice());
    appEl.querySelector('[data-go-home]')?.addEventListener('click', renderHome);
    return;
  }
  quiz = {
    mode: 'mistakes',
    title: 'Mistakes Garage',
    accent: 'coral',
    items: pool,
    index: 0,
    streak: 0,
    correctCount: 0,
    wrongCount: 0,
    answered: {},
  };
  renderQuiz();
}

function startBlitz() {
  clearTimers();
  refreshQuestions();
  const pool = shuffle(getGradedQuestions(false));
  if (!pool.length) {
    showToast('No graded questions available for Speed Blitz.', 'danger', Icons.cross);
    return;
  }
  quiz = {
    mode: 'blitz',
    title: 'Speed Blitz',
    accent: 'amber',
    items: pool,
    index: 0,
    streak: 0,
    score: 0,
    correctCount: 0,
    wrongCount: 0,
    answered: {},
    timeLeft: 60,
    totalTime: 60,
    startedAt: Date.now(),
  };
  renderQuiz();
  startCountdownTimer();
}

function startSurvival() {
  clearTimers();
  refreshQuestions();
  const pool = shuffle(getGradedQuestions(false));
  if (!pool.length) {
    showToast('No graded questions available for Survival.', 'danger', Icons.cross);
    return;
  }
  quiz = {
    mode: 'survival',
    title: 'Survival Run',
    accent: 'coral',
    items: pool,
    index: 0,
    streak: 0,
    correctCount: 0,
    wrongCount: 0,
    lives: 3,
    maxLives: 3,
    answered: {},
    lostHeartIdx: -1,
    startedAt: Date.now(),
  };
  renderQuiz();
}

// Exam Setup
function renderExamSetup() {
  clearTimers();
  currentView = 'examSetup';
  refreshQuestions();
  const maxAll = getGradedQuestions(false).length;
  const maxSigns = getGradedQuestions(true).length;
  const poolMax = examSetup.onlySigns ? maxSigns : maxAll;
  if (examSetup.count > poolMax) examSetup.count = Math.min(20, poolMax) || poolMax;

  const countOptions = [10, 20, 40].filter((n) => n < poolMax).map((n) => ({ val: n, label: `${n} Qs`, sub: n === 40 ? 'Official length' : 'Quick run' }));
  countOptions.push({ val: poolMax, label: `All ${poolMax}`, sub: 'Full graded pool' });

  const timeOptions = [
    { val: 5, label: '5 min', sub: 'Sprint' },
    { val: 15, label: '15 min', sub: 'Balanced' },
    { val: 25, label: '25 min', sub: 'Relaxed' },
    { val: 45, label: '45 min', sub: 'Official DTT' },
  ];

  appEl.innerHTML = `
    <div class="quiz-shell view-enter">
      <header class="quiz-hud">
        <button class="icon-btn" data-go-home aria-label="Back to lobby">${Icons.back}</button>
        <div class="quiz-hud__center">
          <strong style="font-size:1rem">Timed Mock Exam Setup</strong>
          <span class="muted" style="font-size:0.78rem;font-weight:700">Random questions · Answers revealed at the end</span>
        </div>
      </header>

      <div class="setup-card">
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:18px">
          <div style="width:52px;height:52px;border-radius:16px;background:var(--sky-soft);color:var(--sky-bright);display:grid;place-items:center;flex-shrink:0">${Icons.clipboard}</div>
          <div>
            <h2 style="margin:0;font-size:1.35rem;font-weight:900">Configure Your Test</h2>
            <p class="muted" style="margin:3px 0 0;font-size:0.88rem">Irish DTT pass mark is <strong>${PASS_MARK}%</strong> (e.g. 35/40). Currently <strong>${maxAll}</strong> graded questions ready in your JSON.</p>
          </div>
        </div>

        <div style="margin-bottom:18px">
          <div style="font-weight:800;font-size:0.85rem;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-2)">Question Pool</div>
          <div class="setup-grid" style="grid-template-columns:1fr 1fr">
            <button class="select-tile ${!examSetup.onlySigns ? 'select-tile--active' : ''}" data-pool="all">All Graded<small>${maxAll} questions</small></button>
            <button class="select-tile ${examSetup.onlySigns ? 'select-tile--active' : ''}" data-pool="signs" ${maxSigns === 0 ? 'disabled' : ''}>Road Signs Only<small>${maxSigns} visual signs</small></button>
          </div>
        </div>

        <div style="margin-bottom:18px">
          <div style="font-weight:800;font-size:0.85rem;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-2)">Number of Questions</div>
          <div class="setup-grid">
            ${countOptions.map((o) => `
              <button class="select-tile ${examSetup.count === o.val ? 'select-tile--active' : ''}" data-count="${o.val}">${o.label}<small>${o.sub}</small></button>
            `).join('')}
          </div>
        </div>

        <div style="margin-bottom:22px">
          <div style="font-weight:800;font-size:0.85rem;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-2)">Countdown Timer</div>
          <div class="setup-grid">
            ${timeOptions.map((o) => `
              <button class="select-tile ${examSetup.minutes === o.val ? 'select-tile--active' : ''}" data-min="${o.val}">${o.label}<small>${o.sub}</small></button>
            `).join('')}
          </div>
        </div>

        <button class="btn btn--sky btn--lg" style="width:100%" data-start-exam>${Icons.play} Launch Random Mock Exam</button>
      </div>
    </div>
  `;

  appEl.querySelector('[data-go-home]')?.addEventListener('click', renderHome);
  appEl.querySelectorAll('[data-pool]').forEach((b) => {
    b.addEventListener('click', () => {
      audio.tap();
      examSetup.onlySigns = b.dataset.pool === 'signs';
      renderExamSetup();
    });
  });
  appEl.querySelectorAll('[data-count]').forEach((b) => {
    b.addEventListener('click', () => {
      audio.tap();
      examSetup.count = Number(b.dataset.count);
      renderExamSetup();
    });
  });
  appEl.querySelectorAll('[data-min]').forEach((b) => {
    b.addEventListener('click', () => {
      audio.tap();
      examSetup.minutes = Number(b.dataset.min);
      renderExamSetup();
    });
  });
  appEl.querySelector('[data-start-exam]')?.addEventListener('click', () => {
    audio.tap();
    startExam();
  });
}

function startExam() {
  clearTimers();
  const basePool = getGradedQuestions(examSetup.onlySigns);
  const picked = shuffle(basePool).slice(0, Math.min(examSetup.count, basePool.length));
  if (!picked.length) {
    showToast('No graded questions found.', 'danger', Icons.cross);
    return;
  }
  const items = picked.map((q) => ({ ...q, options: shuffle(q.options) }));
  const totalSec = examSetup.minutes * 60;
  quiz = {
    mode: 'exam',
    title: 'Mock Exam',
    accent: 'sky',
    items,
    index: 0,
    examAnswers: {},
    flagged: new Set(),
    timeLeft: totalSec,
    totalTime: totalSec,
    startedAt: Date.now(),
  };
  renderQuiz();
  startCountdownTimer();
}

function startCountdownTimer() {
  if (timerHandle) clearInterval(timerHandle);
  timerHandle = setInterval(() => {
    if (!quiz) {
      clearTimers();
      return;
    }
    quiz.timeLeft -= 1;
    const el = document.getElementById('hud-timer-value');
    const chip = document.getElementById('hud-timer-chip');
    if (el) el.textContent = formatClock(quiz.timeLeft);
    if (chip) {
      chip.classList.toggle('hud-timer--warn', quiz.timeLeft <= (quiz.mode === 'blitz' ? 15 : 120) && quiz.timeLeft > (quiz.mode === 'blitz' ? 7 : 30));
      chip.classList.toggle('hud-timer--crit', quiz.timeLeft <= (quiz.mode === 'blitz' ? 7 : 30));
    }
    if (quiz.timeLeft > 0 && quiz.timeLeft <= (quiz.mode === 'blitz' ? 7 : 10)) {
      audio.tick(quiz.timeLeft <= 5);
    }
    if (quiz.timeLeft <= 0) {
      clearTimers();
      if (quiz.mode === 'exam') finishExam(true);
      else if (quiz.mode === 'blitz') finishArcadeRun('blitz');
    }
  }, 1000);
}

// Render Active Quiz Stage
function renderQuiz() {
  currentView = 'quiz';
  const q = quiz.items[quiz.index];
  if (!q) {
    renderHome();
    return;
  }

  const total = quiz.items.length;
  const pct = total > 0 ? Math.round(((quiz.index + (quiz.mode === 'exam' ? (quiz.examAnswers[quiz.index] ? 1 : 0) : (quiz.answered[quiz.index] ? 1 : 0))) / total) * 100) : 0;
  const carLeft = Math.max(4, Math.min(95, pct));
  const prog = getQuestionProgress(q.id);

  const isInstantMode = quiz.mode !== 'exam';
  const ansRecord = isInstantMode ? quiz.answered[quiz.index] : null;
  const examChoice = quiz.mode === 'exam' ? quiz.examAnswers[quiz.index] : null;
  const isFlagged = quiz.mode === 'exam' && quiz.flagged.has(quiz.index);

  const hasAnswer = q.answer !== null;
  const cardStateClass = ansRecord
    ? (ansRecord.isPending ? '' : (ansRecord.isCorrect ? 'q-card--correct' : 'q-card--wrong'))
    : '';

  const timerWarn = quiz.timeLeft !== undefined && quiz.timeLeft <= (quiz.mode === 'blitz' ? 15 : 120) && quiz.timeLeft > (quiz.mode === 'blitz' ? 7 : 30);
  const timerCrit = quiz.timeLeft !== undefined && quiz.timeLeft <= (quiz.mode === 'blitz' ? 7 : 30);

  appEl.innerHTML = `
    <div class="quiz-shell view-enter">
      <header class="quiz-hud">
        <button class="icon-btn" data-exit-quiz aria-label="Back to lobby">${Icons.back}</button>
        <div class="quiz-hud__center">
          <div class="quiz-hud__meta">
            <span>${esc(quiz.title)} · <strong>${quiz.index + 1}/${total}</strong></span>
            <span>${quiz.mode === 'blitz' ? `${quiz.score} pts` : `${quiz.mode === 'exam' ? Object.keys(quiz.examAnswers).length + ' answered' : quiz.correctCount + ' right'}`}</span>
          </div>
          <div class="highway-track" aria-hidden="true">
            <div class="highway-track__fill highway-track__fill--${quiz.accent}" style="width:${carLeft}%"></div>
            <div class="highway-car ${ansRecord?.isCorrect ? 'highway-car--boost' : ''}" style="left:${carLeft}%">${Icons.car}</div>
            <div class="highway-finish">${Icons.flag}</div>
          </div>
        </div>

        ${quiz.mode === 'survival' ? `
          <div class="hearts-row" aria-label="${quiz.lives} lives remaining">
            ${Array.from({ length: quiz.maxLives }).map((_, i) => `
              <span class="heart ${i >= quiz.lives ? 'heart--lost' : ''} ${i === quiz.lostHeartIdx ? 'heart--break' : ''}">${Icons.heart}</span>
            `).join('')}
          </div>
        ` : ''}

        ${(quiz.mode === 'exam' || quiz.mode === 'blitz') ? `
          <div id="hud-timer-chip" class="hud-timer ${timerWarn ? 'hud-timer--warn' : ''} ${timerCrit ? 'hud-timer--crit' : ''}">
            ${Icons.timer}<span id="hud-timer-value">${formatClock(quiz.timeLeft)}</span>
          </div>
        ` : ''}

        ${(isInstantMode && quiz.mode !== 'survival' && quiz.streak >= 2) ? `
          <div class="combo-chip" title="Answer streak">${Icons.flame}<span>x${quiz.streak}</span></div>
        ` : ''}
      </header>

      ${quiz.mode === 'practice' ? `
        <div class="quiz-subbar">
          <div class="chip-group">
            ${[
              ['graded', 'Graded'],
              ['signs', 'Signs'],
              ['unseen', 'Unseen'],
              ['all', `All ${questions.length}`],
            ].map(([val, label]) => `
              <button class="chip-toggle ${quiz.filter === val ? 'chip-toggle--active' : ''}" data-pfilter="${val}">${label}</button>
            `).join('')}
          </div>
          <button class="chip-toggle ${quiz.shuffled ? 'chip-toggle--active' : ''}" data-pshuffle>Shuffle</button>
        </div>
      ` : ''}

      <article class="q-card ${cardStateClass}" id="active-q-card">
        <div class="q-card__head">
          <div class="q-card__tags">
            <span class="pill pill--${q.category === 'signs' ? 'violet' : q.category === 'garda' ? 'amber' : 'sky'}">${esc(CATEGORY_LABELS[q.category] || 'Theory')}</span>
            ${!hasAnswer ? `<span class="pill pill--amber">Answer pending</span>` : ''}
            ${q.answerSource === 'local' ? `<span class="pill pill--emerald">Custom answer</span>` : ''}
            ${prog.mastered ? `<span class="pill pill--emerald">${Icons.check} Mastered</span>` : ''}
          </div>
          <div class="q-card__tools">
            ${quiz.mode === 'exam' ? `
              <button class="icon-btn ${isFlagged ? 'icon-btn--active' : ''}" data-toggle-flag title="Flag for review" aria-label="Flag question">${Icons.flag}</button>
            ` : ''}
            <button class="icon-btn ${prog.bookmarked ? 'icon-btn--active' : ''}" data-toggle-bookmark title="Bookmark (B)" aria-label="Bookmark question">${prog.bookmarked ? Icons.bookmarkFill : Icons.bookmark}</button>
          </div>
        </div>

        <h2 class="q-text">${esc(q.question)}</h2>

        ${q.image ? `
          <button class="sign-plate" type="button" data-zoom-src="${esc(q.image)}" aria-label="Zoom road sign image">
            <img src="${esc(q.image)}" alt="Question road sign" loading="eager">
            <span class="sign-plate__zoom">${Icons.zoom} Tap to zoom</span>
          </button>
        ` : ''}

        <div class="options-list">
          ${q.options.map((opt, idx) => {
            let cls = 'opt-btn';
            let stateIcon = '';
            if (quiz.mode === 'exam') {
              if (examChoice === opt) {
                cls += ' opt-btn--selected';
                stateIcon = Icons.check;
              }
            } else if (ansRecord) {
              if (ansRecord.isPending) {
                cls += opt === ansRecord.choice ? ' opt-btn--selected' : ' opt-btn--dim';
              } else if (opt === q.answer) {
                cls += ' opt-btn--correct';
                stateIcon = Icons.check;
              } else if (opt === ansRecord.choice && !ansRecord.isCorrect) {
                cls += ' opt-btn--wrong';
                stateIcon = Icons.cross;
              } else {
                cls += ' opt-btn--dim';
              }
            }
            const disabled = isInstantMode && !!ansRecord;
            return `
              <button class="${cls}" data-opt-idx="${idx}" ${disabled ? 'disabled' : ''}>
                <span class="opt-key">${LETTERS[idx] || idx + 1}</span>
                <span class="opt-label">${esc(opt)}</span>
                <span class="opt-state">${stateIcon}</span>
              </button>
            `;
          }).join('')}
        </div>

        ${ansRecord ? (
          ansRecord.isPending ? `
            <div class="feedback-banner feedback-banner--pending">
              <span>This question has <code>answer: null</code> in JSON. You can add its answer in the Question Bank anytime!</span>
            </div>
          ` : ansRecord.isCorrect ? `
            <div class="feedback-banner feedback-banner--correct">
              <span style="display:flex;align-items:center;gap:10px;min-width:0">${Icons.sparkle}<span>${esc(ansRecord.message)}</span></span>
              <span style="font-family:var(--font-hud);white-space:nowrap;flex-shrink:0">+${ansRecord.xpGain} XP</span>
            </div>
          ` : `
            <div class="feedback-banner feedback-banner--wrong">
              <span style="display:flex;align-items:flex-start;gap:10px;min-width:0;line-height:1.38">${Icons.cross}<span>Saved to Mistakes Garage. Correct: <strong>${esc(q.answer)}</strong></span></span>
            </div>
          `
        ) : ''}
      </article>

      <div class="quiz-dock">
        <div class="quiz-dock__left">
          ${(quiz.mode === 'practice' || quiz.mode === 'exam' || quiz.mode === 'signs' || quiz.mode === 'mistakes') ? `
            <button class="btn btn--surface" data-prev-q ${quiz.index === 0 ? 'disabled' : ''}>${Icons.arrowLeft} Prev</button>
          ` : ''}
          ${quiz.mode === 'exam' ? `
            <button class="btn btn--surface" data-open-nav>${Icons.grid} Map</button>
          ` : ''}
        </div>
        <div class="quiz-dock__right">
          ${quiz.mode === 'exam' ? (
            quiz.index === total - 1
              ? `<button class="btn btn--primary" data-submit-exam>${Icons.checkCircle} Submit Test</button>`
              : `<button class="btn btn--sky" data-next-q>Next ${Icons.arrowRight}</button>`
          ) : (
            (quiz.mode === 'blitz' || quiz.mode === 'survival') ? '' : (
              quiz.index === total - 1
                ? `<button class="btn btn--primary" data-finish-practice>${Icons.trophy} Finish</button>`
                : `<button class="btn ${ansRecord ? 'btn--primary' : 'btn--surface'}" data-next-q>${ansRecord ? 'Next Question' : 'Skip'} ${Icons.arrowRight}</button>`
            )
          )}
        </div>
      </div>

      <div class="kbd-hint">Keys: 1–4 or A–D to answer · Enter for Next · M to mute</div>
    </div>
  `;

  // Clear one-shot heart break animation flag
  if (quiz.mode === 'survival') quiz.lostHeartIdx = -1;

  // Bind quiz events
  appEl.querySelector('[data-exit-quiz]')?.addEventListener('click', () => {
    audio.tap();
    if (quiz.mode === 'practice') persistPractice();
    clearTimers();
    renderHome();
  });

  appEl.querySelector('[data-zoom-src]')?.addEventListener('click', (e) => {
    openImageZoom(e.currentTarget.dataset.zoomSrc, 'Road Sign Detail');
  });

  appEl.querySelector('[data-toggle-bookmark]')?.addEventListener('click', (e) => {
    const bm = toggleBookmark(q.id);
    audio.tap();
    e.currentTarget.classList.toggle('icon-btn--active', bm);
    e.currentTarget.innerHTML = bm ? Icons.bookmarkFill : Icons.bookmark;
    showToast(bm ? 'Bookmarked question' : 'Removed bookmark', '', Icons.bookmarkFill);
  });

  appEl.querySelector('[data-toggle-flag]')?.addEventListener('click', (e) => {
    audio.tap();
    if (quiz.flagged.has(quiz.index)) quiz.flagged.delete(quiz.index);
    else quiz.flagged.add(quiz.index);
    e.currentTarget.classList.toggle('icon-btn--active', quiz.flagged.has(quiz.index));
  });

  appEl.querySelectorAll('[data-opt-idx]').forEach((btn) => {
    btn.addEventListener('click', () => handleAnswer(Number(btn.dataset.optIdx), btn));
  });

  appEl.querySelector('[data-prev-q]')?.addEventListener('click', () => {
    audio.tap();
    if (quiz.index > 0) {
      quiz.index -= 1;
      if (quiz.mode === 'practice') persistPractice();
      renderQuiz();
    }
  });

  appEl.querySelector('[data-next-q]')?.addEventListener('click', () => {
    audio.tap();
    if (quiz.index < quiz.items.length - 1) {
      quiz.index += 1;
      if (quiz.mode === 'practice') persistPractice();
      renderQuiz();
    }
  });

  appEl.querySelector('[data-open-nav]')?.addEventListener('click', openExamNavigator);
  appEl.querySelector('[data-submit-exam]')?.addEventListener('click', openSubmitExamConfirm);
  appEl.querySelector('[data-finish-practice]')?.addEventListener('click', () => finishArcadeRun(quiz.mode));

  appEl.querySelectorAll('[data-pfilter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.tap();
      startPractice({ resume: false, filter: btn.dataset.pfilter, shuffled: quiz.shuffled });
    });
  });

  appEl.querySelector('[data-pshuffle]')?.addEventListener('click', () => {
    audio.tap();
    startPractice({ resume: false, filter: quiz.filter, shuffled: !quiz.shuffled });
  });
}

function handleAnswer(optIdx, btnEl) {
  if (!quiz) return;
  const q = quiz.items[quiz.index];
  if (!q) return;
  const choice = q.options[optIdx];
  if (choice === undefined) return;

  // Exam mode: save choice silently without revealing answer!
  if (quiz.mode === 'exam') {
    audio.tap();
    quiz.examAnswers[quiz.index] = choice;
    renderQuiz();
    return;
  }

  // Already answered in instant mode
  if (quiz.answered[quiz.index]) return;

  // Pending answer (null in JSON)
  if (q.answer === null) {
    audio.tap();
    quiz.answered[quiz.index] = { choice, isPending: true };
    if (quiz.mode === 'practice') persistPractice();
    renderQuiz();
    return;
  }

  const isCorrect = choice === q.answer;
  if (isCorrect) {
    quiz.streak = (quiz.streak || 0) + 1;
    quiz.correctCount += 1;

    const streakBonus = Math.min(quiz.streak - 1, 5) * 15;
    const xpGain = 50 + streakBonus;
    const message = pickCorrectQuote(quiz.streak);

    let timeBonus = 0;
    if (quiz.mode === 'blitz') {
      const mult = quiz.streak >= 8 ? 5 : quiz.streak >= 5 ? 3 : quiz.streak >= 3 ? 2 : 1;
      quiz.score += 100 * mult;
      if (quiz.streak > 0 && quiz.streak % 3 === 0) {
        quiz.timeLeft += 3;
        timeBonus = 3;
      }
    }

    quiz.answered[quiz.index] = { choice, isCorrect: true, xpGain, message };

    // Immediate celebratory FX right on the selected button!
    audio.correct(quiz.streak);
    fx.vibrate([14, 24, 14]);
    fx.burstFromElement(btnEl, { count: quiz.streak >= 3 ? 46 : 32, gold: quiz.streak >= 3 });
    fx.spawnPopup(btnEl, quiz.streak >= 3 ? `+${xpGain} XP · x${quiz.streak}!` : `+${xpGain} XP`, quiz.streak >= 3 ? 'combo' : '');
    if (timeBonus > 0) {
      setTimeout(() => fx.spawnPopup(btnEl, `+${timeBonus}s TIME!`, 'time'), 180);
    }

    const res = recordAttempt({
      id: q.id,
      isCorrect: true,
      choice,
      xpGain,
      currentStreak: quiz.streak,
      isSign: !!q.image,
    });
    const signBadges = checkSignBadge(questions);
    celebrateUnlocks({ ...res, newlyUnlocked: [...res.newlyUnlocked, ...signBadges] });
  } else {
    quiz.streak = 0;
    quiz.wrongCount += 1;
    quiz.answered[quiz.index] = { choice, isCorrect: false, xpGain: 0 };

    if (quiz.mode === 'survival') {
      quiz.lives -= 1;
      quiz.lostHeartIdx = quiz.lives;
      audio.heartBreak();
      fx.vibrate([50, 40, 80]);
    } else {
      audio.wrong();
      fx.vibrate([45]);
    }

    recordAttempt({
      id: q.id,
      isCorrect: false,
      choice,
      xpGain: 0,
      currentStreak: 0,
      isSign: !!q.image,
    });
  }

  if (quiz.mode === 'practice') persistPractice();
  renderQuiz();

  // Snappy auto-advance for arcade modes
  if (quiz.mode === 'blitz') {
    if (blitzAdvanceHandle) clearTimeout(blitzAdvanceHandle);
    blitzAdvanceHandle = setTimeout(() => {
      if (!quiz || quiz.mode !== 'blitz') return;
      if (quiz.index < quiz.items.length - 1) {
        quiz.index += 1;
        renderQuiz();
      } else {
        // Loop reshuffled pack if player beats all questions before time expires!
        quiz.items = shuffle(getGradedQuestions(false));
        quiz.index = 0;
        renderQuiz();
      }
    }, isCorrect ? 620 : 1050);
  } else if (quiz.mode === 'survival') {
    if (blitzAdvanceHandle) clearTimeout(blitzAdvanceHandle);
    blitzAdvanceHandle = setTimeout(() => {
      if (!quiz || quiz.mode !== 'survival') return;
      if (quiz.lives <= 0) {
        finishArcadeRun('survival');
      } else if (quiz.index < quiz.items.length - 1) {
        quiz.index += 1;
        renderQuiz();
      } else {
        finishArcadeRun('survival');
      }
    }, isCorrect ? 650 : 1100);
  }
}

// ---------------------------------------------------------------------------
// Results Screens (Exam & Arcade Modes)
// ---------------------------------------------------------------------------
function finishExam(timedOut = false) {
  clearTimers();
  const elapsed = Math.round((Date.now() - quiz.startedAt) / 1000);
  let correct = 0;
  let wrong = 0;
  let skipped = 0;

  const reviewItems = quiz.items.map((q, i) => {
    const userChoice = quiz.examAnswers[i] ?? null;
    const isCorrect = userChoice !== null && userChoice === q.answer;
    if (userChoice === null) skipped += 1;
    else if (isCorrect) correct += 1;
    else wrong += 1;

    if (userChoice !== null) {
      recordAttempt({ id: q.id, isCorrect, choice: userChoice, xpGain: isCorrect ? 40 : 0, isSign: !!q.image });
    }
    return { q, userChoice, isCorrect, flagged: quiz.flagged.has(i) };
  });

  const total = quiz.items.length;
  const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
  const passed = pct >= PASS_MARK;
  const bonusXp = passed ? 200 : 40;
  const bonusRes = addBonusXp(bonusXp);
  const newBadges = recordExamResult({ correct, total, pct, passed, durationSec: elapsed });
  celebrateUnlocks({ ...bonusRes, newlyUnlocked: newBadges });

  resultsData = {
    type: 'exam',
    title: timedOut ? "Time's Up!" : 'Mock Exam Complete',
    correct,
    wrong,
    skipped,
    total,
    pct,
    passed,
    elapsed,
    xpEarned: correct * 40 + bonusXp,
    reviewItems,
    reviewFilter: 'all',
  };

  if (passed) {
    audio.passFanfare();
    fx.fireworks();
  } else {
    audio.finishFail();
  }

  renderResults();
}

function finishArcadeRun(mode) {
  clearTimers();
  const correct = quiz.correctCount;
  const wrong = quiz.wrongCount;
  const total = correct + wrong;
  const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
  const elapsed = quiz.startedAt ? Math.round((Date.now() - quiz.startedAt) / 1000) : 0;

  let badgeLabel = mode === 'blitz' ? 'BLITZ FINISH' : mode === 'survival' ? 'RUN OVER' : 'SESSION DONE';
  let subtitle = '';
  let isWin = pct >= 70;

  if (mode === 'blitz') {
    const r = recordBlitzScore(quiz.score);
    subtitle = r.isNewBest ? `New Personal Best: ${quiz.score} pts!` : `Score: ${quiz.score} pts (Best: ${getState().bestBlitzScore})`;
    if (r.isNewBest) { badgeLabel = 'NEW HIGH SCORE'; isWin = true; }
    celebrateUnlocks({ newlyUnlocked: r.newlyUnlocked });
  } else if (mode === 'survival') {
    const r = recordSurvivalScore(correct);
    subtitle = r.isNewBest ? `New Survival Record: ${correct} right!` : `${correct} answered before shields broke`;
    if (r.isNewBest) { badgeLabel = 'NEW RECORD'; isWin = true; }
    celebrateUnlocks({ newlyUnlocked: r.newlyUnlocked });
  } else if (mode === 'practice') {
    clearPracticeSession();
    subtitle = `Finished ${total} practice questions at ${pct}% accuracy`;
  } else {
    subtitle = `${correct} of ${total} answered correctly`;
  }

  const reviewItems = Object.entries(quiz.answered)
    .filter(([, a]) => !a.isPending)
    .map(([idx, a]) => ({ q: quiz.items[Number(idx)], userChoice: a.choice, isCorrect: a.isCorrect, flagged: false }));

  resultsData = {
    type: mode,
    title: badgeLabel,
    subtitle,
    correct,
    wrong,
    skipped: 0,
    total,
    pct,
    passed: isWin,
    elapsed,
    score: quiz.score || 0,
    xpEarned: correct * 50,
    reviewItems,
    reviewFilter: 'all',
  };

  if (isWin) {
    audio.passFanfare();
    fx.fireworks();
  } else {
    audio.finishFail();
  }

  renderResults();
}

function renderResults() {
  currentView = 'results';
  const r = resultsData;
  if (!r) return renderHome();

  const radius = 64;
  const circ = 2 * Math.PI * radius;
  const offset = circ - (r.pct / 100) * circ;
  const wrongQs = r.reviewItems.filter((it) => !it.isCorrect);

  const visibleReview = r.reviewItems.filter((it) => {
    if (r.reviewFilter === 'wrong') return !it.isCorrect;
    if (r.reviewFilter === 'flagged') return it.flagged;
    return true;
  });

  appEl.innerHTML = `
    <div class="quiz-shell view-enter">
      <div class="results-hero ${r.passed ? 'results-hero--pass' : 'results-hero--fail'}">
        <div class="stamp ${r.passed ? 'stamp--pass' : 'stamp--fail'}">
          ${r.passed ? Icons.trophy : Icons.target}
          <span>${r.type === 'exam' ? (r.passed ? 'PASSED' : 'KEEP PRACTICING') : esc(r.title)}</span>
        </div>

        <div class="score-ring-wrap">
          <svg viewBox="0 0 156 156">
            <circle class="score-ring__bg" cx="78" cy="78" r="${radius}"/>
            <circle class="score-ring__fg" id="score-ring-fg" cx="78" cy="78" r="${radius}"
              stroke="${r.passed ? 'var(--emerald-bright)' : 'var(--coral-bright)'}"
              stroke-dasharray="${circ}" stroke-dashoffset="${circ}"/>
          </svg>
          <div class="score-ring__center">
            <div class="score-ring__pct">${r.pct}%</div>
            <div class="score-ring__sub">${r.correct}/${r.total}</div>
          </div>
        </div>

        <h2 style="margin:0;font-size:1.4rem;font-weight:900">${r.type === 'exam' ? esc(r.title) : esc(r.subtitle)}</h2>
        ${r.type === 'exam' ? `<p class="muted" style="margin:6px 0 0;font-size:0.9rem">Pass requirement: <strong>${PASS_MARK}%</strong> · ${r.passed ? 'Ready for the real Irish DTT!' : 'Review your missed questions below and try again.'}</p>` : ''}

        <div class="results-stats">
          <div class="mini-stat"><div class="mini-stat__val mini-stat__val--emerald">${r.correct}</div><div class="mini-stat__label">Correct</div></div>
          <div class="mini-stat"><div class="mini-stat__val mini-stat__val--coral">${r.wrong}</div><div class="mini-stat__label">Wrong</div></div>
          <div class="mini-stat"><div class="mini-stat__val mini-stat__val--sky">${r.type === 'blitz' ? r.score : formatClock(r.elapsed)}</div><div class="mini-stat__label">${r.type === 'blitz' ? 'Points' : 'Time'}</div></div>
          <div class="mini-stat"><div class="mini-stat__val mini-stat__val--amber">+${r.xpEarned}</div><div class="mini-stat__label">XP</div></div>
        </div>

        <div class="results-actions">
          ${r.type === 'exam'
            ? `<button class="btn btn--sky" data-retake>${Icons.refresh} New Random Test</button>`
            : r.type === 'blitz'
              ? `<button class="btn btn--amber" data-retake>${Icons.bolt} Blitz Again</button>`
              : r.type === 'survival'
                ? `<button class="btn btn--coral" data-retake>${Icons.heart} Run Again</button>`
                : `<button class="btn btn--primary" data-retake>${Icons.refresh} Practice Again</button>`
          }
          ${wrongQs.length > 0 ? `<button class="btn btn--surface" data-retry-wrong>${Icons.garage} Retry ${wrongQs.length} Wrong</button>` : ''}
          <button class="btn btn--surface" data-go-home>${Icons.arrowLeft} Lobby</button>
        </div>
      </div>

      ${r.reviewItems.length > 0 ? `
        <div class="section-head">
          <h3 class="section-head__title">${Icons.clipboard} Answer Review</h3>
          <div class="chip-group">
            <button class="chip-toggle ${r.reviewFilter === 'all' ? 'chip-toggle--active' : ''}" data-rf="all">All (${r.reviewItems.length})</button>
            <button class="chip-toggle ${r.reviewFilter === 'wrong' ? 'chip-toggle--active' : ''}" data-rf="wrong">Wrong (${wrongQs.length})</button>
            ${r.type === 'exam' ? `<button class="chip-toggle ${r.reviewFilter === 'flagged' ? 'chip-toggle--active' : ''}" data-rf="flagged">Flagged</button>` : ''}
          </div>
        </div>
        ${visibleReview.length === 0 ? `<div class="empty-state"><p style="margin:0">Nothing in this filter — clean sheet!</p></div>` : visibleReview.map((it) => `
          <div class="review-item ${it.userChoice === null ? 'review-item--skip' : (it.isCorrect ? 'review-item--right' : 'review-item--wrong')}">
            <div style="display:flex;gap:12px;align-items:flex-start">
              ${it.q.image ? `<img class="review-item__thumb" src="${esc(it.q.image)}" alt="Sign" data-zoom-src="${esc(it.q.image)}">` : ''}
              <div style="flex:1;min-width:0">
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:5px">
                  <span class="pill ${it.userChoice === null ? 'pill--amber' : (it.isCorrect ? 'pill--emerald' : 'pill--coral')}">${it.userChoice === null ? 'Skipped' : (it.isCorrect ? 'Correct' : 'Wrong')}</span>
                  ${it.flagged ? `<span class="pill pill--amber">${Icons.flag} Flagged</span>` : ''}
                </div>
                <div class="review-item__q">${esc(it.q.question)}</div>
              </div>
            </div>
            <div class="review-item__ans">
              ${!it.isCorrect && it.userChoice ? `<div style="color:var(--coral-bright)">Your answer: ${esc(it.userChoice)}</div>` : ''}
              <div style="color:var(--emerald-bright)">Correct answer: ${esc(it.q.answer)}</div>
            </div>
          </div>
        `).join('')}
      ` : ''}
    </div>
  `;

  // Animate circular ring
  requestAnimationFrame(() => {
    const fg = document.getElementById('score-ring-fg');
    if (fg) fg.style.strokeDashoffset = String(offset);
  });

  appEl.querySelector('[data-go-home]')?.addEventListener('click', renderHome);
  appEl.querySelector('[data-retake]')?.addEventListener('click', () => {
    audio.tap();
    if (r.type === 'exam') startExam();
    else if (r.type === 'blitz') startBlitz();
    else if (r.type === 'survival') startSurvival();
    else if (r.type === 'signs') startSignsMode();
    else startPractice({ resume: false });
  });
  appEl.querySelector('[data-retry-wrong]')?.addEventListener('click', () => {
    audio.tap();
    quiz = {
      mode: 'mistakes',
      title: 'Retry Missed',
      accent: 'coral',
      items: wrongQs.map((it) => it.q),
      index: 0,
      streak: 0,
      correctCount: 0,
      wrongCount: 0,
      answered: {},
    };
    renderQuiz();
  });
  appEl.querySelectorAll('[data-rf]').forEach((b) => {
    b.addEventListener('click', () => {
      r.reviewFilter = b.dataset.rf;
      renderResults();
    });
  });
  appEl.querySelectorAll('[data-zoom-src]').forEach((img) => {
    img.addEventListener('click', () => openImageZoom(img.dataset.zoomSrc, 'Road Sign Detail'));
  });
}

// ---------------------------------------------------------------------------
// Question Bank Explorer (All 665 JSON questions + local answer helper)
// ---------------------------------------------------------------------------
function renderBank() {
  clearTimers();
  currentView = 'bank';
  refreshQuestions();

  const stats = getDatasetStats(questions);
  const term = bankState.search.trim().toLowerCase();

  const filtered = questions.filter((q) => {
    if (bankState.filter === 'graded' && q.answer === null) return false;
    if (bankState.filter === 'pending' && q.answer !== null) return false;
    if (bankState.filter === 'signs' && !q.image) return false;
    if (bankState.filter === 'bookmarked' && !getQuestionProgress(q.id).bookmarked) return false;
    if (bankState.filter === 'mastered' && !getQuestionProgress(q.id).mastered) return false;
    if (term) {
      const hay = `${q.question} ${q.options.join(' ')} ${q.id}`.toLowerCase();
      if (!hay.includes(term)) return false;
    }
    return true;
  });

  const shown = filtered.slice(0, bankState.limit);

  appEl.innerHTML = `
    <div class="view-enter">
      <header class="quiz-hud" style="margin-bottom:14px">
        <button class="icon-btn" data-go-home aria-label="Back to lobby">${Icons.back}</button>
        <div class="quiz-hud__center">
          <strong style="font-size:1rem">Question Bank (${stats.total})</strong>
          <span class="muted" style="font-size:0.78rem;font-weight:700">${stats.graded} answered · ${stats.pending} pending · Tap Edit to add answers locally</span>
        </div>
        <button class="btn btn--primary btn--sm" data-export-json>${Icons.download} Export</button>
      </header>

      <div class="bank-toolbar">
        <div class="search-row">
          <input class="search-input" id="bank-search" type="search" placeholder="Search all ${stats.total} questions, options, or ID..." value="${esc(bankState.search)}">
          ${bankState.search ? `<button class="btn btn--surface btn--sm" data-clear-search>Clear</button>` : ''}
        </div>
        <div class="chip-group">
          ${[
            ['all', `All (${stats.total})`],
            ['graded', `Answered (${stats.graded})`],
            ['pending', `Pending (${stats.pending})`],
            ['signs', `With Signs (${stats.signs})`],
            ['bookmarked', 'Bookmarked'],
            ['mastered', 'Mastered'],
          ].map(([k, label]) => `
            <button class="chip-toggle ${bankState.filter === k ? 'chip-toggle--active' : ''}" data-bfilter="${k}">${label}</button>
          `).join('')}
        </div>
      </div>

      <div id="bank-results-container">
      ${shown.length === 0 ? `
        <div class="empty-state">
          <h3>No matching questions</h3>
          <p>Try another keyword or clear your active filter.</p>
        </div>
      ` : `
        <div class="bank-list">
          ${shown.map((q) => {
            const p = getQuestionProgress(q.id);
            const editing = bankState.editId === q.id;
            return `
              <div class="bank-card">
                <div class="bank-card__top">
                  ${q.image ? `<img class="bank-card__img" src="${esc(q.image)}" alt="Sign" data-zoom-src="${esc(q.image)}" loading="lazy">` : ''}
                  <div style="flex:1;min-width:0">
                    <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:5px;align-items:center">
                      <span class="pill ${q.answer ? 'pill--emerald' : 'pill--amber'}">${q.answer ? (q.answerSource === 'local' ? 'Custom' : 'Ready') : 'Pending'}</span>
                      <span class="muted" style="font-family:var(--font-mono);font-size:0.7rem">#${esc(q.id.slice(0, 6))}</span>
                    </div>
                    <div style="font-weight:800;font-size:0.93rem;line-height:1.32">${esc(q.question)}</div>
                  </div>
                  <div style="display:flex;flex-direction:column;gap:5px;flex-shrink:0">
                    <button class="icon-btn ${p.bookmarked ? 'icon-btn--active' : ''}" style="width:34px;height:34px" data-bm-id="${esc(q.id)}" title="Bookmark">${p.bookmarked ? Icons.bookmarkFill : Icons.bookmark}</button>
                    <button class="icon-btn ${editing ? 'icon-btn--active' : ''}" style="width:34px;height:34px" data-edit-id="${esc(q.id)}" title="Set/edit local answer">${Icons.edit}</button>
                  </div>
                </div>
                <div class="bank-card__opts">
                  ${q.options.map((opt) => `
                    <button class="bank-opt ${q.answer === opt ? 'bank-opt--answer' : ''} ${editing ? 'bank-opt--editable' : ''}"
                      ${editing ? `data-set-ans-id="${esc(q.id)}" data-set-ans-val="${esc(opt)}"` : 'disabled'}>
                      ${q.answer === opt ? '✓ ' : ''}${esc(opt)}
                    </button>
                  `).join('')}
                </div>
                ${editing ? `<div class="muted" style="font-size:0.76rem;font-weight:700">Tap an option above to save it as the answer locally (export JSON anytime).</div>` : ''}
              </div>
            `;
          }).join('')}
        </div>
        ${filtered.length > shown.length ? `
          <div style="text-align:center;margin:18px 0">
            <button class="btn btn--surface" data-load-more>Show More (${filtered.length - shown.length} remaining)</button>
          </div>
        ` : ''}
      `}
      </div>
    </div>
  `;

  appEl.querySelector('[data-go-home]')?.addEventListener('click', renderHome);
  appEl.querySelector('[data-export-json]')?.addEventListener('click', () => {
    exportQuestionsJson();
    showToast('Downloaded updated JSON!', 'success', Icons.download);
  });

  const bindBankResults = () => {
    const container = document.getElementById('bank-results-container');
    if (!container) return;
    container.querySelector('[data-load-more]')?.addEventListener('click', () => {
      bankState.limit += 48;
      renderBank();
    });
    container.querySelectorAll('[data-bm-id]').forEach((b) => {
      b.addEventListener('click', () => {
        toggleBookmark(b.dataset.bmId);
        audio.tap();
        renderBank();
      });
    });
    container.querySelectorAll('[data-edit-id]').forEach((b) => {
      b.addEventListener('click', () => {
        bankState.editId = bankState.editId === b.dataset.editId ? null : b.dataset.editId;
        audio.tap();
        renderBank();
      });
    });
    container.querySelectorAll('[data-set-ans-id]').forEach((b) => {
      b.addEventListener('click', () => {
        setLocalAnswerOverride(b.dataset.setAnsId, b.dataset.setAnsVal);
        bankState.editId = null;
        audio.correct(1);
        showToast('Answer saved locally! Added to quiz pool.', 'success', Icons.checkCircle);
        renderBank();
      });
    });
    container.querySelectorAll('[data-zoom-src]').forEach((img) => {
      img.addEventListener('click', () => openImageZoom(img.dataset.zoomSrc, 'Road Sign Detail'));
    });
  };

  let searchDebounce = null;
  const searchInput = document.getElementById('bank-search');
  searchInput?.addEventListener('input', () => {
    bankState.search = searchInput.value;
    bankState.limit = 36;
    if (searchDebounce) clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      const container = document.getElementById('bank-results-container');
      if (!container) return;
      const t = bankState.search.trim().toLowerCase();
      const nextFiltered = questions.filter((q) => {
        if (bankState.filter === 'graded' && q.answer === null) return false;
        if (bankState.filter === 'pending' && q.answer !== null) return false;
        if (bankState.filter === 'signs' && !q.image) return false;
        if (bankState.filter === 'bookmarked' && !getQuestionProgress(q.id).bookmarked) return false;
        if (bankState.filter === 'mastered' && !getQuestionProgress(q.id).mastered) return false;
        if (t) {
          const hay = `${q.question} ${q.options.join(' ')} ${q.id}`.toLowerCase();
          if (!hay.includes(t)) return false;
        }
        return true;
      });
      const nextShown = nextFiltered.slice(0, bankState.limit);
      container.innerHTML = nextShown.length === 0 ? `
        <div class="empty-state">
          <h3>No matching questions</h3>
          <p>Try another keyword or clear your active filter.</p>
        </div>
      ` : `
        <div class="bank-list">
          ${nextShown.map((q) => {
            const p = getQuestionProgress(q.id);
            const editing = bankState.editId === q.id;
            return `
              <div class="bank-card">
                <div class="bank-card__top">
                  ${q.image ? `<img class="bank-card__img" src="${esc(q.image)}" alt="Sign" data-zoom-src="${esc(q.image)}" loading="lazy">` : ''}
                  <div style="flex:1;min-width:0">
                    <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:5px;align-items:center">
                      <span class="pill ${q.answer ? 'pill--emerald' : 'pill--amber'}">${q.answer ? (q.answerSource === 'local' ? 'Custom' : 'Ready') : 'Pending'}</span>
                      <span class="muted" style="font-family:var(--font-mono);font-size:0.7rem">#${esc(q.id.slice(0, 6))}</span>
                    </div>
                    <div style="font-weight:800;font-size:0.93rem;line-height:1.32">${esc(q.question)}</div>
                  </div>
                  <div style="display:flex;flex-direction:column;gap:5px;flex-shrink:0">
                    <button class="icon-btn ${p.bookmarked ? 'icon-btn--active' : ''}" style="width:34px;height:34px" data-bm-id="${esc(q.id)}" title="Bookmark">${p.bookmarked ? Icons.bookmarkFill : Icons.bookmark}</button>
                    <button class="icon-btn ${editing ? 'icon-btn--active' : ''}" style="width:34px;height:34px" data-edit-id="${esc(q.id)}" title="Set/edit local answer">${Icons.edit}</button>
                  </div>
                </div>
                <div class="bank-card__opts">
                  ${q.options.map((opt) => `
                    <button class="bank-opt ${q.answer === opt ? 'bank-opt--answer' : ''} ${editing ? 'bank-opt--editable' : ''}"
                      ${editing ? `data-set-ans-id="${esc(q.id)}" data-set-ans-val="${esc(opt)}"` : 'disabled'}>
                      ${q.answer === opt ? '✓ ' : ''}${esc(opt)}
                    </button>
                  `).join('')}
                </div>
                ${editing ? `<div class="muted" style="font-size:0.76rem;font-weight:700">Tap an option above to save it as the answer locally (export JSON anytime).</div>` : ''}
              </div>
            `;
          }).join('')}
        </div>
        ${nextFiltered.length > nextShown.length ? `
          <div style="text-align:center;margin:18px 0">
            <button class="btn btn--surface" data-load-more>Show More (${nextFiltered.length - nextShown.length} remaining)</button>
          </div>
        ` : ''}
      `;
      bindBankResults();
    }, 140);
  });
  appEl.querySelector('[data-clear-search]')?.addEventListener('click', () => {
    bankState.search = '';
    renderBank();
  });
  appEl.querySelectorAll('[data-bfilter]').forEach((b) => {
    b.addEventListener('click', () => {
      bankState.filter = b.dataset.bfilter;
      bankState.limit = 36;
      renderBank();
    });
  });
  bindBankResults();
}

// ---------------------------------------------------------------------------
// Load Error Fallback (handles opening via file:// cleanly with file picker)
// ---------------------------------------------------------------------------
function renderLoadError(err) {
  appEl.innerHTML = `
    <div class="error-card view-enter">
      <div class="boot-badge" style="margin-bottom:14px">!</div>
      <h2 style="margin:0 0 8px">Couldn't auto-load JSON</h2>
      <p style="color:var(--text-2);line-height:1.5;font-size:0.92rem;margin:0 0 18px">
        ${esc(err?.message || 'Fetch error.')} If you opened <code>index.html</code> directly from your folder, browsers block automatic <code>fetch()</code>. Serve the folder over HTTP or pick <code>questions-with-answers.json</code> manually below.
      </p>
      <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap">
        <label class="btn btn--primary">
          ${Icons.upload} Select JSON File
          <input type="file" accept=".json,application/json" id="manual-json-input" hidden>
        </label>
        <button class="btn btn--surface" id="retry-fetch-btn">${Icons.refresh} Retry</button>
      </div>
    </div>
  `;
  document.getElementById('retry-fetch-btn')?.addEventListener('click', boot);
  document.getElementById('manual-json-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      questions = loadQuestionsFromParsed(parsed);
      showToast(`Loaded ${questions.length} questions!`, 'success', Icons.checkCircle);
      renderHome();
    } catch (parseErr) {
      showToast(`Invalid JSON: ${parseErr.message}`, 'danger', Icons.cross);
    }
  });
}

// ---------------------------------------------------------------------------
// Global Keyboard Shortcuts
// ---------------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
  if (e.key === 'Escape' && !modalRoot.hidden) {
    closeModal();
    return;
  }
  if (!modalRoot.hidden) return;
  if (currentView !== 'quiz' || !quiz) return;

  const key = e.key.toLowerCase();
  const idxMap = { '1': 0, a: 0, '2': 1, b: 1, '3': 2, c: 2, '4': 3, d: 3 };
  if (key in idxMap) {
    const btn = appEl.querySelector(`[data-opt-idx="${idxMap[key]}"]`);
    if (btn && !btn.disabled) {
      e.preventDefault();
      btn.click();
    }
  } else if (e.key === 'Enter' || e.key === ' ') {
    const nextBtn = appEl.querySelector('[data-next-q]') || appEl.querySelector('[data-finish-practice]');
    if (nextBtn) {
      e.preventDefault();
      nextBtn.click();
    }
  } else if (key === 'm') {
    const next = !getState().settings.sound;
    updateSettings({ sound: next });
    audio.setEnabled(next);
    showToast(next ? 'Sound ON' : 'Sound muted', '', next ? Icons.volumeOn : Icons.volumeOff);
  }
});

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
async function boot() {
  const st = getState();
  applyTheme(st.settings.theme || 'dark');
  audio.setEnabled(st.settings.sound !== false);
  fx.init();

  try {
    questions = await loadQuestionsFromJson();
    renderHome();
  } catch (err) {
    renderLoadError(err);
  }
}

boot();
