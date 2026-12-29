import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/db/index.js';
import {
  addRows, getState, MINUTE_KEEP, HOUR_KEEP, prune, readPlan, replaceRange, setState,
} from '../src/services/traffic/store.js';
import { runTrafficTick } from '../src/services/traffic/collector.js';

const HOUR = 3600;
const DAY = 86400;
const NOW = 1_800_000_000 + 1234; // not aligned to a minute or an hour
const floor = (value, step) => Math.floor(value / step) * step;
const row = (t, values = {}) => ({ t, node: 'tool', leaf: '', model: 'm', ok: 1, failed: 0, tokensIn: 10, tokensOut: 2, cached: 3, durationMs: 40, ...values });
const total = (db, step) => db.prepare(
  'SELECT COALESCE(SUM(ok), 0) AS ok, COALESCE(SUM(failed), 0) AS failed, COUNT(*) AS n FROM traffic_buckets WHERE step = ?',
).get(step);

test('replacing the same range twice keeps one copy', () => {
  const db = openDatabase(':memory:');
  const from = floor(NOW, HOUR);
  const range = { from, to: from + 1800, step: 60 };
  const rows = [row(from + 60, { ok: 5 }), row(from + 60, { ok: 2 }), row(from + 120, { failed: 3 })];
  replaceRange(db, 'litellm', range, rows);
  replaceRange(db, 'litellm', range, rows);
  assert.deepEqual({ ...total(db, 60) }, { ok: 8, failed: 3, n: 2 });
  assert.deepEqual({ ...total(db, HOUR) }, { ok: 8, failed: 3, n: 1 });
});

test('a late row changes its old minute and its hour, and nothing outside the range', () => {
  const db = openDatabase(':memory:');
  const hour = floor(NOW, HOUR);
  replaceRange(db, 'litellm', { from: hour, to: hour + HOUR, step: 60 }, [row(hour), row(hour + 1800)]);
  replaceRange(db, 'litellm', { from: hour + 1200, to: hour + HOUR, step: 60 }, [row(hour + 1200, { failed: 1 }), row(hour + 1800)]);
  assert.deepEqual({ ...total(db, 60) }, { ok: 3, failed: 1, n: 3 });
  assert.deepEqual({ ...total(db, HOUR) }, { ok: 3, failed: 1, n: 1 });
});

test('replacing one source leaves another source alone', () => {
  const db = openDatabase(':memory:');
  const hour = floor(NOW, HOUR);
  const range = { from: hour, to: hour + 60, step: 60 };
  replaceRange(db, 'a', range, [row(hour)]);
  replaceRange(db, 'b', range, [row(hour)]);
  replaceRange(db, 'a', range, []);
  assert.equal(total(db, 60).ok, 1);
  assert.equal(total(db, HOUR).ok, 1);
});

test('added rows accumulate in the minute and in the hour', () => {
  const db = openDatabase(':memory:');
  const hour = floor(NOW, HOUR);
  addRows(db, 'gpustack', [row(hour + 61)]);
  addRows(db, 'gpustack', [row(hour + 65), row(hour + 130)]);
  assert.deepEqual({ ...total(db, 60) }, { ok: 3, failed: 0, n: 2 });
  assert.deepEqual({ ...total(db, HOUR) }, { ok: 3, failed: 0, n: 1 });
});

test('the first read plan covers 31 days without gap or overlap', () => {
  const plan = readPlan(null, NOW);
  assert.ok(plan[0].from <= NOW - 31 * DAY + HOUR);
  assert.ok(plan.at(-1).to > NOW);
  plan.forEach((range, index) => {
    assert.ok(range.to - range.from <= DAY && range.to > range.from);
    assert.equal(range.from % range.step, 0);
    if (index) assert.equal(range.from, plan[index - 1].to);
  });
  const minutes = plan.filter((range) => range.step === 60);
  assert.equal(minutes[0].from, floor(NOW - 48 * HOUR, HOUR));
});

test('a normal run re-reads 30 minutes in one range', () => {
  const plan = readPlan({ lastOk: NOW - 60 }, NOW);
  assert.deepEqual(plan, [{ from: floor(NOW - 60 - 1800, 60), to: floor(NOW, 60) + 60, step: 60 }]);
});

test('after three days off, the missing range is read once', () => {
  const plan = readPlan({ lastOk: NOW - 3 * DAY }, NOW);
  assert.equal(plan[0].step, HOUR);
  assert.equal(plan[0].from, floor(NOW - 3 * DAY - 1800, HOUR));
  plan.slice(1).forEach((range, index) => assert.equal(range.from, plan[index].to));

  const db = openDatabase(':memory:');
  const old = floor(NOW - 3 * DAY - HOUR * 5, HOUR);
  replaceRange(db, 'litellm', { from: old, to: old + HOUR, step: HOUR }, [row(old, { ok: 7 })]);
  for (let run = 0; run < 2; run += 1) {
    for (const range of plan) replaceRange(db, 'litellm', range, [row(range.from)]);
  }
  assert.equal(total(db, HOUR).ok, 7 + plan.length);
});

test('prune keeps 48 hours of minutes and 31 days of hours', () => {
  const db = openDatabase(':memory:');
  addRows(db, 's', [row(NOW - MINUTE_KEEP - 2 * HOUR), row(NOW - MINUTE_KEEP + HOUR), row(NOW - HOUR_KEEP - 2 * HOUR), row(NOW)]);
  prune(db, NOW);
  assert.equal(total(db, 60).n, 2);
  assert.equal(total(db, HOUR).n, 3);
});

test('source state survives a partial update', () => {
  const db = openDatabase(':memory:');
  assert.equal(getState(db, 's'), null);
  setState(db, 's', { lastOk: 5, data: { offset: 9 } });
  setState(db, 's', { error: 'HTTP 502' });
  assert.deepEqual(getState(db, 's'), { lastOk: 5, error: 'HTTP 502', data: { offset: 9 } });
});

test('cache writes add up in a minute and an hour, and one row without them makes the sum unknown', () => {
  const db = openDatabase(':memory:');
  const hour = floor(NOW, HOUR);
  const sums = (step) => db.prepare('SELECT cache_write AS w FROM traffic_buckets WHERE step = ? ORDER BY t').all(step).map((item) => item.w);
  replaceRange(db, 'r', { from: hour, to: hour + HOUR, step: 60 }, [row(hour, { cacheWrite: 4 }), row(hour, { cacheWrite: 3 }), row(hour + 60, { cacheWrite: 0 })]);
  assert.deepEqual([sums(60), sums(HOUR)], [[7, 0], [7]]);
  replaceRange(db, 'r', { from: hour + 60, to: hour + HOUR, step: 60 }, [row(hour + 60, { cacheWrite: 1 }), row(hour + 60)]);
  assert.deepEqual([sums(60), sums(HOUR)], [[7, null], [null]]);
});

test('reasoning adds up what was reported, and stays unknown when nothing was', () => {
  const db = openDatabase(':memory:');
  const hour = floor(NOW, HOUR);
  const sums = (step) => db.prepare('SELECT reasoning AS r FROM traffic_buckets WHERE step = ? ORDER BY t').all(step).map((item) => item.r);
  replaceRange(db, 'r', { from: hour, to: hour + HOUR, step: 60 }, [row(hour), row(hour, { reasoning: 3 }), row(hour), row(hour + 60)]);
  assert.deepEqual([sums(60), sums(HOUR)], [[3, null], [3]]);
  replaceRange(db, 'r', { from: hour, to: hour + HOUR, step: 60 }, [row(hour), row(hour)]);
  assert.deepEqual([sums(60), sums(HOUR)], [[null], [null]]);
});

test('an existing database gets the token columns it lacks, and routers are read again in full once', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'traffic-')), 'portal.sqlite');
  let db = openDatabase(path);
  db.exec('ALTER TABLE traffic_buckets DROP COLUMN cache_write; ALTER TABLE traffic_buckets DROP COLUMN reasoning');
  db.prepare("INSERT INTO traffic_buckets (source, step, t, node, leaf, model, ok) VALUES ('ninerouter', 60, ?, 'ninerouter', 'a', 'm', 1)").run(floor(NOW - 60, 60));
  for (const key of ['ninerouter', 'litellm']) setState(db, key, { lastOk: NOW - 60, data: { failuresSince: 5 } });
  db.close();
  db = openDatabase(path);
  assert.equal(total(db, 60).ok, 1, 'old numbers stay');
  assert.equal(getState(db, 'litellm').data.readAll, undefined);
  let reads = 0;
  let broken = true;
  const source = { key: 'ninerouter', read: async () => {
    reads += 1;
    if (broken && reads === 3) throw new Error('down');
    return { rows: [] };
  } };
  await runTrafficTick(db, [source], NOW);
  assert.equal(getState(db, 'ninerouter').data.readAll, 1, 'a full read that broke off starts again');
  broken = false;
  reads = 0;
  await runTrafficTick(db, [source], NOW);
  assert.ok(reads > 30, String(reads));
  assert.deepEqual(getState(db, 'ninerouter').data, { failuresSince: 5 });
  db.close();
  db = openDatabase(path);
  reads = 0;
  await runTrafficTick(db, [source], NOW + 60);
  assert.equal(reads, 1, 'a restart does not read everything again');
  db.close();
});
