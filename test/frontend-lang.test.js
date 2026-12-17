// Regressão: troca de idioma conectado (PT -> EN) precisa re-buscar a
// análise com lang=en e renderizar os textos gerados em inglês — inclusive
// quando o clique acontece com um load ainda em andamento (antes o clique
// era descartado silenciosamente por state.busy e os dados ficavam em PT).
// Roda public/app.js num DOM simulado mínimo, com fetch mockado servindo
// payloads reais de analyzeTraining (demo) em cada idioma.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { analyzeTraining } from "../src/analysis.js";
import { buildDemoData } from "../src/demo.js";

const appSource = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");

function payload(lang) {
  const now = new Date();
  const { workouts, templates } = buildDemoData(now);
  const data = analyzeTraining({ workouts, templates, now, lang, mode: "live", username: "enzo" });
  assert.equal(data.meta.lang, lang);
  return data;
}

function makeElement() {
  const el = {
    dataset: {},
    style: {},
    children: [],
    innerHTML: "",
    textContent: "",
    hidden: false,
    disabled: false,
    scrollLeft: 0,
    scrollWidth: 0,
    listeners: {},
    classList: {
      _set: new Set(),
      add(c) { this._set.add(c); },
      remove(c) { this._set.delete(c); },
      toggle(c, on) { if (on) this._set.add(c); else this._set.delete(c); },
      contains(c) { return this._set.has(c); },
    },
    setAttribute() {},
    getAttribute() { return null; },
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
    querySelector() { return makeElement(); },
    querySelectorAll() { return []; },
    closest() { return null; },
    click() { (this.listeners.click || []).forEach((fn) => fn({ target: this })); },
  };
  return el;
}

function boot({ holdFirstAnalysis = false } = {}) {
  const bySelector = new Map();
  const langButtons = ["en", "pt"].map((lang) => {
    const b = makeElement();
    b.dataset.lang = lang;
    return b;
  });
  const document = {
    documentElement: { lang: "" },
    querySelector(sel) {
      if (!bySelector.has(sel)) bySelector.set(sel, makeElement());
      return bySelector.get(sel);
    },
    querySelectorAll(sel) {
      if (sel === ".lang-toggle button") return langButtons;
      return [];
    },
    getElementById(id) { return this.querySelector(`#${id}`); },
    createElement() { return makeElement(); },
    body: makeElement(),
  };
  const requests = [];
  let releaseFirst = null;
  let analysisCalls = 0;
  const fetch = async (url) => {
    const u = String(url);
    requests.push(u);
    const json = (body) => ({ ok: true, status: 200, json: async () => body });
    if (u.startsWith("/api/me")) {
      return json({ connected: true, username: "enzo", profilePic: null });
    }
    if (u.startsWith("/api/analysis")) {
      analysisCalls += 1;
      const lang = new URL(u, "https://x").searchParams.get("lang");
      if (holdFirstAnalysis && analysisCalls === 1) {
        await new Promise((resolve) => { releaseFirst = resolve; });
      }
      return json(payload(lang));
    }
    throw new Error(`fetch inesperado: ${u}`);
  };
  const storage = new Map([["coach-check-lang", "pt"]]);
  const sandbox = {
    document,
    window: {
      location: { search: "", pathname: "/", hash: "", href: "" },
      history: { replaceState() {} },
    },
    localStorage: {
      getItem: (k) => storage.get(k) ?? null,
      setItem: (k, v) => storage.set(k, v),
    },
    fetch,
    navigator: {},
    IntersectionObserver: class { observe() {} },
    requestAnimationFrame: (fn) => fn(),
    URLSearchParams,
    AbortController,
    setTimeout,
    clearTimeout,
    console,
  };
  sandbox.window.document = document;
  vm.createContext(sandbox);
  vm.runInContext(appSource, sandbox);
  return { bySelector, langButtons, requests, releaseFirst: () => releaseFirst?.() };
}

const tick = () => new Promise((r) => setTimeout(r, 10));
async function until(fn, label) {
  for (let i = 0; i < 100; i += 1) {
    if (fn()) return;
    await tick();
  }
  throw new Error(`timeout esperando: ${label}`);
}

test("troca PT->EN conectado re-busca com lang=en e renderiza em inglês", async () => {
  const { bySelector, langButtons, requests } = boot();
  await until(
    () => bySelector.get("#detectorCard")?.innerHTML.includes("Veredito"),
    "análise inicial em PT",
  );
  assert.ok(requests.some((u) => u === "/api/analysis?lang=pt"), requests.join(","));

  langButtons[0].click(); // EN
  await until(
    () => bySelector.get("#detectorCard")?.innerHTML.includes("Verdict of the week"),
    "detector em EN após a troca",
  );
  assert.ok(requests.some((u) => u === "/api/analysis?lang=en"), requests.join(","));
  assert.ok(!bySelector.get("#insightList").innerHTML.includes("semanas"),
    "insights não podem continuar em PT");
});

test("clique em EN durante load em andamento não é ignorado", async () => {
  const { bySelector, langButtons, requests, releaseFirst } = boot({ holdFirstAnalysis: true });
  await until(
    () => requests.some((u) => u === "/api/analysis?lang=pt"),
    "primeiro load (PT) em andamento",
  );

  langButtons[0].click(); // EN, com o load PT ainda pendurado
  await until(
    () => requests.some((u) => u === "/api/analysis?lang=en"),
    "requisição lang=en mesmo com load em andamento",
  );
  await until(
    () => bySelector.get("#detectorCard")?.innerHTML.includes("Verdict of the week"),
    "detector em EN",
  );

  releaseFirst(); // a resposta PT atrasada chega depois e deve ser descartada
  await tick();
  await tick();
  assert.ok(bySelector.get("#detectorCard").innerHTML.includes("Verdict of the week"),
    "resposta antiga em PT não pode sobrescrever a nova em EN");
});
