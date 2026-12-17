import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeTraining, e1rm } from "../src/analysis.js";
import { buildDemoData } from "../src/demo.js";

const NOW = new Date("2026-12-16T22:00:00Z");
const DAY = 86400000;

function workout(daysAgo, exercises, title = "Treino") {
  const start = new Date(NOW.getTime() - daysAgo * DAY);
  start.setUTCHours(17, 0, 0, 0);
  return {
    id: `w-${daysAgo}-${title}`,
    title,
    start_time: start.toISOString(),
    end_time: new Date(start.getTime() + 3600000).toISOString(),
    exercises: exercises.map(([name, templateId, sets], i) => ({
      index: i,
      title: name,
      exercise_template_id: templateId,
      sets: sets.map(([weight_kg, reps, type = "normal", rpe = null], j) => ({
        index: j,
        type,
        weight_kg,
        reps,
        distance_meters: null,
        duration_seconds: null,
        rpe,
      })),
    })),
  };
}

const TEMPLATES = [
  { id: "bench", title: "Barbell Bench Press", type: "weight_reps", primary_muscle_group: "chest", secondary_muscle_groups: ["triceps"] },
  { id: "squat", title: "Barbell Squat", type: "weight_reps", primary_muscle_group: "quadriceps", secondary_muscle_groups: ["glutes"] },
  { id: "run", title: "Running", type: "cardio", primary_muscle_group: "cardio", secondary_muscle_groups: [] },
  { id: "rdl", title: "Romanian Deadlift", type: "weight_reps", primary_muscle_group: "hamstrings", secondary_muscle_groups: ["glutes"] },
  { id: "hip", title: "Hip Thrust", type: "weight_reps", primary_muscle_group: "glutes", secondary_muscle_groups: [] },
];

test("e1RM Epley com teto de reps e entradas inválidas", () => {
  assert.equal(e1rm(100, 30), 150); // reps cap 15 -> 100 * 1.5
  assert.ok(Math.abs(e1rm(60, 10) - 80) < 1e-9);
  assert.equal(e1rm(0, 10), null);
  assert.equal(e1rm(100, 0), null);
});

test("balanço: primário=1, secundário=0,5, warmup fora, desconhecido contado", () => {
  const workouts = [
    // 8 séries de supino em 4 semanas -> peito 2/sem, tríceps 1/sem
    workout(2, [["Barbell Bench Press", "bench", [
      [40, 8, "warmup"], [80, 6], [80, 6], [80, 6], [80, 6],
    ]]]),
    workout(9, [["Barbell Bench Press", "bench", [[80, 6], [80, 6], [80, 6], [80, 6]]]]),
    // cardio fora do balanço + exercício sem template conhecido pelo título
    workout(3, [["Running", "run", [[0, 0], [0, 0]]]]),
    workout(4, [["Mystery Machine X", "nao-existe", [[50, 10], [50, 10], [50, 10]]]]),
  ];
  const r = analyzeTraining({ workouts, templates: TEMPLATES, now: NOW, lang: "pt" });
  const chest = r.muscles.find((m) => m.key === "chest");
  const triceps = r.muscles.find((m) => m.key === "triceps");
  assert.equal(r.muscles.length, 10);
  assert.equal(chest.sets, 2);
  assert.equal(chest.name, "Peito");
  assert.equal(triceps.sets, 1);
  // 2 séries de cardio + 3 do exercício desconhecido
  assert.equal(r.meta.unknownExerciseSets, 5);
  assert.equal(r.meta.workoutCount, 4);
});

test("fallback por palavra-chave quando template ausente", () => {
  const workouts = [
    workout(1, [["Agachamento livre", null, [[100, 5], [100, 5], [100, 5], [100, 5]]]]),
  ];
  const r = analyzeTraining({ workouts, templates: [], now: NOW, lang: "en" });
  assert.equal(r.muscles.find((m) => m.key === "quadriceps").sets, 1);
  assert.equal(r.meta.unknownExerciseSets, 0);
});

test("detector prioriza pernas negligenciadas há 14+ dias", () => {
  const workouts = [];
  // Peito recente e frequente
  for (const d of [1, 3, 5, 8, 10, 12, 15, 17, 19, 22, 24, 26]) {
    workouts.push(workout(d, [["Barbell Bench Press", "bench", [[80, 6], [80, 6], [80, 6], [80, 6]]]]));
  }
  // Último leg day há 20 dias
  const legDay = [
    ["Barbell Squat", "squat", [[100, 5], [100, 5], [100, 5], [100, 5]]],
    ["Romanian Deadlift", "rdl", [[80, 8], [80, 8], [80, 8], [80, 8]]],
    ["Hip Thrust", "hip", [[90, 10], [90, 10], [90, 10], [90, 10]]],
  ];
  workouts.push(workout(20, legDay));
  workouts.push(workout(27, legDay));
  const r = analyzeTraining({ workouts, templates: TEMPLATES, now: NOW, lang: "en" });
  assert.equal(r.detector.groupKey, "quadriceps");
  assert.equal(r.detector.days, 20);
  assert.ok(r.detector.shame > 0 && r.detector.shame <= 97);
  assert.match(r.detector.headline, /20 days/);
  assert.equal(r.nextSession.items.length, 3);
  assert.match(r.nextSession.items[0][0], /Squat/);
  assert.ok(r.suspects.some((s) => s.days === 20));
});

test("platô e progresso pela tendência de e1RM", () => {
  const workouts = [];
  // Supino subindo toda semana por 12 semanas; agachamento travado.
  for (let week = 11; week >= 0; week -= 1) {
    const benchKg = 80 + (11 - week) * 2.5;
    workouts.push(workout(week * 7 + 1, [
      ["Barbell Bench Press", "bench", [[benchKg, 5], [benchKg, 5], [benchKg, 5], [benchKg, 5]]],
    ]));
    workouts.push(workout(week * 7 + 3, [
      ["Barbell Squat", "squat", [[100, 5], [100, 5], [100, 5], [100, 5]]],
    ]));
  }
  const r = analyzeTraining({ workouts, templates: TEMPLATES, now: NOW, lang: "en" });
  const bench = r.exercises.find((e) => e.name.includes("Bench"));
  const squat = r.exercises.find((e) => e.name.includes("Squat"));
  assert.equal(bench.status, "up");
  assert.ok(bench.deltaKg > 0);
  assert.equal(squat.status, "flat");
  assert.equal(squat.series.length, 12);
  assert.ok(squat.series.every((v) => v !== null));
});

test("PR aproximado: só quando supera recorde anterior por >0,5 kg", () => {
  const workouts = [
    workout(21, [["Barbell Bench Press", "bench", [[100, 5]]]]), // estreia, sem PR
    workout(14, [["Barbell Bench Press", "bench", [[100, 5]]]]), // igual, sem PR
    workout(7, [["Barbell Bench Press", "bench", [[102.5, 5]]]]), // PR
    workout(1, [["Barbell Bench Press", "bench", [[102.5, 5]]]]), // igual ao recorde
  ];
  const r = analyzeTraining({ workouts, templates: TEMPLATES, now: NOW, lang: "en" });
  assert.equal(r.periods["4w"].prs, 1);
  assert.equal(r.recap.prs, 1);
});

test("recap: heatmap 364, streak, top exercise, share", () => {
  const workouts = [
    workout(1, [["Barbell Bench Press", "bench", Array(12).fill([80, 6])]]),
    workout(2, [["Barbell Squat", "squat", [[100, 5], [100, 5]]]]),
    workout(3, [["Barbell Bench Press", "bench", [[80, 6]]]]),
  ];
  const r = analyzeTraining({ workouts, templates: TEMPLATES, now: NOW, lang: "en" });
  assert.equal(r.recap.heatmap.length, 364);
  assert.ok(r.recap.heatmap.every((v) => v >= 0 && v <= 3));
  // Dia com 12 séries = nível 2; presente na última semana (índices 357..363)
  assert.ok(r.recap.heatmap.slice(357).includes(2));
  assert.equal(r.recap.workouts, 3);
  assert.equal(r.recap.bestStreak, 3);
  assert.equal(r.recap.topExercise, "Barbell Bench Press");
  assert.equal(r.recap.topExerciseSessions, 2);
  assert.equal(r.recap.share.length, 4);
  assert.equal(r.recap.year, 2026);
});

test("histórico vazio não quebra e é honesto", () => {
  for (const lang of ["en", "pt"]) {
    const r = analyzeTraining({ workouts: [], templates: [], now: NOW, lang });
    assert.equal(r.meta.workoutCount, 0);
    assert.equal(r.periods["4w"].workouts, 0);
    assert.equal(r.muscles.length, 10);
    assert.ok(r.muscles.every((m) => m.sets === 0 && m.status === "bad"));
    assert.deepEqual(r.exercises, []);
    assert.equal(r.detector.groupKey, null);
    assert.equal(r.detector.days, null);
    assert.deepEqual(r.suspects, []);
    assert.equal(r.recap.heatmap.length, 364);
    assert.ok(r.recap.heatmap.every((v) => v === 0));
    assert.equal(r.fatigue.weeklyVolumeT.length, 12);
    assert.ok(r.insights.length >= 1);
    assert.ok(r.nextSession.items.length > 0);
  }
});

test("demo: narrativa embutida passa pela análise real", () => {
  const { workouts, templates } = buildDemoData(NOW);
  assert.ok(workouts.length > 200);
  // Determinístico
  assert.deepEqual(buildDemoData(NOW).workouts[0], workouts[0]);
  const r = analyzeTraining({ workouts, templates, now: NOW, lang: "en", mode: "demo" });
  assert.equal(r.meta.mode, "demo");
  assert.equal(r.detector.groupKey, "quadriceps");
  assert.equal(r.detector.days, 19);
  const bench = r.exercises.find((e) => e.name.includes("Bench"));
  const deadlift = r.exercises.find((e) => e.name === "Deadlift");
  const squat = r.exercises.find((e) => e.name.includes("Squat"));
  assert.equal(bench.status, "up");
  assert.equal(deadlift.status, "down");
  assert.equal(squat.status, "flat");
  assert.ok(r.insights.length <= 5);
  assert.ok(r.fatigue.readiness >= 5 && r.fatigue.readiness <= 98);
});

const ALL_TEMPLATES = [
  ...TEMPLATES,
  { id: "legpress", title: "Leg Press", type: "weight_reps", primary_muscle_group: "quadriceps", secondary_muscle_groups: ["glutes"] },
  { id: "ohp", title: "Overhead Press", type: "weight_reps", primary_muscle_group: "shoulders", secondary_muscle_groups: ["triceps"] },
  { id: "pushdown", title: "Cable Pushdown", type: "weight_reps", primary_muscle_group: "triceps", secondary_muscle_groups: [] },
  { id: "row", title: "Barbell Row", type: "weight_reps", primary_muscle_group: "upper_back", secondary_muscle_groups: ["biceps"] },
  { id: "curl", title: "Barbell Curl", type: "weight_reps", primary_muscle_group: "biceps", secondary_muscle_groups: [] },
  { id: "calf", title: "Standing Calf Raise", type: "weight_reps", primary_muscle_group: "calves", secondary_muscle_groups: [] },
  { id: "crunch", title: "Cable Crunch", type: "weight_reps", primary_muscle_group: "abdominals", secondary_muscle_groups: [] },
];
const sets4 = [[60, 8], [60, 8], [60, 8], [60, 8]];
// Todos os grupos com trabalho direto recente, exceto os passados em `skip`.
function directWork(skip = []) {
  const byGroup = {
    chest: ["Barbell Bench Press", "bench", sets4],
    back: ["Barbell Row", "row", sets4],
    shoulders: ["Overhead Press", "ohp", sets4],
    biceps: ["Barbell Curl", "curl", sets4],
    triceps: ["Cable Pushdown", "pushdown", sets4],
    quadriceps: ["Barbell Squat", "squat", sets4],
    hamstrings: ["Romanian Deadlift", "rdl", sets4],
    glutes: ["Hip Thrust", "hip", sets4],
    calves: ["Standing Calf Raise", "calf", sets4],
    abs: ["Cable Crunch", "crunch", sets4],
  };
  return Object.entries(byGroup)
    .filter(([group]) => !skip.includes(group))
    .map(([, ex]) => ex);
}

test("detector: glúteos conta em leg day multiarticular sem isolado", () => {
  const workouts = [
    workout(30, directWork()), // base antiga, todos os grupos
    workout(1, directWork(["glutes", "quadriceps", "hamstrings"])),
    // Leg day há 2 dias: agachamento 4 + leg press 3, glúteos só secundário
    // (7 séries secundárias -> 0,75 × 7 = 5,25 >= 4).
    workout(2, [
      ["Barbell Squat", "squat", sets4],
      ["Leg Press", "legpress", [[150, 10], [150, 10], [150, 10]]],
      ["Romanian Deadlift", "rdl", sets4],
    ]),
  ];
  const r = analyzeTraining({ workouts, templates: ALL_TEMPLATES, now: NOW, lang: "pt" });
  assert.ok(!r.suspects.some((s) => s.group === "Glúteos"));
  assert.notEqual(r.detector.groupKey, "glutes");
  assert.ok(r.detector.days <= 2);
});

test("detector: tríceps conta em treino de empurrar com dois multiarticulares", () => {
  const workouts = [
    workout(30, directWork()),
    workout(1, directWork(["triceps", "chest", "shoulders"])),
    // Empurrar há 2 dias: supino 4 + desenvolvimento 4, tríceps secundário
    // nos dois (8 séries -> 0,75 × 8 = 6 >= 4), sem isolado de tríceps.
    workout(2, [
      ["Barbell Bench Press", "bench", sets4],
      ["Overhead Press", "ohp", sets4],
    ]),
  ];
  const r = analyzeTraining({ workouts, templates: ALL_TEMPLATES, now: NOW, lang: "pt" });
  assert.ok(!r.suspects.some((s) => s.group === "Tríceps"));
  assert.notEqual(r.detector.groupKey, "triceps");
});

test("detector: um único exercício como secundário não basta", () => {
  const workouts = [
    workout(20, directWork()), // última sessão real de tríceps há 20 dias
    workout(1, directWork(["triceps", "chest"])),
    // Só supino há 1 dia: tríceps secundário em 4 séries -> 0,75 × 4 = 3 < 4.
    workout(1, [["Barbell Bench Press", "bench", sets4]]),
  ];
  const r = analyzeTraining({ workouts, templates: ALL_TEMPLATES, now: NOW, lang: "pt" });
  assert.equal(r.detector.groupKey, "triceps");
  assert.equal(r.detector.days, 20);
  assert.ok(r.suspects.some((s) => s.group === "Tríceps" && s.days === 20));
  assert.match(r.detector.headline, /Tríceps sem treino de verdade há 20 dias/);
});

test("fallback: agachamento por título credita glúteos; extensora, não", () => {
  const squat = analyzeTraining({
    workouts: [workout(1, [["Agachamento livre", null, [...sets4, [100, 5], [100, 5]]]])],
    templates: [], now: NOW, lang: "pt",
  });
  assert.equal(squat.muscles.find((m) => m.key === "quadriceps").sets, 1.5);
  // 6 séries × 0,5 (secundário) / 4 semanas = 0,75 -> 0,8
  assert.equal(squat.muscles.find((m) => m.key === "glutes").sets, 0.8);
  assert.ok(squat.muscles.find((m) => m.key === "hamstrings").sets > 0);

  const extension = analyzeTraining({
    workouts: [workout(1, [["Leg Extension", null, sets4]])],
    templates: [], now: NOW, lang: "pt",
  });
  assert.equal(extension.muscles.find((m) => m.key === "quadriceps").sets, 1);
  assert.equal(extension.muscles.find((m) => m.key === "glutes").sets, 0);

  const bench = analyzeTraining({
    workouts: [workout(1, [["Supino reto", null, sets4]])],
    templates: [], now: NOW, lang: "pt",
  });
  assert.ok(bench.muscles.find((m) => m.key === "triceps").sets > 0);
  assert.ok(bench.muscles.find((m) => m.key === "shoulders").sets > 0);
});

test("points: sessões reais de 84 dias, cronológicas, com e1RM", () => {
  // Exercício esparso tipo o print: a cada ~3 semanas, mais uma sessão
  // antiga fora da janela e uma sem carga (não vira ponto).
  const workouts = [
    workout(100, [["Cadeira Flexora (Máquina)", "rdl", [[70, 8]]]]),
    workout(63, [["Cadeira Flexora (Máquina)", "rdl", [[80, 5]]]]),
    workout(42, [["Cadeira Flexora (Máquina)", "rdl", [[82.5, 5]]]]),
    workout(21, [["Cadeira Flexora (Máquina)", "rdl", [[85, 5]]]]),
    workout(2, [["Cadeira Flexora (Máquina)", "rdl", [[87.5, 5]]]]),
    workout(1, [["Cadeira Flexora (Máquina)", "rdl", [[0, 0]]]]),
  ];
  const r = analyzeTraining({ workouts, templates: TEMPLATES, now: NOW, lang: "pt" });
  const ex = r.exercises.find((e) => e.name.includes("Flexora"));
  assert.ok(ex);
  assert.equal(ex.points.length, 4);
  // Cronológico: daysAgo decrescente, todos dentro de 84 dias.
  const ages = ex.points.map((p) => p.daysAgo);
  assert.deepEqual(ages, [...ages].sort((a, b) => b - a));
  assert.ok(ages.every((d) => d >= 0 && d < 84));
  // e1RM Epley arredondado: 80x5 -> 93,3; 87,5x5 -> 102,1.
  assert.equal(ex.points[0].e1rm, 93.3);
  assert.equal(ex.points[3].e1rm, 102.1);
  // Série semanal e tendência continuam existindo.
  assert.equal(ex.series.length, 12);
  assert.ok(ex.series.some((v) => v === null));
});

test("seleção de exercícios prefere os vivos nos últimos 84 dias", () => {
  const workouts = [];
  // Histórico enorme, mas morto: 30 sessões antigas + 1 recente.
  for (let i = 0; i < 30; i += 1) {
    workouts.push(workout(100 + i * 7, [["Exercício Morto", "bench", [[80, 5]]]]));
  }
  workouts.push(workout(5, [["Exercício Morto", "bench", [[80, 5]]]]));
  // Três exercícios vivos, um deles esparso (a cada 3 semanas = 4 pontos).
  for (const d of [70, 56, 42, 28, 14, 2]) {
    workouts.push(workout(d, [["Vivo Semanal", "squat", [[100, 5]]]]));
  }
  for (const d of [63, 42, 21, 3]) {
    workouts.push(workout(d, [["Vivo Esparso", "rdl", [[80, 5]]]]));
  }
  for (const d of [50, 35, 20, 6]) {
    workouts.push(workout(d, [["Vivo Quinzenal", "hip", [[90, 8]]]]));
  }
  const r = analyzeTraining({ workouts, templates: TEMPLATES, now: NOW, lang: "pt" });
  const names = r.exercises.map((e) => e.name);
  assert.equal(names.length, 3);
  assert.ok(!names.includes("Exercício Morto"), `mortos fora: ${names}`);
  assert.ok(names.includes("Vivo Esparso"));
  assert.ok(r.exercises.every((e) => e.points.length >= 3));
});
