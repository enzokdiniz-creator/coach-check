// Coach Check — Cloudflare Worker: OAuth Hevy (somente leitura) + API JSON.
// Frontend estático fica em ./public via binding ASSETS; este Worker
// intercepta /oauth/*, /api/* e também /, /index.html, /privacy.html,
// /app.js e /styles.css (run_worker_first no wrangler.toml) para servir os assets
// com headers de cache corretos: HTML sempre revalidado (nunca preso numa
// versão antiga após deploy) e JS/CSS com ?v= imutáveis por um ano.
//
// Segredos: HEVY_CLIENT_SECRET vem de secret da hospedagem (nunca do repo).
// Tokens ficam só no KV, server-side; o cookie carrega um id de sessão
// assinado com HMAC (chave = HEVY_CLIENT_SECRET). Nada de token no cliente.
//
// Limitação conhecida: KV é eventualmente consistente e sem lock, então
// duas requisições simultâneas com access token vencido podem tentar
// refresh ao mesmo tempo; como o refresh token da Hevy é de uso único e
// rotaciona, uma delas pode falhar e o usuário precisa reconectar. O
// cache de análise (15 min) torna isso raro na prática.

import { analyzeTraining } from "./analysis.js";
import { buildDemoData } from "./demo.js";

const HEVY_AUTHORIZE_URL = "https://hevy.com/oauth/authorize";
const HEVY_TOKEN_URL = "https://hevy.com/api/token";
const HEVY_API_BASE = "https://api.hevyapp.com/v1";
const DEFAULT_CLIENT_ID = "4ef6d8ee46c358f9ff94cb55f16b5632";

const SESSION_COOKIE = "cc_session";
const SESSION_TTL_SECONDS = 30 * 24 * 3600;
const STATE_TTL_SECONDS = 600;
const ANALYSIS_CACHE_TTL_SECONDS = 15 * 60;
const TEMPLATES_CACHE_TTL_SECONDS = 24 * 3600;
const MAX_WORKOUT_PAGES = 40; // pageSize 10 -> até 400 treinos
const WORKOUT_HISTORY_DAYS = 400;

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders,
    },
  });
}

function errorJson(error, status) {
  return json({ error }, status);
}

function redirect(location, extraHeaders = {}) {
  return new Response(null, {
    status: 302,
    headers: { location, "cache-control": "no-store", ...extraHeaders },
  });
}

function randomToken(bytes = 32) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return base64UrlEncode(buf);
}

function base64UrlEncode(buf) {
  let binary = "";
  for (const byte of buf) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hmacSign(secret, value) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return base64UrlEncode(new Uint8Array(sig));
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function parseCookies(request) {
  const header = request.headers.get("cookie") || "";
  const cookies = {};
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    cookies[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
  }
  return cookies;
}

function sessionCookieHeader(value, maxAge = SESSION_TTL_SECONDS) {
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

// Lê e valida a sessão do cookie. Retorna { id, session } ou null.
async function readSession(request, env) {
  if (!env.HEVY_CLIENT_SECRET) return null;
  const raw = parseCookies(request)[SESSION_COOKIE];
  if (!raw) return null;
  const dot = raw.lastIndexOf(".");
  if (dot <= 0) return null;
  const id = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const expected = await hmacSign(env.HEVY_CLIENT_SECRET, id);
  if (!timingSafeEqual(sig, expected)) return null;
  const stored = await env.COACH_CHECK_KV.get(`session:${id}`);
  if (!stored) return null;
  try {
    return { id, session: JSON.parse(stored) };
  } catch {
    return null;
  }
}

async function saveSession(env, id, session) {
  await env.COACH_CHECK_KV.put(`session:${id}`, JSON.stringify(session), {
    expirationTtl: SESSION_TTL_SECONDS,
  });
}

async function exchangeToken(env, params) {
  const body = new URLSearchParams({
    ...params,
    client_id: env.HEVY_CLIENT_ID || DEFAULT_CLIENT_ID,
    client_secret: env.HEVY_CLIENT_SECRET,
  });
  const res = await fetch(HEVY_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  if (!data || !data.access_token || !data.refresh_token) return null;
  return data;
}

function sessionFromTokenResponse(data, previous = {}) {
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
    userId: data.user_id ?? previous.userId ?? null,
    username: data.username ?? previous.username ?? null,
    profilePic: data.profile_pic ?? previous.profilePic ?? null,
  };
}

// Garante access token válido; se faltar <60s, faz refresh e salva o
// refresh token rotacionado no KV ANTES de usar o novo access token.
// Retorna a sessão atualizada ou null se o refresh falhar.
async function ensureFreshSession(env, id, session) {
  if (session.expiresAt - Date.now() >= 60000) return session;
  const data = await exchangeToken(env, {
    grant_type: "refresh_token",
    refresh_token: session.refreshToken,
  });
  if (!data) return null;
  const updated = sessionFromTokenResponse(data, session);
  await saveSession(env, id, updated);
  return updated;
}

async function hevyGet(accessToken, path) {
  const res = await fetch(`${HEVY_API_BASE}${path}`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const err = new Error(`hevy_api_${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

async function fetchWorkouts(accessToken) {
  const cutoff = Date.now() - WORKOUT_HISTORY_DAYS * 86400000;
  const workouts = [];
  let truncated = false;
  for (let page = 1; page <= MAX_WORKOUT_PAGES; page += 1) {
    const data = await hevyGet(accessToken, `/workouts?page=${page}&pageSize=10`);
    const batch = data.workouts || [];
    workouts.push(...batch);
    const pageCount = Number(data.page_count) || page;
    if (page >= pageCount || batch.length === 0) break;
    const oldestInBatch = Math.min(
      ...batch.map((w) => Date.parse(w.start_time) || Infinity),
    );
    if (oldestInBatch < cutoff) break;
    if (page === MAX_WORKOUT_PAGES) truncated = true;
  }
  return { workouts, truncated };
}

async function fetchTemplates(env, session) {
  const cacheKey = session.userId ? `templates:${session.userId}` : null;
  if (cacheKey) {
    const cached = await env.COACH_CHECK_KV.get(cacheKey);
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch {
        // cache corrompido: busca de novo abaixo
      }
    }
  }
  const templates = [];
  for (let page = 1; page <= 50; page += 1) {
    const data = await hevyGet(session.accessToken, `/exercise_templates?page=${page}&pageSize=100`);
    const batch = data.exercise_templates || [];
    templates.push(...batch);
    const pageCount = Number(data.page_count) || page;
    if (page >= pageCount || batch.length === 0) break;
  }
  if (cacheKey) {
    await env.COACH_CHECK_KV.put(cacheKey, JSON.stringify(templates), {
      expirationTtl: TEMPLATES_CACHE_TTL_SECONDS,
    });
  }
  return templates;
}

function missingSecret() {
  return errorJson(
    "server_not_configured: HEVY_CLIENT_SECRET is not set on the hosting environment",
    500,
  );
}

async function handleLogin(request, env) {
  if (!env.HEVY_CLIENT_SECRET) return missingSecret();
  const url = new URL(request.url);
  const state = randomToken();
  await env.COACH_CHECK_KV.put(`state:${state}`, "1", {
    expirationTtl: STATE_TTL_SECONDS,
  });
  const authorize = new URL(HEVY_AUTHORIZE_URL);
  authorize.searchParams.set("client_id", env.HEVY_CLIENT_ID || DEFAULT_CLIENT_ID);
  authorize.searchParams.set("redirect_uri", `${url.origin}/oauth/callback`);
  authorize.searchParams.set("state", state);
  return redirect(authorize.toString());
}

async function handleCallback(request, env) {
  if (!env.HEVY_CLIENT_SECRET) return missingSecret();
  const url = new URL(request.url);
  const oauthError = url.searchParams.get("error");
  if (oauthError === "access_denied") return redirect("/?error=denied");
  if (oauthError) return redirect("/?error=oauth");

  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  if (!state || !code) return errorJson("missing_state_or_code", 400);
  const storedState = await env.COACH_CHECK_KV.get(`state:${state}`);
  await env.COACH_CHECK_KV.delete(`state:${state}`); // uso único, válido ou não
  if (!storedState) return errorJson("invalid_state", 400);

  const data = await exchangeToken(env, {
    grant_type: "authorization_code",
    code,
  });
  if (!data) return errorJson("token_exchange_failed", 502);

  const id = randomToken();
  await saveSession(env, id, sessionFromTokenResponse(data));
  const cookieValue = `${id}.${await hmacSign(env.HEVY_CLIENT_SECRET, id)}`;
  return redirect("/?connected=1", { "set-cookie": sessionCookieHeader(cookieValue) });
}

async function handleLogout(request, env) {
  const found = await readSession(request, env);
  if (found) await env.COACH_CHECK_KV.delete(`session:${found.id}`);
  return json({ ok: true }, 200, {
    "set-cookie": sessionCookieHeader("", 0),
  });
}

async function handleMe(request, env) {
  const found = await readSession(request, env);
  if (!found) return json({ connected: false }, 401);
  return json({
    connected: true,
    username: found.session.username ?? null,
    profilePic: found.session.profilePic ?? null,
  });
}

async function handleAnalysis(request, env) {
  if (!env.HEVY_CLIENT_SECRET) return missingSecret();
  const found = await readSession(request, env);
  if (!found) return json({ connected: false, error: "not_connected" }, 401);

  const url = new URL(request.url);
  const lang = url.searchParams.get("lang") === "pt" ? "pt" : "en";
  const forceRefresh = url.searchParams.get("refresh") === "1";
  const cacheKey = found.session.userId
    ? `analysis:${found.session.userId}:${lang}`
    : null;

  if (cacheKey && !forceRefresh) {
    const cached = await env.COACH_CHECK_KV.get(cacheKey);
    if (cached) {
      try {
        return json(JSON.parse(cached));
      } catch {
        // cache corrompido: recalcula abaixo
      }
    }
  }

  let session = await ensureFreshSession(env, found.id, found.session);
  if (!session) {
    await env.COACH_CHECK_KV.delete(`session:${found.id}`);
    return json({ connected: false, error: "session_expired" }, 401);
  }

  let workouts;
  let truncated;
  let templates;
  try {
    ({ workouts, truncated } = await fetchWorkouts(session.accessToken));
    templates = await fetchTemplates(env, session);
  } catch (err) {
    if (err.status === 401) {
      // Access token recusado apesar do prazo: tenta um refresh forçado.
      const forced = { ...session, expiresAt: 0 };
      session = await ensureFreshSession(env, found.id, forced);
      if (!session) {
        await env.COACH_CHECK_KV.delete(`session:${found.id}`);
        return json({ connected: false, error: "session_expired" }, 401);
      }
      try {
        ({ workouts, truncated } = await fetchWorkouts(session.accessToken));
        templates = await fetchTemplates(env, session);
      } catch {
        return errorJson("hevy_api_error", 502);
      }
    } else {
      return errorJson("hevy_api_error", 502);
    }
  }

  const result = analyzeTraining({
    workouts,
    templates,
    now: new Date(),
    lang,
    mode: "live",
    username: session.username ?? null,
    truncated,
  });

  if (cacheKey) {
    await env.COACH_CHECK_KV.put(cacheKey, JSON.stringify(result), {
      expirationTtl: ANALYSIS_CACHE_TTL_SECONDS,
    });
  }
  return json(result);
}

function handleDemo(request) {
  const url = new URL(request.url);
  const lang = url.searchParams.get("lang") === "pt" ? "pt" : "en";
  const now = new Date();
  const { workouts, templates } = buildDemoData(now);
  return json(
    analyzeTraining({ workouts, templates, now, lang, mode: "demo", username: null }),
  );
}

// Assets com cache controlado. O index.html referencia app.js/styles.css
// com ?v=<versão> (cache-busting): a URL versionada pode ficar imutável no
// navegador, e um deploy novo só precisa trocar o ?v= para o cliente pegar
// o arquivo novo. Sem ?v= (ou HTML), força revalidação — nunca serve uma
// versão velha do frontend depois de um deploy.
async function handleAsset(request, env) {
  const res = await env.ASSETS.fetch(request);
  const url = new URL(request.url);
  const versioned = url.searchParams.has("v");
  const isCode = url.pathname === "/app.js" || url.pathname === "/styles.css";
  const headers = new Headers(res.headers);
  headers.set(
    "cache-control",
    isCode && versioned
      ? "public, max-age=31536000, immutable"
      : "no-cache",
  );
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;
    try {
      if (pathname === "/oauth/login" && request.method === "GET") {
        return await handleLogin(request, env);
      }
      if (pathname === "/oauth/callback" && request.method === "GET") {
        return await handleCallback(request, env);
      }
      if (pathname === "/oauth/logout" && request.method === "POST") {
        return await handleLogout(request, env);
      }
      if (pathname === "/api/me" && request.method === "GET") {
        return await handleMe(request, env);
      }
      if (pathname === "/api/analysis" && request.method === "GET") {
        return await handleAnalysis(request, env);
      }
      if (pathname === "/api/demo" && request.method === "GET") {
        return handleDemo(request);
      }
      if (pathname.startsWith("/oauth/") || pathname.startsWith("/api/")) {
        return errorJson("not_found", 404);
      }
      if (env.ASSETS) return await handleAsset(request, env);
      return errorJson("not_found", 404);
    } catch {
      // Nunca vaza detalhe interno (nem token/segredo) para o cliente.
      return errorJson("internal_error", 500);
    }
  },
};
