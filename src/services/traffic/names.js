// Friendly names only. An entry missing here never hides traffic: an unknown
// host or provider is shown under its own name.
const TOOLS = [
  [/9router/, 'ninerouter', '9Router'],
  [/omniroute/, 'omniroute', 'OmniRoute'],
  [/gpustack/, 'gpustack', 'GPUStack'],
  [/localai/, 'localai', 'LocalAI'],
];
const PROVIDER_HOSTS = [
  [/(^|\.)openrouter\.ai$/, 'openrouter'],
  [/(^|\.)anthropic\.com$/, 'anthropic'],
  [/(^|\.)openai\.com$/, 'openai'],
  [/(^|\.)vngcloud\.vn$/, 'greennode'],
  [/(^|\.)x\.ai$/, 'xai'],
  [/(^|\.)googleapis\.com$/, 'gemini'],
];
const PROVIDERS = {
  claude: 'Claude', codex: 'Codex', 'grok-cli': 'Grok', anthropic: 'Anthropic API', openai: 'OpenAI API',
  openrouter: 'OpenRouter', greennode: 'GreenNode', xai: 'xAI API', gemini: 'Gemini API',
};

export const NO_NODE = 'none';

export function hostOf(url) {
  if (!url) return '';
  try {
    return new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(url) ? url : `http://${url}`).hostname.toLowerCase();
  } catch {
    return '';
  }
}

/** Where LiteLLM sent a request. The port is dropped: one tool is logged with and without it. */
export function nodeKey({ apiBase, provider, ok }) {
  return hostOf(apiBase) || (ok && provider) || NO_NODE;
}

export function providerName(id, nodeName) {
  return PROVIDERS[id] || nodeName || id || 'Unknown';
}

export function describeHost(host, names = {}) {
  if (host === NO_NODE) return { id: NO_NODE, name: 'No tool reached', kind: 'none' };
  const tool = TOOLS.find(([pattern, id]) => host === id || (!host.includes('.') && pattern.test(host)));
  if (tool) return { id: tool[1], name: names[host] || tool[2], kind: 'tool' };
  const id = PROVIDER_HOSTS.find(([pattern]) => pattern.test(host))?.[1] || host;
  return { id, name: names[host] || providerName(id), kind: 'provider' };
}

export function safeLabel(label, provider, id, nodeName) {
  const text = typeof label === 'string' ? label.trim() : '';
  if (text && !text.includes('@')) return text.slice(0, 80);
  return `${providerName(provider, nodeName)} ${String(id).slice(0, 6)}`;
}
