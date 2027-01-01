// 12-Week Fat-Loss & Muscle-Retention Regimen
// Designed for 3x/week commercial gym strength + integrated Zone 2 & HIIT cardio

export const PROGRAM_PHASES = [
  {
    id: 1,
    name: 'Phase 1: Metabolic Foundation',
    weeks: 'Weeks 1–4',
    goal: 'Lock in lifting technique, build aerobic base, establish calorie deficit consistency.',
    strengthNote: '3x/week Full-Body (45 min). Leave 2 reps in reserve (RIR 2) on all sets.',
    cardioNote: '20 min Zone 2 incline walk post-lift + 2x 35 min Zone 2 off-day sessions.',
    stepTarget: 8500
  },
  {
    id: 2,
    name: 'Phase 2: Fat-Loss Acceleration',
    weeks: 'Weeks 5–8',
    goal: 'Progressive overload on compounds, superset accessories, introduce 1x weekly HIIT.',
    strengthNote: '3x/week Full-Body (50 min). Aim to add 2.5 kg or 1–2 reps weekly on compounds (RIR 1–2).',
    cardioNote: '25 min Zone 2 post-lift + 1x 35 min Zone 2 + 1x 20 min HIIT on off-days.',
    stepTarget: 9500
  },
  {
    id: 3,
    name: 'Phase 3: Peak Cut & Conditioning',
    weeks: 'Weeks 9–12',
    goal: 'Preserve lean mass under deeper fatigue while maximizing weekly energy expenditure.',
    strengthNote: '3x/week Full-Body (50 min). Keep heavy top sets, crisp form, shorter 60s accessory rests.',
    cardioNote: '30 min Zone 2 post-lift + 2x 40 min Zone 2 + 1x 20 min HIIT.',
    stepTarget: 10000
  }
];

export const WEEKLY_SCHEDULE = [
  { day: 'Mon', short: 'M', type: 'strength', workoutId: 'full-body-a', label: 'Full-Body A + 20–30m Zone 2' },
  { day: 'Tue', short: 'T', type: 'cardio', workoutId: 'cardio-z2', label: 'Zone 2 Cardio (35–40m)' },
  { day: 'Wed', short: 'W', type: 'strength', workoutId: 'full-body-b', label: 'Full-Body B + 20–30m Zone 2' },
  { day: 'Thu', short: 'T', type: 'cardio', workoutId: 'cardio-hiit', label: 'HIIT Conditioning (20m) or Z2' },
  { day: 'Fri', short: 'F', type: 'strength', workoutId: 'full-body-c', label: 'Full-Body C + 20–30m Zone 2' },
  { day: 'Sat', short: 'S', type: 'cardio', workoutId: 'cardio-z2', label: 'Active Recovery / Long Walk' },
  { day: 'Sun', short: 'S', type: 'rest', workoutId: null, label: 'Full Rest + Meal Prep' }
];

export const WORKOUT_TEMPLATES = {
  'full-body-a': {
    id: 'full-body-a',
    title: 'Full-Body A',
    subtitle: 'Squat & Push Focus + Cardio Finisher',
    durationMin: 65,
    estCalories: 460,
    type: 'strength',
    exercises: [
      { id: 'a1', name: 'Barbell Back Squat (or Leg Press)', sets: 4, reps: '6–8', restSec: 120, defaultWeight: 60, notes: 'Controlled 2s descent, drive through mid-foot' },
      { id: 'a2', name: 'Incline Dumbbell Press', sets: 3, reps: '8–10', restSec: 90, defaultWeight: 20, notes: '30° bench, full stretch at bottom' },
      { id: 'a3', name: 'Seated Cable Row', sets: 3, reps: '10–12', restSec: 90, defaultWeight: 45, notes: 'Squeeze shoulder blades for 1s' },
      { id: 'a4', name: 'Dumbbell Lateral Raises', sets: 3, reps: '12–15', restSec: 60, defaultWeight: 8, notes: 'Slight lean forward, no swinging' },
      { id: 'a5', name: 'Cable Rope Tricep Pushdowns', sets: 3, reps: '12–15', restSec: 60, defaultWeight: 20, notes: 'Spread rope at bottom' },
      { id: 'a6', name: 'Hanging Knee Raises (or Cable Crunch)', sets: 3, reps: '12–15', restSec: 60, defaultWeight: 0, notes: 'Curl pelvis up, slow negative' }
    ],
    cardioFinisher: {
      name: 'Incline Treadmill Walk (Zone 2)',
      durationMin: 25,
      details: '10–12% incline at 4.8–5.2 km/h. Target HR: 125–140 bpm (conversational pace).'
    }
  },
  'full-body-b': {
    id: 'full-body-b',
    title: 'Full-Body B',
    subtitle: 'Hinge & Pull Focus + Cardio Finisher',
    durationMin: 65,
    estCalories: 450,
    type: 'strength',
    exercises: [
      { id: 'b1', name: 'Romanian Deadlift (Barbell or DB)', sets: 4, reps: '8–10', restSec: 120, defaultWeight: 60, notes: 'Hinge hips back, soft knees, feel hamstrings' },
      { id: 'b2', name: 'Lat Pulldown (or Assisted Pull-Up)', sets: 4, reps: '8–10', restSec: 90, defaultWeight: 50, notes: 'Drive elbows down toward pockets' },
      { id: 'b3', name: 'Flat Barbell or DB Bench Press', sets: 3, reps: '8–10', restSec: 90, defaultWeight: 50, notes: 'Scapulae retracted, touch mid-chest' },
      { id: 'b4', name: 'Dumbbell Walking Lunges', sets: 3, reps: '10 / leg', restSec: 90, defaultWeight: 14, notes: 'Or Bulgarian Split Squats if space is tight' },
      { id: 'b5', name: 'Incline Dumbbell Bicep Curls', sets: 3, reps: '10–12', restSec: 60, defaultWeight: 10, notes: 'Keep elbows pinned back' },
      { id: 'b6', name: 'Forearm Plank / Dead Bug', sets: 3, reps: '45–60s', restSec: 45, defaultWeight: 0, notes: 'Brace core hard, ribs tucked' }
    ],
    cardioFinisher: {
      name: 'Stationary Bike or Elliptical (Zone 2)',
      durationMin: 25,
      details: 'Steady cadence 75–85 RPM, moderate resistance. Target HR: 125–140 bpm.'
    }
  },
  'full-body-c': {
    id: 'full-body-c',
    title: 'Full-Body C',
    subtitle: 'Athletic Compound & Conditioning',
    durationMin: 65,
    estCalories: 480,
    type: 'strength',
    exercises: [
      { id: 'c1', name: 'Trap Bar Deadlift (or Goblet Squat + Leg Curl)', sets: 4, reps: '6–8', restSec: 120, defaultWeight: 70, notes: 'Explosive drive up, reset each rep' },
      { id: 'c2', name: 'Seated Dumbbell Overhead Press', sets: 3, reps: '8–10', restSec: 90, defaultWeight: 16, notes: 'Core braced, don’t flare ribs' },
      { id: 'c3', name: 'Chest-Supported Machine Row', sets: 3, reps: '10–12', restSec: 90, defaultWeight: 45, notes: 'Full protraction and retraction' },
      { id: 'c4', name: 'Machine Chest Fly (or Dips)', sets: 3, reps: '12–15', restSec: 60, defaultWeight: 35, notes: 'Controlled squeeze at center' },
      { id: 'c5', name: 'Cable Face Pulls', sets: 3, reps: '15', restSec: 60, defaultWeight: 17.5, notes: 'External rotation at top for shoulder health' },
      { id: 'c6', name: 'Heavy Dumbbell Farmer’s Carries', sets: 3, reps: '40m', restSec: 60, defaultWeight: 22, notes: 'Tall posture, tight core, great finisher' }
    ],
    cardioFinisher: {
      name: 'Rowing Machine or Incline Walk (Zone 2)',
      durationMin: 25,
      details: 'Smooth 20–24 strokes/min on Concept2 rower, or 10% incline walk.'
    }
  },
  'cardio-z2': {
    id: 'cardio-z2',
    title: 'Zone 2 Aerobic Base',
    subtitle: 'Low-Impact Fat Oxidation Session',
    durationMin: 40,
    estCalories: 360,
    type: 'cardio',
    exercises: [
      { id: 'z1', name: '5 min Warm-Up (Easy Pace)', sets: 1, reps: '5 min', restSec: 0, defaultWeight: 0, notes: 'Gradually bring HR to ~120 bpm' },
      { id: 'z2', name: 'Zone 2 Steady State (Incline Walk / Bike / Run)', sets: 1, reps: '30 min', restSec: 0, defaultWeight: 0, notes: 'Keep HR in 65–75% max (~125–140 bpm). Nasal breathing test.' },
      { id: 'z3', name: '5 min Cool-Down + Hip/Hamstring Stretch', sets: 1, reps: '5 min', restSec: 0, defaultWeight: 0, notes: 'Bring HR below 110 bpm' }
    ],
    cardioFinisher: null
  },
  'cardio-hiit': {
    id: 'cardio-hiit',
    title: 'HIIT Conditioning',
    subtitle: 'High-Output Metabolic Intervals',
    durationMin: 25,
    estCalories: 340,
    type: 'cardio',
    exercises: [
      { id: 'h1', name: '5 min Dynamic Warm-Up', sets: 1, reps: '5 min', restSec: 0, defaultWeight: 0, notes: 'Easy bike/rower/jog + 2 short build-ups' },
      { id: 'h2', name: 'Intervals: 30s Hard / 90s Easy', sets: 8, reps: '2 min', restSec: 0, defaultWeight: 0, notes: 'Assault bike, Concept2 rower, or treadmill hill sprint. 85–90% effort on work.' },
      { id: 'h3', name: '4 min Cool-Down Walk', sets: 1, reps: '4 min', restSec: 0, defaultWeight: 0, notes: 'Deep breathing, let HR recover' }
    ],
    cardioFinisher: null
  }
};

export function getPhaseForWeek(weekNum) {
  if (weekNum <= 4) return PROGRAM_PHASES[0];
  if (weekNum <= 8) return PROGRAM_PHASES[1];
  return PROGRAM_PHASES[2];
}
