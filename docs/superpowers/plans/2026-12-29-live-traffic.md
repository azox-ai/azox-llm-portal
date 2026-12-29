# Live Traffic Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An admin-only `Traffic` page that shows success, failure and tokens for every tool, provider and account behind the gateway, over 1h to 30d.

**Architecture:** Every minute the Portal reads aggregates from five sources into its own SQLite. One endpoint builds the page data from SQLite only. 9Router and OmniRoute each gain one read-only aggregate endpoint behind the existing Portal sync token.

**Tech Stack:** Node >= 22.13, Fastify 5, `node:sqlite`, `pg`; vanilla JavaScript and SVG; vitest (9Router); `node:test` (Portal, OmniRoute).

**Spec:** `docs/superpowers/specs/2026-12-29-live-traffic-design.md`

## Global Constraints

- Accounts and providers appear from data. Adding one needs no code or configuration change.
- No e-mail, token, prompt, key or user in any response. No internal address in this public repository.
- An unknown number is `null`, never `0`.
- One-minute buckets for 48 hours, hourly buckets for 31 days, last 30 minutes re-read on each run.
- Stable under 1% failed, watch from 1%, failing from 5%, low traffic under 20 requests. Failing now: at least 3 failures and 5% in the last 30 minutes.
- Every source is optional. Without its setting it is skipped and the Portal starts as before.
- No CSP change, no chart library. `client.js` is one `String.raw` template: no backticks and no `${` inside it.

## Review Focus

1. A source stops answering for an hour: its bars are gaps and its node shows the last good reading. (Task 3)
2. A router answers with an e-mail as label: the page shows provider plus short id. (Task 2)
3. The Portal was off for three days: the missing range is filled from the source, once, not doubled. (Task 1)
4. The GPUStack log rotates between two runs: no line is lost or counted twice. (Task 2)
5. A model name or label containing HTML is shown as text. (Task 4)

---

### Task 1: Bucket store

**Files:** Create `src/services/traffic/store.js`; modify `src/db/schema.js`; test `test/traffic-store.test.js`.

**Produces:**
- Row: `{ t, node, leaf, model, ok, failed, tokensIn, tokensOut, cached, durationMs }`, `t` in epoch seconds.
- `readPlan(state, now) -> [{ from, to, step }]`, day-sized hourly chunks older than 48 hours, then one minute range.
- `replaceRange(db, source, { from, to, step }, rows)`, `addRows(db, source, rows, patch)`, `prune(db, now)`, `getState(db, source)`, `setState(db, source, patch)`.
- Tables `traffic_buckets`, `traffic_sources`, `traffic_accounts`. Quota is not stored: the page asks the existing quota endpoint.

- [ ] Tests: replacing a range twice leaves one copy; a late row changes its old minute and its hour; `readPlan` with no state covers 31 days; with a reading three days old starts 30 minutes before it, floored to the hour; prune keeps 48 hours and 31 days.
- [ ] Run `node --test test/traffic-store.test.js`, expect FAIL (module missing). Implement. Expect PASS. Commit.

### Task 2: Source readers and collector

**Files:** Create `src/services/traffic/{names,litellm,routers,gpustack-log,vllm,collector}.js`; modify `src/config.js`, `.env.example`, `package.json`; tests `test/traffic-sources.test.js`, `test/traffic-collector.test.js`.

**Consumes:** Task 1. **Produces:**
- `nodeKey({ apiBase, provider, ok })`, `describeHost(host, names) -> { name, kind }`, `providerName(id, nodeName)`, `safeLabel(label, provider, id)`.
- `litellmReader(query)`, `routerReader({ key, baseUrl, token, fetchImpl })`, both `read({ from, to, step }) -> { rows, accounts? }`.
- `readNewLines(dir, cursor) -> { rows, cursor }`; `readCounters(urls, previous, now, fetchImpl) -> { rows, counters }`.
- `runTrafficTick(db, sources, now, logger)`, `startTrafficCollector(db, config, logger) -> stop`.
- Router contract, `GET /api/internal/portal/traffic?from=&to=&step=`:
  `{ accounts: [{ id, provider, providerName, label, authType, active, portalId }], buckets: [{ t, connectionId, provider, model, ok, failed, tokensIn, tokensOut, cached, durationMs }], failuresSince }`.

- [ ] Tests: node key drops the port, uses the provider for an empty successful row and `none` for an empty failed row; an unknown host keeps its own name; an e-mail label is replaced; the log reader ignores calls from outside the Docker network and internal routes, and survives rotation; a restarted counter adds its new value; one failing source leaves the others written and keeps its last good time.
- [ ] Red, implement, green, commit.

### Task 3: Page data and endpoint

**Files:** Create `src/services/traffic/view.js`, `src/routes/traffic.js`; modify `src/app.js`; test `test/traffic-view.test.js`.

**Produces:** `buildTraffic(db, { period, now, names, tzOffsetMinutes })`; `GET /api/admin/traffic?period=1h|3h|8h|24h|3d|7d|30d`, 400 for another value.

- [ ] Tests: 401 and 403; period edges; states at 0.99%, 1%, 5% and 19 requests; **an unseen account and an unseen direct provider appear**; one Portal account in two routers is one row; a provider reached directly and through a router is one row; a stale source gives `null` bins; an unread source gives `null` totals; the response has no `@`.
- [ ] Red, implement, green, commit.

### Task 4: Traffic page

**Files:** Create `src/web/traffic-client.js`, `src/web/traffic-styles.js`; modify `src/web/client.js`, `src/web/styles.js`, `src/app.js`; tests `test/traffic-page.test.js`, `test/web-assets.test.js`.

- [ ] Tests: `/traffic` is served; the tab is admin only; HTML in names is escaped; `null` renders as `no data`; the script parses.
- [ ] Red, port the approved mockup, green. Then look at it in a browser, light and dark, wide and narrow. Commit.

### Task 5: 9Router endpoint and failure counter (repository `azox-9router`)

**Files:** Modify `src/lib/db/schema.js`, `src/lib/db/repos/usageRepo.js`, `src/lib/db/index.js`; create `src/lib/db/repos/trafficRepo.js`, `src/app/api/internal/portal/traffic/route.js`, `tests/unit/portal-traffic.test.js`.

- [ ] Tests: 401 without the token; 400 for a bad range; `FAILED 502` counts once, `FAILED 499`, `PENDING` and `200 OK` do not; no `apiKey` or `@` in the answer; a connection without traffic is listed.
- [ ] Red, implement, green, commit; then the same commit on the running 0.6.1 line.

### Task 6: OmniRoute endpoint (repository `azox-omniroute`)

**Files:** Create `src/lib/db/portalTraffic.ts`, `src/app/api/internal/portal/traffic/route.ts`, `tests/unit/portal-traffic-route.test.ts`.

- [ ] Same contract and tests; failures come from `success = 0` and status other than 499. Red, implement, green, lint, commit.

### Task 7: Check against live data, read-only

- [ ] Run the Portal locally against exported aggregates, compare every period total with a direct query of LiteLLM, and time the 30-day view. Production stays unchanged until the three separate approvals.
