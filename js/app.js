import { store, todayISO, daysBetween, formatShortDate } from './store.js';
import { PROGRAM_PHASES, WEEKLY_SCHEDULE, WORKOUT_TEMPLATES, getPhaseForWeek } from './program.js';
import { renderWeightChart, renderProgressRing } from './charts.js';
import { isWebBluetoothSupported, connectXiaomiScaleBLE, parseXiaomiExport, parseGarminExport } from './integrations.js';

let currentTab = 'dashboard';
let selectedMealDate = todayISO();
let showBodyFatOnChart = true;
let restTimerInterval = null;
let restSecondsLeft = 0;

const mainEl = document.getElementById('app-main');
const modalOverlay = document.getElementById('modal-overlay');
const modalTitle = document.getElementById('modal-title');
const modalBody = document.getElementById('modal-body');
const toastEl = document.getElementById('toast');

// --- Utility UI ---
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.add('hidden'), 3200);
}

function openModal(title, html, onMount) {
  modalTitle.textContent = title;
  modalBody.innerHTML = html;
  modalOverlay.classList.remove('hidden');
  if (onMount) onMount(modalBody);
}

function closeModal() {
  modalOverlay.classList.add('hidden');
  modalBody.innerHTML = '';
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'light' ? '#f1f5f9' : '#0b0f17');
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// --- Modals ---
function openWeighInModal(prefill = {}) {
  const latest = store.getLatestWeighIn();
  const date = prefill.date || todayISO();
  const weight = prefill.weightKg ?? (latest ? latest.weightKg : 82.0);
  const bf = prefill.bodyFatPct ?? (latest?.bodyFatPct ?? '');
  const muscle = prefill.muscleKg ?? (latest?.muscleKg ?? '');

  openModal('Log Weigh-In (Xiaomi Scale)', `
    <form id="form-weighin">
      <div class="form-group">
        <label class="form-label">Date</label>
        <input type="date" class="form-input" name="date" value="${date}" required />
      </div>
      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Weight (kg)</label>
          <input type="number" step="0.1" min="30" max="250" class="form-input" name="weightKg" value="${weight}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Body Fat (%)</label>
          <input type="number" step="0.1" min="3" max="65" class="form-input" name="bodyFatPct" value="${bf}" placeholder="e.g. 22.4" />
        </div>
      </div>
      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Muscle Mass (kg, optional)</label>
          <input type="number" step="0.1" min="15" max="120" class="form-input" name="muscleKg" value="${muscle}" placeholder="e.g. 58.2" />
        </div>
        <div class="form-group">
          <label class="form-label">Source</label>
          <select class="form-select" name="source">
            <option value="Xiaomi Scale">Xiaomi Scale</option>
            <option value="Manual">Manual</option>
          </select>
        </div>
      </div>
      <button type="submit" class="btn btn-primary btn-block">Save Weigh-In</button>
    </form>
  `, (el) => {
    el.querySelector('#form-weighin').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      store.upsertWeighIn({
        date: fd.get('date'),
        weightKg: Number(fd.get('weightKg')),
        bodyFatPct: fd.get('bodyFatPct') !== '' ? Number(fd.get('bodyFatPct')) : null,
        muscleKg: fd.get('muscleKg') !== '' ? Number(fd.get('muscleKg')) : null,
        source: fd.get('source')
      });
      closeModal();
      showToast('Weigh-in saved!');
    });
  });
}

function openGarminQuickModal() {
  const today = todayISO();
  const act = store.getActivity(today);
  openModal('Log Garmin Daily Stats', `
    <form id="form-garmin">
      <div class="form-group">
        <label class="form-label">Date</label>
        <input type="date" class="form-input" name="date" value="${today}" required />
      </div>
      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Steps</label>
          <input type="number" min="0" step="1" class="form-input" name="steps" value="${act.steps || ''}" placeholder="e.g. 9450" required />
        </div>
        <div class="form-group">
          <label class="form-label">Active Calories (kcal)</label>
          <input type="number" min="0" step="1" class="form-input" name="activeCalories" value="${act.activeCalories || ''}" placeholder="e.g. 620" required />
        </div>
      </div>
      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Total Burned (kcal, optional)</label>
          <input type="number" min="0" step="1" class="form-input" name="totalCalories" value="${act.totalCalories || ''}" placeholder="e.g. 2450" />
        </div>
        <div class="form-group">
          <label class="form-label">Resting HR (bpm, optional)</label>
          <input type="number" min="30" max="120" step="1" class="form-input" name="restingHr" value="${act.restingHr || ''}" placeholder="e.g. 58" />
        </div>
      </div>
      <button type="submit" class="btn btn-cyan btn-block">Save Garmin Stats</button>
    </form>
  `, (el) => {
    el.querySelector('#form-garmin').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      store.upsertActivity(fd.get('date'), {
        steps: Number(fd.get('steps')) || 0,
        activeCalories: Number(fd.get('activeCalories')) || 0,
        totalCalories: Number(fd.get('totalCalories')) || 0,
        restingHr: fd.get('restingHr') ? Number(fd.get('restingHr')) : null,
        source: 'Garmin Manual'
      });
      closeModal();
      showToast('Garmin activity updated!');
    });
  });
}

function openAddMealModal(date = selectedMealDate) {
  openModal('Log Meal / Food', `
    <form id="form-meal">
      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Date</label>
          <input type="date" class="form-input" name="date" value="${date}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Meal Slot</label>
          <select class="form-select" name="slot">
            <option>Breakfast</option>
            <option>Lunch</option>
            <option>Dinner</option>
            <option>Snack</option>
            <option>Pre/Post Workout</option>
          </select>
        </div>
      </div>
      <div class="form-group">
        <label class="form-label">Food / Meal Name</label>
        <input type="text" class="form-input" name="name" placeholder="e.g. Chicken breast & quinoa bowl" required />
      </div>
      <div class="form-group">
        <label class="form-label">Calories (kcal)</label>
        <input type="number" min="0" class="form-input" name="calories" placeholder="e.g. 520" required />
      </div>
      <div class="form-row-3">
        <div class="form-group">
          <label class="form-label">Protein (g)</label>
          <input type="number" min="0" class="form-input" name="protein" value="0" />
        </div>
        <div class="form-group">
          <label class="form-label">Carbs (g)</label>
          <input type="number" min="0" class="form-input" name="carbs" value="0" />
        </div>
        <div class="form-group">
          <label class="form-label">Fat (g)</label>
          <input type="number" min="0" class="form-input" name="fat" value="0" />
        </div>
      </div>
      <button type="submit" class="btn btn-primary btn-block">Add to Daily Log</button>
    </form>
  `, (el) => {
    el.querySelector('#form-meal').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      store.addMealLog({
        date: fd.get('date'),
        slot: fd.get('slot'),
        name: fd.get('name').trim(),
        calories: Number(fd.get('calories')) || 0,
        protein: Number(fd.get('protein')) || 0,
        carbs: Number(fd.get('carbs')) || 0,
        fat: Number(fd.get('fat')) || 0
      });
      closeModal();
      showToast('Meal logged!');
    });
  });
}

function openEditMealPlanModal(item = null) {
  openModal(item ? 'Edit Meal Plan Item' : 'Add to My Meal Plan', `
    <form id="form-mp">
      <div class="form-group">
        <label class="form-label">Meal Slot</label>
        <select class="form-select" name="slot">
          ${['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Pre/Post Workout']
            .map((s) => `<option ${item?.slot === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Meal Description</label>
        <input type="text" class="form-input" name="name" value="${escapeHtml(item?.name || '')}" placeholder="e.g. Meal Plan Box #1 — Salmon & Rice" required />
      </div>
      <div class="form-group">
        <label class="form-label">Calories (kcal)</label>
        <input type="number" min="0" class="form-input" name="calories" value="${item?.calories ?? ''}" required />
      </div>
      <div class="form-row-3">
        <div class="form-group">
          <label class="form-label">Protein (g)</label>
          <input type="number" min="0" class="form-input" name="protein" value="${item?.protein ?? 0}" />
        </div>
        <div class="form-group">
          <label class="form-label">Carbs (g)</label>
          <input type="number" min="0" class="form-input" name="carbs" value="${item?.carbs ?? 0}" />
        </div>
        <div class="form-group">
          <label class="form-label">Fat (g)</label>
          <input type="number" min="0" class="form-input" name="fat" value="${item?.fat ?? 0}" />
        </div>
      </div>
      <button type="submit" class="btn btn-primary btn-block">${item ? 'Update Meal Plan' : 'Save to Meal Plan'}</button>
    </form>
  `, (el) => {
    el.querySelector('#form-mp').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {
        id: item?.id || `mp_${Date.now()}`,
        slot: fd.get('slot'),
        name: fd.get('name').trim(),
        calories: Number(fd.get('calories')) || 0,
        protein: Number(fd.get('protein')) || 0,
        carbs: Number(fd.get('carbs')) || 0,
        fat: Number(fd.get('fat')) || 0
      };
      store.update((s) => {
        if (item) {
          const i = s.mealPlan.findIndex((m) => m.id === item.id);
          if (i >= 0) s.mealPlan[i] = payload;
        } else {
          s.mealPlan.push(payload);
        }
      });
      closeModal();
      showToast('Meal plan updated!');
    });
  });
}

// --- Active Workout Session ---
function startWorkoutSession(workoutId) {
  const tpl = WORKOUT_TEMPLATES[workoutId];
  if (!tpl) return;
  store.update((s) => {
    s.activeWorkout = {
      workoutId: tpl.id,
      title: tpl.title,
      type: tpl.type,
      startedAt: Date.now(),
      cardioDone: false,
      cardioMin: tpl.cardioFinisher?.durationMin || 0,
      exercises: tpl.exercises.map((ex) => ({
        id: ex.id,
        name: ex.name,
        restSec: ex.restSec,
        notes: ex.notes,
        sets: Array.from({ length: ex.sets }, () => ({
          weight: ex.defaultWeight,
          reps: ex.reps,
          done: false
        }))
      }))
    };
  });
  currentTab = 'train';
  render();
  showToast(`Started ${tpl.title}!`);
}

function startRestTimer(seconds) {
  if (!seconds || seconds <= 0) return;
  clearInterval(restTimerInterval);
  restSecondsLeft = seconds;
  renderRestBanner();
  restTimerInterval = setInterval(() => {
    restSecondsLeft -= 1;
    if (restSecondsLeft <= 0) {
      clearInterval(restTimerInterval);
      restTimerInterval = null;
      showToast('Rest complete — next set!');
    }
    renderRestBanner();
  }, 1000);
}

function renderRestBanner() {
  const el = document.getElementById('rest-timer-banner');
  if (!el) return;
  if (restSecondsLeft > 0) {
    const m = Math.floor(restSecondsLeft / 60);
    const s = String(restSecondsLeft % 60).padStart(2, '0');
    el.innerHTML = `
      <div class="timer-bar">
        <span>Rest Timer: ${m}:${s}</span>
        <button class="btn btn-sm btn-secondary" id="btn-skip-rest">Skip</button>
      </div>
    `;
    el.querySelector('#btn-skip-rest')?.addEventListener('click', () => {
      clearInterval(restTimerInterval);
      restSecondsLeft = 0;
      renderRestBanner();
    });
  } else {
    el.innerHTML = '';
  }
}

// --- Views ---
function renderDashboard() {
  const { profile, weighIns } = store.state;
  const today = todayISO();
  const sortedWeighIns = store.getSortedWeighIns();
  const latest = sortedWeighIns[sortedWeighIns.length - 1] || { weightKg: profile.startWeightKg, bodyFatPct: null, date: today };
  const bfReadings = sortedWeighIns.filter((w) => w.bodyFatPct !== null && w.bodyFatPct !== undefined);
  const firstBf = bfReadings[0] || null;
  const latestBf = bfReadings[bfReadings.length - 1] || null;
  const bfDelta = (firstBf && latestBf && bfReadings.length > 1) ? (latestBf.bodyFatPct - firstBf.bodyFatPct) : null;
  const latestFatKg = latestBf ? (latestBf.weightKg * latestBf.bodyFatPct) / 100 : null;
  const firstFatKg = firstBf ? (firstBf.weightKg * firstBf.bodyFatPct) / 100 : null;
  const fatKgDelta = (latestFatKg !== null && firstFatKg !== null && bfReadings.length > 1) ? (latestFatKg - firstFatKg) : null;
  const totalToLose = Math.max(0.1, profile.startWeightKg - profile.goalWeightKg);
  const lostSoFar = profile.startWeightKg - latest.weightKg;
  const remaining = Math.max(0, latest.weightKg - profile.goalWeightKg);
  const pct = Math.max(0, Math.min(100, (lostSoFar / totalToLose) * 100));
  const daysLeft = Math.max(0, daysBetween(today, profile.targetDate));
  const weeksLeft = Math.max(1, daysLeft / 7);
  const reqPace = remaining / weeksLeft;

  const macros = store.getMacrosForDate(today);
  const activity = store.getActivity(today);
  const workoutsThisWeek = store.getWorkoutsThisWeek();
  const strengthThisWeek = workoutsThisWeek.filter((w) => w.type === 'strength').length;

  const calPct = Math.round((macros.calories / Math.max(1, profile.dailyCalories)) * 100);
  const stepPct = Math.round((activity.steps / Math.max(1, profile.stepGoal)) * 100);
  const wkPct = Math.round((strengthThisWeek / Math.max(1, profile.weeklyWorkoutsGoal)) * 100);
  const totalBurned = activity.totalCalories > 0
    ? activity.totalCalories
    : (activity.activeCalories > 0 ? Math.round(1750 + activity.activeCalories) : 0);
  const dailyDeficit = totalBurned > 0 ? totalBurned - macros.calories : null;

  // Fat-loss projection math (1 kg body fat ≈ 7,700 kcal)
  const KCAL_PER_KG = 7700;
  // Also check yesterday's completed day (since morning total burn is still ramping up)
  const [ty, tm, td] = today.split('-').map(Number);
  const yDt = new Date(ty, tm - 1, td - 1);
  const yesterdayISO = `${yDt.getFullYear()}-${String(yDt.getMonth() + 1).padStart(2, '0')}-${String(yDt.getDate()).padStart(2, '0')}`;
  const yAct = store.getActivity(yesterdayISO);
  const yMacros = store.getMacrosForDate(yesterdayISO);
  const yDeficit = (yAct.totalCalories > 0 && yMacros.calories > 0) ? (yAct.totalCalories - yMacros.calories) : null;

  const projDeficit = yDeficit !== null ? yDeficit : (dailyDeficit !== null ? dailyDeficit : 750);
  const calcProjection = (def) => {
    const kgPerDay = def / KCAL_PER_KG;
    const kgPerWeek = (def * 7) / KCAL_PER_KG;
    const kgPerMonth = (def * 30) / KCAL_PER_KG;
    const kgIn90 = (def * 90) / KCAL_PER_KG;
    const daysToGoal = def > 0 ? Math.ceil((remaining * KCAL_PER_KG) / def) : null;
    return { kgPerDay, kgPerWeek, kgPerMonth, kgIn90, daysToGoal };
  };
  const liveProj = calcProjection(projDeficit);
  const formatKgDelta = (kg, dec = 2) => {
    if (Math.abs(kg) < 0.005) return `0.${'0'.repeat(dec)}`;
    return kg > 0 ? `-${kg.toFixed(dec)}` : `+${Math.abs(kg).toFixed(dec)}`;
  };

  mainEl.innerHTML = `
    <!-- Hero Goal Card -->
    <section class="card card-hero">
      <div class="hero-top">
        <div>
          <span class="card-sub">Current Weight · ${formatShortDate(latest.date)}</span>
          <div class="weight-big">${latest.weightKg.toFixed(1)}<span class="weight-unit">kg</span></div>
        </div>
        <div style="text-align:right">
          <span class="badge badge-accent">Goal: ${profile.goalWeightKg.toFixed(1)} kg</span>
          <div class="card-sub mt-8">${daysLeft} days left</div>
        </div>
      </div>

      <div class="flex-between card-sub">
        <span>${lostSoFar >= 0 ? `-${lostSoFar.toFixed(1)} kg lost` : `+${Math.abs(lostSoFar).toFixed(1)} kg`}</span>
        <span>${pct.toFixed(0)}% of ${totalToLose.toFixed(1)} kg goal</span>
      </div>
      <div class="progress-track">
        <div class="progress-fill" style="width:${pct.toFixed(1)}%"></div>
      </div>

      <div class="stat-grid-3">
        <div class="stat-box">
          <span class="stat-label">Remaining</span>
          <span class="stat-value">${remaining.toFixed(1)} kg</span>
        </div>
        <div class="stat-box">
          <span class="stat-label">Body Fat</span>
          <span class="stat-value">${latestBf ? `${latestBf.bodyFatPct.toFixed(1)}%` : '—'}</span>
          ${bfDelta !== null ? `<span class="stat-label" style="margin-top:3px;font-weight:600;color:${bfDelta <= 0 ? 'var(--accent)' : 'var(--rose)'}">${bfDelta <= 0 ? '' : '+'}${bfDelta.toFixed(1)}%${fatKgDelta !== null ? ` (${fatKgDelta <= 0 ? '' : '+'}${fatKgDelta.toFixed(1)} kg)` : ''}</span>` : ''}
        </div>
        <div class="stat-box">
          <span class="stat-label">Req. Pace</span>
          <span class="stat-value">${reqPace.toFixed(2)}<span style="font-size:0.72rem;font-weight:500"> kg/wk</span></span>
        </div>
      </div>
    </section>

    <!-- Quick Actions -->
    <section class="quick-row">
      <button class="quick-btn" id="qa-weigh">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm0 0v5"/></svg>
        <span>Weigh-In</span>
      </button>
      <button class="quick-btn" id="qa-meal">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>
        <span>Log Meal</span>
      </button>
      <button class="quick-btn" id="qa-garmin">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="7"/><path d="M12 9v3l2 1M16.5 3.5l1 2M7.5 3.5l-1 2M16.5 20.5l1-2M7.5 20.5l-1-2"/></svg>
        <span>Garmin</span>
      </button>
      <button class="quick-btn" id="qa-train">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6.5 6.5h11M6.5 17.5h11M3 10v4M21 10v4M6 8v8M18 8v8M9 12h6"/></svg>
        <span>Workout</span>
      </button>
    </section>

    <!-- Today's Rings (Calories, Garmin Steps, Weekly Strength) -->
    <section class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Today's Snapshot</div>
          <div class="card-sub">Nutrition · Garmin Activity · Gym Goal</div>
        </div>
        <span class="badge badge-cyan">Active: ${activity.activeCalories} kcal</span>
      </div>

      <div class="ring-row">
        <div class="ring-item">
          ${renderProgressRing(calPct, '#34d399', 72, 6, `${calPct}%`)}
          <div class="stat-value" style="font-size:0.88rem">${macros.calories}</div>
          <div class="ring-caption">/ ${profile.dailyCalories} kcal</div>
        </div>
        <div class="ring-item">
          ${renderProgressRing(stepPct, '#06b6d4', 72, 6, `${stepPct}%`)}
          <div class="stat-value" style="font-size:0.88rem">${activity.steps.toLocaleString()}</div>
          <div class="ring-caption">/ ${profile.stepGoal.toLocaleString()} steps</div>
        </div>
        <div class="ring-item">
          ${renderProgressRing(wkPct, '#a78bfa', 72, 6, `${strengthThisWeek}/${profile.weeklyWorkoutsGoal}`)}
          <div class="stat-value" style="font-size:0.88rem">${workoutsThisWeek.length} total</div>
          <div class="ring-caption">sessions / wk</div>
        </div>
      </div>

      <div class="stat-grid-3">
        <div class="stat-box">
          <span class="stat-label">Active Burned</span>
          <span class="stat-value" style="color:var(--cyan)">${activity.activeCalories.toLocaleString()} <span style="font-size:0.7rem;font-weight:500">kcal</span></span>
        </div>
        <div class="stat-box">
          <span class="stat-label">Total Burned</span>
          <span class="stat-value">${totalBurned > 0 ? totalBurned.toLocaleString() : '—'} <span style="font-size:0.7rem;font-weight:500">kcal</span></span>
        </div>
        <div class="stat-box">
          <span class="stat-label">Daily Deficit</span>
          <span class="stat-value" style="color:${dailyDeficit !== null && dailyDeficit >= 0 ? 'var(--accent)' : 'var(--rose)'}">${dailyDeficit !== null ? `${dailyDeficit >= 0 ? '-' : '+'}${Math.abs(dailyDeficit).toLocaleString()}` : '—'} <span style="font-size:0.7rem;font-weight:500">kcal</span></span>
          ${dailyDeficit !== null ? `<span class="stat-label" style="margin-top:3px;font-weight:600;color:${dailyDeficit >= 0 ? 'var(--accent)' : 'var(--rose)'}">${dailyDeficit >= 0 ? '-' : '+'}${(Math.abs(dailyDeficit) / KCAL_PER_KG).toFixed(2)} kg</span>` : ''}
        </div>
      </div>

      <div class="macro-bars">
        <div class="macro-bar-item">
          <div class="macro-head"><span>Protein</span><span>${macros.protein}/${profile.proteinG}g</span></div>
          <div class="macro-bar-track"><div class="macro-bar-fill" style="width:${Math.min(100, (macros.protein / Math.max(1, profile.proteinG)) * 100)}%;background:#34d399"></div></div>
        </div>
        <div class="macro-bar-item">
          <div class="macro-head"><span>Carbs</span><span>${macros.carbs}/${profile.carbsG}g</span></div>
          <div class="macro-bar-track"><div class="macro-bar-fill" style="width:${Math.min(100, (macros.carbs / Math.max(1, profile.carbsG)) * 100)}%;background:#06b6d4"></div></div>
        </div>
        <div class="macro-bar-item">
          <div class="macro-head"><span>Fat</span><span>${macros.fat}/${profile.fatG}g</span></div>
          <div class="macro-bar-track"><div class="macro-bar-fill" style="width:${Math.min(100, (macros.fat / Math.max(1, profile.fatG)) * 100)}%;background:#f59e0b"></div></div>
        </div>
      </div>
    </section>

    <!-- Calorie Deficit / Surplus -> Weight Change Projector -->
    <section class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Deficit / Surplus → Weight Calculator</div>
          <div class="card-sub">1 kg body fat ≈ 7,700 kcal · ${yDeficit !== null ? `Yesterday: ${yDeficit >= 0 ? `${yDeficit} kcal deficit` : `${Math.abs(yDeficit)} kcal surplus`} (${formatKgDelta(yDeficit / KCAL_PER_KG, 2)} kg)` : 'Drag slider to test any daily deficit or surplus'}</div>
        </div>
        <span class="badge ${projDeficit >= 0 ? 'badge-accent' : 'badge-rose'}" id="proj-deficit-badge">${projDeficit >= 0 ? `${projDeficit.toLocaleString()} deficit` : `${Math.abs(projDeficit).toLocaleString()} surplus`}</span>
      </div>

      <input type="range" id="proj-deficit-slider" min="-1000" max="1500" step="50" value="${Math.min(1500, Math.max(-1000, Math.round(projDeficit / 50) * 50))}" style="width:100%;accent-color:var(--accent);cursor:pointer;margin:4px 0 12px" />

      <div class="stat-grid-3">
        <div class="stat-box">
          <span class="stat-label">Per Day</span>
          <span class="stat-value" style="color:${liveProj.kgPerDay >= 0 ? 'var(--accent)' : 'var(--rose)'}" id="proj-day">${formatKgDelta(liveProj.kgPerDay, 2)} <span style="font-size:0.7rem;font-weight:500">kg</span></span>
        </div>
        <div class="stat-box">
          <span class="stat-label">Per Week</span>
          <span class="stat-value" style="color:${liveProj.kgPerWeek >= 0 ? 'var(--accent)' : 'var(--rose)'}" id="proj-wk">${formatKgDelta(liveProj.kgPerWeek, 2)} <span style="font-size:0.7rem;font-weight:500">kg</span></span>
        </div>
        <div class="stat-box">
          <span class="stat-label">Per Month (30d)</span>
          <span class="stat-value" style="color:${liveProj.kgPerMonth >= 0 ? 'var(--cyan)' : 'var(--rose)'}" id="proj-mo">${formatKgDelta(liveProj.kgPerMonth, 1)} <span style="font-size:0.7rem;font-weight:500">kg</span></span>
        </div>
      </div>
      <div class="text-muted mt-8" id="proj-summary" style="font-size:0.76rem">
        ${projDeficit >= 0
          ? `At a <strong>${projDeficit.toLocaleString()} kcal/day deficit</strong>, you'd lose ~<strong>${liveProj.kgIn90.toFixed(1)} kg</strong> in 90 days (${liveProj.daysToGoal ? `~${liveProj.daysToGoal} days to ${profile.goalWeightKg} kg` : 'goal reached'}).`
          : `At a <strong>${Math.abs(projDeficit).toLocaleString()} kcal/day surplus</strong>, you'd gain ~<strong>${Math.abs(liveProj.kgIn90).toFixed(1)} kg</strong> in 90 days.`
        }
      </div>
    </section>

    <!-- Weight Trajectory Chart -->
    <section class="card">
      <div class="card-header">
        <div>
          <div class="card-title">82 → 67 kg Trajectory</div>
          <div class="card-sub">3-month sprint line vs. sustainable zone (0.5–0.85 kg/wk)</div>
        </div>
        <button class="btn btn-sm btn-secondary" id="btn-toggle-bf">
          ${showBodyFatOnChart ? 'Hide BF%' : 'Show BF%'}
        </button>
      </div>
      ${renderWeightChart(weighIns, profile, showBodyFatOnChart)}
      ${bfReadings.length > 0 ? `
        <div class="stat-grid-3 mt-12">
          <div class="stat-box">
            <span class="stat-label">Start Body Fat</span>
            <span class="stat-value">${firstBf.bodyFatPct.toFixed(1)}%</span>
          </div>
          <div class="stat-box">
            <span class="stat-label">Current Body Fat</span>
            <span class="stat-value" style="color:var(--amber)">${latestBf.bodyFatPct.toFixed(1)}%</span>
          </div>
          <div class="stat-box">
            <span class="stat-label">BF Movement</span>
            <span class="stat-value" style="color:${bfDelta !== null && bfDelta <= 0 ? 'var(--accent)' : 'var(--rose)'}">${bfDelta !== null ? `${bfDelta <= 0 ? '' : '+'}${bfDelta.toFixed(1)}%` : '0.0%'}</span>
            ${fatKgDelta !== null ? `<span class="stat-label" style="margin-top:2px">${fatKgDelta <= 0 ? '' : '+'}${fatKgDelta.toFixed(1)} kg fat</span>` : ''}
          </div>
        </div>
      ` : ''}
      <div class="chart-legend">
        <span><i class="legend-dot" style="background:#34d399"></i>Actual Weight</span>
        <span><i class="legend-dot" style="background:#06b6d4"></i>3-Mo Target Pace</span>
        <span><i class="legend-dot" style="background:rgba(52,211,153,0.4)"></i>Sustainable Zone</span>
        ${showBodyFatOnChart ? '<span><i class="legend-dot" style="background:#f59e0b"></i>Body Fat %</span>' : ''}
      </div>
    </section>

    <!-- Recent Weigh-Ins -->
    <section class="card">
      <div class="card-header">
        <div class="card-title">Recent Weigh-Ins</div>
        <button class="btn btn-sm btn-secondary" id="btn-add-weigh2">+ Add</button>
      </div>
      <div class="list-stack">
        ${store.getSortedWeighIns().slice(-5).reverse().map((w) => `
          <div class="list-item">
            <div class="list-item-main">
              <div class="list-item-title">${w.weightKg.toFixed(1)} kg ${w.bodyFatPct !== null ? `<span class="badge badge-amber" style="margin-left:6px">${w.bodyFatPct}% BF</span>` : ''}</div>
              <div class="list-item-meta">${formatShortDate(w.date)} · ${escapeHtml(w.source)}</div>
            </div>
            <button class="btn btn-sm btn-secondary" data-del-weigh="${w.id}">✕</button>
          </div>
        `).join('')}
      </div>
    </section>
  `;

  mainEl.querySelector('#qa-weigh').addEventListener('click', () => openWeighInModal());
  mainEl.querySelector('#btn-add-weigh2').addEventListener('click', () => openWeighInModal());
  mainEl.querySelector('#qa-meal').addEventListener('click', () => openAddMealModal(today));
  mainEl.querySelector('#qa-garmin').addEventListener('click', () => openGarminQuickModal());
  mainEl.querySelector('#qa-train').addEventListener('click', () => { currentTab = 'train'; render(); });
  mainEl.querySelector('#btn-toggle-bf').addEventListener('click', () => {
    showBodyFatOnChart = !showBodyFatOnChart;
    renderDashboard();
  });
  const slider = mainEl.querySelector('#proj-deficit-slider');
  if (slider) {
    slider.addEventListener('input', () => {
      const def = Number(slider.value);
      const p = calcProjection(def);
      const badge = mainEl.querySelector('#proj-deficit-badge');
      badge.textContent = def >= 0 ? `${def.toLocaleString()} deficit` : `${Math.abs(def).toLocaleString()} surplus`;
      badge.className = `badge ${def >= 0 ? 'badge-accent' : 'badge-rose'}`;
      const dayEl = mainEl.querySelector('#proj-day');
      const wkEl = mainEl.querySelector('#proj-wk');
      const moEl = mainEl.querySelector('#proj-mo');
      dayEl.style.color = def >= 0 ? 'var(--accent)' : 'var(--rose)';
      wkEl.style.color = def >= 0 ? 'var(--accent)' : 'var(--rose)';
      moEl.style.color = def >= 0 ? 'var(--cyan)' : 'var(--rose)';
      dayEl.innerHTML = `${formatKgDelta(p.kgPerDay, 2)} <span style="font-size:0.7rem;font-weight:500">kg</span>`;
      wkEl.innerHTML = `${formatKgDelta(p.kgPerWeek, 2)} <span style="font-size:0.7rem;font-weight:500">kg</span>`;
      moEl.innerHTML = `${formatKgDelta(p.kgPerMonth, 1)} <span style="font-size:0.7rem;font-weight:500">kg</span>`;
      mainEl.querySelector('#proj-summary').innerHTML = def >= 0
        ? `At a <strong>${def.toLocaleString()} kcal/day deficit</strong>, you'd lose ~<strong>${p.kgIn90.toFixed(1)} kg</strong> in 90 days (${p.daysToGoal ? `~${p.daysToGoal} days to ${profile.goalWeightKg} kg` : 'goal reached'}).`
        : `At a <strong>${Math.abs(def).toLocaleString()} kcal/day surplus</strong>, you'd gain ~<strong>${Math.abs(p.kgIn90).toFixed(1)} kg</strong> in 90 days.`;
    });
  }
  mainEl.querySelectorAll('[data-del-weigh]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (store.state.weighIns.length <= 1) return showToast('Keep at least one weigh-in.');
      store.deleteWeighIn(btn.dataset.delWeigh);
      showToast('Weigh-in removed.');
    });
  });
}

function renderTrain() {
  const weekNum = store.getCurrentWeekNumber();
  const phase = getPhaseForWeek(weekNum);
  const active = store.state.activeWorkout;
  const recentWorkouts = [...store.state.workoutLogs].reverse().slice(0, 6);

  if (active) {
    const tpl = WORKOUT_TEMPLATES[active.workoutId];
    mainEl.innerHTML = `
      <section class="card card-hero">
        <div class="flex-between">
          <div>
            <span class="badge badge-accent">Live Session</span>
            <div class="card-title mt-8" style="font-size:1.15rem">${escapeHtml(active.title)}</div>
            <div class="card-sub">${escapeHtml(tpl?.subtitle || '')}</div>
          </div>
          <button class="btn btn-sm btn-danger" id="btn-cancel-workout">Discard</button>
        </div>
      </section>

      <div id="rest-timer-banner"></div>

      <div class="list-stack">
        ${active.exercises.map((ex, exIdx) => `
          <div class="exercise-card">
            <div class="flex-between">
              <div class="list-item-title">${escapeHtml(ex.name)}</div>
              ${ex.restSec ? `<button class="btn btn-sm btn-secondary" data-rest="${ex.restSec}">⏱ ${ex.restSec}s</button>` : ''}
            </div>
            <div class="list-item-meta">${escapeHtml(ex.notes)}</div>
            <div class="set-row" style="margin-top:10px;font-size:0.7rem;color:var(--text-muted)">
              <span>Set</span><span style="text-align:center">Weight (kg)</span><span style="text-align:center">Reps / Time</span><span style="text-align:center">Done</span>
            </div>
            ${ex.sets.map((st, sIdx) => `
              <div class="set-row">
                <span class="badge badge-cyan" style="justify-content:center">${sIdx + 1}</span>
                <input type="number" step="0.5" class="set-input" data-ex="${exIdx}" data-set="${sIdx}" data-field="weight" value="${st.weight}" />
                <input type="text" class="set-input" data-ex="${exIdx}" data-set="${sIdx}" data-field="reps" value="${escapeHtml(st.reps)}" />
                <button class="set-check ${st.done ? 'checked' : ''}" data-toggle-set="${exIdx}:${sIdx}">✓</button>
              </div>
            `).join('')}
          </div>
        `).join('')}
      </div>

      ${tpl?.cardioFinisher ? `
        <section class="card">
          <div class="flex-between">
            <div>
              <div class="card-title">Cardio Finisher: ${escapeHtml(tpl.cardioFinisher.name)}</div>
              <div class="card-sub">${escapeHtml(tpl.cardioFinisher.details)}</div>
            </div>
            <button class="set-check ${active.cardioDone ? 'checked' : ''}" id="btn-toggle-cardio">✓</button>
          </div>
        </section>
      ` : ''}

      <button class="btn btn-primary btn-block" id="btn-finish-workout">Finish &amp; Save Workout</button>
    `;

    renderRestBanner();

    mainEl.querySelectorAll('[data-rest]').forEach((b) => {
      b.addEventListener('click', () => startRestTimer(Number(b.dataset.rest)));
    });
    mainEl.querySelectorAll('.set-input').forEach((inp) => {
      inp.addEventListener('change', () => {
        const exIdx = Number(inp.dataset.ex);
        const sIdx = Number(inp.dataset.set);
        const field = inp.dataset.field;
        store.update((s) => {
          s.activeWorkout.exercises[exIdx].sets[sIdx][field] = field === 'weight' ? Number(inp.value) : inp.value;
        });
      });
    });
    mainEl.querySelectorAll('[data-toggle-set]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [exIdx, sIdx] = btn.dataset.toggleSet.split(':').map(Number);
        let restSec = 0;
        let newlyDone = false;
        store.update((s) => {
          const st = s.activeWorkout.exercises[exIdx].sets[sIdx];
          st.done = !st.done;
          newlyDone = st.done;
          restSec = s.activeWorkout.exercises[exIdx].restSec;
        });
        if (newlyDone && restSec > 0) startRestTimer(restSec);
      });
    });
    mainEl.querySelector('#btn-toggle-cardio')?.addEventListener('click', () => {
      store.update((s) => { s.activeWorkout.cardioDone = !s.activeWorkout.cardioDone; });
    });
    mainEl.querySelector('#btn-cancel-workout').addEventListener('click', () => {
      clearInterval(restTimerInterval);
      restSecondsLeft = 0;
      store.update((s) => { s.activeWorkout = null; });
      showToast('Workout discarded.');
    });
    mainEl.querySelector('#btn-finish-workout').addEventListener('click', () => {
      clearInterval(restTimerInterval);
      restSecondsLeft = 0;
      const aw = store.state.activeWorkout;
      const totalSets = aw.exercises.reduce((a, ex) => a + ex.sets.length, 0);
      const doneSets = aw.exercises.reduce((a, ex) => a + ex.sets.filter((x) => x.done).length, 0);
      const elapsedMin = Math.max(15, Math.round((Date.now() - aw.startedAt) / 60000));
      const estCals = tpl?.estCalories || 400;
      store.update((s) => {
        s.workoutLogs.push({
          id: `wk_${Date.now()}`,
          date: todayISO(),
          workoutId: aw.workoutId,
          title: aw.title,
          type: aw.type,
          durationMin: elapsedMin,
          caloriesBurned: estCals,
          setsCompleted: doneSets,
          totalSets,
          cardioDone: aw.cardioDone
        });
        s.activeWorkout = null;
      });
      showToast(`Workout saved! (${doneSets}/${totalSets} sets)`);
    });
    return;
  }

  mainEl.innerHTML = `
    <!-- Phase Overview -->
    <section class="card card-hero">
      <div class="flex-between">
        <div>
          <span class="badge badge-accent">Week ${weekNum} of 12 · ${phase.weeks}</span>
          <div class="card-title mt-8" style="font-size:1.05rem">${phase.name}</div>
          <div class="card-sub mt-8">${phase.goal}</div>
        </div>
      </div>
      <div class="stat-grid-2 mt-12">
        <div class="stat-box">
          <span class="stat-label">Strength (3x/wk)</span>
          <div class="text-muted" style="font-size:0.75rem">${phase.strengthNote}</div>
        </div>
        <div class="stat-box">
          <span class="stat-label">Cardio &amp; Steps</span>
          <div class="text-muted" style="font-size:0.75rem">${phase.cardioNote} Target: ${phase.stepTarget.toLocaleString()} steps/d.</div>
        </div>
      </div>
    </section>

    <!-- Weekly Schedule Strip -->
    <section class="card">
      <div class="card-header">
        <div class="card-title">Weekly 3-Day Gym + Cardio Split</div>
        <span class="card-sub">Tap a day to start</span>
      </div>
      <div class="week-strip">
        ${WEEKLY_SCHEDULE.map((d) => `
          <button class="day-pill ${d.type}" ${d.workoutId ? `data-start-wk="${d.workoutId}"` : ''}>
            <strong>${d.day}</strong>
            <span class="day-dot" style="background:${d.type === 'strength' ? 'var(--accent)' : d.type === 'cardio' ? 'var(--cyan)' : 'var(--text-muted)'}"></span>
            <span style="font-size:0.65rem;margin-top:3px;color:var(--text-muted)">${d.type === 'strength' ? 'Gym' : d.type === 'cardio' ? 'Cardio' : 'Rest'}</span>
          </button>
        `).join('')}
      </div>
    </section>

    <!-- Strength Workouts -->
    <section class="card">
      <div class="card-header">
        <div>
          <div class="card-title">3x/Week Full-Body Gym Sessions</div>
          <div class="card-sub">Commercial gym · Compound lifts + Zone 2 finisher</div>
        </div>
      </div>
      <div class="list-stack">
        ${['full-body-a', 'full-body-b', 'full-body-c'].map((id) => {
          const w = WORKOUT_TEMPLATES[id];
          return `
            <div class="list-item">
              <div class="list-item-main">
                <div class="list-item-title">${w.title} <span class="badge badge-accent" style="margin-left:6px">~${w.durationMin}m</span></div>
                <div class="list-item-meta">${w.subtitle} · ${w.exercises.length} exercises + ${w.cardioFinisher.durationMin}m cardio</div>
              </div>
              <button class="btn btn-sm btn-primary" data-start-wk="${id}">Start</button>
            </div>
          `;
        }).join('')}
      </div>
    </section>

    <!-- Dedicated Cardio Sessions -->
    <section class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Off-Day Cardio Protocols</div>
          <div class="card-sub">Accelerates fat loss without taxing lifting recovery</div>
        </div>
      </div>
      <div class="list-stack">
        ${['cardio-z2', 'cardio-hiit'].map((id) => {
          const w = WORKOUT_TEMPLATES[id];
          return `
            <div class="list-item">
              <div class="list-item-main">
                <div class="list-item-title">${w.title} <span class="badge badge-cyan" style="margin-left:6px">~${w.durationMin}m</span></div>
                <div class="list-item-meta">${w.subtitle} · Est. ${w.estCalories} kcal</div>
              </div>
              <button class="btn btn-sm btn-cyan" data-start-wk="${id}">Start</button>
            </div>
          `;
        }).join('')}
      </div>
    </section>

    <!-- All 3 Phases Roadmap -->
    <section class="card">
      <div class="card-header"><div class="card-title">12-Week Progression Roadmap</div></div>
      <div class="list-stack">
        ${PROGRAM_PHASES.map((p) => `
          <div class="list-item">
            <div class="list-item-main">
              <div class="list-item-title">${p.name} <span class="badge ${p.id === phase.id ? 'badge-accent' : 'badge-cyan'}" style="margin-left:6px">${p.weeks}</span></div>
              <div class="list-item-meta">${p.cardioNote}</div>
            </div>
          </div>
        `).join('')}
      </div>
    </section>

    <!-- Workout History -->
    <section class="card">
      <div class="card-header"><div class="card-title">Completed Sessions</div></div>
      ${recentWorkouts.length === 0
        ? '<p class="text-muted">No workouts logged yet. Tap Start on Full-Body A to log your first session!</p>'
        : `<div class="list-stack">${recentWorkouts.map((w) => `
            <div class="list-item">
              <div class="list-item-main">
                <div class="list-item-title">${escapeHtml(w.title)} ${w.cardioDone ? '<span class="badge badge-cyan" style="margin-left:5px">+Cardio</span>' : ''}</div>
                <div class="list-item-meta">${formatShortDate(w.date)} · ${w.setsCompleted}/${w.totalSets} sets · ${w.durationMin} min</div>
              </div>
              <span class="badge badge-accent">Done</span>
            </div>
          `).join('')}</div>`
      }
    </section>
  `;

  mainEl.querySelectorAll('[data-start-wk]').forEach((btn) => {
    btn.addEventListener('click', () => startWorkoutSession(btn.dataset.startWk));
  });
}

function renderMeals() {
  const { profile, mealPlan } = store.state;
  const macros = store.getMacrosForDate(selectedMealDate);
  const logs = store.getMealsForDate(selectedMealDate);
  const remainingCal = profile.dailyCalories - macros.calories;

  mainEl.innerHTML = `
    <!-- Date & Daily Budget -->
    <section class="card card-hero">
      <div class="flex-between">
        <div>
          <div class="card-title">Daily Nutrition</div>
          <div class="card-sub">${remainingCal >= 0 ? `${remainingCal} kcal remaining` : `${Math.abs(remainingCal)} kcal over target`}</div>
        </div>
        <input type="date" id="meal-date-picker" class="form-input" style="width:auto;padding:6px 10px" value="${selectedMealDate}" />
      </div>

      <div class="stat-grid-2 mt-12">
        <div class="stat-box">
          <span class="stat-label">Calories Logged</span>
          <span class="stat-value">${macros.calories} <span class="text-muted">/ ${profile.dailyCalories}</span></span>
        </div>
        <div class="stat-box">
          <span class="stat-label">Protein Progress</span>
          <span class="stat-value" style="color:var(--accent)">${macros.protein}g <span class="text-muted">/ ${profile.proteinG}g</span></span>
        </div>
      </div>

      <div class="macro-bars">
        <div class="macro-bar-item">
          <div class="macro-head"><span>Protein</span><span>${macros.protein}/${profile.proteinG}g</span></div>
          <div class="macro-bar-track"><div class="macro-bar-fill" style="width:${Math.min(100, (macros.protein / Math.max(1, profile.proteinG)) * 100)}%;background:#34d399"></div></div>
        </div>
        <div class="macro-bar-item">
          <div class="macro-head"><span>Carbs</span><span>${macros.carbs}/${profile.carbsG}g</span></div>
          <div class="macro-bar-track"><div class="macro-bar-fill" style="width:${Math.min(100, (macros.carbs / Math.max(1, profile.carbsG)) * 100)}%;background:#06b6d4"></div></div>
        </div>
        <div class="macro-bar-item">
          <div class="macro-head"><span>Fat</span><span>${macros.fat}/${profile.fatG}g</span></div>
          <div class="macro-bar-track"><div class="macro-bar-fill" style="width:${Math.min(100, (macros.fat / Math.max(1, profile.fatG)) * 100)}%;background:#f59e0b"></div></div>
        </div>
      </div>

      <div class="flex-gap mt-12">
        <button class="btn btn-primary btn-sm" id="btn-log-custom-meal">+ Log Custom Food</button>
        <button class="btn btn-secondary btn-sm" id="btn-log-full-plan">1-Tap Log Full Meal Plan</button>
      </div>
    </section>

    <!-- Logged Today -->
    <section class="card">
      <div class="card-header">
        <div class="card-title">Logged for ${formatShortDate(selectedMealDate)}</div>
        <span class="badge badge-cyan">${logs.length} items</span>
      </div>
      ${logs.length === 0
        ? '<p class="text-muted">Nothing logged for this date yet. Tap a meal from your Meal Plan below or log a custom food.</p>'
        : `<div class="list-stack">${logs.map((m) => `
            <div class="list-item">
              <div class="list-item-main">
                <div class="list-item-title">${escapeHtml(m.name)}</div>
                <div class="list-item-meta">${escapeHtml(m.slot)} · <strong>${m.calories} kcal</strong> · P ${m.protein}g · C ${m.carbs}g · F ${m.fat}g</div>
              </div>
              <button class="btn btn-sm btn-secondary" data-del-meal="${m.id}">✕</button>
            </div>
          `).join('')}</div>`
      }
    </section>

    <!-- Editable Meal Plan Templates -->
    <section class="card">
      <div class="card-header">
        <div>
          <div class="card-title">My Meal Plan Templates</div>
          <div class="card-sub">Edit these to match your exact meal plan boxes &amp; macros</div>
        </div>
        <button class="btn btn-sm btn-secondary" id="btn-add-mp">+ New</button>
      </div>
      <div class="list-stack">
        ${mealPlan.map((mp) => `
          <div class="list-item">
            <div class="list-item-main">
              <div class="list-item-title">${escapeHtml(mp.name)}</div>
              <div class="list-item-meta">${escapeHtml(mp.slot)} · ${mp.calories} kcal · P ${mp.protein}g · C ${mp.carbs}g · F ${mp.fat}g</div>
            </div>
            <div class="flex-gap">
              <button class="btn btn-sm btn-primary" data-log-mp="${mp.id}">+ Log</button>
              <button class="btn btn-sm btn-secondary" data-edit-mp="${mp.id}">Edit</button>
              <button class="btn btn-sm btn-secondary" data-del-mp="${mp.id}">✕</button>
            </div>
          </div>
        `).join('')}
      </div>
    </section>
  `;

  mainEl.querySelector('#meal-date-picker').addEventListener('change', (e) => {
    selectedMealDate = e.target.value || todayISO();
    renderMeals();
  });
  mainEl.querySelector('#btn-log-custom-meal').addEventListener('click', () => openAddMealModal(selectedMealDate));
  mainEl.querySelector('#btn-log-full-plan').addEventListener('click', () => {
    store.logFullMealPlan(selectedMealDate);
    showToast('Full meal plan logged!');
  });
  mainEl.querySelector('#btn-add-mp').addEventListener('click', () => openEditMealPlanModal(null));
  mainEl.querySelectorAll('[data-del-meal]').forEach((b) => {
    b.addEventListener('click', () => { store.deleteMealLog(b.dataset.delMeal); showToast('Removed from log.'); });
  });
  mainEl.querySelectorAll('[data-log-mp]').forEach((b) => {
    b.addEventListener('click', () => {
      const mp = store.state.mealPlan.find((x) => x.id === b.dataset.logMp);
      if (mp) {
        store.addMealLog({ ...mp, date: selectedMealDate });
        showToast(`Logged ${mp.slot}!`);
      }
    });
  });
  mainEl.querySelectorAll('[data-edit-mp]').forEach((b) => {
    b.addEventListener('click', () => {
      const mp = store.state.mealPlan.find((x) => x.id === b.dataset.editMp);
      if (mp) openEditMealPlanModal(mp);
    });
  });
  mainEl.querySelectorAll('[data-del-mp]').forEach((b) => {
    b.addEventListener('click', () => {
      store.update((s) => { s.mealPlan = s.mealPlan.filter((x) => x.id !== b.dataset.delMp); });
      showToast('Template removed.');
    });
  });
}

function renderDevices() {
  const bleSupported = isWebBluetoothSupported();
  const { syncMeta } = store.state;
  const todayAct = store.getActivity(todayISO());

  mainEl.innerHTML = `
    <!-- Xiaomi Smart Scale -->
    <section class="card card-hero">
      <div class="card-header">
        <div>
          <div class="card-title">Xiaomi Smart Scale</div>
          <div class="card-sub">Weight, Body Fat %, Muscle Mass · Last sync: ${syncMeta.xiaomiLastSync ? formatShortDate(syncMeta.xiaomiLastSync) : 'Not synced yet'}</div>
        </div>
        <span class="badge ${bleSupported ? 'badge-accent' : 'badge-amber'}">${bleSupported ? 'BLE Ready' : 'CSV / Manual'}</span>
      </div>

      <p class="text-muted">Connect directly to your Xiaomi Mi Body Composition Scale via Web Bluetooth (Chrome/Edge on Android or Desktop), or import your Zepp Life / Mi Fitness CSV export.</p>
      <div id="ble-status" class="text-muted mt-8" style="color:var(--cyan)"></div>

      <div class="flex-gap mt-12">
        <button class="btn btn-primary btn-sm" id="btn-xiaomi-ble" ${bleSupported ? '' : 'title="Use Chrome/Edge on Android or Desktop for Web Bluetooth"'}>
          Connect via Bluetooth
        </button>
        <label class="btn btn-secondary btn-sm" style="cursor:pointer">
          Import Zepp Life CSV / JSON
          <input type="file" id="input-xiaomi-file" accept=".csv,.json,.txt" hidden />
        </label>
        <button class="btn btn-secondary btn-sm" id="btn-xiaomi-manual">Manual Entry</button>
      </div>
    </section>

    <!-- Garmin Watch -->
    <section class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Garmin Watch (Steps &amp; Calories)</div>
          <div class="card-sub">Today: ${todayAct.steps.toLocaleString()} steps · ${todayAct.activeCalories} active kcal</div>
        </div>
        <span class="badge badge-cyan">Garmin Connect</span>
      </div>

      <p class="text-muted">Import daily steps, active calories, and total calories burned from a Garmin Connect CSV export, or run the included Python sync script to pull the last 14 days automatically.</p>

      <div class="flex-gap mt-12">
        <label class="btn btn-cyan btn-sm" style="cursor:pointer">
          Import Garmin CSV / JSON
          <input type="file" id="input-garmin-file" accept=".csv,.json" hidden />
        </label>
        <button class="btn btn-secondary btn-sm" id="btn-garmin-manual">Quick Log Today</button>
      </div>

      <div class="divider"></div>
      <div class="card-sub"><strong>Automated Xiaomi Home + Garmin Sync:</strong></div>
      <div class="code-snippet">pip install garminconnect micloud<br/>python3 scripts/auto_sync.py --days 14</div>
      <div class="flex-gap mt-8">
        <button class="btn btn-primary btn-sm" id="btn-pull-autosync">Sync Now (Pull Cloud Data)</button>
      </div>
      <div class="text-muted mt-8" style="font-size:0.75rem">Or enable the included GitHub Actions workflow (<code>.github/workflows/sync.yml</code>) to auto-sync every 3 hours to your phone.</div>
    </section>

    <!-- Free Phone Access & Backup -->
    <section class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Phone Sync &amp; Free Data Backup</div>
          <div class="card-sub">100% free local-first storage — your data never leaves your device</div>
        </div>
      </div>
      <p class="text-muted">Install VitalTrack to your phone home screen (Safari → Share → Add to Home Screen, or Chrome → Install App). Use JSON backup below anytime to transfer data between computer and phone.</p>
      <div class="flex-gap mt-12">
        <button class="btn btn-secondary btn-sm" id="btn-export-json">Export Backup (.json)</button>
        <label class="btn btn-secondary btn-sm" style="cursor:pointer">
          Restore Backup (.json)
          <input type="file" id="input-restore-json" accept=".json" hidden />
        </label>
      </div>
    </section>
  `;

  mainEl.querySelector('#btn-xiaomi-manual').addEventListener('click', () => openWeighInModal());
  mainEl.querySelector('#btn-garmin-manual').addEventListener('click', () => openGarminQuickModal());
  mainEl.querySelector('#btn-pull-autosync').addEventListener('click', () => pullAutoSync(true));

  mainEl.querySelector('#btn-xiaomi-ble').addEventListener('click', async () => {
    const statusEl = mainEl.querySelector('#ble-status');
    try {
      const reading = await connectXiaomiScaleBLE(store.state.profile, (msg) => {
        statusEl.textContent = msg;
      });
      store.upsertWeighIn(reading);
      store.update((s) => { s.syncMeta.xiaomiLastSync = todayISO(); });
      showToast(`Synced ${reading.weightKg} kg from Xiaomi Scale!`);
    } catch (err) {
      statusEl.textContent = err.message || 'Bluetooth connection cancelled.';
      showToast(err.message || 'Bluetooth failed.');
    }
  });

  mainEl.querySelector('#input-xiaomi-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const entries = parseXiaomiExport(text);
      if (!entries.length) throw new Error('No valid weight rows found in file.');
      entries.forEach((en) => store.upsertWeighIn(en));
      store.update((s) => { s.syncMeta.xiaomiLastSync = todayISO(); });
      showToast(`Imported ${entries.length} Xiaomi scale weigh-ins!`);
    } catch (err) {
      showToast(`Import error: ${err.message}`);
    }
    e.target.value = '';
  });

  mainEl.querySelector('#input-garmin-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const entries = parseGarminExport(text);
      if (!entries.length) throw new Error('No valid Garmin daily rows found.');
      entries.forEach((en) => store.upsertActivity(en.date, en));
      store.update((s) => { s.syncMeta.garminLastSync = todayISO(); });
      showToast(`Imported ${entries.length} days of Garmin data!`);
    } catch (err) {
      showToast(`Garmin import error: ${err.message}`);
    }
    e.target.value = '';
  });

  mainEl.querySelector('#btn-export-json').addEventListener('click', () => {
    const blob = new Blob([store.exportJSON()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vitaltrack-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup exported!');
  });

  mainEl.querySelector('#input-restore-json').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      store.importJSON(await file.text());
      showToast('Backup restored!');
    } catch (err) {
      showToast(`Restore failed: ${err.message}`);
    }
    e.target.value = '';
  });
}

function renderProfile() {
  const p = store.state.profile;
  mainEl.innerHTML = `
    <section class="card">
      <div class="card-header">
        <div>
          <div class="card-title">Body &amp; Fat-Loss Targets</div>
          <div class="card-sub">Adjust anytime as your weight drops or meal plan changes</div>
        </div>
      </div>
      <form id="form-profile">
        <div class="form-row-2">
          <div class="form-group">
            <label class="form-label">Start Weight (kg)</label>
            <input type="number" step="0.1" class="form-input" name="startWeightKg" value="${p.startWeightKg}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Goal Weight (kg)</label>
            <input type="number" step="0.1" class="form-input" name="goalWeightKg" value="${p.goalWeightKg}" required />
          </div>
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label class="form-label">Start Date</label>
            <input type="date" class="form-input" name="startDate" value="${p.startDate}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Target Date (3-Month Sprint)</label>
            <input type="date" class="form-input" name="targetDate" value="${p.targetDate}" required />
          </div>
        </div>
        <div class="form-row-3">
          <div class="form-group">
            <label class="form-label">Height (cm)</label>
            <input type="number" class="form-input" name="heightCm" value="${p.heightCm}" />
          </div>
          <div class="form-group">
            <label class="form-label">Age</label>
            <input type="number" class="form-input" name="age" value="${p.age}" />
          </div>
          <div class="form-group">
            <label class="form-label">Sex (for BIA)</label>
            <select class="form-select" name="sex">
              <option value="male" ${p.sex === 'male' ? 'selected' : ''}>Male</option>
              <option value="female" ${p.sex === 'female' ? 'selected' : ''}>Female</option>
            </select>
          </div>
        </div>

        <div class="divider"></div>
        <div class="card-title" style="margin-bottom:10px">Daily Calorie, Macro &amp; Activity Targets</div>
        <div class="form-row-2">
          <div class="form-group">
            <label class="form-label">Daily Calories (kcal)</label>
            <input type="number" class="form-input" name="dailyCalories" value="${p.dailyCalories}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Daily Step Goal (Garmin)</label>
            <input type="number" class="form-input" name="stepGoal" value="${p.stepGoal}" required />
          </div>
        </div>
        <div class="form-row-3">
          <div class="form-group">
            <label class="form-label">Protein (g)</label>
            <input type="number" class="form-input" name="proteinG" value="${p.proteinG}" />
          </div>
          <div class="form-group">
            <label class="form-label">Carbs (g)</label>
            <input type="number" class="form-input" name="carbsG" value="${p.carbsG}" />
          </div>
          <div class="form-group">
            <label class="form-label">Fat (g)</label>
            <input type="number" class="form-input" name="fatG" value="${p.fatG}" />
          </div>
        </div>

        <button type="submit" class="btn btn-primary btn-block mt-8">Save Goals</button>
      </form>
    </section>

    <section class="card">
      <div class="card-header"><div class="card-title">Danger Zone</div></div>
      <p class="text-muted">Reset all local data back to default (82 kg → 67 kg starting template).</p>
      <button class="btn btn-danger btn-sm mt-12" id="btn-reset-all">Reset App Data</button>
    </section>
  `;

  mainEl.querySelector('#form-profile').addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    store.update((s) => {
      s.profile.startWeightKg = Number(fd.get('startWeightKg'));
      s.profile.goalWeightKg = Number(fd.get('goalWeightKg'));
      s.profile.startDate = fd.get('startDate');
      s.profile.targetDate = fd.get('targetDate');
      s.profile.heightCm = Number(fd.get('heightCm')) || 175;
      s.profile.age = Number(fd.get('age')) || 30;
      s.profile.sex = fd.get('sex');
      s.profile.dailyCalories = Number(fd.get('dailyCalories'));
      s.profile.stepGoal = Number(fd.get('stepGoal'));
      s.profile.proteinG = Number(fd.get('proteinG'));
      s.profile.carbsG = Number(fd.get('carbsG'));
      s.profile.fatG = Number(fd.get('fatG'));
    });
    showToast('Goals saved!');
  });

  mainEl.querySelector('#btn-reset-all').addEventListener('click', () => {
    if (confirm('Reset all VitalTrack data? Export a backup first if you want to keep your logs.')) {
      store.resetAll();
      showToast('App reset to defaults.');
    }
  });
}

// --- Main Render Loop ---
function render() {
  applyTheme(store.state.theme);
  const headerDate = document.getElementById('header-date');
  if (headerDate) {
    headerDate.textContent = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  }

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === currentTab);
  });

  if (currentTab === 'dashboard') renderDashboard();
  else if (currentTab === 'train') renderTrain();
  else if (currentTab === 'meals') renderMeals();
  else if (currentTab === 'devices') renderDevices();
  else if (currentTab === 'profile') renderProfile();
}

// --- Global Event Wiring ---
document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    currentTab = btn.dataset.tab;
    render();
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
});

document.getElementById('btn-quick-weigh').addEventListener('click', () => openWeighInModal());
document.getElementById('btn-theme-toggle').addEventListener('click', () => {
  store.update((s) => { s.theme = s.theme === 'dark' ? 'light' : 'dark'; });
});
document.getElementById('modal-close').addEventListener('click', closeModal);
modalOverlay.addEventListener('click', (e) => {
  if (e.target === modalOverlay) closeModal();
});

store.subscribe(() => render());

// Register PWA service worker
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// Auto-pull synced Xiaomi Home & Garmin Connect data directly from live GitHub repo
const CLOUD_SYNC_URL = 'https://raw.githubusercontent.com/8erytu5/vitaltrack/main/data/latest-sync.json';

async function fetchSyncPayload() {
  const ts = Date.now();
  // Always try live GitHub raw file first (updates immediately on bot commits without waiting for Pages rebuild)
  try {
    const remoteRes = await fetch(`${CLOUD_SYNC_URL}?t=${ts}`, { cache: 'no-store' });
    if (remoteRes.ok) {
      const remoteData = await remoteRes.json();
      if (remoteData && (remoteData.syncedAt || remoteData.weighIns?.length || remoteData.garminDays?.length)) {
        return remoteData;
      }
    }
  } catch {}
  try {
    const localRes = await fetch(`./data/latest-sync.json?t=${ts}`, { cache: 'no-store' });
    if (localRes.ok) return await localRes.json();
  } catch {}
  return null;
}

async function pullAutoSync(notify = false) {
  try {
    const data = await fetchSyncPayload();
    if (!data) {
      if (notify) showToast('No cloud sync data found yet.');
      return;
    }
    let count = 0;
    if (Array.isArray(data.weighIns) && data.weighIns.length) {
      data.weighIns.forEach((w) => store.upsertWeighIn(w));
      store.update((s) => { s.syncMeta.xiaomiLastSync = todayISO(); });
      count += data.weighIns.length;
    }
    if (Array.isArray(data.garminDays) && data.garminDays.length) {
      data.garminDays.forEach((d) => store.upsertActivity(d.date, d));
      store.update((s) => { s.syncMeta.garminLastSync = todayISO(); });
      count += data.garminDays.length;
    }
    if (notify) {
      showToast(count > 0 ? `Auto-synced ${count} Xiaomi/Garmin records!` : 'No new cloud sync records yet.');
    }
  } catch {
    if (notify) showToast('Auto-sync file not found yet.');
  }
}

render();
pullAutoSync(false);
