import { trafficStyles } from './traffic-styles.js';

// Visual language is lifted from the 9Router dashboard: warm brand orange
// (#E56A4A), neutral warm surfaces, a fixed left sidebar, card panels, and a
// centered modal with traffic-light close controls. Light and dark palettes
// follow the same token names 9Router uses in src/app/globals.css so the two
// products stay recognisably one family.
export const styles = `
:root{
  --brand:#E56A4A;--brand-hover:#cc5236;--brand-soft:rgba(229,106,74,.12);
  --bg:#FDFAF6;--bg-alt:#F7F3EE;--surface:#fff;--surface-2:#f4f4f5;--sidebar:#F4F1EC;
  /* Three border strengths keep light surfaces distinct without turning the
     dashboard into a heavy grid. Form controls meet the 3:1 UI boundary. */
  --border:#B7BDC6;--border-subtle:#D0D4DA;--border-strong:#8B93A0;
  --text:#0a0a0a;--muted:#6B7280;--subtle:#9CA3AF;
  --danger:#cf222e;--success:#10B981;--warning:#F59E0B;--info:#3B82F6;
  --danger-text:#cf222e;--success-text:#067647;--warning-text:#8a4b00;
  --radius:10px;--radius-lg:14px;
  --shadow-soft:0 1px 2px 0 rgba(0,0,0,.04);
  --shadow-elev:inset 0 1px 0 0 rgba(255,255,255,.8),0 1px 2px rgba(15,23,42,.04),0 12px 36px -8px rgba(15,23,42,.1);
  --shadow-warm:0 2px 12px -2px rgba(229,106,74,.18);
}
@media (prefers-color-scheme:dark){
  :root:not([data-theme="light"]){
    --bg:#1a1a1a;--bg-alt:#1F1F1E;--surface:#262626;--surface-2:#303030;--sidebar:#1e1e1e;
    --border:#333;--border-subtle:#2a2a2a;--border-strong:#52525b;
    --text:#ededed;--muted:#9ca3af;--subtle:#6b7280;
    --danger:#ef4444;--success:#22c55e;--warning:#fbbf24;--info:#60a5fa;
    --danger-text:#f87171;--success-text:#22c55e;--warning-text:#fbbf24;
    --shadow-elev:inset 0 1px 0 0 rgba(255,255,255,.06),0 1px 2px rgba(0,0,0,.4),0 16px 48px -8px rgba(0,0,0,.55);
  }
}
/* Explicit choice from the theme toggle always wins over the OS preference. */
:root[data-theme="dark"]{
  --bg:#1a1a1a;--bg-alt:#1F1F1E;--surface:#262626;--surface-2:#303030;--sidebar:#1e1e1e;
  --border:#333;--border-subtle:#2a2a2a;--border-strong:#52525b;
  --text:#ededed;--muted:#9ca3af;--subtle:#6b7280;
  --danger:#ef4444;--success:#22c55e;--warning:#fbbf24;--info:#60a5fa;
  --danger-text:#f87171;--success-text:#22c55e;--warning-text:#fbbf24;
  --shadow-elev:inset 0 1px 0 0 rgba(255,255,255,.06),0 1px 2px rgba(0,0,0,.4),0 16px 48px -8px rgba(0,0,0,.55);
}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,sans-serif}
code,.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}

/* ---------------------------------------------------------------- shell */
/* Collapsed to its icons unless the html element says open. */
:root{--sidebar-w:66px}
:root[data-sidebar="open"]{--sidebar-w:236px}
.sidebar{position:fixed;inset:0 auto 0 0;width:var(--sidebar-w);background:var(--sidebar);border-right:1px solid var(--border);padding:18px 8px;overflow-y:auto;display:flex;flex-direction:column}
body.signed-out .sidebar,body.signed-out .topbar #session{display:none}
body.signed-out .workspace{margin-left:0;width:100%}
.brand{display:flex;gap:11px;align-items:center;padding:0 8px 20px}
.brand-mark{width:34px;height:34px;border-radius:var(--radius);background:var(--brand);color:#fff;display:grid;place-items:center;font-weight:800;box-shadow:var(--shadow-warm)}
.brand strong{display:block;font-size:14px}
.brand small{display:block;color:var(--subtle);font-size:10px;letter-spacing:1.2px;text-transform:uppercase}
.nav-item{display:flex;align-items:center;gap:9px;width:100%;border:0;background:transparent;color:var(--muted);text-align:left;padding:10px 12px;border-radius:var(--radius);margin:2px 0;font-weight:600;font-size:13px;cursor:pointer;text-decoration:none}
.nav-item:hover{background:var(--surface);color:var(--text)}
.nav-item:focus-visible{outline:2px solid var(--brand);outline-offset:2px}
.nav-item.active{background:var(--surface);color:var(--brand);box-shadow:var(--shadow-soft)}
.nav-item .ico{width:18px;text-align:center}
#sidebar-toggle{margin-bottom:10px}
#sidebar-toggle .ico{display:grid;place-items:center;height:20px}
#sidebar-toggle svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
:root[data-sidebar="open"] #sidebar-toggle svg{transform:rotate(180deg)}
:root[data-sidebar="open"] .sidebar{padding:22px 14px}
:root:not([data-sidebar="open"]) .brand>div:last-child{display:none}
:root:not([data-sidebar="open"]) .nav-item{justify-content:center;font-size:0;gap:0}
:root:not([data-sidebar="open"]) .nav-item .ico{font-size:15px}
.sidebar-note{margin-top:auto;display:flex;align-items:center;gap:7px;color:var(--subtle);font-size:11px;padding:8px 6px}
.status-dot{width:7px;height:7px;border-radius:50%;background:var(--success)}
.workspace{margin-left:var(--sidebar-w);width:calc(100% - var(--sidebar-w));min-height:100vh}
.topbar{height:66px;background:var(--surface);border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;padding:0 26px;position:sticky;top:0;z-index:5}
h1{font-size:19px;margin:2px 0 0}
.eyebrow{font-size:10px;letter-spacing:1.4px;color:var(--brand);font-weight:800}
.topbar-actions{display:flex;align-items:center;gap:14px}
#session{display:flex;gap:12px;align-items:center;font-size:12px;color:var(--muted);padding-top:4px}
#session .who{display:flex;flex-direction:column;line-height:1.25;text-align:right;padding:4px 0}
#session .who strong{color:var(--text)}
#session .who span{font-size:10px;text-transform:uppercase;letter-spacing:.8px;color:var(--subtle)}
main{max-width:1440px;margin:0 auto;padding:30px 26px 34px}

/* ---------------------------------------------------------------- panels */
.panel{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-lg);box-shadow:var(--shadow-soft);margin-bottom:18px;overflow:hidden}
.panel.compact{max-width:520px;padding:22px}
.password-shell{display:flex;justify-content:center;padding-top:28px}
.password-panel{width:min(560px,100%);margin:0}
.password-panel .panel-head{margin:-22px -22px 20px;padding:18px 22px}
.password-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:4px}
.panel-head{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:17px 20px;border-bottom:1px solid var(--border-subtle);flex-wrap:wrap}
.panel-head h2{font-size:15px;margin:0}
.panel-head p{margin:3px 0 0;color:var(--muted);font-size:12px}
.toolbar,.actions{display:flex;gap:7px;flex-wrap:wrap}
.grid-cards{display:grid;grid-template-columns:repeat(2,minmax(280px,1fr));gap:14px;padding:18px}
.provider-card{border:1px solid var(--border);border-radius:var(--radius);padding:16px;background:var(--bg-alt)}
.provider-card-top{display:flex;gap:11px;align-items:center;margin-bottom:14px}
.provider-card h3{margin:0;font-size:14px}.provider-card p{margin:2px 0 0;color:var(--muted);font-size:12px}
.provider-card-meta{display:flex;gap:6px;margin-bottom:14px}.provider-card-meta span{font-size:10px;color:var(--muted);border:1px solid var(--border);background:var(--surface);padding:2px 7px;border-radius:999px}

/* ---------------------------------------------------------------- controls */
button{border:1px solid var(--border);background:var(--surface);color:var(--text);padding:8px 12px;border-radius:var(--radius);cursor:pointer;font-weight:600;font-size:12px;font-family:inherit}
button:hover:not(:disabled){border-color:var(--brand);color:var(--brand)}
button:disabled{opacity:.5;cursor:not-allowed}
button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid var(--brand);outline-offset:2px}
.primary{background:var(--brand);color:#fff;border-color:var(--brand)}
.primary:hover:not(:disabled){background:var(--brand-hover);border-color:var(--brand-hover);color:#fff}
.ghost{background:transparent;border-color:transparent;color:var(--muted)}
.danger{color:var(--danger-text)}
.danger:hover:not(:disabled){border-color:var(--danger);color:var(--danger)}
.wide{width:100%;padding:11px}
label{display:block;color:var(--muted);font-size:12px;margin-bottom:13px;font-weight:600}
input,select,textarea{display:block;width:100%;border:1px solid var(--border-strong);background:var(--surface);padding:10px 11px;border-radius:var(--radius);color:var(--text);margin-top:5px;font:inherit;font-weight:400}
#quota-threshold,#user-quota-threshold{appearance:textfield;-moz-appearance:textfield}
#quota-threshold::-webkit-inner-spin-button,#quota-threshold::-webkit-outer-spin-button,#user-quota-threshold::-webkit-inner-spin-button,#user-quota-threshold::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
input:focus,select:focus,textarea:focus{outline:0;border-color:var(--brand);box-shadow:0 0 0 3px var(--brand-soft)}
textarea{min-height:74px;resize:vertical}
.field-row{display:flex;gap:8px;align-items:flex-start}
.field-row input{margin-top:0}

/* ---------------------------------------------------------------- table */
.table-wrap{position:relative;overflow-x:auto}
table{width:100%;border-collapse:collapse}
th{text-align:left;padding:10px 16px;color:var(--subtle);font-size:10px;letter-spacing:.7px;text-transform:uppercase;background:var(--bg-alt);font-weight:700}
td{padding:13px 16px;border-top:1px solid var(--border-subtle);vertical-align:middle}
tr:hover td{background:var(--bg-alt)}
.account-name{display:flex;gap:10px;align-items:center}
.account-name strong,.account-name h2{display:block;margin:0}
.account-name small{display:block;color:var(--muted);font-size:11px}
.account-name .quota-policy{color:var(--warning);font-weight:600}
.account-name .sponsor{display:block;color:var(--subtle);font-size:11px;margin-top:1px}
.provider-icon{width:32px;height:32px;border-radius:9px;color:#fff;display:grid;place-items:center;font-weight:800;flex:0 0 auto}
.provider-icon.claude{background:#d97757}
.provider-icon.codex{background:#10a37f}
.badge{display:inline-flex;gap:6px;align-items:center;font-size:11px;padding:3px 9px;border-radius:999px;background:var(--surface-2);color:var(--muted);font-weight:600}
.badge i{width:6px;height:6px;background:currentColor;border-radius:50%}
.badge.active{background:rgba(16,185,129,.12);color:var(--success-text)}
.badge.pending,.badge.partially_synced{background:rgba(245,158,11,.14);color:var(--warning-text)}
.badge.failed,.badge.needs_reauth,.badge.disabled,.badge.revoked{background:rgba(207,34,46,.12);color:var(--danger-text)}
.empty,.quota-placeholder{padding:42px;text-align:center;color:var(--muted)}

.model-table{min-width:1040px}
.model-index{width:48px;color:var(--muted);font-variant-numeric:tabular-nums}
.model-id{font-size:12px;overflow-wrap:anywhere}
.tier-option{display:inline-flex;align-items:center;gap:6px;margin:0;color:var(--text);font-size:12px;font-weight:600}
.tier-option input{width:16px;height:16px;margin:0;padding:0;accent-color:var(--brand)}
/* Light theme: white checkboxes with a brand tick instead of the filled native
   control. The dark theme keeps the native accent-colour checkbox. */
:root:not([data-theme="dark"]) .tier-option input{appearance:none;position:relative;flex:0 0 16px;background:#fff;border:1.5px solid var(--border-strong);border-radius:4px;cursor:pointer}
:root:not([data-theme="dark"]) .tier-option input:disabled{cursor:default;opacity:1}
:root:not([data-theme="dark"]) .tier-option input:checked{border-color:var(--brand)}
:root:not([data-theme="dark"]) .tier-option input:checked::after{content:"";position:absolute;left:4px;top:1px;width:4px;height:8px;border:solid var(--brand);border-width:0 2px 2px 0;transform:rotate(45deg)}
:root:not([data-theme="dark"]) .tier-option input:focus-visible{outline:0;box-shadow:0 0 0 3px var(--brand-soft)}
@media (prefers-color-scheme:dark){
  :root:not([data-theme="light"]) .tier-option input{appearance:auto;background:none;border:0;border-radius:0}
  :root:not([data-theme="light"]) .tier-option input::after{content:none}
}
.family-list{display:flex;flex-wrap:wrap;gap:8px 14px;padding:14px 20px 18px}
.family-item{display:inline-flex;align-items:center;gap:4px}
.family-item button{min-height:44px;padding:6px 10px}
.family-tag{display:inline-flex;align-items:center;min-height:28px;padding:3px 10px;border:1px solid var(--brand);border-radius:999px;background:var(--brand-soft);color:var(--text);font-size:12px;font-weight:600;white-space:nowrap}
.family-cell{white-space:nowrap}
.family-cell .family-tag{margin:2px 4px 2px 0}
/* At most three tier badges per line; extra tiers wrap to the next line so the
   Tier column cannot squeeze the Model column. */
.tier-badges{display:grid;grid-template-columns:repeat(3,max-content);gap:4px;align-items:center}
.model-switch{display:inline-flex;align-items:center;gap:8px;min-height:44px;margin:0;font-size:12px;font-weight:600;color:var(--text);cursor:pointer}
.model-switch input{appearance:none;width:42px;height:24px;margin:0;padding:0;border:1px solid var(--border-strong);border-radius:999px;background:var(--surface-2);position:relative;flex:0 0 42px;cursor:pointer;transition:background .18s ease,border-color .18s ease}
.model-switch input::after{content:"";position:absolute;width:18px;height:18px;left:2px;top:2px;border-radius:50%;background:var(--surface);box-shadow:0 1px 3px rgba(0,0,0,.28);transition:transform .18s ease}
.model-switch input:checked{background:var(--brand);border-color:var(--brand)}
.model-switch input:checked::after{transform:translateX(18px)}
.model-switch input:focus-visible{outline:0;box-shadow:0 0 0 3px var(--brand-soft)}
.model-switch input:disabled{opacity:.6;cursor:progress}
.model-price{white-space:nowrap;font-variant-numeric:tabular-nums}
.model-actions{justify-content:flex-end;flex-wrap:nowrap}
.model-actions button{min-width:44px;min-height:44px}
.tier-fieldset{border:0;padding:0;margin:0 0 13px}
.tier-fieldset legend{color:var(--muted);font-size:12px;font-weight:600;margin-bottom:8px}
.tier-options{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.tier-option{min-height:44px;padding:8px;border:1px solid var(--border);border-radius:var(--radius)}
.price-fields{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media (max-width:640px){.tier-options,.price-fields{grid-template-columns:1fr 1fr}}

/* ---------------------------------------------------------------- notices */
.notice,.readonly{padding:11px 14px;margin-bottom:16px;border-radius:var(--radius);background:var(--brand-soft);color:var(--brand);font-size:13px;font-weight:600}
.notice.error,.notice.bad{background:rgba(207,34,46,.1);color:var(--danger)}
.notice.ok{background:rgba(16,185,129,.12);color:var(--success)}

/* ---------------------------------------------------------------- toasts */
/* Operation results: one top-center toast above modals, hidden after 3s. */
.toast-root{position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:100;width:max-content;max-width:calc(100vw - 32px);pointer-events:none}
.toast{padding:11px 16px;border:1px solid var(--border);border-left:4px solid var(--brand);border-radius:var(--radius);background:var(--surface);color:var(--text);box-shadow:var(--shadow-elev);font-size:13px;font-weight:600;overflow-wrap:anywhere;animation:toast-in .18s ease-out}
.toast.ok{border-left-color:var(--success)}
.toast.error{border-left-color:var(--danger)}
@keyframes toast-in{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.toast{animation:none}}
.readonly{display:flex;align-items:center;gap:9px;background:rgba(59,130,246,.1);color:var(--info)}
.readonly span{background:var(--info);color:#fff;border-radius:5px;padding:2px 7px;font-size:10px;text-transform:uppercase;letter-spacing:.6px}

/* --------------------------------------------------------- connections */
.connection-toolbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.connection-count{font-size:11px;color:var(--muted);border:1px solid var(--border);border-radius:999px;padding:4px 10px}
.connection-filter-group{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}
.connection-filter-chip{display:inline-flex;align-items:center;gap:5px;width:auto;margin:0;padding:6px 11px;border:1px solid var(--border-strong);border-radius:999px;background:var(--surface);color:var(--muted);font:inherit;font-size:12px;font-weight:500;cursor:pointer}
.connection-filter-chip.active{border-color:var(--brand);background:var(--brand-soft);color:var(--brand)}
.connection-filter-chip.active::before{content:'✓';font-size:10px;font-weight:700}
.connections-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:stretch;gap:14px;padding:18px;background:var(--bg-alt)}
.connection-card{display:flex;flex-direction:column;min-width:0;border:1px solid var(--border);border-radius:var(--radius-lg);background:var(--surface);overflow:hidden;box-shadow:var(--shadow-soft)}
.connection-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:15px 16px;border-bottom:1px solid var(--border-subtle)}
.connection-card .account-name{min-width:0;align-items:flex-start}
.connection-card .account-name>div{min-width:0}
.connection-card h3{margin:0;font-size:14px;line-height:1.35;overflow-wrap:anywhere}
.account-title{display:flex;align-items:center;gap:8px;min-width:0}
.account-title h3{min-width:0}
.account-edit{display:inline-flex;align-items:center;justify-content:center;flex:0 0 28px;width:28px;height:28px;padding:0;border-color:transparent;background:transparent;color:var(--muted)}
.account-edit:hover:not(:disabled){background:var(--brand-soft)}
.connection-card .provider-label{display:block;color:var(--muted);font-size:12px}
.connection-card .account-name small{overflow-wrap:anywhere}
.connection-statuses{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;padding:12px 16px;border-bottom:1px solid var(--border-subtle);background:var(--bg-alt)}
.connection-statuses>div{min-width:0}
.connection-statuses>div>span:first-child{display:block;margin-bottom:5px;color:var(--muted);font-size:10px;font-weight:800;letter-spacing:.5px;text-transform:uppercase}
.connection-token{margin-top:auto;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 16px;border-top:1px solid var(--border-subtle);font-size:11px}
.connection-token span{color:var(--muted)}
.connection-token strong{text-align:right;font-size:11px;overflow-wrap:anywhere}
.quota-policy-warning{margin:12px 16px 0;padding:8px 10px;border:1px solid rgba(245,158,11,.38);border-radius:var(--radius);background:rgba(245,158,11,.1);color:var(--warning-text);font-size:12px;font-weight:700;line-height:1.45;overflow-wrap:anywhere}
.quota-policy-warning.failed,.quota-policy-warning.needs_reauth{border-color:rgba(207,34,46,.38);background:rgba(207,34,46,.1);color:var(--danger-text)}
.connection-actions{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;padding:13px 16px;border-top:1px solid var(--border-subtle);background:var(--bg-alt)}
.connection-actions button{min-width:0;min-height:44px;padding:8px}

/* ---------------------------------------------------------------- quota */
.connection-quotas{display:flex;flex-direction:column;gap:11px;padding:13px 16px 15px}
.quota-section-title{color:var(--muted);font-size:10px;font-weight:800;letter-spacing:.5px;text-transform:uppercase}
.quota-hint{font-size:12px;color:var(--muted)}
.quota-meter{display:grid;grid-template-columns:1fr auto;column-gap:12px;align-items:center}
.quota-meter-head{display:contents}
.quota-meter-head>span{display:flex;align-items:center;gap:7px;font-size:11px;font-weight:700}
.quota-meter-head>span i{width:8px;height:8px;border-radius:50%;background:var(--success);box-shadow:0 0 7px currentColor}
.quota-meter.medium .quota-meter-head>span i{background:var(--warning)}
.quota-meter.low .quota-meter-head>span i{background:var(--danger)}
.quota-meter.unknown .quota-meter-head>span i{background:var(--muted)}
.quota-meter-head strong{font-size:11px;text-align:right}
.quota-meter.medium .quota-meter-head strong{color:var(--warning-text)}
.quota-meter.low .quota-meter-head strong{color:var(--danger-text)}
.quota-meter .progress{grid-column:1/-1;height:5px;border-radius:6px;background:var(--surface-2);overflow:hidden;margin:6px 0 4px}
.quota-meter .progress span{height:100%;display:block;background:var(--success)}
.quota-meter.medium .progress span{background:var(--warning)}
.quota-meter.low .progress span{background:var(--danger)}
.quota-meter small{grid-column:1/-1;color:var(--muted);font-size:10px;text-align:right}

/* ------------------------------------------------------------- sponsors */
.sponsor-group .panel-head{align-items:center}
.sponsor-count{font-size:11px;color:var(--muted);border:1px solid var(--border);border-radius:999px;padding:3px 10px}
.sponsor-group table{table-layout:fixed;width:100%}
.sponsor-account-col{width:42%}.sponsor-provider-col{width:20%}.sponsor-state-col{width:14%}.sponsor-router-col{width:12%}

/* ---------------------------------------------------------------- modal */
.modal-overlay{position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.5);backdrop-filter:blur(2px)}
.modal{position:relative;width:min(560px,100%);max-height:88vh;overflow:auto;background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-lg);box-shadow:var(--shadow-elev)}
.modal-head{display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid var(--border-subtle)}
.traffic{display:flex;gap:7px}
.traffic i{width:12px;height:12px;border-radius:50%;display:block}
.traffic .close{background:#FF5F56;border:0;padding:0;width:12px;height:12px;border-radius:50%;cursor:pointer}
.traffic .min{background:#FFBD2E}
.traffic .max{background:#27C93F}
.modal-title{font-weight:700;font-size:14px}
.modal-body{padding:18px}
.modal-body p{margin:0 0 10px;color:var(--muted);font-size:13px}
.modal-body .field-hint{margin:-6px 0 12px;font-size:11px}
.modal-foot{display:flex;gap:9px;padding:0 18px 18px}
.step{border:1px solid var(--border);border-radius:var(--radius);padding:14px;margin-bottom:14px;background:var(--bg-alt)}
.step-title{display:flex;align-items:center;gap:8px;font-weight:700;font-size:13px;margin-bottom:8px}
.step-num{width:20px;height:20px;border-radius:50%;background:var(--brand);color:#fff;display:grid;place-items:center;font-size:11px;font-weight:800}
.step-hint{color:var(--muted);font-size:12px;margin:0 0 9px}
.spinner{width:14px;height:14px;border-radius:50%;border:2px solid var(--brand-soft);border-top-color:var(--brand);animation:spin .8s linear infinite;display:inline-block}
@keyframes spin{to{transform:rotate(360deg)}}
.waiting-row{display:flex;align-items:center;gap:9px;padding:9px 12px;border:1px solid var(--border);border-radius:var(--radius);background:var(--bg-alt);font-size:13px;margin-bottom:14px}
.divider{display:flex;align-items:center;gap:10px;margin:14px 0}
.divider i{flex:1;height:1px;background:var(--border);display:block}
.divider span{font-size:10px;letter-spacing:1px;text-transform:uppercase;color:var(--subtle);font-weight:700}
.auth-url{display:flex;gap:8px}
.auth-url input{margin-top:0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px}
.secret-out{background:var(--bg-alt);border:1px dashed var(--brand);border-radius:var(--radius);padding:11px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;word-break:break-all;margin-bottom:12px}

/* ---------------------------------------------------------------- auth */
.auth-shell{min-height:calc(100vh - 66px);display:grid;place-items:center}
.auth-card{width:min(480px,100%);background:var(--surface);padding:32px;border:1px solid var(--border);border-radius:var(--radius-lg);box-shadow:var(--shadow-elev)}
.auth-card .brand-mark{margin-bottom:14px}
.auth-card h2{font-size:23px;margin:4px 0}
.auth-card p{color:var(--muted);margin:0 0 22px;font-size:13px}
.login-form{margin-top:16px}
.theme-toggle{display:inline-flex;align-items:center;gap:6px;padding:7px 11px}
.theme-toggle .ico{font-size:13px;line-height:1}
.login-error{margin:0 0 13px}
.login-actions{display:grid;grid-template-columns:2fr 1fr;gap:8px}
.login-actions button{width:100%;padding:11px}
.form-hint{margin:12px 0 0!important;font-size:11px!important;text-align:center}
.row-sub{display:block;color:var(--muted);font-size:10px;margin-top:2px}
.create-user{display:grid;grid-template-columns:1fr 1.4fr 120px auto;gap:10px;padding:16px 20px;align-items:end}
.create-user label{margin-bottom:0}
.settings-form{display:grid;grid-template-columns:minmax(220px,360px) auto;gap:10px;padding:16px 20px;align-items:end}
.settings-form label{margin-bottom:0}
.settings-form button{height:40px}
.quota-settings-form{display:grid;grid-template-columns:minmax(250px,1.4fr) minmax(160px,.6fr) minmax(250px,1.4fr) auto;gap:14px;padding:16px 20px;align-items:end}
.quota-settings-form>label{margin-bottom:0}
.quota-settings-form>button{height:40px}
.check-setting{display:flex;align-items:center;gap:10px;min-height:40px}
.check-setting input{width:18px;height:18px;margin:0;flex:0 0 auto}
.check-setting span,.check-setting b,.check-setting small{display:block}
.check-setting b{color:var(--text);font-size:12px}
.check-setting small{color:var(--muted);font-size:10px;font-weight:400}
.title-with-badge{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.policy-source{display:inline-flex;align-items:center;border-radius:999px;padding:3px 8px;font-size:10px;font-weight:800}
.policy-source.admin{background:rgba(59,130,246,.12);color:var(--info)}
.policy-source.user{background:var(--brand-soft);color:var(--brand)}
.personal-quota-form{display:block;padding:18px 20px}
.policy-settings-grid{display:grid;grid-template-columns:1.15fr .8fr 1.15fr;gap:12px}
.policy-setting{min-height:92px;margin:0;padding:14px;border:1px solid var(--border-subtle);border-radius:var(--radius);background:var(--bg-alt)}
.personal-quota-form .policy-setting b{display:block;color:var(--text);font-size:13px}
.personal-quota-form .policy-setting small{display:block;margin-top:3px;color:var(--muted);font-size:11px;font-weight:400;line-height:1.4}
.personal-quota-form .policy-switch{align-items:flex-start;gap:12px}
.personal-quota-form .policy-switch input{appearance:none;width:42px;height:24px;margin:1px 0 0;padding:0;border:1px solid var(--border-strong);border-radius:999px;background:var(--surface-2);position:relative;flex:0 0 42px;cursor:pointer;transition:background .18s ease,border-color .18s ease}
.personal-quota-form .policy-switch input::after{content:"";position:absolute;width:18px;height:18px;left:2px;top:2px;border-radius:50%;background:var(--surface);box-shadow:0 1px 3px rgba(0,0,0,.28);transition:transform .18s ease}
.personal-quota-form .policy-switch input:checked{background:var(--brand);border-color:var(--brand)}
.personal-quota-form .policy-switch input:checked::after{transform:translateX(18px)}
.personal-quota-form .policy-switch input:focus-visible{outline:0;box-shadow:0 0 0 3px var(--brand-soft)}
.threshold-setting{display:flex;align-items:center;justify-content:space-between;gap:14px}
.setting-copy{min-width:0}
.threshold-control{width:96px;position:relative;flex:0 0 96px}
.threshold-control input{height:44px;margin:0;padding:9px 31px 9px 10px;text-align:right;font-size:16px;font-weight:700;background:var(--surface)}
.threshold-control i{position:absolute;right:12px;top:50%;transform:translateY(-50%);color:var(--muted);font-style:normal;font-size:12px;font-weight:700;pointer-events:none}
.policy-form-footer{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-top:14px;padding-top:14px;border-top:1px solid var(--border-subtle)}
.policy-form-footer>small{color:var(--muted);font-size:11px}
.policy-actions{display:flex;align-items:stretch;gap:8px;flex-wrap:wrap}
.policy-actions button{min-height:44px}
.role-select{width:110px;margin:0;padding:8px 10px}
.pagination{display:flex;justify-content:flex-end;align-items:center;gap:12px;padding:14px 18px;border-top:1px solid var(--border-subtle);color:var(--muted);font-size:12px}

@media(max-width:860px){
  :root[data-sidebar="open"] .sidebar{z-index:6;box-shadow:var(--shadow-elev)}
  .workspace{margin-left:66px;width:calc(100% - 66px)}
  .topbar{padding:0 14px}
  main{padding:14px}
  .create-user{grid-template-columns:1fr}
  .settings-form,.quota-settings-form,.grid-cards{grid-template-columns:1fr}
  .actions{min-width:240px}
}
@media(max-width:1120px){
  .connections-grid{grid-template-columns:1fr}
  .policy-settings-grid{grid-template-columns:1fr 1fr}
  .policy-setting:last-child{grid-column:1/-1}
}
@media(max-width:620px){
  .topbar{height:auto;min-height:66px;align-items:flex-start;flex-direction:column;gap:8px;padding:12px 14px}
  .topbar-actions{max-width:100%;flex-wrap:wrap;gap:8px}
  #session{flex-wrap:wrap;gap:8px;padding-top:0}
  #session .who{text-align:left}
  .connection-card-head{flex-wrap:wrap}
  .connection-card-head .account-name{flex-basis:100%}
  .connection-statuses{grid-template-columns:1fr}
  .connection-statuses>div{display:flex;align-items:center;justify-content:space-between;gap:8px}
  .connection-statuses>div>span:first-child{margin-bottom:0}
  .connection-token{align-items:flex-start;flex-direction:column;gap:3px}
  .connection-token strong{text-align:left}
  .connection-actions{grid-template-columns:repeat(2,minmax(0,1fr))}
  .account-edit{flex-basis:44px;width:44px;height:44px}
  .policy-settings-grid{grid-template-columns:1fr}
  .policy-setting:last-child{grid-column:auto}
  .policy-form-footer{align-items:flex-start;flex-direction:column}
  .policy-actions{display:grid;grid-template-columns:1fr;width:100%}
}
${trafficStyles}`;
