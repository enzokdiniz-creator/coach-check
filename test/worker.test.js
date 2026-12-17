import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";

// KV em memória com a mesma interface usada pelo Worker.
function mockKv() {
  const store = new Map();
  return {
    store,
    async get(key) {
      return store.has(key) ? store.get(key) : null;
    },
    async put(key, value) {
      store.set(key, value);
    },
    async delete(key) {
      store.delete(key);
    },
  };
}

function mockEnv(overrides = {}) {
  return {
    HEVY_CLIENT_ID: "4ef6d8ee46c358f9ff94cb55f16b5632",
    HEVY_CLIENT_SECRET: "test-secret-not-real",
    COACH_CHECK_KV: mockKv(),
    ASSETS: {
      async fetch() {
        return new Response("static", { status: 200 });
      },
    },
    ...overrides,
  };
}

const ORIGIN = "https://coach.example.com";
const realFetch = globalThis.fetch;

beforeEach(() => {
  globalThis.fetch = async () => {
    throw new Error("fetch não mockado neste teste");
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

// Faz login+callback completos e devolve o header Cookie da sessão.
async function loginAndGetCookie(env) {
  const loginRes = await worker.fetch(new Request(`${ORIGIN}/oauth/login`), env);
  assert.equal(loginRes.status, 302);
  const authorize = new URL(loginRes.headers.get("location"));
  const state = authorize.searchParams.get("state");
  assert.ok(state);
  assert.equal(authorize.searchParams.get("redirect_uri"), `${ORIGIN}/oauth/callback`);

  globalThis.fetch = async (url, opts) => {
    assert.equal(String(url), "https://hevy.com/api/token");
    const body = new URLSearchParams(opts.body);
    assert.equal(body.get("grant_type"), "authorization_code");
    assert.equal(body.get("code"), "auth-code-123");
    return Response.json({
      access_token: "access-1",
      refresh_token: "refresh-1",
      expires_in: 3600,
      user_id: "user-42",
      username: "demo.lifter",
      profile_pic: "https://example.com/pic.jpg",
    });
  };
  const callbackRes = await worker.fetch(
    new Request(`${ORIGIN}/oauth/callback?code=auth-code-123&state=${state}`),
    env,
  );
  assert.equal(callbackRes.status, 302);
  assert.equal(callbackRes.headers.get("location"), "/?connected=1");
  const setCookie = callbackRes.headers.get("set-cookie");
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /Secure/);
  assert.match(setCookie, /SameSite=Lax/);
  // state é de uso único
  assert.equal(await env.COACH_CHECK_KV.get(`state:${state}`), null);
  return setCookie.split(";")[0];
}

test("login redireciona para authorize com state salvo no KV", async () => {
  const env = mockEnv();
  const res = await worker.fetch(new Request(`${ORIGIN}/oauth/login`), env);
  assert.equal(res.status, 302);
  const authorize = new URL(res.headers.get("location"));
  assert.equal(authorize.origin + authorize.pathname, "https://hevy.com/oauth/authorize");
  assert.equal(authorize.searchParams.get("client_id"), env.HEVY_CLIENT_ID);
  const state = authorize.searchParams.get("state");
  assert.equal(await env.COACH_CHECK_KV.get(`state:${state}`), "1");
});

test("callback troca code, cria sessão e seta cookie assinado", async () => {
  const env = mockEnv();
  const cookie = await loginAndGetCookie(env);
  const me = await worker.fetch(
    new Request(`${ORIGIN}/api/me`, { headers: { cookie } }),
    env,
  );
  assert.equal(me.status, 200);
  assert.deepEqual(await me.json(), {
    connected: true,
    username: "demo.lifter",
    profilePic: "https://example.com/pic.jpg",
  });
});

test("callback com access_denied redireciona para /?error=denied", async () => {
  const env = mockEnv();
  const res = await worker.fetch(
    new Request(`${ORIGIN}/oauth/callback?error=access_denied`),
    env,
  );
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "/?error=denied");
});

test("callback com state inválido é rejeitado", async () => {
  const env = mockEnv();
  const res = await worker.fetch(
    new Request(`${ORIGIN}/oauth/callback?code=x&state=forjado`),
    env,
  );
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, "invalid_state");
});

test("/api/me sem sessão (ou cookie adulterado) retorna 401", async () => {
  const env = mockEnv();
  const anon = await worker.fetch(new Request(`${ORIGIN}/api/me`), env);
  assert.equal(anon.status, 401);
  assert.deepEqual(await anon.json(), { connected: false });

  const forged = await worker.fetch(
    new Request(`${ORIGIN}/api/me`, { headers: { cookie: "cc_session=abc.def" } }),
    env,
  );
  assert.equal(forged.status, 401);
});

test("logout apaga sessão e cookie", async () => {
  const env = mockEnv();
  const cookie = await loginAndGetCookie(env);
  const res = await worker.fetch(
    new Request(`${ORIGIN}/oauth/logout`, { method: "POST", headers: { cookie } }),
    env,
  );
  assert.equal(res.status, 200);
  assert.match(res.headers.get("set-cookie"), /Max-Age=0/);
  const me = await worker.fetch(
    new Request(`${ORIGIN}/api/me`, { headers: { cookie } }),
    env,
  );
  assert.equal(me.status, 401);
});

test("refresh rotaciona e salva no KV antes de usar o novo access token", async () => {
  const env = mockEnv();
  const cookie = await loginAndGetCookie(env);
  // Vence o access token na sessão salva.
  const sessionKey = [...env.COACH_CHECK_KV.store.keys()].find((k) => k.startsWith("session:"));
  const session = JSON.parse(env.COACH_CHECK_KV.store.get(sessionKey));
  session.expiresAt = Date.now() - 1000;
  env.COACH_CHECK_KV.store.set(sessionKey, JSON.stringify(session));

  const calls = [];
  globalThis.fetch = async (url, opts = {}) => {
    const href = String(url);
    calls.push(href);
    if (href === "https://hevy.com/api/token") {
      const body = new URLSearchParams(opts.body);
      assert.equal(body.get("grant_type"), "refresh_token");
      assert.equal(body.get("refresh_token"), "refresh-1");
      return Response.json({
        access_token: "access-2",
        refresh_token: "refresh-2",
        expires_in: 3600,
        user_id: "user-42",
        username: "demo.lifter",
        profile_pic: null,
      });
    }
    // Ao chamar a API, o KV já precisa ter o refresh rotacionado salvo.
    const saved = JSON.parse(env.COACH_CHECK_KV.store.get(sessionKey));
    assert.equal(saved.refreshToken, "refresh-2");
    assert.equal(opts.headers.authorization, "Bearer access-2");
    if (href.includes("/workouts")) {
      return Response.json({ page: 1, page_count: 1, workouts: [] });
    }
    if (href.includes("/exercise_templates")) {
      return Response.json({ page: 1, page_count: 1, exercise_templates: [] });
    }
    throw new Error(`URL inesperada: ${href}`);
  };

  const res = await worker.fetch(
    new Request(`${ORIGIN}/api/analysis?lang=pt`, { headers: { cookie } }),
    env,
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.meta.mode, "live");
  assert.equal(body.meta.username, "demo.lifter");
  assert.ok(calls[0].includes("/api/token"));
  // Cache de análise gravado por usuário+lang
  assert.ok(env.COACH_CHECK_KV.store.has("analysis:user-42:pt"));
});

test("/api/analysis sem sessão retorna 401", async () => {
  const env = mockEnv();
  const res = await worker.fetch(new Request(`${ORIGIN}/api/analysis`), env);
  assert.equal(res.status, 401);
});

test("sem HEVY_CLIENT_SECRET: oauth/analysis 500, demo continua", async () => {
  const env = mockEnv({ HEVY_CLIENT_SECRET: undefined });
  const login = await worker.fetch(new Request(`${ORIGIN}/oauth/login`), env);
  assert.equal(login.status, 500);
  assert.match((await login.json()).error, /HEVY_CLIENT_SECRET/);

  const analysis = await worker.fetch(new Request(`${ORIGIN}/api/analysis`), env);
  assert.equal(analysis.status, 500);

  const demo = await worker.fetch(new Request(`${ORIGIN}/api/demo?lang=pt`), env);
  assert.equal(demo.status, 200);
  const body = await demo.json();
  assert.equal(body.meta.mode, "demo");
  assert.equal(body.meta.lang, "pt");
  assert.equal(body.meta.username, null);
  assert.equal(body.detector.groupKey, "quadriceps");
  assert.equal(body.detector.days, 19);
});

test("rotas desconhecidas: api 404 JSON, resto vai para ASSETS", async () => {
  const env = mockEnv();
  const api = await worker.fetch(new Request(`${ORIGIN}/api/inexistente`), env);
  assert.equal(api.status, 404);
  const page = await worker.fetch(new Request(`${ORIGIN}/alguma-pagina`), env);
  assert.equal(page.status, 200);
  assert.equal(await page.text(), "static");
});

test("assets: HTML revalida sempre, JS/CSS versionados são imutáveis", async () => {
  const env = mockEnv();
  const html = await worker.fetch(new Request(`${ORIGIN}/`), env);
  assert.equal(html.headers.get("cache-control"), "no-cache");
  const index = await worker.fetch(new Request(`${ORIGIN}/index.html`), env);
  assert.equal(index.headers.get("cache-control"), "no-cache");
  const js = await worker.fetch(new Request(`${ORIGIN}/app.js?v=20261217a`), env);
  assert.match(js.headers.get("cache-control"), /immutable/);
  const css = await worker.fetch(new Request(`${ORIGIN}/styles.css?v=20261217a`), env);
  assert.match(css.headers.get("cache-control"), /immutable/);
  const unversioned = await worker.fetch(new Request(`${ORIGIN}/app.js`), env);
  assert.equal(unversioned.headers.get("cache-control"), "no-cache");
});
