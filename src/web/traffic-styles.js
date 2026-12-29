// Traffic page only. Nested under one class so that its short names cannot
// reach the other pages.
export const trafficStyles = `
:root{--viz:#2a78d6;--bad:#d03b3b;--grid:#e4e6ea}
:root[data-theme="dark"]{--viz:#3987e5;--grid:#383838}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--viz:#3987e5;--grid:#383838}}
.traffic-page{
.st{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:650;white-space:nowrap;color:var(--muted)}
.st svg{width:13px;height:13px;flex:0 0 13px}
.st.ok{color:var(--success-text)}.st.warn{color:var(--warning-text)}.st.bad{color:var(--danger-text)}
.periods{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:8px;margin-bottom:18px}
.period{display:block;text-align:left;padding:11px 13px;border-radius:var(--radius);background:var(--surface);border:1px solid var(--border);font-weight:400;min-width:0}
.period:hover:not(:disabled){color:var(--text)}
.period b{display:block;font-size:12px;color:var(--muted);font-weight:650}
.period strong{display:block;font-size:19px;line-height:1.35;font-weight:700;letter-spacing:-.01em}
.period[aria-pressed=true]{border-color:var(--brand);box-shadow:inset 0 0 0 1px var(--brand);background:var(--brand-soft)}
.period[aria-pressed=true] b{color:var(--text)}
.alert{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:4px 12px;align-items:center;padding:12px 20px;border-top:1px solid var(--border-subtle);font-size:13px}
.alert:first-of-type{border-top:0}
.alert code{font-size:12.5px;font-weight:600;overflow-wrap:anywhere}.alert span.why{color:var(--muted)}
.alerts .more{padding:10px 20px;border-top:1px solid var(--border-subtle);font-size:12px;color:var(--muted)}
.alerts .calm{padding:14px 20px;display:flex;gap:10px;align-items:center;font-size:13px}
/* map */
.map{position:relative;display:grid;grid-template-columns:186px 1fr;column-gap:46px;padding:18px 20px 20px;align-items:center}
.map svg.wires{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.wires path{fill:none;stroke:var(--border-strong);opacity:.7}.wires path.bad{stroke:var(--bad);opacity:.85}.wires path.idle{stroke-dasharray:3 4;opacity:.45}
.branches{display:flex;flex-direction:column;gap:16px}
.branch{display:grid;grid-template-columns:206px 1fr;column-gap:46px;align-items:center}
.node{position:relative;display:block;width:100%;text-align:left;padding:13px 14px;background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);font-weight:400;color:var(--text)}
.node:hover:not(:disabled){color:var(--text)}
.node.sel,.leaf.sel{border-color:var(--brand);box-shadow:inset 0 0 0 1px var(--brand)}
.node-top{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px}
.node-top strong{font-size:14px}
.kv{display:grid;grid-template-columns:auto 1fr;gap:1px 10px;font-size:12px;margin:0}
.kv dt{color:var(--muted)}.kv dd{margin:0;text-align:right;font-weight:650;font-variant-numeric:tabular-nums}
.kv dd.f{color:var(--danger-text)}
.node small{display:block;margin-top:7px;color:var(--muted);font-size:11px;line-height:1.4}
.leaves{display:flex;flex-direction:column;gap:5px;min-width:0}
.leaf,.leaf-head{display:grid;grid-template-columns:minmax(120px,1.5fr) 100px 68px 82px 118px;gap:8px;align-items:center}
.leaf-head{padding:0 13px 3px;font-size:11px;color:var(--muted);font-weight:650}
.leaf-head span:nth-child(n+3),.leaf>span:nth-child(n+3){text-align:right}
.leaf{width:100%;text-align:left;padding:7px 12px;background:var(--surface);border:1px solid var(--border);border-radius:8px;font-size:12px;font-weight:400;color:var(--text);font-variant-numeric:tabular-nums;min-height:36px}
.leaf:hover:not(:disabled){color:var(--text)}
.leaf .nm{font-weight:650;overflow-wrap:anywhere}.leaf .nm em{font-style:normal;font-weight:400;color:var(--muted)}
.leaf .f{color:var(--danger-text);font-weight:650}.dim{color:var(--muted)}
.idle-line{font-size:11.5px;color:var(--muted);padding:3px 13px}
/* detail */
.detail{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr)}
.detail>div{padding:16px 20px;min-width:0}.detail>div+div{border-left:1px solid var(--border-subtle);padding:0}
.ch-t{font-size:12px;font-weight:650;margin:0 0 4px;display:flex;justify-content:space-between;gap:8px}.ch-t span{color:var(--muted);font-weight:400}
.plot{position:relative;margin-bottom:12px}.plot svg{display:block;width:100%}
.plot text{fill:var(--muted);font-size:10.5px;font-family:inherit;font-variant-numeric:tabular-nums}
.tip{position:absolute;z-index:4;pointer-events:none;background:var(--surface);border:1px solid var(--border);border-radius:8px;box-shadow:var(--shadow-elev);padding:7px 10px;font-size:12px;white-space:nowrap;display:none}
.tip b{display:block;margin-bottom:2px}.tip div{display:flex;gap:7px;align-items:center}.tip i{width:9px;height:9px;border-radius:2px}
& table.t{font-size:12px}& table.t th{text-transform:none;letter-spacing:0;font-size:11px;color:var(--muted);padding:9px 12px}& table.t td{padding:9px 12px}
& table.t .r{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}& table.t th:first-child,table.t td:first-child{padding-left:20px}& table.t th:last-child,table.t td:last-child{padding-right:20px}
& table.t td code{font-size:11.5px;overflow-wrap:anywhere}
& table.t.load{min-width:1180px}& table.t.load :is(th,td):not(:first-child,:last-child){padding-left:7px;padding-right:7px}& table.t.load :is(th,td):last-child{padding-left:7px}
.acct{display:flex;align-items:center;gap:10px}.acct b{overflow-wrap:anywhere}
.mark{display:grid;place-items:center;flex:0 0 26px;height:26px;border-radius:7px;background:var(--surface-2);color:var(--text);font-size:12px;font-weight:700}
.mark svg{width:16px;height:16px}.mark.claude{color:#d97757}.mark.codex{color:#10a37f}
.model-switch{min-height:32px}
.bar{height:8px;border-radius:0 4px 4px 0;background:var(--viz);min-width:2px}
.barcell{width:18%}
.q{display:flex;align-items:center;gap:7px;justify-content:flex-end}.q i{display:block;width:46px;height:5px;border-radius:5px;background:var(--surface-2);overflow:hidden}.q i u{display:block;height:100%;background:var(--success)}.q i u.m{background:var(--warning)}.q i u.l{background:var(--danger)}
.foot{padding:10px 20px 13px;border-top:1px solid var(--border-subtle);font-size:11.5px;color:var(--muted)}
.dim{color:var(--muted)}
.live{display:flex;align-items:center;gap:8px;margin:0 0 12px;font-size:12px;color:var(--muted)}
.live i{width:8px;height:8px;border-radius:50%;background:var(--success)}
.live.stale{color:var(--warning-text)}.live.stale i{background:var(--warning)}
.legend{display:flex;flex-wrap:wrap;gap:6px 16px}
.nm em,.idle em{font-style:normal;font-weight:400;color:var(--muted)}
.idle{border:0;background:none;padding:0;font:inherit;color:inherit;text-decoration:underline dotted;text-underline-offset:3px}
.hint{font-size:12px;color:var(--muted);margin:0}
.gap{fill:var(--surface-2)}.hover{fill:var(--muted);opacity:.14}
.tip{top:8px}.foot button{margin-left:8px;padding:4px 10px}
@media(max-width:1180px){.map{grid-template-columns:1fr;row-gap:16px}.map svg.wires{display:none}.branch{grid-template-columns:1fr;row-gap:8px}.detail{grid-template-columns:minmax(0,1fr)}.detail>div+div{border-left:0;border-top:1px solid var(--border-subtle)}}
@media(max-width:1320px){.periods{grid-template-columns:repeat(5,minmax(0,1fr))}}
@media(max-width:860px){.leaf-head{display:none}.leaf{grid-template-columns:1fr auto;gap:3px 8px}.leaf>span:nth-child(n+3){text-align:left}.leaf>span:nth-child(even){text-align:right}.leaf>span:nth-child(3)::after{content:" ok";color:var(--muted)}.leaf>span:nth-child(4)::after{content:" failed";color:var(--muted)}.leaf>span:nth-child(5)::after{content:" tokens in";color:var(--muted)}.alert{grid-template-columns:1fr}.panel{overflow-x:auto}}
@media(max-width:620px){& table.t{min-width:540px}& table.t td code{white-space:nowrap}.periods{grid-template-columns:repeat(2,minmax(0,1fr))}.panel-head{padding:14px}.map{padding:14px}}
}
`;
