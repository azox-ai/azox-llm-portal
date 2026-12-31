import pg from 'pg';
import { describeHost, nodeKey } from './names.js';

// "startTime" is a timestamp without time zone holding UTC. Every column named
// here must be in the read-only role's column grant, and none may be a prompt,
// key or user column.
const QUERY = `
  SELECT floor(extract(epoch FROM "startTime") / $3::int)::bigint * $3::int AS t,
    api_base, custom_llm_provider AS provider,
    COALESCE(NULLIF(model_group, ''), NULLIF(model, ''), '(unknown)') AS model,
    model AS upstream,
    COALESCE(status, 'success') = 'success' AS ok,
    count(*) AS n, sum(prompt_tokens) AS tokens_in, sum(completion_tokens) AS tokens_out,
    sum(request_duration_ms) AS ms
  FROM "LiteLLM_SpendLogs"
  WHERE "startTime" >= to_timestamp($1::bigint) AT TIME ZONE 'UTC'
    AND "startTime" < to_timestamp($2::bigint) AT TIME ZONE 'UTC'
  GROUP BY 1, 2, 3, 4, 5, 6`;

export function litellmReader(query) {
  return {
    // 2: rows for LocalAI keep the model it was asked for, which tells the workstation.
    version: 2,
    async read({ from, to, step }) {
      const result = await query(QUERY, [from, to, step]);
      return {
        rows: result.map((row) => {
          const node = nodeKey({ apiBase: row.api_base, provider: row.provider, ok: row.ok });
          return {
            t: Number(row.t),
            node,
            leaf: describeHost(node).id === 'localai' ? row.upstream || '' : '',
            model: row.model,
            ok: row.ok ? Number(row.n) : 0,
            failed: row.ok ? 0 : Number(row.n),
            tokensIn: Number(row.tokens_in) || 0,
            tokensOut: Number(row.tokens_out) || 0,
            cached: 0,
            // Failed calls end early or time out, so they would distort the average.
            durationMs: row.ok ? Number(row.ms) || 0 : 0,
          };
        }),
      };
    },
  };
}

export function litellmPool(connectionString) {
  const pool = new pg.Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: 5000,
    statement_timeout: 20_000,
    query_timeout: 25_000,
    options: '-c default_transaction_read_only=on',
    application_name: 'llm-portal-traffic',
  });
  // An idle connection dropped by the server is reported here; the next read reconnects.
  pool.on('error', () => {});
  return { query: async (text, params) => (await pool.query(text, params)).rows, end: () => pool.end() };
}
