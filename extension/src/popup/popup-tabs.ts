import { CONFIG } from "../lib/config";
import { normalizeUrl } from "../lib/heuristics";
import { recall, type RankedResult } from "../lib/claude-client";
import type { AdviceResult } from "../lib/types";
import { IS_EXT, esc, idleLabel, ICON, send, toast, top, showLoader } from "./popup-shared";
import type { GroupVM, ViewData } from "./popup-data";

/** Tab manager panel: memory card, group rows, cleanup recommendations, tab search and recall. */

function ring(pct: number): string {
  const C = 2 * Math.PI * 42;
  const off = C * (1 - pct / 100);
  const color = pct > 85 ? "var(--red)" : pct > 65 ? "var(--amber)" : "var(--blue)";
  return `<div class="ring"><svg width="92" height="92" viewBox="0 0 92 92" aria-hidden="true">
    <circle cx="46" cy="46" r="42" fill="none" stroke="#262b35" stroke-width="7"/>
    <circle cx="46" cy="46" r="42" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round"
      stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 46 46)"/>
  </svg><div class="pct"><b>${pct}%</b><span>used</span></div></div>`;
}

function memCard(d: ViewData): string {
  const left = d.mem.hasData ? ring(d.mem.pct) : `<div class="ring"><div class="pct"><b>—</b><span>mem</span></div></div>`;
  const headRight = d.mem.hasData ? `<div class="dim">${d.mem.used} / ${d.mem.total} GB</div>` : "";
  const free = d.mem.hasData ? Math.round((d.mem.total - d.mem.used) * 10) / 10 : 0;
  const legend = d.mem.hasData
    ? `<div class="legend"><span><span class="dot" style="background:var(--blue)"></span>${d.mem.used} GB used</span><span><span class="dot" style="background:#3a3f4a"></span>${free} GB free</span></div>`
    : `<div class="legend"><span class="dim">Add the system.memory permission to show this.</span></div>`;
  return `<div class="card"><div class="mem">${left}
    <div class="grow mem-meta"><div class="row-flex between"><div class="big">System memory</div>${headRight}</div>${legend}</div>
  </div></div>`;
}

function groupRow(g: GroupVM): string {
  const active = `<span class="status" style="color:var(--green)"><span class="dot" style="background:var(--green)"></span>Active</span>`;
  const idle = g.idle == null
    ? `<span class="status muted">No activity data</span>`
    : `<span class="status" style="color:var(--amber)">${esc(idleLabel(g.idle))}</span>`;
  return `<div class="li"><div class="sq" style="background:${g.hex}">${ICON.layout}</div>
    <div class="grow"><div class="name trunc">${esc(g.title)}</div><div class="sub">${g.count} tabs</div></div>
    ${g.active ? active : idle}</div>`;
}

function keyRow(d: ViewData): string {
  if (d.hasKey) {
    return `<div class="li"><div class="grow"><div class="name">Anthropic key</div><div class="sub">✓ stored locally · calls Anthropic directly</div></div><button class="act danger" data-action="clear-key">Remove</button></div>`;
  }
  return `<div class="li" style="display:block"><label class="field" for="keyinput">Anthropic key <span class="field-hint">— required for Smart</span></label>
    <div class="input-action"><input class="control" id="keyinput" type="password" placeholder="sk-ant-..." autocomplete="off"/><button class="btn" data-action="save-key">Save</button></div></div>`;
}

let expanded = false;

export function renderTabsTab(d: ViewData, active: boolean): string {
  const all = d.groups;
  const shown = expanded ? all : all.slice(0, 3);
  const groupsList = shown.length
    ? `<div class="list">${shown.map(groupRow).join("")}</div>`
    : `<div class="list"><div class="empty">No groups yet — hit “Group ${d.smart ? "with Claude" : "by site"}”.</div></div>`;
  const groupCount = !expanded && all.length > 3 ? `3 of ${all.length} groups` : `${all.length} group${all.length === 1 ? "" : "s"}`;
  const expandRow = all.length > 3
    ? `<button class="btn" data-action="${expanded ? "collapse" : "expand"}" style="width:100%;margin-top:8px">${expanded ? "Collapse" : `Expand · view all ${all.length} groups`}</button>`
    : "";
  return `<div id="view-tabs" role="tabpanel" aria-labelledby="tab-tabs"${active ? "" : " hidden"}>
  <label class="sr-only" for="q">Search tabs, archive and history</label><div class="search" style="margin-top:12px">${ICON.search}<input id="q" placeholder="Search tabs, archive &amp; history…" autocomplete="off"/><span class="kbd">↵ search</span></div>

  <div class="toolbar" style="margin-top:10px">
    <button class="btn primary" data-action="group">${ICON.layout} ${d.smart ? "Group with Claude" : "Group by site"}</button>
    <button class="btn" data-action="advise">${ICON.sparkles} Suggest cleanup</button>
    ${d.idleCount > 0 ? `<button class="btn" data-action="reclaim">${ICON.archive} Archive ${d.idleCount}</button>` : ""}
  </div>

  <div id="toparea"></div>

  ${memCard(d)}

  <div class="sec"><h2>Tab groups</h2><span class="dim">${groupCount}</span></div>
  ${groupsList}
  ${expandRow}

  <div class="sec"><h2>Settings</h2></div>
  <div class="list">
    <div class="li"><div class="grow"><div class="name">Claude grouping &amp; cleanup</div><div class="sub">opt in to AI grouping, suggestions, and archive search</div></div>
      <label class="switch"><input type="checkbox" id="smart" aria-label="Use Claude for tab grouping and cleanup" ${d.smart ? "checked" : ""}/><span class="track"><span class="knob"></span></span></label></div>
    <div class="li"><div class="grow"><div class="name">Auto-merge duplicate tabs</div><div class="sub">switch to the open tab instead of a copy</div></div>
      <label class="switch"><input type="checkbox" id="dedupe" aria-label="Auto-merge duplicate tabs" ${d.dedupe ? "checked" : ""}/><span class="track"><span class="knob"></span></span></label></div>
    ${d.smart ? keyRow(d) : ""}
  </div>

  <div class="footer-actions">
    <button class="btn" data-action="archived">${ICON.archive} Archived (${d.archivedCount})</button>
    <button class="btn" data-action="undo">${ICON.undo} Undo</button>
  </div>
  <div class="note">${ICON.lock}<div>RAM is system-wide (per-process detail lives in the <code>tb</code> CLI). Smart features are opt-in and send page titles + URLs to Claude — search also includes recent history.</div></div>
  </div>`;
}

let lastRecs: AdviceResult | null = null;

function recVerb(kind: string): string {
  return kind === "archive" ? "Archive" : kind === "bookmark" ? "Save" : kind === "regroup" ? "Regroup" : "Close";
}

function renderRecs(r: AdviceResult) {
  lastRecs = r;
  if (!r.recommendations.length) {
    top().innerHTML = `<div class="empty">${esc(r.summary || "No suggestions right now.")}</div>`;
    return;
  }
  const dot = (c: string) => (c === "high" ? "var(--green)" : c === "medium" ? "var(--amber)" : "var(--t2)");
  top().innerHTML =
    `<div class="dim" style="margin:4px 4px 6px">${esc(r.summary)}</div><div class="list">` +
    r.recommendations
      .map((rec, i) => `<div class="li"><div class="sq" style="background:#1c1f26;color:${dot(rec.confidence)}">${ICON.sparkles}</div>
        <div class="grow"><div class="name">${esc(rec.title)}</div><div class="sub">${esc(rec.detail)}</div></div>
        <button class="btn" data-action="apply-rec" data-idx="${i}" style="padding:6px 12px;font-size:12px">${recVerb(rec.kind)}</button>
        <button class="act" data-action="dismiss-rec" data-idx="${i}" aria-label="Dismiss suggestion">✕</button></div>`)
      .join("") +
    `</div>`;
}

interface Cand { title: string; url: string; source: string; }
async function gatherCandidates(): Promise<Cand[]> {
  const seen = new Set<string>();
  const out: Cand[] = [];
  const add = (title: string | undefined, url: string | undefined, source: string) => {
    if (!url || !url.startsWith("http")) return;
    const k = normalizeUrl(url);
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ title: title || url, url, source });
  };
  for (const t of await chrome.tabs.query({})) add(t.title, t.url, "open");
  const arch = (await chrome.storage.local.get(CONFIG.ARCHIVE_KEY))[CONFIG.ARCHIVE_KEY] as { title: string; url: string }[] | undefined;
  for (const a of arch ?? []) add(a.title, a.url, "archive");
  if (chrome.history) {
    for (const h of await chrome.history.search({ text: "", startTime: Date.now() - 30 * 86400000, maxResults: 120 })) {
      add(h.title, h.url, "history");
    }
  }
  return out.slice(0, 120);
}

function renderRecallResults(query: string, results: RankedResult[]) {
  if (!results.length) {
    top().innerHTML = `<div class="empty">Nothing found for “${esc(query)}”.</div>`;
    return;
  }
  top().innerHTML =
    `<div class="dim" style="margin:4px 4px 6px">Results for “${esc(query)}”</div><div class="list">` +
    results
      .map((r) => `<div class="li click" role="button" tabindex="0" data-action="open-url" data-url="${esc(r.url)}">
        <div class="grow"><div class="name trunc">${esc(r.title)}</div><div class="sub trunc">${esc(r.why || r.url)}</div></div>
        <span class="status muted">${esc(r.source)}</span></div>`)
      .join("") +
    `</div>`;
}

export async function doRecall(query: string) {
  showLoader("Searching everywhere…");
  try {
    const candidates = await gatherCandidates();
    renderRecallResults(query, await recall(query, candidates));
  } catch (err) {
    top().innerHTML = (err as Error).message === "no-key"
      ? `<div class="empty">Add your Anthropic key in Settings to search archive &amp; history.</div>`
      : `<div class="empty">Search failed — try again.</div>`;
  }
}

/** Tab-manager actions. Returns true when the action belongs to this panel. */
export async function handleTabsAction(action: string, el: HTMLElement, refresh: () => Promise<void>): Promise<boolean> {
  const id = el.dataset.id ? Number(el.dataset.id) : undefined;
  switch (action) {
    case "group": {
      toast("Grouping…");
      const r = await send<{ applied: number; smart: boolean }>({ type: "GROUP_NOW" });
      await refresh();
      toast(`Created ${r.applied} group(s)${r.smart ? " with Claude" : " by site"}.`);
      break;
    }
    case "reclaim": {
      const r = await send<{ archived: number }>({ type: "ARCHIVE_IDLE_NOW" });
      await refresh();
      toast(`Archived ${r.archived} idle tab(s). Undo anytime.`);
      break;
    }
    case "advise": {
      showLoader("Asking Claude…");
      const r = await send<AdviceResult>({ type: "ADVISE_NOW" });
      renderRecs(r);
      break;
    }
    case "undo": {
      const r = await send<{ restored: number }>({ type: "UNDO_LAST" });
      await refresh();
      toast(`Restored ${r.restored} tab(s).`);
      break;
    }
    case "archived": {
      const arch = ((await chrome.storage.local.get(CONFIG.ARCHIVE_KEY))[CONFIG.ARCHIVE_KEY] as { title: string }[] | undefined) ?? [];
      top().innerHTML = arch.length
        ? `<div class="list">${arch.slice(0, 12).map((a) => `<div class="li"><div class="grow"><div class="name trunc">${esc(a.title || "(untitled)")}</div></div></div>`).join("")}</div>`
        : `<div class="empty">Nothing archived yet.</div>`;
      break;
    }
    case "focus-tab": {
      if (id == null) return true;
      const t = await chrome.tabs.get(id);
      await chrome.tabs.update(id, { active: true });
      if (t.windowId != null) await chrome.windows.update(t.windowId, { focused: true });
      window.close();
      break;
    }
    case "apply-rec": {
      const i = Number(el.dataset.idx);
      const rec = lastRecs?.recommendations[i];
      if (!rec) return true;
      showLoader(`Applying: ${rec.title}…`);
      const res = await send<{ done: number; label: string }>({ type: "APPLY_REC", kind: rec.kind, tabIds: rec.tabIds });
      lastRecs!.recommendations.splice(i, 1);
      await refresh();
      renderRecs(lastRecs!);
      toast(`${res.label} ${res.done} tab(s). Undo anytime.`);
      break;
    }
    case "dismiss-rec": {
      const i = Number(el.dataset.idx);
      if (!lastRecs) return true;
      lastRecs.recommendations.splice(i, 1);
      renderRecs(lastRecs);
      break;
    }
    case "save-key": {
      const input = document.getElementById("keyinput") as HTMLInputElement | null;
      const val = input?.value.trim();
      if (!val) return true;
      await chrome.storage.local.set({ [CONFIG.ANTHROPIC_KEY_KEY]: val });
      await refresh();
      toast("Key saved — Smart now calls Anthropic directly.");
      break;
    }
    case "expand": { expanded = true; await refresh(); break; }
    case "collapse": { expanded = false; await refresh(); break; }
    default: return false;
  }
  return true;
}

/** Tab-manager settings toggles. Returns true when the input belongs to this panel. */
export async function handleTabsChange(target: HTMLInputElement, refresh: () => Promise<void>): Promise<boolean> {
  if (target.id === "smart") {
    if (target.checked && !(await chrome.storage.local.get(CONFIG.ANTHROPIC_KEY_KEY))[CONFIG.ANTHROPIC_KEY_KEY]) {
      target.checked = false;
      toast("Add your Anthropic key before turning on Smart mode.");
      return true;
    }
    await chrome.storage.local.set({ [CONFIG.SMART_ENABLED_KEY]: target.checked });
    await refresh();
    toast(target.checked ? "Smart mode on — Claude will group & advise." : "Smart mode off — local only.");
  } else if (target.id === "dedupe") {
    await chrome.storage.local.set({ [CONFIG.AUTO_DEDUPE_KEY]: target.checked });
    toast(target.checked ? "Auto-merge duplicates on." : "Auto-merge off.");
  } else return false;
  return true;
}

let searchTabs: chrome.tabs.Tab[] = [];
export async function handleTabsInput(e: Event) {
  const target = e.target as HTMLElement;
  if (target.id !== "q" || !IS_EXT) return;
  const q = (target as HTMLInputElement).value.trim().toLowerCase();
  if (!q) { top().innerHTML = ""; return; }
  if (!searchTabs.length) searchTabs = await chrome.tabs.query({ currentWindow: true });
  const hits = searchTabs
    .filter((t) => (t.title ?? "").toLowerCase().includes(q) || (t.url ?? "").toLowerCase().includes(q))
    .slice(0, 8);
  top().innerHTML = hits.length
    ? `<div class="list">${hits.map((t) => `<div class="li click" role="button" tabindex="0" data-action="focus-tab" data-id="${t.id}"><div class="grow"><div class="name trunc">${esc(t.title ?? "")}</div><div class="sub trunc">${esc(t.url ?? "")}</div></div></div>`).join("")}</div>`
    : `<div class="empty">No matches.</div>`;
}
