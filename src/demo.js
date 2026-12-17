// Dados sintéticos determinísticos no formato bruto da API Hevy.
// O demo passa pelo mesmo analyzeTraining do modo live — nada de números
// pré-cozinhados. Narrativa embutida (~52 semanas, 5 treinos/semana):
// - Supino (peito) forte e progredindo o ano todo.
// - Agachamento em platô; levantamento terra em queda leve no fim.
// - Pernas negligenciadas: último leg day há ~19 dias.
// - RPE subindo nas últimas semanas (fadiga acumulando).

const DAY_MS = 86400000;

// RNG determinístico (mulberry32) — mesmo demo em todo carregamento.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TEMPLATES = [
  ["bench", "Barbell Bench Press", "chest", ["triceps", "shoulders"]],
  ["incline-db", "Incline Dumbbell Press", "chest", ["shoulders", "triceps"]],
  ["cable-fly", "Cable Fly", "chest", ["shoulders"]],
  ["row", "Barbell Row", "upper_back", ["biceps", "lats"]],
  ["pulldown", "Lat Pulldown", "lats", ["biceps"]],
  ["seated-row", "Seated Cable Row", "upper_back", ["biceps"]],
  ["deadlift", "Deadlift", "hamstrings", ["glutes", "lower_back", "traps"]],
  ["ohp", "Overhead Press", "shoulders", ["triceps", "traps"]],
  ["lateral", "Lateral Raise", "shoulders", []],
  ["cable-lateral", "Cable Lateral Raise", "shoulders", []],
  ["rear-delt", "Rear Delt Fly", "shoulders", ["upper_back"]],
  ["curl", "Barbell Curl", "biceps", ["forearms"]],
  ["hammer", "Hammer Curl", "biceps", ["forearms"]],
  ["incline-curl", "Incline Dumbbell Curl", "biceps", []],
  ["pushdown", "Cable Pushdown", "triceps", []],
  ["skull", "Skull Crusher", "triceps", []],
  ["oh-extension", "Overhead Cable Extension", "triceps", []],
  ["squat", "Barbell Squat", "quadriceps", ["glutes", "hamstrings"]],
  ["leg-press", "Leg Press", "quadriceps", ["glutes"]],
  ["leg-extension", "Leg Extension", "quadriceps", []],
  ["rdl", "Romanian Deadlift", "hamstrings", ["glutes", "lower_back"]],
  ["leg-curl", "Lying Leg Curl", "hamstrings", ["calves"]],
  ["hip-thrust", "Hip Thrust", "glutes", ["hamstrings"]],
  ["calf", "Standing Calf Raise", "calves", []],
  ["crunch", "Cable Crunch", "abdominals", []],
  ["machine-shoulder", "Machine Shoulder Press", "shoulders", ["triceps"]],
  ["leg-raise", "Hanging Leg Raise", "abdominals", []],
  ["chest-supported-row", "Chest-Supported Row", "upper_back", ["biceps"]],
  ["face-pull", "Face Pull", "shoulders", ["upper_back", "traps"]],
  ["preacher-curl", "Preacher Curl", "biceps", []],
];

export function buildDemoData(nowInput) {
  const now = nowInput instanceof Date ? nowInput.getTime() : (nowInput ?? Date.now());
  const rand = mulberry32(20261216);
  const jitter = (amount) => (rand() * 2 - 1) * amount;
  const round25 = (kg) => Math.round(kg / 2.5) * 2.5;

  const templates = TEMPLATES.map(([id, title, primary, secondary]) => ({
    id: `demo-${id}`,
    title,
    type: "weight_reps",
    primary_muscle_group: primary,
    secondary_muscle_groups: secondary,
  }));
  const titleOf = Object.fromEntries(TEMPLATES.map(([id, title]) => [id, title]));

  // RPE sobe nas últimas ~4 semanas.
  const rpeFor = (daysAgo, base = 7.5) => {
    const ramp = daysAgo < 28 ? ((28 - daysAgo) / 28) * 1.7 : 0;
    return Math.min(9.5, Math.round((base + ramp + jitter(0.3)) * 2) / 2);
  };

  let setIndex = 0;
  function makeSets(daysAgo, topKg, reps, count, { warmup = false, rpeBase = 7.5 } = {}) {
    const sets = [];
    if (warmup) {
      sets.push({
        index: setIndex++, type: "warmup",
        weight_kg: round25(topKg * 0.5), reps: 8,
        distance_meters: null, duration_seconds: null, rpe: null,
      });
    }
    for (let i = 0; i < count; i += 1) {
      sets.push({
        index: setIndex++, type: "normal",
        weight_kg: round25(topKg * (1 - i * 0.04)),
        reps: Math.max(1, reps - (i > 1 ? 1 : 0)),
        distance_meters: null, duration_seconds: null,
        rpe: rpeFor(daysAgo, rpeBase + i * 0.3),
      });
    }
    return sets;
  }

  function exercise(daysAgo, id, topKg, reps, count, opts) {
    return {
      index: 0,
      title: titleOf[id],
      exercise_template_id: `demo-${id}`,
      sets: makeSets(daysAgo, topKg, reps, count, opts),
    };
  }

  const workouts = [];
  let workoutId = 0;
  function addWorkout(daysAgo, title, exercises) {
    const start = new Date(now - daysAgo * DAY_MS);
    start.setUTCHours(17, 30, 0, 0);
    const end = new Date(start.getTime() + (65 + Math.floor(rand() * 25)) * 60000);
    workouts.push({
      id: `demo-workout-${workoutId++}`,
      title,
      start_time: start.toISOString(),
      end_time: end.toISOString(),
      exercises: exercises.map((ex, i) => ({ ...ex, index: i })),
    });
  }

  // Progresso 0..1 ao longo do ano (0 = 52 semanas atrás, 1 = agora).
  const progress = (daysAgo) => Math.min(1, Math.max(0, (364 - daysAgo) / 364));

  for (let daysAgo = 363; daysAgo >= 1; daysAgo -= 1) {
    const t = progress(daysAgo);
    const phase = daysAgo % 7;
    const week = Math.floor(daysAgo / 7);
    // Semana de deload ocasional (~a cada 9 semanas, longe do fim).
    const deload = daysAgo > 56 && week % 9 === 4 ? 0.62 : 1;

    if (phase === 1) {
      // Peito + tríceps — supino progredindo 62,5 -> 100 kg.
      const benchKg = round25((62.5 + 37.5 * t + jitter(1.5)) * deload);
      addWorkout(daysAgo, "Chest + Triceps", [
        exercise(daysAgo, "bench", benchKg, 6, 4, { warmup: true }),
        exercise(daysAgo, week % 2 ? "incline-db" : "cable-fly", (30 + 12 * t) * deload, 10, 3),
        exercise(daysAgo, week % 2 ? "pushdown" : "skull", (32 + 10 * t) * deload, 12, 3, { rpeBase: 8 }),
      ]);
    } else if (phase === 2) {
      // Costas + bíceps (remada toda semana; acessórios alternam).
      addWorkout(daysAgo, "Back + Biceps", [
        exercise(daysAgo, week % 2 ? "row" : "chest-supported-row", round25((60 + 22 * t + jitter(2)) * deload), 8, 4, { warmup: true }),
        exercise(daysAgo, week % 2 ? "pulldown" : "seated-row", (55 + 15 * t) * deload, 10, 3),
        exercise(daysAgo, week % 2 ? "curl" : "hammer", (26 + 8 * t) * deload, 10, 3, { rpeBase: 8 }),
      ]);
    } else if (phase === 3) {
      // Ombros + braços + abdômen.
      addWorkout(daysAgo, "Shoulders + Arms", [
        exercise(daysAgo, week % 2 ? "ohp" : "machine-shoulder", round25((40 + 15 * t + jitter(1.5)) * deload), 7, 4, { warmup: true }),
        exercise(daysAgo, week % 2 ? "lateral" : "cable-lateral", (12 + 4 * t) * deload, 14, 4, { rpeBase: 8.5 }),
        exercise(daysAgo, ["incline-curl", "oh-extension", "hammer"][week % 3], (20 + 6 * t) * deload, 12, 3, { rpeBase: 8 }),
        exercise(daysAgo, week % 2 ? "crunch" : "leg-raise", (35 + 10 * t) * deload, 14, 4, { rpeBase: 8 }),
      ]);
    } else if (phase === 5 && daysAgo >= 19) {
      // Leg day — só até 19 dias atrás. Agachamento em platô ~100 kg.
      const squatKg = round25((92 + 10 * Math.min(1, t * 2) + jitter(2)) * deload);
      addWorkout(daysAgo, "Legs", [
        exercise(daysAgo, "squat", squatKg, 6, 4, { warmup: true }),
        exercise(daysAgo, "leg-press", (170 + 30 * t) * deload, 10, 3),
        exercise(daysAgo, "rdl", (80 + 18 * t) * deload, 8, 3),
        exercise(daysAgo, "leg-curl", (42 + 8 * t) * deload, 12, 3, { rpeBase: 8 }),
        exercise(daysAgo, "hip-thrust", (90 + 30 * t) * deload, 10, 3),
        exercise(daysAgo, "calf", (70 + 15 * t) * deload, 12, 4, { rpeBase: 8.5 }),
      ]);
    } else if (phase === 5) {
      // Leg day virou segundo dia de peito (a negligência em ação).
      addWorkout(daysAgo, "Chest (again)", [
        exercise(daysAgo, "bench", round25((58 + 34 * t + jitter(1.5)) * deload), 8, 3, { warmup: true }),
        exercise(daysAgo, "cable-fly", (24 + 8 * t) * deload, 13, 3, { rpeBase: 8.5 }),
        exercise(daysAgo, "pushdown", (34 + 9 * t) * deload, 12, 3, { rpeBase: 8.5 }),
      ]);
    } else if (phase === 6) {
      // Terra: sobe até ~meio do ano, depois cai levemente.
      const deadliftKg = round25(
        (t < 0.55 ? 140 + 45 * t : 165 - 36 * (t - 0.55)) * deload + jitter(2),
      );
      addWorkout(daysAgo, "Deadlift + Back", [
        exercise(daysAgo, "deadlift", deadliftKg, 5, 3, { warmup: true, rpeBase: 8 }),
        exercise(daysAgo, week % 2 ? "rear-delt" : "face-pull", (18 + 6 * t) * deload, 14, 3, { rpeBase: 8 }),
        exercise(daysAgo, week % 2 ? "preacher-curl" : "incline-curl", (24 + 7 * t) * deload, 11, 3, { rpeBase: 8 }),
      ]);
    }
    // phases 0 e 4: descanso.
  }

  workouts.sort((a, b) => Date.parse(b.start_time) - Date.parse(a.start_time));
  return { workouts, templates };
}
