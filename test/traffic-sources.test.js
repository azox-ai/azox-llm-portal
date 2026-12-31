import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describeHost, nodeKey, providerName, safeLabel } from '../src/services/traffic/names.js';
import { litellmReader } from '../src/services/traffic/litellm.js';
import { routerReader } from '../src/services/traffic/routers.js';
import { readNewLines } from '../src/services/traffic/gpustack-log.js';
import { readCounters } from '../src/services/traffic/vllm.js';

test('node key is the host without port, then the provider, then none', () => {
  assert.equal(nodeKey({ apiBase: 'http://gpustack:80/v1', provider: 'openai', ok: true }), 'gpustack');
  assert.equal(nodeKey({ apiBase: 'http://gpustack/v1', provider: 'openai', ok: true }), 'gpustack');
  assert.equal(nodeKey({ apiBase: 'New.Example.com:8443/v1', provider: 'x', ok: false }), 'new.example.com');
  assert.equal(nodeKey({ apiBase: '', provider: 'anthropic', ok: true }), 'anthropic');
  assert.equal(nodeKey({ apiBase: null, provider: 'anthropic', ok: false }), 'none');
  assert.equal(nodeKey({ apiBase: '', provider: '', ok: true }), 'none');
});

test('known hosts get a friendly name and unknown ones keep their own', () => {
  assert.deepEqual(describeHost('any-9router'), { id: 'ninerouter', name: '9Router', kind: 'tool' });
  assert.deepEqual(describeHost('openrouter.ai'), { id: 'openrouter', name: 'OpenRouter', kind: 'provider' });
  assert.deepEqual(describeHost('api.new-vendor.example'), { id: 'api.new-vendor.example', name: 'api.new-vendor.example', kind: 'provider' });
  assert.equal(describeHost('10.0.0.9', { '10.0.0.9': 'gpu-a' }).name, 'gpu-a');
  assert.equal(describeHost('none').name, 'No tool reached');
});

test('provider names prefer the known list, then the name set in the router', () => {
  assert.equal(providerName('claude'), 'Claude');
  assert.equal(providerName('openai-compatible-chat-1', 'GreenNode'), 'GreenNode');
  assert.equal(providerName('brand-new'), 'brand-new');
});

test('a label holding an e-mail is replaced by provider and short id', () => {
  assert.equal(safeLabel('person@example.com', 'codex', 'abcdef123456'), 'Codex abcdef');
  assert.equal(safeLabel('Team (person@example.com)', 'claude', 'abcdef123456'), 'Claude abcdef');
  assert.equal(safeLabel('', 'claude', 'abcdef123456'), 'Claude abcdef');
  assert.equal(safeLabel('Main key', 'openrouter', 'abcdef123456'), 'Main key');
});

test('LiteLLM reader asks for safe columns only and separates success from failure', async () => {
  let asked;
  const reader = litellmReader(async (text, params) => {
    asked = { text, params };
    return [
      { t: '1800000000', api_base: 'http://any-9router:20128/v1', provider: 'openai', model: 'm', ok: true, n: '7', tokens_in: '100', tokens_out: '20', ms: '900' },
      { t: '1800000000', api_base: 'http://localai:8080/v1', provider: 'openai', model: 'group', upstream: 'real', ok: true, n: '1', tokens_in: '1', tokens_out: '1', ms: '1' },
      { t: '1800000000', api_base: '', provider: 'openai', model: 'm', ok: false, n: '2', tokens_in: '0', tokens_out: null, ms: '3' },
    ];
  });
  const { rows } = await reader.read({ from: 1_800_000_000, to: 1_800_003_600, step: 60 });
  assert.deepEqual(asked.params, [1_800_000_000, 1_800_003_600, 60]);
  assert.doesNotMatch(asked.text, /messages|response|api_key|"user"|end_user|metadata|proxy_server_request|requester/);
  assert.deepEqual(rows[0], { t: 1_800_000_000, node: 'any-9router', leaf: '', model: 'm', ok: 7, failed: 0, tokensIn: 100, tokensOut: 20, cached: 0, durationMs: 900 });
  assert.deepEqual([rows[1].node, rows[1].leaf, rows[1].model], ['localai', 'real', 'group'], 'the model name LocalAI was asked for');
  assert.equal(rows[2].node, 'none');
  assert.deepEqual([rows[2].ok, rows[2].failed, rows[2].tokensOut], [0, 2, 0]);
});

test('router reader sends the token, maps buckets and hides e-mails', async () => {
  let call;
  const reader = routerReader({
    key: 'ninerouter', baseUrl: 'http://any-9router:20128', token: 'sync-token',
    fetchImpl: async (url, options) => {
      call = { url: String(url), options };
      return Response.json({
        accounts: [
          { id: 'abcdef123', provider: 'codex', providerName: null, label: 'person@example.com', authType: 'oauth', active: true, portalId: 3 },
          { id: 'new-one', provider: 'brand-new', providerName: null, label: 'Key 1', active: true, portalId: null },
        ],
        buckets: [
          { t: 60, connectionId: 'abcdef123', provider: 'codex', model: 'm', ok: 2, failed: 1, tokensIn: 5, tokensOut: 6, cached: 1, cacheWrite: 2, reasoning: 4, durationMs: null },
          { t: 60, connectionId: 'gone', provider: 'claude', model: 'm', ok: 1, failed: 0, tokensIn: 1, tokensOut: 1, cached: 0, cacheWrite: null, durationMs: 9 },
          { t: 60, connectionId: null, provider: 'free', model: 'm', ok: 1, failed: 0, tokensIn: 1, tokensOut: 1, cached: 0, durationMs: 9 },
        ],
        failuresSince: 50,
      });
    },
  });
  const result = await reader.read({ from: 0, to: 120, step: 60 });
  assert.equal(call.url, 'http://any-9router:20128/api/internal/portal/traffic?from=0&to=120&step=60');
  assert.equal(call.options.headers.authorization, 'Bearer sync-token');
  assert.ok(call.options.signal);
  assert.deepEqual(result.rows.map((row) => [row.node, row.leaf, row.ok]), [['ninerouter', 'abcdef123', 2], ['ninerouter', 'gone', 1], ['ninerouter', 'provider:free', 1]]);
  assert.deepEqual(result.accounts.map((a) => [a.id, a.label, a.portalId, a.listed]), [
    ['abcdef123', 'Codex abcdef', 3, true], ['new-one', 'Key 1', null, true],
    ['gone', 'Claude gone', null, false], ['provider:free', 'free', null, false]]);
  assert.equal(result.accounts[0].authType, 'oauth');
  assert.equal(result.data.failuresSince, 50);
  assert.deepEqual(result.rows.map((row) => row.cacheWrite), [2, null, null], 'an older router does not send it');
  assert.deepEqual(result.rows.map((row) => row.reasoning), [4, null, null]);
  assert.doesNotMatch(JSON.stringify(result), /@/);
});

test('router reader reports the HTTP status and rejects a wrong answer', async () => {
  const reader = (response) => routerReader({ key: 'omniroute', baseUrl: 'http://o', token: 't', fetchImpl: async () => response });
  const range = { from: 0, to: 60, step: 60 };
  await assert.rejects(reader(new Response('', { status: 404 })).read(range), { statusCode: 404 });
  await assert.rejects(reader(Response.json({ ok: true })).read(range), { code: 'bad_answer' });
});

const line = (values = {}) => `${JSON.stringify({
  start_time: '2027-01-15T08:00:05.123Z', method: 'POST', path: '/v1/embeddings', response_code: 200, duration: 12,
  upstream_host: '10.0.0.9:18086', route_name: 'ai-route-route-1.internal', x_forwarded_for: '172.18.0.4',
  ai_log: JSON.stringify({ model: 'bge', input_token: 8, output_token: 0, consumer: 'c' }), ...values,
})}\n`;

function logDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'traffic-log-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { dir, file: join(dir, 'access.log') };
}
const sum = (rows, field) => rows.reduce((total, row) => total + row[field], 0);

test('log reader counts model calls from the Docker network only', async (t) => {
  const { dir, file } = logDir(t);
  writeFileSync(file, [
    line(), line({ response_code: 502 }), line({ response_code: 499 }),
    line({ x_forwarded_for: '100.64.1.2' }), line({ route_name: 'gpustack' }),
    line({ method: 'GET', path: '/v1/models' }), 'not json\n', line({ start_time: 'nonsense' }),
  ].join(''));
  const { rows, cursor } = await readNewLines(dir, null);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], { t: Date.UTC(2027, 0, 15, 8, 0) / 1000, node: 'gpustack', leaf: '10.0.0.9', model: 'bge', ok: 1, failed: 1, tokensIn: 16, tokensOut: 0, cached: 0, durationMs: 12 });
  assert.deepEqual((await readNewLines(dir, cursor)).rows, []);
});

test('log reader waits for a complete line and survives rotation', async (t) => {
  const { dir, file } = logDir(t);
  const half = line();
  writeFileSync(file, line() + half.slice(0, 40));
  const first = await readNewLines(dir, null);
  assert.equal(sum(first.rows, 'ok'), 1);
  appendFileSync(file, half.slice(40) + line());
  renameSync(file, `${file}.1`);
  writeFileSync(file, line());
  const second = await readNewLines(dir, first.cursor);
  assert.equal(sum(second.rows, 'ok'), 3);
  renameSync(`${file}.1`, `${file}.2`);
  renameSync(file, `${file}.1`);
  writeFileSync(file, line() + line());
  const third = await readNewLines(dir, second.cursor);
  assert.equal(sum(third.rows, 'ok'), 2);
  assert.deepEqual((await readNewLines(dir, third.cursor)).rows, []);
});

test('log reader fails when the log is missing', async (t) => {
  const { dir } = logDir(t);
  await assert.rejects(readNewLines(dir, null), { code: 'ENOENT' });
});

test('counters give the difference, and a restarted server adds its new value', async () => {
  const metrics = ({ start, ok, failed, tokens }) => async () => new Response([
    `process_start_time_seconds ${start}`,
    `http_requests_total{handler="/v1/embeddings",method="POST",status="2xx"} ${ok}`,
    `http_requests_total{handler="/v1/embeddings",method="POST",status="5xx"} ${failed}`,
    'http_requests_total{handler="/metrics",method="GET",status="2xx"} 999',
    `vllm:prompt_tokens_total{engine="0",model_name="bge"} ${tokens}`,
  ].join('\n'));
  const urls = ['http://10.0.0.9:18086/metrics'];
  const first = await readCounters(urls, {}, 1000, metrics({ start: 1, ok: 50, failed: 1, tokens: 1e3 }));
  assert.deepEqual(first.rows, []);
  const second = await readCounters(urls, first.counters, 1060, metrics({ start: 1, ok: 57, failed: 2, tokens: 1500 }));
  assert.deepEqual(second.rows, [{ t: 1060, node: 'vllm', leaf: '10.0.0.9', model: 'bge', ok: 7, failed: 1, tokensIn: 500, tokensOut: 0, cached: 0, durationMs: 0 }]);
  const third = await readCounters(urls, second.counters, 1120, metrics({ start: 9, ok: 60, failed: 0, tokens: 40 }));
  assert.deepEqual([third.rows[0].ok, third.rows[0].failed, third.rows[0].tokensIn], [60, 0, 40]);
  const late = await readCounters(urls, third.counters, 1120 + 7200, metrics({ start: 9, ok: 900, failed: 0, tokens: 400 }));
  assert.deepEqual(late.rows, [], 'a two-hour gap is not booked on one minute');
  assert.equal(late.counters[urls[0]].ok, 900);
});

test('one unreachable counter keeps its last value and does not hide the others', async () => {
  const urls = ['http://a:1/metrics', 'http://b:1/metrics'];
  const previous = Object.fromEntries(urls.map((url) => [url, { at: 1000, start: 1, ok: 5, failed: 0, tokens: 0 }]));
  const result = await readCounters(urls, previous, 1060, async (url) => {
    if (String(url).includes('//a')) throw new Error('down');
    return new Response('process_start_time_seconds 1\nhttp_requests_total{handler="/v1/rerank",method="POST",status="2xx"} 9\nvllm:prompt_tokens_total{model_name="r"} 0');
  });
  assert.deepEqual(result.rows.map((row) => [row.leaf, row.ok]), [['b', 4]]);
  assert.deepEqual(result.counters[urls[0]], previous[urls[0]]);
  assert.equal(result.failures, 1);
});
