import { trafficScript } from './traffic-client.js';

export const appScript = String.raw`
const state = {
  me: null,
  accounts: [],
  routers: {},
  tab: 'providers',
  toast: null,
  toastTimer: null,
  quotas: {},
  sponsors: [],
  models: [],
  modelFamilies: [],
  modelTiers: [],
  users: [],
  audit: { items: [], page: 1, pageSize: 20, total: 0, totalPages: 1 },
  settings: null,
  quotaPolicy: null,
  modal: null,
  view: null,
  passwordError: null,
  loginError: null,
  loginNotice: null,
  connectionFilter: 'all',
  quotaRefreshTimer: null,
};

const $ = (id) => document.getElementById(id);

const THEME_KEY = 'portal-theme';
const SIDEBAR_KEY = 'portal-sidebar';
const AUDIT_TIME_ZONE = 'Asia/Ho_Chi_Minh';
const QUOTA_REFRESH_INTERVAL_MS = 5 * 60 * 1000;
const QUOTA_POST_RESET_DELAY_MS = 5 * 1000;
const TAB_PATHS = {
  providers: '/providers',
  models: '/models',
  sponsors: '/sponsors',
  traffic: '/traffic',
  admin: '/admin',
  audit: '/audit',
};
const ADMIN_TABS = ['traffic', 'admin', 'audit'];
const PATH_TABS = {
  '/providers': 'providers',
  '/models': 'models',
  '/sponsors': 'sponsors',
  '/traffic': 'traffic',
  '/admin': 'admin',
  '/audit': 'audit',
};

function tabFromPath(pathname) {
  return PATH_TABS[pathname] || null;
}

function pathForTab(tab) {
  return TAB_PATHS[tab] || TAB_PATHS.providers;
}

function tabIsAvailable(tab) {
  return Boolean(TAB_PATHS[tab]) && (!ADMIN_TABS.includes(tab) || state.me?.role === 'admin');
}

function syncTabUrl(tab, replace = false) {
  const path = pathForTab(tab);
  if (window.location.pathname !== path) {
    window.history[replace ? 'replaceState' : 'pushState']({ tab }, '', path);
  }
}

function storedTheme() {
  try { return localStorage.getItem(THEME_KEY); } catch { return null; }
}

function currentTheme() {
  const saved = storedTheme();
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function themeButton() {
  const theme = currentTheme();
  const label = theme === 'dark' ? 'Light mode' : 'Dark mode';
  return '<button class="theme-toggle" id="theme-toggle" title="' + label + '" aria-label="' + label + '">' +
    '<span class="ico">' + (theme === 'dark' ? '\u263C' : '\u263D') + '</span>' + label + '</button>';
}

function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(THEME_KEY, next); } catch { /* storage disabled: keep the in-memory theme */ }
  render();
}

const sidebarOpen = () => document.documentElement.dataset.sidebar === 'open';
// Here the open sidebar covers the page instead of pushing it, and is not remembered.
const sidebarCovers = () => window.innerWidth <= 860;

function syncSidebarButton() {
  const button = $('sidebar-toggle');
  if (!button) return;
  const label = sidebarOpen() ? 'Collapse menu' : 'Expand menu';
  button.setAttribute('aria-expanded', String(sidebarOpen()));
  button.setAttribute('aria-label', label);
  button.title = label;
}

function setSidebar(open) {
  if (open) document.documentElement.dataset.sidebar = 'open';
  else delete document.documentElement.dataset.sidebar;
  if (!sidebarCovers()) {
    try { localStorage.setItem(SIDEBAR_KEY, open ? 'open' : 'collapsed'); } catch { /* storage disabled: keep it for this page */ }
  }
  syncSidebarButton();
  if (state.tab === 'traffic') drawTrafficWires();
}

function formatAuditTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || '-';
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: AUDIT_TIME_ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).formatToParts(date).filter((part) => part.type !== 'literal')
    .map((part) => [part.type, part.value]));
  return parts.day + '/' + parts.month + '/' + parts.year + ' ' +
    parts.hour + ':' + parts.minute + ':' + parts.second;
}

function formatDateTime(value) {
  // SQLite's timezone-less timestamps are UTC, just like upstream ISO values.
  const normalized = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(value)
    ? value.replace(' ', 'T') + 'Z' : value;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return '—';
  return formatAuditTime(date);
}
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

async function api(path, options = {}) {
  const headers = { ...(options.body ? { 'content-type': 'application/json' } : {}), ...(options.headers || {}) };
  if (state.me?.csrfToken) headers['x-csrf-token'] = state.me.csrfToken;
  const response = await fetch(path, { ...options, headers, credentials: 'same-origin' });
  const text = await response.text();
  let body = {};
  try { body = text ? JSON.parse(text) : {}; } catch { body = {}; }
  if (!response.ok) throw new Error(body.error || ('HTTP ' + response.status));
  return body;
}

const TOAST_MS = 3000;

// Every operation result, success or failure, is a top-center toast that hides
// after 3s. Input errors stay beside their form instead.
function showToast(text, kind = 'error') {
  if (state.toastTimer) clearTimeout(state.toastTimer);
  const id = (state.toast?.id || 0) + 1;
  state.toast = { id, text, kind };
  renderToast();
  state.toastTimer = setTimeout(() => {
    if (state.toast?.id !== id) return;
    state.toast = null;
    state.toastTimer = null;
    renderToast();
  }, TOAST_MS);
}

function renderToast() {
  const root = $('toast-root');
  if (!root) return;
  root.innerHTML = state.toast ? '<div class="toast ' + esc(state.toast.kind) + '" role="' + (state.toast.kind === 'ok' ? 'status' : 'alert') + '">' +
    esc(state.toast.text) + '</div>' : '';
}

function notify(text, kind = 'error') {
  render();
  showToast(text, kind);
}

async function refresh() {
  [state.accounts, state.routers, state.quotaPolicy] = await Promise.all([
    api('/api/accounts'),
    api('/api/router-status'),
    api('/api/me/quota-settings'),
  ]);
  if (state.me?.role === 'admin' && state.tab === 'admin') await loadAdmin();
  if (state.me?.role === 'admin' && state.tab === 'audit') await loadAudit();
  if (state.tab === 'sponsors') await loadSponsors();
  if (state.tab === 'models') await loadModels();
  render();
  // Quota is part of the Providers surface, so it loads with the page instead
  // of waiting for a click. Each card reports its own quota error.
  if (state.tab === 'providers') loadQuotas();
  if (state.tab === 'traffic') void loadTraffic();
}

async function loadQuotas() {
  await Promise.all(state.accounts.map(async (account) => {
    try {
      state.quotas[account.id] = await api('/api/accounts/' + account.id + '/quota');
    } catch (error) {
      state.quotas[account.id] = { plan: null, quotas: {},
        error: error.message || 'Quota unavailable. Retrying within 5 min.' };
    }
  }));
  // The background quota policy may have changed desired/router state while
  // this page was open, so refresh the connection rows with each quota poll.
  try {
    [state.accounts, state.routers] = await Promise.all([api('/api/accounts'), api('/api/router-status')]);
  } catch { /* keep the last rendered connection state */ }
  render();
  scheduleQuotaRefresh();
}

function scheduleQuotaRefresh() {
  if (state.quotaRefreshTimer) {
    clearTimeout(state.quotaRefreshTimer);
    state.quotaRefreshTimer = null;
  }
  if (!state.me || state.tab !== 'providers') return;

  const now = Date.now();
  const resetTimes = Object.values(state.quotas)
    .flatMap((quota) => Object.values(quota?.quotas || {}))
    .map((quota) => Date.parse(quota?.resetAt || ''))
    .filter((resetAt) => Number.isFinite(resetAt) && resetAt > now);
  const nextReset = resetTimes.length ? Math.min(...resetTimes) : NaN;
  const delay = Number.isFinite(nextReset) && nextReset > now
    ? Math.min(QUOTA_REFRESH_INTERVAL_MS, Math.max(QUOTA_POST_RESET_DELAY_MS, nextReset - now + QUOTA_POST_RESET_DELAY_MS))
    : QUOTA_REFRESH_INTERVAL_MS;

  state.quotaRefreshTimer = setTimeout(() => loadQuotas(), delay);
}

async function loadSponsors() {
  state.sponsors = await api('/api/sponsors');
}

async function loadModels() {
  state.models = await api('/api/models');
  state.modelFamilies = await api('/api/model-families');
  state.modelTiers = await api('/api/model-tiers');
}

async function loadAdmin() {
  [state.users, state.settings] = await Promise.all([
    api('/api/admin/users'),
    api('/api/admin/settings'),
  ]);
}

async function loadAudit(page = 1) {
  state.audit = await api('/api/admin/audit?page=' + page + '&pageSize=20');
}

function loginView() {
  // One card, one form: the login error stays inside the card instead of the page banner.
  return '<section class="auth-shell"><div class="auth-card"><div class="brand-mark">9</div>' +
    '<span class="eyebrow">LLM PORTAL</span><h2>Welcome back</h2>' +
    '<form id="login-user-form" class="login-form"><label>Username<input id="lu" autocomplete="username" autofocus></label>' +
    '<label>Password<input id="lp" type="password" autocomplete="current-password"></label>' +
    (state.loginError ? '<div class="notice error login-error">' + esc(state.loginError) + '</div>' : '') +
    (state.loginNotice ? '<div class="notice ok login-error">' + esc(state.loginNotice) + '</div>' : '') +
    '<div class="login-actions"><button class="primary" type="submit">Sign in</button>' +
    '<button id="login-new" type="button">New</button></div></form>' +
    '</div></section>';
}

function passwordView() {
  return '<section class="password-shell"><div class="panel compact password-panel"><div class="panel-head"><div><h2>Change password</h2></div></div>' +
    '<label>Current password<input id="cp" type="password" autocomplete="current-password"></label>' +
    '<label>New password<input id="np" type="password" autocomplete="new-password" placeholder="Minimum 12 characters"></label>' +
    (state.passwordError ? '<div class="notice error">' + esc(state.passwordError) + '</div>' : '') +
    '<div class="password-actions"><button id="btn-password-cancel">Cancel</button>' +
    '<button class="primary" id="btn-password">Update password</button></div></div></section>';
}

function statusBadge(value, label = value) {
  return '<span class="badge ' + esc(value) + '"><i aria-hidden="true"></i>' + esc(label) + '</span>';
}

function providerIcon(provider) {
  return '<span class="provider-icon ' + provider + '">' + (provider === 'claude' ? 'A' : '⌘') + '</span>';
}

function providerCard(provider, title, subtitle) {
  return '<article class="provider-card"><div class="provider-card-top">' + providerIcon(provider) +
    '<div><h3>' + esc(title) + '</h3><p>' + esc(subtitle) + '</p></div></div>' +
    '<div class="provider-card-meta"><span>OAuth</span><span>PKCE</span><span>Quota</span></div>' +
    '<button class="primary wide" data-add="' + provider + '">Connect ' + esc(title) + '</button></article>';
}

function providersView() {
  const filter = state.connectionFilter || 'all';
  const visibleAccounts = state.accounts.filter((account) => filter === 'all' || account.provider === filter);
  const cards = visibleAccounts.map(connectionCard).join('');
  const missingRouters = ['ninerouter', 'omniroute'].filter((router) => !state.routers[router]?.configured);
  return (missingRouters.length ? '<div class="notice bad">Router sync is not configured: ' + esc(missingRouters.join(', ')) + '.</div>' : '') +
    '<div class="panel"><div class="panel-head"><div><h2>Add provider</h2></div></div>' +
    '<div class="grid-cards">' + providerCard('claude', 'Claude Code', 'Anthropic OAuth account') +
    providerCard('codex', 'Codex', 'OpenAI ChatGPT OAuth account') + '</div></div>' +
    quotaPolicyPanel() +
    '<div class="panel connections-panel"><div class="panel-head"><div><h2>Connections</h2>' +
    '<p>Availability, router sync and quota. All times in GMT+7.</p></div>' +
    '<div class="connection-toolbar"><div class="connection-filter-group" id="connection-provider-filter" role="group" aria-label="Filter connections by provider">' +
    '<button type="button" class="connection-filter-chip' + (filter === 'all' ? ' active' : '') + '" data-connection-filter="all" aria-pressed="' + (filter === 'all') + '">All</button>' +
    '<button type="button" class="connection-filter-chip' + (filter === 'claude' ? ' active' : '') + '" data-connection-filter="claude" aria-pressed="' + (filter === 'claude') + '">Claude Code</button>' +
    '<button type="button" class="connection-filter-chip' + (filter === 'codex' ? ' active' : '') + '" data-connection-filter="codex" aria-pressed="' + (filter === 'codex') + '">Codex</button>' +
    '</div>' +
    '<span class="connection-count">' + visibleAccounts.length + ' connected</span></div></div>' +
    (cards ? '<div class="connections-grid">' + cards + '</div>' :
      '<div class="empty">' + (filter === 'all' ? 'No provider connections yet.' : 'No connections for this provider.') + '</div>') + '</div>';
}

function quotaPolicyPanel() {
  const policy = state.quotaPolicy || {
    sessionQuotaAutoDisable: true,
    sessionQuotaThresholdPercent: 30,
    sessionQuotaAutoEnable: true,
    source: 'admin',
    adminDefaults: {
      sessionQuotaAutoDisable: true,
      sessionQuotaThresholdPercent: 30,
      sessionQuotaAutoEnable: true,
    },
  };
  const defaults = policy.adminDefaults;
  const defaultsText = 'Admin defaults: auto-disable ' + (defaults.sessionQuotaAutoDisable ? 'on' : 'off') +
    ' at ' + defaults.sessionQuotaThresholdPercent + '% remaining; auto-enable ' +
    (defaults.sessionQuotaAutoEnable ? 'on' : 'off') + '.';
  return '<div class="panel quota-policy-panel"><div class="panel-head"><div><div class="title-with-badge"><h2>My quota policy</h2>' +
    '<span class="policy-source ' + esc(policy.source) + '">' + (policy.source === 'user' ? 'Custom' : 'Admin defaults') + '</span></div>' +
    '<p>Applies only to provider accounts sponsored by you. ' + esc(defaultsText) + '</p></div></div>' +
    '<form class="quota-settings-form personal-quota-form" id="user-quota-settings-form">' +
    '<div class="policy-settings-grid"><label class="policy-setting policy-switch check-setting">' +
    '<input id="user-quota-auto-disable" type="checkbox" role="switch"' + (policy.sessionQuotaAutoDisable ? ' checked' : '') + '>' +
    '<span><b>Auto-disable</b><small>Pause my accounts when any quota window reaches the threshold.</small></span></label>' +
    '<label class="policy-setting threshold-setting"><span class="setting-copy"><b>Remaining threshold</b>' +
    '<small>Pause when any quota window reaches this percentage.</small></span>' +
    '<span class="threshold-control"><input id="user-quota-threshold" type="number" min="0" max="100" step="1" ' +
    'aria-label="Remaining threshold percentage" value="' + esc(policy.sessionQuotaThresholdPercent) + '"><i aria-hidden="true">%</i></span></label>' +
    '<label class="policy-setting policy-switch check-setting"><input id="user-quota-auto-enable" type="checkbox" role="switch"' +
    (policy.sessionQuotaAutoEnable ? ' checked' : '') + '>' +
    '<span><b>Auto-enable after reset</b><small>Resume only accounts paused by this policy.</small></span></label></div>' +
    '<div class="policy-form-footer"><small>Changes apply on the next quota check.</small>' +
    '<div class="policy-actions"><button class="primary" type="submit">Save my policy</button>' +
    (policy.source === 'user' ? '<button id="use-admin-quota-defaults" type="button">Use admin defaults</button>' : '') +
    '</div></div></form></div>';
}

function quotaEntries(account) {
  const priority = { session: 0, weekly: 1, credits: 2 };
  return Object.entries(state.quotas[account.id]?.quotas || {})
    .map(([name, window]) => [name, window && typeof window === 'object' ? window : {}])
    .sort(([a], [b]) => (priority[a] ?? 2) - (priority[b] ?? 2));
}

function quotaRemaining(value) {
  if (value === null || value === undefined || value === '') return NaN;
  const remaining = Number(value);
  return Number.isFinite(remaining) ? Math.max(0, Math.min(100, remaining)) : NaN;
}

function accountAvailability(account) {
  const quota = state.quotas[account.id];
  const entries = quotaEntries(account);
  const threshold = account.quotaPolicy?.thresholdPercent ?? 0;
  const blocked = entries.filter(([, window]) => quotaRemaining(window.remaining) <= threshold);
  const exhausted = entries.find(([, window]) => quotaRemaining(window.remaining) === 0);
  const stale = blocked.length > 0 && blocked.every(([, window]) => Date.parse(window.resetAt || '') <= Date.now());
  if (account.credentialStatus && account.credentialStatus !== 'active') {
    return { status: 'needs_reauth', label: 'Re-auth required', message: 'Reconnect this account to restore access.' };
  }
  if (!account.enabled) {
    if (!account.quotaAutoDisabled) return { status: 'disabled', label: 'Disabled', message: '' };
    let message = 'Auto-disabled by quota. ';
    if (!quota) message += 'Loading current quota.';
    else if (quota.error) message += quota.error;
    else if (!entries.length) message += 'Upstream returned no quota window.';
    else if (entries.some(([, window]) => !Number.isFinite(quotaRemaining(window.remaining)))) message += 'Quota remaining is unknown.';
    else if (stale) message += 'Reset passed; awaiting fresh quota.';
    else if (blocked.length) {
      message += blocked.map(([name]) => quotaName(name, account.provider, quota.plan)).join(' + ') +
        ' at or below ' + threshold + '% remaining.';
      const resets = blocked.map(([, window]) => Date.parse(window.resetAt || '')).filter(Number.isFinite);
      if (resets.length) message += ' Reset: ' + formatDateTime(Math.max(...resets)) + '.';
    } else message += 'Quota recovered; awaiting policy check.';
    if (account.quotaPolicy?.autoEnable === false) message += ' Auto-enable is off; enable manually when quota recovers.';
    return { status: 'pending', label: 'Quota paused', message };
  }
  if (account.status !== 'active') {
    if (account.status === 'needs_reauth') return { status: 'needs_reauth', label: 'Re-auth required', message: 'A router reports that credentials need renewal.' };
    return { status: account.status || 'pending', label: account.status === 'failed' ? 'Sync failed' : 'Sync pending', message: '' };
  }
  if (Date.parse(account.accessExpiresAt || '') <= Date.now()) {
    return { status: 'pending', label: 'Token expired', message: 'Access token expired; awaiting refresh.' };
  }
  if (!quota) return { status: 'pending', label: 'Checking quota', message: '' };
  if (quota.error) return { status: 'pending', label: 'Quota unavailable', message: quota.error };
  if (!entries.length || entries.some(([, window]) => !Number.isFinite(quotaRemaining(window.remaining)))) {
    return { status: 'pending', label: 'Quota unknown', message: '' };
  }
  if (stale) return { status: 'pending', label: 'Checking reset', message: 'Reset passed; awaiting fresh quota.' };
  if (exhausted) {
    return { status: 'failed', label: 'Quota exhausted', message: quotaName(exhausted[0], account.provider, quota.plan) +
      ' exhausted. Routing is enabled, but quota must recover before this account can serve requests.' };
  }
  if (account.quotaPolicy?.autoDisable && blocked.length) {
    return { status: 'pending', label: 'Quota low', message: 'Quota reached the ' + threshold +
      '% policy threshold; awaiting auto-disable.' };
  }
  return { status: 'active', label: 'Ready', message: '' };
}

function connectionCard(account) {
  const availability = accountAvailability(account);
  const providerName = account.provider === 'claude' ? 'Claude Code' : 'Codex';
  const expiry = account.accessExpiresAt ? formatDateTime(account.accessExpiresAt) : 'Not reported';
  const editAction = account.provider === 'claude'
    ? '<button class="account-edit" type="button" aria-label="Edit account name" title="Edit account name" data-edit-account="' +
      account.id + '" data-account-name="' + esc(account.displayName) + '">' +
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      '<path d="m16 3 5 5M4 20l4-1L21 6a2.12 2.12 0 0 0-3-3L5 16l-1 4Z"/></svg></button>'
    : '';
  return '<article class="connection-card"><header class="connection-card-head"><div class="account-name">' +
    providerIcon(account.provider) + '<div><div class="account-title"><h3>' + esc(account.displayName) + '</h3>' + editAction +
    '</div><span class="provider-label">' + esc(providerName) + '</span>' +
    '<small>Sponsored by ' + esc(account.owner) + ' · Portal ID ' + account.id + '</small></div></div>' +
    statusBadge(availability.status, availability.label) + '</header>' +
    '<div class="connection-statuses"><div><span>Routing</span>' + statusBadge(account.enabled ? 'active' : 'disabled', account.enabled ? 'Enabled' : 'Disabled') + '</div>' +
    '<div><span>9Router sync</span>' + statusBadge(account.routers.ninerouter?.status || 'pending') + '</div>' +
    '<div><span>OmniRoute sync</span>' + statusBadge(account.routers.omniroute?.status || 'pending') + '</div></div>' +
    (availability.message ? '<div class="quota-policy-warning ' + availability.status + '">' + esc(availability.message) + '</div>' : '') +
    quotaStrip(account) +
    '<div class="connection-token"><span>Access token expires</span><strong>' + esc(expiry) + '</strong></div>' +
    '<footer class="connection-actions"><button data-toggle="' + account.id + '" data-enabled="' + (account.enabled ? '0' : '1') + '">' +
    (account.enabled ? 'Disable' : 'Enable') + '</button><button data-retry="' + account.id + '">Sync</button>' +
    '<button data-reauth="' + account.id + '" data-provider="' + esc(account.provider) + '">Re-auth</button>' +
    '<button class="danger" data-remove-account="' + account.id + '">Delete</button></footer></article>';
}

function quotaStrip(account) {
  const quota = state.quotas[account.id];
  if (!quota) return '<div class="connection-quotas"><span class="quota-hint">Loading quota…</span></div>';
  if (quota.error && (account.enabled || account.quotaAutoDisabled)) return '';
  if (quota.error) return '<div class="connection-quotas"><span class="quota-hint">' +
    esc(quota.error) + '</span></div>';
  const entries = quotaEntries(account);
  if (!entries.length) return '<div class="connection-quotas"><span class="quota-hint">Upstream returned no quota window.</span></div>';
  return '<div class="connection-quotas"><div class="quota-section-title">' + entries.length +
    (entries.length === 1 ? ' quota window' : ' quota windows') + '</div>' +
    entries.map(([name, value]) => {
      const remaining = quotaRemaining(value.remaining);
      const level = !Number.isFinite(remaining) ? 'unknown' : remaining <= 20 ? 'low' : remaining <= 50 ? 'medium' : 'healthy';
      return '<div class="quota-meter ' + level + '"><div class="quota-meter-head"><span><i></i>' +
        esc(quotaName(name, account.provider, quota.plan)) + '</span><strong>' +
        (name === 'credits' ? quotaPercent(value.used) + ' used' : quotaPercent(value.remaining) + ' remaining') + '</strong></div>' +
        '<div class="progress" role="progressbar" aria-label="' + esc(quotaName(name, account.provider, quota.plan)) +
        ' remaining" aria-valuemin="0" aria-valuemax="100"' + (Number.isFinite(remaining) ? ' aria-valuenow="' + remaining + '"' : '') + '>' +
        '<span style="width:' + (Number.isFinite(remaining) ? remaining : 0) + '%"></span></div><small>' + (name === 'credits' ? quotaPercent(value.remaining) + ' remaining · Monthly credit usage' : quotaResetLabel(value.resetAt, name)) + '</small></div>';
    }).join('') +
    '</div>';
}

function quotaName(name, provider, plan) {
  if (name === 'session' && provider === 'codex' && String(plan || '').trim().toLowerCase() === 'pro') return 'Weekly (7d)';
  if (name === 'session') return 'Session (5h)';
  if (name === 'weekly') return 'Weekly (7d)';
  if (name === 'credits') return 'Credits';
  return name;
}

function quotaPercent(value) {
  const percent = quotaRemaining(value);
  if (!Number.isFinite(percent)) return '—';
  if (percent > 0 && percent < 1) return '<1%';
  return Math.round(Math.max(0, Math.min(100, percent))) + '%';
}

function quotaResetLabel(resetAt, name) {
  if (name === 'credits') return 'Monthly credit usage';
  if (!resetAt) return 'Reset: —';
  const resetMs = Date.parse(resetAt);
  if (!Number.isFinite(resetMs)) return 'Reset: —';
  if (resetMs <= Date.now()) return 'Reset passed · refreshing within 5 min';
  return 'Reset: ' + formatDateTime(resetMs);
}

function sponsorsView() {
  const groups = state.sponsors.map((sponsor) => {
    const rows = sponsor.accounts.map((account) => '<tr><td><div class="account-name">' +
      providerIcon(account.provider) + '<div><strong>' + esc(account.displayName) + '</strong></div></div></td>' +
      '<td>' + esc(account.provider === 'claude' ? 'Claude Code' : 'Codex') + '</td>' +
      '<td>' + statusBadge(account.status) + '</td><td>' + statusBadge(account.routers.ninerouter?.status || 'pending') + '</td>' +
      '<td>' + statusBadge(account.routers.omniroute?.status || 'pending') + '</td></tr>').join('');
    return '<div class="panel sponsor-group"><div class="panel-head"><div><h2>' + esc(sponsor.username) +
      '</h2></div><span class="sponsor-count">' + sponsor.accounts.length + ' accounts</span></div>' +
      '<div class="table-wrap"><table><colgroup><col class="sponsor-account-col"><col class="sponsor-provider-col">' +
      '<col class="sponsor-state-col"><col class="sponsor-router-col"><col class="sponsor-router-col"></colgroup>' +
      '<thead><tr><th>Account</th><th>Provider</th><th>State</th><th>9Router</th><th>OmniRoute</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div></div>';
  }).join('');
  return groups || '<div class="panel empty">No sponsors available.</div>';
}

// Tiers and families are both admin-managed tag catalogs with the same UI.
const TAG_KINDS = {
  tier: { list: 'modelTiers', path: '/api/model-tiers', label: 'Tier', heading: 'Model tier', intro: 'Rank models by capability tier.', placeholder: 'model-max' },
  family: { list: 'modelFamilies', path: '/api/model-families', label: 'Family', heading: 'Model family', intro: 'Group models across families.', placeholder: 'code' },
};

function tagLabel(entry) {
  return '<span class="family-tag">#' + entry.id + ' ' + esc(entry.title) + '</span>';
}

function tagPanel(kind, admin) {
  const config = TAG_KINDS[kind];
  const name = config.label.toLowerCase();
  const tags = state[config.list].map((tag) => '<div class="family-item">' + tagLabel(tag) +
    (admin ? '<button data-edit-' + kind + '="' + tag.id + '" aria-label="Rename ' + name + ' ' + esc(tag.title) + '">Edit</button>' +
      '<button class="danger" data-delete-' + kind + '="' + tag.id + '" aria-label="Delete ' + name + ' ' + esc(tag.title) + '">Delete</button>' : '') + '</div>').join('');
  return '<div class="panel"><div class="panel-head"><div><h2>' + config.heading + '</h2><p>' + config.intro + '</p></div>' +
    (admin ? '<button class="primary" id="add-' + kind + '">Add</button>' : '') + '</div><div class="family-list">' +
    (tags || '<p class="field-hint">No ' + (kind === 'family' ? 'families' : 'tiers') + ' yet.</p>') + '</div></div>';
}

function formatPrice(value) {
  return '$' + Number(value).toLocaleString('en-US', { maximumFractionDigits: 8 });
}

function modelView() {
  const admin = state.me?.role === 'admin';
  const rows = state.models.map((item, index) => {
    const tiers = (item.tiers || []).map(tagLabel).join('');
    const currentStatus = item.status || 'inactive';
    const statusCell = admin ? '<label class="model-switch"><input type="checkbox" data-status-model="' + item.id + '" role="switch" aria-label="Activate ' + esc(item.model) + '"' +
      (currentStatus === 'active' ? ' checked' : '') + '><span>' + currentStatus + '</span></label>' : '<span>' + currentStatus + '</span>';
    const actions = admin ? '<td class="actions model-actions">' +
      '<button data-move-model="' + item.id + '" data-direction="up" aria-label="Move ' + esc(item.model) + ' up"' + (index === 0 ? ' disabled' : '') + '>↑</button>' +
      '<button data-move-model="' + item.id + '" data-direction="down" aria-label="Move ' + esc(item.model) + ' down"' + (index === state.models.length - 1 ? ' disabled' : '') + '>↓</button>' +
      '<button data-edit-model="' + item.id + '">Edit</button><button class="danger" data-delete-model="' + item.id + '">Delete</button></td>' : '';
    const family = (item.families || []).map(tagLabel).join('');
    return '<tr><td class="model-index">' + (index + 1) + '</td><td><code class="model-id">' + esc(item.model) + '</code></td>' +
      '<td class="tier-cell">' + (tiers ? '<div class="tier-badges">' + tiers + '</div>' : '—') + '</td><td class="family-cell">' + (family || '—') + '</td><td>' + statusCell + '</td>' +
      '<td class="model-price">' + formatPrice(item.inputPrice) + ' / ' + formatPrice(item.outputPrice) + '</td>' + actions + '</tr>';
  }).join('');
  return tagPanel('tier', admin) + tagPanel('family', admin) +
    '<div class="panel"><div class="panel-head"><div><h2>Model catalog</h2>' +
    '<p>Price per 1M input/output tokens. Reference only; this does not change gateway routing or billing.</p></div>' +
    (admin ? '<button class="primary" id="add-model">Add model</button>' : '') + '</div>' +
    '<div class="table-wrap"><table class="model-table"><thead><tr><th>#</th><th>Model</th><th>Tier</th><th>Family</th><th>Status</th><th>Price input/output</th>' +
    (admin ? '<th><span class="sr-only">Actions</span></th>' : '') + '</tr></thead><tbody>' +
    (rows || '<tr><td colspan="' + (admin ? 7 : 6) + '" class="empty">No models in catalog.</td></tr>') + '</tbody></table></div></div>';
}

function editModelModal(modal) {
  const tiers = state.modelTiers.map((tier) => '<label class="tier-option"><input type="checkbox" name="model-tier" value="' + tier.id + '"' +
    ((modal.tierIds || []).includes(tier.id) ? ' checked' : '') + '>' + esc(tier.title) + '</label>').join('');
  const families = state.modelFamilies.map((family) => '<label class="tier-option"><input type="checkbox" name="model-family" value="' + family.id + '"' +
    ((modal.familyIds || []).includes(family.id) ? ' checked' : '') + '>' + esc(family.title) + '</label>').join('');
  return modalFrame(modal.id ? 'Edit model' : 'Add model',
    '<form id="model-form"><label for="model-id">Model<input id="model-id" maxlength="160" required autocomplete="off" spellcheck="false" placeholder="provider/model" value="' + esc(modal.model) + '"></label>' +
    '<fieldset class="tier-fieldset"><legend>Tier</legend><div class="tier-options">' + (tiers || '<span class="field-hint">No tiers yet.</span>') + '</div></fieldset>' +
    '<fieldset class="tier-fieldset"><legend>Model family</legend><div class="tier-options">' + (families || '<span class="field-hint">No families yet.</span>') + '</div></fieldset>' +
    '<label class="model-switch"><input id="model-status" type="checkbox" role="switch"' + (modal.status === 'active' ? ' checked' : '') + '>Active</label>' +
    '<div class="price-fields"><label for="model-input-price">Input price ($/1M)<input id="model-input-price" type="number" min="0" step="any" inputmode="decimal" required value="' + esc(modal.inputPrice) + '"></label>' +
    '<label for="model-output-price">Output price ($/1M)<input id="model-output-price" type="number" min="0" step="any" inputmode="decimal" required value="' + esc(modal.outputPrice) + '"></label></div>' +
    (modal.error ? '<div class="notice error" role="alert">' + esc(modal.error) + '</div>' : '') + '</form>',
  '<button id="close-modal" type="button">Cancel</button><button class="primary" id="save-model" type="submit" form="model-form">Save</button>');
}

function adminView() {
  const userRows = state.users.map((user) => '<tr><td><div><strong>' + esc(user.username) + '</strong><small class="row-sub">' +
    esc(formatDateTime(user.createdAt)) + '</small></div></td><td><select class="role-select" data-role-user="' + user.id +
    '" data-current-role="' + esc(user.role) + '"><option value="user"' + (user.role === 'user' ? ' selected' : '') +
    '>user</option><option value="admin"' + (user.role === 'admin' ? ' selected' : '') + '>admin</option></select></td><td>' + user.accountCount +
    '</td><td>' + statusBadge(user.disabled ? 'disabled' : 'active') + '</td><td class="actions">' +
    '<button data-reset-user="' + user.id + '" data-username="' + esc(user.username) + '">Reset password</button>' +
    '<button data-disable="' + user.id + '" data-value="' + (user.disabled ? '0' : '1') + '">' + (user.disabled ? 'Enable' : 'Disable') + '</button>' +
    (user.id === state.me.id ? '' : '<button class="danger" data-remove-user="' + user.id + '" data-username="' + esc(user.username) + '">Remove</button>') +
    '</td></tr>').join('');
  const refreshLeadHours = state.settings?.refreshLeadHours ?? 8;
  const quotaAutoDisable = state.settings?.sessionQuotaAutoDisable ?? true;
  const quotaThreshold = state.settings?.sessionQuotaThresholdPercent ?? 30;
  const quotaAutoEnable = state.settings?.sessionQuotaAutoEnable ?? true;
  return '<div class="panel"><div class="panel-head"><div><h2>Token refresh</h2>' +
    '<p>Refresh provider tokens this many hours before expiry. Changes apply to the next scheduler run.</p></div></div>' +
    '<form class="settings-form" id="refresh-settings-form"><label>Before expiry (hours)' +
    '<input id="refresh-lead-hours" type="number" min="1" max="168" step="1" value="' + esc(refreshLeadHours) + '"></label>' +
    '<button class="primary" type="submit">Save</button></form></div>' +
    '<div class="panel"><div class="panel-head"><div><h2>Quota automation</h2>' +
    '<p>Protect provider accounts using every upstream quota window.</p></div></div>' +
    '<form class="quota-settings-form" id="quota-settings-form">' +
    '<label class="check-setting"><input id="quota-auto-disable" type="checkbox"' + (quotaAutoDisable ? ' checked' : '') + '>' +
    '<span><b>Auto-disable</b><small>Disable an account when any remaining quota reaches the threshold.</small></span></label>' +
    '<label>Remaining threshold (%)<input id="quota-threshold" type="number" min="0" max="100" step="1" value="' + esc(quotaThreshold) + '"></label>' +
    '<label class="check-setting"><input id="quota-auto-enable" type="checkbox"' + (quotaAutoEnable ? ' checked' : '') + '>' +
    '<span><b>Auto-enable after reset</b><small>Only accounts disabled by this policy are enabled again.</small></span></label>' +
    '<button class="primary" type="submit">Save</button></form></div>' +
    '<div class="panel"><div class="panel-head"><div><h2>User management</h2><p>Create, reset password, disable, or remove users.</p></div></div>' +
    '<form class="create-user" id="create-user-form"><label>Username<input id="new-user" placeholder="username" autocomplete="off"></label>' +
    '<label>Initial password<input id="new-pass" type="password" placeholder="Minimum 12 characters" autocomplete="new-password"></label>' +
    '<label>Role<select id="new-role"><option value="user">user</option><option value="admin">admin</option></select></label>' +
    '<button class="primary" type="submit">Create user</button></form><div class="table-wrap"><table><thead><tr><th>Username</th><th>Role</th>' +
    '<th>Accounts</th><th>State</th><th></th></tr></thead><tbody>' + userRows + '</tbody></table></div></div>' +
    '';
}

function auditView() {
  const auditRows = state.audit.items.map((entry) => '<tr><td title="' + esc(entry.time) + '">' + esc(formatAuditTime(entry.time)) + '</td><td>' + esc(entry.actor) +
    '</td><td>' + esc(entry.action) + '</td><td>' + esc(entry.target) + '</td></tr>').join('');
  return '<div class="panel"><div class="panel-head"><div><h2>Audit log</h2><p>Credential and token values never logged.</p></div></div>' +
    '<div class="table-wrap"><table><thead><tr><th>Time (GMT+7)</th><th>Actor</th><th>Action</th><th>Target</th></tr></thead><tbody>' +
    (auditRows || '<tr><td colspan="4" class="empty">No audit entries.</td></tr>') + '</tbody></table></div>' +
    '<div class="pagination"><button id="audit-prev"' + (state.audit.page <= 1 ? ' disabled' : '') + '>Previous</button>' +
    '<span>Page ' + state.audit.page + ' of ' + state.audit.totalPages + ' · ' + state.audit.total + ' entries</span>' +
    '<button id="audit-next"' + (state.audit.page >= state.audit.totalPages ? ' disabled' : '') + '>Next</button></div></div>';
}

function oauthModal(modal) {
  const providerName = modal.provider === 'claude' ? 'Claude Code' : 'Codex';
  const actionName = modal.accountId === null || modal.accountId === undefined ? 'Connect' : 'Re-authenticate';
  const pasteLabel = modal.provider === 'claude' ? 'authorization code (code#state)' : 'full callback URL';
  const placeholder = modal.provider === 'claude' ? 'Paste code#state here...' : 'http://localhost:1455/auth/callback?code=...&state=...';
  const body = modal.loading
    ? '<div class="waiting-row"><span class="spinner"></span>Preparing secure OAuth session…</div>'
    : '<div class="waiting-row"><span class="spinner"></span>Waiting for browser authorization…</div>' +
      '<div class="step"><div class="step-title"><span class="step-num">1</span>Open OAuth URL in browser</div>' +
      '<p class="step-hint">The popup opens just like 9Router. If it is blocked, use the Open OAuth button.</p>' +
      '<div class="auth-url"><input id="oauth-url" value="' + esc(modal.url) + '" readonly>' +
      '<button id="copy-oauth">Copy</button><button class="primary" id="open-oauth">Open OAuth</button></div></div>' +
      '<div class="divider"><i></i><span>then</span><i></i></div>' +
      '<div class="step"><div class="step-title"><span class="step-num">2</span>Paste ' + pasteLabel + '</div>' +
      '<p class="step-hint">' + (modal.provider === 'claude'
        ? 'After you authorize, Claude shows a code. Copy the whole code#state value.'
        : 'After the localhost redirect, copy the whole address bar URL even if the callback page fails to load.') + '</p>' +
      '<textarea id="oauth-callback" class="mono" placeholder="' + esc(placeholder) + '"></textarea></div>' +
      (modal.error ? '<div class="notice error">' + esc(modal.error) + '</div>' : '');
  return modalFrame(actionName + ' ' + providerName, body,
    modal.loading ? '<button id="close-modal">Cancel</button>' :
      '<button id="close-modal">Cancel</button><button class="primary" id="complete-oauth">' + actionName + ' ' + providerName + '</button>');
}

function resetPasswordModal(modal) {
  return modalFrame('Reset password', '<p>Set a new password for <strong>' + esc(modal.username) + '</strong>. Their current sessions are signed out.</p>' +
    '<label>New password<input id="reset-pass" type="password" autocomplete="new-password" placeholder="Minimum 12 characters"></label>' +
    '<label>Confirm password<input id="reset-pass-confirm" type="password" autocomplete="new-password"></label>' +
    (modal.error ? '<div class="notice error">' + esc(modal.error) + '</div>' : ''),
  '<button id="close-modal">Cancel</button><button class="primary" id="confirm-reset">Reset password</button>');
}

function tagModal(modal) {
  const config = TAG_KINDS[modal.kind];
  return modalFrame((modal.id ? 'Rename ' : 'Add ') + config.heading.toLowerCase(),
    '<form id="tag-form"><label for="tag-title">Title<input id="tag-title" maxlength="64" required autocomplete="off" spellcheck="false" ' +
    'pattern="[a-z0-9_-]+" placeholder="' + config.placeholder + '" aria-describedby="tag-title-hint" value="' + esc(modal.title) + '"></label>' +
    '<p class="field-hint" id="tag-title-hint">Lowercase letters, digits, - or _; no spaces.</p>' +
    (modal.error ? '<div class="notice error" role="alert">' + esc(modal.error) + '</div>' : '') + '</form>',
  '<button id="close-modal" type="button">Cancel</button><button class="primary" id="save-tag" type="submit" form="tag-form">Save</button>');
}

function deleteModelModal(modal) {
  return modalFrame('Delete model', '<p>Delete <code>' + esc(modal.model) + '</code> from the catalog?</p>' +
    '<div class="notice bad">Its tier and family links are removed too. This cannot be undone.</div>' +
    (modal.error ? '<div class="notice error" role="alert">' + esc(modal.error) + '</div>' : ''),
  '<button id="close-modal">Cancel</button><button class="danger" id="confirm-delete-model">Delete model</button>');
}

function deleteTagModal(modal) {
  const config = TAG_KINDS[modal.kind];
  const name = config.label.toLowerCase();
  const usage = modal.modelCount ? 'It is removed from ' + modal.modelCount + ' model' + (modal.modelCount === 1 ? '' : 's') + ' first. ' : '';
  return modalFrame('Delete ' + config.heading.toLowerCase(), '<p>Delete ' + name + ' <strong>' + esc(modal.title) + '</strong>?</p>' +
    '<div class="notice bad">' + usage + 'This cannot be undone.</div>' +
    (modal.error ? '<div class="notice error" role="alert">' + esc(modal.error) + '</div>' : ''),
  '<button id="close-modal">Cancel</button><button class="danger" id="confirm-delete-tag">Delete ' + name + '</button>');
}

function removeUserModal(modal) {
  return modalFrame('Remove user', '<p>Remove <strong>' + esc(modal.username) + '</strong>?</p>' +
    '<div class="notice bad">Their provider accounts are removed from the routers first. This cannot be undone.</div>' +
    (modal.error ? '<div class="notice error">' + esc(modal.error) + '</div>' : ''),
  '<button id="close-modal">Cancel</button><button class="danger" id="confirm-remove-user">Remove user</button>');
}

function editAccountModal(modal) {
  const errorId = modal.error ? ' edit-account-error' : '';
  return modalFrame('Edit Claude account name',
    '<form id="edit-account-form"><label for="edit-account-name">Account name' +
    '<input id="edit-account-name" name="displayName" maxlength="120" required aria-describedby="edit-account-hint' +
    errorId + '" value="' + esc(modal.name) + '"></label>' +
    '<p class="field-hint" id="edit-account-hint">Use a name that makes this sponsored Claude account easy to identify.</p>' +
    (modal.error ? '<div class="notice error" id="edit-account-error" role="alert">' + esc(modal.error) + '</div>' : '') +
    '</form>',
  '<button id="close-modal" type="button">Cancel</button>' +
  '<button class="primary" id="confirm-edit-account" type="submit" form="edit-account-form">Save</button>');
}

function modalFrame(title, body, footer) {
  return '<div class="modal-overlay"><section class="modal" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
    '<div class="modal-head"><div class="traffic"><button class="close" id="traffic-close" aria-label="Close"></button><i class="min"></i><i class="max"></i></div>' +
    '<div class="modal-title">' + esc(title) + '</div></div><div class="modal-body">' + body + '</div><div class="modal-foot">' + footer + '</div></section></div>';
}

function modalView() {
  if (!state.modal) return '';
  if (state.modal.type === 'oauth') return oauthModal(state.modal);
  if (state.modal.type === 'reset-password') return resetPasswordModal(state.modal);
  if (state.modal.type === 'remove-user') return removeUserModal(state.modal);
  if (state.modal.type === 'edit-account') return editAccountModal(state.modal);
  if (state.modal.type === 'model') return editModelModal(state.modal);
  if (state.modal.type === 'tag') return tagModal(state.modal);
  if (state.modal.type === 'delete-model') return deleteModelModal(state.modal);
  if (state.modal.type === 'delete-tag') return deleteTagModal(state.modal);
  return '';
}

async function selectTab(requestedTab, { writeHistory = true, replaceHistory = false } = {}) {
  const tab = tabIsAvailable(requestedTab) ? requestedTab : 'providers';
  state.view = null;
  state.passwordError = null;
  state.tab = tab;
  if (writeHistory || tab !== requestedTab) syncTabUrl(tab, replaceHistory || tab !== requestedTab);
  await refresh();
}

function bindBrowserNavigation() {
  window.addEventListener('popstate', () => {
    if (state.me) void selectTab(tabFromPath(window.location.pathname), { writeHistory: false });
  });
}

function render(extra) {
  document.body.classList.toggle('signed-out', !state.me);
  if ($('theme-slot')) $('theme-slot').innerHTML = themeButton();
  if (!state.me) {
    $('session').innerHTML = '';
    $('nav').innerHTML = '';
    $('page-title').textContent = 'Sign in';
    $('main').innerHTML = loginView();
    $('modal-root').innerHTML = '';
    bind();
    return;
  }
  $('page-title').textContent = state.view === 'password'
    ? 'Change password'
    : ({ providers: 'Providers', models: 'Model', sponsors: 'Sponsors', traffic: 'Traffic', admin: 'Admin', audit: 'Audit log' }[state.tab] || 'Portal');
  $('session').innerHTML = '<div class="who"><strong>' + esc(state.me.username) + '</strong><span>' + esc(state.me.role) + '</span></div>' +
    '<button id="btn-password-view">Change password</button><button class="ghost" id="btn-logout">Logout</button>';
  const navItems = [
    ['providers', '◈', 'Providers'],
    ['models', '▦', 'Model'],
    ['sponsors', '♧', 'Sponsors'],
    ...(state.me.role === 'admin' ? [['traffic', '∿', 'Traffic'], ['admin', '♙', 'Admin'], ['audit', '≣', 'Audit log']] : []),
  ];
  $('nav').innerHTML = navItems.map(([tab, icon, label]) => '<a class="nav-item ' + (state.tab === tab ? 'active' : '') +
    '" ' + (state.tab === tab ? 'aria-current="page" ' : '') + 'href="' + pathForTab(tab) +
    '" title="' + label + '" data-tab="' + tab + '"><span class="ico">' + icon + '</span>' + label + '</a>').join('');
  const content = extra !== undefined
    ? extra
    : state.view === 'password'
      ? passwordView()
      : state.tab === 'audit'
        ? auditView()
      : state.tab === 'traffic'
        ? trafficView()
      : state.tab === 'admin'
        ? adminView()
        : state.tab === 'models'
          ? modelView()
        : state.tab === 'sponsors'
          ? sponsorsView()
          : providersView();
  $('main').innerHTML = content;
  $('modal-root').innerHTML = modalView();
  bind();
  if (state.tab === 'traffic' && !state.view) bindTraffic();
  if ($('edit-account-name') && state.modal?.focusName) {
    $('edit-account-name').focus();
    if (state.modal?.selectName) {
      $('edit-account-name').select();
      state.modal.selectName = false;
    }
    state.modal.focusName = false;
  }
}

function closeModal() {
  state.modal = null;
  render();
}

function bind() {
  if ($('theme-toggle')) $('theme-toggle').onclick = toggleTheme;
  if ($('sidebar-toggle')) $('sidebar-toggle').onclick = () => setSidebar(!sidebarOpen());
  syncSidebarButton();
  if ($('login-user-form')) $('login-user-form').onsubmit = (event) => { event.preventDefault(); submitLogin(); };
  if ($('login-new')) $('login-new').onclick = registerUser;
  if ($('btn-logout')) $('btn-logout').onclick = async () => { await api('/api/logout', { method: 'POST' }); location.reload(); };
  if ($('btn-password-view')) $('btn-password-view').onclick = () => {
    state.view = 'password';
    state.passwordError = null;
    render();
  };
  if ($('btn-password-cancel')) $('btn-password-cancel').onclick = () => {
    state.view = null;
    state.passwordError = null;
    render();
  };
  if ($('btn-password')) $('btn-password').onclick = changePassword;
  document.querySelectorAll('[data-tab]').forEach((element) => { element.onclick = (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (sidebarOpen() && sidebarCovers()) setSidebar(false);
    void selectTab(element.dataset.tab);
  }; });
  document.querySelectorAll('[data-add]').forEach((element) => {
    element.onclick = () => startOAuth(element.dataset.add);
  });
  document.querySelectorAll('[data-reauth]').forEach((element) => {
    element.onclick = () => startOAuth(element.dataset.provider, Number(element.dataset.reauth));
  });
  document.querySelectorAll('[data-edit-account]').forEach((element) => {
    element.onclick = () => {
      state.modal = {
        type: 'edit-account', id: Number(element.dataset.editAccount),
        name: element.dataset.accountName, error: null, selectName: true, focusName: true,
      };
      render();
    };
  });
  document.querySelectorAll('[data-toggle]').forEach((element) => { element.onclick = () => act(element, async () => {
    await api('/api/accounts/' + element.dataset.toggle + '/state', { method: 'PATCH', body: JSON.stringify({ enabled: element.dataset.enabled === '1' }) });
    await refresh();
  }); });
  document.querySelectorAll('[data-retry]').forEach((element) => { element.onclick = () => act(element, async () => {
    const result = await api('/api/accounts/' + element.dataset.retry + '/retry', { method: 'POST' });
    await refresh();
    notify('9Router: ' + (result.routers?.ninerouter || 'unknown') + ' · OmniRoute: ' + (result.routers?.omniroute || 'unknown'), 'ok');
  }); });
  document.querySelectorAll('[data-remove-account]').forEach((element) => { element.onclick = () => act(element, async () => {
    if (!confirm('Delete account from Portal, 9Router, and OmniRoute?')) return;
    await api('/api/accounts/' + element.dataset.removeAccount, { method: 'DELETE' }); await refresh();
  }); });
  document.querySelectorAll('[data-reset-user]').forEach((element) => { element.onclick = () => {
    state.modal = { type: 'reset-password', id: element.dataset.resetUser, username: element.dataset.username };
    render();
  }; });
  document.querySelectorAll('[data-remove-user]').forEach((element) => { element.onclick = () => {
    state.modal = { type: 'remove-user', id: element.dataset.removeUser, username: element.dataset.username };
    render();
  }; });
  document.querySelectorAll('[data-disable]').forEach((element) => { element.onclick = () => act(element, async () => {
    await api('/api/admin/users/' + element.dataset.disable, { method: 'PATCH', body: JSON.stringify({ disabled: element.dataset.value === '1' }) });
    await loadAdmin(); render();
  }); });
  document.querySelectorAll('[data-role-user]').forEach((element) => { element.onchange = () => updateUserRole(element); });
  document.querySelectorAll('[data-connection-filter]').forEach((element) => {
    element.onclick = () => {
      state.connectionFilter = element.dataset.connectionFilter;
      render();
    };
  });
  if ($('add-model')) $('add-model').onclick = () => openModelModal();
  document.querySelectorAll('[data-edit-model]').forEach((element) => {
    element.onclick = () => openModelModal(state.models.find((item) => String(item.id) === element.dataset.editModel));
  });
  document.querySelectorAll('[data-move-model]').forEach((element) => { element.onclick = () => act(element, async () => {
    state.models = await api('/api/models/' + element.dataset.moveModel + '/move', { method: 'POST', body: JSON.stringify({ direction: element.dataset.direction }) });
    render();
    const moved = document.querySelector(modelMoveFocusTarget({ id: element.dataset.moveModel, direction: element.dataset.direction }, state.models));
    if (moved && !moved.disabled) moved.focus();
  }); });
  if ($('model-form')) $('model-form').onsubmit = (event) => { event.preventDefault(); saveModel(); };
  document.querySelectorAll('[data-status-model]').forEach((element) => { element.onchange = () => setModelStatus(element); });
  document.querySelectorAll('[data-delete-model]').forEach((element) => { element.onclick = () => {
    const item = state.models.find((model) => String(model.id) === element.dataset.deleteModel);
    state.modal = { type: 'delete-model', id: item.id, model: item.model, error: null };
    render();
  }; });
  for (const [kind, config] of Object.entries(TAG_KINDS)) {
    const find = (id) => state[config.list].find((tag) => String(tag.id) === id);
    if ($('add-' + kind)) $('add-' + kind).onclick = () => openTagModal(kind);
    document.querySelectorAll('[data-edit-' + kind + ']').forEach((element) => {
      element.onclick = () => openTagModal(kind, find(element.getAttribute('data-edit-' + kind)));
    });
    document.querySelectorAll('[data-delete-' + kind + ']').forEach((element) => { element.onclick = () => {
      const tag = find(element.getAttribute('data-delete-' + kind));
      state.modal = { type: 'delete-tag', kind, id: tag.id, title: tag.title, modelCount: tag.modelCount, error: null };
      render();
    }; });
  }
  if ($('tag-form')) $('tag-form').onsubmit = (event) => { event.preventDefault(); saveTag(); };
  if ($('confirm-delete-model')) $('confirm-delete-model').onclick = deleteModel;
  if ($('confirm-delete-tag')) $('confirm-delete-tag').onclick = deleteTag;
  if ($('audit-prev')) $('audit-prev').onclick = async () => { await loadAudit(state.audit.page - 1); render(); };
  if ($('audit-next')) $('audit-next').onclick = async () => { await loadAudit(state.audit.page + 1); render(); };
  if ($('create-user-form')) $('create-user-form').onsubmit = (event) => { event.preventDefault(); createUser(); };
  if ($('refresh-settings-form')) $('refresh-settings-form').onsubmit = (event) => { event.preventDefault(); updateRefreshSettings(); };
  if ($('quota-settings-form')) $('quota-settings-form').onsubmit = (event) => { event.preventDefault(); updateQuotaSettings(); };
  if ($('user-quota-settings-form')) $('user-quota-settings-form').onsubmit = (event) => { event.preventDefault(); updateMyQuotaSettings(); };
  if ($('use-admin-quota-defaults')) $('use-admin-quota-defaults').onclick = resetMyQuotaSettings;
  if ($('traffic-close')) $('traffic-close').onclick = closeModal;
  if ($('close-modal')) $('close-modal').onclick = closeModal;
  if ($('open-oauth')) $('open-oauth').onclick = () => window.open(state.modal.url, 'portal_oauth', 'width=680,height=760');
  if ($('copy-oauth')) $('copy-oauth').onclick = copyOAuthUrl;
  if ($('complete-oauth')) $('complete-oauth').onclick = completeOAuth;
  if ($('edit-account-form')) $('edit-account-form').onsubmit = (event) => { event.preventDefault(); updateAccountName(); };
  if ($('confirm-reset')) $('confirm-reset').onclick = resetUserPassword;
  if ($('confirm-remove-user')) $('confirm-remove-user').onclick = removeUser;
}

function openModelModal(item = null) {
  state.modal = item
    ? { type: 'model', id: item.id, model: item.model, tierIds: (item.tiers || []).map((tier) => tier.id), familyIds: (item.families || []).map((family) => family.id),
      status: item.status || 'inactive', inputPrice: item.inputPrice, outputPrice: item.outputPrice, error: null }
    : { type: 'model', id: null, model: '', tierIds: [], familyIds: [], status: 'inactive', inputPrice: '', outputPrice: '', error: null };
  render();
  if ($('model-id')) $('model-id').focus();
}

async function saveModel() {
  const tierIds = [...document.querySelectorAll('input[name="model-tier"]:checked')].map((input) => Number(input.value)).filter(Number.isSafeInteger);
  const familyIds = [...document.querySelectorAll('input[name="model-family"]:checked')].map((input) => Number(input.value)).filter(Number.isSafeInteger);
  const status = $('model-status')?.checked ? 'active' : 'inactive';
  const payload = {
    model: $('model-id').value.trim(),
    tierIds,
    familyIds,
    status,
    inputPrice: Number($('model-input-price').value),
    outputPrice: Number($('model-output-price').value),
  };
  Object.assign(state.modal, { model: $('model-id').value, tierIds, familyIds, status, inputPrice: $('model-input-price').value, outputPrice: $('model-output-price').value });
  const invalid = !payload.model ? 'Model is required.'
    : $('model-input-price').value === '' || $('model-output-price').value === '' || payload.inputPrice < 0 || payload.outputPrice < 0 ? 'Enter non-negative input and output prices.' : null;
  if (invalid) {
    state.modal.error = invalid;
    render();
    return;
  }
  const button = $('save-model');
  button.disabled = true;
  button.textContent = 'Saving…';
  const editing = state.modal.id;
  try {
    await api(editing ? '/api/models/' + editing : '/api/models', { method: editing ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
  } catch (error) {
    state.modal.error = error.message;
    render();
    return;
  }
  // The write already succeeded; a failed reload must not reopen the form.
  state.modal = null;
  try {
    await loadModels();
    notify(editing ? 'Model updated.' : 'Model added.', 'ok');
  } catch (error) {
    notify('Model saved, but the catalog could not reload: ' + error.message);
  }
}

function openTagModal(kind, item = null) {
  state.modal = { type: 'tag', kind, id: item?.id || null, title: item?.title || '', error: null };
  render();
  $('tag-title')?.focus();
}

async function saveTag() {
  const { label, path } = TAG_KINDS[state.modal.kind];
  const title = $('tag-title').value.trim();
  state.modal.title = title;
  if (!/^[a-z0-9_-]{1,64}$/.test(title)) {
    state.modal.error = 'Use 1–64 lowercase letters, digits, hyphens or underscores.';
    render();
    return;
  }
  const id = state.modal.id;
  const button = $('save-tag');
  button.disabled = true;
  try {
    await api(id ? path + '/' + id : path, {
      method: id ? 'PATCH' : 'POST', body: JSON.stringify({ title }),
    });
    state.modal = null;
    await loadModels();
    notify(label + (id ? ' renamed.' : ' added.'), 'ok');
  } catch (error) {
    if (state.modal) { state.modal.error = error.message; render(); }
    else notify(label + ' saved, but the catalog could not reload: ' + error.message);
  }
}

async function deleteTag() {
  const { label, path } = TAG_KINDS[state.modal.kind];
  const id = state.modal.id;
  const button = $('confirm-delete-tag');
  button.disabled = true;
  try {
    const result = await api(path + '/' + id, { method: 'DELETE' });
    state.modal = null;
    await loadModels();
    notify(label + ' deleted; unlinked from ' + result.unlinkedModels + ' model' + (result.unlinkedModels === 1 ? '' : 's') + '.', 'ok');
  } catch (error) {
    if (state.modal) { state.modal.error = error.message; render(); }
    else notify(label + ' deleted, but the catalog could not reload: ' + error.message);
  }
}

async function deleteModel() {
  const id = state.modal.id;
  const button = $('confirm-delete-model');
  button.disabled = true;
  try {
    await api('/api/models/' + id, { method: 'DELETE' });
    state.modal = null;
    await loadModels();
    notify('Model deleted.', 'ok');
  } catch (error) {
    if (state.modal) { state.modal.error = error.message; render(); }
    else notify('Model deleted, but the catalog could not reload: ' + error.message);
  }
}

async function setModelStatus(element) {
  const next = element.checked ? 'active' : 'inactive';
  element.disabled = true;
  try {
    const updated = await api('/api/models/' + element.dataset.statusModel + '/status', {
      method: 'PATCH', body: JSON.stringify({ status: next }),
    });
    const index = state.models.findIndex((model) => String(model.id) === element.dataset.statusModel);
    if (index !== -1) state.models[index] = updated;
    notify('Model ' + next + '.', 'ok');
    // Re-rendering replaces the switch; keep keyboard focus on the same row.
    document.querySelector('[data-status-model="' + updated.id + '"]')?.focus();
  } catch (error) {
    element.checked = !element.checked;
    element.disabled = false;
    notify(error.message);
  }
}

// After a move the clicked arrow may become disabled at the list edge; keep
// keyboard focus on the same row by switching to the opposite arrow.
function modelMoveFocusTarget(moved, models) {
  const index = models.findIndex((item) => String(item.id) === moved.id);
  const atEdge = moved.direction === 'up' ? index === 0 : index === models.length - 1;
  const direction = atEdge ? (moved.direction === 'up' ? 'down' : 'up') : moved.direction;
  return '[data-move-model="' + moved.id + '"][data-direction="' + direction + '"]';
}

async function act(element, action) {
  element.disabled = true;
  try { await action(); } catch (error) { notify(error.message); } finally { element.disabled = false; }
}

async function startOAuth(provider, accountId = null) {
  const popup = window.open('', 'portal_oauth', 'width=680,height=760');
  state.modal = { type: 'oauth', provider, accountId, loading: true, error: null };
  render();
  try {
    const result = await api('/api/oauth/' + provider + '/start', {
      method: 'POST',
      ...(accountId === null ? {} : { body: JSON.stringify({ accountId }) }),
    });
    state.modal = { type: 'oauth', provider, accountId, loading: false, url: result.url, redirectUri: result.redirectUri, error: null };
    render();
    if (popup) popup.location.href = result.url;
  } catch (error) {
    if (popup) popup.close();
    state.modal = { type: 'oauth', provider, accountId, loading: false, url: '', error: error.message };
    render();
  }
}

async function copyOAuthUrl() {
  try {
    await navigator.clipboard.writeText(state.modal.url);
    const button = $('copy-oauth');
    button.textContent = 'Copied';
  } catch {
    $('oauth-url').select();
    document.execCommand('copy');
  }
}

async function completeOAuth() {
  const button = $('complete-oauth');
  const callback = $('oauth-callback').value.trim();
  if (!callback) {
    state.modal.error = state.modal.provider === 'claude' ? 'Paste code#state from Claude.' : 'Paste full Codex callback URL.';
    render();
    return;
  }
  button.disabled = true;
  button.textContent = 'Connecting…';
  try {
    await api('/api/oauth/' + state.modal.provider + '/complete', { method: 'POST', body: JSON.stringify({ callback }) });
    state.modal = null;
    showToast('OAuth connected. Credential synced to the routers.', 'ok');
    await refresh();
  } catch (error) {
    state.modal.error = error.message;
    render();
  }
}

async function updateAccountName() {
  const input = $('edit-account-name');
  const displayName = input.value.trim();
  state.modal.name = input.value;
  if (!displayName) {
    state.modal.error = 'Account name is required.';
    state.modal.focusName = true;
    render();
    return;
  }
  const button = $('confirm-edit-account');
  button.disabled = true;
  button.textContent = 'Saving…';
  try {
    const accountId = state.modal.id;
    await api('/api/accounts/' + accountId + '/name', {
      method: 'PATCH', body: JSON.stringify({ displayName }),
    });
    state.modal = null;
    showToast('Claude account name updated. Check router sync status below.', 'ok');
    await refresh();
  } catch (error) {
    state.modal.name = input.value;
    state.modal.error = error.message;
    state.modal.focusName = true;
    render();
  }
}

async function submitLogin() {
  const credentials = { username: $('lu').value, password: $('lp').value };
  try {
    state.me = await api('/api/login', { method: 'POST', body: JSON.stringify(credentials) });
    state.loginError = null;
    state.loginNotice = null;
    await selectTab(tabFromPath(window.location.pathname), { replaceHistory: true });
  } catch (error) {
    // Login problems belong to the card, not to a toast.
    state.loginError = error.message;
    state.loginNotice = null;
    render();
    restoreLoginInput(credentials);
  }
}

async function registerUser() {
  const credentials = { username: $('lu').value, password: $('lp').value };
  const button = $('login-new');
  button.disabled = true;
  try {
    state.me = await api('/api/register', { method: 'POST', body: JSON.stringify(credentials) });
    state.loginError = null;
    state.loginNotice = null;
    showToast('User created successfully.', 'ok');
    await selectTab('providers', { replaceHistory: true });
  } catch (error) {
    state.loginError = error.message;
    state.loginNotice = null;
    render();
    restoreLoginInput(credentials);
  }
}

function restoreLoginInput(credentials) {
  if (!$('lu')) return;
  $('lu').value = credentials.username;
  $('lp').value = credentials.password;
  $('lu').focus();
}

async function changePassword() {
  try {
    await api('/api/password', { method: 'POST', body: JSON.stringify({ currentPassword: $('cp').value, newPassword: $('np').value }) });
    state.me = await api('/api/me');
    state.view = null;
    state.passwordError = null;
    showToast('Password updated.', 'ok');
    await refresh();
  } catch (error) {
    state.passwordError = error.message;
    render();
  }
}

async function createUser() {
  const button = $('create-user-form').querySelector('button[type=submit]');
  await act(button, async () => {
    await api('/api/admin/users', { method: 'POST', body: JSON.stringify({
      username: $('new-user').value,
      password: $('new-pass').value,
      role: $('new-role').value,
    }) });
    showToast('User created.', 'ok');
    await loadAdmin(); render();
  });
}

async function updateRefreshSettings() {
  const button = $('refresh-settings-form').querySelector('button[type=submit]');
  await act(button, async () => {
    state.settings = await api('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify({ refreshLeadHours: Number($('refresh-lead-hours').value) }),
    });
    showToast('Token refresh lead time updated.', 'ok');
    render();
  });
}

async function updateQuotaSettings() {
  const button = $('quota-settings-form').querySelector('button[type=submit]');
  await act(button, async () => {
    state.settings = await api('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify({
        sessionQuotaAutoDisable: $('quota-auto-disable').checked,
        sessionQuotaThresholdPercent: Number($('quota-threshold').value),
        sessionQuotaAutoEnable: $('quota-auto-enable').checked,
      }),
    });
    showToast('Quota automation updated.', 'ok');
    render();
  });
}
async function updateMyQuotaSettings() {
  const button = $('user-quota-settings-form').querySelector('button[type=submit]');
  await act(button, async () => {
    state.quotaPolicy = await api('/api/me/quota-settings', {
      method: 'PATCH',
      body: JSON.stringify({
        sessionQuotaAutoDisable: $('user-quota-auto-disable').checked,
        sessionQuotaThresholdPercent: Number($('user-quota-threshold').value),
        sessionQuotaAutoEnable: $('user-quota-auto-enable').checked,
      }),
    });
    showToast('Your quota policy was updated.', 'ok');
    render();
  });
}
async function resetMyQuotaSettings() {
  const button = $('use-admin-quota-defaults');
  await act(button, async () => {
    state.quotaPolicy = await api('/api/me/quota-settings', { method: 'DELETE' });
    showToast('Your policy now follows the admin defaults.', 'ok');
    render();
  });
}

async function updateUserRole(element) {
  const previousRole = element.dataset.currentRole;
  element.disabled = true;
  try {
    await api('/api/admin/users/' + element.dataset.roleUser, {
      method: 'PATCH',
      body: JSON.stringify({ role: element.value }),
    });
    state.me = await api('/api/me');
    if (state.me.role !== 'admin') {
      await selectTab('providers', { replaceHistory: true });
      return;
    }
    await loadAdmin();
    notify('User role updated.', 'ok');
  } catch (error) {
    element.value = previousRole;
    notify(error.message);
  }
}

async function resetUserPassword() {
  const password = $('reset-pass').value;
  if (password !== $('reset-pass-confirm').value) {
    state.modal.error = 'Password confirmation does not match.';
    render();
    return;
  }
  try {
    await api('/api/admin/users/' + state.modal.id + '/reset-password', {
      method: 'POST', body: JSON.stringify({ password }),
    });
    const username = state.modal.username;
    state.modal = null;
    showToast('Password reset for ' + username + '.', 'ok');
    await loadAdmin(); render();
  } catch (error) {
    state.modal.error = error.message;
    render();
  }
}

async function removeUser() {
  try {
    const username = state.modal.username;
    await api('/api/admin/users/' + state.modal.id, { method: 'DELETE' });
    state.modal = null;
    showToast('User ' + username + ' removed.', 'ok');
    await loadAdmin(); render();
  } catch (error) {
    state.modal.error = error.message;
    render();
  }
}

${trafficScript}
(async function init() {
  bindBrowserNavigation();
  try {
    state.me = await api('/api/me');
    await selectTab(tabFromPath(window.location.pathname), { replaceHistory: true });
  } catch {
    render();
  }
})();
`;
