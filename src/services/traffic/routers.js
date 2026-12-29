import { providerName, safeLabel } from './names.js';

function failure(code, statusCode) {
  return Object.assign(new Error('Router traffic endpoint failed'), { code, statusCode });
}

export function routerReader({ key, baseUrl, token, fetchImpl = fetch }) {
  return {
    async read({ from, to, step }) {
      const url = new URL(`/api/internal/portal/traffic?from=${from}&to=${to}&step=${step}`, baseUrl);
      const response = await fetchImpl(url, {
        headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) throw failure('router_error', response.status);
      const body = await response.json().catch(() => null);
      if (!Array.isArray(body?.accounts) || !Array.isArray(body?.buckets)) throw failure('bad_answer');

      const nodeNames = new Map(body.accounts.map((entry) => [entry.provider, entry.providerName]));
      const account = (entry, listed) => ({
        id: String(entry.id),
        provider: String(entry.provider || ''),
        providerName: providerName(entry.provider, safeLabel(entry.providerName, entry.provider, '').trim()),
        label: safeLabel(entry.label, entry.provider, entry.id, entry.providerName),
        authType: entry.authType || null,
        active: listed && entry.active !== false,
        portalId: Number.isInteger(entry.portalId) ? entry.portalId : null,
        listed,
      });
      const accounts = new Map(body.accounts.map((entry) => [String(entry.id), account(entry, true)]));
      const rows = body.buckets.map((bucket) => {
        // Traffic can outlive its connection, and a keyless provider has none.
        const leaf = bucket.connectionId ? String(bucket.connectionId) : `provider:${bucket.provider}`;
        if (!accounts.has(leaf)) {
          accounts.set(leaf, account({
            id: leaf,
            provider: bucket.provider,
            providerName: nodeNames.get(bucket.provider),
            label: bucket.connectionId ? '' : providerName(bucket.provider, nodeNames.get(bucket.provider)),
          }, false));
        }
        return {
          t: Number(bucket.t),
          node: key,
          leaf,
          model: String(bucket.model || '(unknown)'),
          ok: Number(bucket.ok) || 0,
          failed: Number(bucket.failed) || 0,
          tokensIn: Number(bucket.tokensIn) || 0,
          tokensOut: Number(bucket.tokensOut) || 0,
          cached: Number(bucket.cached) || 0,
          cacheWrite: Number.isFinite(bucket.cacheWrite) ? bucket.cacheWrite : null,
          reasoning: Number.isFinite(bucket.reasoning) ? bucket.reasoning : null,
          durationMs: Number(bucket.durationMs) || 0,
        };
      });
      return { rows, accounts: [...accounts.values()], data: { failuresSince: Number(body.failuresSince) || null } };
    },
  };
}
