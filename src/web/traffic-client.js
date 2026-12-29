// Traffic page. Spliced into the app script, so it shares its state, api() and
// esc(). No backticks or template placeholders inside.
export const trafficScript = String.raw`
const TRAFFIC_REFRESH_MS = 60 * 1000;
const TRAFFIC_ROUTERS = ['ninerouter', 'omniroute'];
const TRAFFIC_LABELS = { ok: 'Stable', warn: 'Watch', bad: 'Failing', low: 'Low traffic', unknown: 'No data' };
const TRAFFIC_ICONS = {
  ok: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor" opacity=".18"/><path d="M4.8 8.3l2.1 2.1 4.3-4.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  warn: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.6l6.6 12H1.4z" fill="currentColor" opacity=".18"/><path d="M8 6v3.6M8 11.7v.1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  bad: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8" stroke="var(--surface)" stroke-width="1.8" stroke-linecap="round"/></svg>',
  low: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
  unknown: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8h8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
};
const traffic = { period: '1h', node: 'root', all: false, data: {}, error: null, timer: null, quotaAt: 0 };

const noData = '<span class="dim">no data</span>';
const fmtCount = (value) => value == null ? noData : Math.round(value).toLocaleString('en-US');
function fmtTokens(value) {
  if (value == null) return noData;
  if (value >= 1e9) return (value / 1e9).toFixed(2) + 'B';
  if (value >= 1e6) return (value / 1e6).toFixed(value >= 1e8 ? 0 : 1) + 'M';
  return value >= 1e3 ? (value / 1e3).toFixed(0) + 'K' : fmtCount(value);
}
function fmtShare(value) {
  if (value === 0) return '0%';
  return value < 0.001 ? '<0.1%' : (value * 100).toFixed(value >= 0.1 ? 0 : 1) + '%';
}
function fmtSuccess(item) {
  if (item.ok == null || item.failed == null) return 'no data';
  const total = item.ok + item.failed;
  if (!total) return 'no traffic';
  // Rounded down, so that 100% always means no failure at all.
  return (Math.floor(1000 * item.ok / total) / 10).toFixed(1) + '%';
}
function trafficTime(seconds, style = 'time') {
  const full = formatAuditTime(seconds * 1000);
  if (style === 'day') return full.slice(0, 5);
  return (style === 'both' ? full.slice(0, 5) + ' ' : '') + full.slice(11, 16);
}
const recentTime = (seconds, now) => trafficTime(seconds, now - seconds > 20 * 3600 ? 'both' : 'time');
const barStyle = (data) => data.step >= 86400 ? 'day' : data.step >= 3600 ? 'both' : 'time';
const trafficBadge = (name, label) => '<span class="st ' + name + '">' + TRAFFIC_ICONS[name] + esc(label || TRAFFIC_LABELS[name]) + '</span>';
const loadOf = (item) => (item.ok || 0) + (item.failed || 0);

function trafficView() {
  const data = traffic.data[traffic.period];
  const known = data || Object.values(traffic.data)[0];
  const error = traffic.error ? '<div class="notice bad">Could not load traffic: ' + esc(traffic.error) + '. Trying again every minute.</div>' : '';
  if (known && !known.configured) {
    return '<div class="traffic-page">' + error + '<div class="panel"><div class="empty">No traffic source has been read yet. ' +
      'Set the sources in the Portal environment, then wait one minute.</div></div></div>';
  }
  const loading = '<div class="panel"><div class="empty">Loading traffic…</div></div>';
  if (!known) return '<div class="traffic-page">' + (error || loading) + '</div>';
  return '<div class="traffic-page">' + error + trafficStatus(known) + trafficPeriods(known) + (data
    ? trafficAlerts(data) + trafficMap(data) + trafficDetail(data) + trafficLoad(data)
    : (error ? '' : loading)) + '</div>';
}

function trafficStatus(data) {
  const root = data.nodes[0];
  const text = root.lastOk == null ? 'No reading yet' : root.stale
    ? 'Last reading at ' + recentTime(root.lastOk, data.now) + '. Newer numbers are missing, not zero.'
    : 'Updated ' + trafficTime(data.now) + ', every minute. Times in GMT+7.';
  return '<p class="live' + (root.stale ? ' stale' : '') + '"><i></i>' + text + '</p>';
}

function trafficPeriods(data) {
  return '<div class="periods" role="group" aria-label="Period">' + data.periods.map((item) =>
    '<button class="period" data-period="' + item.key + '" aria-pressed="' + (item.key === traffic.period) + '"><b>' + item.key +
    '</b><strong>' + fmtSuccess(item) + '</strong>' + trafficBadge(item.state) + '</button>').join('') + '</div>';
}

function trafficAlerts(data) {
  const names = Object.fromEntries(data.nodes.map((node) => [node.id, node.name]));
  const failing = data.models.filter((item) => item.node !== 'root' && names[item.node] && item.state === 'bad')
    .sort((a, b) => (b.live - a.live) || b.failed - a.failed);
  const last = 'in the last ' + data.period;
  if (data.nodes[0].ok == null) {
    return '<section class="panel alerts"><div class="panel-head"><div><h2>Failures ' + last + ' are not known</h2></div></div>' +
      '<div class="calm">' + trafficBadge('unknown') + '<span>LiteLLM has not been read in this period.</span></div></section>';
  }
  if (!failing.length) {
    return '<section class="panel alerts"><div class="panel-head"><div><h2>No model is failing ' + last + '</h2></div></div>' +
      '<div class="calm">' + trafficBadge('ok') + '<span>Every model with at least 20 requests is under 5% failures.</span></div></section>';
  }
  return '<section class="panel alerts"><div class="panel-head"><div><h2>' + failing.length + (failing.length > 1 ? ' models' : ' model') +
    ' above 5% failures ' + last + '</h2></div></div>' + failing.slice(0, 3).map((item) => {
    const when = item.live && item.since ? 'since ' + recentTime(item.since, data.now)
      : item.lastFailure ? 'last failure ' + recentTime(item.lastFailure, data.now) : '';
    return '<div class="alert">' + trafficBadge(item.live ? 'bad' : 'warn', item.live ? 'Failing now' : 'Recovered or quiet') +
      '<div><code>' + esc(item.model) + '</code> <span class="why">through ' + esc(names[item.node]) + ', ' +
      fmtShare(item.failed / loadOf(item)) + ' failed (' + fmtCount(item.failed) + ' of ' + fmtCount(loadOf(item)) + ')</span></div>' +
      '<span class="why">' + when + '</span></div>';
  }).join('') + (failing.length > 3 ? '<div class="more">' + (failing.length - 3) + ' more in the model list below</div>' : '') + '</section>';
}

function trafficNode(node, note) {
  const tokens = (value) => node.ok && value == null ? '<span class="dim">not reported</span>' : fmtTokens(value);
  return '<button class="node' + (traffic.node === node.id ? ' sel' : '') + '" data-node="' + esc(node.id) + '" aria-pressed="' + (traffic.node === node.id) +
    '"><div class="node-top"><strong>' + esc(node.name) + '</strong>' + trafficBadge(node.state) + '</div><dl class="kv">' +
    '<dt>Success</dt><dd>' + fmtCount(node.ok) + '</dd><dt>Failed</dt><dd' + (node.failed ? ' class="f"' : '') + '>' + fmtCount(node.failed) + '</dd>' +
    '<dt>Tokens in</dt><dd>' + tokens(node.tokensIn) + '</dd><dt>Tokens out</dt><dd>' + tokens(node.tokensOut) + '</dd></dl>' + (note ? '<small>' + note + '</small>' : '') + '</button>';
}

function trafficLeaf(leaf, router) {
  const cached = router && leaf.tokensIn && leaf.cached != null ? ' <span class="dim">(' + fmtShare(leaf.cached / leaf.tokensIn) + ')</span>' : '';
  return '<button class="leaf' + (traffic.node === leaf.id ? ' sel' : '') + '" data-node="' + esc(leaf.id) + '" aria-pressed="' + (traffic.node === leaf.id) + '">' +
    '<span class="nm">' + trafficLeafName(leaf, router) + '</span>' + trafficBadge(leaf.state) + '<span>' + fmtCount(leaf.ok) + '</span><span class="' + (leaf.failed ? 'f' : '') + '">' +
    fmtCount(leaf.failed) + '</span><span>' + (leaf.ok && leaf.tokensIn == null ? '<span class="dim">not reported</span>' : fmtTokens(leaf.tokensIn) + cached) + '</span></button>';
}

// An e-mail alone does not tell a Claude account from a Codex one.
const trafficOwner = (item) => item.name.toLowerCase().includes(item.provider.toLowerCase()) ? '' : item.provider;
const trafficLeafName = (leaf, router) => esc(leaf.name) + (router && trafficOwner(leaf) ? ' <em>' + esc(trafficOwner(leaf)) + '</em>' : '') + (leaf.listed ? leaf.active ? '' : ' <em>off</em>' : ' <em>removed</em>');

function trafficBranch(node, data, head) {
  const busy = node.leaves.filter((leaf) => leaf.ok == null || loadOf(leaf));
  const idle = node.leaves.filter((leaf) => !busy.includes(leaf));
  const inside = node.inside;
  const reading = !inside ? (node.kind === 'provider' ? 'Connected directly' : '')
    : inside.lastOk == null ? 'What is inside could not be read yet'
      : inside.stale ? 'Inside last read at ' + recentTime(inside.lastOk, data.now)
        : inside.since ? 'Inside known since ' + recentTime(inside.since, data.now) : '';
  // Requests missing from the Zerouter log show up here; 2% allows for rows still being written.
  const counted = node.leaves.reduce((total, leaf) => total + (leaf.ok || 0), 0);
  const more = node.ok != null && counted > node.ok * 1.02 && counted - node.ok >= 20;
  const router = TRAFFIC_ROUTERS.includes(node.id);
  const failedSince = node.leaves.find((leaf) => leaf.failedSince)?.failedSince;
  const note = [reading, failedSince ? 'Failures per account counted since ' + recentTime(failedSince, data.now) : '', more ? 'Counted ' + fmtCount(counted) + ' successes itself' : '', node.unreached ? fmtCount(node.unreached) + ' failed before reaching an account' : ''].filter(Boolean).join('<br>');
  return '<div class="branch"><div>' + trafficNode(node, note) + '</div>' + (node.leaves.length ? '<div class="leaves">' +
    (head ? '<div class="leaf-head"><span>Account or provider</span><span>Status</span><span>Success</span><span>Failed</span><span>Tokens in (cached)</span></div>' : '') +
    busy.map((leaf) => trafficLeaf(leaf, router)).join('') +
    (idle.length ? '<div class="idle-line">No traffic: ' + idle.map((leaf) => '<button class="idle" data-node="' + esc(leaf.id) + '">' + trafficLeafName(leaf, router) + '</button>').join(' · ') + '</div>' : '') +
    '</div>' : '<div></div>') + '</div>';
}

function trafficMap(data) {
  const [root, ...branches] = data.nodes;
  const first = branches.find((node) => node.leaves.length);
  return '<section class="panel"><div class="panel-head"><div><h2>Traffic map</h2><p>Line width follows request count. Select a node to see it over time. Rows inside a router are its own counts, so they can differ from what Zerouter logged.</p></div>' +
    '<div class="legend">' + trafficBadge('ok', 'Stable, under 1% failed') + trafficBadge('warn', 'Watch, 1 to 5%') + trafficBadge('bad', 'Failing, 5% or more') + '</div></div>' +
    '<div class="map" id="traffic-map"><svg class="wires" id="traffic-wires" aria-hidden="true"></svg><div>' +
    trafficNode(root, data.unreached ? fmtCount(data.unreached) + ' failed before reaching a tool' : '') +
    '</div><div class="branches">' + branches.map((node) => trafficBranch(node, data, node === first)).join('') + '</div></div></section>';
}

function drawTrafficWires() {
  const map = $('traffic-map');
  const svg = $('traffic-wires');
  const data = traffic.data[traffic.period];
  if (!map || !svg || !data || getComputedStyle(svg).display === 'none') return;
  const box = map.getBoundingClientRect();
  const cards = new Map([...map.querySelectorAll('.node,.leaf')].map((element) => [element.dataset.node, element.getBoundingClientRect()]));
  const [root, ...branches] = data.nodes;
  const most = loadOf(root) || 1;
  let paths = '';
  const link = (from, to) => {
    const a = cards.get(from.id);
    const b = cards.get(to.id);
    if (!a || !b) return;
    const load = loadOf(to);
    const x1 = a.right - box.left; const y1 = a.top + a.height / 2 - box.top;
    const x2 = b.left - box.left; const y2 = b.top + b.height / 2 - box.top;
    const middle = (x1 + x2) / 2;
    paths += '<path class="' + (to.state === 'bad' ? 'bad' : load ? '' : 'idle') + '" stroke-width="' +
      (load ? 1.5 + 8 * Math.sqrt(Math.min(1, load / most)) : 1.2).toFixed(1) + '" d="M' + x1 + ' ' + y1 +
      'C' + middle + ' ' + y1 + ' ' + middle + ' ' + y2 + ' ' + x2 + ' ' + y2 + '"/>';
  };
  for (const node of branches) {
    link(root, node);
    for (const leaf of node.leaves) link(node, leaf);
  }
  svg.innerHTML = paths;
}

function trafficSelection(data) {
  for (const node of data.nodes) {
    if (node.id === traffic.node) return { item: node, title: node.name };
    const leaf = node.leaves?.find((entry) => entry.id === traffic.node);
    if (leaf) return { item: leaf, title: leaf.name + (TRAFFIC_ROUTERS.includes(node.id) && trafficOwner(leaf) ? ' (' + leaf.provider + ')' : '') + ' in ' + node.name };
  }
  traffic.node = 'root';
  return { item: data.nodes[0], title: data.nodes[0].name };
}

function trafficBars(item) {
  return item.series.ok.map((ok, index) => {
    const failed = item.series.failed[index];
    const total = ok == null ? null : ok + (failed || 0);
    return { total, failed, rate: total == null || failed == null ? null : total ? failed / total : 0 };
  });
}

function niceTop(value) {
  if (value <= 0) return 1;
  const unit = 10 ** Math.floor(Math.log10(value));
  return [1, 1.5, 2, 3, 4, 6, 8, 10].find((factor) => factor * unit >= value) * unit;
}

function trafficPlot({ label, values, max, format, color, height, times }) {
  const width = 600; const left = 44; const right = 4; const top = 6; const bottom = times ? 20 : 4;
  const inner = height - top - bottom;
  const slot = (width - left - right) / values.length;
  const bar = Math.min(24, Math.max(2, slot - 2));
  let svg = '';
  for (const part of [0, 0.5, 1]) {
    const y = top + inner * (1 - part);
    svg += '<line x1="' + left + '" x2="' + (width - right) + '" y1="' + y + '" y2="' + y + '" stroke="var(--grid)"/><text x="' + (left - 7) +
      '" y="' + (y + 3.5) + '" text-anchor="end">' + format(max * part) + '</text>';
  }
  values.forEach((value, index) => {
    // Shaded, so that a gap in the data is not read as a quiet moment.
    if (value == null) svg += '<rect class="gap" x="' + (left + index * slot) + '" y="' + top + '" width="' + slot + '" height="' + inner + '"/>';
    if (!value) return;
    const h = Math.max(1.5, inner * Math.min(1, value / max));
    const x = left + index * slot + (slot - bar) / 2;
    const y = top + inner - h;
    const round = Math.min(4, bar / 2, h);
    svg += '<path fill="' + color + '" d="M' + x + ' ' + (y + h) + 'V' + (y + round) + 'Q' + x + ' ' + y + ' ' + (x + round) + ' ' + y +
      'H' + (x + bar - round) + 'Q' + (x + bar) + ' ' + y + ' ' + (x + bar) + ' ' + (y + round) + 'V' + (y + h) + 'Z"/>';
  });
  if (times) {
    const every = Math.max(1, Math.ceil(values.length / 6));
    times.forEach((time, index) => {
      if (index % every || index > values.length - every / 2) return;
      svg += '<text x="' + (left + index * slot + (index ? slot / 2 : 0)) + '" y="' + (height - 4) + '" text-anchor="' + (index ? 'middle' : 'start') + '">' + time + '</text>';
    });
  }
  return '<div class="plot"><svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="' + esc(label) + '"><rect class="hover" y="' + top +
    '" height="' + inner + '" width="' + slot + '" x="-99"/>' + svg + '</svg><div class="tip"></div></div>';
}

function trafficDetail(data) {
  const { item, title } = trafficSelection(data);
  const bars = trafficBars(item);
  const [size, unit] = data.step >= 86400 ? [data.step / 86400, 'day'] : data.step >= 3600 ? [data.step / 3600, 'hour'] : [data.step / 60, 'minute'];
  const width = size + ' ' + unit + (size === 1 ? '' : 's');
  const times = data.bins.map((time) => trafficTime(time, barStyle(data)));
  const busiest = Math.max(0, ...bars.map((bar) => bar.total || 0));
  const worst = Math.max(0, ...bars.map((bar) => bar.rate || 0));
  const rated = bars.some((bar) => bar.rate != null);
  const rateTop = Math.min(1, Math.max(0.05, niceTop(worst)));
  let charts;
  if (item.ok == null) charts = '<p class="empty">No data for this period.</p>';
  else if (!loadOf(item)) charts = '<p class="empty">No traffic in this period.</p>';
  else {
    charts = '<p class="ch-t">Requests <span>busiest bar ' + fmtCount(busiest) + '</span></p>' +
      trafficPlot({ label: 'Requests over time, busiest bar ' + busiest, values: bars.map((bar) => bar.total), max: niceTop(busiest),
        format: fmtTokens, color: 'var(--viz)', height: 150, times: rated ? null : times }) +
      (rated ? '<p class="ch-t">Failure rate <span>highest bar ' + esc(fmtShare(worst)) + '</span></p>' +
        trafficPlot({ label: 'Failure rate over time, highest bar ' + fmtShare(worst), values: bars.map((bar) => bar.rate), max: rateTop,
          format: (value) => Math.round(value * 1000) / 10 + '%', color: 'var(--bad)', height: 120, times }) : '') +
      (item.failedSince ? '<p class="hint">Failures of this account are counted since ' + trafficTime(item.failedSince, 'both') + '. Its status covers the time from then on.</p>' : '');
  }
  const models = data.models.filter((entry) => entry.node === item.id)
    .sort((a, b) => ((b.state === 'bad') - (a.state === 'bad')) || loadOf(b) - loadOf(a));
  const table = models.length ? '<div class="table-wrap"><table class="t"><thead><tr><th>Model</th><th class="r">Success</th><th class="r">Failed</th><th class="r">Avg time</th><th>Status</th></tr></thead><tbody>' +
    models.slice(0, traffic.all ? models.length : 8).map((entry) => '<tr><td><code>' + esc(entry.model) + '</code></td><td class="r">' + fmtCount(entry.ok) +
      '</td><td class="r">' + fmtCount(entry.failed) + '</td><td class="r">' + (entry.avgMs == null ? noData : (entry.avgMs / 1000).toFixed(1) + ' s') +
      '</td><td>' + trafficBadge(entry.state) + '</td></tr>').join('') + '</tbody></table></div>' +
    (models.length > 8 ? '<div class="foot">' + (traffic.all ? models.length + ' models' : (models.length - 8) + ' more models') +
      ' <button id="traffic-all">' + (traffic.all ? 'Show fewer' : 'Show all') + '</button></div>' : '')
    : '<p class="empty">No model detail for this node.</p>';
  return '<section class="panel" id="traffic-detail"><div class="panel-head"><div><h2>' + esc(title) + ' over the last ' + data.period + '</h2><p>One bar is ' + width +
    '. Shaded means no data.</p></div></div><div class="detail"><div>' + charts + '</div><div>' + table + '</div></div></section>';
}

function trafficQuota(account, name) {
  const left = account.portalId == null ? null : state.quotas[account.portalId]?.quotas?.[name]?.remaining;
  if (left == null || !Number.isFinite(Number(left))) return noData;
  const value = Math.round(Math.max(0, Math.min(100, Number(left))));
  return '<span class="q"><i><u class="' + (value < 20 ? 'l' : value < 50 ? 'm' : '') + '" style="width:' + value + '%"></u></i>' + value + '%</span>';
}

const TRAFFIC_TOKEN_HEAD = ['Token In', 'Token Out', 'Cache Read', 'Cache Write', 'Uncached In', 'Reasoning', 'Total', 'Cache Rate'].map((name) => '<th class="r">' + name + '</th>').join('');
function trafficTokens(item) {
  const total = item.tokensIn == null ? null : item.tokensIn + item.tokensOut;
  const rate = item.tokensIn && item.cached != null ? fmtShare(item.cached / item.tokensIn) : noData;
  return [item.tokensIn, item.tokensOut, item.cached, item.cacheWrite, item.uncached, item.reasoning].map((value) => '<td class="r">' + fmtTokens(value) + '</td>').join('') +
    '<td class="r"><b>' + fmtTokens(total) + '</b></td><td class="r"><b>' + rate + '</b></td>';
}

function trafficLoad(data) {
  const most = Math.max(1, ...data.providers.map(loadOf));
  const providers = data.providers.map((item) => '<tr title="Through ' + esc(item.via.join(', ')) + '"><td><b>' + esc(item.name) + '</b></td><td class="barcell"><div class="bar" style="width:' +
    (100 * loadOf(item) / most).toFixed(1) + '%"></div></td><td class="r">' + fmtCount(loadOf(item)) + '</td>' + trafficTokens(item) + '</tr>').join('');
  const accounts = data.accounts.map((item) => '<tr><td><b>' + esc(item.name) + '</b><span class="row-sub">' + (trafficOwner(item) ? esc(item.provider) + ', ' : '') +
    (item.active ? 'on' : 'off') + ', through ' + esc(item.via.join(' and ')) + '</span></td><td class="r">' + fmtCount(loadOf(item)) + '</td><td class="r">' + fmtCount(item.peak) + '</td>' +
    trafficTokens(item) + '<td class="r">' + trafficQuota(item, 'session') + '</td><td class="r">' + trafficQuota(item, 'weekly') + '</td></tr>').join('');
  const panel = (title, text, head, rows, empty) => '<section class="panel"><div class="panel-head"><div><h2>' + title + '</h2><p>' + text + ', last ' + data.period +
    '. Token In = Cache Read + Cache Write + Uncached In. Total = Token In + Token Out. Cache Rate = Cache Read / Token In. Reasoning is part of Token Out and counts only what was reported, so the real number can be higher.</p></div></div>' +
    (rows ? '<div class="table-wrap"><table class="t load"><thead><tr>' + head + '</tr></thead><tbody>' + rows + '</tbody></table></div>' : '<div class="empty">' + empty + '</div>') + '</section>';
  return panel('Load by provider', 'All tools combined', '<th>Provider</th><th class="barcell">Requests</th><th class="r"></th>' + TRAFFIC_TOKEN_HEAD, providers, 'No traffic in this period.') +
    panel('Load by account', 'All routers combined', '<th>Account</th><th class="r">Requests</th><th class="r">Peak / ' + data.peakUnit + '</th>' + TRAFFIC_TOKEN_HEAD +
      '<th class="r">5h quota left</th><th class="r">Week quota left</th>', accounts, 'No account has been reported yet.');
}

// Redraws this page only, and keeps focus and scroll position.
function drawTraffic() {
  if (state.tab !== 'traffic' || state.view || !state.me) return;
  const focused = document.activeElement?.dataset || {};
  const { period, node } = focused;
  const y = window.scrollY;
  $('main').innerHTML = trafficView();
  bindTraffic();
  const again = [...document.querySelectorAll('[data-period],[data-node]')]
    .find((element) => (period && element.dataset.period === period) || (node && element.dataset.node === node));
  again?.focus({ preventScroll: true });
  window.scrollTo(0, y);
}

async function loadTraffic() {
  clearTimeout(traffic.timer);
  if (!state.me || state.tab !== 'traffic') return;
  const period = traffic.period;
  try {
    const data = await api('/api/admin/traffic?tz=420&period=' + period);
    traffic.data[period] = data;
    if (period === traffic.period) traffic.error = null;
  } catch (error) {
    if (period === traffic.period) traffic.error = error.message;
  }
  // Another period was chosen meanwhile: its own request draws and schedules.
  if (period !== traffic.period || state.tab !== 'traffic') return;
  drawTraffic();
  clearTimeout(traffic.timer);
  traffic.timer = setTimeout(loadTraffic, TRAFFIC_REFRESH_MS);
  void loadTrafficQuotas();
}

async function loadTrafficQuotas() {
  if (Date.now() - traffic.quotaAt < QUOTA_REFRESH_INTERVAL_MS) return;
  const ids = (traffic.data[traffic.period]?.accounts || []).map((item) => item.portalId).filter((id) => id != null);
  if (!ids.length) return;
  traffic.quotaAt = Date.now();
  await Promise.all(ids.map(async (id) => {
    try {
      state.quotas[id] = await api('/api/accounts/' + id + '/quota');
    } catch (error) {
      state.quotas[id] = { plan: null, quotas: {}, error: error.message };
    }
  }));
  drawTraffic();
}

function bindTraffic() {
  if (!$('traffic-map') && !document.querySelector('[data-period]')) return;
  document.querySelectorAll('[data-period]').forEach((element) => { element.onclick = () => {
    traffic.period = element.dataset.period;
    traffic.error = null;
    drawTraffic();
    void loadTraffic();
  }; });
  document.querySelectorAll('[data-node]').forEach((element) => { element.onclick = () => {
    traffic.node = element.dataset.node;
    traffic.all = false;
    drawTraffic();
    const detail = $('traffic-detail');
    if (detail && detail.getBoundingClientRect().top > window.innerHeight - 220) {
      detail.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth', block: 'center' });
    }
  }; });
  if ($('traffic-all')) $('traffic-all').onclick = () => { traffic.all = !traffic.all; drawTraffic(); };
  window.onresize = drawTrafficWires;
  drawTrafficWires();
  const data = traffic.data[traffic.period];
  if (data) bindTrafficPlots(data, trafficBars(trafficSelection(data).item));
}

function bindTrafficPlots(data, bars) {
  const slot = 552 / bars.length;
  const mark = (x) => document.querySelectorAll('.plot .hover').forEach((element) => element.setAttribute('x', x));
  document.querySelectorAll('.plot').forEach((plot) => {
    const svg = plot.querySelector('svg');
    const tip = plot.querySelector('.tip');
    const hide = () => { tip.style.display = 'none'; mark(-99); };
    svg.onpointerleave = hide;
    svg.onpointermove = (event) => {
      const box = svg.getBoundingClientRect();
      const index = Math.floor(((event.clientX - box.left) * 600 / box.width - 44) / slot);
      if (index < 0 || index >= bars.length) { hide(); return; }
      const bar = bars[index];
      const start = data.bins[index];
      mark(44 + index * slot);
      tip.innerHTML = '<b>' + trafficTime(start, barStyle(data)) + (data.step < 86400 ? ' to ' + trafficTime(start + data.step) : '') + '</b>' + (bar.total == null ? '<div>No data</div>'
        : '<div><i style="background:var(--viz)"></i>' + fmtCount(bar.total) + ' requests</div><div><i style="background:var(--bad)"></i>' +
          (bar.rate == null ? 'failures not recorded' : fmtCount(bar.failed) + ' failed (' + esc(fmtShare(bar.rate)) + ')') + '</div>');
      tip.style.display = 'block';
      const x = (44 + (index + 0.5) * slot) * box.width / 600;
      tip.style.left = (x > box.width / 2 ? x - tip.offsetWidth - 14 : x + 14) + 'px';
    };
  });
}
`;
