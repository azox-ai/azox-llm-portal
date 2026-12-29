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
// Marks from @lobehub/icons-static-svg 1.107.0, MIT.
const TRAFFIC_MARKS = {
  claude: '<path d="M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z"/>',
  codex: '<path clip-rule="evenodd" d="M8.086.457a6.105 6.105 0 013.046-.415c1.333.153 2.521.72 3.564 1.7a.117.117 0 00.107.029c1.408-.346 2.762-.224 4.061.366l.063.03.154.076c1.357.703 2.33 1.77 2.918 3.198.278.679.418 1.388.421 2.126a5.655 5.655 0 01-.18 1.631.167.167 0 00.04.155 5.982 5.982 0 011.578 2.891c.385 1.901-.01 3.615-1.183 5.14l-.182.22a6.063 6.063 0 01-2.934 1.851.162.162 0 00-.108.102c-.255.736-.511 1.364-.987 1.992-1.199 1.582-2.962 2.462-4.948 2.451-1.583-.008-2.986-.587-4.21-1.736a.145.145 0 00-.14-.032c-.518.167-1.04.191-1.604.185a5.924 5.924 0 01-2.595-.622 6.058 6.058 0 01-2.146-1.781c-.203-.269-.404-.522-.551-.821a7.74 7.74 0 01-.495-1.283 6.11 6.11 0 01-.017-3.064.166.166 0 00.008-.074.115.115 0 00-.037-.064 5.958 5.958 0 01-1.38-2.202 5.196 5.196 0 01-.333-1.589 6.915 6.915 0 01.188-2.132c.45-1.484 1.309-2.648 2.577-3.493.282-.188.55-.334.802-.438.286-.12.573-.22.861-.304a.129.129 0 00.087-.087A6.016 6.016 0 015.635 2.31C6.315 1.464 7.132.846 8.086.457zm-.804 7.85a.848.848 0 00-1.473.842l1.694 2.965-1.688 2.848a.849.849 0 001.46.864l1.94-3.272a.849.849 0 00.007-.854l-1.94-3.393zm5.446 6.24a.849.849 0 000 1.695h4.848a.849.849 0 000-1.696h-4.848z"/>',
  grok: '<path d="M9.27 15.29l7.978-5.897c.391-.29.95-.177 1.137.272.98 2.369.542 5.215-1.41 7.169-1.951 1.954-4.667 2.382-7.149 1.406l-2.711 1.257c3.889 2.661 8.611 2.003 11.562-.953 2.341-2.344 3.066-5.539 2.388-8.42l.006.007c-.983-4.232.242-5.924 2.75-9.383.06-.082.12-.164.179-.248l-3.301 3.305v-.01L9.267 15.292M7.623 16.723c-2.792-2.67-2.31-6.801.071-9.184 1.761-1.763 4.647-2.483 7.166-1.425l2.705-1.25a7.808 7.808 0 00-1.829-1A8.975 8.975 0 005.984 5.83c-2.533 2.536-3.33 6.436-1.962 9.764 1.022 2.487-.653 4.246-2.34 6.022-.599.63-1.199 1.259-1.682 1.925l7.62-6.815"/>',
};
// switching: accounts whose change is on its way, with the state asked for. switches counts them.
const traffic = { period: '1h', node: 'root', all: false, data: {}, error: null, timer: null, quotaAt: 0, switching: {}, switches: 0 };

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

const tokenTotal = (item) => item.tokensIn == null ? null : item.tokensIn + item.tokensOut;
function trafficNode(node, note) {
  const tokens = (value) => node.ok && value == null ? '<span class="dim">not reported</span>' : fmtTokens(value);
  return '<button class="node' + (traffic.node === node.id ? ' sel' : '') + '" data-node="' + esc(node.id) + '" aria-pressed="' + (traffic.node === node.id) +
    '"><div class="node-top"><strong>' + esc(node.name) + '</strong>' + trafficBadge(node.state) + '</div><dl class="kv">' +
    '<dt>Success</dt><dd>' + fmtCount(node.ok) + '</dd><dt>Failed</dt><dd' + (node.failed ? ' class="f"' : '') + '>' + fmtCount(node.failed) + '</dd>' +
    [['Token In', node.tokensIn], ['Token Out', node.tokensOut], ['Cache Read', node.cached], ['Cache Write', node.cacheWrite], ['Uncached In', node.uncached],
      ['Reasoning', node.reasoning], ['Total', tokenTotal(node)]].map(([name, value]) => '<dt>' + name + '</dt><dd>' + tokens(value) + '</dd>').join('') + '</dl>' + (note ? '<small>' + note + '</small>' : '') + '</button>';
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
  return '<section class="panel"><div class="panel-head"><div><h2>Traffic map</h2><p>Line width follows request count. Select a node to see it over time. Rows inside a router are its own counts, so they can differ from what Zerouter logged. So are the tokens of a router; Zerouter shows the sum of its tools. Reasoning counts only what was reported.</p></div>' +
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
    '. ' + (data.step === 60 ? 'The current partial minute is excluded. ' : '') + 'Shaded means no data.</p></div></div><div class="detail"><div>' + charts + '</div><div>' + table + '</div></div></section>';
}

function trafficQuota(account, name) {
  const left = account.portalId == null ? null : state.quotas[account.portalId]?.quotas?.[name]?.remaining;
  if (left == null || !Number.isFinite(Number(left))) return noData;
  const value = Math.round(Math.max(0, Math.min(100, Number(left))));
  return '<span class="q"><i><u class="' + (value < 20 ? 'l' : value < 50 ? 'm' : '') + '" style="width:' + value + '%"></u></i>' + value + '%</span>';
}

const TRAFFIC_TOKEN_HEAD = ['Token In', 'Token Out', 'Cache Read', 'Cache Write', 'Uncached In', 'Reasoning', 'Total', 'Cache Rate'].map((name) => '<th class="r">' + name + '</th>').join('');
function trafficTokens(item) {
  const rate = item.tokensIn && item.cached != null ? fmtShare(item.cached / item.tokensIn) : noData;
  return [item.tokensIn, item.tokensOut, item.cached, item.cacheWrite, item.uncached, item.reasoning].map((value) => '<td class="r">' + fmtTokens(value) + '</td>').join('') +
    '<td class="r"><b>' + fmtTokens(tokenTotal(item)) + '</b></td><td class="r"><b>' + rate + '</b></td>';
}

function trafficMark(name) {
  const key = name.toLowerCase();
  const known = Object.hasOwn(TRAFFIC_MARKS, key);
  return '<span class="mark' + (known ? ' ' + key : '') + '" title="' + esc(name) + '" aria-hidden="true">' +
    (known ? '<svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd">' + TRAFFIC_MARKS[key] + '</svg>' : esc([...name][0]?.toUpperCase())) + '</span>';
}

const portalAccount = (id) => id == null ? null : state.accounts.find((account) => account.id === id);
const mustReconnect = (account) => !account.enabled && account.credentialStatus !== 'active';
// Traffic data can be a minute old, so the state of a Portal account comes from the Portal.
function trafficState(item) {
  const account = portalAccount(item.portalId);
  if (!account) return item.active ? 'on' : 'off';
  if (account.credentialStatus !== 'active') return 'reconnect it on Providers';
  return !account.enabled && account.quotaAutoDisabled ? 'off by quota rule' : '';
}

function trafficSwitch(item) {
  if (item.portalId == null) return '<span class="dim" title="Added in ' + esc(item.via.join(' and ')) + ' itself, so it is switched there">not in Portal</span>';
  const account = portalAccount(item.portalId);
  if (!account) return noData;
  const wanted = traffic.switching[account.id];
  return '<label class="model-switch"><input type="checkbox" role="switch" data-switch="' + account.id + '" aria-label="Use ' + esc(item.provider + ' ' + item.name) + '"' +
    (wanted ?? account.enabled ? ' checked' : '') + (wanted !== undefined || mustReconnect(account) ? ' disabled' : '') + '></label>';
}

async function switchAccount(id, enabled) {
  if (traffic.switching[id] !== undefined) return;
  const name = () => portalAccount(id)?.displayName || 'Account';
  traffic.switching[id] = enabled;
  traffic.switches += 1;
  drawTraffic();
  try {
    const { routers } = await api('/api/accounts/' + id + '/state', { method: 'PATCH', body: JSON.stringify({ enabled }) });
    const account = portalAccount(id);
    if (account) Object.assign(account, { enabled, quotaAutoDisabled: false });
    const missed = [['ninerouter', '9Router'], ['omniroute', 'OmniRoute']].filter(([key]) => routers?.[key] === 'failed').map(([, label]) => label);
    if (missed.length) showToast(name() + ' is ' + (enabled ? 'on' : 'off') + ' in Portal, but ' + missed.join(' and ') + ' did not take the change. Use Retry on Providers.');
    else showToast(name() + ' is now ' + (enabled ? 'on' : 'off') + '.', 'ok');
  } catch (error) {
    showToast(error.message);
    // The Portal may have saved it before it failed, so ask instead of guessing.
    try { state.accounts = await api('/api/accounts'); } catch { /* the next refresh tells */ }
  }
  delete traffic.switching[id];
  traffic.switches += 1;
  drawTraffic();
}

function trafficLoad(data) {
  const most = Math.max(1, ...data.providers.map(loadOf));
  const providers = data.providers.map((item) => '<tr title="Through ' + esc(item.via.join(', ')) + '"><td><b>' + esc(item.name) + '</b></td><td class="barcell"><div class="bar" style="width:' +
    (100 * loadOf(item) / most).toFixed(1) + '%"></div></td><td class="r">' + fmtCount(loadOf(item)) + '</td>' + trafficTokens(item) + '</tr>').join('');
  const accounts = data.accounts.map((item) => '<tr><td><div class="acct">' + trafficMark(item.provider) + '<div><b>' + esc(item.name) + '</b><span class="row-sub">' +
    esc([trafficOwner(item), trafficState(item), 'through ' + item.via.join(' and ')].filter(Boolean).join(', ')) + '</span></div></div></td><td>' + trafficSwitch(item) + '</td><td class="r">' + fmtCount(loadOf(item)) + '</td><td class="r">' + fmtCount(item.peak) + '</td>' +
    trafficTokens(item) + '<td class="r">' + trafficQuota(item, 'session') + '</td><td class="r">' + trafficQuota(item, 'weekly') + '</td></tr>').join('');
  const panel = (title, text, head, rows, empty) => '<section class="panel"><div class="panel-head"><div><h2>' + title + '</h2><p>' + text + ', last ' + data.period +
    '. Token In = Cache Read + Cache Write + Uncached In. Total = Token In + Token Out. Cache Rate = Cache Read / Token In. Reasoning is part of Token Out and counts only what was reported, so the real number can be higher.</p></div></div>' +
    (rows ? '<div class="table-wrap"><table class="t load"><thead><tr>' + head + '</tr></thead><tbody>' + rows + '</tbody></table></div>' : '<div class="empty">' + empty + '</div>') + '</section>';
  return panel('Load by provider', 'All tools combined', '<th>Provider</th><th class="barcell">Requests</th><th class="r"></th>' + TRAFFIC_TOKEN_HEAD, providers, 'No traffic in this period.') +
    panel('Load by account', 'All routers combined', '<th>Account</th><th>On / off</th><th class="r">Requests</th><th class="r">Peak / ' + data.peakUnit + '</th>' + TRAFFIC_TOKEN_HEAD +
      '<th class="r">5h quota left</th><th class="r">Week quota left</th>', accounts, 'No account has been reported yet.');
}

// Redraws this page only, and keeps focus and scroll position.
function drawTraffic() {
  if (state.tab !== 'traffic' || state.view || !state.me) return;
  const focused = document.activeElement?.dataset || {};
  const { period, node, switch: account } = focused;
  const y = window.scrollY;
  $('main').innerHTML = trafficView();
  bindTraffic();
  const again = [...document.querySelectorAll('[data-period],[data-node],[data-switch]')]
    .find((element) => (period && element.dataset.period === period) || (node && element.dataset.node === node) || (account && element.dataset.switch === account));
  again?.focus({ preventScroll: true });
  window.scrollTo(0, y);
}

async function loadTraffic() {
  clearTimeout(traffic.timer);
  if (!state.me || state.tab !== 'traffic') return;
  const period = traffic.period;
  const { switches } = traffic;
  try {
    const [data, accounts] = await Promise.all([api('/api/admin/traffic?tz=420&period=' + period), api('/api/accounts')]);
    traffic.data[period] = data;
    // Not when a switch was used meanwhile: the list may be from before it.
    if (switches === traffic.switches) state.accounts = accounts;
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
  document.querySelectorAll('[data-switch]').forEach((element) => { element.onchange = async () => {
    const id = Number(element.dataset.switch);
    await switchAccount(id, element.checked);
    // It could not keep focus while it was disabled.
    if (document.activeElement === document.body) document.querySelector('[data-switch="' + id + '"]')?.focus({ preventScroll: true });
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
