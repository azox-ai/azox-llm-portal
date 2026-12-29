import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword } from '../src/services/auth.js';
import { addRows, setState } from '../src/services/traffic/store.js';
import { runTrafficTick } from '../src/services/traffic/collector.js';
import { buildTraffic, stateOf } from '../src/services/traffic/view.js';
import { openDatabase } from '../src/db/index.js';
import { login, testApp } from './helpers/test-app.js';

const NOW = 1_800_001_234;
const row = (values) => ({ t: NOW - 60, node: 'any-9router', leaf: '', model: 'm', ok: 0, failed: 0, tokensIn: 0, tokensOut: 0, cached: 0, durationMs: 0, ...values });
const account = (id, provider, values = {}) => ({ id, provider, providerName: provider, label: `${provider} ${id}`, authType: 'oauth', active: true, portalId: null, listed: true, ...values });
const seed = (db, source, rows, patch = {}) => addRows(db, source, rows, { lastOk: NOW, error: null, ...patch });
const view = (db, values = {}) => buildTraffic(db, { period: '1h', now: NOW, ...values });
const node = (result, id) => result.nodes.find((item) => item.id === id);

async function seedRouter(db, key, rows, accounts, data = {}) {
  await runTrafficTick(db, [{ key, read: async (range) => ({ rows: range.step === 60 ? rows.map((r) => ({ ...r, node: key })) : [], accounts, data }) }], NOW);
}

test('state thresholds', () => {
  assert.equal(stateOf(10_000 - 99, 99), 'ok');
  assert.equal(stateOf(99, 1), 'warn');
  assert.equal(stateOf(951, 49), 'warn');
  assert.equal(stateOf(95, 5), 'bad');
  assert.equal(stateOf(0, 19), 'low');
  assert.equal(stateOf(0, 20), 'bad');
  assert.equal(stateOf(100, null), 'unknown');
});

test('a period counts what is inside it, and bars follow the viewer time zone', () => {
  const db = openDatabase(':memory:');
  seed(db, 'litellm', [row({ ok: 5 }), row({ t: NOW - 3500, ok: 7 }), row({ t: NOW - 3700, ok: 100 }), row({ t: NOW - 40 * 3600, ok: 1000 })]);
  const hour = view(db);
  assert.equal(node(hour, 'root').ok, 12);
  assert.equal(node(hour, 'root').series.ok.reduce((a, b) => a + b, 0), 12);
  assert.equal(hour.bins.length, node(hour, 'root').series.ok.length);
  assert.deepEqual(hour.periods.map((p) => [p.key, p.ok]), [['1h', 12], ['3h', 112], ['8h', 112], ['24h', 112], ['3d', 1112], ['7d', 1112], ['30d', 1112]]);
  const days = view(db, { period: '30d', tzOffsetMinutes: 420 });
  assert.equal(new Date(days.bins.at(-1) * 1000).toISOString().slice(11, 16), '17:00', 'midnight in Vietnam');
  assert.equal(node(days, 'root').series.ok.at(-1), 112);
  assert.equal(days.peakUnit, 'hour');
});

test('an unseen account and an unseen direct provider appear with no code or setting change', async () => {
  const db = openDatabase(':memory:');
  seed(db, 'litellm', [row({ ok: 30 }), row({ node: 'api.never-seen.example', ok: 40, tokensIn: 9, durationMs: 80_000 })]);
  await seedRouter(db, 'ninerouter', [row({ leaf: 'c-new', ok: 30, tokensIn: 100, cached: 40 })],
    [account('c-new', 'codex'), account('c-idle', 'claude', { active: false })]);
  const result = view(db);
  const direct = node(result, 'api.never-seen.example');
  assert.deepEqual([direct.name, direct.kind, direct.ok, direct.state], ['api.never-seen.example', 'provider', 40, 'ok']);
  assert.deepEqual(node(result, 'ninerouter').leaves.map((leaf) => [leaf.id, leaf.ok, leaf.active]), [['ninerouter/c-new', 30, true], ['ninerouter/c-idle', 0, false]]);
  assert.deepEqual(result.accounts.map((item) => [item.name, item.ok, item.active]), [['codex c-new', 30, true], ['claude c-idle', 0, false]]);
  assert.deepEqual(result.providers.map((item) => item.name), ['api.never-seen.example', 'codex', 'claude'].slice(0, 2));
  assert.equal(result.models.find((item) => item.node === 'api.never-seen.example').avgMs, 2000);
});

test('one Portal account in two routers is one row, and so is one provider reached two ways', async () => {
  const db = openDatabase(':memory:');
  seed(db, 'litellm', [row({ node: 'api.anthropic.com', ok: 3, tokensIn: 5 })]);
  await seedRouter(db, 'ninerouter', [row({ leaf: 'a', ok: 10, tokensIn: 10 }), row({ leaf: 'k', ok: 1, tokensIn: 1 })],
    [account('a', 'claude', { providerName: 'Claude', portalId: 2, active: false }), account('k', 'anthropic', { providerName: 'Anthropic API', authType: 'apikey' })]);
  await seedRouter(db, 'omniroute', [row({ leaf: 'b', ok: 20, failed: 1, tokensIn: 20 })], [account('b', 'claude', { providerName: 'Claude', portalId: 2 })]);
  const result = view(db);
  assert.equal(result.accounts.length, 1, 'an API key is not an account');
  assert.deepEqual({ ...result.accounts[0] }, { id: 'portal-2', portalId: 2, name: 'Claude portal-2', active: true, ok: 30, failed: 1, tokensIn: 30, cached: 0, peak: 31, via: ['9Router', 'OmniRoute'] });
  const anthropic = result.providers.filter((item) => item.name === 'Anthropic API');
  assert.deepEqual(anthropic, [{ name: 'Anthropic API', ok: 4, failed: 0, tokensIn: 6, via: ['9Router', 'direct'] }]);
});

test('router failures without an account are one number, not removed accounts or providers', async () => {
  const db = openDatabase(':memory:');
  seed(db, 'litellm', [row({ node: 'any-omniroute', ok: 30, failed: 5 })]);
  const { routerReader } = await import('../src/services/traffic/routers.js');
  const bucket = (values) => ({ t: Math.floor((NOW - 60) / 60) * 60, connectionId: null, provider: 'x', model: 'm', ok: 0, failed: 0, ...values });
  await runTrafficTick(db, [{ key: 'omniroute', ...routerReader({ key: 'omniroute', baseUrl: 'http://o', token: 't', fetchImpl: async (url) => Response.json({
    accounts: [{ id: 'a', provider: 'claude', authType: 'oauth', active: true }], failuresSince: null,
    buckets: new URL(url).searchParams.get('step') !== '60' ? [] : [bucket({ connectionId: 'a', ok: 20 }), bucket({ provider: 'combo-one', failed: 4 }), bucket({ provider: 'combo-two', failed: 3 }),
      bucket({ provider: 'keyless', ok: 6 }), bucket({ provider: 'keyless', model: 'n', failed: 2 }),
      bucket({ t: Math.floor((NOW - 7200) / 60) * 60, provider: 'was-fine', ok: 9 }), bucket({ provider: 'was-fine', failed: 1 })] }) }) }], NOW);
  const result = view(db);
  const omniroute = node(result, 'omniroute');
  assert.equal(omniroute.unreached, 7);
  assert.deepEqual(omniroute.leaves.map((leaf) => [leaf.name, leaf.ok, leaf.failed, leaf.active, leaf.listed]),
    [['Claude a', 20, 0, true, true], ['keyless', 6, 2, true, true], ['was-fine', 0, 1, true, true]], 'a provider that needs no account stays visible when it breaks');
  assert.deepEqual(result.providers.map((item) => item.name), ['Claude', 'keyless', 'was-fine']);
});

test('failures that were not recorded are unknown, not zero', async () => {
  const db = openDatabase(':memory:');
  seed(db, 'litellm', [row({ ok: 30 })]);
  await seedRouter(db, 'ninerouter', [row({ leaf: 'a', ok: 30, failed: 2 })], [account('a', 'claude')], { failuresSince: NOW - 600 });
  const [leaf] = node(view(db), 'ninerouter').leaves;
  assert.deepEqual([leaf.failed, leaf.failedSince, leaf.state], [2, NOW - 600, 'unknown']);
  assert.equal(leaf.series.failed[0], null);
  assert.equal(leaf.series.failed.at(-1) !== null, true);
  setState(db, 'ninerouter', { data: { failuresSince: NOW - 7200 } });
  assert.equal(node(view(db), 'ninerouter').leaves[0].state, 'bad');
});

test('a source that stopped answering leaves gaps, and one never read has no numbers', () => {
  const db = openDatabase(':memory:');
  setState(db, 'litellm', { error: 'HTTP 502' });
  let root = node(view(db), 'root');
  assert.deepEqual([root.ok, root.failed, root.state, root.lastOk], [null, null, 'unknown', null]);
  assert.ok(root.series.ok.every((value) => value === null));
  seed(db, 'litellm', [row({ t: NOW - 3000, ok: 50 }), row({ t: NOW - 7200, ok: 1 })], { lastOk: NOW - 1800, error: 'HTTP 502' });
  const result = view(db);
  root = node(result, 'root');
  assert.deepEqual([root.ok, root.stale, root.lastOk], [50, true, NOW - 1800]);
  assert.equal(root.series.ok.at(-1), null);
  assert.equal(root.series.ok[1], 0);
  assert.equal(node(view(db, { now: NOW + 7200 }), 'root').ok, null, 'nothing was read inside this period');
  assert.deepEqual(result.sources, [{ key: 'litellm', lastOk: NOW - 1800, stale: true }]);
});

test('LocalAI per host is the vLLM total minus GPUStack', () => {
  const db = openDatabase(':memory:');
  seed(db, 'litellm', [row({ node: 'gpustack', ok: 40, tokensIn: 400 }), row({ node: 'localai', ok: 50 })]);
  seed(db, 'gpustack', [row({ node: 'gpustack', leaf: '10.0.0.9', ok: 40, tokensIn: 400 })]);
  seed(db, 'vllm', [row({ node: 'vllm', leaf: '10.0.0.9', ok: 60, tokensIn: 700 }), row({ node: 'vllm', leaf: '10.0.0.8', ok: 30, tokensIn: 100 })]);
  const result = view(db, { names: { '10.0.0.9': 'gpu-a' } });
  assert.deepEqual(node(result, 'localai').leaves.map((leaf) => [leaf.name, leaf.ok, leaf.tokensIn]), [['10.0.0.8', 30, 100], ['gpu-a', 20, 300]]);
  assert.deepEqual(node(result, 'gpustack').leaves.map((leaf) => [leaf.name, leaf.ok]), [['gpu-a', 40]]);
  assert.equal(node(result, 'localai').tokensIn, null, 'a tool that reports no tokens is unknown');
  assert.deepEqual(result.providers.map((item) => [item.name, item.ok]), [['Self-hosted gpu-a', 60], ['Self-hosted 10.0.0.8', 30]]);
});

test('a failing model says since when, and stops being live once it recovers', () => {
  const db = openDatabase(':memory:');
  seed(db, 'litellm', [
    row({ t: NOW - 3000, model: 'x', ok: 30 }), row({ t: NOW - 1200, model: 'x', failed: 20 }), row({ model: 'x', failed: 9, ok: 1 }),
    row({ t: NOW - 3000, model: 'y', failed: 30 }), row({ model: 'y', ok: 5 }), row({ node: 'none', failed: 4 }),
  ]);
  const result = view(db);
  const pick = (model) => result.models.find((item) => item.node === 'ninerouter' && item.model === model);
  const minute = (t) => Math.floor(t / 60) * 60;
  assert.deepEqual([pick('x').state, pick('x').live, pick('x').since], ['bad', true, minute(NOW - 1200)]);
  assert.deepEqual([pick('y').state, pick('y').live, pick('y').lastFailure], ['bad', false, minute(NOW - 3000)]);
  assert.equal(result.unreached, 4);
});

test('endpoint is for admins, checks its input and never returns an e-mail', async (t) => {
  const { app, db } = await testApp();
  t.after(() => app.close());
  for (const [name, role] of [['root1', 'admin'], ['alice', 'user']]) {
    db.prepare('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)').run(name, await hashPassword('correct horse battery'), role);
  }
  const get = (url, cookie) => app.inject({ url, headers: cookie ? { cookie } : {} });
  assert.equal((await get('/api/admin/traffic?period=1h')).statusCode, 401);
  assert.equal((await get('/api/admin/traffic?period=1h', (await login(app)).cookie)).statusCode, 403);
  const { cookie } = await login(app, 'root1');
  assert.equal((await get('/api/admin/traffic?period=2h', cookie)).statusCode, 400);
  assert.equal((await get('/api/admin/traffic?period=1h&tz=99999', cookie)).statusCode, 400);
  const empty = await get('/api/admin/traffic?period=1h&tz=420', cookie);
  assert.equal(empty.statusCode, 200);
  assert.equal(empty.headers['cache-control'], 'no-store');
  assert.equal(empty.json().configured, false);
  const { routerReader } = await import('../src/services/traffic/routers.js');
  const now = Math.floor(Date.now() / 1000);
  await runTrafficTick(db, [{ key: 'ninerouter', ...routerReader({ key: 'ninerouter', baseUrl: 'http://n', token: 't', fetchImpl: async () => Response.json({
    accounts: [{ id: 'abc', provider: 'codex', label: 'person@example.com', authType: 'oauth', active: true, portalId: null }], buckets: [], failuresSince: null }) }) }], now);
  const body = (await get('/api/admin/traffic?period=1h', cookie)).body;
  assert.match(body, /Codex abc/);
  assert.doesNotMatch(body, /@/);
});
