import { hostOf } from './names.js';

// After a longer pause the difference cannot be placed in time, so counting starts again.
const MAX_GAP = 10 * 60;

function parseMetrics(text) {
  const result = { start: 0, ok: 0, failed: 0, tokens: 0, model: '' };
  for (const line of text.split('\n')) {
    const match = /^([\w:]+)(?:\{(.*)\})? (\S+)/.exec(line);
    if (!match) continue;
    const [, name, labels = '', raw] = match;
    const value = Number(raw) || 0;
    if (name === 'process_start_time_seconds') result.start = value;
    else if (name === 'vllm:prompt_tokens_total') {
      result.tokens += value;
      result.model = /model_name="([^"]*)"/.exec(labels)?.[1] || result.model;
    } else if (name === 'http_requests_total' && /handler="\/v1\//.test(labels) && /method="POST"/.test(labels)) {
      if (/status="2/.test(labels)) result.ok += value;
      else result.failed += value;
    }
  }
  return result;
}

export async function readCounters(urls, previous, now, fetchImpl = fetch) {
  const rows = [];
  const counters = {};
  let failures = 0;
  await Promise.all(urls.map(async (url) => {
    const before = previous[url];
    let current;
    try {
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw new Error('Metrics unavailable');
      current = parseMetrics(await response.text());
    } catch {
      failures += 1;
      if (before) counters[url] = before;
      return;
    }
    const { start, ok, failed, tokens, model } = current;
    counters[url] = { at: now, start, ok, failed, tokens };
    if (!before || now - before.at > MAX_GAP) return;
    const restarted = start !== before.start || ok < before.ok;
    const delta = (field) => (restarted ? current[field] : Math.max(0, current[field] - before[field]));
    if (!delta('ok') && !delta('failed')) return;
    rows.push({
      t: now, node: 'vllm', leaf: hostOf(url), model: model || '(unknown)', ok: delta('ok'), failed: delta('failed'),
      tokensIn: delta('tokens'), tokensOut: 0, cached: 0, durationMs: 0,
    });
  }));
  return { rows, counters, failures };
}
