import { safeError } from '../../lib/validation.js';
import { addRows, getState, prune, readPlan, replaceRange, setState } from './store.js';
import { litellmPool, litellmReader } from './litellm.js';
import { routerReader } from './routers.js';
import { readNewLines } from './gpustack-log.js';
import { readCounters } from './vllm.js';

const INTERVAL_MS = 60_000;

function saveAccounts(db, source, accounts) {
  db.prepare('UPDATE traffic_accounts SET listed = 0, active = 0 WHERE source = ?').run(source);
  const listed = db.prepare(`
    INSERT INTO traffic_accounts (source, id, provider, provider_name, label, auth_type, portal_id, active, listed)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
    ON CONFLICT DO UPDATE SET provider = excluded.provider, provider_name = excluded.provider_name,
      label = excluded.label, auth_type = excluded.auth_type, portal_id = excluded.portal_id,
      active = excluded.active, listed = 1
  `);
  // Known only from past traffic: never replace the name it had while listed.
  const past = db.prepare(`
    INSERT INTO traffic_accounts (source, id, provider, provider_name, label, listed) VALUES (?, ?, ?, ?, ?, 0)
    ON CONFLICT DO NOTHING
  `);
  for (const item of accounts) {
    if (item.listed) {
      listed.run(source, item.id, item.provider, item.providerName, item.label, item.authType ?? null, item.portalId, item.active ? 1 : 0);
    } else past.run(source, item.id, item.provider, item.providerName, item.label);
  }
}

async function readSource(db, source, now) {
  const state = getState(db, source.key);
  if (source.next) {
    const { rows, data, partial } = await source.next(state?.data || {}, now);
    addRows(db, source.key, rows, { data, ...(partial ? {} : { lastOk: now, error: null }) });
    if (partial) throw Object.assign(new Error('Some addresses did not answer'), { code: 'partial_read' });
    return;
  }
  let data = state?.data || {};
  // Rows saved by an older version lack a detail, so everything is read once more.
  const outdated = source.version !== undefined && data.version !== source.version;
  for (const range of readPlan(outdated ? null : state, now)) {
    const result = await source.read(range);
    replaceRange(db, source.key, range, result.rows);
    if (result.accounts) saveAccounts(db, source.key, result.accounts);
    if (result.data) data = result.data;
  }
  setState(db, source.key, { lastOk: now, error: null, data: { ...data, version: source.version, readAll: undefined } });
}

export async function runTrafficTick(db, sources, now = Math.floor(Date.now() / 1000), logger = null) {
  await Promise.all(sources.map(async (source) => {
    try {
      await readSource(db, source, now);
    } catch (error) {
      // The other sources go on. The last good time stays, so the page can say how old this one is.
      const message = safeError(error);
      if (getState(db, source.key)?.error !== message) {
        logger?.warn?.({ source: source.key, error: message }, 'Traffic source could not be read');
      }
      setState(db, source.key, { error: message });
    }
  }));
  prune(db, now);
}

export function buildSources(config) {
  const { litellmUrl, gpustackLogDir, vllmUrls } = config.traffic;
  const sources = [];
  let close = async () => {};
  if (litellmUrl) {
    const pool = litellmPool(litellmUrl);
    close = pool.end;
    sources.push({ key: 'litellm', ...litellmReader(pool.query) });
  }
  for (const key of ['ninerouter', 'omniroute']) {
    const { baseUrl, syncToken } = config.routers[key];
    if (baseUrl && syncToken) sources.push({ key, ...routerReader({ key, baseUrl, token: syncToken }) });
  }
  if (gpustackLogDir) {
    sources.push({ key: 'gpustack', next: async (data) => {
      const { rows, cursor } = await readNewLines(gpustackLogDir, data.cursor || null);
      return { rows, data: { cursor } };
    } });
  }
  if (vllmUrls.length) {
    sources.push({ key: 'vllm', next: async (data, now) => {
      const { rows, counters, failures } = await readCounters(vllmUrls, data.counters || {}, now);
      return { rows, data: { counters }, partial: failures > 0 };
    } });
  }
  return { sources, close };
}

export function startTrafficCollector(db, config, logger = null) {
  const { sources, close } = buildSources(config);
  if (!sources.length) return () => {};
  let running = null;
  const tick = () => {
    if (running) return;
    running = runTrafficTick(db, sources, undefined, logger)
      .catch((error) => logger?.error?.({ error: safeError(error) }, 'Traffic collection failed'))
      .finally(() => { running = null; });
  };
  const handle = setInterval(tick, INTERVAL_MS);
  handle.unref?.();
  queueMicrotask(tick);
  return () => {
    clearInterval(handle);
    close().catch(() => {});
  };
}
