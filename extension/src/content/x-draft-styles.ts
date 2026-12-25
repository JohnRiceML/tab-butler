/** Shared visual treatment for the X reply composer and manual posting handoff. */
export function draftStyles(ACCENT: string, INK: string): string {
  return `
:host { --g-surface:#1d1812; --g-surface-raised:#282018; --g-text:#f7efe2; --g-muted:#b6a892; --g-accent:${ACCENT}; --g-border:rgba(214,154,92,.24); }
*,*::before,*::after { box-sizing:border-box; }
:focus-visible { outline:2px solid var(--g-accent); outline-offset:3px; }
.p { position:relative; width:320px; max-width:calc(100vw - 36px); padding:16px;
     border:1px solid rgba(214,154,92,.26); border-radius:18px;
     background:linear-gradient(155deg,rgba(214,154,92,.045),transparent 180px),var(--g-surface);
     color:var(--g-text); font:13px/1.5 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;
     -webkit-font-smoothing:antialiased; color-scheme:dark; overflow-wrap:anywhere;
     box-shadow:0 18px 54px rgba(0,0,0,.48),inset 0 1px 0 rgba(255,234,198,.055);
     scrollbar-width:thin; scrollbar-color:#66503a transparent; }
.h { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:12px; min-height:30px; }
.th { display:flex; align-items:center; gap:9px; min-width:0; }
.pav { width:28px; height:28px; border-radius:50%; object-fit:cover; flex:0 0 auto; border:1px solid rgba(214,154,92,.24); }
.t { font-size:14px; line-height:1.35; font-weight:650; letter-spacing:-.25px; }
.x { display:inline-flex; align-items:center; justify-content:center; flex:0 0 auto; width:30px; height:30px;
     border:1px solid transparent; border-radius:9px; background:transparent; color:var(--g-muted);
     font:13px/1 system-ui,sans-serif; cursor:pointer; transition:background .15s,color .15s; }
.x:hover { background:rgba(214,154,92,.09); color:var(--g-text); border-color:rgba(214,154,92,.14); }
.ctx { margin-bottom:12px; padding:8px 10px; max-height:72px; overflow:auto;
       border-left:2px solid rgba(214,154,92,.48); border-radius:0 8px 8px 0;
       background:rgba(0,0,0,.12); color:var(--g-muted); font-size:12px; line-height:1.5; scrollbar-width:thin; }
.repeat-warn { margin:0 0 12px; padding:9px 10px; border-radius:10px;
               background:rgba(232,154,60,.08); border:1px solid rgba(232,154,60,.3); color:#f0be80; font-size:11.5px; line-height:1.5; }
.angles { display:flex; flex-wrap:wrap; gap:5px; margin-bottom:12px; }
.prods { display:flex; flex-wrap:wrap; align-items:center; gap:5px; margin:-2px 0 12px; }
.plabel { color:var(--g-muted); font-size:10.5px; font-weight:600; letter-spacing:.35px; text-transform:uppercase; }
.ang { min-height:29px; max-width:100%; padding:5px 10px; border:1px solid rgba(214,154,92,.18); border-radius:8px;
       background:rgba(214,154,92,.035); color:#cbbbA3; font:500 11px/1.35 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;
       cursor:pointer; transition:background .15s,border-color .15s,color .15s; }
.ang:hover { background:rgba(214,154,92,.1); border-color:rgba(214,154,92,.38); color:var(--g-text); }
.ang.on { background:${ACCENT}; color:${INK}; border-color:transparent; font-weight:650; box-shadow:0 1px 3px rgba(0,0,0,.12); }
.reply-style { margin:-1px 0 12px; }
.spark { display:flex; align-items:center; gap:8px; width:100%; padding:9px 10px; border-radius:10px;
         border:1px solid rgba(93,202,165,.19); background:rgba(93,202,165,.045); color:#d8c9b2; font:inherit; text-align:left;
         cursor:pointer; transition:background .15s,border-color .15s; }
.spark:hover { border-color:rgba(93,202,165,.4); background:rgba(93,202,165,.085); }
.spark.on { border-color:rgba(93,202,165,.38); background:rgba(93,202,165,.085); }
.spark-mark { display:inline-flex; align-items:center; justify-content:center; flex:0 0 auto; width:25px; height:25px;
              border-radius:8px; background:rgba(93,202,165,.12); color:#83dcbc; font-size:14px; }
.spark.on .spark-mark { background:rgba(93,202,165,.19); color:#a1edcf; }
.spark-copy { display:flex; flex-direction:column; gap:2px; min-width:0; }
.spark-copy b { color:var(--g-text); font-size:11.5px; font-weight:650; line-height:1.35; }
.spark-copy small { color:#a8b8ac; font-size:10.5px; line-height:1.4; }
.spark-state { flex:0 0 auto; margin-left:auto; padding:3px 5px; border-radius:5px; background:rgba(93,202,165,.1);
               color:#91dfc3; font-size:9px; font-weight:650; line-height:1; letter-spacing:.25px; text-transform:uppercase; }
.load { margin:8px 0 2px; padding:12px; border:1px solid rgba(214,154,92,.16); border-radius:11px;
        background:rgba(214,154,92,.04); color:#d3c3ab; font-size:12.5px; line-height:1.55; }
.ta { display:block; width:100%; min-width:0; border:1px solid rgba(214,154,92,.24); border-radius:12px;
      background:#14110e; color:var(--g-text); padding:12px; font:400 14px/1.6 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;
      letter-spacing:.02px; box-shadow:inset 0 1px 3px rgba(0,0,0,.12); scrollbar-width:thin; }
.ta { min-height:104px; resize:vertical; }
.ta:focus { outline:2px solid rgba(214,154,92,.55); outline-offset:2px; border-color:var(--g-accent); }
.row { display:flex; gap:7px; margin-top:8px; }
.b { flex:1; min-width:0; min-height:37px; padding:9px 10px; border:1px solid rgba(214,154,92,.2); border-radius:10px;
     background:rgba(214,154,92,.035); color:#dfd1bc; font:550 12px/1.4 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;
     cursor:pointer; transition:background .15s,border-color .15s,box-shadow .15s; }
.b:hover { background:rgba(214,154,92,.1); border-color:rgba(214,154,92,.4); color:var(--g-text); }
.b.primary { background:${ACCENT}; color:${INK}; border-color:transparent; font-weight:700;
             box-shadow:inset 0 1px 0 rgba(255,255,255,.15),0 2px 6px rgba(0,0,0,.12); }
.b.primary:hover { background:#e3af72; color:${INK}; box-shadow:inset 0 1px 0 rgba(255,255,255,.2),0 3px 10px rgba(0,0,0,.2); }
.b:active:not(:disabled),.ang:active:not(:disabled) { box-shadow:inset 0 2px 3px rgba(0,0,0,.15); }
.b:disabled,.ang:disabled,.spark:disabled { opacity:.5; cursor:default; }
.foot { margin-top:8px; color:#f0be80; font-size:11px; line-height:1.55; }
.foot[hidden] { display:none; }
.wide { display:block; width:100%; margin-top:10px; }
.change { margin-top:10px; }
.change summary { display:flex; align-items:center; gap:7px; padding:6px 2px; color:var(--g-muted); font-size:12px; font-weight:600; cursor:pointer; list-style:none; border-radius:8px; }
.change summary::-webkit-details-marker { display:none; }
.change summary::before { content:"▸"; font-size:10px; }
.change[open] summary { margin-bottom:8px; }
.change[open] summary::before { content:"▾"; }
.change summary:hover { color:var(--g-text); }
.change-now { margin-left:auto; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:11px; font-weight:400; }
.manual-help { margin:0 0 10px; color:var(--g-muted); font-size:12px; line-height:1.5; }
.manual-draft { padding:12px; border:1px solid rgba(214,154,92,.24); border-radius:12px; background:#14110e; color:var(--g-text);
                font-size:14px; line-height:1.55; white-space:pre-wrap; max-height:200px; overflow:auto; user-select:text; }
.manual-actions { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:7px; margin-top:12px; }
.manual-actions .primary { grid-column:1 / -1; grid-row:1; }
.manual-actions .b:not(.primary) { background:transparent; }
.manual-actions .b:not(.primary):hover { background:rgba(214,154,92,.07); }
.steer { display:block; width:100%; min-width:0; margin-top:10px; padding:10px 11px; border:1px solid rgba(214,154,92,.16);
         border-radius:10px; background:rgba(0,0,0,.14); color:var(--g-text); font:400 12px/1.4 -apple-system,BlinkMacSystemFont,system-ui,sans-serif; }
.steer::placeholder { color:#a89a85; opacity:1; }
.steer:focus { outline:2px solid rgba(214,154,92,.55); outline-offset:2px; border-color:var(--g-accent); }
@container goobi-overlay (max-width:380px) {
  .p { padding:13px; border-radius:16px; }
  .h { gap:7px; margin-bottom:10px; }
  .t { font-size:13px; letter-spacing:-.15px; }
  .ctx { max-height:64px; margin-bottom:10px; }
  .angles,.reply-style { margin-bottom:10px; }
  .ta { padding:10px 11px; font-size:13px; line-height:1.6; }
  .manual-actions { gap:6px; }
  .manual-actions .b { padding:8px 6px; }
  .row { flex-wrap:wrap; }
  .row .b { flex:1 1 90px; }
}
@container goobi-overlay (max-width:300px) {
  .p { padding:11px; border-radius:14px; }
  .pav { width:24px; height:24px; }
  .th { gap:7px; }
  .ang { padding:5px 8px; }
  .spark { padding:8px; gap:7px; }
  .spark-mark { width:22px; height:22px; }
}
@container goobi-overlay (min-width:440px) {
  .p { padding:20px; }
  .t { font-size:15px; }
  .ctx { max-height:84px; font-size:12.5px; }
  .ta { padding:14px; font-size:14px; }
  .manual-actions { grid-template-columns:repeat(3,minmax(0,1fr)); }
  .manual-actions .primary { grid-column:auto; grid-row:auto; }
}
@media (prefers-reduced-motion:reduce) { *,*::before,*::after { animation:none !important; transition:none !important; } }
`;
}
