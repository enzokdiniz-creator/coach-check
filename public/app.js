"use strict";
/* =====================================================================
   Coach Check — frontend (no dependencies, no build step)
   Talks to the Cloudflare Worker backend:
     GET  /api/me            -> { connected, username, profilePic }
     GET  /api/analysis?lang=en|pt[&refresh=1]
     GET  /api/demo?lang=en|pt
     GET  /oauth/login       (starts the real Hevy OAuth flow)
     POST /oauth/logout
   English is the default UI language; EN/PT toggle persists in
   localStorage and the analysis is re-requested with the matching
   ?lang= so backend-generated copy follows the UI.
   ===================================================================== */

/* ---------------- i18n ---------------- */
const I18N = {
  en: {
    locale: "en-US",
    skip: "Skip to the analysis",
    navInsights: "Insights", navMuscles: "Muscles", navPlateaus: "Plateaus",
    navDetector: "Detector", navRecap: "Recap",
    heroTitle: 'Your training, checked<br>like a <span class="hl">coach</span> would.<br><span class="hl2">No guesswork.</span>',
    heroTagline: "<strong>Coach Check</strong> connects to your Hevy history and finds neglected muscle groups, plateaus, fatigue signals and the exact adjustment for your next session — with a skip detector that spares no one.",
    eyebrowDemo: "Demo data · Hevy Labs · Insight",
    eyebrowLive: "Your Hevy data · Hevy Labs · Insight",
    seeAnalysis: "See the analysis ↓",
    connect: "Connect Hevy",
    connectShort: "Connect",
    connectLong: "🔗 Connect my Hevy account",
    disconnect: "Disconnect",
    refresh: "Refresh",
    refreshing: "Refreshing…",
    period: "Period",
    periodLabels: { "4w": "4 weeks", "12w": "12 weeks", "year": "Full year" },
    demoBanner: "<b>You're looking at demo data.</b> This is a fictional lifter's history so you can explore the full experience. Connect Hevy (read-only OAuth) and everything below is computed from your real training.",
    liveBanner: (name) => `<b>Connected as ${name}.</b> This analysis comes from your real Hevy history, read-only. Nothing in your account is ever changed.`,
    loading: "Checking your training…",
    loadingLive: "Reading your Hevy history and running the coach checks…",
    errorTitle: "Something went wrong.",
    errorLive: "We couldn't load your live analysis. Showing demo data instead — your connection is untouched.",
    errorLang: "We couldn't reload the analysis in the new language, so the texts below are still in the previous one. Tap Try again.",
    errorDemo: "We couldn't load the analysis. Check your connection and try again.",
    retry: "Try again",
    dismiss: "Dismiss",
    metaBasedOn: (n) => `Based on ${n} workouts`,
    metaUpdated: (when) => `updated ${when}`,
    metaTruncated: "history capped at the most recent workouts",
    metaUnknown: (n) => `${n} sets from unknown exercises were ignored`,
    kpiWorkouts: "Workouts", kpiVolume: "Total volume",
    kpiStreak: "Best streak", kpiPrs: "Personal records",
    unitTonnes: " t", unitDays: " days", unitPrs: " PRs",
    vsPrev: "vs. previous period",
    insightsTitle: "Actionable insights", insightsEn: "what to fix next",
    insightsSub: "Not just pretty charts: every insight comes with the evidence in your history and the concrete adjustment for your next session. Mark what you apply — Coach Check verifies next week whether it worked.",
    apply: "Apply to my next session",
    applied: "✓ Applied — checking in 7 days",
    appliedToast: "Nice. Coach Check will look at your Hevy in 7 days and tell you if it worked. 👀",
    noInsights: "No insights yet — log a few more workouts and check back.",
    musclesTitle: "Muscle balance", musclesEn: "muscle balance map",
    musclesSub: "Weekly sets per group against the hypertrophy target range. The white line is the recommended minimum; below it, the group is falling behind — and the body map shows where.",
    setsVsTarget: "Weekly sets × target",
    setsHint: "Average of the last 4 weeks",
    legendGood: "In the ideal range", legendWarn: "Below target",
    legendBad: "Neglected", legendTarget: "Minimum target",
    bodyMapTitle: "Body map",
    bodyMapHint: "Front and back, colored by each group's recent volume.",
    legendStrong: "Strong", legendOk: "Ok", legendWeak: "Weak", legendMissing: "Missing",
    front: "Front", back: "Back",
    setsUnit: "sets",
    setsAria: (name, sets, target, pct) => `${name}: ${sets} sets per week, target ${target} (${pct}% of target)`,
    ofTarget: (pct) => `${pct}% of target`,
    plateausTitle: "Plateaus & fatigue", plateausEn: "plateau & fatigue radar",
    plateausSub: "Estimated 1RM (e1RM) trend per exercise over the last 12 weeks. When the curve flattens, Coach Check says whether it's deload time, a stimulus change, or just patience.",
    e1rm: "estimated 1RM",
    deltaQuarter: (v) => `${v} kg this quarter`,
    weeksAgo12: "12 weeks ago", today: "today",
    sparkAria: (name, n, first, last, best, status) =>
      `${name}: estimated 1RM across ${n} session${n === 1 ? "" : "s"} in the last 12 weeks, from ${first} kg to ${last} kg, best ${best} kg, ${status}`,
    sparkBest: (v) => `best ${v} kg`,
    sparkWhen: (daysAgo) => daysAgo < 1 ? "today"
      : daysAgo < 7 ? `${Math.round(daysAgo)}d ago`
      : `${Math.round(daysAgo / 7)} wk ago`,
    sparkFew: (n) => n <= 1
      ? "Only one session in the last 12 weeks — train it again to see a trend."
      : "Only two sessions in the last 12 weeks — the trend is still forming.",
    sparkGap: "Dashed stretch = more than 3 weeks between sessions.",
    noExercises: "Not enough exercise history yet to spot plateaus.",
    readinessTitle: "Readiness to train today",
    readinessHint: "Estimated from recent volume, frequency and performance drop.",
    gaugeAria: (v, label) => `Readiness ${v} out of 100 — ${label}`,
    weeklyVolumeTitle: "Weekly volume (tonnes)",
    weeklyVolumeHint: "Last 12 weeks — tap a bar to see its volume. Hatched bars = detected deload week.",
    weeksAgo: "12 weeks ago", thisWeek: "this week",
    weekTitle: (i, v, deload) => `Week ${i}: ${v} t${deload ? " (deload)" : ""}`,
    volWeekLabel: (ago) => ago === 0 ? "This week" : ago === 1 ? "Last week" : `${ago} weeks ago`,
    volReadout: (label, v, tags) => `${label}: ${v} t${tags ? ` · ${tags}` : ""}`,
    volCurrent: "current week", volPeak: "peak week", volDeload: "deload",
    volAria: (label, v, tags) => `${label}: ${v} tonnes${tags ? `, ${tags}` : ""}`,
    detectorTitle: "Skip detector", detectorEn: "the skip detector — no mercy",
    detectorSub: "The part your coach thinks but doesn't say. The detector cross-checks the last time each group was really trained and delivers the verdict — with love, but no sugar-coating.",
    verdict: "🚨 Verdict of the week",
    daysWithout: (group) => `days without real ${group} training`,
    shameLevel: "Shame level",
    shameWord: (pct) => pct >= 75 ? "critical" : pct >= 50 ? "concerning" : pct >= 25 ? "mild" : "barely a scratch",
    copyRoast: "📋 Copy the roast",
    roastCopied: "Roast copied. Use responsibly. 😈",
    roastCopyText: (d) => `🚨 SKIP DETECTOR: ${d.days} days without real ${d.group} training. Shame level: ${d.shame}%. ${d.roast} #CoachCheck`,
    acceptTrain: "Accept it and train →",
    suspectsTitle: "The suspects",
    suspectsHint: "Last real session per group — direct work counts in full and compound lifts count too: 4+ direct sets, or 6+ sets as a secondary muscle.",
    lastReal: "last real session",
    nextTitle: "Your next session, adjusted", nextEn: "next session, coach-approved",
    nextSub: "Built from the insights above: it fixes the imbalance, attacks the plateau and respects accumulated fatigue. Copy it and build the routine in Hevy in a minute.",
    copySession: "📋 Copy session",
    sessionCopied: "Session copied — paste it anywhere. 💪",
    recapTitle: "Year recap", recapEn: "your year in lifting",
    recapSub: "Your whole year of training, summarized — plus a card ready to post. This is the part that makes your friends connect Hevy too.",
    recapWorkouts: "Workouts this year",
    recapWorkoutsHint: (perWeek) => `${perWeek} per week, all year long`,
    recapVolume: "Volume lifted",
    recapVolumeHint: "every kilo counts — twice, if it's a deadlift",
    recapHours: "Hours training",
    recapHoursHint: (days) => `that's ${days} full days in the gym`,
    recapPrs: "Personal records",
    recapFavorite: "Favorite exercise",
    recapFavoriteHint: (n) => `${n} sessions this year`,
    recapStreak: "Best streak",
    recapStreakHint: (day) => `favorite day: ${day}`,
    heatmapTitle: (year) => `Consistency map · ${year}`,
    heatmapHint: "Each square is a day. The brighter, the bigger the volume.",
    heatmapAria: (year, active, total) =>
      `Training consistency heatmap for ${year}: trained on ${active} of the last ${total} days, one square per day`,
    heatRest: "Rest", heatLight: "Light", heatNormal: "Normal", heatPr: "Big day",
    heatLess: "Less", heatMore: "More",
    heatCell: (date, level) => `${date} — ${level}`,
    shareSub: "My year of training, checked like a coach would.",
    downloadCard: "⬇ Download card (PNG)",
    copyCaption: "📋 Copy caption",
    captionCopied: "Caption copied! 📋",
    cardDownloaded: "Card downloaded! Ready to post. 📸",
    captionText: (r) => `My year in numbers: ${r.workouts} workouts, ${r.volumeT} tonnes lifted and ${r.prs} personal records. 💪\nFull analysis on Coach Check — your training, checked like a coach would.\n#YearInLifting #CoachCheck #Hevy`,
    footer: "<b>Coach Check</b> — built for Hevy Labs (Insight category). Access to Hevy is via <b>read-only OAuth</b>: Coach Check can see your workouts, never change them, and you can disconnect at any time. Tokens live only on the server, never in your browser. <a href=\"/privacy.html\">Privacy</a>",
    connectedToast: "Connected! Here's your real analysis. 🎉",
    deniedToast: "Connection cancelled — no problem, the demo is still here.",
    disconnectedToast: "Disconnected. Back to demo data.",
    refreshedToast: "Analysis refreshed with your latest workouts.",
    refreshFailedToast: "Refresh failed — showing the previous analysis.",
    logoutFailedToast: "Disconnect failed. Try again in a moment.",
  },
  pt: {
    locale: "pt-BR",
    skip: "Pular para a análise",
    navInsights: "Insights", navMuscles: "Músculos", navPlateaus: "Platôs",
    navDetector: "Detector", navRecap: "Retrospectiva",
    heroTitle: 'Seu treino, analisado<br>como um <span class="hl">treinador</span> faria.<br><span class="hl2">Sem achismo.</span>',
    heroTagline: "<strong>Coach Check — your training, checked like a coach would.</strong> Conecte o Hevy e descubra grupos negligenciados, platôs, sinais de fadiga e o ajuste exato do próximo treino — com um detector de treino pulado que não perdoa ninguém.",
    eyebrowDemo: "Dados de demonstração · Hevy Labs · Insight",
    eyebrowLive: "Seus dados do Hevy · Hevy Labs · Insight",
    seeAnalysis: "Ver a análise ↓",
    connect: "Conectar Hevy",
    connectShort: "Conectar",
    connectLong: "🔗 Conectar minha conta Hevy",
    disconnect: "Desconectar",
    refresh: "Atualizar",
    refreshing: "Atualizando…",
    period: "Período",
    periodLabels: { "4w": "4 semanas", "12w": "12 semanas", "year": "Ano todo" },
    demoBanner: "<b>Você está vendo dados de demonstração.</b> É o histórico fictício de um praticante de musculação para mostrar a experiência completa. Conecte o Hevy (OAuth somente leitura) e tudo aqui passa a ser calculado do seu treino real.",
    liveBanner: (name) => `<b>Conectado como ${name}.</b> Esta análise vem do seu histórico real do Hevy, somente leitura. Nada na sua conta é alterado, nunca.`,
    loading: "Checando seu treino…",
    loadingLive: "Lendo seu histórico do Hevy e rodando as checagens do treinador…",
    errorTitle: "Algo deu errado.",
    errorLive: "Não conseguimos carregar sua análise real. Mostrando dados de demonstração — sua conexão continua intacta.",
    errorLang: "Não conseguimos recarregar a análise no novo idioma, então os textos abaixo seguem no idioma anterior. Toque em Tentar de novo.",
    errorDemo: "Não conseguimos carregar a análise. Confira sua conexão e tente de novo.",
    retry: "Tentar de novo",
    dismiss: "Fechar",
    metaBasedOn: (n) => `Baseado em ${n} treinos`,
    metaUpdated: (when) => `atualizado em ${when}`,
    metaTruncated: "histórico limitado aos treinos mais recentes",
    metaUnknown: (n) => `${n} séries de exercícios desconhecidos foram ignoradas`,
    kpiWorkouts: "Treinos", kpiVolume: "Volume total",
    kpiStreak: "Maior sequência", kpiPrs: "Recordes pessoais",
    unitTonnes: " t", unitDays: " dias", unitPrs: " PRs",
    vsPrev: "vs. período anterior",
    insightsTitle: "Insights acionáveis", insightsEn: "what to fix next",
    insightsSub: "Não é gráfico bonito: cada insight vem com a evidência no seu histórico e o ajuste concreto para o próximo treino. Marque o que você aplicar — o Coach Check confere na semana seguinte se funcionou.",
    apply: "Aplicar no próximo treino",
    applied: "✓ Aplicado — confiro em 7 dias",
    appliedToast: "Boa. O Coach Check olha seu Hevy em 7 dias e te diz se funcionou. 👀",
    noInsights: "Nenhum insight ainda — registre mais alguns treinos e volte aqui.",
    musclesTitle: "Balanço muscular", musclesEn: "muscle balance map",
    musclesSub: "Séries semanais por grupo comparadas à faixa-alvo de hipertrofia. A linha branca é o mínimo recomendado; abaixo dela, o grupo está ficando para trás — e o mapa corporal mostra onde.",
    setsVsTarget: "Séries por semana × alvo",
    setsHint: "Média das últimas 4 semanas",
    legendGood: "Na faixa ideal", legendWarn: "Abaixo do alvo",
    legendBad: "Negligenciado", legendTarget: "Alvo mínimo",
    bodyMapTitle: "Mapa corporal",
    bodyMapHint: "Frente e costas, coloridos pelo volume recente de cada grupo.",
    legendStrong: "Forte", legendOk: "Ok", legendWeak: "Fraco", legendMissing: "Sumido",
    front: "Frente", back: "Costas",
    setsUnit: "séries",
    setsAria: (name, sets, target, pct) => `${name}: ${sets} séries por semana, alvo ${target} (${pct}% do alvo)`,
    ofTarget: (pct) => `${pct}% do alvo`,
    plateausTitle: "Platôs & fadiga", plateausEn: "plateau & fatigue radar",
    plateausSub: "Evolução do 1RM estimado (e1RM) por exercício nas últimas 12 semanas. Quando a curva achata, o Coach Check diz se é hora de deload, de variar o estímulo ou só de ter paciência.",
    e1rm: "e1RM estimado",
    deltaQuarter: (v) => `${v} kg no trimestre`,
    weeksAgo12: "há 12 sem", today: "hoje",
    sparkAria: (name, n, first, last, best, status) =>
      `${name}: 1RM estimado em ${n} ${n === 1 ? "sessão" : "sessões"} nas últimas 12 semanas, de ${first} kg para ${last} kg, recorde ${best} kg, ${status}`,
    sparkBest: (v) => `recorde ${v} kg`,
    sparkWhen: (daysAgo) => daysAgo < 1 ? "hoje"
      : daysAgo < 7 ? `há ${Math.round(daysAgo)}d`
      : `há ${Math.round(daysAgo / 7)} sem`,
    sparkFew: (n) => n <= 1
      ? "Só uma sessão nas últimas 12 semanas — treine de novo para ver a tendência."
      : "Só duas sessões nas últimas 12 semanas — a tendência ainda está se formando.",
    sparkGap: "Trecho tracejado = mais de 3 semanas entre sessões.",
    noExercises: "Histórico de exercícios ainda insuficiente para detectar platôs.",
    readinessTitle: "Prontidão para treinar hoje",
    readinessHint: "Estimada do volume, da frequência e da queda de performance recentes.",
    gaugeAria: (v, label) => `Prontidão ${v} de 100 — ${label}`,
    weeklyVolumeTitle: "Volume semanal (toneladas)",
    weeklyVolumeHint: "Últimas 12 semanas — toque numa barra para ver o volume. Barras hachuradas = semana de deload detectada.",
    weeksAgo: "há 12 sem", thisWeek: "esta semana",
    weekTitle: (i, v, deload) => `Semana ${i}: ${v} t${deload ? " (deload)" : ""}`,
    volWeekLabel: (ago) => ago === 0 ? "Esta semana" : ago === 1 ? "Semana passada" : `Há ${ago} semanas`,
    volReadout: (label, v, tags) => `${label}: ${v} t${tags ? ` · ${tags}` : ""}`,
    volCurrent: "semana atual", volPeak: "semana de pico", volDeload: "deload",
    volAria: (label, v, tags) => `${label}: ${v} toneladas${tags ? `, ${tags}` : ""}`,
    detectorTitle: "Detector de treino pulado", detectorEn: "the skip detector — no mercy",
    detectorSub: "A parte que seu treinador pensa, mas não fala. O detector cruza a última vez que cada grupo foi treinado de verdade e entrega o veredito — com carinho, mas sem passar pano.",
    verdict: "🚨 Veredito da semana",
    daysWithout: (group) => `dias sem treino de ${group} de verdade`,
    shameLevel: "Nível de vergonha",
    shameWord: (pct) => pct >= 75 ? "crítico" : pct >= 50 ? "preocupante" : pct >= 25 ? "leve" : "quase nada",
    copyRoast: "📋 Copiar provocação",
    roastCopied: "Provocação copiada. Use com responsabilidade. 😈",
    roastCopyText: (d) => `🚨 DETECTOR DE TREINO PULADO: ${d.days} dias sem treino de ${d.group} de verdade. Nível de vergonha: ${d.shame}%. ${d.roast} #CoachCheck`,
    acceptTrain: "Aceitar e treinar →",
    suspectsTitle: "Lista de suspeitos",
    suspectsHint: "Última sessão real de cada grupo — trabalho direto conta cheio e multiarticular também conta: 4+ séries diretas ou 6+ séries como grupo secundário.",
    lastReal: "última sessão real",
    nextTitle: "Seu próximo treino, ajustado", nextEn: "next session, coach-approved",
    nextSub: "Gerado a partir dos insights acima: corrige o desequilíbrio, ataca o platô e respeita a fadiga acumulada. Copie e monte a rotina no Hevy em um minuto.",
    copySession: "📋 Copiar treino",
    sessionCopied: "Treino copiado — cole onde quiser. 💪",
    recapTitle: "Retrospectiva do ano", recapEn: "your year in lifting",
    recapSub: "O ano inteiro de treino resumido — e um card pronto para postar. É a parte que faz seus amigos conectarem o Hevy também.",
    recapWorkouts: "Treinos no ano",
    recapWorkoutsHint: (perWeek) => `${perWeek} por semana, o ano todo`,
    recapVolume: "Volume levantado",
    recapVolumeHint: "cada quilo conta — duas vezes, se for terra",
    recapHours: "Horas treinando",
    recapHoursHint: (days) => `são ${days} dias inteiros de academia`,
    recapPrs: "Recordes pessoais",
    recapFavorite: "Exercício favorito",
    recapFavoriteHint: (n) => `${n} sessões no ano`,
    recapStreak: "Maior sequência",
    recapStreakHint: (day) => `dia favorito: ${day}`,
    heatmapTitle: (year) => `Mapa de constância · ${year}`,
    heatmapHint: "Cada quadradinho é um dia. Quanto mais claro, maior o volume.",
    heatmapAria: (year, active, total) =>
      `Mapa de constância de treino de ${year}: treinou em ${active} dos últimos ${total} dias, um quadradinho por dia`,
    heatRest: "Descanso", heatLight: "Leve", heatNormal: "Normal", heatPr: "Dia grande",
    heatLess: "Menos", heatMore: "Mais",
    heatCell: (date, level) => `${date} — ${level}`,
    shareSub: "Meu ano de treino, checado como um treinador faria.",
    downloadCard: "⬇ Baixar card (PNG)",
    copyCaption: "📋 Copiar legenda",
    captionCopied: "Legenda copiada! 📋",
    cardDownloaded: "Card baixado! Pronto para postar. 📸",
    captionText: (r) => `Meu ano em números: ${r.workouts} treinos, ${r.volumeT} toneladas levantadas e ${r.prs} recordes pessoais. 💪\nAnálise completa no Coach Check — your training, checked like a coach would.\n#YearInLifting #CoachCheck #Hevy`,
    footer: "<b>Coach Check</b> — feito para o Hevy Labs (categoria Insight). O acesso ao Hevy é via <b>OAuth somente leitura</b>: o Coach Check vê seus treinos, nunca os altera, e você pode desconectar quando quiser. Os tokens ficam só no servidor, nunca no seu navegador. <a href=\"/privacy.html\">Privacidade</a>",
    connectedToast: "Conectado! Aqui está sua análise real. 🎉",
    deniedToast: "Conexão cancelada — sem problema, o demo continua aqui.",
    disconnectedToast: "Desconectado. De volta aos dados de demonstração.",
    refreshedToast: "Análise atualizada com seus treinos mais recentes.",
    refreshFailedToast: "A atualização falhou — mostrando a análise anterior.",
    logoutFailedToast: "Não foi possível desconectar. Tente de novo em instantes.",
  },
};

/* ---------------- state ---------------- */
const state = {
  lang: localStorage.getItem("coach-check-lang") === "pt" ? "pt" : "en",
  period: "12w",
  connected: false,
  username: null,
  profilePic: null,
  data: null,          // last analysis payload (demo or live)
  mode: null,          // "demo" | "live" — from data.meta.mode
  applied: new Set(),  // insight indexes marked as applied
  busy: false,
  loadSeq: 0,          // newest load wins; stale responses are discarded
};
const t = () => I18N[state.lang];

/* ---------------- helpers ---------------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
/* Backend copy may contain <b> (insights body, exercise suggest).
   Escape everything, then restore only bare <b>/</b> tags. */
const bold = (v) => esc(v).replace(/&lt;b&gt;/g, "<b>").replace(/&lt;\/b&gt;/g, "</b>");
const clamp = (v, min, max) => Math.min(max, Math.max(min, Number(v) || 0));
const fmt = (v, maxFrac = 0) =>
  (Number(v) || 0).toLocaleString(t().locale, { maximumFractionDigits: maxFrac });
const fmtSigned = (v, maxFrac = 1) => {
  const n = Number(v) || 0;
  return (n > 0 ? "+" : "") + n.toLocaleString(t().locale, { maximumFractionDigits: maxFrac });
};
/* Period deltas arrive as numbers (difference vs. the previous period);
   localized strings are also accepted, just in case. */
const deltaText = (v, unit = "") =>
  typeof v === "number" ? `${fmtSigned(v)}${unit} ${t().vsPrev}` : String(v ?? "");
const deltaClass = (v) =>
  typeof v === "number" ? (v > 0 ? "up" : v < 0 ? "down" : "flat") : "";

let toastTimer = null;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3400);
}
async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (e) {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
  toast(okMsg);
}

/* ---------------- API ---------------- */
async function fetchJSON(url, options = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000);
  try {
    const res = await fetch(url, {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      signal: ctrl.signal,
      ...options,
    });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}
/* /api/me answers 401 {connected:false} when there is no session —
   that is a normal state, not an error. */
async function apiMe() {
  try {
    return await fetchJSON("/api/me");
  } catch (e) {
    if (e.status === 401) return { connected: false, username: null, profilePic: null };
    throw e;
  }
}
/* The language is captured when the load starts and passed explicitly,
   so a toggle mid-flight can never mix UI language and analysis copy. */
const apiAnalysis = (lang, refresh) =>
  fetchJSON(`/api/analysis?lang=${lang}${refresh ? "&refresh=1" : ""}`);
const apiDemo = (lang) => fetchJSON(`/api/demo?lang=${lang}`);

/* Fetch and verify meta.lang; if the payload came back in the wrong
   language (stale cache anywhere in the chain), retry once bypassing
   the server-side analysis cache. Throws if it is still wrong, so the
   caller can warn instead of silently showing the old language. */
async function fetchAnalysisChecked(lang, refresh = false) {
  let data = await apiAnalysis(lang, refresh);
  if (data?.meta?.lang && data.meta.lang !== lang) {
    data = await apiAnalysis(lang, true);
  }
  if (data?.meta?.lang && data.meta.lang !== lang) {
    throw new Error(`analysis lang mismatch: wanted ${lang}, got ${data.meta.lang}`);
  }
  return data;
}
async function fetchDemoChecked(lang) {
  let data = await apiDemo(lang);
  if (data?.meta?.lang && data.meta.lang !== lang) {
    data = await apiDemo(lang);
  }
  if (data?.meta?.lang && data.meta.lang !== lang) {
    throw new Error(`demo lang mismatch: wanted ${lang}, got ${data.meta.lang}`);
  }
  return data;
}

/* ---------------- static UI text ---------------- */
function applyStaticText() {
  const d = t();
  document.documentElement.lang = state.lang === "pt" ? "pt-BR" : "en";
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const value = d[el.dataset.i18n];
    if (typeof value === "string") el.textContent = value;
  });
  $("#heroTitle").innerHTML = d.heroTitle;       // trusted dictionary HTML
  $("#heroTagline").innerHTML = d.heroTagline;   // trusted dictionary HTML
  $("#footerText").innerHTML = d.footer;         // trusted dictionary HTML
  document.querySelectorAll("#periodPicker button").forEach((btn) => {
    btn.textContent = d.periodLabels[btn.dataset.period];
  });
  document.querySelectorAll(".lang-toggle button").forEach((btn) => {
    const on = btn.dataset.lang === state.lang;
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", String(on));
  });
  $("#copySession").textContent = d.copySession;
  $("#downloadCard").textContent = d.downloadCard;
  $("#copyCaption").textContent = d.copyCaption;
  renderAuth();
  renderBanner(state.bannerKind || null);
}

/* Header + hero auth controls, depending on connection state. */
function renderAuth() {
  const d = t();
  const header = $("#headerAuth");
  const hero = $("#heroAuth");
  if (state.connected) {
    const avatar = state.profilePic
      ? `<img class="avatar" src="${esc(state.profilePic)}" alt="" referrerpolicy="no-referrer">`
      : "";
    header.innerHTML =
      `<button type="button" class="btn" id="headerDisconnect" aria-label="${esc(d.disconnect)}">` +
      `${avatar}<span>${esc(state.username || "")}</span></button>`;
    hero.innerHTML =
      `<button type="button" class="btn btn-lime" id="heroRefresh">↻ ${esc(d.refresh)}</button> ` +
      `<button type="button" class="btn" id="heroDisconnect">${esc(d.disconnect)}</button>`;
    $("#headerDisconnect").addEventListener("click", disconnect);
    $("#heroDisconnect").addEventListener("click", disconnect);
    $("#heroRefresh").addEventListener("click", refreshAnalysis);
  } else {
    header.innerHTML =
      `<button type="button" class="btn btn-primary header-connect" data-connect aria-label="${esc(d.connect)}">🔗 <span class="connect-full">${esc(d.connect)}</span><span class="connect-short" aria-hidden="true">${esc(d.connectShort)}</span></button>`;
    hero.innerHTML =
      `<button type="button" class="btn btn-primary" data-connect>${esc(d.connectLong)}</button>`;
    document.querySelectorAll("[data-connect]").forEach((btn) =>
      btn.addEventListener("click", () => { window.location.href = "/oauth/login"; }));
  }
  $("#eyebrowText").textContent =
    state.mode === "live" ? d.eyebrowLive : d.eyebrowDemo;
}

/* Status banner above the KPIs: loading / demo / live / error. */
function renderBanner(kind, retryAction) {
  state.bannerKind = kind;
  const area = $("#statusArea");
  const d = t();
  if (!kind) { area.innerHTML = ""; return; }
  if (kind === "loading") {
    area.innerHTML = `<div class="banner banner-loading" role="status">
      <span class="spinner" aria-hidden="true"></span>
      <p>${esc(state.connected ? d.loadingLive : d.loading)}</p></div>`;
  } else if (kind === "demo") {
    area.innerHTML = `<div class="banner banner-demo">
      <span aria-hidden="true">🧪</span><p>${d.demoBanner}</p>
      <span class="banner-actions">
        <button type="button" class="btn btn-primary" id="bannerConnect">${esc(d.connect)}</button>
      </span></div>`;
    $("#bannerConnect").addEventListener("click", () => {
      window.location.href = "/oauth/login";
    });
  } else if (kind === "live") {
    area.innerHTML = `<div class="banner banner-live">
      <span aria-hidden="true">✅</span>
      <p>${d.liveBanner(esc(state.username || state.data?.meta?.username || ""))}</p></div>`;
  } else if (kind === "error-live" || kind === "error-demo" || kind === "error-lang") {
    area.innerHTML = `<div class="banner banner-error" role="alert">
      <span aria-hidden="true">⚠️</span>
      <p><b>${esc(d.errorTitle)}</b> ${esc(kind === "error-live" ? d.errorLive
        : kind === "error-lang" ? d.errorLang : d.errorDemo)}</p>
      <span class="banner-actions">
        <button type="button" class="btn" id="bannerRetry">${esc(d.retry)}</button>
        <button type="button" class="btn" id="bannerDismiss">${esc(d.dismiss)}</button>
      </span></div>`;
    $("#bannerRetry").addEventListener("click", () => {
      if (retryAction) retryAction(); else load();
    });
    $("#bannerDismiss").addEventListener("click", () => {
      renderBanner(state.data ? state.mode : null);
    });
  }
}

function renderMeta() {
  const el = $("#metaLine");
  const meta = state.data?.meta;
  if (!meta) { el.hidden = true; return; }
  const parts = [];
  if (meta.workoutCount != null) parts.push(t().metaBasedOn(fmt(meta.workoutCount)));
  if (meta.generatedAt) {
    const when = new Date(meta.generatedAt);
    if (!Number.isNaN(when.getTime())) {
      parts.push(t().metaUpdated(when.toLocaleString(t().locale,
        { dateStyle: "medium", timeStyle: "short" })));
    }
  }
  if (meta.truncated) parts.push(t().metaTruncated);
  if (meta.unknownExerciseSets > 0) parts.push(t().metaUnknown(fmt(meta.unknownExerciseSets)));
  el.textContent = parts.join(" · ");
  el.hidden = parts.length === 0;
}

function setBusy(busy) {
  state.busy = busy;
  $("#kpiGrid").setAttribute("aria-busy", String(busy));
  $("#analysis").setAttribute("aria-busy", String(busy));
}
function showSkeletons() {
  $("#kpiGrid").innerHTML = '<div class="skeleton"></div>'.repeat(4);
  $("#insightList").innerHTML = '<div class="skeleton"></div>'.repeat(3);
  $("#plateauGrid").innerHTML = '<div class="skeleton"></div>'.repeat(3);
}

/* ---------------- render: KPIs ---------------- */
function renderKpis() {
  const periods = state.data?.periods || {};
  const p = periods[state.period] || periods["12w"] || {};
  const label = p.label || t().periodLabels[state.period];
  const cards = [
    [t().kpiWorkouts, fmt(p.workouts), "", p.dWorkouts, ""],
    [t().kpiVolume, fmt(p.volumeT), t().unitTonnes, p.dVolume, t().unitTonnes],
    [t().kpiStreak, fmt(p.streak), t().unitDays, p.dStreak, t().unitDays],
    [t().kpiPrs, fmt(p.prs), t().unitPrs, p.dPrs, t().unitPrs],
  ];
  const accents = ["var(--blue)", "var(--violet)", "var(--lime)", "var(--amber)"];
  $("#kpiGrid").innerHTML = cards.map(([name, value, unit, delta, deltaUnit], i) => {
    const arrow = typeof delta === "number" && delta !== 0 ? (delta > 0 ? "▲ " : "▼ ") : "";
    return `
    <div class="card kpi" style="--accent:${accents[i % accents.length]};--d:${i * 70}ms">
      <div class="label">${esc(name)} · ${esc(label)}</div>
      <div class="value">${esc(value)}<small>${esc(unit)}</small></div>
      <div class="delta ${deltaClass(delta)}"><span class="delta-pill">${arrow}${esc(deltaText(delta, deltaUnit))}</span></div>
    </div>`;
  }).join("");
}

/* ---------------- render: insights ---------------- */
function renderInsights() {
  const list = state.data?.insights || [];
  if (!list.length) {
    $("#insightList").innerHTML = `<div class="card empty">${esc(t().noInsights)}</div>`;
    return;
  }
  $("#insightList").innerHTML = list.map((ins, i) => {
    const tone = ["red", "amber", "lime", "blue"].includes(ins.tone) ? ins.tone : "blue";
    const tagTone = ["red", "amber", "lime", "blue"].includes(ins.tagTone) ? ins.tagTone : tone;
    const applied = state.applied.has(i);
    return `
    <article class="card insight">
      <div class="ico ${tone}" aria-hidden="true">${esc(ins.icon || "💡")}</div>
      <div class="body">
        <h3>${esc(ins.title)} <span class="tag ${tagTone}">${esc(ins.tag)}</span></h3>
        <p>${bold(ins.body)}</p>
        <div class="action">
          <span class="do">→ ${esc(ins.action)}</span>
          <button type="button" class="btn apply-btn${applied ? " applied" : ""}"
                  data-i="${i}" aria-pressed="${applied}">
            ${esc(applied ? t().applied : t().apply)}
          </button>
        </div>
      </div>
    </article>`;
  }).join("");
  document.querySelectorAll(".apply-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const i = Number(btn.dataset.i);
      if (state.applied.has(i)) state.applied.delete(i);
      else { state.applied.add(i); toast(t().appliedToast); }
      renderInsights();
    });
  });
}

/* ---------------- render: muscles + body map ---------------- */
const STATUS_COLOR = {
  good: "var(--lime)", ok: "#4d9e57", warn: "var(--amber)", bad: "var(--red)",
};
function muscleByKey(key) {
  return (state.data?.muscles || []).find((m) => m.key === key);
}
function zoneClass(key) {
  const m = muscleByKey(key);
  return m && STATUS_COLOR[m.status] ? `z-${m.status}` : "z-base";
}
function zoneTitle(key) {
  const m = muscleByKey(key);
  if (!m) return "";
  return `<title>${esc(m.name)}: ${esc(fmt(m.sets, 1))} / ${esc(fmt(m.target, 1))} ${esc(t().setsUnit)}</title>`;
}
function renderMuscles() {
  const muscles = state.data?.muscles || [];
  const max = Math.max(1, ...muscles.map((m) => Math.max(m.sets || 0, m.target || 0))) * 1.15;
  $("#muscleBars").innerHTML = muscles.map((m, i) => {
    const status = STATUS_COLOR[m.status] ? m.status : "ok";
    const fillPct = clamp((m.sets / max) * 100, 0, 100);
    const targetPct = clamp((m.target / max) * 100, 0, 100);
    const pct = m.target > 0 ? Math.round((m.sets / m.target) * 100) : 0;
    /* Hatched "missing" segment from the fill up to the target marker,
       so below-target groups read at a glance. */
    const deficit = fillPct < targetPct
      ? `<span class="deficit st-${status}" style="left:${fillPct.toFixed(1)}%;width:${(targetPct - fillPct).toFixed(1)}%"></span>`
      : "";
    return `<div class="muscle-row" style="--d:${i * 55}ms">
      <span class="name"><i class="status-dot st-${status}" aria-hidden="true"></i>${esc(m.name)}</span>
      <div class="bar" role="img" title="${esc(t().setsAria(m.name, fmt(m.sets, 1), fmt(m.target, 1), pct))}"
           aria-label="${esc(t().setsAria(m.name, fmt(m.sets, 1), fmt(m.target, 1), pct))}">
        ${deficit}
        <i class="fill st-${status}" style="--w:${fillPct.toFixed(1)}%"></i>
        <span class="target" style="left:${targetPct.toFixed(1)}%"></span>
      </div>
      <span class="sets"><b>${esc(fmt(m.sets, 1))}</b> / ${esc(fmt(m.target, 1))} ${esc(t().setsUnit)}
        <span class="pct st-${status}">${esc(t().ofTarget(pct))}</span></span>
    </div>`;
  }).join("");
  renderBodyMap();
}
function renderBodyMap() {
  /* Stylized front/back silhouettes; each zone is one of the 10 groups. */
  const z = (key) => {
    const m = muscleByKey(key);
    /* Opacity follows how close the group is to its target. */
    const ratio = m && m.target > 0 ? clamp(m.sets / m.target, 0, 1) : 0;
    const opacity = m ? (0.45 + ratio * 0.55).toFixed(2) : "1";
    return `class="zone ${zoneClass(key)}" fill-opacity="${opacity}"`;
  };
  const front = `
  <figure><svg width="132" height="300" viewBox="0 0 132 300" role="img" aria-label="${esc(t().bodyMapTitle)} — ${esc(t().front)}">
    <circle cx="66" cy="20" r="15" class="zone z-base"/>
    <rect x="58" y="33" width="16" height="10" rx="4" class="zone z-base"/>
    <path d="M38 46 Q66 38 94 46 L90 84 Q66 92 42 84 Z" ${z("chest")}>${zoneTitle("chest")}</path>
    <circle cx="32" cy="56" r="12" ${z("shoulders")}>${zoneTitle("shoulders")}</circle>
    <circle cx="100" cy="56" r="12" ${z("shoulders")}>${zoneTitle("shoulders")}</circle>
    <rect x="18" y="66" width="17" height="52" rx="8" ${z("biceps")}>${zoneTitle("biceps")}</rect>
    <rect x="97" y="66" width="17" height="52" rx="8" ${z("biceps")}>${zoneTitle("biceps")}</rect>
    <rect x="15" y="120" width="15" height="46" rx="7" class="zone z-base"/>
    <rect x="102" y="120" width="15" height="46" rx="7" class="zone z-base"/>
    <path d="M46 88 L86 88 L82 132 L50 132 Z" ${z("abs")}>${zoneTitle("abs")}</path>
    <path d="M44 136 L64 136 L62 208 L46 208 Z" ${z("quadriceps")}>${zoneTitle("quadriceps")}</path>
    <path d="M68 136 L88 136 L86 208 L70 208 Z" ${z("quadriceps")}>${zoneTitle("quadriceps")}</path>
    <rect x="47" y="212" width="15" height="62" rx="7" ${z("calves")}>${zoneTitle("calves")}</rect>
    <rect x="70" y="212" width="15" height="62" rx="7" ${z("calves")}>${zoneTitle("calves")}</rect>
    <rect x="44" y="278" width="20" height="9" rx="4" class="zone z-base"/>
    <rect x="68" y="278" width="20" height="9" rx="4" class="zone z-base"/>
  </svg><figcaption>${esc(t().front)}</figcaption></figure>`;
  const back = `
  <figure><svg width="132" height="300" viewBox="0 0 132 300" role="img" aria-label="${esc(t().bodyMapTitle)} — ${esc(t().back)}">
    <circle cx="66" cy="20" r="15" class="zone z-base"/>
    <rect x="58" y="33" width="16" height="10" rx="4" class="zone z-base"/>
    <path d="M38 46 Q66 38 94 46 L90 96 Q66 104 42 96 Z" ${z("back")}>${zoneTitle("back")}</path>
    <circle cx="32" cy="56" r="12" ${z("shoulders")}>${zoneTitle("shoulders")}</circle>
    <circle cx="100" cy="56" r="12" ${z("shoulders")}>${zoneTitle("shoulders")}</circle>
    <rect x="18" y="66" width="17" height="52" rx="8" ${z("triceps")}>${zoneTitle("triceps")}</rect>
    <rect x="97" y="66" width="17" height="52" rx="8" ${z("triceps")}>${zoneTitle("triceps")}</rect>
    <rect x="15" y="120" width="15" height="46" rx="7" class="zone z-base"/>
    <rect x="102" y="120" width="15" height="46" rx="7" class="zone z-base"/>
    <path d="M46 100 L86 100 L84 132 L48 132 Z" ${z("back")}>${zoneTitle("back")}</path>
    <path d="M44 136 L64 136 L63 168 L46 168 Z" ${z("glutes")}>${zoneTitle("glutes")}</path>
    <path d="M68 136 L88 136 L86 168 L69 168 Z" ${z("glutes")}>${zoneTitle("glutes")}</path>
    <path d="M46 172 L63 172 L62 210 L47 210 Z" ${z("hamstrings")}>${zoneTitle("hamstrings")}</path>
    <path d="M69 172 L86 172 L85 210 L70 210 Z" ${z("hamstrings")}>${zoneTitle("hamstrings")}</path>
    <rect x="47" y="214" width="15" height="60" rx="7" ${z("calves")}>${zoneTitle("calves")}</rect>
    <rect x="70" y="214" width="15" height="60" rx="7" ${z("calves")}>${zoneTitle("calves")}</rect>
    <rect x="44" y="278" width="20" height="9" rx="4" class="zone z-base"/>
    <rect x="68" y="278" width="20" height="9" rx="4" class="zone z-base"/>
  </svg><figcaption>${esc(t().back)}</figcaption></figure>`;
  $("#bodyMap").innerHTML = front + back;
}

/* ---------------- render: plateaus (sparklines) ---------------- */
/* Session points, not weekly buckets: each real session in the last
   84 days is a dot, connected in time order (x proportional to days).
   Gaps longer than 21 days are dashed/faded instead of breaking the
   line, so an exercise done every 2-3 weeks still reads as one chart.
   Falls back to the weekly `series` for older payloads. */
function sparkPoints(ex) {
  if (Array.isArray(ex?.points)) {
    const pts = ex.points
      .filter((p) => p && Number.isFinite(p.daysAgo) && Number.isFinite(p.e1rm))
      .map((p) => ({ daysAgo: clamp(p.daysAgo, 0, 84), v: p.e1rm }))
      .sort((a, b) => b.daysAgo - a.daysAgo);
    if (pts.length) return pts;
  }
  return (ex?.series || [])
    .map((v, i, arr) => (typeof v === "number"
      ? { daysAgo: (arr.length - 1 - i) * 7 + 3.5, v }
      : null))
    .filter(Boolean);
}
function sparkline(ex, uid) {
  const w = 320, h = 104, padX = 12, padTop = 20, padBottom = 18;
  const colors = { up: "#b8e62e", flat: "#ffb02e", down: "#ff5a6e" };
  const c = colors[ex.status] || "#2f7bff";
  const points = sparkPoints(ex);
  if (!points.length) {
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(ex.name)}"></svg>`;
  }
  const values = points.map((p) => p.v);
  const min = Math.min(...values), max = Math.max(...values);
  /* Y padding so the curve never hugs the edges or exaggerates. */
  const yPad = Math.max((max - min) * 0.3, max * 0.02, 2);
  const yMin = min - yPad, yMax = max + yPad;
  /* X domain: at least 4 weeks, rounded up to whole weeks, max 12. */
  const oldest = Math.max(...points.map((p) => p.daysAgo));
  const domain = clamp(Math.ceil(oldest / 7) * 7, 28, 84);
  const xy = (p) => [
    padX + (1 - p.daysAgo / domain) * (w - 2 * padX),
    padTop + (1 - (p.v - yMin) / (yMax - yMin)) * (h - padTop - padBottom),
  ];
  const coords = points.map(xy);
  const baseY = h - padBottom + 6;
  const gid = `sparkGrad${uid}`;
  let shapes = "";
  if (coords.length > 1) {
    const lineAll = coords.map((p, i) =>
      `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
    shapes += `<path class="spark-area" d="${lineAll} L${coords[coords.length - 1][0].toFixed(1)},${baseY} L${coords[0][0].toFixed(1)},${baseY} Z" fill="url(#${gid})"></path>`;
    for (let i = 0; i < coords.length - 1; i += 1) {
      const gapDays = points[i].daysAgo - points[i + 1].daysAgo;
      const dashed = gapDays > 21;
      shapes += `<line class="spark-seg${dashed ? " gap" : ""}" x1="${coords[i][0].toFixed(1)}" y1="${coords[i][1].toFixed(1)}" x2="${coords[i + 1][0].toFixed(1)}" y2="${coords[i + 1][1].toFixed(1)}" stroke="${c}" stroke-width="${dashed ? 2 : 2.8}" stroke-linecap="round"${dashed ? ' stroke-dasharray="2 5" opacity="0.45"' : ""}></line>`;
    }
  }
  const dots = coords.map((p) =>
    `<circle class="spark-dot" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.2" fill="#0a0d12" stroke="${c}" stroke-width="2"></circle>`).join("");
  const grid = [0.25, 0.55, 0.85].map((f) => {
    const y = (padTop + f * (h - padTop - padBottom)).toFixed(1);
    return `<line x1="${padX}" y1="${y}" x2="${w - padX}" y2="${y}" class="spark-grid"></line>`;
  }).join("");
  const first = points[0], last = points[points.length - 1];
  const bestIdx = points.reduce((bi, p, i) => (p.v > points[bi].v ? i : bi), 0);
  const best = points[bestIdx];
  const [bx, by] = coords[bestIdx];
  const [lx, ly] = coords[coords.length - 1];
  const [fx] = coords[0];
  const labelX = (x) => clamp(x, 34, w - 34).toFixed(1);
  const bestLabel = `<text class="spark-label best" x="${clamp(bx, 60, w - 60).toFixed(1)}" y="${Math.max(11, by - 10).toFixed(1)}"
      text-anchor="middle">★ ${esc(t().sparkBest(fmt(best.v, 1)))}</text>`;
  const endLabels = points.length > 1
    ? `<text class="spark-label" x="${labelX(fx)}" y="${(h - 3).toFixed(1)}" text-anchor="middle">${esc(fmt(first.v, 1))}</text>
       <text class="spark-label end" x="${labelX(lx)}" y="${(h - 3).toFixed(1)}" text-anchor="middle">${esc(fmt(last.v, 1))} kg</text>`
    : `<text class="spark-label end" x="${labelX(lx)}" y="${(h - 3).toFixed(1)}" text-anchor="middle">${esc(fmt(last.v, 1))} kg</text>`;
  const aria = t().sparkAria(ex.name, points.length, fmt(first.v, 1), fmt(last.v, 1), fmt(best.v, 1), ex.statusLabel || "");
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(aria)}">
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${c}" stop-opacity="0.38"></stop>
      <stop offset="100%" stop-color="${c}" stop-opacity="0.02"></stop>
    </linearGradient></defs>
    ${grid}${shapes}${dots}
    <path class="spark-best" d="M${bx.toFixed(1)},${(by - 6).toFixed(1)} l4.5,6 l-4.5,6 l-4.5,-6 Z"
      fill="${c}" stroke="#0a0d12" stroke-width="1.6"></path>
    ${bestLabel}
    <circle class="spark-pulse" cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="5" fill="none" stroke="${c}"></circle>
    <circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="4.5" fill="${c}" stroke="#0a0d12" stroke-width="2"></circle>
    ${endLabels}
  </svg>`;
}
function renderPlateaus() {
  const exercises = state.data?.exercises || [];
  if (!exercises.length) {
    $("#plateauGrid").innerHTML = `<div class="card empty">${esc(t().noExercises)}</div>`;
    return;
  }
  const tagTone = { up: "lime", flat: "amber", down: "red" };
  const arrows = { up: "▲ ", flat: "▬ ", down: "▼ " };
  $("#plateauGrid").innerHTML = exercises.map((ex, i) => {
    const delta = typeof ex.deltaKg === "number"
      ? ` · <span class="${deltaClass(ex.deltaKg)}">${esc(t().deltaQuarter(fmtSigned(ex.deltaKg)))}</span>` : "";
    const pts = sparkPoints(ex);
    const firstWhen = pts.length ? t().sparkWhen(pts[0].daysAgo) : t().weeksAgo12;
    const lastWhen = pts.length ? t().sparkWhen(pts[pts.length - 1].daysAgo) : t().today;
    const hasGap = pts.some((p, j) => j > 0 && pts[j - 1].daysAgo - p.daysAgo > 21);
    const note = pts.length < 3
      ? `<div class="spark-note">${esc(t().sparkFew(pts.length))}</div>`
      : hasGap ? `<div class="spark-note">${esc(t().sparkGap)}</div>` : "";
    return `<article class="card ex-card" style="--d:${i * 80}ms">
      <div class="top">
        <div><h3>${esc(ex.name)}</h3><p class="hint">${esc(t().e1rm)}</p></div>
        <span class="tag ${tagTone[ex.status] || "blue"}">${arrows[ex.status] || ""}${esc(ex.statusLabel)}</span>
      </div>
      <div class="now">${esc(fmt(ex.now, 1))} <small>kg${delta}</small></div>
      ${sparkline(ex, i)}
      <div class="weeks"><span>${esc(firstWhen)}</span><span>${esc(lastWhen)}</span></div>
      ${note}
      <div class="suggest">${bold(ex.suggest)}</div>
    </article>`;
  }).join("");
}

/* ---------------- gauges (readiness + shame) ---------------- */
/* Semicircular arc gauge, value 0-100. Gradient runs low -> high with
   the stops given; the arc animates via stroke-dashoffset after insert
   (call animateGauges once the markup is in the DOM). */
const GAUGE_LEN = 201.1; // pi * 64
function gaugeSVG({ value, unit, word, stops, aria, id }) {
  const v = clamp(value, 0, 100);
  const ticks = [0, 25, 50, 75, 100].map((tv) => {
    const a = Math.PI * (1 - tv / 100);
    const x1 = 80 + 52 * Math.cos(a), y1 = 84 - 52 * Math.sin(a);
    const x2 = 80 + 58 * Math.cos(a), y2 = 84 - 58 * Math.sin(a);
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" class="gauge-tick"></line>`;
  }).join("");
  const stopTags = stops.map(([off, color]) =>
    `<stop offset="${off}%" stop-color="${color}"></stop>`).join("");
  return `<div class="gauge-box"><svg class="gauge-svg" viewBox="0 0 160 100" role="img" aria-label="${esc(aria)}">
    <defs><linearGradient id="gaugeGrad-${id}" x1="0" y1="0" x2="1" y2="0">${stopTags}</linearGradient></defs>
    <path d="M16 84 A64 64 0 0 1 144 84" fill="none" class="gauge-track"></path>
    <path class="gauge-arc" data-value="${v}" d="M16 84 A64 64 0 0 1 144 84" fill="none"
      stroke="url(#gaugeGrad-${id})" stroke-dasharray="${GAUGE_LEN}"
      stroke-dashoffset="${GAUGE_LEN}"></path>
    ${ticks}
    <text x="16" y="98" text-anchor="middle" class="gauge-scale">0</text>
    <text x="80" y="44" text-anchor="middle" class="gauge-scale">50</text>
    <text x="144" y="98" text-anchor="middle" class="gauge-scale">100</text>
    <text x="80" y="76" text-anchor="middle" class="gauge-value">${esc(fmt(v))}<tspan class="gauge-unit">${esc(unit)}</tspan></text>
  </svg>${word ? `<div class="gauge-word-html">${esc(word)}</div>` : ""}</div>`;
}
function animateGauges(root = document) {
  root.querySelectorAll(".gauge-arc").forEach((arc) => {
    const v = clamp(arc.dataset.value, 0, 100);
    requestAnimationFrame(() => {
      arc.style.strokeDashoffset = (GAUGE_LEN * (1 - v / 100)).toFixed(1);
    });
  });
}

/* ---------------- render: fatigue ---------------- */
function renderFatigue() {
  const f = state.data?.fatigue || {};
  const readiness = Math.round(clamp(f.readiness, 0, 100));
  $("#readinessGauge").innerHTML = gaugeSVG({
    value: readiness,
    unit: "/100",
    word: f.label || "",
    stops: [[0, "#ff5a6e"], [45, "#ffb02e"], [75, "#b8e62e"], [100, "#b8e62e"]],
    aria: t().gaugeAria(readiness, f.label || ""),
    id: "readiness",
  });
  animateGauges($("#readinessGauge"));
  $("#fatigueSignals").innerHTML = (f.signals || []).map(([k, v]) =>
    `<div class="signal"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("");
  renderVolume(f);
}

function renderVolume(f) {
  const volumes = f.weeklyVolumeT || [];
  const deload = new Set(f.deloadWeeks || []);
  const max = Math.max(1, ...volumes);
  const peakIdx = volumes.indexOf(Math.max(...volumes, 0));
  const currentIdx = volumes.length - 1;
  const tagsFor = (i) => [
    i === currentIdx ? t().volCurrent : null,
    i === peakIdx && volumes[i] > 0 ? t().volPeak : null,
    deload.has(i) ? t().volDeload : null,
  ].filter(Boolean).join(" · ");
  const readout = $("#volumeReadout");
  const showReadout = (i) => {
    if (!readout || i < 0 || i >= volumes.length) return;
    readout.textContent = t().volReadout(
      t().volWeekLabel(volumes.length - 1 - i), fmt(volumes[i], 1), tagsFor(i));
    document.querySelectorAll("#volumeBars .volbar").forEach((b, j) =>
      b.classList.toggle("selected", j === i));
  };
  $("#volumeBars").innerHTML = volumes.map((v, i) => {
    const cls = [
      deload.has(i) ? "deload" : "",
      i === currentIdx ? "current" : "",
      i === peakIdx && v > 0 && i !== currentIdx ? "peak" : "",
    ].join(" ").trim();
    const label = t().volWeekLabel(volumes.length - 1 - i);
    return `<button type="button" class="volbar ${cls}" data-i="${i}"
        style="--h:${Math.round(clamp(v / max, 0.04, 1) * 100)}%;--d:${i * 45}ms"
        title="${esc(t().weekTitle(i + 1, fmt(v, 1), deload.has(i)))}"
        aria-label="${esc(t().volAria(label, fmt(v, 1), tagsFor(i)))}">
        <i aria-hidden="true"></i></button>`;
  }).join("");
  $("#volumeLegend").innerHTML = `
    <span><i class="sw current"></i>${esc(t().volCurrent)}</span>
    <span><i class="sw peak"></i>${esc(t().volPeak)}</span>
    <span><i class="sw deload"></i>${esc(t().volDeload)}</span>`;
  document.querySelectorAll("#volumeBars .volbar").forEach((btn) => {
    const i = Number(btn.dataset.i);
    btn.addEventListener("click", () => showReadout(i));
    btn.addEventListener("mouseenter", () => showReadout(i));
    btn.addEventListener("focus", () => showReadout(i));
  });
  showReadout(currentIdx);
}

/* ---------------- render: skip detector ---------------- */
function shamePct(detector) {
  const raw = Number(detector?.shame) || 0;
  return Math.round(clamp(raw <= 1 ? raw * 100 : raw, 0, 100));
}
function renderDetector() {
  const d = state.data?.detector || {};
  const shame = shamePct(d);
  $("#detectorCard").innerHTML = `
    <div class="tag red">${esc(t().verdict)}</div>
    <h3 style="margin-top:12px;font-size:1.25rem">${esc(d.headline)}</h3>
    <div class="days" style="margin-top:10px">${d.days == null ? "—" : esc(fmt(d.days))}
      <small>${d.days == null ? "" : esc(t().daysWithout(d.group || ""))}</small></div>
    <blockquote>“${esc(d.roast)}”</blockquote>
    <div class="shame-gauge">
      <div class="shame-label">${esc(t().shameLevel)}</div>
      ${gaugeSVG({
        value: shame,
        unit: "%",
        word: t().shameWord(shame),
        stops: [[0, "#b8e62e"], [50, "#ffb02e"], [100, "#ff5a6e"]],
        aria: `${t().shameLevel}: ${shame}% — ${t().shameWord(shame)}`,
        id: "shame",
      })}
    </div>
    <div class="share-actions">
      <button type="button" class="btn" id="copyRoast">${esc(t().copyRoast)}</button>
      <a class="btn btn-lime" href="#next">${esc(t().acceptTrain)}</a>
    </div>`;
  $("#copyRoast").addEventListener("click", () =>
    copyText(d.days == null
      ? `${d.headline} ${d.roast} #CoachCheck`
      : t().roastCopyText({ days: d.days, group: d.group, shame, roast: d.roast }),
      t().roastCopied));
  animateGauges($("#detectorCard"));
  $("#suspectList").innerHTML = (state.data?.suspects || []).map((s, i) => {
    const tone = s.days >= 14 ? "red" : s.days >= 7 ? "amber" : "lime";
    const icon = s.days >= 14 ? "🕵️" : s.days >= 7 ? "👀" : "✅";
    /* Severity bar saturates at 30 days so "never" doesn't flatten the rest. */
    const severity = clamp(((Number(s.days) || 0) / 30) * 100, 6, 100);
    return `<div class="suspect" style="--d:${i * 80}ms">
      <div class="who"><b>${icon} ${esc(s.group)}</b><span>${esc(s.note)}</span>
        <div class="suspect-bar" role="img"
             aria-label="${esc(s.group)}: ${esc(s.when)} — ${esc(t().lastReal)}">
          <i class="tone-${tone}" style="--w:${severity.toFixed(0)}%"></i>
        </div></div>
      <div class="when" style="color:var(--${tone})">${esc(s.when)}
        <span>${esc(t().lastReal)}</span></div>
    </div>`;
  }).join("");
}

/* ---------------- render: next session ---------------- */
function renderNextSession() {
  const ns = state.data?.nextSession || {};
  $("#nextSessionTitle").textContent = ns.title || "";
  $("#nextSessionSubtitle").textContent = ns.subtitle || "";
  $("#nextSession").innerHTML = (ns.items || []).map(([name, detail, why], i) => `
    <li><span class="n" aria-hidden="true">${i + 1}</span>
      <div><b>${esc(name)}</b><span>${esc(detail)}</span></div>
      <span class="why">${esc(why)}</span></li>`).join("");
}

/* ---------------- render: recap + share card ---------------- */
function renderRecap() {
  const r = state.data?.recap || {};
  const perWeek = r.workouts ? fmt(r.workouts / 52, 1) : "0";
  const stats = [
    [t().recapWorkouts, fmt(r.workouts), t().recapWorkoutsHint(perWeek)],
    [t().recapVolume, `${fmt(r.volumeT)}${t().unitTonnes}`, t().recapVolumeHint],
    [t().recapHours, `${fmt(r.hours)} h`, t().recapHoursHint(fmt((r.hours || 0) / 24, 0))],
    [t().recapPrs, `${fmt(r.prs)}${t().unitPrs}`, ""],
    [t().recapFavorite, r.topExercise || "—", t().recapFavoriteHint(fmt(r.topExerciseSessions))],
    [t().recapStreak, `${fmt(r.bestStreak)}${t().unitDays}`, t().recapStreakHint(r.favoriteDay || "—")],
  ];
  const accents = ["var(--blue)", "var(--violet)", "var(--amber)", "var(--lime)", "var(--blue)", "var(--lime)"];
  $("#recapStats").innerHTML = stats.map(([label, value, hint], i) => `
    <div class="card stat-card" style="--accent:${accents[i % accents.length]};--d:${i * 60}ms"><div class="label">${esc(label)}</div>
      <div class="value" style="${String(value).length > 9 ? "font-size:1.7rem" : ""}">${esc(value)}</div>
      ${hint ? `<p class="hint">${esc(hint)}</p>` : ""}</div>`).join("");
  $("#heatmapTitle").textContent = t().heatmapTitle(r.year ?? "");
  const levels = (r.heatmap || []).slice(0, 364);
  const activeDays = levels.filter((l) => l > 0).length;
  const heatmap = $("#heatmap");
  heatmap.setAttribute("aria-label", t().heatmapAria(r.year ?? "", activeDays, levels.length || 364));
  /* Dates are derived exactly like the backend builds the grid:
     Monday of the current week (UTC) minus 51 weeks, day by day.
     meta.generatedAt anchors "today" to the analysis, not the clock. */
  const DAY = 86400000;
  const anchor = new Date(state.data?.meta?.generatedAt || Date.now());
  const anchorDay = Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), anchor.getUTCDate());
  const monday = anchorDay - ((anchor.getUTCDay() + 6) % 7) * DAY;
  const startMonday = monday - 51 * 7 * DAY;
  const levelLabels = [t().heatRest, t().heatLight, t().heatNormal, t().heatPr];
  const dateFmt = new Intl.DateTimeFormat(t().locale,
    { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const monthFmt = new Intl.DateTimeFormat(t().locale, { month: "short", timeZone: "UTC" });
  /* Month labels: one per week column, shown when the month changes. */
  let lastMonth = -1;
  $("#heatmapMonths").innerHTML = Array.from({ length: 52 }, (_, week) => {
    const d = new Date(startMonday + week * 7 * DAY);
    if (d.getUTCMonth() === lastMonth) return "<span></span>";
    lastMonth = d.getUTCMonth();
    return `<span>${esc(monthFmt.format(d).replace(".", ""))}</span>`;
  }).join("");
  /* 364 levels, week by week: grid flows down 7 rows, then next column. */
  heatmap.innerHTML = levels.map((level, i) => {
    const l = Math.round(clamp(level, 0, 3));
    const date = startMonday + i * DAY;
    const title = t().heatCell(dateFmt.format(new Date(date)), levelLabels[l]);
    const cls = [l ? `l${l}` : "", date === anchorDay ? "today" : ""].join(" ").trim();
    return `<i${cls ? ` class="${cls}"` : ""} title="${esc(title)}"></i>`;
  }).join("");
  $("#heatmapLegend").innerHTML = `
    <span>${esc(t().heatLess)}</span>
    <span class="heat-scale" aria-hidden="true"><i></i><i class="l1"></i><i class="l2"></i><i class="l3"></i></span>
    <span>${esc(t().heatMore)}</span>`;
  /* Start scrolled to the most recent weeks on narrow screens. */
  const wrap = $("#heatmapWrap");
  if (wrap) wrap.scrollLeft = wrap.scrollWidth;
  $("#shareCard").innerHTML = `
    <div class="sc-top">
      <span class="logo" style="font-size:.95rem">
        <span class="mark" style="width:28px;height:28px;font-size:.85rem" aria-hidden="true">✓</span>Coach<em>Check</em>
      </span>
      <span class="sc-year">Recap ${esc(r.year ?? "")}</span>
    </div>
    <h3>${esc(r.headline)}</h3>
    <p class="sc-sub">${esc(t().shareSub)}</p>
    <div class="sc-grid">${(r.share || []).slice(0, 4).map(([v, l]) =>
      `<div><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join("")}</div>
    <div class="sc-foot"><span>Coach Check · Hevy Labs</span><span>#YearInLifting</span></div>`;
}

function renderAll() {
  renderAuth();
  renderMeta();
  renderKpis();
  renderInsights();
  renderMuscles();
  renderPlateaus();
  renderFatigue();
  renderDetector();
  renderNextSession();
  renderRecap();
}

/* ---------------- share card PNG (canvas, 1080×1350 = 4:5) ---------------- */
function wrapLines(ctx, text, maxWidth) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = candidate;
  }
  if (line) lines.push(line);
  return lines;
}
function downloadShareCard() {
  const r = state.data?.recap;
  if (!r) return;
  const c = document.createElement("canvas");
  c.width = 1080; c.height = 1350;
  const x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, 700, 1350);
  g.addColorStop(0, "#132a57"); g.addColorStop(0.55, "#0c1526"); g.addColorStop(1, "#16220c");
  x.fillStyle = g; x.fillRect(0, 0, 1080, 1350);
  const glow = x.createRadialGradient(980, 60, 40, 980, 60, 520);
  glow.addColorStop(0, "rgba(184,230,46,.4)"); glow.addColorStop(1, "rgba(184,230,46,0)");
  x.fillStyle = glow; x.fillRect(0, 0, 1080, 1350);

  x.fillStyle = "#eef2f8"; x.font = "800 44px Arial";
  x.fillText("✓ Coach", 70, 110);
  const coachW = x.measureText("✓ Coach").width;
  x.fillStyle = "#b8e62e"; x.fillText("Check", 70 + coachW, 110);
  x.font = "800 30px Arial"; x.textAlign = "right";
  x.fillText(`RECAP ${r.year ?? ""}`, 1010, 110); x.textAlign = "left";

  /* Headline from the backend, shrunk until it fits in 3 lines. */
  let fontSize = 54, lines = [];
  for (const size of [88, 76, 64, 54]) {
    fontSize = size;
    x.font = `850 ${size}px Arial`;
    lines = wrapLines(x, r.headline, 940);
    if (lines.length <= 3) break;
  }
  if (lines.length > 4) lines = [...lines.slice(0, 3), `${lines[3]}…`];
  const lineHeight = Math.round(fontSize * 1.16);
  x.fillStyle = "#eef2f8";
  lines.forEach((line, i) => x.fillText(line, 70, 290 + i * lineHeight));
  const subY = 290 + lines.length * lineHeight + 26;
  x.fillStyle = "#b9c7dd"; x.font = "400 36px Arial";
  wrapLines(x, t().shareSub, 940).slice(0, 2)
    .forEach((line, i) => x.fillText(line, 70, subY + i * 46));
  if (state.mode === "live" && state.username) {
    x.fillStyle = "#b8e62e"; x.font = "700 32px Arial";
    x.fillText(`@${state.username}`, 70, subY + 108);
  }

  (r.share || []).slice(0, 4).forEach(([v, l], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const bx = 70 + col * 480, by = 790 + row * 205;
    x.fillStyle = "rgba(255,255,255,.07)";
    x.beginPath();
    if (x.roundRect) x.roundRect(bx, by, 440, 165, 28); else x.rect(bx, by, 440, 165);
    x.fill();
    x.strokeStyle = "rgba(255,255,255,.16)"; x.stroke();
    x.fillStyle = "#eef2f8"; x.font = "850 60px Arial";
    x.fillText(String(v), bx + 34, by + 80, 380);
    x.fillStyle = "#a9bad2"; x.font = "700 26px Arial";
    x.fillText(String(l).toUpperCase(), bx + 34, by + 126, 380);
  });
  x.fillStyle = "#8fa3bf"; x.font = "400 32px Arial";
  x.fillText("Coach Check · Hevy Labs", 70, 1278);
  x.textAlign = "right"; x.fillText("#YearInLifting", 1010, 1278); x.textAlign = "left";

  const a = document.createElement("a");
  a.download = `coach-check-recap-${r.year ?? "year"}.png`;
  a.href = c.toDataURL("image/png");
  a.click();
  toast(t().cardDownloaded);
}

/* ---------------- data loading ---------------- */
function setData(data) {
  state.data = data;
  state.mode = data?.meta?.mode === "live" ? "live" : "demo";
  if (data?.meta?.username && !state.username) state.username = data.meta.username;
  renderAll();
}

async function loadDemo(lang, bannerKind, seq) {
  const demo = await fetchDemoChecked(lang);
  if (seq !== state.loadSeq) return false; // a newer load superseded this one
  setData(demo);
  renderBanner(bannerKind || "demo", () => load());
  return true;
}

/* Every load takes a sequence number and captures the language up front.
   Starting a new load (e.g. toggling EN/PT while a slow analysis is in
   flight) supersedes the previous one instead of being ignored: stale
   responses are discarded and only the newest load renders. */
async function load() {
  const seq = ++state.loadSeq;
  const lang = state.lang;
  const current = () => seq === state.loadSeq;
  setBusy(true);
  if (!state.data) showSkeletons();
  renderBanner("loading");
  try {
    let me = null;
    try { me = await apiMe(); } catch (e) { /* fall through to demo */ }
    if (!current()) return;
    state.connected = Boolean(me?.connected);
    state.username = me?.username || null;
    state.profilePic = me?.profilePic || null;
    renderAuth();

    if (state.connected) {
      try {
        const analysis = await fetchAnalysisChecked(lang);
        if (!current()) return;
        setData(analysis);
        renderBanner("live");
        return;
      } catch (e) {
        if (!current()) return;
        /* If we already have an analysis on screen in the other
           language, keep it but say so clearly — never leave wrong-
           language copy unexplained. With nothing on screen, fall
           back to demo with the error banner, as before. */
        if (state.data && state.data.meta?.lang && state.data.meta.lang !== lang) {
          renderBanner("error-lang", () => load());
          return;
        }
        try {
          await loadDemo(lang, "error-live", seq);
        } catch (demoError) {
          if (current()) renderBanner("error-demo", () => load());
        }
        return;
      }
    }
    try {
      await loadDemo(lang, "demo", seq);
    } catch (e) {
      if (current()) renderBanner("error-demo", () => load());
    }
  } finally {
    if (current()) {
      setBusy(false);
      renderAuth();
    }
  }
}

async function refreshAnalysis() {
  if (!state.connected) return;
  const seq = ++state.loadSeq;
  const lang = state.lang;
  const current = () => seq === state.loadSeq;
  setBusy(true);
  const btn = $("#heroRefresh");
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner dark" aria-hidden="true"></span> ${esc(t().refreshing)}`;
  }
  try {
    const analysis = await fetchAnalysisChecked(lang, true);
    if (!current()) return;
    setData(analysis);
    renderBanner("live");
    toast(t().refreshedToast);
  } catch (e) {
    if (current()) toast(t().refreshFailedToast); // keep previous analysis
  } finally {
    if (current()) {
      setBusy(false);
      renderAuth();
    }
  }
}

async function disconnect() {
  const seq = ++state.loadSeq;
  const lang = state.lang;
  const current = () => seq === state.loadSeq;
  setBusy(true);
  try {
    await fetchJSON("/oauth/logout", { method: "POST" });
    if (!current()) return;
    state.connected = false;
    state.username = null;
    state.profilePic = null;
    state.applied.clear();
    renderAuth();
    try {
      await loadDemo(lang, "demo", seq);
    } catch (e) {
      if (current()) renderBanner("error-demo", () => load());
    }
    if (current()) toast(t().disconnectedToast);
  } catch (e) {
    if (current()) toast(t().logoutFailedToast);
  } finally {
    if (current()) {
      setBusy(false);
      renderAuth();
    }
  }
}

/* ---------------- interactions ---------------- */
function initInteractions() {
  $("#periodPicker").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-period]");
    if (!btn) return;
    state.period = btn.dataset.period;
    document.querySelectorAll("#periodPicker button").forEach((b) => {
      const on = b === btn;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    });
    if (state.data) renderKpis();
  });

  document.querySelectorAll(".lang-toggle button").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.lang === state.lang) return;
      /* Never ignore the click because a load is in flight: the new
         load supersedes the old one (see loadSeq in load()). */
      state.lang = btn.dataset.lang;
      localStorage.setItem("coach-check-lang", state.lang);
      applyStaticText();
      load(); // re-request the analysis copy in the new language
    });
  });

  $("#copySession").addEventListener("click", () => {
    const ns = state.data?.nextSession;
    if (!ns) return;
    const lines = [ns.title, ns.subtitle, "",
      ...(ns.items || []).map(([name, detail], i) => `${i + 1}. ${name} — ${detail}`),
      "", "— Coach Check"];
    copyText(lines.join("\n"), t().sessionCopied);
  });
  $("#downloadCard").addEventListener("click", downloadShareCard);
  $("#copyCaption").addEventListener("click", () => {
    const r = state.data?.recap;
    if (!r) return;
    copyText(t().captionText({
      workouts: fmt(r.workouts), volumeT: fmt(r.volumeT), prs: fmt(r.prs),
    }), t().captionCopied);
  });

  /* Active nav link while scrolling */
  const links = [...document.querySelectorAll("#mainNav a")];
  const byId = (id) => links.find((a) => a.getAttribute("href") === `#${id}`);
  const obs = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (en.isIntersecting) {
        links.forEach((a) => a.classList.remove("active"));
        const link = byId(en.target.id);
        if (link) link.classList.add("active");
      }
    });
  }, { rootMargin: "-40% 0px -55% 0px" });
  ["insights", "muscles", "plateaus", "detector", "recap"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) obs.observe(el);
  });
}

/* ---------------- boot ---------------- */
(async function init() {
  /* OAuth return flags: toast once, then clean the query string. */
  const params = new URLSearchParams(window.location.search);
  let pendingToast = null;
  if (params.get("connected") === "1") pendingToast = "connected";
  else if (params.get("error") === "denied") pendingToast = "denied";
  if (pendingToast) {
    params.delete("connected");
    params.delete("error");
    const query = params.toString();
    window.history.replaceState(null, "",
      window.location.pathname + (query ? `?${query}` : "") + window.location.hash);
  }

  applyStaticText();
  initInteractions();
  showSkeletons();
  await load();

  if (pendingToast === "denied") toast(t().deniedToast);
  else if (pendingToast === "connected" && state.mode === "live") {
    toast(t().connectedToast);
  }
})();
