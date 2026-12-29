export const HOUR = 3600;
export const DAY = 86400;
export const MINUTE_KEEP = 48 * HOUR;
export const HOUR_KEEP = 31 * DAY;
// A request is logged when it ends but filed under its start. The longest one
// seen in a week took 15 min 08 s, so each run re-reads twice that.
export const REREAD = 30 * 60;

export const floorTo = (value, step) => Math.floor(value / step) * step;

function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function insertRows(db, source, step, rows) {
  const insert = db.prepare(`
    INSERT INTO traffic_buckets
      (source, step, t, node, leaf, model, ok, failed, tokens_in, tokens_out, cached, duration_ms, cache_write, reasoning)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT DO UPDATE SET
      ok = ok + excluded.ok, failed = failed + excluded.failed,
      tokens_in = tokens_in + excluded.tokens_in, tokens_out = tokens_out + excluded.tokens_out,
      cached = cached + excluded.cached, duration_ms = duration_ms + excluded.duration_ms,
      cache_write = cache_write + excluded.cache_write,
      reasoning = COALESCE(reasoning + excluded.reasoning, reasoning, excluded.reasoning)
  `);
  const count = (value) => Math.max(0, Math.round(Number(value) || 0));
  for (const row of rows) {
    insert.run(source, step, floorTo(row.t, step), row.node, row.leaf || '', row.model || '(unknown)',
      count(row.ok), count(row.failed), count(row.tokensIn), count(row.tokensOut),
      count(row.cached), count(row.durationMs), row.cacheWrite == null ? null : count(row.cacheWrite),
      row.reasoning == null ? null : count(row.reasoning));
  }
}

/** Ranges a source must be asked for, oldest first, each at most one day long. */
export function readPlan(state, now) {
  const to = floorTo(now, 60) + 60;
  const minuteStart = floorTo(now - MINUTE_KEEP, HOUR);
  const wanted = state?.lastOk && !state.data?.readAll ? state.lastOk - REREAD : now - HOUR_KEEP;
  const plan = [];
  const push = (from, end, step) => {
    for (let start = from; start < end; start += DAY) {
      plan.push({ from: start, to: Math.min(start + DAY, end), step });
    }
  };
  if (wanted < minuteStart) push(floorTo(Math.max(wanted, now - HOUR_KEEP), HOUR), minuteStart, HOUR);
  push(Math.max(floorTo(wanted, 60), minuteStart), to, 60);
  return plan;
}

/** Replaces everything `source` holds in the range, so re-reading never doubles a count. */
export function replaceRange(db, source, { from, to, step }, rows) {
  transaction(db, () => {
    db.prepare('DELETE FROM traffic_buckets WHERE source = ? AND step = ? AND t >= ? AND t < ?')
      .run(source, step, from, to);
    insertRows(db, source, step, rows);
    if (step !== 60) return;
    const hour = floorTo(from, HOUR);
    db.prepare('DELETE FROM traffic_buckets WHERE source = ? AND step = 3600 AND t >= ? AND t < ?')
      .run(source, hour, to);
    db.prepare(`
      INSERT INTO traffic_buckets
        (source, step, t, node, leaf, model, ok, failed, tokens_in, tokens_out, cached, duration_ms, cache_write, reasoning)
      SELECT source, 3600, t / 3600 * 3600 AS hour, node, leaf, model, SUM(ok), SUM(failed),
        SUM(tokens_in), SUM(tokens_out), SUM(cached), SUM(duration_ms),
        CASE WHEN COUNT(cache_write) = COUNT(*) THEN SUM(cache_write) END, SUM(reasoning)
      FROM traffic_buckets WHERE source = ? AND step = 60 AND t >= ? AND t < ?
      GROUP BY hour, node, leaf, model
    `).run(source, hour, to);
  });
}

/** For sources read by position (a log, a counter): each event arrives exactly once. */
export function addRows(db, source, rows, patch = null) {
  transaction(db, () => {
    insertRows(db, source, 60, rows);
    insertRows(db, source, HOUR, rows);
    if (patch) setState(db, source, patch);
  });
}

export function prune(db, now) {
  const remove = db.prepare('DELETE FROM traffic_buckets WHERE step = ? AND t < ?');
  remove.run(60, floorTo(now - MINUTE_KEEP, HOUR));
  remove.run(HOUR, floorTo(now - HOUR_KEEP, HOUR));
}

export function getState(db, source) {
  const row = db.prepare('SELECT last_ok, error, data FROM traffic_sources WHERE source = ?').get(source);
  return row ? { lastOk: row.last_ok, error: row.error, data: JSON.parse(row.data) } : null;
}

export function setState(db, source, patch) {
  const next = { lastOk: null, error: null, data: {}, ...getState(db, source), ...patch };
  db.prepare(`
    INSERT INTO traffic_sources (source, last_ok, error, data) VALUES (?, ?, ?, ?)
    ON CONFLICT DO UPDATE SET last_ok = excluded.last_ok, error = excluded.error, data = excluded.data
  `).run(source, next.lastOk, next.error, JSON.stringify(next.data));
}
