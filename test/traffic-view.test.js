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
  await runTrafficTick(db, [{ key, read: async (range) => ({ rows: range.step === 60 ? rows.filter((r) => r.t >= range.from && r.t < range.to).map((r) => ({ ...r, node: key })) : [], accounts, data }) }], NOW);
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
  assert.deepEqual(hour.periods.map((p) => [p.key, p.ok]), [['1m', 5], ['10m', 5], ['30m', 5], ['1h', 12], ['3h', 112], ['8h', 112], ['24h', 112], ['3d', 1112], ['7d', 1112], ['30d', 1112]]);
  const days = view(db, { period: '30d', tzOffsetMinutes: 420 });
  assert.equal(new Date(days.bins.at(-1) * 1000).toISOString().slice(11, 16), '17:00', 'midnight in Vietnam');
  assert.equal(node(days, 'root').series.ok.at(-1), 112);
  assert.equal(days.peakUnit, 'hour');
});

test('minute periods count exactly the elapsed minute buckets and agree with their cards', () => {
  const db = openDatabase(':memory:');
  const end = Math.floor(NOW / 60) * 60;
  seed(db, 'litellm', [row({ t: end - 31 * 60, ok: 1000 }), row({ t: end - 30 * 60, ok: 100 }),
    row({ t: end - 10 * 60, ok: 10 }), row({ t: end - 60, ok: 3, failed: 1 }), row({ t: end, ok: 1000, failed: 1000 })]);
  for (const [minutes, ok] of [[1, 3], [10, 13], [30, 113]]) {
    const period = `${minutes}m`;
    const result = view(db, { period, tzOffsetMinutes: 420 });
    assert.equal(result.from, end - minutes * 60);
    assert.equal(result.step, 60);
    assert.equal(result.bins.length, minutes);
    assert.equal(result.bins.at(-1), end - 60);
    const root = node(result, 'root');
    const card = result.periods.find((p) => p.key === period);
    assert.deepEqual([root.ok, root.failed], [ok, 1]);
    assert.deepEqual([card.ok, card.failed], [ok, 1]);
    assert.equal(root.series.ok.reduce((sum, n) => sum + n, 0), ok);
  }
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
  assert.deepEqual({ ...result.accounts[0] }, { id: 'portal-2', portalId: 2, name: 'Claude portal-2', provider: 'Claude', active: true, ok: 30, failed: 1, tokensIn: 30, tokensOut: 0, cached: 0, cacheWrite: null, uncached: null, reasoning: null, peak: 31, via: ['9Router', 'OmniRoute'] });
  const anthropic = result.providers.filter((item) => item.name === 'Anthropic API');
  assert.deepEqual(anthropic, [{ name: 'Anthropic API', ok: 4, failed: 0, tokensIn: 6, tokensOut: 0, cached: null, cacheWrite: null, uncached: null, reasoning: null, via: ['9Router', 'direct'] }]);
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

test('a router account shows the failures it has, and its status covers only the recorded time', async () => {
  const db = openDatabase(':memory:');
  seed(db, 'litellm', [row({ ok: 30 })]);
  await seedRouter(db, 'ninerouter', [row({ leaf: 'a', ok: 30, failed: 2 }), row({ leaf: 'a', t: NOW - 3000, ok: 9000, failed: 1 }), row({ leaf: 'b', t: NOW - 3000, ok: 9000 })], [account('a', 'claude'), account('b', 'claude')], { failuresSince: NOW - 600 });
  const result = view(db);
  const leaf = node(result, 'ninerouter').leaves.find((item) => item.id === 'ninerouter/a');
  assert.deepEqual([leaf.ok, leaf.failed, leaf.failedSince, leaf.state], [9030, 3, NOW - 600, 'bad']);
  assert.equal(result.models.find((item) => item.node === 'ninerouter/a').state, 'bad');
  const quiet = node(result, 'ninerouter').leaves.find((item) => item.id === 'ninerouter/b');
  assert.deepEqual([quiet.failed, quiet.state], [0, 'low']);
  assert.equal(leaf.series.failed[0], null);
  assert.equal(leaf.series.failed.at(-1) !== null, true);
  setState(db, 'ninerouter', { data: { failuresSince: NOW - 7200 } });
  assert.equal(node(view(db), 'ninerouter').leaves.find((item) => item.id === 'ninerouter/a').state, 'ok');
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

test('a LocalAI model that no vLLM counter covers is drawn at the workstation it is set to', () => {
  const db = openDatabase(':memory:');
  const local = (leaf, values) => row({ node: 'localai', leaf, model: `group-${leaf}`, ...values });
  seed(db, 'litellm', [
    local('bge', { ok: 25 }), local('ocr', { ok: 4, tokensIn: 40, durationMs: 8000 }), local('muse', { ok: 9, failed: 1, tokensIn: 90 }),
    local('muse', { ok: 1, model: 'other-group', tokensIn: 10 }), local('flux', { ok: 6, failed: 2 }), local('new', { ok: 3, tokensIn: 5 }),
    row({ node: '10.0.0.4', ok: 7, tokensIn: 70 }), row({ node: '10.9.9.9', ok: 2 }),
  ]);
  // GPUStack also runs a model the counters do not cover: that one is not subtracted.
  seed(db, 'gpustack', [row({ node: 'gpustack', leaf: '10.0.0.9', model: 'bge', ok: 5 }), row({ node: 'gpustack', leaf: '10.0.0.9', model: 'ocr', ok: 20 })]);
  seed(db, 'vllm', [row({ node: 'vllm', leaf: '10.0.0.9', model: 'bge', ok: 30, tokensIn: 300 })]);
  const options = {
    names: { '10.0.0.9': 'gpu-a', '10.0.0.4': 'gpu-b', '10.0.0.5': 'gpu-c' },
    localaiModels: { ocr: '10.0.0.9', muse: '10.0.0.4', flux: '10.0.0.5' },
  };
  const result = view(db, options);
  assert.deepEqual(node(result, 'localai').leaves.map((leaf) => [leaf.id, leaf.name, leaf.ok, leaf.failed, leaf.tokensIn]), [
    ['localai/10.0.0.9', 'gpu-a', 29, 0, 340], ['localai/10.0.0.4', 'gpu-b', 10, 1, 100],
    ['localai/10.0.0.5', 'gpu-c', 6, 2, null], ['localai/', 'unknown host', 3, 0, 5],
  ]);
  const modelsAt = (id) => result.models.filter((item) => item.node === id).map((item) => [item.model, item.ok, item.failed, item.avgMs]);
  assert.deepEqual(modelsAt('localai/10.0.0.9'), [['bge', 25, 0, null], ['ocr', 4, 0, 2000]]);
  assert.deepEqual(modelsAt('localai/10.0.0.4'), [['muse', 10, 1, null]]);
  assert.deepEqual(modelsAt('localai/'), [['new', 3, 0, null]], 'a model without a workstation is never hidden');
  assert.equal(node(result, '10.0.0.4').name, 'gpu-b');
  const load = Object.fromEntries(result.providers.map((item) => [item.name, [item.ok, item.via]]));
  assert.deepEqual(load['Self-hosted gpu-b'], [17, ['LocalAI', 'direct']], 'one row for a workstation, however it is reached');
  assert.deepEqual(load['10.9.9.9'], [2, ['direct']]);
  assert.equal(node(result, 'localai').leaves.find((leaf) => leaf.name === 'gpu-c').series.ok.reduce((a, b) => a + (b || 0), 0), 6);
});

test('LocalAI models keep their workstation when the vLLM counters cannot be read', () => {
  const db = openDatabase(':memory:');
  seed(db, 'litellm', [row({ node: 'localai', leaf: 'muse', ok: 5 }), row({ node: 'localai', leaf: 'bge', ok: 8 })]);
  seed(db, 'vllm', [row({ t: NOW - 9000, node: 'vllm', leaf: '10.0.0.9', model: 'bge', ok: 30 })], { lastOk: NOW - 8000, error: 'down' });
  const leaves = (values) => node(view(db, { localaiModels: { muse: '10.0.0.4' }, ...values }), 'localai').leaves.map((leaf) => [leaf.name, leaf.ok]);
  assert.deepEqual(leaves(), [['unknown host', 8], ['10.0.0.4', 5]]);
  seed(db, 'vllm', [row({ node: 'vllm', leaf: '10.0.0.9', model: 'bge', ok: 12 })]);
  assert.deepEqual(leaves(), [['10.0.0.9', 12], ['10.0.0.4', 5]]);
  seed(db, 'litellm', [row({ node: 'gpustack', ok: 4 })]);
  assert.deepEqual(leaves(), [['unknown host', 8], ['10.0.0.4', 5]], 'the counters include GPUStack calls that nothing tells apart');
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

test('a Portal account goes by its own name, also when two providers share it', async () => {
  const db = openDatabase(':memory:');
  db.prepare("INSERT INTO users (id, username, password_hash, role) VALUES (1, 'owner', 'x', 'user')").run();
  const add = db.prepare("INSERT INTO provider_accounts (id, owner_id, provider, upstream_subject, display_name, credential_envelope) VALUES (?, 1, ?, ?, ?, 'x')");
  add.run(2, 'claude', 's2', 'person@example.com');
  add.run(3, 'codex', 's3', 'person@example.com');
  await seedRouter(db, 'ninerouter', [row({ leaf: 'a', ok: 3 }), row({ leaf: 'b', ok: 2 }), row({ leaf: 'c', ok: 1 })], [
    account('a', 'claude', { providerName: 'Claude', portalId: 2 }), account('b', 'codex', { providerName: 'Codex', portalId: 3 }),
    account('c', 'codex', { providerName: 'Codex', portalId: 9 })]);
  const result = view(db);
  const expected = [['person@example.com', 'Claude'], ['person@example.com', 'Codex'], ['Codex portal-9', 'Codex']];
  assert.deepEqual(result.accounts.map((item) => [item.name, item.provider]), expected);
  assert.deepEqual(node(result, 'ninerouter').leaves.map((item) => [item.name, item.provider]), expected);
});

test('cache counts are summed, and unknown when a real part of the input came without them', async () => {
  const db = openDatabase(':memory:');
  seed(db, 'litellm', [row({ node: 'api.anthropic.com', ok: 1, tokensIn: 20 })]);
  await seedRouter(db, 'omniroute', [
    row({ leaf: 'a', ok: 2, tokensIn: 1000, tokensOut: 50, cached: 600, cacheWrite: 100, reasoning: 30 }),
    row({ leaf: 'a', model: 'n', ok: 1, tokensIn: 10, cached: 5, cacheWrite: null }),
    row({ leaf: 'k', ok: 1, tokensIn: 500, cached: 0, cacheWrite: null }),
    row({ leaf: 'n', ok: 1, tokensIn: 500, tokensOut: 7, cached: 400, cacheWrite: 0 }),
  ], [account('a', 'claude'), account('k', 'other'), account('n', 'anthropic', { providerName: 'Anthropic API', authType: 'apikey' })]);
  const result = view(db);
  const pick = (item) => [item.tokensIn, item.tokensOut, item.cached, item.cacheWrite, item.uncached, item.reasoning];
  assert.deepEqual(result.accounts.map(pick), [[1010, 50, 605, 100, 305, 30], [500, 0, 0, null, null, null]]);
  assert.deepEqual(pick(result.providers.find((item) => item.name === 'Anthropic API')), [520, 7, 400, 0, 120, null], '4% without counts is close enough');
  assert.equal(node(result, 'any-omniroute'), undefined);
  assert.equal(result.nodes.find((item) => item.kind === 'provider').cached, null, 'LiteLLM does not tell');
});

test('a router node shows the tokens the router counted, and Zerouter the sum of its tools', async () => {
  const db = openDatabase(':memory:');
  const pick = (item) => [item.tokensIn, item.tokensOut, item.cached, item.cacheWrite, item.uncached, item.reasoning];
  seed(db, 'litellm', [row({ ok: 30, tokensIn: 900, tokensOut: 9 }), row({ node: 'any-omniroute', ok: 4, tokensIn: 100, tokensOut: 1 }),
    row({ node: 'gpustack', ok: 5, tokensIn: 40 }), row({ node: 'localai', ok: 5 })]);
  await seedRouter(db, 'ninerouter', [row({ leaf: 'a', ok: 30, tokensIn: 1000, tokensOut: 10, cached: 700, cacheWrite: 100, reasoning: 3 }),
    row({ leaf: 'gone', ok: 1, tokensIn: 200, tokensOut: 2, cached: 0, cacheWrite: 0 })], [account('a', 'claude')]);
  const result = view(db);
  assert.deepEqual(pick(node(result, 'ninerouter')), [1200, 12, 700, 100, 400, 3], 'also what an unlisted account used');
  assert.deepEqual([node(result, 'ninerouter').ok, node(result, 'root').ok], [30, 44], 'requests still come from the Zerouter log');
  assert.deepEqual(pick(node(result, 'any-omniroute') || node(result, 'omniroute')), [100, 1, null, null, null, null], 'not read yet: only what Zerouter logged');
  assert.deepEqual(pick(node(result, 'gpustack')), [40, 0, null, null, null, null]);
  assert.equal(node(result, 'localai').tokensIn, null);
  assert.deepEqual(pick(node(result, 'root')), [1340, 13, null, null, null, 3], 'a tenth of the input came without cache counts');
  await seedRouter(db, 'omniroute', [row({ leaf: 'b', ok: 4, tokensIn: 100, tokensOut: 1, cached: 50, cacheWrite: 0, reasoning: 1 })], [account('b', 'claude')]);
  assert.deepEqual(pick(node(view(db), 'root')), [1340, 13, 750, 100, 490, 4]);
  setState(db, 'ninerouter', { lastOk: NOW - 7200 });
  assert.equal(node(view(db), 'ninerouter').tokensIn, 900, 'a router not read in this period falls back to the Zerouter log');
});

test('endpoint is for admins, checks its input and never returns an e-mail sent by a router', async (t) => {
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
  for (const period of ['1m', '10m', '30m']) {
    const response = await get(`/api/admin/traffic?period=${period}`, cookie);
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().period, period);
  }
  const { routerReader } = await import('../src/services/traffic/routers.js');
  const now = Math.floor(Date.now() / 1000);
  await runTrafficTick(db, [{ key: 'ninerouter', ...routerReader({ key: 'ninerouter', baseUrl: 'http://n', token: 't', fetchImpl: async () => Response.json({
    accounts: [{ id: 'abc', provider: 'codex', label: 'person@example.com', authType: 'oauth', active: true, portalId: null }], buckets: [], failuresSince: null }) }) }], now);
  const body = (await get('/api/admin/traffic?period=1h', cookie)).body;
  assert.match(body, /Codex abc/);
  assert.doesNotMatch(body, /@/);
});
