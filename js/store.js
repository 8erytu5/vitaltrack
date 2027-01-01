// Local-first reactive store backed by localStorage
const STORAGE_KEY = 'vitaltrack_state_v1';

export function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function daysBetween(startISO, endISO) {
  const [y1, m1, d1] = startISO.split('-').map(Number);
  const [y2, m2, d2] = endISO.split('-').map(Number);
  const ms = new Date(y2, m2 - 1, d2) - new Date(y1, m1 - 1, d1);
  return Math.round(ms / 86400000);
}

export function formatShortDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function getSeededMealLogs() {
  return [
    {
      id: 'ml_2026_12_30',
      date: '2026-12-30',
      slot: 'Meal Plan',
      name: 'Daily Meal Plan (Wed 30/12)',
      calories: 1752,
      protein: 135,
      carbs: 151,
      fat: 68
    },
    {
      id: 'ml_2026_12_31',
      date: '2026-12-31',
      slot: 'Meal Plan',
      name: 'Daily Meal Plan (Thu 31/12)',
      calories: 1761,
      protein: 138,
      carbs: 168,
      fat: 61
    },
    {
      id: 'ml_2027_01_01',
      date: '2027-01-01',
      slot: 'Meal Plan',
      name: 'Daily Meal Plan (Fri 01/01 — In Progress)',
      calories: 1827,
      protein: 119,
      carbs: 175,
      fat: 73
    }
  ];
}

function createDefaultState() {
  const today = todayISO();
  const target = addDaysISO(today, 90);
  return {
    version: 2,
    theme: 'dark',
    profile: {
      name: 'My Cut',
      startDate: today,
      targetDate: target,
      startWeightKg: 82.0,
      goalWeightKg: 67.0,
      heightCm: 175,
      age: 30,
      sex: 'male',
      dailyCalories: 1800,
      proteinG: 150,
      carbsG: 165,
      fatG: 60,
      stepGoal: 10000,
      weeklyWorkoutsGoal: 3
    },
    weighIns: [
      {
        id: 'w_init',
        date: today,
        weightKg: 82.0,
        bodyFatPct: null,
        muscleKg: null,
        source: 'Xiaomi Scale'
      }
    ],
    // Meal plan templates (user can edit to match their exact meal plan)
    mealPlan: [
      { id: 'mp1', slot: 'Meal Plan', name: 'Full Daily Meal Plan Box (Avg)', calories: 1780, protein: 131, carbs: 165, fat: 67 },
      { id: 'mp2', slot: 'Pre/Post Workout', name: '1 Scoop Whey Protein (Protein Top-Up)', calories: 120, protein: 25, carbs: 3, fat: 1 }
    ],
    // Daily food log entries: { id, date, slot, name, calories, protein, carbs, fat }
    mealLogs: getSeededMealLogs(),
    // Daily Garmin / activity entries keyed by date: { date, steps, activeCalories, totalCalories, restingHr, source }
    activityLogs: {
      [today]: {
        date: today,
        steps: 0,
        activeCalories: 0,
        totalCalories: 0,
        restingHr: null,
        source: 'Garmin'
      }
    },
    // Completed workout logs: { id, date, workoutId, title, type, durationMin, caloriesBurned, setsCompleted, totalSets, cardioDone, notes, exerciseLogs }
    workoutLogs: [],
    // Active in-progress workout session (optional)
    activeWorkout: null,
    // Last sync metadata
    syncMeta: {
      xiaomiLastSync: null,
      garminLastSync: null
    }
  };
}

class Store {
  constructor() {
    this.state = this.load();
    this.listeners = new Set();
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      const merged = { ...createDefaultState(), ...parsed };
      // Migrate v1 -> v2: seed Dec 30, Dec 31, Jan 1 meal plan logs & calibrated targets
      if ((parsed.version || 1) < 2) {
        const existingIds = new Set((merged.mealLogs || []).map((m) => m.id));
        getSeededMealLogs().forEach((entry) => {
          if (!existingIds.has(entry.id)) merged.mealLogs.push(entry);
        });
        merged.profile.dailyCalories = 1800;
        merged.profile.proteinG = 150;
        merged.profile.carbsG = 165;
        merged.profile.fatG = 60;
        merged.mealPlan = createDefaultState().mealPlan;
        merged.version = 2;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      }
      return merged;
    } catch {
      return createDefaultState();
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch (e) {
      console.error('Failed to save state:', e);
    }
    this.listeners.forEach((fn) => fn(this.state));
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  update(mutator) {
    mutator(this.state);
    this.save();
  }

  // Helpers
  getLatestWeighIn() {
    if (!this.state.weighIns.length) return null;
    const sorted = [...this.state.weighIns].sort((a, b) => a.date.localeCompare(b.date));
    return sorted[sorted.length - 1];
  }

  getSortedWeighIns() {
    return [...this.state.weighIns].sort((a, b) => a.date.localeCompare(b.date));
  }

  upsertWeighIn(entry) {
    this.update((s) => {
      const idx = s.weighIns.findIndex((w) => w.date === entry.date);
      const clean = {
        id: entry.id || `w_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        date: entry.date,
        weightKg: Number(entry.weightKg),
        bodyFatPct: entry.bodyFatPct !== null && entry.bodyFatPct !== '' && !isNaN(entry.bodyFatPct) ? Number(entry.bodyFatPct) : null,
        muscleKg: entry.muscleKg !== null && entry.muscleKg !== '' && !isNaN(entry.muscleKg) ? Number(entry.muscleKg) : null,
        source: entry.source || 'Manual'
      };
      if (idx >= 0) {
        s.weighIns[idx] = { ...s.weighIns[idx], ...clean };
      } else {
        s.weighIns.push(clean);
      }
      s.weighIns.sort((a, b) => a.date.localeCompare(b.date));
    });
  }

  deleteWeighIn(id) {
    this.update((s) => {
      s.weighIns = s.weighIns.filter((w) => w.id !== id);
    });
  }

  getMealsForDate(date) {
    return this.state.mealLogs.filter((m) => m.date === date);
  }

  getMacrosForDate(date) {
    return this.getMealsForDate(date).reduce(
      (acc, m) => {
        acc.calories += Number(m.calories) || 0;
        acc.protein += Number(m.protein) || 0;
        acc.carbs += Number(m.carbs) || 0;
        acc.fat += Number(m.fat) || 0;
        return acc;
      },
      { calories: 0, protein: 0, carbs: 0, fat: 0 }
    );
  }

  addMealLog(entry) {
    this.update((s) => {
      s.mealLogs.push({
        id: `ml_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        date: entry.date || todayISO(),
        slot: entry.slot || 'Meal',
        name: entry.name,
        calories: Number(entry.calories) || 0,
        protein: Number(entry.protein) || 0,
        carbs: Number(entry.carbs) || 0,
        fat: Number(entry.fat) || 0
      });
    });
  }

  deleteMealLog(id) {
    this.update((s) => {
      s.mealLogs = s.mealLogs.filter((m) => m.id !== id);
    });
  }

  logFullMealPlan(date) {
    this.update((s) => {
      s.mealPlan.forEach((item, idx) => {
        s.mealLogs.push({
          id: `ml_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
          date,
          slot: item.slot,
          name: item.name,
          calories: Number(item.calories) || 0,
          protein: Number(item.protein) || 0,
          carbs: Number(item.carbs) || 0,
          fat: Number(item.fat) || 0
        });
      });
    });
  }

  upsertActivity(date, data) {
    this.update((s) => {
      const existing = s.activityLogs[date] || { date, steps: 0, activeCalories: 0, totalCalories: 0, restingHr: null, source: 'Garmin' };
      s.activityLogs[date] = {
        ...existing,
        ...data,
        date,
        steps: data.steps !== undefined ? Number(data.steps) || 0 : existing.steps,
        activeCalories: data.activeCalories !== undefined ? Number(data.activeCalories) || 0 : existing.activeCalories,
        totalCalories: data.totalCalories !== undefined ? Number(data.totalCalories) || 0 : existing.totalCalories,
        restingHr: data.restingHr !== undefined && data.restingHr !== '' && data.restingHr !== null ? Number(data.restingHr) : existing.restingHr
      };
    });
  }

  getActivity(date) {
    return this.state.activityLogs[date] || { date, steps: 0, activeCalories: 0, totalCalories: 0, restingHr: null, source: 'Garmin' };
  }

  getCurrentWeekNumber() {
    const elapsed = Math.max(0, daysBetween(this.state.profile.startDate, todayISO()));
    return Math.min(12, Math.floor(elapsed / 7) + 1);
  }

  getWorkoutsThisWeek() {
    const today = todayISO();
    const [y, m, d] = today.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const dayOfWeek = (dt.getDay() + 6) % 7; // Mon=0..Sun=6
    const monday = addDaysISO(today, -dayOfWeek);
    const sunday = addDaysISO(monday, 6);
    return this.state.workoutLogs.filter((w) => w.date >= monday && w.date <= sunday);
  }

  exportJSON() {
    return JSON.stringify(this.state, null, 2);
  }

  importJSON(rawText) {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || !parsed.profile) {
      throw new Error('Invalid VitalTrack backup file.');
    }
    this.state = { ...createDefaultState(), ...parsed };
    this.save();
  }

  resetAll() {
    this.state = createDefaultState();
    this.save();
  }
}

export const store = new Store();
