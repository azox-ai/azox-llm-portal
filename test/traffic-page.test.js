import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { appScript } from '../src/web/client.js';
import { styles } from '../src/web/styles.js';
import { openDatabase } from '../src/db/index.js';
import { addRows, setState } from '../src/services/traffic/store.js';
import { runTrafficTick } from '../src/services/traffic/collector.js';
import { buildTraffic } from '../src/services/traffic/view.js';
import { testApp } from './helpers/test-app.js';

const NOW = 1_800_001_234;
const row = (values) => ({ t: NOW - 60, node: 'any-9router', leaf: '', model: 'm', ok: 0, failed: 0, tokensIn: 0, tokensOut: 0, cached: 0, durationMs: 0, ...values });

function page() {
  const context = vm.createContext({});
  new vm.Script(appScript.slice(0, appScript.indexOf('(async function init()')) +
    ';globalThis.page = { state, traffic, trafficView, tabIsAvailable, fmtSuccess };').runInContext(context);
  return context.page;
}
function show(db, node = 'root') {
  const client = page();
  client.traffic.data['1h'] = JSON.parse(JSON.stringify(buildTraffic(db, { period: '1h', now: NOW })));
  client.traffic.node = node;
  return client.trafficView();
}

test('traffic tab is served, and offered to admins only', async (t) => {
  const { app } = await testApp();
  t.after(() => app.close());
  assert.equal((await app.inject('/traffic')).statusCode, 200);
  const client = page();
  client.state.me = { role: 'user' };
  assert.equal(client.tabIsAvailable('traffic'), false);
  client.state.me = { role: 'admin' };
  assert.equal(client.tabIsAvailable('traffic'), true);
  assert.match(styles, /\.traffic-page\{/);
});

test('names coming from traffic are escaped', async () => {
  const db = openDatabase(':memory:');
  const evil = '<img src=x onerror=alert(1)>"';
  addRows(db, 'litellm', [row({ ok: 1, failed: 40, model: evil }), row({ node: evil, ok: 30 })], { lastOk: NOW });
  await runTrafficTick(db, [{ key: 'ninerouter', read: async ({ step }) => ({
    rows: step === 60 ? [row({ node: 'ninerouter', leaf: 'a', ok: 1 })] : [],
    accounts: [{ id: 'a', provider: 'codex', providerName: evil, label: evil, authType: 'oauth', active: true, portalId: null }] }) }], NOW);
  for (const node of ['root', 'ninerouter/a', evil]) {
    const html = show(db, node);
    assert.doesNotMatch(html, /<img/);
    assert.match(html, /&lt;img/);
  }
});

test('unknown is shown as no data, never as zero', () => {
  const db = openDatabase(':memory:');
  setState(db, 'litellm', { error: 'HTTP 502' });
  const html = show(db);
  assert.match(html, /No reading yet/);
  assert.match(html, /<dt>Success<\/dt><dd><span class="dim">no data<\/span>/);
  assert.match(html, /are not known/);
  assert.doesNotMatch(html, /NaN|undefined|null|No model is failing/);
  addRows(db, 'litellm', [row({ t: NOW - 3000, ok: 50 })], { lastOk: NOW - 1800 });
  const stale = show(db);
  assert.match(stale, /Newer numbers are missing, not zero/);
  assert.match(stale, /class="gap"/);
  assert.match(show(openDatabase(':memory:')), /No traffic source has been read yet/);
});

test('a router says how many requests failed before reaching an account', async () => {
  const db = openDatabase(':memory:');
  addRows(db, 'litellm', [row({ node: 'any-omniroute', ok: 30 })], { lastOk: NOW });
  await runTrafficTick(db, [{ key: 'omniroute', read: async ({ step }) => ({
    rows: step === 60 ? [row({ node: 'omniroute', leaf: 'a', ok: 30 }), row({ node: 'omniroute', leaf: 'provider:combo-one', failed: 1234 })] : [],
    accounts: [{ id: 'a', provider: 'claude', providerName: 'Claude', label: 'Claude a', authType: 'oauth', active: true, portalId: null, listed: true },
      { id: 'provider:combo-one', provider: 'combo-one', providerName: 'combo-one', label: 'combo-one', authType: null, active: false, portalId: null, listed: false }] }) }], NOW);
  const html = show(db);
  assert.match(html, /1,234 failed before reaching an account/);
  assert.match(html, /Rows inside a router are its own counts/);
  assert.doesNotMatch(html, /combo-one|removed/);
});

test('a node says so when it counted more successes than Zerouter logged', async () => {
  const at = async (inner) => {
    const db = openDatabase(':memory:');
    addRows(db, 'litellm', [row({ node: 'any-omniroute', ok: 1000 })], { lastOk: NOW });
    await runTrafficTick(db, [{ key: 'omniroute', read: async ({ step }) => ({
      rows: step === 60 ? [row({ node: 'omniroute', leaf: 'a', ok: inner })] : [],
      accounts: [{ id: 'a', provider: 'claude', providerName: 'Claude', label: 'Claude a', authType: 'oauth', active: true, portalId: null }] }) }], NOW);
    return show(db);
  };
  assert.match(await at(1500), /Counted 1,500 successes itself/);
  assert.doesNotMatch(await at(1010), /successes itself/);
  assert.doesNotMatch(await at(600), /successes itself/);
});

test('a success rate is never rounded up to 100%', () => {
  const { fmtSuccess } = page();
  assert.equal(fmtSuccess({ ok: 99_999, failed: 1 }), '99.9%');
  assert.equal(fmtSuccess({ ok: 10, failed: 0 }), '100.0%');
  assert.equal(fmtSuccess({ ok: 0, failed: 0 }), 'no traffic');
  assert.equal(fmtSuccess({ ok: null, failed: null }), 'no data');
});

test('both load tables show tokens in full, with total and cache rate in bold', async () => {
  const db = openDatabase(':memory:');
  addRows(db, 'litellm', [row({ node: 'any-9router', ok: 30 })], { lastOk: NOW });
  await runTrafficTick(db, [{ key: 'ninerouter', read: async ({ step }) => ({
    rows: step === 60 ? [row({ node: 'ninerouter', leaf: 'a', ok: 30, tokensIn: 200_000, tokensOut: 50_000, cached: 150_000, cacheWrite: 20_000, reasoning: 9000 }),
      row({ node: 'ninerouter', leaf: 'b', ok: 5, tokensIn: 4000, tokensOut: 1000 })] : [],
    accounts: [{ id: 'a', provider: 'claude', providerName: 'Claude', label: 'work', authType: 'oauth', active: true, portalId: null, listed: true },
      { id: 'b', provider: 'grok', providerName: 'Grok', label: 'Grok b', authType: 'oauth', active: true, portalId: null, listed: true }],
    data: { failuresSince: NOW - 600 } }) }], NOW);
  const html = show(db);
  const load = html.slice(html.indexOf('Load by provider'));
  const known = '<td class="r">200K</td><td class="r">50K</td><td class="r">150K</td><td class="r">20K</td><td class="r">30K</td><td class="r">9K</td><td class="r"><b>250K</b></td><td class="r"><b>75%</b></td>';
  assert.equal(load.split(known).length - 1, 2, 'once per table');
  assert.equal(load.split('<th class="r">Cache Write</th><th class="r">Uncached In</th><th class="r">Reasoning</th><th class="r">Total</th>').length - 1, 2);
  assert.equal(load.split('Reasoning is part of Token Out').length - 1, 2);
  assert.match(load, /<b>work<\/b><span class="row-sub">Claude, on, through 9Router/);
  assert.match(load, /<b>Grok b<\/b><span class="row-sub">on, through 9Router/);
  assert.match(load, /<td class="r">0<\/td>(<td class="r"><span class="dim">no data<\/span><\/td>){3}<td class="r"><b>5K<\/b><\/td><td class="r"><b>0%<\/b><\/td>/);
  assert.match(html, /Failures per account counted since/);
  assert.doesNotMatch(html, /not recorded|NaN|undefined/);
});
