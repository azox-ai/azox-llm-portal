import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { BlockList, isIPv4 } from 'node:net';
import { join } from 'node:path';
import { hostOf } from './names.js';

const FILE = 'access.log';
// Calls from the gateway arrive from the Docker network. Anything else is a
// person or a test calling GPUStack directly, which is not gateway traffic.
const docker = new BlockList();
docker.addSubnet('172.16.0.0', 12);

function parseLine(text) {
  let entry;
  try { entry = JSON.parse(text); } catch { return null; }
  if (entry.method !== 'POST' || !String(entry.route_name).startsWith('ai-route')) return null;
  const client = String(entry.x_forwarded_for || '').split(',')[0].trim();
  if (!isIPv4(client) || !docker.check(client)) return null;
  const time = Date.parse(entry.start_time);
  const code = Number(entry.response_code);
  // 499 and 0: the client went away, so the server neither served nor failed.
  if (!Number.isFinite(time) || !code || code === 499) return null;
  let ai = {};
  try { ai = JSON.parse(entry.ai_log) || {}; } catch { /* a refused call has no model details */ }
  const ok = code >= 200 && code < 400;
  return {
    t: Math.floor(time / 60_000) * 60,
    node: 'gpustack',
    leaf: hostOf(entry.upstream_host),
    model: String(ai.model || '(unknown)'),
    ok: ok ? 1 : 0,
    failed: ok ? 0 : 1,
    tokensIn: Number(ai.input_token) || 0,
    tokensOut: Number(ai.output_token) || 0,
    cached: 0,
    durationMs: ok ? Number(entry.duration) || 0 : 0,
  };
}

/** Reads complete lines from `start` and returns the position after the last one. */
async function readFrom(path, start, onLine) {
  let position = start;
  let rest = Buffer.alloc(0);
  for await (const chunk of createReadStream(path, { start })) {
    const data = Buffer.concat([rest, chunk]);
    const end = data.lastIndexOf(10) + 1;
    if (end) data.toString('utf8', 0, end - 1).split('\n').forEach(onLine);
    rest = data.subarray(end);
    position += end;
  }
  return position;
}

export async function readNewLines(dir, cursor) {
  // Rotation renames access.log to access.log.1 and so on, so the inode tells
  // which file the previous run stopped in.
  const names = (await readdir(dir)).filter((name) => name === FILE || /^access\.log\.\d+$/.test(name));
  if (!names.includes(FILE)) throw Object.assign(new Error('Log not found'), { code: 'ENOENT' });
  const age = (name) => (name === FILE ? 0 : Number(name.slice(FILE.length + 1)));
  const files = await Promise.all(names.sort((a, b) => age(b) - age(a)).map(async (name) => {
    const info = await stat(join(dir, name));
    return { path: join(dir, name), ino: info.ino, size: info.size };
  }));
  const at = cursor ? files.findIndex((file) => file.ino === cursor.ino && file.size >= cursor.offset) : -1;

  const buckets = new Map();
  const onLine = (text) => {
    const row = parseLine(text);
    if (!row) return;
    const key = JSON.stringify([row.t, row.leaf, row.model]);
    const known = buckets.get(key);
    if (!known) { buckets.set(key, row); return; }
    for (const field of ['ok', 'failed', 'tokensIn', 'tokensOut', 'durationMs']) known[field] += row[field];
  };
  let next = cursor;
  for (const [index, file] of files.slice(Math.max(at, 0)).entries()) {
    const start = at >= 0 && index === 0 ? cursor.offset : 0;
    next = { ino: file.ino, offset: await readFrom(file.path, start, onLine) };
  }
  return { rows: [...buckets.values()], cursor: next };
}
