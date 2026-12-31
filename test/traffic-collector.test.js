import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/db/index.js';
import { loadConfig } from '../src/config.js';
import { buildSources, runTrafficTick } from '../src/services/traffic/collector.js';
import { getState } from '../src/services/traffic/store.js';

const NOW = 1_800_001_234;
const row = (t) => ({ t, node: 'n', leaf: '', model: 'm', ok: 1, failed: 0, tokensIn: 0, tokensOut: 0, cached: 0, durationMs: 0 });
const minutes = (db, source) => db.prepare('SELECT COALESCE(SUM(ok), 0) AS n FROM traffic_buckets WHERE step = 60 AND source = ?').get(source).n;
const recorder = () => { const lines = []; return { lines, warn: (data) => lines.push(data), info() {} }; };

test('one failing source leaves the others written and keeps its last good time', async () => {
  const db = openDatabase(':memory:');
  let broken = false;
  const sources = [
    { key: 'a', read: async (range) => {
      if (broken) throw Object.assign(new Error('secret http://user:pass@host'), { statusCode: 502 });
      return { rows: range.step === 60 ? [row(NOW - 60)] : [] };
    } },
    { key: 'b', read: async (range) => ({ rows: range.step === 60 ? [row(NOW - 60)] : [] }) },
  ];
  await runTrafficTick(db, sources, NOW);
  broken = true;
  const logger = recorder();
  await runTrafficTick(db, sources, NOW + 60, logger);
  await runTrafficTick(db, sources, NOW + 120, logger);
  assert.equal(minutes(db, 'a'), 1);
  assert.equal(minutes(db, 'b'), 1);
  assert.deepEqual(getState(db, 'a'), { lastOk: NOW, error: 'HTTP 502', data: {} });
  assert.equal(getState(db, 'b').lastOk, NOW + 120);
  assert.equal(logger.lines.length, 1, 'the same error is logged once');
  assert.doesNotMatch(JSON.stringify(logger.lines), /pass/);
  broken = false;
  await runTrafficTick(db, sources, NOW + 180);
  assert.equal(getState(db, 'a').error, null);
});

test('accounts are kept after removal, with their last name', async () => {
  const db = openDatabase(':memory:');
  let accounts = [
    { id: 'x', provider: 'claude', providerName: 'Claude', label: 'Claude x', active: true, portalId: 2, listed: true },
    { id: 'y', provider: 'codex', providerName: 'Codex', label: 'Codex y', active: true, portalId: null, listed: true },
  ];
  const sources = [{ key: 'ninerouter', read: async () => ({ rows: [], accounts }) }];
  await runTrafficTick(db, sources, NOW);
  accounts = [accounts[1], { id: 'x', provider: 'claude', providerName: 'Claude', label: 'other', active: false, portalId: null, listed: false }];
  await runTrafficTick(db, sources, NOW + 60);
  const rows = db.prepare('SELECT id, label, portal_id, active, listed FROM traffic_accounts ORDER BY id').all().map((r) => ({ ...r }));
  assert.deepEqual(rows, [
    { id: 'x', label: 'Claude x', portal_id: 2, active: 0, listed: 0 },
    { id: 'y', label: 'Codex y', portal_id: null, active: 1, listed: 1 },
  ]);
});

test('a source that reads by position commits rows and position together', async () => {
  const db = openDatabase(':memory:');
  const sources = [{ key: 'gpustack', next: async (data) => ({ rows: [row(NOW)], data: { offset: (data.offset || 0) + 1 } }) }];
  await runTrafficTick(db, sources, NOW);
  await runTrafficTick(db, sources, NOW + 60);
  assert.equal(minutes(db, 'gpustack'), 2);
  assert.deepEqual(getState(db, 'gpustack').data, { offset: 2 });
});

test('a source whose rows gained a detail is read again in full once', async () => {
  const db = openDatabase(':memory:');
  let reads = 0;
  let broken = true;
  const read = async () => {
    reads += 1;
    if (broken && reads === 3) throw new Error('down');
    return { rows: [] };
  };
  await runTrafficTick(db, [{ key: 'litellm', read: async () => ({ rows: [] }) }], NOW);
  const source = { key: 'litellm', version: 2, read };
  await runTrafficTick(db, [source], NOW + 60);
  broken = false;
  reads = 0;
  await runTrafficTick(db, [source], NOW + 120);
  assert.ok(reads > 30, 'a full read that broke off starts again');
  reads = 0;
  await runTrafficTick(db, [source], NOW + 180);
  assert.equal(reads, 1);
});

test('workstations of LocalAI models come from the settings', (t) => {
  process.env.TRAFFIC_LOCALAI_MODELS = 'muse-1.5=10.0.0.4, flux.2 = 10.0.0.5,broken';
  t.after(() => { delete process.env.TRAFFIC_LOCALAI_MODELS; });
  assert.deepEqual(loadConfig().traffic.localaiModels, { 'muse-1.5': '10.0.0.4', 'flux.2': '10.0.0.5' });
});

test('only configured sources are built', () => {
  const empty = loadConfig({ routers: { ninerouter: {}, omniroute: {} }, traffic: { litellmUrl: '', gpustackLogDir: '', vllmUrls: [], names: {} } });
  assert.deepEqual(buildSources(empty).sources, []);
  const some = loadConfig({
    routers: { ninerouter: { baseUrl: 'http://n', syncToken: 't' }, omniroute: { baseUrl: 'http://o', syncToken: '' } },
    traffic: { litellmUrl: '', gpustackLogDir: '/logs', vllmUrls: ['http://v/metrics'], names: {} },
  });
  assert.deepEqual(buildSources(some).sources.map((source) => source.key), ['ninerouter', 'gpustack', 'vllm']);
});
