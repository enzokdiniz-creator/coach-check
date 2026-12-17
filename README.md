# Coach Check

**Your training, checked like a coach would.**

Coach Check connects to your [Hevy](https://www.hevyapp.com/) account (read-only
OAuth) and turns your workout history into a coach's analysis: neglected muscle
groups, plateaus, fatigue signals, the exact adjustment for your next session —
and a skip detector that spares no one. Built for **Hevy Labs**, Insight
category.

No account handy? The app opens in **demo mode** with a fictional lifter's
history, so the full experience can be explored before connecting. Connect
Hevy and every number below is recomputed from your real training.

## Features

- **Period KPIs** — workouts, total volume, best streak and personal records
  for the last 4 weeks, 12 weeks or the full year, with deltas vs. the
  previous period.
- **Actionable insights** — each insight cites the evidence in your history
  (e.g. "quads at 5 sets/week vs. 16 for chest") and the concrete adjustment
  for the next session. Mark what you apply; Coach Check checks a week later
  whether it worked.
- **Muscle balance map** — weekly sets per group (chest, back, shoulders,
  biceps, triceps, quadriceps, hamstrings, glutes, calves, abs) against
  hypertrophy target ranges, plus a front/back body map colored by status.
- **Plateau & fatigue radar** — estimated 1RM (e1RM) per exercise over
  12 weeks, plotted as connected session points (dashed stretches mark
  gaps over 3 weeks, so sparse exercises still read as one chart), with a
  plain-language verdict (progressing / plateau / declining) and a
  suggested fix; a readiness gauge and weekly-volume chart with
  detected deload weeks.
- **Skip detector** — days since each group was last really trained
  (direct sets + 0.75 × secondary sets ≥ 4, so compound lifts count), a
  shame meter, a copyable roast, and the full list of suspects.
- **Next session, adjusted** — a ready-to-copy session built from the
  insights: it fixes the imbalance, attacks the plateau and respects
  accumulated fatigue.
- **Year recap** — workouts, tonnes lifted, hours, PRs, favorite exercise,
  best streak, a 52×7 consistency heatmap, and a shareable 4:5 card
  (PNG download + copyable caption) for social posts.
- **English / Português** — full UI in both languages; the analysis copy is
  generated server-side in the selected language.

## How it works

1. **Connect** — `GET /oauth/login` starts the standard Hevy OAuth flow with
   **read-only scopes**. Hevy redirects back to `/oauth/callback`; the Worker
   exchanges the code for tokens server-side.
2. **Tokens stay on the server** — access/refresh tokens are stored in
   Cloudflare KV, keyed by an opaque session cookie. The browser never sees a
   Hevy token, and the client secret exists only as a Worker secret.
3. **Fetch & analyze** — the Worker pulls the workout history from the Hevy
   API (up to ~400 days / ~400 workouts), normalizes exercises into the 10
   muscle groups, and computes everything in one pass:
   - weekly sets per group vs. target ranges → balance status;
   - per-exercise e1RM series (12 weeks) → plateau detection and deltas,
     plus per-session points for the chart (cards prefer exercises with
     3+ sessions in the last 84 days);
   - volume/frequency/performance trends → readiness score, deload weeks;
   - last real session per group → skip detector and shame meter;
   - year aggregates → recap stats and the daily heatmap.
   Results are cached in KV; **Refresh** forces a recomputation.
4. **Demo mode** — `GET /api/demo` runs the exact same analysis pipeline over
   a built-in fictional history, so demo and live can never drift apart.

### API (same origin, JSON)

| Endpoint | Description |
| --- | --- |
| `GET /oauth/login` | Starts the Hevy OAuth flow |
| `GET /oauth/callback` | OAuth redirect target (code → tokens) |
| `POST /oauth/logout` | Ends the session and drops stored tokens |
| `GET /api/me` | `{ connected, username, profilePic }` |
| `GET /api/analysis?lang=en\|pt[&refresh=1]` | Full analysis for the connected user (401 if not connected) |
| `GET /api/demo?lang=en\|pt` | Same analysis shape, fictional data |

## Architecture

A single Cloudflare Worker serves both the static frontend and the API —
no build step, no frontend dependencies.

```
coach-check/
├── public/            # static frontend (served by the Worker)
│   ├── index.html     # page structure / sections
│   ├── privacy.html   # privacy policy (EN + PT summary)
│   ├── styles.css     # dark athletic theme, responsive
│   └── app.js         # EN/PT i18n, API calls, rendering, share-card canvas
├── src/               # Worker backend: OAuth, Hevy API client, analysis
├── test/              # backend tests
├── wrangler.toml      # Worker config: static assets + KV binding (no secrets)
├── README.md          # this file
└── DEPLOY.md          # step-by-step deploy guide (Português)
```

- **Frontend** — vanilla HTML/CSS/JS. Escapes all API-provided text (only
  backend-generated `<b>` emphasis in insight/suggestion copy is honored),
  handles loading/error states with a demo fallback, and draws the share
  card on a `<canvas>` (1080×1350 PNG).
- **Backend** — Cloudflare Worker + KV (sessions, tokens, analysis cache).
  The Hevy client secret is a Worker secret (`HEVY_CLIENT_SECRET`), never
  committed and never sent to the browser.

## Run locally

Requirements: Node.js (LTS) and a Hevy developer app
([developers.hevy.com](https://developers.hevy.com/apps)).

```bash
npm install
```

Create a `.dev.vars` file in the project root with the client secret from
your Hevy app (this file is for local development only — never commit it):

```
HEVY_CLIENT_SECRET=your-client-secret-here
```

Then:

```bash
npm run dev
```

Open the local URL Wrangler prints (usually `http://localhost:8787`). Demo
mode works immediately. To test the real OAuth flow locally, add
`http://localhost:8787/oauth/callback` to the Redirect URIs of your Hevy app
(and remove it again before going public if you prefer).

## Deploy

See **[DEPLOY.md](DEPLOY.md)** for the full step-by-step (Português):
Cloudflare account → KV namespace → secret → `npm run deploy` → point the
Hevy app's redirect URI at `https://<your-worker>.workers.dev/oauth/callback`.

## Privacy

Full policy: **[coach-check.coachcheck.workers.dev/privacy.html](https://coach-check.coachcheck.workers.dev/privacy.html)**
(source: [`public/privacy.html`](public/privacy.html)).

- **Read-only OAuth.** Coach Check requests read-only scopes: it can see your
  workouts, and it can never create, edit or delete anything in your Hevy
  account.
- **Tokens live only on the server** (Cloudflare KV), behind an opaque
  session cookie. Nothing sensitive is stored in the browser.
- **Disconnect anytime** — the Disconnect button ends the session and deletes
  the stored tokens. You can also revoke access from your Hevy account
  settings.
- No analytics, no ads, no selling data. The analysis is computed from your
  history and shown to you; that's it.

## Known limitations

- **PRs are approximate** — detected from logged sets, so a record set that
  wasn't logged (or was logged with assistance) can skew the count.
- **e1RM is an estimate** — derived from weight × reps; treat small week-to-
  week wiggles as noise, the trend is the signal.
- **History window** — analysis fetches up to ~400 days / ~400 workouts, so
  very long histories are truncated to the most recent slice (the UI says so
  when that happens). Sets from exercises Coach Check can't classify are
  ignored and reported in the UI.
- **Hevy app in Development** — while the OAuth app is in Development status,
  at most **10 Hevy accounts** can connect. That's a Hevy platform limit for
  unreviewed apps, not a Coach Check limit.
- Readiness and shame are heuristics with a sense of humor, not medical
  advice.

## Category

Submitted to **Hevy Labs** in the **Insight** category: turning raw training
history into decisions — what to fix, what to deload, and what you have
definitely been skipping.
