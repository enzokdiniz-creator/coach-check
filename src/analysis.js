// Coach Check — análise pura de treinos (sem rede, sem I/O).
//
// analyzeTraining({ workouts, templates, now, lang, mode, username, truncated })
//   workouts/templates: formato bruto da API Hevy (v1).
//   now: Date (ou timestamp/ISO) de referência. lang: "en" (padrão) | "pt".
//   mode/username/truncated: opcionais, só alimentam `meta` (o Worker passa).
//
// Convenções:
// - Datas/dias são calculados em UTC para o resultado ser determinístico.
// - Séries de aquecimento (type "warmup") são excluídas de tudo.
// - Balanço muscular: músculo primário = 1 série, secundário = 0,5.
// - Detector/suspeitos: sessão "de verdade" = séries diretas (primário)
//   + 0,75 × séries secundárias >= 4 no mesmo treino. Assim, trabalho
//   multiarticular conta (6+ séries como secundário), mas um único
//   exercício de 4 séries como secundário ainda não basta.
// - e1RM por Epley: peso * (1 + reps/30), reps com teto de 15.
// - PR é aproximado: melhor e1RM da sessão supera o recorde anterior do
//   exercício por mais de 0,5 kg (a primeira sessão nunca conta como PR).
// - heatmap do recap: 364 níveis (0–3), 52 semanas × 7 dias, semana a
//   semana da mais antiga para a atual; dentro da semana, dia 0 = segunda,
//   ..., dia 6 = domingo (UTC). A última semana é a semana corrente
//   (dias futuros ficam 0). Nível pela quantidade de séries no dia:
//   0 = sem treino, 1 = 1–9, 2 = 10–19, 3 = 20+.

const DAY_MS = 86400000;

// Os 10 grupos do balanço, com alvo de séries/semana (referência prática).
export const MUSCLE_GROUPS = [
  { key: "chest", target: 12 },
  { key: "back", target: 12 },
  { key: "shoulders", target: 10 },
  { key: "biceps", target: 8 },
  { key: "triceps", target: 8 },
  { key: "quadriceps", target: 10 },
  { key: "hamstrings", target: 8 },
  { key: "glutes", target: 8 },
  { key: "calves", target: 6 },
  { key: "abs", target: 6 },
];
const GROUP_KEYS = MUSCLE_GROUPS.map((g) => g.key);
const LEG_GROUPS = ["quadriceps", "hamstrings", "glutes"];

// Muscle groups da Hevy -> 10 grupos do Coach Check.
// forearms/neck/cardio/full_body/other ficam fora do balanço (null).
const HEVY_TO_GROUP = {
  chest: "chest",
  lats: "back",
  upper_back: "back",
  traps: "back",
  lower_back: "back",
  shoulders: "shoulders",
  biceps: "biceps",
  triceps: "triceps",
  quadriceps: "quadriceps",
  hamstrings: "hamstrings",
  glutes: "glutes",
  abductors: "glutes",
  adductors: "glutes",
  calves: "calves",
  abdominals: "abs",
  forearms: null,
  neck: null,
  cardio: null,
  full_body: null,
  other: null,
};

// Fallback por palavras-chave no título quando o template está ausente ou
// sem grupo mapeável. Ordem importa (ex.: "leg curl" antes de "curl").
// Cada regra: [grupo primário, palavras-chave, grupos secundários óbvios].
// Multiarticulares creditam os secundários (detector e balanço); isolados
// ficam só com o primário. A ordem protege os isolados e os casos em que
// o nome contém o de outro exercício ("leg extension" != agachamento,
// "tricep kickback" != glúteo no cabo, "supino fechado" é tríceps).
const KEYWORD_RULES = [
  ["calves", ["calf", "panturrilha"], []],
  ["triceps", ["tricep kickback", "kickback de tríceps", "kickback de triceps", "overhead extension", "tríceps francês", "triceps frances"], []],
  ["triceps", ["close-grip", "close grip", "supino fechado", "dip", "mergulho", "paralelas"], ["chest", "shoulders"]],
  ["hamstrings", ["leg curl", "mesa flexora", "cadeira flexora"], ["calves"]],
  ["hamstrings", ["romanian", "stiff", "nordic", "good morning", "deadlift", "levantamento terra", "terra"], ["glutes", "back"]],
  ["glutes", ["hip thrust", "glute", "kickback", "abductor", "adductor", "elevação pélvica", "elevacao pelvica"], ["hamstrings"]],
  ["quadriceps", ["leg extension", "extensora"], []],
  ["quadriceps", ["squat", "leg press", "lunge", "hack", "agachamento", "afundo", "búlgaro", "bulgaro"], ["glutes", "hamstrings"]],
  ["abs", ["crunch", "plank", "abdominal", "sit up", "sit-up", "leg raise", "prancha"], []],
  ["triceps", ["tricep", "pushdown", "skull", "testa"], []],
  ["biceps", ["bicep", "curl", "rosca"], []],
  ["shoulders", ["overhead press", "military", "desenvolvimento"], ["triceps"]],
  ["shoulders", ["shoulder", "lateral raise", "deltoid", "elevação lateral", "elevacao lateral"], []],
  ["back", ["row", "pulldown", "pull up", "pull-up", "chin up", "chin-up", "lat ", "remada", "puxada", "barra fixa"], ["biceps"]],
  ["chest", ["bench", "supino"], ["triceps", "shoulders"]],
  ["chest", ["chest", "fly", "pec", "crucifixo", "crossover"], []],
];

const STRINGS = {
  en: {
    groupNames: {
      chest: "Chest", back: "Back", shoulders: "Shoulders", biceps: "Biceps",
      triceps: "Triceps", quadriceps: "Quadriceps", hamstrings: "Hamstrings",
      glutes: "Glutes", calves: "Calves", abs: "Abs",
    },
    periodLabels: { "4w": "Last 4 weeks", "12w": "Last 12 weeks", year: "Last year" },
    weekdays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
    statusLabel: { up: "Progressing", flat: "Plateau", down: "Declining" },
    suggest: {
      up: "Keep adding small jumps while reps stay clean.",
      flat: "Stuck? Add a set, change the rep range, or deload for a week.",
      down: "Load is sliding — check sleep, food and accumulated fatigue.",
    },
    fatigueLabel: [
      [85, "Fresh — send it"],
      [70, "Good to train hard"],
      [55, "Train, but don't get fancy"],
      [40, "Fatigue is piling up"],
      [0, "Deload territory"],
    ],
    noDataLabel: "Not enough data yet",
    signals: {
      volume7: "Volume, last 7 days",
      vsAverage: (pct) => `${pct >= 0 ? "+" : ""}${pct}% vs your average`,
      noBaseline: "no baseline yet",
      consecutive: "Days in a row training",
      rpe: "Avg RPE (14 days)",
      noRpe: "not logged",
      workouts7: "Workouts, last 7 days",
      lastDeload: "Last deload week",
      deloadNone: "none detected in 12 weeks",
      deloadWeeksAgo: (n) => (n === 0 ? "this week" : n === 1 ? "1 week ago" : `${n} weeks ago`),
      days: (n) => (n === 1 ? "1 day" : `${n} days`),
    },
    detector: {
      neverHeadline: (g) => `${g}: never trained. Bold strategy.`,
      headline: (g, d) => `${g}: no real session in ${d} days`,
      roast: {
        mild: (g) => `${g} is patiently waiting. A light session fixes this.`,
        medium: (g) => `Your ${g.toLowerCase()} filed a missing-person report.`,
        severe: (g) => `${g} is basically a rumor at this point. The rescue session below is non-negotiable.`,
        never: (g) => `Zero sessions on record. ${g} deserves a first date.`,
      },
      emptyHeadline: "No workouts yet — nothing to roast",
      emptyRoast: "Log a few sessions in Hevy and the coach will have opinions.",
    },
    suspectNote: {
      never: "never shows up in your log",
      severe: "officially neglected",
      medium: "starting to feel forgotten",
      mild: "could use some attention",
    },
    when: {
      never: "never",
      today: "today",
      yesterday: "yesterday",
      daysAgo: (n) => `${n} days ago`,
    },
    nextSession: {
      title: (g) => `${g} rescue session`,
      subtitle: (d) => (d == null ? "First session on record — start light" : `Last trained ${d} days ago — ease back in`),
      emptyTitle: "Your first session",
      emptySubtitle: "Nothing logged yet — start with the basics",
      why: {
        main: "Main lift for the neglected group",
        secondary: "Direct volume without frying you",
        finisher: "Finisher — chase the pump, not ego",
        suggested: (kg) => `~${kg} kg based on your history`,
      },
    },
    recap: {
      headline: (n) => (n === 0 ? "A blank page — for now" : `${n} workouts. The log doesn't lie.`),
      shareLabels: ["workouts", "tonnes moved", "hours training", "PRs"],
      noTop: "—",
    },
    insights: {
      empty: {
        tag: "Getting started", title: "Not enough data yet",
        body: "Log a few workouts in Hevy and this page fills up with <b>balance, plateaus and fatigue</b> reads.",
        action: "Train, log it, come back in a week.",
      },
      neglected: (g, d) => ({
        tag: "Neglected", title: `${g} is ${d} days overdue`,
        body: `Your last real <b>${g.toLowerCase()}</b> session was <b>${d} days ago</b>. Everything else is getting fed; this isn't.`,
        action: "Run the rescue session below this week.",
      }),
      chestLegs: (ratio) => ({
        tag: "Balance", title: "Chest is eating leg day's lunch",
        body: `You're averaging <b>${ratio}×</b> more chest sets than leg sets per week. Mirrors notice. So do stairs.`,
        action: "Swap one chest session for legs until the ratio is under 1.5×.",
      }),
      plateau: (name) => ({
        tag: "Plateau", title: `${name} is stuck`,
        body: `Estimated 1RM on <b>${name}</b> hasn't moved in ~8 weeks. Same stimulus, same result.`,
        action: "Add a set, shift the rep range, or deload and rebuild.",
      }),
      declining: (name) => ({
        tag: "Heads up", title: `${name} is sliding`,
        body: `Estimated 1RM on <b>${name}</b> is trending down. That's usually fatigue, sleep or food — rarely effort.`,
        action: "Check recovery before adding more work.",
      }),
      progressing: (name, kg) => ({
        tag: "Progress", title: `${name} is climbing`,
        body: `Estimated 1RM up about <b>${kg} kg</b> over the last ~8 weeks. Whatever you're doing, keep doing it.`,
        action: "Keep the small weekly jumps coming.",
      }),
      fatigue: (r) => ({
        tag: "Fatigue", title: "Recovery is losing the argument",
        body: `Readiness is at <b>${r}/100</b>. Volume and RPE say you're accumulating fatigue faster than you're clearing it.`,
        action: "Take a deload week at ~60% volume.",
      }),
      fresh: (r) => ({
        tag: "Recovery", title: "You're fresh — use it",
        body: `Readiness is <b>${r}/100</b>. This is the week to push the main lifts a little.`,
        action: "Add a small jump to your top sets.",
      }),
      pushPull: (ratio, heavier) => ({
        tag: "Balance", title: heavier === "push" ? "Push is outrunning pull" : "Pull is outrunning push",
        body: `Push:pull sets sit at <b>${ratio}:1</b> over the last 4 weeks. Shoulders prefer something closer to even.`,
        action: heavier === "push" ? "Add a row or pulldown variation." : "Add a press variation.",
      }),
      consistent: (n) => ({
        tag: "Consistency", title: "Showing up like clockwork",
        body: `Averaging <b>${n} workouts/week</b> over the last 4 weeks. Consistency is the whole game.`,
        action: "Protect the routine; progress follows.",
      }),
      inconsistent: (n) => ({
        tag: "Consistency", title: "The routine is wobbling",
        body: `Only <b>${n} workouts/week</b> over the last 4 weeks. Hard to progress what rarely happens.`,
        action: "Book 3 fixed sessions this week, even short ones.",
      }),
      weakGroup: (g, sets, target) => ({
        tag: "Balance", title: `${g} is underfed`,
        body: `<b>${sets} sets/week</b> for ${g.toLowerCase()} against a ~${target} target. That's maintenance at best.`,
        action: `Add 2–3 direct ${g.toLowerCase()} sets per week.`,
      }),
    },
  },
  pt: {
    groupNames: {
      chest: "Peito", back: "Costas", shoulders: "Ombros", biceps: "Bíceps",
      triceps: "Tríceps", quadriceps: "Quadríceps", hamstrings: "Posteriores",
      glutes: "Glúteos", calves: "Panturrilhas", abs: "Abdômen",
    },
    periodLabels: { "4w": "Últimas 4 semanas", "12w": "Últimas 12 semanas", year: "Último ano" },
    weekdays: ["segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado", "domingo"],
    statusLabel: { up: "Progredindo", flat: "Platô", down: "Em queda" },
    suggest: {
      up: "Continue com aumentos pequenos enquanto as repetições saírem limpas.",
      flat: "Travou? Adicione uma série, mude a faixa de reps ou faça uma semana de deload.",
      down: "A carga está caindo — revise sono, comida e fadiga acumulada.",
    },
    fatigueLabel: [
      [85, "Descansado — pode mandar ver"],
      [70, "Pronto pra treinar pesado"],
      [55, "Treine, mas sem inventar moda"],
      [40, "A fadiga está acumulando"],
      [0, "Território de deload"],
    ],
    noDataLabel: "Dados insuficientes ainda",
    signals: {
      volume7: "Volume, últimos 7 dias",
      vsAverage: (pct) => `${pct >= 0 ? "+" : ""}${pct}% vs sua média`,
      noBaseline: "sem base de comparação ainda",
      consecutive: "Dias seguidos treinando",
      rpe: "RPE médio (14 dias)",
      noRpe: "não registrado",
      workouts7: "Treinos, últimos 7 dias",
      lastDeload: "Última semana de deload",
      deloadNone: "nenhuma detectada em 12 semanas",
      deloadWeeksAgo: (n) => (n === 0 ? "esta semana" : n === 1 ? "há 1 semana" : `há ${n} semanas`),
      days: (n) => (n === 1 ? "1 dia" : `${n} dias`),
    },
    detector: {
      neverHeadline: (g) => `${g}: nenhum treino registrado. Estratégia ousada.`,
      headline: (g, d) => `${g} sem treino de verdade há ${d} dias`,
      roast: {
        mild: (g) => `O grupo de ${g.toLowerCase()} está esperando pacientemente. Uma sessão leve resolve.`,
        medium: (g) => `Seu grupo de ${g.toLowerCase()} registrou boletim de desaparecimento.`,
        severe: (g) => `O grupo de ${g.toLowerCase()} virou praticamente um boato. A sessão de resgate abaixo não é negociável.`,
        never: (g) => `Nenhuma sessão registrada. O grupo de ${g.toLowerCase()} merece um primeiro encontro.`,
      },
      emptyHeadline: "Nenhum treino ainda — nada pra zoar",
      emptyRoast: "Registre algumas sessões no Hevy e o coach vai ter opiniões.",
    },
    suspectNote: {
      never: "nunca aparece no seu registro",
      severe: "oficialmente negligenciado",
      medium: "começando a se sentir esquecido",
      mild: "merece um pouco de atenção",
    },
    when: {
      never: "nunca",
      today: "hoje",
      yesterday: "ontem",
      daysAgo: (n) => `há ${n} dias`,
    },
    nextSession: {
      title: (g) => `Sessão de resgate: ${g}`,
      subtitle: (d) => (d == null ? "Primeira sessão registrada — comece leve" : `Último treino há ${d} dias — volte com calma`),
      emptyTitle: "Sua primeira sessão",
      emptySubtitle: "Nada registrado ainda — comece pelo básico",
      why: {
        main: "Exercício principal do grupo negligenciado",
        secondary: "Volume direto sem te fritar",
        finisher: "Finalizador — busque o pump, não o ego",
        suggested: (kg) => `~${kg} kg pelo seu histórico`,
      },
    },
    recap: {
      headline: (n) => (n === 0 ? "Uma página em branco — por enquanto" : `${n} treinos. O registro não mente.`),
      shareLabels: ["treinos", "toneladas movidas", "horas de treino", "PRs"],
      noTop: "—",
    },
    insights: {
      empty: {
        tag: "Começando", title: "Dados insuficientes ainda",
        body: "Registre alguns treinos no Hevy e esta página se enche de leituras de <b>equilíbrio, platôs e fadiga</b>.",
        action: "Treine, registre e volte em uma semana.",
      },
      neglected: (g, d) => ({
        tag: "Negligenciado", title: `${g}: ${d} dias de atraso`,
        body: `Sua última sessão de verdade de <b>${g.toLowerCase()}</b> foi <b>há ${d} dias</b>. Todo o resto está sendo alimentado; esse grupo, não.`,
        action: "Faça a sessão de resgate abaixo esta semana.",
      }),
      chestLegs: (ratio) => ({
        tag: "Equilíbrio", title: "O peito está comendo o almoço do leg day",
        body: `Você faz em média <b>${ratio}×</b> mais séries de peito do que de pernas por semana. O espelho percebe. A escada também.`,
        action: "Troque uma sessão de peito por pernas até a razão ficar abaixo de 1,5×.",
      }),
      plateau: (name) => ({
        tag: "Platô", title: `${name} travou`,
        body: `O 1RM estimado no <b>${name}</b> não se move há ~8 semanas. Mesmo estímulo, mesmo resultado.`,
        action: "Adicione uma série, mude a faixa de reps ou faça deload e reconstrua.",
      }),
      declining: (name) => ({
        tag: "Atenção", title: `${name} está caindo`,
        body: `O 1RM estimado no <b>${name}</b> está em tendência de queda. Geralmente é fadiga, sono ou comida — raramente esforço.`,
        action: "Revise a recuperação antes de adicionar mais trabalho.",
      }),
      progressing: (name, kg) => ({
        tag: "Progresso", title: `${name} está subindo`,
        body: `1RM estimado subiu cerca de <b>${kg} kg</b> nas últimas ~8 semanas. Continue fazendo o que está fazendo.`,
        action: "Mantenha os aumentos semanais pequenos.",
      }),
      fatigue: (r) => ({
        tag: "Fadiga", title: "A recuperação está perdendo a discussão",
        body: `Prontidão em <b>${r}/100</b>. Volume e RPE indicam que você acumula fadiga mais rápido do que elimina.`,
        action: "Faça uma semana de deload com ~60% do volume.",
      }),
      fresh: (r) => ({
        tag: "Recuperação", title: "Você está descansado — aproveite",
        body: `Prontidão em <b>${r}/100</b>. Esta é a semana de forçar um pouco os exercícios principais.`,
        action: "Adicione um aumento pequeno nas séries principais.",
      }),
      pushPull: (ratio, heavier) => ({
        tag: "Equilíbrio", title: heavier === "push" ? "Empurrar está ganhando de puxar" : "Puxar está ganhando de empurrar",
        body: `Séries de empurrar:puxar estão em <b>${ratio}:1</b> nas últimas 4 semanas. Os ombros preferem algo mais equilibrado.`,
        action: heavier === "push" ? "Adicione uma remada ou puxada." : "Adicione uma variação de supino/desenvolvimento.",
      }),
      consistent: (n) => ({
        tag: "Consistência", title: "Aparecendo como um relógio",
        body: `Média de <b>${n} treinos/semana</b> nas últimas 4 semanas. Consistência é o jogo inteiro.`,
        action: "Proteja a rotina; o progresso vem atrás.",
      }),
      inconsistent: (n) => ({
        tag: "Consistência", title: "A rotina está balançando",
        body: `Só <b>${n} treinos/semana</b> nas últimas 4 semanas. Difícil progredir no que quase não acontece.`,
        action: "Marque 3 sessões fixas nesta semana, mesmo que curtas.",
      }),
      weakGroup: (g, sets, target) => ({
        tag: "Equilíbrio", title: `${g}: volume abaixo do alvo`,
        body: `<b>${sets} séries/semana</b> para ${g.toLowerCase()} contra uma meta de ~${target}. Isso é manutenção, no máximo.`,
        action: `Adicione 2–3 séries diretas de ${g.toLowerCase()} por semana.`,
      }),
    },
  },
};

// Sessões de resgate por grupo: [nome en, nome pt, detalhe, palavras-chave p/ achar carga no histórico]
const RESCUE_TEMPLATES = {
  chest: [
    ["Barbell Bench Press", "Supino reto com barra", "4 × 6–8", ["bench", "supino"]],
    ["Incline Dumbbell Press", "Supino inclinado com halteres", "3 × 8–10", ["incline", "inclinado"]],
    ["Cable Fly", "Crucifixo no cabo", "3 × 12–15", ["fly", "crucifixo"]],
  ],
  back: [
    ["Barbell Row", "Remada curvada com barra", "4 × 6–8", ["row", "remada"]],
    ["Lat Pulldown", "Puxada alta", "3 × 8–12", ["pulldown", "puxada"]],
    ["Seated Cable Row", "Remada sentada no cabo", "3 × 10–12", ["seated", "sentada"]],
  ],
  shoulders: [
    ["Overhead Press", "Desenvolvimento com barra", "4 × 6–8", ["overhead", "desenvolvimento"]],
    ["Lateral Raise", "Elevação lateral", "4 × 12–15", ["lateral"]],
    ["Rear Delt Fly", "Crucifixo inverso", "3 × 12–15", ["rear delt", "inverso"]],
  ],
  biceps: [
    ["Barbell Curl", "Rosca direta com barra", "3 × 8–10", ["curl", "rosca"]],
    ["Incline Dumbbell Curl", "Rosca inclinada com halteres", "3 × 10–12", ["incline curl", "rosca inclinada"]],
    ["Hammer Curl", "Rosca martelo", "2 × 12–15", ["hammer", "martelo"]],
  ],
  triceps: [
    ["Close-Grip Bench Press", "Supino fechado", "3 × 6–8", ["close", "fechado"]],
    ["Cable Pushdown", "Tríceps no cabo", "3 × 10–12", ["pushdown"]],
    ["Overhead Extension", "Tríceps francês", "2 × 12–15", ["overhead cable", "francês"]],
  ],
  quadriceps: [
    ["Barbell Squat", "Agachamento com barra", "4 × 5–8", ["squat", "agachamento"]],
    ["Leg Press", "Leg press", "3 × 8–12", ["leg press"]],
    ["Leg Extension", "Cadeira extensora", "3 × 12–15", ["leg extension", "extensora"]],
  ],
  hamstrings: [
    ["Romanian Deadlift", "Levantamento terra romeno", "4 × 6–8", ["romanian", "romeno"]],
    ["Lying Leg Curl", "Mesa flexora", "3 × 10–12", ["leg curl", "flexora"]],
    ["Seated Leg Curl", "Cadeira flexora", "2 × 12–15", ["seated leg curl", "cadeira flexora"]],
  ],
  glutes: [
    ["Hip Thrust", "Elevação pélvica", "4 × 6–10", ["hip thrust", "pélvica"]],
    ["Bulgarian Split Squat", "Agachamento búlgaro", "3 × 8–10 / lado", ["bulgarian", "búlgaro"]],
    ["Cable Kickback", "Glúteo no cabo", "3 × 12–15 / lado", ["kickback", "glúteo"]],
  ],
  calves: [
    ["Standing Calf Raise", "Panturrilha em pé", "4 × 8–12", ["calf", "panturrilha"]],
    ["Seated Calf Raise", "Panturrilha sentada", "3 × 12–15", ["seated calf", "sentada"]],
    ["Leg Press Calf Raise", "Panturrilha no leg press", "2 × 15–20", ["calf", "panturrilha"]],
  ],
  abs: [
    ["Cable Crunch", "Abdominal no cabo", "3 × 10–15", ["crunch", "abdominal"]],
    ["Hanging Leg Raise", "Elevação de pernas suspenso", "3 × 8–12", ["leg raise"]],
    ["Plank", "Prancha", "3 × 45–60s", ["plank", "prancha"]],
  ],
};

function round1(n) {
  return Math.round(n * 10) / 10;
}

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

function toTime(value) {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : t;
}

// Início do dia (UTC) de um timestamp.
function dayStart(ts) {
  const d = new Date(ts);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

// Segunda-feira (UTC) da semana de um timestamp.
function mondayOf(ts) {
  const start = dayStart(ts);
  const dow = new Date(start).getUTCDay(); // 0=domingo
  const offset = (dow + 6) % 7; // dias desde segunda
  return start - offset * DAY_MS;
}

function keywordRule(title) {
  const t = ` ${String(title || "").toLowerCase()} `;
  for (const [group, words, secondaries] of KEYWORD_RULES) {
    if (words.some((w) => t.includes(w))) return { group, secondaries };
  }
  return null;
}

// Grupos ponderados de um exercício: [{group, weight}] ou [] se sem grupo.
function exerciseGroups(exercise, templateById) {
  const template = exercise.exercise_template_id
    ? templateById.get(exercise.exercise_template_id)
    : null;
  if (template) {
    const out = [];
    const seen = new Set();
    const primary = HEVY_TO_GROUP[template.primary_muscle_group];
    if (primary) {
      out.push({ group: primary, weight: 1 });
      seen.add(primary);
    }
    for (const sec of template.secondary_muscle_groups || []) {
      const g = HEVY_TO_GROUP[sec];
      if (g && !seen.has(g)) {
        out.push({ group: g, weight: 0.5 });
        seen.add(g);
      }
    }
    if (out.length > 0) return out;
    // Template conhecido mas fora do balanço (cardio, antebraço...):
    // tenta o título antes de desistir.
  }
  const rule = keywordRule(exercise.title || (template && template.title));
  if (!rule) return [];
  return [
    { group: rule.group, weight: 1 },
    ...rule.secondaries
      .filter((g) => g !== rule.group)
      .map((group) => ({ group, weight: 0.5 })),
  ];
}

export function e1rm(weightKg, reps) {
  if (!(weightKg > 0) || !(reps > 0)) return null;
  return weightKg * (1 + Math.min(reps, 15) / 30);
}

export function analyzeTraining(input = {}) {
  const {
    workouts: rawWorkouts = [],
    templates: rawTemplates = [],
    now: nowInput,
    lang: langInput,
    mode = "live",
    username = null,
    truncated = false,
  } = input;
  const lang = langInput === "pt" ? "pt" : "en";
  const S = STRINGS[lang];
  const nowTs = toTime(nowInput) ?? Date.now();
  const now = new Date(nowTs);

  const templateById = new Map();
  for (const t of rawTemplates || []) {
    if (t && t.id) templateById.set(t.id, t);
  }

  // ---- Normaliza treinos (cronológico), séries sem aquecimento ----
  let unknownExerciseSets = 0;
  const workouts = [];
  for (const w of rawWorkouts || []) {
    if (!w) continue;
    const start = toTime(w.start_time);
    if (start == null || start > nowTs + DAY_MS) continue;
    const end = toTime(w.end_time);
    const parsed = {
      id: w.id || null,
      title: w.title || "",
      start,
      end: end != null && end > start ? end : null,
      volumeKg: 0,
      setCount: 0,
      groupSets: {}, // grupo -> séries ponderadas (balanço: primário 1, secundário 0,5)
      groupDirectSets: {}, // grupo -> séries como primário neste treino
      groupSecondarySets: {}, // grupo -> séries como secundário neste treino
      rpes: [],
      exercises: [], // {key, name, bestE1rm, topWeight}
    };
    for (const ex of w.exercises || []) {
      const groups = exerciseGroups(ex, templateById);
      let bestE1rm = null;
      let topWeight = null;
      let workSets = 0;
      for (const set of ex.sets || []) {
        if (!set || set.type === "warmup") continue;
        workSets += 1;
        parsed.setCount += 1;
        const weight = Number(set.weight_kg) || 0;
        const reps = Number(set.reps) || 0;
        if (weight > 0 && reps > 0) parsed.volumeKg += weight * reps;
        const est = e1rm(weight, reps);
        if (est != null && (bestE1rm == null || est > bestE1rm)) bestE1rm = est;
        if (weight > 0 && (topWeight == null || weight > topWeight)) topWeight = weight;
        if (Number(set.rpe) > 0) parsed.rpes.push(Number(set.rpe));
      }
      if (workSets === 0) continue;
      if (groups.length === 0) {
        unknownExerciseSets += workSets;
      } else {
        for (const { group, weight } of groups) {
          parsed.groupSets[group] = (parsed.groupSets[group] || 0) + workSets * weight;
          const bucket = weight >= 1 ? parsed.groupDirectSets : parsed.groupSecondarySets;
          bucket[group] = (bucket[group] || 0) + workSets;
        }
      }
      parsed.exercises.push({
        key: ex.exercise_template_id || `title:${String(ex.title || "").toLowerCase().trim()}`,
        name: ex.title || (templateById.get(ex.exercise_template_id) || {}).title || "Exercise",
        bestE1rm,
        topWeight,
      });
    }
    workouts.push(parsed);
  }
  workouts.sort((a, b) => a.start - b.start);
  const hasData = workouts.length > 0;

  // ---- PRs aproximados por exercício (cronológico) ----
  const prEvents = []; // timestamps
  {
    const bestByExercise = new Map();
    for (const w of workouts) {
      for (const ex of w.exercises) {
        if (ex.bestE1rm == null) continue;
        const prev = bestByExercise.get(ex.key);
        if (prev != null && ex.bestE1rm > prev + 0.5) prEvents.push(w.start);
        if (prev == null || ex.bestE1rm > prev) bestByExercise.set(ex.key, ex.bestE1rm);
      }
    }
  }

  const inWindow = (ts, from, to) => ts >= from && ts < to;

  function periodStats(from, to) {
    const list = workouts.filter((w) => inWindow(w.start, from, to));
    const volumeKg = list.reduce((sum, w) => sum + w.volumeKg, 0);
    // Maior sequência de dias consecutivos com treino (UTC).
    const days = [...new Set(list.map((w) => dayStart(w.start)))].sort((a, b) => a - b);
    let streak = 0;
    let run = 0;
    let prevDay = null;
    for (const d of days) {
      run = prevDay != null && d - prevDay === DAY_MS ? run + 1 : 1;
      streak = Math.max(streak, run);
      prevDay = d;
    }
    return {
      workouts: list.length,
      volumeT: round1(volumeKg / 1000),
      streak,
      prs: prEvents.filter((ts) => inWindow(ts, from, to)).length,
    };
  }

  function buildPeriod(days, labelKey) {
    const from = nowTs - days * DAY_MS;
    const cur = periodStats(from, nowTs + 1);
    const prev = periodStats(from - days * DAY_MS, from);
    return {
      label: S.periodLabels[labelKey],
      workouts: cur.workouts,
      volumeT: cur.volumeT,
      streak: cur.streak,
      prs: cur.prs,
      dWorkouts: cur.workouts - prev.workouts,
      dVolume: round1(cur.volumeT - prev.volumeT),
      dStreak: cur.streak - prev.streak,
      dPrs: cur.prs - prev.prs,
    };
  }

  const periods = {
    "4w": buildPeriod(28, "4w"),
    "12w": buildPeriod(84, "12w"),
    year: buildPeriod(364, "year"),
  };

  // ---- Balanço muscular: séries ponderadas/semana, média de 4 semanas ----
  const groupSets4w = Object.fromEntries(GROUP_KEYS.map((k) => [k, 0]));
  for (const w of workouts) {
    if (!inWindow(w.start, nowTs - 28 * DAY_MS, nowTs + 1)) continue;
    for (const [group, sets] of Object.entries(w.groupSets)) {
      groupSets4w[group] += sets;
    }
  }
  const muscles = MUSCLE_GROUPS.map(({ key, target }) => {
    const sets = round1(groupSets4w[key] / 4);
    const ratio = sets / target;
    const status = ratio >= 0.8 ? "good" : ratio >= 0.55 ? "ok" : ratio >= 0.35 ? "warn" : "bad";
    return { key, name: S.groupNames[key], sets, target, status };
  });
  const muscleByKey = Object.fromEntries(muscles.map((m) => [m.key, m]));

  // ---- Exercícios principais: frequência, série semanal de e1RM, tendência ----
  const exerciseHistory = new Map(); // key -> {name, sessions:[{ts,bestE1rm,topWeight}]}
  for (const w of workouts) {
    for (const ex of w.exercises) {
      if (!exerciseHistory.has(ex.key)) {
        exerciseHistory.set(ex.key, { name: ex.name, sessions: [] });
      }
      const entry = exerciseHistory.get(ex.key);
      entry.name = ex.name;
      entry.sessions.push({ ts: w.start, bestE1rm: ex.bestE1rm, topWeight: ex.topWeight });
    }
  }

  function weeklySeries(sessions) {
    // 12 baldes semanais terminando agora: índice 11 = últimos 7 dias.
    const series = new Array(12).fill(null);
    for (const s of sessions) {
      if (s.bestE1rm == null) continue;
      const ageDays = (nowTs - s.ts) / DAY_MS;
      if (ageDays < 0 || ageDays >= 84) continue;
      const idx = 11 - Math.floor(ageDays / 7);
      if (series[idx] == null || s.bestE1rm > series[idx]) series[idx] = round1(s.bestE1rm);
    }
    return series;
  }

  function trendOf(series) {
    // Compara média das últimas 4 semanas com as 4 anteriores (~8 semanas).
    const recent = series.slice(8).filter((v) => v != null);
    const before = series.slice(4, 8).filter((v) => v != null);
    if (recent.length === 0) return { status: "flat", deltaKg: 0 };
    if (before.length === 0) {
      // Sem base anterior: usa primeiro vs último ponto disponível.
      const points = series.filter((v) => v != null);
      if (points.length < 2) return { status: "flat", deltaKg: 0 };
      const delta = round1(points[points.length - 1] - points[0]);
      return { status: delta > 1.5 ? "up" : delta < -1.5 ? "down" : "flat", deltaKg: delta };
    }
    const mean = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
    const delta = round1(mean(recent) - mean(before));
    const threshold = Math.max(1.5, mean(before) * 0.015);
    return {
      status: delta > threshold ? "up" : delta < -threshold ? "down" : "flat",
      deltaKg: delta,
    };
  }

  // Pontos de sessão (últimos 84 dias) para o gráfico de platôs: cada
  // sessão real com e1RM vira um ponto, em ordem cronológica. Sem isso,
  // exercício feito a cada 2-3 semanas vira pontinhos soltos na série
  // semanal (null nas semanas sem ele).
  function sessionPoints(sessions) {
    return sessions
      .filter((s) => s.bestE1rm != null)
      .map((s) => ({ daysAgo: (nowTs - s.ts) / DAY_MS, e1rm: round1(s.bestE1rm) }))
      .filter((p) => p.daysAgo >= 0 && p.daysAgo < 84)
      .sort((a, b) => b.daysAgo - a.daysAgo)
      .map((p) => ({ daysAgo: round1(p.daysAgo), e1rm: p.e1rm }));
  }

  // Seleção dos 3 cards: exercício "vivo" (3+ sessões nos últimos 84 dias)
  // vem antes de exercício só com frequência histórica. Dentro dos vivos,
  // sessões recentes contam até um teto (10 ≈ semanal no trimestre) para
  // não expulsar um exercício central só porque outro é feito 2x/semana;
  // desempates: frequência total, depois sessão mais recente.
  const exercises = [...exerciseHistory.values()]
    .filter((e) => e.sessions.some((s) => s.bestE1rm != null))
    .map((entry) => ({ entry, points: sessionPoints(entry.sessions) }))
    .sort((a, b) => {
      const aliveA = a.points.length >= 3 ? 1 : 0;
      const aliveB = b.points.length >= 3 ? 1 : 0;
      if (aliveB !== aliveA) return aliveB - aliveA;
      const recentA = Math.min(a.points.length, 10);
      const recentB = Math.min(b.points.length, 10);
      if (recentB !== recentA) return recentB - recentA;
      if (b.entry.sessions.length !== a.entry.sessions.length) {
        return b.entry.sessions.length - a.entry.sessions.length;
      }
      const lastA = a.entry.sessions[a.entry.sessions.length - 1].ts;
      const lastB = b.entry.sessions[b.entry.sessions.length - 1].ts;
      return lastB - lastA;
    })
    .slice(0, 3)
    .map(({ entry, points }) => {
      const series = weeklySeries(entry.sessions);
      const { status, deltaKg } = trendOf(series);
      const withLoad = entry.sessions.filter((s) => s.bestE1rm != null);
      const latest = withLoad[withLoad.length - 1];
      return {
        name: entry.name,
        now: round1(latest.bestE1rm),
        series,
        points,
        status,
        statusLabel: S.statusLabel[status],
        suggest: S.suggest[status],
        deltaKg,
      };
    });

  // ---- Fadiga / prontidão (heurística transparente) ----
  const weeklyVolumeT = [];
  for (let i = 0; i < 12; i += 1) {
    const from = nowTs - (12 - i) * 7 * DAY_MS;
    const to = from + 7 * DAY_MS;
    const kg = workouts
      .filter((w) => inWindow(w.start, from, to))
      .reduce((sum, w) => sum + w.volumeKg, 0);
    weeklyVolumeT.push(round1(kg / 1000));
  }
  const deloadWeeks = [];
  for (let i = 1; i < 11; i += 1) {
    const neighborAvg = (weeklyVolumeT[i - 1] + weeklyVolumeT[i + 1]) / 2;
    if (neighborAvg > 0 && weeklyVolumeT[i] < 0.6 * neighborAvg) deloadWeeks.push(i);
  }

  const volume7Kg = workouts
    .filter((w) => inWindow(w.start, nowTs - 7 * DAY_MS, nowTs + 1))
    .reduce((sum, w) => sum + w.volumeKg, 0);
  const priorWeeksKg = [1, 2, 3].map((back) =>
    workouts
      .filter((w) => inWindow(w.start, nowTs - (back + 1) * 7 * DAY_MS, nowTs - back * 7 * DAY_MS))
      .reduce((sum, w) => sum + w.volumeKg, 0),
  );
  const priorAvgKg = priorWeeksKg.reduce((a, b) => a + b, 0) / 3;
  const volumeRatio = priorAvgKg > 0 ? volume7Kg / priorAvgKg : null;

  const workouts7 = workouts.filter((w) => inWindow(w.start, nowTs - 7 * DAY_MS, nowTs + 1)).length;

  // Dias consecutivos treinando até hoje/ontem.
  let consecutiveDays = 0;
  {
    const trainedDays = new Set(workouts.map((w) => dayStart(w.start)));
    let cursor = dayStart(nowTs);
    if (!trainedDays.has(cursor)) cursor -= DAY_MS;
    while (trainedDays.has(cursor)) {
      consecutiveDays += 1;
      cursor -= DAY_MS;
    }
  }

  const recentRpes = workouts
    .filter((w) => inWindow(w.start, nowTs - 14 * DAY_MS, nowTs + 1))
    .flatMap((w) => w.rpes);
  const avgRpe = recentRpes.length
    ? recentRpes.reduce((a, b) => a + b, 0) / recentRpes.length
    : null;

  let readiness;
  if (!hasData) {
    readiness = 50;
  } else {
    readiness = 82;
    if (volumeRatio != null) {
      if (volumeRatio > 1.3) readiness -= Math.min(25, (volumeRatio - 1.3) * 40);
      else if (volumeRatio < 0.6) readiness += 6; // semana leve = mais fresco
    }
    readiness -= Math.min(24, Math.max(0, consecutiveDays - 2) * 6);
    if (workouts7 >= 6) readiness -= (workouts7 - 5) * 4;
    if (avgRpe != null) {
      if (avgRpe > 8.5) readiness -= Math.min(15, (avgRpe - 8.5) * 12);
      else if (avgRpe < 7) readiness += 3;
    }
    readiness = Math.round(clamp(readiness, 5, 98));
  }
  const fatigueLabel = !hasData
    ? S.noDataLabel
    : S.fatigueLabel.find(([min]) => readiness >= min)[1];
  const lastDeloadIdx = deloadWeeks.length ? deloadWeeks[deloadWeeks.length - 1] : null;
  const fatigue = {
    readiness,
    label: fatigueLabel,
    signals: [
      [
        S.signals.volume7,
        volumeRatio == null
          ? S.signals.noBaseline
          : S.signals.vsAverage(Math.round((volumeRatio - 1) * 100)),
      ],
      [S.signals.consecutive, S.signals.days(consecutiveDays)],
      [S.signals.rpe, avgRpe == null ? S.signals.noRpe : String(round1(avgRpe))],
      [S.signals.workouts7, String(workouts7)],
      [
        S.signals.lastDeload,
        lastDeloadIdx == null
          ? S.signals.deloadNone
          : S.signals.deloadWeeksAgo(11 - lastDeloadIdx),
      ],
    ],
    weeklyVolumeT,
    deloadWeeks,
  };

  // ---- Detector de grupo negligenciado ----
  // Última sessão "de verdade" do grupo: séries diretas + 0,75 × séries
  // secundárias >= 4 no treino. Multiarticular conta (6+ séries como
  // secundário), mas 4 séries de um único exercício como secundário, não.
  const lastTrained = {}; // grupo -> ts | null
  for (const key of GROUP_KEYS) lastTrained[key] = null;
  for (const w of workouts) {
    for (const key of GROUP_KEYS) {
      const direct = w.groupDirectSets[key] || 0;
      const secondary = w.groupSecondarySets[key] || 0;
      if (direct + 0.75 * secondary >= 4) lastTrained[key] = w.start;
    }
  }
  const earliestTs = hasData ? workouts[0].start : null;
  function daysSinceGroup(key) {
    if (!hasData) return null;
    // Diferença em dias de calendário (UTC), não em horas decorridas.
    const reference = lastTrained[key] == null ? earliestTs : lastTrained[key];
    return Math.max(0, Math.round((dayStart(nowTs) - dayStart(reference)) / DAY_MS));
  }

  let detector;
  let worstKey = null;
  if (!hasData) {
    detector = {
      group: null,
      groupKey: null,
      days: null,
      shame: 0,
      headline: S.detector.emptyHeadline,
      roast: S.detector.emptyRoast,
    };
  } else {
    const ranked = GROUP_KEYS
      .map((key) => ({ key, days: daysSinceGroup(key), never: lastTrained[key] == null }))
      .sort((a, b) => b.days - a.days);
    // Pernas têm prioridade quando estão há 14+ dias sem treino.
    const neglectedLeg = ranked.find((r) => LEG_GROUPS.includes(r.key) && r.days >= 14);
    const worst = neglectedLeg || ranked[0];
    worstKey = worst.key;
    const name = S.groupNames[worst.key];
    const shame = worst.never
      ? clamp(60 + worst.days, 60, 97)
      : clamp(Math.round((worst.days - 3) * 4), 0, 97);
    const severity = worst.never
      ? "never"
      : worst.days >= 21
        ? "severe"
        : worst.days >= 10
          ? "medium"
          : "mild";
    detector = {
      group: name,
      groupKey: worst.key,
      days: worst.days,
      shame,
      headline: worst.never
        ? S.detector.neverHeadline(name)
        : S.detector.headline(name, worst.days),
      roast: S.detector.roast[severity](name),
    };
  }

  const suspects = !hasData
    ? []
    : GROUP_KEYS
        .map((key) => ({ key, days: daysSinceGroup(key), never: lastTrained[key] == null }))
        .filter((r) => r.days >= 5)
        // O grupo do detector lidera a lista; o resto, por dias de atraso.
        .sort((a, b) => (b.key === worstKey) - (a.key === worstKey) || b.days - a.days)
        .slice(0, 3)
        .map((r) => ({
          group: S.groupNames[r.key],
          note: r.never
            ? S.suspectNote.never
            : r.days >= 21
              ? S.suspectNote.severe
              : r.days >= 10
                ? S.suspectNote.medium
                : S.suspectNote.mild,
          days: r.days,
          when: r.never
            ? S.when.never
            : r.days === 0
              ? S.when.today
              : r.days === 1
                ? S.when.yesterday
                : S.when.daysAgo(r.days),
        }));

  // ---- Próxima sessão: resgate do grupo mais negligenciado ----
  function suggestedLoadKg(keywords) {
    // Maior carga recente de exercício correspondente, a ~90% (volta leve).
    let best = null;
    for (const entry of exerciseHistory.values()) {
      const name = entry.name.toLowerCase();
      if (!keywords.some((k) => name.includes(k))) continue;
      for (const s of entry.sessions) {
        if (s.topWeight != null && nowTs - s.ts <= 180 * DAY_MS) {
          if (best == null || s.topWeight > best) best = s.topWeight;
        }
      }
    }
    if (best == null) return null;
    return Math.round((best * 0.9) / 2.5) * 2.5;
  }

  let nextSession;
  if (!hasData || !worstKey) {
    nextSession = {
      title: S.nextSession.emptyTitle,
      subtitle: S.nextSession.emptySubtitle,
      items: RESCUE_TEMPLATES.chest.map(([en, pt, detail]) => [
        lang === "pt" ? pt : en,
        detail,
        S.nextSession.why.secondary,
      ]),
    };
  } else {
    const whys = [S.nextSession.why.main, S.nextSession.why.secondary, S.nextSession.why.finisher];
    nextSession = {
      title: S.nextSession.title(S.groupNames[worstKey]),
      subtitle: S.nextSession.subtitle(lastTrained[worstKey] == null ? null : detector.days),
      items: RESCUE_TEMPLATES[worstKey].map(([en, pt, detail, keywords], i) => {
        const load = suggestedLoadKg(keywords);
        return [
          lang === "pt" ? pt : en,
          load != null ? `${detail} · ${S.nextSession.why.suggested(load)}` : detail,
          whys[i] || S.nextSession.why.secondary,
        ];
      }),
    };
  }

  // ---- Recap do ano (últimos 364 dias) + heatmap de 52 semanas ----
  const yearFrom = nowTs - 364 * DAY_MS;
  const yearWorkouts = workouts.filter((w) => inWindow(w.start, yearFrom, nowTs + 1));
  const yearVolumeT = round1(yearWorkouts.reduce((s, w) => s + w.volumeKg, 0) / 1000);
  const yearHours = round1(
    yearWorkouts.reduce((s, w) => {
      if (w.end == null) return s;
      // Teto de 4h por sessão para não premiar treino esquecido aberto.
      return s + Math.min(w.end - w.start, 4 * 3600000) / 3600000;
    }, 0),
  );
  const yearPrs = prEvents.filter((ts) => inWindow(ts, yearFrom, nowTs + 1)).length;

  let topExercise = S.recap.noTop;
  let topExerciseSessions = 0;
  {
    const counts = new Map();
    for (const w of yearWorkouts) {
      const seen = new Set();
      for (const ex of w.exercises) {
        if (seen.has(ex.key)) continue;
        seen.add(ex.key);
        const entry = counts.get(ex.key) || { name: ex.name, count: 0 };
        entry.name = ex.name;
        entry.count += 1;
        counts.set(ex.key, entry);
      }
    }
    for (const entry of counts.values()) {
      if (entry.count > topExerciseSessions) {
        topExercise = entry.name;
        topExerciseSessions = entry.count;
      }
    }
  }

  let favoriteDay = S.recap.noTop;
  {
    const byWeekday = new Array(7).fill(0); // 0=segunda ... 6=domingo
    for (const w of yearWorkouts) {
      byWeekday[(new Date(w.start).getUTCDay() + 6) % 7] += 1;
    }
    const max = Math.max(...byWeekday);
    if (max > 0) {
      // Empate: vence o dia cujo treino mais recente é o mais novo.
      let bestIdx = byWeekday.indexOf(max);
      let bestTs = -Infinity;
      for (const w of yearWorkouts) {
        const idx = (new Date(w.start).getUTCDay() + 6) % 7;
        if (byWeekday[idx] === max && w.start > bestTs) {
          bestTs = w.start;
          bestIdx = idx;
        }
      }
      favoriteDay = S.weekdays[bestIdx];
    }
  }

  // heatmap[week * 7 + day]: week 0 = 51 semanas atrás, week 51 = semana
  // corrente; day 0 = segunda ... day 6 = domingo (UTC). Ver topo do arquivo.
  const heatmap = new Array(364).fill(0);
  {
    const startMonday = mondayOf(nowTs) - 51 * 7 * DAY_MS;
    const setsByDay = new Map();
    for (const w of workouts) {
      const d = dayStart(w.start);
      setsByDay.set(d, (setsByDay.get(d) || 0) + w.setCount);
    }
    for (let i = 0; i < 364; i += 1) {
      const sets = setsByDay.get(startMonday + i * DAY_MS) || 0;
      heatmap[i] = sets === 0 ? 0 : sets < 10 ? 1 : sets < 20 ? 2 : 3;
    }
  }

  const recap = {
    year: now.getUTCFullYear(),
    workouts: yearWorkouts.length,
    volumeT: yearVolumeT,
    hours: yearHours,
    prs: yearPrs,
    topExercise,
    topExerciseSessions,
    bestStreak: periods.year.streak,
    favoriteDay,
    headline: S.recap.headline(yearWorkouts.length),
    share: [
      [String(yearWorkouts.length), S.recap.shareLabels[0]],
      [String(yearVolumeT), S.recap.shareLabels[1]],
      [String(yearHours), S.recap.shareLabels[2]],
      [String(yearPrs), S.recap.shareLabels[3]],
    ],
    heatmap,
  };

  // ---- Insights por regras, priorizados (máx. 5) ----
  const insights = [];
  const pushInsight = (priority, icon, tone, tagTone, content) => {
    insights.push({ priority, icon, tone, tag: content.tag, tagTone, title: content.title, body: content.body, action: content.action });
  };

  if (!hasData) {
    pushInsight(0, "🌱", "blue", "blue", S.insights.empty);
  } else {
    if (detector.days != null && detector.days >= 10) {
      pushInsight(1, "🚨", "red", "red", S.insights.neglected(detector.group, detector.days));
    }
    const chestSets = muscleByKey.chest.sets;
    const legSets = muscleByKey.quadriceps.sets + muscleByKey.hamstrings.sets;
    if (chestSets >= 6 && legSets > 0 && chestSets / legSets >= 1.8) {
      pushInsight(2, "🦵", "amber", "amber", S.insights.chestLegs(round1(chestSets / legSets)));
    } else if (chestSets >= 6 && legSets === 0) {
      pushInsight(2, "🦵", "amber", "amber", S.insights.chestLegs("∞"));
    }
    const declining = exercises.find((e) => e.status === "down");
    if (declining) pushInsight(3, "📉", "amber", "amber", S.insights.declining(declining.name));
    const plateau = exercises.find((e) => e.status === "flat" && Math.abs(e.deltaKg) <= 1.5);
    if (plateau && workouts.length >= 12) {
      pushInsight(4, "🧱", "amber", "amber", S.insights.plateau(plateau.name));
    }
    if (readiness < 55) {
      pushInsight(5, "🔋", "red", "red", S.insights.fatigue(readiness));
    }
    const pushSets = chestSets + muscleByKey.shoulders.sets + muscleByKey.triceps.sets;
    const pullSets = muscleByKey.back.sets + muscleByKey.biceps.sets;
    if (pushSets >= 8 && pullSets >= 8) {
      const ratio = pushSets / pullSets;
      if (ratio >= 1.4) pushInsight(6, "⚖️", "amber", "amber", S.insights.pushPull(round1(ratio), "push"));
      else if (ratio <= 0.7) pushInsight(6, "⚖️", "amber", "amber", S.insights.pushPull(round1(ratio), "pull"));
    }
    const progressing = exercises.find((e) => e.status === "up");
    if (progressing) {
      pushInsight(7, "📈", "lime", "lime", S.insights.progressing(progressing.name, progressing.deltaKg));
    }
    const worstMuscle = [...muscles].sort((a, b) => a.sets / a.target - b.sets / b.target)[0];
    if (worstMuscle && worstMuscle.status === "bad" && worstMuscle.key !== detector.groupKey) {
      pushInsight(
        8, "🎯", "amber", "amber",
        S.insights.weakGroup(worstMuscle.name, worstMuscle.sets, worstMuscle.target),
      );
    }
    const perWeek = periods["4w"].workouts / 4;
    if (perWeek >= 3) {
      pushInsight(9, "🔥", "lime", "lime", S.insights.consistent(round1(perWeek)));
    } else if (perWeek < 1.5 && workouts.length >= 8) {
      pushInsight(9, "🗓️", "amber", "amber", S.insights.inconsistent(round1(perWeek)));
    }
    if (readiness >= 85) {
      pushInsight(10, "⚡", "lime", "lime", S.insights.fresh(readiness));
    }
  }
  insights.sort((a, b) => a.priority - b.priority);
  const finalInsights = insights.slice(0, 5).map(({ priority, ...rest }) => rest);

  return {
    meta: {
      mode,
      lang,
      username,
      generatedAt: now.toISOString(),
      workoutCount: workouts.length,
      truncated: Boolean(truncated),
      unknownExerciseSets,
    },
    periods,
    muscles,
    exercises,
    fatigue,
    detector,
    suspects,
    nextSession,
    recap,
    insights: finalInsights,
  };
}
