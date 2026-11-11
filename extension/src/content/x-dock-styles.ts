/** Shared X dock styling, responsive to its independently resizable frame. */
export function dockStyles(ACCENT: string, INK: string): string {
  return `
/* A warm workbench: quiet navigation, inset reply cards, amber actions. */
:host {
  --g-bg:#14110d; --g-surface:#1d1812; --g-raised:#221c15; --g-hover:#2c241d;
  --g-text:#f3ead9; --g-muted:#c2b49f; --g-subtle:#ab9d88;
  --g-accent:#d69a5c; --g-accent-hover:#e7b277; --g-focus:#e89a3c;
  --g-success:#6fcf7f; --g-warning:#e89a3c; --g-danger:#d6604a;
  --g-border:rgba(214,154,92,.24);
}
/* Keyboard a11y: one consistent, always-visible focus ring across every interactive element
   (some inputs set outline:none for aesthetics — :focus-visible restores keyboard visibility). */
:focus-visible { outline:2px solid var(--g-focus); outline-offset:2px; border-radius:4px; }
/* Vestibular a11y: honor the OS-level reduced-motion preference for all CSS motion. */
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition: none !important; animation: none !important; } }
.l { display:flex; align-items:center; gap:9px; background:#1d1812; color:#f3ead9; border:1px solid rgba(214,154,92,.3); border-radius:14px;
     cursor:pointer; text-align:left; font:600 12px -apple-system,system-ui,sans-serif; padding:7px 14px 7px 9px;
     box-shadow:0 8px 28px rgba(0,0,0,.45); }
.l:hover { border-color:rgba(214,154,92,.55); }
.lgoobi { display:inline-flex; flex:0 0 auto; }
.ltext { display:flex; flex-direction:column; line-height:1.25; min-width:0; }
.ll1 { font-weight:600; color:#f3ead9; }
.ll2 { font-size:10.5px; font-weight:500; color:#96876f; margin-top:1px; } /* #96876f: 5.03:1 on the pill bg — the old #8c7d68 was 4.40:1, under AA */
.lavs { display:inline-flex; align-items:center; margin-left:10px; flex:0 0 auto; }
.lav { width:22px; height:22px; border-radius:50%; object-fit:cover; border:1.5px solid #1d1812; box-sizing:border-box; background:#221c15; }
.lav + .lav { margin-left:-9px; }
.lavinit { display:inline-flex; align-items:center; justify-content:center; font:700 9px -apple-system,system-ui,sans-serif; color:#fff; }
.lmore { display:inline-flex; align-items:center; justify-content:center; font:700 9px -apple-system,system-ui,sans-serif; color:#cbb89c; background:#2a2118; }
.lctl { display:inline-flex; align-items:center; gap:4px; margin-left:9px; flex:0 0 auto; }
.lbtn { display:inline-flex; align-items:center; justify-content:center; width:32px; height:32px; border-radius:50%;
        background:#2a2118; color:#cbb89c; border:.5px solid rgba(214,154,92,.25); cursor:pointer; font:600 10px -apple-system,system-ui,sans-serif; padding:0; }
.lbtn:hover { border-color:rgba(214,154,92,.55); color:#f3ead9; }
.lbtn:disabled { opacity:.45; cursor:default; }
.d { width:min(380px, calc(100vw - 24px)); max-width:calc(100vw - 24px); max-height:calc(100vh - 24px); display:flex; flex-direction:column; position:relative;
     background:#14110d; color:#f3ead9; border:1px solid rgba(214,154,92,.26); border-radius:18px;
     font:13px/1.4 -apple-system,BlinkMacSystemFont,system-ui,sans-serif; box-shadow:0 18px 56px rgba(0,0,0,.5),0 1px 0 rgba(255,231,196,.04) inset; color-scheme:dark; }
.d.wide { width:min(380px, calc(100vw - 24px)); max-height:calc(100vh - 24px); } /* All views share the user's chosen dock size. */
.d.wide .idea-ta { font-size:15px; }
.d.wide .dl { padding-bottom:18px; }
.dh { display:flex; align-items:center; justify-content:space-between; gap:8px; min-height:48px; box-sizing:border-box; padding:13px 13px 10px; flex:0 0 auto; }
.dtitle { font-weight:700; font-size:15px; line-height:1.25; letter-spacing:-.25px; }
.dsub { font-weight:400; font-size:11px; line-height:1.5; color:var(--g-subtle); margin-top:3px; overflow-wrap:anywhere; }
.pace { font-weight:600; white-space:nowrap; cursor:default; }
.mom { padding:7px 14px; max-height:92px; overflow:auto; box-sizing:border-box; background:rgba(214,154,92,.035); border-bottom:1px solid rgba(214,154,92,.1); flex:0 0 auto; }
.mom-sum { cursor:pointer; -webkit-user-select:none; user-select:none; }
.mom-bar { width:100%; height:5px; border-radius:5px; background:rgba(214,154,92,.12); overflow:hidden; } /* full-width progress bar */
.mom-meta { display:flex; align-items:center; gap:8px; margin-top:5px; } /* state label + facts + caret, below the bar */
.mom-fill { height:100%; border-radius:5px; transition:width .6s ease, background .3s; }
.mom-label { font:600 11px -apple-system,system-ui,sans-serif; white-space:nowrap; }
.mom-bits { display:flex; align-items:center; gap:5px; font-size:10.5px; color:var(--g-subtle); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; min-width:0; flex:1 1 auto; }
.mom-car { flex:0 0 auto; color:var(--g-subtle); font-size:10px; }
.mom-coach { font-size:11px; color:#b6a892; margin-top:5px; line-height:1.35; }
.mom-coach.warn { color:#d6604a; font-weight:600; }
.mom-coach.amber { color:#e89a3c; }
.mom-detail { margin-top:4px; padding-top:3px; border-top:.5px dashed rgba(214,154,92,.12); }
.mom-cue { font-size:10.5px; color:var(--g-subtle); margin-top:6px; line-height:1.35; }
.insight { border-bottom:.5px solid rgba(214,154,92,.1); }
.rel-summary { display:flex; align-items:center; gap:8px; width:100%; min-height:34px; box-sizing:border-box; padding:6px 14px; border:0; border-top:1px solid rgba(214,154,92,.1); border-bottom:1px solid rgba(214,154,92,.1); background:transparent; color:var(--g-subtle); cursor:pointer; text-align:left; flex:0 0 auto; }
.rel-summary:hover { background:rgba(214,154,92,.045); color:var(--g-text); }
.rel-summary-title { flex:0 0 auto; font:600 11px -apple-system,system-ui,sans-serif; color:var(--g-muted); }
.rel-summary-facts { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font:500 11px -apple-system,system-ui,sans-serif; }
.rel-summary-caret { flex:0 0 auto; }
.rel-tabs { display:flex; gap:6px; padding:8px 14px; flex:0 0 auto; }
.rel-tab { flex:1; display:flex; align-items:center; justify-content:center; gap:5px; padding:7px 6px; border-radius:9px; border:.5px solid rgba(214,154,92,.2); background:none; color:#cbb89c; font:600 11px -apple-system,system-ui,sans-serif; cursor:pointer; white-space:nowrap; }
.rel-tab:hover { color:#f3ead9; }
.rel-tab.on { background:rgba(214,154,92,.13); border-color:transparent; color:#f3ead9; }
.rel-badge { min-width:15px; text-align:center; font-size:9px; font-weight:700; padding:1px 5px; border-radius:999px; background:rgba(214,154,92,.22); color:#e6d6ba; }
.rel-badge.amber { background:#e89a3c; color:#1a1206; }
.rel-body { border-top:1px solid rgba(214,154,92,.1); flex:0 1 auto; min-height:0; max-height:180px; overflow-y:auto; } /* secondary context must never push the reply queue below the fold */
.ins-body { padding:2px 14px 12px; }
.ins-trend { font-size:11px; color:#6fcf7f; margin:2px 0 8px; font-weight:500; }
.ins-fact { font-size:11px; color:var(--g-subtle); margin:2px 0 6px; } /* neutral insight line — green means POSITIVE, not "any insight" */
.ins-learn { font-size:11px; color:var(--g-subtle); line-height:1.4; padding:4px 0; }
.ins-row { display:flex; align-items:center; gap:9px; padding:6px 0; }
.ins-av { width:24px; height:24px; border-radius:50%; flex:0 0 auto; object-fit:cover; background:rgba(214,154,92,.15); }
.ins-av-l { display:flex; align-items:center; justify-content:center; font:600 11px -apple-system,system-ui,sans-serif; color:var(--g-subtle); }
.ins-mid { flex:1; min-width:0; }
.ins-top { display:flex; align-items:center; gap:6px; }
.ins-h { font:600 12px -apple-system,system-ui,sans-serif; color:#e6d6ba; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:120px; } /* @handle — readable on dark (was #3a3027, dark-on-dark) */
.ins-ar { font-size:11px; color:var(--g-subtle); }
.ins-badge { font-size:9.5px; color:#6fcf7f; font-weight:600; white-space:nowrap; }
.ins-thin { font-size:9px; color:#a89a85; opacity:.8; }
.ins-meta { font-size:10.5px; color:#a89a85; margin-top:1px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; } /* reply snippet / row meta — lifted from #8c7d68 for legibility */
.ins-bar { height:4px; border-radius:3px; background:rgba(214,154,92,.12); margin-top:4px; overflow:hidden; }
.ins-fill { height:100%; border-radius:3px; background:#c9b79a; }
.ins-pips { font-size:8px; color:#c9a25a; letter-spacing:1px; flex:0 0 auto; }
.ins-nudge { font-size:10.5px; color:#e89a3c; line-height:1.4; margin-top:8px; padding-top:8px; border-top:.5px solid rgba(214,154,92,.12); }
.ins-more { font-size:10px; color:var(--g-subtle); margin-top:8px; }
.ins-foot { font-size:9.5px; color:#a89a85; line-height:1.45; margin-top:8px; padding-top:8px; border-top:.5px solid rgba(214,154,92,.12); }
.ins-rel { font-size:9.5px; font-weight:600; white-space:nowrap; }
.ins-rel-mut { color:#6fcf7f; }
.ins-rel-fan { color:#c9a25a; }
.da { display:flex; align-items:center; gap:7px; flex:0 0 auto; }
.discovery { display:grid; grid-template-columns:minmax(0,1fr); gap:7px; padding:0 12px 10px; flex:0 0 auto; }
.quick-actions { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
.quick-action { display:inline-flex; align-items:center; justify-content:center; gap:5px; min-height:30px; padding:5px 10px;
  border:1px solid rgba(214,154,92,.16); border-radius:8px; background:transparent; color:var(--g-muted);
  cursor:pointer; font:600 12px/1.3 -apple-system,BlinkMacSystemFont,system-ui,sans-serif; white-space:nowrap; }
.quick-action.rescan { background:rgba(214,154,92,.09); color:#e8b87f; border-color:rgba(214,154,92,.25); }
.quick-action:hover:not(:disabled) { background:rgba(214,154,92,.15); color:var(--g-text); border-color:rgba(214,154,92,.4); }
.quick-action:disabled { opacity:.45; cursor:default; }
.fresh-receipt { grid-column:1/-1; min-width:0; padding:6px 8px; border-radius:8px; background:rgba(214,154,92,.07); color:#a99a83; font-size:10px; line-height:1.35; }
.fresh-receipt strong { color:#e0a45c; font-weight:750; }
.fresh-receipt summary { cursor:pointer; }
.fresh-receipt[open] summary { margin-bottom:5px; }
.scanb { background:none; border:.5px solid rgba(214,154,92,.32); color:${ACCENT}; border-radius:999px;
         font:500 12px -apple-system,system-ui,sans-serif; padding:6px 12px; cursor:pointer; white-space:nowrap; }
.scanb:hover { background:rgba(214,154,92,.10); } .scanb:disabled { opacity:.6; cursor:default; }
.findb { min-height:36px; padding:8px 12px; border:1px solid rgba(255,233,205,.12); border-radius:10px; background:${ACCENT}; color:${INK}; font:700 12px -apple-system,system-ui,sans-serif; cursor:pointer; white-space:nowrap; }
.findb:hover { filter:brightness(1.06); } .findb:disabled { opacity:.52; cursor:default; }
.findb.secondary { border:1px solid var(--g-border); background:transparent; color:var(--g-accent-hover); }
.findb.secondary:hover { background:rgba(214,154,92,.10); filter:none; }
.foot .findb { margin-top:10px; }
.iconb { background:rgba(255,238,211,.025); border:1px solid rgba(214,154,92,.16); color:var(--g-muted); border-radius:9px;
         width:34px; height:34px; cursor:pointer; font-size:15px; line-height:1; flex:0 0 auto; }
.iconb:hover { background:#221c15; }
.iconb.more { width:auto; padding:0 10px; font:600 11px -apple-system,system-ui,sans-serif; }
.kback { position:absolute; inset:0; z-index:5; }
.kmenu { position:absolute; top:54px; right:12px; z-index:6; background:#241e17; border:1px solid rgba(214,154,92,.3);
         border-radius:12px; padding:5px; display:flex; flex-direction:column; gap:2px; min-width:176px; max-height:min(calc(100vh - 160px),calc(100% - 68px)); overflow-y:auto; overscroll-behavior:contain; box-shadow:0 14px 36px rgba(0,0,0,.55); }
.klabel { padding:10px 10px 4px; color:var(--g-subtle); font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:.5px; }
.kitem { background:none; border:0; color:#f3ead9; text-align:left; font:500 12.5px -apple-system,system-ui,sans-serif;
         padding:9px 10px; min-height:34px; border-radius:7px; cursor:pointer; }
.kitem:hover { background:#2c241d; } .kitem:disabled { opacity:.5; cursor:default; }
.tabs { display:flex; gap:4px; padding:0 14px 8px; flex:0 0 auto; }
.reply-tools { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:4px 13px; flex:0 0 auto; }
.reply-tools-label { color:var(--g-subtle); font-size:11px; font-weight:600; }
.reply-tools-btn { min-height:32px; padding:5px 8px; border:1px solid transparent; border-radius:8px; background:transparent; color:var(--g-subtle); font:600 11px -apple-system,system-ui,sans-serif; cursor:pointer; }
.reply-tools-btn:hover { background:var(--g-raised); color:var(--g-text); }
.tab { flex:1; min-height:32px; border:1px solid transparent; border-radius:9px; background:none; color:var(--g-subtle);
       font:600 12px -apple-system,system-ui,sans-serif; padding:7px 4px; cursor:pointer; white-space:nowrap; }
.tab:hover { color:#cbb89c; } .tab.on { background:rgba(214,154,92,.13); border-color:rgba(214,154,92,.32); color:#e7b277; }
.modes { display:flex; gap:3px; min-height:40px; box-sizing:border-box; margin:0 12px 4px; padding:3px; border:1px solid rgba(214,154,92,.13); border-radius:11px; background:#0f0d0a; flex:0 0 auto; }
.mode { flex:1; min-height:32px; border:1px solid transparent; border-radius:8px; background:none; color:var(--g-subtle); font:600 12px -apple-system,system-ui,sans-serif; padding:7px 4px; cursor:pointer; }
.mode:hover { color:#cbb89c; }
.mode.on { background:#30251b; border-color:rgba(214,154,92,.18); color:#f3d2ab; box-shadow:0 1px 3px rgba(0,0,0,.2); }
.mode-count { display:inline-flex; align-items:center; justify-content:center; min-width:16px; height:16px; margin-left:5px; padding:0 4px; box-sizing:border-box; border-radius:999px; background:rgba(214,154,92,.14); font-size:10px; line-height:1; }
.day-goals { flex:0 0 auto; padding:10px 14px 11px; border-bottom:1px solid rgba(214,154,92,.08); background:linear-gradient(180deg,rgba(30,24,18,.62),rgba(20,17,13,.38)); }
.dg-head { display:flex; align-items:center; gap:7px; margin-bottom:8px; }
.dg-title { color:var(--g-muted); font-size:10px; font-weight:800; letter-spacing:.65px; text-transform:uppercase; }
.dg-summary { color:var(--g-subtle); font-size:10px; }
.dg-edit { margin-left:auto; border:0; background:none; color:var(--g-subtle); font:600 10px -apple-system,system-ui,sans-serif; cursor:pointer; padding:2px 3px; }
.dg-edit:hover { color:var(--g-text); }
.dg-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:7px; }
.dg-item { min-width:0; padding:8px 9px; border:1px solid rgba(214,154,92,.13); border-radius:10px; background:#17130f; color:inherit; cursor:pointer; text-align:left; }
.dg-item:hover { border-color:rgba(214,154,92,.3); background:#1d1812; }
.dg-item.done { border-color:rgba(111,207,127,.22); background:rgba(111,207,127,.055); }
.dg-item.primary { grid-column:1/-1; padding:11px 12px 10px; border-color:rgba(214,154,92,.32); background:linear-gradient(135deg,rgba(214,154,92,.12),#17130f 62%); }
.dg-top { display:flex; align-items:baseline; justify-content:space-between; gap:5px; }
.dg-label { min-width:0; color:var(--g-muted); font-size:10.5px; font-weight:650; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.dg-count { color:var(--g-text); font-size:11px; font-weight:750; white-space:nowrap; }
.dg-item.primary .dg-label { color:#e7b277; font-size:12px; font-weight:780; }
.dg-item.primary .dg-count { font-size:14px; }
.dg-helper { display:block; margin-top:3px; color:var(--g-subtle); font-size:10.5px; line-height:1.3; }
.dg-item.done .dg-count { color:#7fcf8d; }
.dg-track { display:block; height:4px; margin-top:7px; border-radius:999px; overflow:hidden; background:#30271e; }
.dg-item.primary .dg-track { height:7px; margin-top:9px; background:#382c21; }
.dg-fill { display:block; height:100%; border-radius:999px; background:${ACCENT}; }
.dg-item.done .dg-fill { background:#6fcf7f; }
.growth { flex:1 1 auto; min-height:0; overflow:auto; padding:12px 14px 18px; display:flex; flex-direction:column; gap:10px; }
.gx-hero,.gx-card { border:1px solid var(--g-border); border-radius:13px; background:var(--g-surface); padding:13px; }
.gx-hero { background:linear-gradient(145deg,rgba(214,154,92,.13),rgba(34,28,21,.76)); border-color:rgba(214,154,92,.3); }
.gx-kicker { color:${ACCENT}; font-size:10px; font-weight:750; letter-spacing:.08em; text-transform:uppercase; }
.gx-title { color:var(--g-text); font-size:16px; font-weight:720; line-height:1.25; margin-top:3px; }
.gx-copy { color:var(--g-muted); font-size:12px; line-height:1.45; margin-top:5px; }
.gx-metrics { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:7px; margin-top:11px; }
.gx-metric { border:1px solid rgba(214,154,92,.14); border-radius:9px; background:rgba(20,17,13,.45); padding:8px; min-width:0; }
.gx-metric b { display:block; color:var(--g-text); font-size:17px; font-weight:680; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.gx-metric span { display:block; color:var(--g-subtle); font-size:10px; margin-top:1px; }
.gx-head { display:flex; align-items:flex-start; justify-content:space-between; gap:10px; }
.gx-head h3 { margin:0; color:var(--g-text); font-size:13.5px; }
.gx-day { flex:none; color:var(--g-subtle); font-size:10.5px; }
.gx-hyp { color:#cbb89c; font-size:12px; line-height:1.45; margin-top:6px; }
.gx-play { display:grid; gap:6px; margin-top:10px; }
.gx-play div { color:var(--g-muted); font-size:11.5px; line-height:1.4; padding-left:14px; position:relative; }
.gx-play div:before { content:'◆'; position:absolute; left:0; color:${ACCENT}; font-size:8px; top:3px; }
.gx-read { margin-top:10px; border-top:1px solid rgba(214,154,92,.12); padding-top:9px; }
.gx-read b { color:var(--g-text); font-size:12px; }
.gx-read div { color:var(--g-muted); font-size:11px; margin-top:3px; }
.gx-actions { display:flex; gap:7px; align-items:center; margin-top:11px; }
.gx-select { flex:1; min-width:0; background:#1a1510; color:var(--g-text); border:1px solid var(--g-border); border-radius:9px; padding:8px 9px; font:600 11.5px -apple-system,system-ui,sans-serif; }
.gx-btn { border:0; border-radius:9px; background:${ACCENT}; color:${INK}; font:700 11.5px -apple-system,system-ui,sans-serif; padding:9px 12px; cursor:pointer; white-space:nowrap; }
.gx-btn.secondary { border:1px solid var(--g-border); background:none; color:var(--g-muted); }
.gx-btn:disabled { opacity:.46; cursor:default; }
.gx-find { color:var(--g-muted); font-size:11.5px; line-height:1.45; margin-top:7px; }
.gx-find.good { color:#7fcf8d; } .gx-find.act { color:#dca26a; }
.gx-history { display:flex; flex-direction:column; gap:6px; margin-top:8px; }
.gx-hrow { color:var(--g-muted); font-size:11px; padding-top:7px; border-top:1px solid rgba(214,154,92,.09); }
.gx-hmain { display:flex; justify-content:space-between; gap:8px; }
.gx-hmeta { color:var(--g-subtle); font-size:10px; line-height:1.35; margin-top:3px; }
.gx-hrow b { color:#cbb89c; font-weight:600; }
.comments { flex:1 1 auto; min-height:0; overflow:hidden; display:flex; flex-direction:column; }
.comments-intro { margin:12px 14px 8px; padding:12px 13px; border:1px solid rgba(111,207,127,.22); border-radius:12px; background:linear-gradient(145deg,rgba(111,207,127,.08),rgba(34,28,21,.55)); flex:0 0 auto; }
.comments-title { color:var(--g-text); font-size:14px; font-weight:700; }
.comments-copy { color:var(--g-muted); font-size:11.5px; line-height:1.45; margin-top:4px; }
.comments .rel-body { flex:1 1 auto; max-height:none; border-top:0; border-bottom:0; overflow-y:auto; }
.comments .ins-body { padding-top:2px; }
.comments-empty { margin:6px 14px 14px; padding:18px 14px; border:1px dashed var(--g-border); border-radius:11px; color:var(--g-muted); font-size:12px; line-height:1.5; text-align:center; }
.comments-empty .gx-btn { margin-top:11px; }
.ideas { flex:1 1 auto; min-height:0; display:flex; flex-direction:column; }
.idea-compose { margin:2px 14px 12px; padding:14px; border:1px solid rgba(214,154,92,.3); border-radius:13px; background:linear-gradient(145deg,rgba(214,154,92,.11),rgba(34,28,21,.72)); flex:0 0 auto; }
.idea-compose-top { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; }
.idea-compose-title { color:var(--g-text); font-size:15px; font-weight:700; letter-spacing:-.1px; }
.idea-compose-sub { color:var(--g-muted); font-size:11.5px; margin-top:2px; }
.idea-rough { width:100%; min-height:74px; box-sizing:border-box; margin-top:11px; padding:10px 11px; resize:vertical; border:1px solid var(--g-border); border-radius:10px; background:var(--g-bg); color:var(--g-text); font:13px/1.5 -apple-system,system-ui,sans-serif; }
.idea-rough::placeholder { color:var(--g-subtle); }
.idea-rough:focus { border-color:var(--g-focus); outline:none; box-shadow:0 0 0 2px rgba(232,154,60,.16); }
.idea-compose-actions { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-top:8px; }
.idea-rough-count { color:var(--g-subtle); font-size:11px; }
.idea-polish { min-height:36px; padding:8px 13px; border:0; border-radius:9px; background:var(--g-accent); color:#1a1206; font:700 12px -apple-system,system-ui,sans-serif; cursor:pointer; }
.idea-polish:hover { background:var(--g-accent-hover); }
.idea-polish:disabled { opacity:.5; cursor:default; }
.idea-compose-error { margin-top:8px; color:#e8a08c; font-size:11.5px; line-height:1.4; }
.idea-compose-status { margin-top:8px; color:var(--g-accent-hover); font-size:11.5px; line-height:1.4; }
.idea-seeds { padding:0 14px 10px; max-height:260px; overflow:auto; flex:0 1 auto; }
.idea-seeds > .idea-section-title { margin:0 0 7px; }
.ideahead { padding:0 10px 7px; flex:0 0 auto; }
.idea-section-title { color:var(--g-text); font-size:13px; font-weight:700; }
.idea-head-actions { display:flex; align-items:center; gap:6px; flex-wrap:wrap; justify-content:flex-end; }
.idea-clear { min-height:32px; padding:5px 9px; border:1px solid var(--g-border); border-radius:8px; background:transparent; color:var(--g-subtle); font:600 11px -apple-system,system-ui,sans-serif; cursor:pointer; }
.idea-clear:hover { color:var(--g-text); background:var(--g-raised); }
.idea-clear.armed { border-color:var(--g-danger); background:rgba(214,96,74,.1); color:#e8a08c; }
.idea-clear:not(:disabled):where(:focus-visible) { border-color:var(--g-danger); }
.idea-clear:disabled { opacity:.4; cursor:default; }
.idea-niche-note { margin-top:8px; padding:8px 10px; border-radius:9px; background:rgba(214,154,92,.07); color:var(--g-muted); font-size:11px; line-height:1.4; }
.ideasub { font-size:10.5px; color:var(--g-subtle); margin-top:6px; line-height:1.4; }
.idea { position:relative; display:flex; align-items:stretch; background:#1b150f; border:1px solid rgba(214,154,92,.16); border-radius:12px; padding:0; margin-bottom:9px; cursor:pointer; overflow:hidden; transition:background .12s, border-color .12s; }
.idea:hover { background:#201a12; border-color:rgba(214,154,92,.28); }
.idea.open { cursor:default; background:#1d1710; border-color:rgba(214,154,92,.34); flex-wrap:wrap; }
.idea.open .idea-main { display:none; }
.idea.open .idea-rowact { margin-left:auto; padding:8px 11px 4px; }
.idea.dimmed { opacity:.5; pointer-events:none; }
.idea-pip { flex:0 0 4px; align-self:stretch; background:rgba(214,154,92,.18); }
.idea.kept { border-color:rgba(214,154,92,.42); }
.idea.remind-due { border-color:rgba(232,154,60,.5); box-shadow:0 0 0 1px rgba(232,154,60,.22); }
.idea-remind-chip { color:var(--g-warning); font-weight:700; }
.idea-remind-chip.overdue { color:var(--g-danger); }
.idea-remind { display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin-top:2px; }
.idea-remind-note { flex-basis:100%; font-size:10px; color:var(--g-subtle); line-height:1.4; }
.idea-remind-dt { background:#221c15; border:1px solid rgba(214,154,92,.25); color:#cbb89c; border-radius:8px; font:600 11px -apple-system,system-ui,sans-serif; padding:4px 6px; color-scheme:dark; }
.idea-main { flex:1; min-width:0; display:flex; flex-direction:column; justify-content:center; gap:7px; padding:13px 8px 13px 13px; }
.idea-hook { font:600 13px -apple-system,system-ui,sans-serif; color:#f3ead9; line-height:1.45; white-space:pre-wrap; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; }
.idea.open .idea-hook { display:none; }
.idea-meta { font-size:11px; color:var(--g-subtle); line-height:1.35; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.idea-meta b { font-weight:700; }
.idea-summary { font-size:11px; color:var(--g-subtle); margin-top:6px; } .idea-summary b { font-weight:700; }
.idea-improve { border:.5px solid rgba(232,154,60,.4); background:rgba(232,154,60,.14); color:#e89a3c; border-radius:9px; padding:8px 12px; font:600 12px inherit; cursor:pointer; }
.idea-improve:hover { background:rgba(232,154,60,.22); } .idea-improve:disabled { opacity:.6; cursor:default; }
.idea.open .idea-meta { display:none; }
.idea-rowact { flex:0 0 auto; display:flex; align-items:center; padding:0 11px 0 3px; }
.idea-edit { min-width:48px; min-height:32px; border:1px solid var(--g-border); border-radius:8px; background:transparent; color:var(--g-accent-hover); font:600 11px -apple-system,system-ui,sans-serif; cursor:pointer; }
.idea-edit:hover { background:var(--g-raised); color:var(--g-text); }
.idea-quickopen { border:0; background:none; color:${ACCENT}; font-size:15px; line-height:1; width:30px; height:30px; border-radius:8px; cursor:pointer; }
.idea-quickopen:hover { background:rgba(214,154,92,.14); }
.idea.open .idea-quickopen { display:none; }
.idea-chev { color:var(--g-subtle); font-size:11px; width:14px; text-align:center; transition:transform .15s; }
.idea.open .idea-chev { transform:rotate(90deg); }
.idea-body { flex-basis:100%; order:99; display:none; padding:3px 14px 14px; }
.idea.open .idea-body { display:block; }
.idea-draft-label { display:block; margin-bottom:6px; color:var(--g-muted); font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:.45px; }
.idea-ta { width:100%; box-sizing:border-box; margin:0 0 2px; background:var(--g-bg); color:#f3ead9; border:1px solid var(--g-border); border-radius:10px; padding:10px 11px; font:inherit; font-size:14px; line-height:1.55; resize:none; white-space:pre-wrap; min-height:72px; }
.idea-ta:focus { outline:none; border-color:var(--g-focus); box-shadow:0 0 0 2px rgba(232,154,60,.13); }
.idea-quality { margin-top:8px; color:var(--g-muted); font-size:11.5px; line-height:1.4; }
.idea-why-toggle { display:block; width:100%; margin-top:11px; padding:7px 0; border:0; border-top:1px solid rgba(214,154,92,.12); background:transparent; color:var(--g-subtle); text-align:left; font:600 11px -apple-system,system-ui,sans-serif; cursor:pointer; }
.idea-why-toggle:hover { color:var(--g-text); }
.idea-details { padding:1px 0 4px; }
.idea-detail-meta { margin-top:7px; color:var(--g-subtle); font-size:11px; line-height:1.4; }
.idea-outcome { margin-top:9px; padding:9px 10px; border:1px solid rgba(111,207,127,.2); border-radius:9px; background:rgba(111,207,127,.06); color:#b8c7ad; font-size:11px; line-height:1.45; }
.idea-outcome a { color:#8bd397; text-decoration:none; font-weight:650; }
.idea-outcome a:hover { text-decoration:underline; }
.idea-why { font-size:12px; color:#b6a892; margin-top:10px; line-height:1.5; }
.idea-src { font-size:11px; color:var(--g-subtle); margin-top:9px; }
.idea-srctog { display:block; width:100%; padding:4px 0; border:0; background:none; text-align:left; font:inherit; color:inherit; cursor:pointer; }
.idea-srctog:hover { color:#cbb89c; }
.idea-quote { margin-top:7px; border-left:2px solid rgba(214,154,92,.3); padding:2px 0 2px 9px; }
.idea-qtext { font-size:11.5px; color:#b6a892; line-height:1.4; display:-webkit-box; -webkit-line-clamp:4; -webkit-box-orient:vertical; overflow:hidden; white-space:pre-wrap; }
.idea-qfoot { display:flex; justify-content:space-between; align-items:center; margin-top:6px; font-size:10.5px; color:var(--g-subtle); }
.idea-qlink { color:${ACCENT}; text-decoration:none; }
.idea-actions { display:flex; gap:7px; align-items:center; flex-wrap:wrap; margin-top:12px; padding-top:11px; border-top:1px solid rgba(214,154,92,.12); }
.idea-quiet-actions { display:flex; align-items:center; gap:2px; margin-left:auto; }
.idea-open { border:0; border-radius:9px; padding:8px 14px; font:600 12px inherit; cursor:pointer; background:${ACCENT}; color:${INK}; }
.idea-open:hover { filter:brightness(1.06); }
.idea-copy { border:.5px solid rgba(214,154,92,.28); background:none; color:#cbb89c; border-radius:9px; padding:8px 12px; font:600 12px inherit; cursor:pointer; }
.idea-copy:hover { background:rgba(214,154,92,.1); color:#f3ead9; }
.idea-pin { border:0; background:none; color:var(--g-subtle); border-radius:8px; padding:6px 8px; cursor:pointer; font-size:11px; }
.idea-pin + .idea-pin { margin-left:0; }
.idea-pin.on { background:rgba(214,154,92,.14); border-color:transparent; color:${ACCENT}; }
.idea-pin:hover { background:var(--g-raised); color:var(--g-text); }
.idea-delete:hover { color:#e8a08c; }
.idea-trend { font-size:10.5px; color:var(--g-subtle); margin-top:6px; }
.idea-trend b { color:#cbb89c; }
.idea-streak { font:600 11.5px -apple-system,system-ui,sans-serif; color:#cbb89c; margin:0; }
.idea-streak b { color:${ACCENT}; }
.ideagate-t { font-weight:600; font-size:13.5px; color:#cbb89c; }
.idea.busy .idea-ta { opacity:.5; }
.idea.shipped { opacity:.85; }
.idea.shipped .idea-hook { color:#b6a892; }
.idea-steer { display:flex; flex-wrap:wrap; align-items:center; gap:5px; margin-top:10px; }
.idea-chip { border:1px solid rgba(214,154,92,.25); background:#221c15; color:#cbb89c; border-radius:8px; font:600 11px -apple-system,system-ui,sans-serif; padding:5px 9px; cursor:pointer; }
.idea-chip:hover { background:rgba(214,154,92,.13); color:#f3ead9; }
.idea-undo { color:var(--g-subtle); }
.idea-steerin { flex:1; min-width:90px; background:#1a1510; color:#f3ead9; border:1px solid rgba(214,154,92,.2); border-radius:8px; padding:6px 9px; font:inherit; font-size:11px; }
.idea-steerin:focus { outline:none; border-color:${ACCENT}; }
.idea-steerbusy { font-size:11px; color:#cbb89c; padding:4px 0; }
.idea-shiptog { font-size:11px; color:var(--g-subtle); cursor:pointer; padding:6px 2px 10px; }
.idea-shiptog:hover { color:#cbb89c; }
.idea-load { display:flex; align-items:center; justify-content:center; height:96px; }
.idea-loadcap { text-align:center; font-size:11.5px; color:#a89a85; line-height:1.4; padding:2px 18px 10px; }
.ideahead-top { display:flex; align-items:center; justify-content:space-between; gap:10px; }
.idea-gate { text-align:center; padding:24px 16px; margin:2px 0; border:.5px dashed rgba(214,154,92,.24); border-radius:12px; background:#1b150f; }
.idea-err { text-align:center; padding:20px 18px; margin:4px 0; border-radius:12px; background:rgba(214,96,74,.08); border:.5px solid rgba(214,96,74,.28); }
.idea-err-t { color:#e8a08c; font:600 12.5px -apple-system,system-ui,sans-serif; margin-bottom:10px; }
.idea-err .scanb { display:inline-flex; margin:0 auto; }
.idea-empty { text-align:center; padding:26px 18px; color:var(--g-subtle); font-size:12.5px; line-height:1.5; }
.idea-list { padding:0 14px 10px; }
.idea-list .idea-err { text-align:left; padding:11px 12px; margin:0 0 9px; }
.idea-list .idea-err-t { margin:0 0 8px; line-height:1.4; }
.idea-list .idea-empty { margin:0; padding:28px 16px; border:1px dashed rgba(214,154,92,.2); border-radius:12px; color:var(--g-muted); background:rgba(214,154,92,.035); }
.tg-add { display:flex; gap:6px; margin-top:9px; }
.tg-add .idea-steerin { flex:1; }
.tg-card { background:#1b150f; border:.5px solid rgba(214,154,92,.16); border-radius:12px; padding:11px 12px; margin-bottom:7px; }
.tg-top { display:flex; align-items:center; gap:9px; }
.tg-x { margin-left:auto; background:none; border:0; color:var(--g-subtle); font-size:17px; line-height:1; cursor:pointer; padding:2px 4px; flex:0 0 auto; }
.tg-x:hover { color:#e0a45c; }
.tg-stand { font-size:11px; margin-top:8px; line-height:1.4; }
.tg-good { color:#6fcf7f; }
.tg-muted { color:var(--g-subtle); }
.tg-find { margin-top:10px; background:none; border:.5px solid rgba(214,154,92,.3); color:#e7b277; border-radius:9px; padding:7px 12px; font:600 12px inherit; cursor:pointer; }
.tg-find:hover { background:rgba(214,154,92,.1); } .tg-find:disabled { opacity:.55; cursor:default; }
.tg-post { margin-top:10px; font-size:13px; color:#cbb89c; line-height:1.45; background:#221c15; border-radius:9px; padding:9px 10px; white-space:pre-wrap; max-height:120px; overflow:auto; }
.tg-fresh { font-size:10.5px; color:var(--g-subtle); margin-top:6px; }
.tg-live { color:#6fcf7f; font-weight:600; }
.tg-warn { font-size:10.5px; color:#e89a3c; margin-top:7px; line-height:1.4; }
.tg-foot { font-size:9.5px; color:#a89a85; margin-top:8px; line-height:1.4; }
.tg-sughead { font:600 11.5px -apple-system,system-ui,sans-serif; color:#cbb89c; margin:2px 0; }
.tg-sug { display:flex; align-items:center; gap:9px; padding:7px 0; border-bottom:.5px solid rgba(214,154,92,.08); }
.tg-radar-head { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:9px 10px; margin:2px 0 3px; border:1px solid rgba(214,154,92,.24); border-radius:11px; background:linear-gradient(135deg,rgba(214,154,92,.1),rgba(27,21,15,.72)); }
.tg-radar-head > div { min-width:0; }
.tg-radar-head .tg-foot { margin-top:2px; }
.tg-radar-row { padding-left:4px; padding-right:4px; }
.tg-track { padding:5px 10px; font-size:11px; flex:0 0 auto; }
.tg-hh { margin-top:8px; }
.dm-from-target { margin-left:7px; color:#bda98d; }
.dm-head { padding-bottom:12px; }
.dm-stats { display:flex; align-items:center; flex-wrap:wrap; gap:6px; margin-top:10px; }
.dm-stat,.dm-pace,.dm-warm { display:inline-flex; align-items:center; min-height:24px; box-sizing:border-box; padding:3px 8px; border-radius:999px; border:1px solid rgba(214,154,92,.18); background:#221c15; color:#b6a892; font:650 10.5px -apple-system,system-ui,sans-serif; }
.dm-stat.hot { border-color:rgba(232,154,60,.42); color:#e7b277; background:rgba(232,154,60,.1); }
.dm-pace { margin-left:auto; color:var(--g-subtle); }
.dm-pace.caution { color:#e89a3c; } .dm-pace.pause { color:#e88c77; }
.dm-next { display:flex; align-items:center; gap:10px; margin-top:10px; padding:10px 11px; border:1px solid rgba(111,207,127,.24); border-radius:11px; background:linear-gradient(135deg,rgba(111,207,127,.09),rgba(34,28,21,.72)); }
.dm-next-mark { flex:0 0 auto; color:#79d68a; font:750 9px -apple-system,system-ui,sans-serif; letter-spacing:.65px; }
.dm-next-copy { flex:1; min-width:0; }
.dm-next-label { color:#f3ead9; font-size:12px; font-weight:700; }
.dm-next-why { margin-top:2px; color:#b6a892; font-size:10.5px; line-height:1.35; }
.dm-next-act { flex:0 0 auto; padding:7px 11px; }
.dm-outcomes { margin-top:8px; color:#a89a82; font-size:10.5px; line-height:1.4; }
.dm-outcomes b { color:#cbb89c; }
.dm-learning { display:block; margin-top:2px; color:var(--g-subtle); }
.dm-people-learning { color:#a89a82; }
.dm-add { display:grid; grid-template-columns:minmax(90px,.55fr) minmax(180px,1.45fr) auto; gap:7px; margin-top:10px; }
.dm-add .idea-steerin { min-height:34px; box-sizing:border-box; }
.dm-message { margin-top:7px; color:#e7b277; font-size:11px; }
.dm-list { padding:0 14px 14px; }
.dm-suggestions { margin:2px 0 12px; padding:11px 12px; border:1px solid rgba(214,154,92,.15); border-radius:12px; background:rgba(214,154,92,.035); }
.dm-section-title { color:#f3ead9; font-size:12.5px; font-weight:700; }
.dm-section-sub { color:var(--g-subtle); font-size:10.5px; margin:2px 0 6px; }
.dm-suggestion { display:flex; align-items:center; gap:9px; min-height:42px; border-top:1px solid rgba(214,154,92,.08); }
.dm-suggestion-main { flex:1; min-width:0; }
.dm-warm { min-height:21px; padding:2px 7px; }
.dm-warm.warm { color:#6fcf7f; border-color:rgba(111,207,127,.25); background:rgba(111,207,127,.07); }
.dm-warm.research { color:#a89a82; }
.dm-plan { padding:5px 9px; flex:0 0 auto; }
.dm-empty { border:1px dashed rgba(214,154,92,.2); border-radius:12px; background:rgba(214,154,92,.025); }
.dm-card { margin:0 0 8px; padding:11px 12px; border:1px solid rgba(214,154,92,.16); border-radius:13px; background:#1b150f; }
.dm-card.due { border-color:rgba(232,154,60,.38); box-shadow:inset 3px 0 0 rgba(232,154,60,.72); }
.dm-card-top { display:flex; align-items:center; gap:9px; }
.dm-ident { flex:1; min-width:0; }
.dm-stage { flex:0 0 auto; border-radius:999px; padding:3px 8px; background:#221c15; color:#a89a82; font-size:10.5px; font-weight:700; }
.dm-stage.ready,.dm-stage.active { background:rgba(111,207,127,.08); color:#79d68a; }
.dm-stage.waiting { background:rgba(232,154,60,.08); color:#e7b277; }
.dm-stage.won { background:rgba(111,207,127,.14); color:#8bd397; }
.dm-stage.closed { opacity:.7; }
.dm-toggle { width:30px; height:30px; border:0; border-radius:8px; background:transparent; color:var(--g-subtle); cursor:pointer; }
.dm-toggle:hover { background:#221c15; color:#f3ead9; }
.dm-evidence { margin-top:8px; color:#b6a892; font-size:11.5px; line-height:1.42; display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden; white-space:pre-wrap; }
.dm-card.open .dm-evidence { -webkit-line-clamp:4; }
.dm-candidate-signal { margin-top:7px; padding:6px 8px; border-radius:8px; background:rgba(111,207,127,.06); color:#8bd397; font-size:10.5px; line-height:1.35; }
.dm-controls { display:flex; gap:7px; margin-top:11px; }
.dm-select { flex:0 1 150px; min-width:0; height:34px; box-sizing:border-box; border:1px solid rgba(214,154,92,.22); border-radius:9px; padding:0 9px; background:#221c15; color:#f3ead9; font:600 11.5px -apple-system,system-ui,sans-serif; }
.dm-product { flex:1 1 220px; }
.dm-goal { width:100%; box-sizing:border-box; margin-top:8px; padding:9px 10px; resize:vertical; border:1px solid rgba(214,154,92,.2); border-radius:9px; background:#14110d; color:#f3ead9; font:12px/1.45 -apple-system,system-ui,sans-serif; }
.dm-goal:focus,.dm-select:focus { outline:none; border-color:#e89a3c; box-shadow:0 0 0 2px rgba(232,154,60,.12); }
.dm-context,.dm-timeline { margin-top:10px; padding:9px 10px; border-radius:10px; background:#221c15; }
.dm-mini-title { margin-bottom:5px; color:#cbb89c; font-size:10.5px; font-weight:700; text-transform:uppercase; letter-spacing:.35px; }
.dm-context-row { display:flex; align-items:flex-start; gap:8px; padding:5px 0; border-top:1px solid rgba(214,154,92,.08); }
.dm-context-copy { flex:1; min-width:0; color:#b6a892; font-size:11px; line-height:1.4; white-space:pre-wrap; }
.dm-remove { flex:0 0 auto; border:0; background:none; color:var(--g-subtle); cursor:pointer; font-size:16px; }
.dm-remove:hover { color:#e8a08c; }
.dm-draft { margin-top:10px; resize:vertical; }
.dm-warning { margin-top:7px; color:#e89a3c; font-size:11px; line-height:1.4; }
.dm-actions { display:flex; align-items:center; flex-wrap:wrap; gap:7px; margin-top:9px; }
.dm-actions.compact { margin-top:6px; }
.dm-secondary { display:flex; align-items:center; flex-wrap:wrap; gap:2px; margin-top:8px; padding-top:7px; border-top:1px solid rgba(214,154,92,.09); }
.dm-secondary .idea-pin:last-child { margin-left:auto; }
.dm-capture { margin-top:9px; }
.dm-touch { display:flex; align-items:flex-start; gap:8px; padding:4px 0; color:#b6a892; font-size:11px; line-height:1.4; border-top:1px solid rgba(214,154,92,.07); white-space:pre-wrap; }
.dm-touch > span { flex:1; min-width:0; }
.dm-touch.inbound { color:#c9b99f; }
.dm-disclosure,.dm-footer { color:var(--g-subtle); font-size:10.5px; line-height:1.45; }
.dm-disclosure { margin-top:9px; }
.dm-footer { padding:12px 4px 2px; text-align:center; }
.df { margin:0 14px 8px; background:#221c15; border:.5px solid rgba(214,154,92,.18); border-radius:10px;
      color:#f3ead9; font:inherit; font-size:12.5px; padding:9px 12px; outline:none; flex:0 0 auto; }
.dl { flex:1 1 auto; min-height:96px; overflow-y:auto; overflow-x:hidden; padding:0 8px 8px; overscroll-behavior:contain; scroll-padding:8px; } /* basis auto: shows its content, grows into leftover, and shrinks+scrolls (with an open .rel-body) when the dock is full */
.it { display:flex; flex-direction:column; padding:6px 10px; border-top:.5px solid rgba(214,154,92,.07); }
.reply-card { border:1px solid rgba(214,154,92,.09); border-radius:12px; background:#1b1611; margin-bottom:5px; transition:background .14s ease,border-color .14s ease,box-shadow .14s ease; }
.reply-card:hover { background:#211b14; border-color:rgba(214,154,92,.21); }
.reply-card.open { background:#211a13; border-color:rgba(214,154,92,.32); box-shadow:0 3px 12px rgba(0,0,0,.16); }
.reply-card.fresh-hero { margin-bottom:7px; border-color:rgba(214,154,92,.36); background:linear-gradient(145deg,rgba(214,154,92,.12),rgba(27,23,18,.82) 62%); box-shadow:0 10px 28px rgba(0,0,0,.22); }
.reply-card.inbound-own-post { margin-bottom:5px; border-color:rgba(111,207,127,.34); background:linear-gradient(145deg,rgba(111,207,127,.085),rgba(27,23,18,.72) 68%); box-shadow:inset 3px 0 0 rgba(111,207,127,.72); }
.reply-inbound-banner { display:flex; align-items:center; justify-content:space-between; gap:10px; margin:7px 10px 0; padding:7px 9px; border:1px solid rgba(111,207,127,.25); border-radius:9px; background:rgba(111,207,127,.09); }
.reply-inbound-kicker { color:#9be5aa; font-size:10.5px; font-weight:850; letter-spacing:.35px; text-transform:uppercase; }
.reply-inbound-explain { color:#b9cfb9; font-size:10px; line-height:1.3; text-align:right; }
.fresh-hero-head { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:9px 10px 0; }
.fresh-hero-title { color:#f0b56f; font-size:11.5px; font-weight:800; letter-spacing:.01em; }
.fresh-hero-sub { margin-top:2px; color:#b6a892; font-size:10px; line-height:1.35; }
.fresh-hero-band { flex:0 0 auto; padding:4px 7px; border-radius:999px; background:rgba(214,154,92,.18); color:#efbd80; font-size:9.5px; font-weight:750; text-transform:capitalize; white-space:nowrap; }
.reply-summary { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; gap:10px; padding:9px 10px; }
.reply-toggle { min-width:0; display:flex; align-items:flex-start; gap:9px; border-radius:9px; cursor:pointer; }
.reply-toggle .av { width:34px; height:34px; }
.reply-toggle:focus-visible,.reply-disclose:focus-visible,.reply-draft-quick:focus-visible { outline:2px solid ${ACCENT}; outline-offset:2px; }
.reply-copy { min-width:0; flex:1; }
.reply-id { display:flex; align-items:center; min-width:0; gap:5px; }
.reply-id .nm { min-width:0; flex-wrap:wrap; gap:3px 5px; font-size:13px; }
.reply-id .fc { font-size:11px; color:var(--g-subtle); }
.reply-compact-meta { display:flex; align-items:center; flex-wrap:wrap; min-width:0; gap:4px 6px; margin-top:5px; color:var(--g-subtle); font-size:11px; line-height:1.4; }
.reply-lane { min-width:0; max-width:180px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--g-muted); font-weight:500; }
.reply-strength { flex:0 0 auto; padding:1px 6px; border-radius:999px; font-size:10px; font-weight:750; line-height:1.5; white-space:nowrap; }
.reply-repeat { flex:0 0 auto; padding:1px 6px; border-radius:999px; color:#f0b66f; background:rgba(232,154,60,.13); font-size:9.5px; font-weight:700; max-width:100%; box-sizing:border-box; white-space:normal; }
.reply-age { flex:0 0 auto; }
.reply-compact-text { min-width:0; margin-top:6px; color:#d4c7b4; font-size:12px; line-height:1.5; white-space:normal; overflow:hidden; overflow-wrap:anywhere; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; }
.reply-summary-actions { display:flex; flex-direction:column; align-items:center; gap:3px; }
.reply-draft-quick { min-height:34px; padding:0 10px; border:0; border-radius:9px; background:${ACCENT}; color:${INK}; cursor:pointer; font:700 11.5px -apple-system,system-ui,sans-serif; white-space:nowrap; }
.reply-draft-quick:hover { filter:brightness(1.06); }
.reply-disclose { display:inline-flex; align-items:center; justify-content:center; width:34px; height:30px; border:0; border-radius:8px; background:transparent; color:var(--g-subtle); cursor:pointer; font-size:13px; }
.reply-disclose:hover { background:#282018; color:#f3ead9; }
.reply-detail { margin:0 10px 10px 53px; padding-top:10px; border-top:1px solid rgba(214,154,92,.10); }
.reply-post { color:#d8c9b2; font-size:12px; line-height:1.45; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; }
.reply-repeat-warning { margin-top:9px; padding:8px 10px; border-radius:9px; color:#f0b66f; background:rgba(232,154,60,.11); border:1px solid rgba(232,154,60,.28); font-size:11.5px; line-height:1.4; }
.reply-why-card { margin-top:9px; padding:9px 10px; border-radius:10px; background:#221c15; border:1px solid rgba(214,154,92,.11); }
.reply-section-label { color:${ACCENT}; font-size:9.5px; font-weight:800; letter-spacing:.7px; text-transform:uppercase; }
.reply-why-line { display:flex; align-items:flex-start; gap:7px; margin-top:5px; color:#d8c9b2; font-size:11.5px; line-height:1.4; }
.reply-why-dot { flex:0 0 auto; color:${ACCENT}; }
.reply-signal-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:6px; margin-top:9px; }
.reply-signal { padding:7px 8px; border-radius:9px; background:#17130f; border:1px solid rgba(214,154,92,.10); }
.reply-signal-top { display:flex; justify-content:space-between; gap:4px; color:var(--g-subtle); font-size:9.5px; }
.reply-signal-top b { color:#d8c9b2; font-size:10.5px; }
.reply-signal-track { height:3px; margin-top:6px; overflow:hidden; border-radius:999px; background:#30271e; }
.reply-signal-fill { display:block; height:100%; border-radius:999px; }
.reply-evidence { margin-top:7px; color:var(--g-subtle); font-size:10.5px; line-height:1.4; }
.reply-detail-actions { display:flex; align-items:center; flex-wrap:wrap; gap:4px; margin-top:9px; padding-top:8px; border-top:1px solid rgba(214,154,92,.08); }
.reply-action { min-height:30px; padding:5px 8px; border:0; border-radius:7px; background:transparent; color:#a99a83; cursor:pointer; font:600 11px -apple-system,system-ui,sans-serif; white-space:nowrap; }
.reply-action:hover { background:#282018; color:#f3ead9; }
.reply-action.remove { margin-left:auto; color:#9a806e; }
.top { display:flex; gap:12px; }
.botacts { display:flex; align-items:center; gap:3px; flex-wrap:wrap; margin-top:8px; padding-top:7px; border-top:.5px solid rgba(214,154,92,.08); }
.av { width:40px; height:40px; border-radius:50%; object-fit:cover; flex:0 0 auto; background:#221c15; }
.av.init { display:inline-flex; align-items:center; justify-content:center; font-size:16px; font-weight:600; color:#fff; }
.reply-avatar-state { position:relative; display:inline-flex; flex:0 0 auto; border-radius:50%; }
.reply-avatar-state.offpage::after { content:"↗"; position:absolute; right:-2px; bottom:0; display:flex; align-items:center; justify-content:center; width:14px; height:14px; box-sizing:border-box; border:1px solid #14110d; border-radius:50%; background:var(--g-accent); color:var(--g-bg); font:800 8px/1 -apple-system,system-ui,sans-serif; box-shadow:0 1px 4px rgba(0,0,0,.45); }
.bodywrap { flex:1; min-width:0; display:flex; gap:12px; }
.main { flex:1; min-width:0; }
.nm { display:flex; align-items:center; gap:6px; font-weight:600; font-size:14px; }
.nmt { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; min-width:0; flex:0 1 auto; }
.vf { flex:0 0 auto; display:inline-flex; align-items:center; justify-content:center; width:14px; height:14px;
      border-radius:50%; background:#1d9bf0; color:#fff; font-size:9px; }
.fc { flex:0 0 auto; color:#b6a892; font-weight:500; font-size:12px; white-space:nowrap; }
.ix { color:#b6a892; font-size:13px; line-height:1.4; margin:7px 0 6px; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; }
.why { color:${ACCENT}; font-size:12px; line-height:1.4; display:flex; gap:5px; }
.why .wst { flex:0 0 auto; } .why b { font-weight:600; }
.meta { display:flex; align-items:center; flex-wrap:wrap; gap:6px; margin-top:5px; font-size:11.5px; color:var(--g-subtle); }
.chip { font-size:10.5px; font-weight:600; padding:2px 9px; border-radius:999px; }
.srch { flex:0 0 auto; }
.pfav { width:14px; height:14px; border-radius:3px; flex:0 0 auto; vertical-align:-3px; }
.pini { display:inline-flex; align-items:center; justify-content:center; width:14px; height:14px; border-radius:50%;
        flex:0 0 auto; font-size:9px; font-weight:700; color:#fff; vertical-align:-3px; }
.rcol { flex:0 0 124px; display:flex; flex-direction:column; }
.rf { font-size:11px; color:var(--g-subtle); } .inf { cursor:default; }
.pct { font-size:17px; font-weight:650; line-height:1.15; margin-top:5px; }
.vd { font-size:11.5px; font-weight:500; margin-top:1px; }
.acts { margin-top:12px; }
.draftb { width:100%; background:${ACCENT}; color:${INK}; border:0; border-radius:9px;
          font:600 12.5px -apple-system,system-ui,sans-serif; padding:9px 8px; cursor:pointer; }
.draftb:hover { filter:brightness(1.06); }
.lk { background:none; border:0; color:var(--g-subtle); font:500 12px -apple-system,system-ui,sans-serif; padding:6px 9px; border-radius:7px; cursor:pointer; white-space:nowrap; }
.lk:hover { background:#221c15; color:#cbb89c; } .lk:disabled { opacity:.6; cursor:default; } .lk.skip { margin-left:auto; }
.foot { padding:13px 14px; text-align:center; border-top:.5px solid rgba(214,154,92,.10); flex:0 0 auto; }
.foot1 { font-size:12.5px; color:#b6a892; } .foot2 { font-size:11.5px; color:var(--g-subtle); margin-top:2px; }
.dhl { display:flex; align-items:center; gap:11px; min-width:0; flex:1 1 auto; }
.dhgoobi { display:inline-flex; align-items:center; justify-content:center; min-width:36px; min-height:36px; flex:0 0 auto; cursor:pointer; border-radius:10px; }
.dt { min-width:0; flex:1 1 auto; }
.gcv { display:block; image-rendering:pixelated; transform-origin:bottom center; }
.g-bob { animation:g-bob 1.7s ease-in-out infinite; }
.g-snooze { animation:g-snooze 3.8s ease-in-out infinite; }
.g-wobble { animation:g-wobble 1.6s ease-in-out infinite; }
.g-tada { animation:g-tada .9s ease-in-out infinite; }
.g-trick { animation:g-trick 1.05s ease-in-out infinite; }
.g-dance { animation:g-dance .9s ease-in-out infinite; }
.g-slide { animation:g-slide 1.7s ease-in-out infinite; }
.g-wave { animation:g-wave 1.1s ease-in-out infinite; }
.g-jump { animation:g-jump .8s ease-in-out infinite; }
.g-spin { animation:g-spin .9s ease-in-out infinite; }
.g-flip { animation:g-flip .85s ease-in-out infinite; }
.g-love { animation:g-love .85s ease-in-out infinite; }
@keyframes g-trick { 0%{transform:rotate(0) translateY(0) scale(1)} 18%{transform:rotate(-12deg) translateY(-34%) scale(1.06)} 60%{transform:rotate(360deg) translateY(0) scale(1.06)} 80%{transform:rotate(360deg) translateY(-12%) scale(1)} 100%{transform:rotate(360deg) translateY(0) scale(1)} }
@keyframes g-dance { 0%{transform:translateY(0) rotate(5deg) scale(1.05,.95)} 25%{transform:translateY(-14%) rotate(2deg) scale(.95,1.05)} 50%{transform:translateY(0) rotate(-5deg) scale(1.05,.95)} 75%{transform:translateY(-14%) rotate(-2deg) scale(.95,1.05)} 100%{transform:translateY(0) rotate(5deg) scale(1.05,.95)} }
@keyframes g-slide { 0%{transform:translateX(-46%) translateY(0)} 25%{transform:translateX(-46%) translateY(-9%)} 50%{transform:translateX(46%) translateY(0)} 75%{transform:translateX(46%) translateY(-9%)} 100%{transform:translateX(-46%) translateY(0)} }
@keyframes g-wave { 0%,100%{transform:rotate(0) translateY(0)} 15%{transform:rotate(-15deg) translateY(-6%)} 35%{transform:rotate(11deg)} 55%{transform:rotate(-11deg)} 75%{transform:rotate(8deg)} }
@keyframes g-jump { 0%{transform:translateY(0) scale(1,1)} 15%{transform:translateY(0) scale(1.1,.9)} 35%{transform:translateY(-45%) scale(.94,1.08)} 50%{transform:translateY(-50%) scale(1,1)} 65%{transform:translateY(0) scale(1.1,.9)} 85%,100%{transform:translateY(0) scale(1,1)} }
@keyframes g-spin { 0%{transform:rotate(0) scale(1)} 50%{transform:rotate(180deg) scale(1.08)} 100%{transform:rotate(360deg) scale(1)} }
@keyframes g-flip { 0%{transform:translateY(0) rotate(0)} 40%{transform:translateY(-48%) rotate(-180deg)} 70%{transform:translateY(-12%) rotate(-360deg)} 100%{transform:translateY(0) rotate(-360deg)} }
@keyframes g-love { 0%,100%{transform:translateY(0) scale(1,1) rotate(0)} 25%{transform:translateY(-13%) scale(1.04,.96) rotate(-4deg)} 50%{transform:translateY(0) scale(1.07,.93)} 75%{transform:translateY(-13%) scale(1.04,.96) rotate(4deg)} }
.g-think { animation:g-think 1.5s ease-in-out infinite; }
.g-hunt { animation:g-hunt 1.1s ease-in-out infinite; }
@keyframes g-hunt { 0%{transform:translateX(-7%) translateY(0)} 25%{transform:translateX(-7%) translateY(-9%)} 50%{transform:translateX(7%) translateY(0)} 75%{transform:translateX(7%) translateY(-9%)} 100%{transform:translateX(-7%) translateY(0)} }
.g-wiggle { animation:g-wiggle .85s ease-in-out infinite; }
.g-bounce { animation:g-bounce .65s ease-in-out infinite; }
.g-heartbeat { animation:g-heartbeat 1.3s ease-in-out infinite; }
.g-float { animation:g-float 3.6s ease-in-out infinite; }
@keyframes g-think { 0%,100%{transform:translateY(0) scale(1,1)} 50%{transform:translateY(-5%) scale(1.02,1.03)} }
@keyframes g-wiggle { 0%,100%{transform:rotate(-5deg)} 50%{transform:rotate(5deg)} }
@keyframes g-bounce { 0%{transform:translateY(0) scale(1.06,.94)} 30%{transform:translateY(-34%) scale(1,1)} 50%{transform:translateY(0) scale(1.08,.92)} 68%{transform:translateY(-10%) scale(1,1)} 100%{transform:translateY(0) scale(1.06,.94)} }
@keyframes g-heartbeat { 0%,42%,100%{transform:scale(1)} 10%,30%{transform:scale(1.1)} 20%{transform:scale(1)} }
@keyframes g-float { 0%{transform:translateY(0) rotate(-2deg)} 50%{transform:translateY(-9%) rotate(2deg)} 100%{transform:translateY(0) rotate(-2deg)} }
@keyframes g-bob { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-9%)} }
@keyframes g-snooze { 0%,100%{transform:scale(1,1) rotate(-3deg)} 50%{transform:scale(1.03,1.06) rotate(3deg)} }
@keyframes g-wobble { 0%,100%{transform:rotate(-5deg)} 50%{transform:rotate(5deg)} }
@keyframes g-tada { 0%,100%{transform:scale(1) rotate(0)} 20%{transform:scale(1.12) rotate(-7deg)} 40%,60%,80%{transform:scale(1.14) rotate(7deg)} 50%,70%{transform:scale(1.14) rotate(-7deg)} }
.empty { color:var(--g-subtle); font-size:12.5px; padding:24px 16px; text-align:center; }
.paused { padding:26px 18px 22px; text-align:center; }
.pttl { font-weight:600; font-size:14px; color:#cbb89c; }
.pcopy { font-size:12px; color:var(--g-subtle); line-height:1.5; margin:7px 0 14px; }
/* Goobi's in-dock playground — springs open when you tap him */
.dplay { overflow:hidden; }
.dpg { padding:8px 14px 16px; }
.dpg-stage { position:relative; width:100%; box-sizing:border-box; height:128px; border-radius:14px; background:#221c15; border:1px solid rgba(214,154,92,.16); display:flex; align-items:flex-end; justify-content:center; padding-bottom:18px; cursor:pointer; color:inherit; }
.dpg-shadow { position:absolute; bottom:14px; width:46px; height:9px; background:rgba(0,0,0,.3); border-radius:50%; filter:blur(2px); }
.dpg-msg { text-align:center; font-size:12.5px; color:#cbb89c; min-height:17px; margin:11px 0 9px; }
.dpg-meter { height:9px; border-radius:6px; background:#221c15; border:.5px solid rgba(214,154,92,.12); overflow:hidden; }
.dpg-fill { height:100%; width:0%; background:linear-gradient(90deg,#f4b07e,#f4411f); border-radius:6px; transition:width .4s cubic-bezier(.34,1.56,.64,1); }
.dpg-lbl { display:flex; justify-content:space-between; font-size:10.5px; color:var(--g-subtle); margin-top:5px; }
.dpg-stat { text-align:center; font-size:10.5px; color:var(--g-subtle); margin-top:9px; }
.dpg-treats { display:flex; flex-wrap:wrap; gap:8px; justify-content:center; margin-top:14px; min-height:6px; }
.dpg-treat { position:relative; overflow:hidden; width:30px; height:30px; border-radius:50%; border:1.5px solid rgba(244,176,126,.55); cursor:pointer; background:radial-gradient(circle at 35% 30%,#f0b07e,#c25e3f); box-shadow:0 1px 3px rgba(0,0,0,.35); transition:transform .1s; }
.dpg-treat:hover { transform:scale(1.14); }
.dpg-treat:active { transform:scale(.9); }
.dpg-av { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; pointer-events:none; }
.dpg-row { display:flex; gap:8px; align-items:center; margin-top:16px; }
.dpg-hunt { flex:1; border:0; border-radius:10px; padding:10px; font:600 13px inherit; cursor:pointer; background:#3a322a; color:var(--g-subtle); transition:background .25s,color .25s,box-shadow .25s; }
.dpg-hunt.ready { background:linear-gradient(90deg,#f4b07e,#f4411f); color:#1a1206; box-shadow:0 4px 14px rgba(244,65,31,.35); animation:dpg-pulse 1.7s ease-in-out infinite; }
.dpg-hunt:disabled { cursor:default; }
.dpg-back { border:0; background:none; color:var(--g-subtle); font:600 13px inherit; cursor:pointer; padding:10px 12px; }
.dpg-back:hover { color:#cbb89c; }
.dpg-movelbl { font-size:10.5px; color:var(--g-subtle); margin-top:16px; }
.dpg-moves { display:flex; flex-wrap:wrap; gap:5px; margin-top:8px; }
.dpg-move { border:.5px solid rgba(214,154,92,.25); background:#221c15; color:#cbb89c; border-radius:8px; font:600 10.5px -apple-system,system-ui,sans-serif; padding:5px 8px; cursor:pointer; }
.dpg-move:hover { background:rgba(214,154,92,.13); color:#f3ead9; }
@keyframes dpg-pulse { 0%,100%{transform:scale(1)} 50%{transform:scale(1.03)} }
/* Meaningful copy never drops below 12px; compact metadata stays at an 11px floor. */
.mom-label,.mom-coach,.mom-cue,.ins-fact,.ins-learn,.ins-trend,.ins-ar,.ins-meta,.ins-nudge,
.idea-summary,.idea-trend,.idea-streak,.idea-loadcap,.idea-qfoot,.tg-stand,.tg-track,.tg-sughead,.tg-fresh,.tg-warn,.tg-foot,
.rf,.meta,.foot2,.ins-foot,.ins-thin,.ins-more,.dpg-lbl,.dpg-stat,.dpg-movelbl { font-size:11px; color:var(--g-subtle); }
.ideasub,.idea-why,.tg-post,.tg-warn,.tg-foot,.pcopy,.foot1 { color:var(--g-muted); }
.rel-tab { min-height:34px; border-width:1px; font-size:12px; }
.idea-quickopen,.idea-pin,.tg-x,.dpg-treat { min-width:32px; min-height:32px; }
.tg-warn,.dm-warning { color:var(--g-warning); }
.d,.kmenu,.dl,.rel-body,.growth { scrollbar-width:thin; scrollbar-color:#514333 transparent; }
/* Layout follows the panel's own size, independently of the X window. */
@container goobi-overlay (max-width: 420px) {
  .d,.d.wide { border-radius:16px; }
  .dh { padding:11px 11px 9px; gap:7px; }
  .dhl { gap:8px; }
  .dhgoobi { min-width:32px; min-height:34px; }
  .da { gap:4px; }
  .iconb.more { width:32px; min-width:32px; padding:0; font-size:0; }
  .iconb.more::after { content:"•••"; font:700 12px/1 system-ui; letter-spacing:1px; }
  .discovery { padding:0 10px 9px; }
  .scanb { display:none; }
  .modes { margin-left:10px; margin-right:10px; }
  .tabs { padding-left:10px; padding-right:10px; overflow-x:auto; }
  .mode,.tab { flex:1 0 auto; min-width:78px; }
  .day-goals { padding:9px 10px; }
  .rel-tabs { padding:7px 10px; overflow-x:auto; }
  .rel-tab { flex:1 0 auto; min-width:94px; }
  .bodywrap { flex-direction:column; gap:7px; }
  .rcol { flex:0 0 auto; width:100%; flex-direction:row; align-items:center; gap:10px; }
  .rcol .acts { margin:0 0 0 auto; }
  .pct { font-size:24px; margin:0; }
  .it { padding:5px 8px; }
  .reply-summary { gap:8px; padding:10px 9px; align-items:start; }
  .reply-lane { display:none; }
  .reply-id .fc { flex-basis:100%; }
  .reply-draft-quick { padding:0 9px; }
  .reply-signal-grid { grid-template-columns:1fr; }
  .reply-signal { padding:8px 9px; }
  .reply-signal-top { font-size:11px; }
  .reply-signal-top b { font-size:11px; }
  .fresh-hero-head,.reply-inbound-banner { flex-wrap:wrap; gap:5px; }
  .fresh-hero-sub,.reply-inbound-explain { font-size:11px; text-align:left; }
  .idea-compose { margin:2px 10px 10px; padding:12px; }
  .ideahead-top { align-items:flex-start; gap:8px; }
  .idea-head-actions .scanb,.idea-err .scanb { display:inline-flex; }
  .dm-add { grid-template-columns:1fr auto; }
  .dm-why-input { grid-column:1 / -1; grid-row:2; }
  .dm-add .scanb { display:inline-flex; }
  .dm-controls { flex-wrap:wrap; }
  .dm-select { flex:1 1 130px; }
  .dm-pace { margin-left:0; }
  .dm-next { align-items:flex-start; flex-wrap:wrap; }
  .dm-next-act { margin-left:auto; }
  .kmenu { left:8px; right:8px; width:auto; min-width:0; max-width:none; }
}
@container goobi-overlay (max-width: 360px) {
  .dh { gap:6px; padding:10px 10px 8px; }
  .dhl { gap:7px; }
  .dtitle { font-size:14px; overflow-wrap:anywhere; }
  .dsub { font-size:11px; white-space:normal; }
  .findb { min-height:34px; padding:7px 10px; }
  .reply-tools { padding:3px 11px; gap:6px; }
  .reply-tools-btn { padding:4px 6px; }
  .reply-summary { padding:9px 8px; gap:6px; }
  .reply-toggle { gap:7px; }
  .reply-toggle .av { width:28px; height:28px; font-size:12px; }
  .reply-id .nm { font-size:12px; gap:4px; }
  .reply-id .fc { display:none; }
  .reply-strength,.reply-repeat { font-size:10px; padding:1px 5px; }
  .reply-draft-quick { padding:0 8px; font-size:11px; }
  .reply-detail { margin-left:9px; margin-right:9px; }
  .rel-summary { padding:8px 10px; gap:6px; }
  .gx-metrics { grid-template-columns:1fr; }
  .gx-metric { display:flex; align-items:baseline; justify-content:space-between; gap:8px; }
  .gx-actions,.idea-compose-actions { flex-wrap:wrap; }
  .gx-select { flex-basis:100%; }
}
@container goobi-overlay (min-width: 500px) {
  .dh { padding:14px 16px 11px; }
  .discovery { padding-left:16px; padding-right:16px; }
  .modes { margin-left:16px; margin-right:16px; }
  .reply-tools { padding-left:17px; padding-right:17px; }
  .dl { padding-left:12px; padding-right:12px; }
  .reply-summary { padding:13px 12px; gap:12px; }
  .reply-toggle { gap:11px; }
  .reply-toggle .av { width:38px; height:38px; }
  .reply-id .nm { font-size:14px; }
  .reply-compact-text { font-size:13px; }
  .reply-summary-actions { flex-direction:row; gap:5px; }
  .reply-detail { margin-left:61px; margin-right:12px; }
}
/* Keep controls legible in forced colors, including selected segmented tabs. */
@media (forced-colors: active) {
  .mode.on,.tab.on,.reply-card.open { border-color:Highlight; }
  .findb,.reply-draft-quick { border:1px solid ButtonText; }
}
`;
}
