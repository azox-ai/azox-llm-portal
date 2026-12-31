import { describeHost, NO_NODE, providerName } from './names.js';
import { DAY, floorTo, getState, HOUR } from './store.js';

// period: [length, bar width]
const PERIODS = {
  '1m': [60, 60], '10m': [600, 60], '30m': [1800, 60],
  '1h': [HOUR, 300], '3h': [3 * HOUR, 300], '8h': [8 * HOUR, 900], '24h': [DAY, 1800],
  '3d': [3 * DAY, 2 * HOUR], '7d': [7 * DAY, 4 * HOUR], '30d': [30 * DAY, DAY],
};
const TOOL_ORDER = ['ninerouter', 'omniroute', 'gpustack', 'localai'];
const ROUTERS = ['ninerouter', 'omniroute'];
// Tools shown before their first request, once their source is set up.
const SOURCE_TOOL = { ninerouter: 'ninerouter', omniroute: 'omniroute', gpustack: 'gpustack', vllm: 'localai' };
const STALE_AFTER = 5 * 60;
const LIVE_WINDOW = 30 * 60;

export const isPeriod = (value) => Object.hasOwn(PERIODS, value);

export function stateOf(ok, failed) {
  if (ok === null || failed === null) return 'unknown';
  const total = ok + failed;
  if (total < 20) return 'low';
  if (failed / total >= 0.05) return 'bad';
  return failed / total >= 0.01 ? 'warn' : 'ok';
}

// Up to 24h is read from minute buckets, longer periods from hour buckets.
function rangeOf(period, now) {
  const [length] = PERIODS[period];
  const source = length > DAY ? HOUR : 60;
  // Minute periods count elapsed buckets only, not the current partial minute.
  const to = length < HOUR ? floorTo(now, source) : now + 1;
  return { source, from: floorTo(now - length, source), to };
}

function readSources(db, now) {
  const first = db.prepare('SELECT MIN(t) AS t FROM traffic_buckets WHERE source = ? AND step = 3600');
  return new Map(['litellm', ...Object.keys(SOURCE_TOOL)].flatMap((key) => {
    const state = getState(db, key);
    if (!state) return [];
    return [[key, {
      key, lastOk: state.lastOk, stale: !state.lastOk || state.lastOk < now - STALE_AFTER,
      first: first.get(key).t, failuresSince: state.data.failuresSince || null,
    }]];
  }));
}

// Cache counts are shown only when nearly all input tokens came with one.
const CACHE_COVERAGE = 0.95;
const noTokens = () => ({ tokensIn: 0, tokensOut: 0, cached: 0, cacheWrite: 0, cachedOf: 0, cacheWriteOf: 0, reasoning: null });

function addTokens(total, item) {
  total.tokensIn += item.tokensIn;
  total.tokensOut += item.tokensOut;
  if (item.cached !== null) {
    total.cached += item.cached;
    total.cachedOf += item.cachedOf ?? item.tokensIn;
  }
  if (item.cacheWrite !== null) {
    total.cacheWrite += item.cacheWrite;
    total.cacheWriteOf += item.cacheWriteOf ?? item.tokensIn;
  }
  if (item.reasoning !== null) total.reasoning = (total.reasoning || 0) + item.reasoning;
}

/** What was reported about tokens: null where it was not, never zero. */
function tokensOf(item) {
  const reported = !item.ok || item.tokensIn > 0;
  const covered = (part) => reported && part >= item.tokensIn * CACHE_COVERAGE;
  const cached = covered(item.cachedOf) ? item.cached : null;
  const cacheWrite = covered(item.cacheWriteOf) ? item.cacheWrite : null;
  return {
    tokensIn: reported ? item.tokensIn : null,
    tokensOut: reported ? item.tokensOut : null,
    cached, cacheWrite,
    uncached: cached === null || cacheWrite === null ? null : Math.max(0, item.tokensIn - cached - cacheWrite),
    // Often reported for only some of the requests, so the real number can be higher.
    reasoning: item.reasoning,
  };
}

/** Sums rows per key and per bar, and remembers the busiest minute or hour. */
class Tally {
  constructor(bars) { this.bars = bars; this.items = new Map(); }

  empty() {
    return { ok: 0, failed: 0, ratedOk: 0, ratedFailed: 0, ...noTokens(), durationMs: 0, lastFailure: null, times: new Map(),
      okBars: Array(this.bars).fill(0), failedBars: Array(this.bars).fill(0) };
  }

  // Not rated: from before the source recorded every failure.
  add(key, row, bar, rated = true) {
    let item = this.items.get(key);
    if (!item) {
      item = this.empty();
      this.items.set(key, item);
    }
    for (const field of ['ok', 'failed', 'durationMs']) item[field] += row[field];
    addTokens(item, row);
    if (rated) {
      item.ratedOk += row.ok;
      item.ratedFailed += row.failed;
    }
    item.okBars[bar] += row.ok;
    item.failedBars[bar] += row.failed;
    if (row.failed) item.lastFailure = Math.max(item.lastFailure || 0, row.t);
    item.times.set(row.t, (item.times.get(row.t) || 0) + row.ok + row.failed);
  }

  /** Adds a whole item of another tally, as rows with a negative count may have left it. */
  merge(key, item) {
    const total = this.items.get(key) || this.empty();
    this.items.set(key, total);
    const positive = (value) => Math.max(0, value);
    for (const field of ['ok', 'failed', 'ratedOk', 'ratedFailed', 'durationMs']) total[field] += positive(item[field]);
    addTokens(total, { ...item, tokensIn: positive(item.tokensIn), tokensOut: positive(item.tokensOut) });
    for (const field of ['okBars', 'failedBars']) item[field].forEach((value, bar) => { total[field][bar] += positive(value); });
    total.lastFailure = Math.max(total.lastFailure || 0, item.lastFailure || 0) || null;
  }

  get(key) {
    return this.items.get(key) || this.empty();
  }
}

export function buildTraffic(db, { period, now = Math.floor(Date.now() / 1000), names = {}, localaiModels = {}, tzOffsetMinutes = 0 }) {
  const step = PERIODS[period][1];
  const { from, to, source: resolution } = rangeOf(period, now);
  const tz = tzOffsetMinutes * 60;
  const start = floorTo(from + tz, step) - tz;
  const bins = [];
  for (let t = start; t < to; t += step) bins.push(t);
  const barOf = (t) => Math.min(bins.length - 1, Math.max(0, Math.floor((t - start) / step)));
  const sources = readSources(db, now);

  // What was measured: null where the source gave nothing, never zero.
  const readable = (source) => Boolean(source?.lastOk && source.lastOk >= from);
  const measure = (item, source) => {
    const known = readable(source);
    const mask = (values, since = 0) => values.map((value, index) => {
      const begin = bins[index];
      const covered = known && begin <= source.lastOk && begin + step > Math.max(source.first ?? 0, since);
      return covered ? value : null;
    });
    const since = source?.failuresSince > from ? source.failuresSince : null;
    return {
      ok: known ? item.ok : null,
      failed: known ? item.failed : null,
      failedSince: known ? since : null,
      ...(known ? tokensOf(item) : { tokensIn: null, tokensOut: null, cached: null, cacheWrite: null, uncached: null, reasoning: null }),
      state: known ? stateOf(item.ratedOk, item.ratedFailed) : 'unknown',
      series: { ok: mask(item.okBars), failed: mask(item.failedBars, since || 0) },
    };
  };

  const tops = new Tally(bins.length);
  // Everything a router counted itself, also what no listed account explains.
  const routed = new Tally(bins.length);
  const leaves = new Tally(bins.length);
  const models = new Tally(bins.length);
  // Per host and model: what vLLM served minus what came through GPUStack.
  const gpuShare = new Tally(bins.length);
  const accountTotals = new Tally(bins.length);
  const found = new Map();
  const hosts = new Map();
  const describe = (host) => {
    if (!hosts.has(host)) hosts.set(host, describeHost(host, names));
    return hosts.get(host);
  };

  const accountRows = db.prepare('SELECT * FROM traffic_accounts').all();
  // A Portal account goes by the name it has on the Providers page. What a router
  // sends is never trusted to be a name: see safeLabel.
  const displayNames = new Map(db.prepare('SELECT id, display_name FROM provider_accounts').all()
    .map((item) => [item.id, item.display_name]));
  const accountProvider = (item) => item.provider_name || providerName(item.provider);
  const accountName = (item) => (item.portal_id === null
    ? item.label : displayNames.get(item.portal_id) || `${accountProvider(item)} portal-${item.portal_id}`);
  const accountKey = (item) => (item.portal_id === null ? `${item.source}/${item.id}` : `portal-${item.portal_id}`);
  const accountOf = new Map(accountRows.filter((item) => item.portal_id !== null || item.auth_type === 'oauth')
    .map((item) => [`${item.source}/${item.id}`, accountKey(item)]));
  // Without an account a router names what was asked for: a provider that needs
  // none, or a route whose accounts were never reached. Only the first ever succeeds.
  const keyless = new Set(db.prepare(`
    SELECT DISTINCT source || '/' || leaf AS id FROM traffic_buckets WHERE leaf LIKE 'provider:%' AND ok > 0
  `).all().map((item) => item.id));
  const unreachedIn = new Map();
  const vllmFirst = sources.get('vllm')?.first ?? Infinity;
  // vLLM counts every caller, so without GPUStack's share LocalAI's is unknown.
  const usesGpustack = sources.has('gpustack') || db.prepare(`
    SELECT DISTINCT node FROM traffic_buckets WHERE source = 'litellm' AND step = ? AND t >= ? AND t < ?
  `).all(resolution, from, to).some((item) => describe(item.node).id === 'gpustack');
  const sharesKnown = readable(sources.get('vllm')) && (!usesGpustack || readable(sources.get('gpustack')));
  const counted = new Set(db.prepare("SELECT DISTINCT model FROM traffic_buckets WHERE source = 'vllm'").all().map((item) => item.model));
  const hasShare = (model) => sharesKnown && counted.has(model);

  const rows = db.prepare(`
    SELECT source, t, node, leaf, model, ok, failed, tokens_in AS tokensIn, tokens_out AS tokensOut,
      cached, cache_write AS cacheWrite, reasoning, duration_ms AS durationMs
    FROM traffic_buckets WHERE source = ? AND step = ? AND t >= ? AND t < ?
  `);
  for (const [key, { failuresSince }] of sources) {
    for (const row of rows.iterate(key, resolution, from, to)) {
      const bar = barOf(row.t);
      // Only the routers tell cache reads; the others store 0.
      if (!ROUTERS.includes(key)) row.cached = null;
      if (key === 'litellm') {
        const node = describe(row.node);
        found.set(node.id, node);
        tops.add('root', row, bar);
        tops.add(node.id, row, bar);
        models.add(JSON.stringify(['root', row.model]), row, bar);
        models.add(JSON.stringify([node.id, row.model]), row, bar);
        const model = row.leaf || row.model;
        if (node.id === 'localai' && !hasShare(model)) {
          // A model without a workstation in the settings still shows, under an unknown host.
          const id = `localai/${Object.hasOwn(localaiModels, model) ? localaiModels[model] : ''}`;
          leaves.add(id, row, bar);
          models.add(JSON.stringify([id, model]), row, bar);
        }
      } else if (key === 'vllm') {
        if (sharesKnown) gpuShare.add(JSON.stringify([row.leaf, row.model]), row, bar);
      } else {
        const id = `${key}/${row.leaf}`;
        if (ROUTERS.includes(key)) routed.add(key, row, bar);
        if (row.leaf.startsWith('provider:') && !keyless.has(id)) {
          unreachedIn.set(key, (unreachedIn.get(key) || 0) + row.failed);
          continue;
        }
        const rated = row.t >= (failuresSince || 0);
        leaves.add(id, row, bar, rated);
        models.add(JSON.stringify([id, row.model]), row, bar, rated);
        if (accountOf.has(id)) accountTotals.add(accountOf.get(id), row, bar);
        if (key === 'gpustack' && row.t >= vllmFirst && hasShare(row.model)) {
          const minus = { t: row.t, cached: null, cacheWrite: null, reasoning: null };
          for (const field of ['ok', 'failed', 'tokensIn', 'tokensOut', 'durationMs']) minus[field] = -row[field];
          gpuShare.add(JSON.stringify([row.leaf, row.model]), minus, bar);
        }
      }
    }
  }
  const shareHosts = new Set();
  for (const [key, item] of gpuShare.items) {
    const [host, model] = JSON.parse(key);
    const id = `localai/${host}`;
    shareHosts.add(id);
    leaves.merge(id, item);
    models.merge(JSON.stringify([id, model]), item);
  }
  const litellm = sources.get('litellm');
  for (const [key, id] of Object.entries(SOURCE_TOOL)) {
    if (sources.has(key) && !found.has(id)) found.set(id, describeHost(id, names));
  }

  const hostName = (host) => names[host] || host || 'unknown host';
  function leavesOf(id) {
    if (ROUTERS.includes(id)) {
      return accountRows.filter((item) => item.source === id)
        .map((item) => ({
          id: `${id}/${item.id}`, name: accountName(item), provider: accountProvider(item),
          active: Boolean(item.active) || keyless.has(`${id}/${item.id}`),
          listed: Boolean(item.listed) || keyless.has(`${id}/${item.id}`),
          ...measure(leaves.get(`${id}/${item.id}`), sources.get(id)),
        }))
        .filter((leaf) => (leaf.listed && !keyless.has(leaf.id)) || leaf.ok || leaf.failed);
    }
    if (!['gpustack', 'localai'].includes(id)) return [];
    return [...leaves.items].filter(([key]) => key.startsWith(`${id}/`)).map(([key, item]) => {
      const host = key.slice(id.length + 1);
      const source = id === 'gpustack' ? 'gpustack' : shareHosts.has(key) ? 'vllm' : 'litellm';
      return { id: key, name: hostName(host), provider: `Self-hosted ${hostName(host)}`, active: true, listed: true,
        ...measure(item, sources.get(source)) };
    });
  }

  const LEAF_SOURCE = { ninerouter: 'ninerouter', omniroute: 'omniroute', gpustack: 'gpustack', localai: 'vllm' };
  const byTraffic = (a, b) => (b.ok + b.failed) - (a.ok + a.failed);
  // LiteLLM's own rows do not tell cache or reasoning, so the tokens of a router are
  // the ones it counted itself, and Zerouter's are the sum of the tools behind it.
  const tokenItem = (id) => (ROUTERS.includes(id) && readable(sources.get(id)) ? routed : tops).get(id);
  const everyTool = { ok: tops.get('root').ok, ...noTokens() };
  for (const id of found.keys()) addTokens(everyTool, tokenItem(id));
  const top = (id, name, kind) => ({
    id, name, kind, lastOk: litellm?.lastOk ?? null, stale: litellm?.stale ?? true, ...measure(tops.get(id), litellm),
    ...(readable(litellm) ? tokensOf(id === 'root' ? everyTool : tokenItem(id)) : {}),
  });
  const branches = [...found.values()].filter((node) => node.id !== NO_NODE).map((node) => {
    const inside = sources.get(LEAF_SOURCE[node.id]);
    return {
      ...top(node.id, node.name, node.kind),
      leaves: leavesOf(node.id).sort(byTraffic),
      unreached: unreachedIn.get(node.id) || 0,
      inside: inside ? { lastOk: inside.lastOk, stale: inside.stale, since: inside.first > from ? inside.first : null } : null,
    };
  });
  const rank = (node) => (TOOL_ORDER.indexOf(node.id) + 1 || TOOL_ORDER.length + 1);
  branches.sort((a, b) => rank(a) - rank(b) || byTraffic(a, b));
  const nameOf = Object.fromEntries(branches.map((node) => [node.id, node.name]));

  const workstations = new Set(Object.values(localaiModels));
  const providers = new Map();
  const addProvider = (name, via, item) => {
    if (!item.ok && !item.failed) return;
    const key = name.toLowerCase();
    const total = providers.get(key) || { name, ok: 0, failed: 0, ...noTokens(), via: new Set() };
    providers.set(key, total);
    total.ok += item.ok;
    total.failed += item.failed;
    addTokens(total, { ...item, tokensIn: item.tokensIn || 0, tokensOut: item.tokensOut || 0 });
    total.via.add(via);
  };
  for (const node of branches) {
    if (node.leaves.some((leaf) => leaf.ok || leaf.failed)) {
      for (const leaf of node.leaves) addProvider(leaf.provider, node.name, leaf);
    } else {
      addProvider(workstations.has(node.id) ? `Self-hosted ${node.name}` : node.name, node.kind === 'provider' ? 'direct' : node.name, node);
    }
  }

  const accounts = new Map();
  for (const item of accountRows) {
    const id = accountOf.get(`${item.source}/${item.id}`);
    if (!id) continue;
    const total = accountTotals.get(id);
    if (!item.listed && !total.ok && !total.failed) continue;
    const known = accounts.get(id) || {
      id, portalId: item.portal_id, name: accountName(item), provider: accountProvider(item), active: false,
      ok: total.ok, failed: total.failed, ...tokensOf(total), peak: Math.max(0, ...total.times.values()), via: [],
    };
    known.active ||= Boolean(item.active);
    known.via.push(nameOf[item.source] || item.source);
    accounts.set(id, known);
  }

  return {
    configured: sources.size > 0,
    period, now, from, step, bins,
    periods: Object.keys(PERIODS).map((key) => {
      const range = rangeOf(key, now);
      const total = db.prepare(`
        SELECT COALESCE(SUM(ok), 0) AS ok, COALESCE(SUM(failed), 0) AS failed
        FROM traffic_buckets WHERE source = 'litellm' AND step = ? AND t >= ? AND t < ?
      `).get(range.source, range.from, range.to);
      const known = Boolean(litellm?.lastOk && litellm.lastOk >= range.from);
      return { key, ok: known ? total.ok : null, failed: known ? total.failed : null, state: known ? stateOf(total.ok, total.failed) : 'unknown' };
    }),
    sources: [...sources.values()].map(({ key, lastOk, stale }) => ({ key, lastOk, stale })),
    nodes: [top('root', 'Zerouter', 'root'), ...branches],
    unreached: tops.get(NO_NODE).failed,
    models: modelList(db, models, describe, now),
    providers: [...providers.values()].sort(byTraffic)
      .map((item) => ({ name: item.name, ok: item.ok, failed: item.failed, ...tokensOf(item), via: [...item.via] })),
    accounts: [...accounts.values()].sort(byTraffic),
    peakUnit: resolution === HOUR ? 'hour' : 'min',
  };
}

function modelList(db, models, describe, now) {
  // Recent minutes per model, to tell a problem that is still there from one that is over.
  const history = new Map();
  for (const row of db.prepare(`
    SELECT t, node, model, SUM(ok) AS ok, SUM(failed) AS failed FROM traffic_buckets
    WHERE source = 'litellm' AND step = 60 AND t >= ? GROUP BY node, model, t ORDER BY t
  `).iterate(floorTo(now - 2 * DAY, 60))) {
    const key = JSON.stringify([describe(row.node).id, row.model]);
    if (!history.has(key)) history.set(key, []);
    history.get(key).push(row);
  }
  return [...models.items].map(([key, item]) => {
    const [node, model] = JSON.parse(key);
    const minutes = history.get(key) || [];
    const recent = { ok: 0, failed: 0 };
    let since = null;
    let broken = true;
    for (const minute of minutes.toReversed()) {
      if (minute.t >= now - LIVE_WINDOW) { recent.ok += minute.ok; recent.failed += minute.failed; }
      if (!broken) continue;
      if (minute.failed > minute.ok) since = minute.t;
      else broken = false;
    }
    return {
      node, model, ok: item.ok, failed: item.failed, state: stateOf(item.ratedOk, item.ratedFailed),
      avgMs: item.ok && item.durationMs ? Math.round(item.durationMs / item.ok) : null,
      live: recent.failed >= 3 && recent.failed / (recent.ok + recent.failed) >= 0.05,
      since, lastFailure: minutes.findLast((minute) => minute.failed)?.t ?? item.lastFailure,
    };
  }).sort((a, b) => (b.ok + b.failed) - (a.ok + a.failed));
}
