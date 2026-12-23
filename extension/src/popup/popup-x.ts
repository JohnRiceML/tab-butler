import { connectionMessage, type ConnectionResult } from "../lib/twttr-connection";
import { CONFIG } from "../lib/config";
import { REPLY_ANGLES } from "../lib/prompts";
import { REPLY_PACE_CAUTION, REPLY_PACE_EASEOFF, type RepLevel } from "../lib/reply-hygiene";
import type { VoiceResult } from "../background/reply-voice-sync";
import { parseUser } from "../lib/twttr";
import { normalizeDailyGoals } from "../lib/daily-goals";
import { normalizeSoul, SOUL_TEMPLATE } from "../lib/soul";
import { JEV_CONSENT_VERSION } from "../lib/jev-review";
import { LEARN_MULT_MAX, N_MIN_OUT } from "../lib/learn-stats";
import { buildPersonalPostingModel, isPersonalPostingModel, postingModelIsActive, type PersonalPostingModel, type PostingPatternStat } from "../lib/posting-analytics";
import type { ProductItem } from "../lib/types";
import { LI_CONSENT_VERSION } from "../lib/linkedin-policy";
import { linkedInStrategyConfigured, normalizeLinkedInStrategy } from "../lib/linkedin-strategy";
import { esc, fmtData, dayKeyOf, ICON, send, toast } from "./popup-shared";
import type { ViewData } from "./popup-data";

/** X panel (the product): setup, Jev/Claude providers, shared focus, LinkedIn, products, posting
 *  model import, X data features, progress, account safety, measured outcomes and signal health. */

/** Product icon: renders a colored letter chip immediately, then upgrades to the
 *  real favicon (Chrome's built-in `_favicon` cache — no network, no CORS) IF it
 *  loads. Never goes blank: if `_favicon` is unavailable (the "favicon" permission
 *  isn't granted yet, or the site isn't in Chrome's cache) the letter chip stays.
 *  Call hydrateProductIcons() after the rows are in the DOM. */
function productIconHTML(p?: ProductItem): string {
  const n = (p?.name || "").trim();
  const ch = (n[0] || "✦").toUpperCase();
  let h = 0; for (let i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0;
  const bg = n ? `hsl(${h % 360} 55% 42%)` : "#5a4a36";
  const style = `flex:0 0 auto;width:16px;height:16px;border-radius:4px;display:inline-flex;align-items:center;justify-content:center;font-size:9px;font-weight:700;color:#fff;overflow:hidden;background:${bg}`;
  let favAttr = "";
  const url = (p?.url || "").trim();
  if (url && !/^(javascript|data|blob|vbscript):/i.test(url)) {
    try {
      const norm = url.startsWith("http") ? url : `https://${url}`;
      if (new URL(norm).hostname) favAttr = ` data-fav="${esc(chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(norm)}&size=32`))}"`;
    } catch { /* no usable URL — letter chip only */ }
  }
  return `<span class="picon"${favAttr} style="${style}">${esc(ch)}</span>`;
}

/** Upgrade letter chips to real favicons wherever Chrome has one cached. Idempotent
 *  (each chip is wired at most once); on load failure the letter chip is left alone. */
export function hydrateProductIcons(): void {
  document.querySelectorAll<HTMLElement>("span.picon[data-fav]").forEach((el) => {
    const fav = el.getAttribute("data-fav"); el.removeAttribute("data-fav");
    if (!fav) return;
    const img = new Image();
    img.onload = () => { el.textContent = ""; el.style.background = "transparent"; img.style.cssText = "width:16px;height:16px;object-fit:contain;display:block"; el.appendChild(img); };
    img.src = fav;
  });
}
/** One editable product row: separate Name / URL / Description fields. */
function productRow(p?: ProductItem): string {
  const ist = "width:100%;box-sizing:border-box;background:var(--row);border:.5px solid var(--line-strong);border-radius:8px;color:var(--t1);padding:7px;font-family:inherit;font-size:12px;outline:none";
  return `<div class="prodrow" style="border:.5px solid var(--line-strong);border-radius:10px;padding:8px;margin-bottom:8px">
    <div style="display:flex;gap:6px;align-items:center">
      ${productIconHTML(p)}
      <input class="pname" aria-label="Product name" placeholder="Product name" value="${esc(p?.name ?? "")}" style="${ist}"/>
      <button data-action="del-product" title="Remove product" aria-label="Remove product" style="flex:0 0 auto;background:none;border:0;color:#b6a892;font-size:14px;cursor:pointer;padding:7px">✕</button>
    </div>
    <input class="purl" aria-label="Product URL" placeholder="https://yourproduct.com (optional)" value="${esc(p?.url ?? "")}" style="${ist};margin-top:6px"/>
    <input class="pdesc" aria-label="Product description" placeholder="One-liner: what it does, who it's for" value="${esc(p?.blurb ?? "")}" style="${ist};margin-top:6px"/>
  </div>`;
}
/** Read the current product rows from the DOM (named rows only). */
function collectProducts(): ProductItem[] {
  return Array.from(document.querySelectorAll<HTMLElement>(".prodrow")).map((r) => ({
    name: (r.querySelector(".pname") as HTMLInputElement | null)?.value.trim() || "",
    url: (r.querySelector(".purl") as HTMLInputElement | null)?.value.trim() || undefined,
    blurb: (r.querySelector(".pdesc") as HTMLInputElement | null)?.value.trim() || undefined,
  })).filter((p) => p.name);
}
/** Persist the current product rows (and clear the legacy single-product key). */
async function saveProducts(): Promise<ProductItem[]> {
  const products = collectProducts();
  await chrome.storage.local.set({ [CONFIG.X_PRODUCTS_KEY]: products });
  await chrome.storage.local.remove(CONFIG.X_PRODUCT_KEY);
  return products;
}

/** "Replies sent" showcase — totals + a 7-day trend. Pure read of the per-day
 *  tally (no API). The "what's working" panel comes once the measure pass lands. */
function replyShowcaseHTML(s: ViewData["replyStats"]): string {
  const max = Math.max(1, ...s.days.map((d) => d.count));
  const bars = s.days.map((d) => {
    const h = Math.max(2, Math.round((d.count / max) * 52));
    const fill = d.count ? (d.today ? "var(--green)" : "var(--brand)") : "var(--line-strong)";
    return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px">
      <div title="${d.count} on ${esc(d.label)}" style="width:100%;height:${h}px;background:${fill};border-radius:3px 3px 0 0"></div>
      <div style="font-size:11px;color:${d.today ? "var(--green)" : "var(--t3)"}">${esc(d.label)}</div>
    </div>`;
  }).join("");
  const tile = (n: number, l: string) =>
    `<div style="flex:1;background:var(--row);border-radius:9px;padding:9px 10px">
      <div style="font-size:21px;font-weight:500;line-height:1">${n}</div>
      <div style="font-size:10.5px;color:var(--t3);margin-top:3px">${l}</div></div>`;
  const hint = s.total ? "" : `<div class="dim" style="font-size:10.5px;margin-top:8px">Draft a reply, post it on X, then confirm it in Goobi — your count starts there.</div>`;
  return `<div class="li" style="display:block">
    <div class="name" style="margin-bottom:8px">Replies sent <span class="dim" style="font-weight:400">— how the copilot is helping</span></div>
    <div style="display:flex;gap:8px">${tile(s.today, "today")}${tile(s.week, "this week")}${tile(s.total, "all time")}</div>
    <div style="display:flex;align-items:flex-end;gap:7px;height:64px;margin-top:10px">${bars}</div>
    ${hint}
  </div>`;
}

/** "Account safety" — surfaces the reputation/anti-spam protection so it's a
 *  visible feature, not silent plumbing. Reads the same numbers the nudges use. */
/** "Signal health" — why the honest panels are quiet, in numbers: each learner's data volume,
 *  each harvest's freshness, and the distance to the gates that unlock measured claims. */
function signalHealthHTML(g: ViewData["signals"]): string {
  if (!g) return "";
  const row = (k: string, v: string, hint: string) => `<div style="display:flex;justify-content:space-between;gap:8px;font-size:11px;padding:2px 0" title="${k}"><span class="dim">${k}</span><span style="color:var(--t1);text-align:right">${v}${hint ? ` <span class="dim">${hint}</span>` : ""}</span></div>`;
  const today = dayKeyOf(Date.now());
  return `<div class="li" style="display:block">
    <div class="name" style="margin-bottom:4px">Signal health <span class="dim" style="font-weight:400">— why quiet panels are quiet</span></div>
    ${row("Outcome measure pass", g.measureDay === today ? "ran today ✓" : g.measureDay === "never" ? "never" : g.measureDay, g.measureDay === "never" ? "(needs the RapidAPI key + a dock open)" : "")}
    ${row("Settled reply outcomes", String(g.settled), `(fit-alignment check unlocks at 12 — ${Math.min(g.fitN, 12)}/12)`)}
    ${row("↩ Engaged-back credits", String(g.backs), g.inboundN ? "" : "(visit /notifications to feed this)")}
    ${row("Notifications harvest", g.inboundN ? `${g.inboundN} events` : "empty", g.inboundAgeD != null ? `(last ${g.inboundAgeD === 0 ? "today" : `${g.inboundAgeD}d ago`})` : "(visit your notifications page)")}
    ${row("Own-posts cache", g.ownAgeH != null ? `${g.ownAgeH}h old` : "empty", g.ownAgeH == null ? "(open the dock on x.com)" : "")}
    ${row("Profile-coach harvest", g.profileAgeD != null ? `${g.profileAgeD === 0 ? "today" : `${g.profileAgeD}d ago`}` : "never", g.profileAgeD == null ? "(visit your own profile once)" : "")}
    ${row("Coverage caches", `${g.reachN} authors · ${g.heavyN} heavy hitters`, "")}
    <div class="dim" style="font-size:10px;margin-top:5px">Every learner stays silent below its min-N gate rather than guessing — these numbers are the distance to each gate.</div>
  </div>`;
}

/** "Measured outcomes" — the per-angle / per-account / timing reads the learning loop already
 *  computes, made visible. Rendering only: every number and every gate comes from
 *  outcome-dashboard.ts (which inherits learn-stats' min-N constants). Labeling contract:
 *  ✓ = measured from this account's own logged replies; ✦ = effort-only (where you invest),
 *  never a payoff claim. Below a gate a row doesn't render — the "still learning" state
 *  names exactly what's missing instead of guessing. */
function measuredOutcomesHTML(vm: ViewData["outcomes"]): string {
  const angleLabel = (id: string) => REPLY_ANGLES.find((a) => a.id === id)?.label ?? id;
  const sourceLabel = (id: string) => ({ feed: "Timeline", search: "Niche search", target: "Saved targets", "fresh-reach": "Fresh Reach", "showed-up": "Showed up" } as Record<string, string>)[id] ?? id;
  const laneLabel = (id: string) => ({ inbound: "Warm inbound", continue: "Keep it going", community: "Build community", discovery: "Earn reach" } as Record<string, string>)[id] ?? id;
  const signed = (p: number) => `${p >= 0 ? "+" : ""}${p}%`;
  const row = (left: string, right: string, title = "") =>
    `<div style="display:flex;justify-content:space-between;gap:8px;font-size:11px;padding:2px 0"${title ? ` title="${esc(title)}"` : ""}><span class="dim">${left}</span><span style="color:var(--t1);text-align:right">${right}</span></div>`;
  const head = (t: string) => `<div style="font-size:10px;color:var(--t3);margin:8px 0 2px;text-transform:uppercase;letter-spacing:.05em">${t}</div>`;
  const missingRows = vm.missing.map((s) => `<div class="dim" style="font-size:10.5px;padding:2px 0">· ${esc(s)}</div>`).join("");
  const verLine = `<div class="dim" style="font-size:10.5px;margin-top:5px">${vm.verification.confirmed} of ${vm.verification.attempted} logged replies confirmed on X${vm.verification.pending ? ` · ${vm.verification.pending} pending match` : ""}.</div>`;
  const shell = (inner: string) => `<div class="li" style="display:block">
    <div class="name" style="margin-bottom:4px">Measured outcomes <span class="dim" style="font-weight:400">— what your own results say</span></div>${inner}
    <div class="dim" style="font-size:10px;margin-top:6px">Correlation, not causation — measured on your own replies.</div>
  </div>`;
  if (vm.state === "learning") {
    return shell(`<div style="font-size:11.5px;color:var(--t1)">Still learning — nothing measured to show yet. What's missing:</div>${missingRows}${verLine}`);
  }
  const parts: string[] = [];
  // Fit check first — it says whether the scoring these reads rest on is real for THIS account.
  const fit = vm.fit;
  if (fit.kind === "measured") {
    parts.push(head("Fit check"));
    parts.push(`<div style="font-size:11px;color:var(--t1)">Baseline priority ↔ reach-normalized engagement ${fit.rho >= 0.2 ? "aligned" : "did not reliably align"}: ρ=${fit.rho.toFixed(2)} over ${fit.n} settled replies ✓</div>`);
    if (fit.viewRho != null) parts.push(`<div style="font-size:11px;color:var(--t1);margin-top:3px">Baseline priority ↔ X-reported reply views ${fit.viewRho >= 0.2 ? "aligned" : "did not reliably align"}: ρ=${fit.viewRho.toFixed(2)} over ${fit.viewN} settled replies ✓</div>`);
    const tiltCopy = fit.tilting
      ? `Measured account results now gently tilt opportunity ranking (clamped ±${Math.round((LEARN_MULT_MAX - 1) * 100)}%).`
      : !fit.learningEnabled
        ? fit.tiltEligible
          ? "Ranking stays untouched — the measured tilt gate is met, but the experimental learning switch remains off pending the real-data backtest."
          : "Ranking stays untouched — the experimental learning switch is off, and the measured tilt gate is not met yet."
        : "Ranking stays untouched — learning is enabled, but the measured fit gate is not met.";
    parts.push(`<div class="dim" style="font-size:10px;margin-top:2px">${tiltCopy}</div>`);
  }
  if (vm.angles.length) {
    parts.push(head("By angle"));
    for (const a of vm.angles) parts.push(row(`${esc(angleLabel(a.angle))}${a.best ? " ★" : ""}`, `${signed(a.relPct)} vs your mean · n=${a.n} ✓`, a.best ? "Clearly above your average, post-shrinkage — the measured-best angle" : "Reach-normalized engagement vs your own measured mean"));
  }
  if (vm.sources.length) {
    parts.push(head("By discovery source"));
    for (const c of vm.sources) parts.push(row(esc(sourceLabel(c.key)), `${signed(c.relPct)} vs your mean · n=${c.n} ✓`, "Settled, reach-normalized reply engagement. Diagnostic only; this does not change ranking."));
  }
  if (vm.lanes.length) {
    parts.push(head("By recommendation lane"));
    for (const c of vm.lanes) parts.push(row(esc(laneLabel(c.key)), `${signed(c.relPct)} vs your mean · n=${c.n} ✓`, "Settled, reach-normalized reply engagement. Diagnostic only; this does not change ranking."));
  }
  if (vm.accountsTop.length) {
    parts.push(head("By account"));
    const acctRow = (a: (typeof vm.accountsTop)[number], prefix = "") => a.tier === "measured" && a.relPct != null
      ? row(`${prefix}@${esc(a.handle)}`, `${signed(a.relPct)} vs your mean · ${a.nOut} outcomes ✓`, `confidence ${a.confidence}/3 · ${a.backs} engaged you back · ${a.n} replies logged`)
      : row(`${prefix}@${esc(a.handle)}`, `where you invest · ${a.n} replies ✦`, `Effort only — no measured payoff claim until ${a.nOut}/${N_MIN_OUT} settled outcomes exist. Confidence ${a.confidence}/3.`);
    for (const a of vm.accountsTop) parts.push(acctRow(a));
    if (vm.accountBottom) parts.push(acctRow(vm.accountBottom, "lowest: "));
  }
  if (vm.timing.length) {
    parts.push(head("By post age at reply time"));
    for (const t of vm.timing) parts.push(row(esc(t.label), `${t.relPct != null ? `${signed(t.relPct)} · ` : ""}n=${t.n} ✓`));
    if (vm.ageGradient) parts.push(`<div class="dim" style="font-size:10px;margin-top:2px">Fresh (&lt;15m) earned ${vm.ageGradient.ratio.toFixed(1)}× stale (&gt;1h) — n=${vm.ageGradient.freshN} vs ${vm.ageGradient.staleN} ✓</div>`);
  }
  if (vm.missing.length) {
    parts.push(head("Still locked"));
    parts.push(missingRows);
  }
  parts.push(verLine);
  return shell(parts.join(""));
}

function accountSafetyHTML(s: ViewData["safety"]): string {
  const HEX: Record<RepLevel, string> = { healthy: "#4fae6a", caution: "#e89a3c", easeoff: "#d6604a" };
  const CAP: Record<RepLevel, string> = { healthy: "Healthy", caution: "Caution", easeoff: "Ease off" };
  const SUB: Record<RepLevel, string> = {
    healthy: "Adaptive pressure is clear. Warm conversations count less and older activity fades gradually.",
    caution: "Adaptive pace pressure is building — slow down and favor warm conversations.",
    easeoff: "Adaptive pace pressure is high — it will decay with time; take a break or reset Goobi's local baseline.",
  };
  const c = HEX[s.level];
  const pacePct = Math.min(100, Math.round((s.pressure / REPLY_PACE_EASEOFF) * 100));
  const cautionPct = Math.round((REPLY_PACE_CAUTION / REPLY_PACE_EASEOFF) * 100);
  const resetAge = s.resetAt ? Math.max(0, Math.floor((Date.now() - s.resetAt) / 60_000)) : undefined;
  // Emoji glyphs (no icon font is bundled, so Tabler <i class="ti …"> rendered as tofu).
  const row = (icon: string, color: string, title: string, detail: string, extra = "") =>
    `<div style="display:flex;align-items:flex-start;gap:10px;padding:9px 0;border-top:.5px solid var(--line)">
      <span style="flex:0 0 auto;width:24px;height:24px;border-radius:6px;background:${color}24;display:inline-flex;align-items:center;justify-content:center;font-size:13px" aria-hidden="true">${icon}</span>
      <div style="flex:1"><div style="font-size:12px;font-weight:500;color:var(--t1)">${title}</div><div style="font-size:10.5px;color:var(--t3);margin-top:2px;line-height:1.35">${detail}</div>${extra}</div>
    </div>`;
  const bar = `<div style="height:5px;border-radius:3px;background:var(--row);margin-top:6px;position:relative;overflow:hidden">
    <div style="height:100%;width:${pacePct}%;background:${c};border-radius:3px"></div>
    <div style="position:absolute;top:-2px;bottom:-2px;left:${cautionPct}%;width:1.5px;background:var(--t3)" title="Goobi's local caution line (${REPLY_PACE_CAUTION} pressure)"></div></div>`;
  return `<div class="li" style="display:block">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px">
      <div class="name">Account safety</div>
      <div style="display:flex;align-items:center;gap:6px">${s.repliesThisHour || s.resetAt ? `<button class="act" data-action="reset-pace" title="Reset only Goobi's local adaptive pressure. Reply history, duplicate checks, daily progress, and X limits stay unchanged.">↺ Reset meter</button>` : ""}<span style="font-size:10.5px;font-weight:500;color:${c};background:${c}24;padding:3px 9px;border-radius:999px">● ${CAP[s.level]}</span></div>
    </div>
    <div style="font-size:10.5px;color:var(--t3);line-height:1.4">${SUB[s.level]}</div>
    ${row("⏱️", c, "Adaptive reply pace", `${s.pressure.toFixed(1)}/${REPLY_PACE_EASEOFF} pressure from ${s.countedReplies} counted · ${s.repliesThisHour} recorded in the last hour${s.warmReplies ? ` · ${s.warmReplies} warm` : ""}. Full weight for 15m, then gradual decay.`, bar)}
    ${s.resetAt ? row("↺", "#c68a4e", "Local baseline reset", `${resetAge}m ago · earlier replies remain in history but no longer drive Goobi's meter. This does not reset X activity, limits, or enforcement.`) : ""}
    ${row("👥", "#4fae6a", "Spread across accounts", `${s.accountsToday} different ${s.accountsToday === 1 ? "account" : "accounts"} today, not hammering one thread`)}
    ${row("✅", "#4fae6a", "Keep replies relevant", "Review the context, use a civil tone, and avoid repetitive replies. These are local guides, not guarantees about X enforcement.")}
    ${row("🖐️", "#c68a4e", "You stay in control", "Type your reply in X with Goobi's reference, then review and post yourself. Goobi never clicks Reply, fills the composer, or submits. Manual typing does not guarantee X will not flag a reply.")}
  </div>`;
}

let postingImportState: { kind: "loading" | "error"; message: string } | null = null;

function postingPattern(model: PersonalPostingModel, id: string): PostingPatternStat | undefined {
  return model.patterns.find((pattern) => pattern.id === id);
}

function postingImportStateHTML(): string {
  if (!postingImportState) return "";
  const role = postingImportState.kind === "error" ? "alert" : "status";
  return `<div class="model-import-state ${postingImportState.kind}" role="${role}">${postingImportState.kind === "loading" ? `<span class="spin" aria-hidden="true"></span>` : ""}<span>${esc(postingImportState.message)}</span></div>`;
}

/** A compact evidence receipt: what was imported, what cleared the sample gate, and where it is used. */
function personalPostingModelHTML(d: ViewData): string {
  const model = d.postingModel;
  const active = postingModelIsActive(model, d.xMyHandle);
  const chooser = `<input class="sr-only" id="xanalyticscsv" type="file" accept=".csv,text/csv" aria-describedby="xanalyticshelp"/><button class="btn${model ? "" : " primary"}" data-action="choose-posting-csv" ${postingImportState?.kind === "loading" ? "disabled" : ""}>${postingImportState?.kind === "loading" ? "Reading locally…" : model ? "Replace CSV" : "Choose X analytics CSV"}</button>`;
  if (!model) return `<div class="li" style="display:block">
    <div class="posting-receipt" aria-label="Personal posting model status">
      <div class="receipt-step"><span>Imported</span><b>Waiting for CSV</b></div>
      <div class="receipt-arrow" aria-hidden="true">→</div>
      <div class="receipt-step"><span>Learned</span><b>Sample-gated patterns</b></div>
      <div class="receipt-arrow" aria-hidden="true">→</div>
      <div class="receipt-step"><span>Applied</span><b>Ideas + Spark</b></div>
    </div>
    <div class="dim" id="xanalyticshelp" style="font-size:10.5px;line-height:1.5;margin:9px 0">Export Account analytics → Content from X, then import the CSV here. Goobi stores only aggregate counts and rates in Chrome local storage. Those aggregates go to Claude only when you click Ideas or draft with Community Spark enabled (the default; it can be turned off in the draft panel); raw rows are never saved or uploaded.</div>
    ${chooser}${postingImportStateHTML()}
  </div>`;

  const patterns = model.recommendations.patterns.map((id) => postingPattern(model, id)).filter((item): item is PostingPatternStat => !!item);
  const learned = patterns.length ? patterns.map((item) => item.label).join(" + ") : "No structure cleared the gate";
  const dateRange = model.range.from && model.range.to ? `${model.range.from} → ${model.range.to}` : "date range unavailable";
  const mismatch = !active ? `<div class="model-warning">Paused: this model belongs to @${esc(model.ownerHandle)}, but the saved handle is ${d.xMyHandle ? `@${esc(d.xMyHandle.replace(/^@+/, ""))}` : "empty"}. Save the matching handle or replace the CSV.</div>` : "";
  const chips = patterns.map((item) => `<span class="model-chip" title="${item.posts} posts · ${item.followsPer1k.toFixed(1)} follows per 1K impressions · ${item.confidence} correlation">${esc(item.label)} · ${item.confidence}</span>`).join("");
  return `<div class="li" style="display:block">
    <div class="posting-receipt${active ? " ready" : " paused"}" aria-label="Personal posting model status">
      <div class="receipt-step"><span>Imported</span><b>${model.rows.toLocaleString()} rows</b></div>
      <div class="receipt-arrow" aria-hidden="true">→</div>
      <div class="receipt-step"><span>Learned</span><b>${esc(learned)}</b></div>
      <div class="receipt-arrow" aria-hidden="true">→</div>
      <div class="receipt-step"><span>Applied</span><b>${active ? "Ideas + Spark" : "Paused"}</b></div>
    </div>
    ${mismatch}
    <div class="model-chips">${chips || `<span class="model-chip muted">Exploratory only</span>`}</div>
    <div class="model-facts">
      <span><b>${model.originals.posts}</b> originals</span><span><b>${model.replies.posts}</b> replies</span><span><b>${model.originals.impressions.toLocaleString()}</b> original impressions</span>
    </div>
    <div class="dim" id="xanalyticshelp" style="font-size:10.5px;line-height:1.5;margin-top:7px">@${esc(model.ownerHandle)} · ${dateRange}. ${model.recommendations.originalLength ? `Original prior: ${model.recommendations.originalLength} characters. ` : ""}${model.recommendations.replyLength ? `Community Spark prior: ${model.recommendations.replyLength}. ` : ""}Historical correlation only. Raw rows were discarded; these aggregates go to Claude only for Ideas or drafts with Community Spark enabled.</div>
    <div style="display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap">${chooser}<button class="act danger" data-action="clear-posting-model">Clear model</button></div>${postingImportStateHTML()}
  </div>`;
}

function linkedInActivityTime(at: number): string {
  const date = new Date(at);
  const today = new Date();
  if (dayKeyOf(at) === dayKeyOf(today.getTime())) {
    return `Today, ${date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
  }
  const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
  if (dayKeyOf(at) === dayKeyOf(yesterday.getTime())) {
    return `Yesterday, ${date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
  }
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** A local LinkedIn receipt only. It deliberately makes no platform-verification claim. */
function linkedInActivityHTML(activity: ViewData["liActivity"]): string {
  const recent = activity.recent.length
    ? `<div style="margin-top:8px" aria-label="Recent LinkedIn comments">${activity.recent.map((entry) => `<div style="display:flex;justify-content:space-between;gap:10px;padding:3px 0;font-size:10.5px"><span class="trunc" style="color:var(--t1)">${esc(entry.author)}</span><time class="dim" datetime="${new Date(entry.at).toISOString()}" style="white-space:nowrap">${esc(linkedInActivityTime(entry.at))}</time></div>`).join("")}</div>`
    : `<div class="dim" style="font-size:10.5px;margin-top:8px">No LinkedIn comments recorded yet.</div>`;
  return `<div style="margin-top:10px;border:.5px solid rgba(67,137,202,.3);border-radius:10px;padding:9px 10px;background:rgba(7,18,31,.25)" aria-label="LinkedIn activity receipt">
    <div style="display:flex;align-items:baseline;justify-content:space-between;gap:10px">
      <span class="name" style="font-size:11.5px">LinkedIn activity receipt</span>
      <span class="field-hint">local receipt · not platform verified</span>
    </div>
    <div style="display:flex;gap:8px;margin-top:8px">
      <div style="flex:1;background:var(--row);border-radius:8px;padding:7px 8px"><b style="font-size:17px;color:var(--t1)">${activity.pending}</b><div class="dim" style="font-size:9.5px;margin-top:2px">in review</div></div>
      <div style="flex:1;background:var(--row);border-radius:8px;padding:7px 8px"><b style="font-size:17px;color:var(--t1)">${activity.today}</b><div class="dim" style="font-size:9.5px;margin-top:2px">commented today</div></div>
      <div style="flex:1;background:var(--row);border-radius:8px;padding:7px 8px"><b style="font-size:17px;color:var(--t1)">${activity.total}</b><div class="dim" style="font-size:9.5px;margin-top:2px">commented total</div></div>
    </div>
    ${recent}
    <div class="dim" style="font-size:9.5px;line-height:1.4;margin-top:7px">“Copy &amp; review” immediately records Commented and removes the opportunity. This is a local workflow shortcut, not proof that LinkedIn received the comment. Undo is available in the LinkedIn dock.</div>
  </div>`;
}

/** Readiness gates shared by the header pill and the X panel. */
export function xReadiness(d: ViewData) {
  const analysisReady = !d.jev.selected || (d.jev.fastAnalysis && d.jev.hasKey);
  const providersReady = d.hasKey && analysisReady;
  const setupReady = providersReady && d.xConsent && !!d.xNiche.trim();
  const liStrategyConfigured = Boolean(d.liStrategy.vertical || d.liStrategy.reputationThesis || d.liStrategy.targetAudiences.length || d.liStrategy.targetContexts.length || d.liStrategy.contributionLanes.length || d.liStrategy.avoidTopics.length);
  const liProfileReady = liStrategyConfigured || Boolean(d.xNiche.trim());
  const liSetupReady = providersReady && d.liConsent && liProfileReady;
  return { analysisReady, providersReady, setupReady, liStrategyConfigured, liProfileReady, liSetupReady };
}

export function renderXTab(d: ViewData): string {
  const { analysisReady, setupReady, liStrategyConfigured, liProfileReady, liSetupReady } = xReadiness(d);
  const providerObservedAge = d.twttrMeter?.providerObservedAt != null ? Math.max(0, Date.now() - d.twttrMeter.providerObservedAt) : undefined;
  const providerObservedLabel = providerObservedAge == null ? "" : providerObservedAge < 60 * 60_000
    ? `${Math.max(1, Math.round(providerObservedAge / 60_000))}m ago`
    : `${Math.round(providerObservedAge / (60 * 60_000))}h ago`;
  const schedulerRate = d.twttrMeter?.schedulerRatePerSecond ?? 9;
  const schedulerRateLabel = schedulerRate > 0 && schedulerRate < 0.01 ? "<0.01" : schedulerRate.toFixed(schedulerRate < 1 ? 2 : 1);
  const schedulerPausedFor = d.twttrMeter?.schedulerPausedUntil != null
    ? Math.max(0, Math.ceil((d.twttrMeter.schedulerPausedUntil - Date.now()) / 1000))
    : 0;
  const done = d.dailyFive?.done.length ?? 0;
  const picks = d.dailyFive?.picks ?? [];
  const intro = d.xPaused ? "Resume to check posts. Scans may use paid API calls."
    : done === 5 ? "You’re done for today. Your next five start tomorrow."
    : picks.length ? "Select a post to read it. Open the list on X to draft or skip."
    : d.dailyFive?.refreshedAt ? "No fresh matches yet. Browse a little further on X and scan again."
    : d.xMyHandle ? "Start with the posts on your feed. As your history grows, returning commenters get priority."
    : "Open X to find up to five posts on your feed. Save your handle under X data &amp; history to see the list here too.";
  return `<div id="view-x">
  ${setupReady && d.xEnabled ? `<section class="setup" aria-label="Daily Five">
    <div class="row-flex between"><h1 class="setup-title">Daily Five</h1><span class="pill">${d.xPaused ? "Paused" : `${done} of 5 done`}</span></div>
    <div class="setup-sub">${intro}</div>
    ${picks.length ? `<ol class="panel-picks" start="${done + 1}">${picks.map(p => `<li><a href="https://x.com/${esc(p.author)}/status/${p.id}" target="_blank" rel="noopener noreferrer"><strong>@${esc(p.author)}</strong><span dir="auto">${esc(p.text)}</span></a></li>`).join("")}</ol>` : ""}
    <button class="btn primary onboarding-next" data-action="${d.xPaused ? "resume-x" : "open-daily-five"}">${d.xPaused ? "Resume and open Daily Five" : "Open Daily Five on X"}</button>
    ${d.hasTwttrKey && !d.xPaused && done < 5 ? `<p class="field-hint">One Daily Five check can use up to 24 X data lookups and score up to 18 additional posts.</p>` : ""}
  </section>` : `<div class="setup">
    <h1 class="setup-title">${setupReady ? "X copilot is off" : "Set up Daily Five"}</h1>
    <div class="setup-sub">${setupReady ? "Turn on the X copilot below to find posts and request drafts. Your providers charge for API usage." : !analysisReady ? "Review your Jev settings or switch to Claude only." : "Connect your own Anthropic API key and set your focus. API usage is billed separately."}</div>
    ${!setupReady ? `<button class="btn primary onboarding-next" data-action="x-onboarding-reopen">Guided X setup</button>` : ""}
  </div>`}
  <div class="panel-tools"><button class="act" data-action="local-mode">Free mode</button>${setupReady ? `<button class="act" data-action="x-onboarding-reopen">Guided X setup</button>` : ""}</div>
  <div class="sec"><h2>X reply copilot</h2><label class="switch" title="${d.xConsent ? "Turn the X copilot on or off" : "Review and accept the data disclosure first"}"><input type="checkbox" id="xon" aria-label="X reply copilot" ${d.xEnabled ? "checked" : ""} ${d.xConsent ? "" : "disabled"}/><span class="track"><span class="knob"></span></span></label></div>
  <details class="fold" id="claude-setup"${d.hasKey && d.xConsent ? "" : " open"}>
    <summary>Claude &amp; X data use <span class="field-hint">${d.hasKey && d.xConsent ? "key saved" : "required"}</span></summary>
    <div class="list"><div class="li" style="display:block">
    ${d.xConsent ? "" : `<div class="data-disclosure"><b>Before Goobi reads X</b>Goobi reads posts from the X website. X may restrict accounts using third-party tools. Enable only if authorized. Scans and drafts use your paid API access. While the copilot is on, public post text, author handles, your saved focus, and saved product names/descriptions are sent to Anthropic automatically as you scroll. With X data connected, Daily Five can also check up to 12 public timelines on RapidAPI and send up to 18 recent posts to your analysis provider. With separately enabled Jev fast analysis, post/context, author details, and focus go to TypeSafe instead; products are excluded so Goobi can score reply opportunities. Reply drafts and Ideas send the selected public content plus your voice, SOUL.md, and context only when you click;<details class="fold"><summary>Optional tools and local storage</summary>Optional X-data features send handles and search queries to RapidAPI. An imported analytics CSV is parsed locally and its raw rows are discarded; only aggregate pattern/length evidence is sent to Claude when you click Ideas or draft with Community Spark enabled (the default; it can be turned off in the draft panel). Activity, drafts, goals, SOUL.md, and the aggregate model stay in Chrome local storage; Goobi has no analytics or production server.</details><label class="data-consent"><input type="checkbox" id="xdataconsent"/> <span>I agree to this data use.</span></label>${d.hasKey ? `<button class="btn primary" data-action="accept-x-data" style="margin-top:9px">Agree and enable</button>` : ""}</div>`}
    ${d.hasKey ? `<div class="ready-line"><span class="ready-check">✓ Anthropic API key saved</span><button class="act danger" data-action="clear-key">Remove key</button></div>` : `<label class="field" for="xkeyinput" style="margin-top:12px">Claude for drafts <span class="field-hint">— Anthropic API key</span></label><div class="input-action"><input class="control" id="xkeyinput" type="password" placeholder="sk-ant-..." autocomplete="off" aria-describedby="xkeyhelp"/><button class="btn primary" data-action="save-x-key">Connect Claude + enable X</button></div><div class="field-hint" id="xkeyhelp" style="display:block;margin-top:6px">Stored locally in Chrome. Only Anthropic receives it.</div>`}
    </div></div>
  </details>

  <details class="fold profile-fold" id="shared-conversation-profile"${setupReady ? "" : " open"}>
    <summary>Focus and voice <span class="field-hint">${d.xNiche.trim() ? "saved" : "which conversations matter to you?"}</span></summary>
  <div class="list">
    <div class="li" style="display:block">
      <label class="field" for="xniche">Your topics <span class="field-hint">— also available to LinkedIn if you enable it</span></label>
      <textarea class="control" id="xniche" rows="2" placeholder="AI SaaS, indie founders, practical build lessons…">${esc(d.xNiche)}</textarea>
    </div>
    <details class="fold" id="conversation-voice"><summary>Voice and creative brief <span class="field-hint">optional</span></summary>
    <div class="li" style="display:block">
      <label class="field" for="xvoice">Shared conversation voice <span class="field-hint">— cross-platform fallback style</span></label>
      <textarea class="control" id="xvoice" rows="3" placeholder="Paste replies you're proud of, or describe your tone…">${esc(d.xVoice)}</textarea>
    </div>
    <div class="li" style="display:block">
      <label class="field" for="xsoul">Shared SOUL.md <span class="field-hint">— your digital brain: beliefs, stories, lessons, and approved language</span></label>
      <textarea class="control soul-control" id="xsoul" rows="9" maxlength="6000" spellcheck="true" placeholder="# What I believe&#10;- Specific beats polished&#10;&#10;# What I have earned the right to talk about&#10;- …">${esc(d.xSoul)}</textarea>
      <div class="soul-foot"><span>Voice controls style. Save the ideas you want to be known for, real stories, and phrases you stand behind. Goobi adapts them into drafts for your review. Keep tentative ideas labeled; replace template prompts with your own material.</span><button class="act" data-action="soul-template">${d.xSoul.trim() ? "Replace with template" : "Start with template"}</button></div>
    </div>
    </details>
    <div class="li"><button class="btn primary" data-action="save-x">Save focus and voice</button></div>
  </div>
  </details>

  <details class="fold" id="x-data-settings">
    <summary>X data &amp; history <span class="field-hint">${d.hasTwttrKey ? "key saved" : "optional"}</span></summary>
    <div class="list">
    <div class="li" style="display:block">
      <label class="field" for="twttrkey">RapidAPI key <span class="field-hint">— for reach, search &amp; voice learning</span></label>
      <input class="control" id="twttrkey" type="password" autocomplete="off" placeholder="${d.hasTwttrKey ? "Stored — leave blank to keep, or paste a new key" : "x-rapidapi-key from RapidAPI"}" value=""/>
      ${d.hasTwttrKey ? `<div class="dim" style="font-size:10.5px;margin-top:4px;color:var(--green)">✓ Key stored. The field stays blank for safety — leave it blank to keep the saved key.</div>` : ""}
      <div class="dim" style="font-size:10.5px;margin-top:6px">Optional service from twitter241 on RapidAPI. Save X data with a key to verify your handle and allow automatic paid lookups of public profiles, timelines and replies. This third-party access may risk account restrictions. Use only with authorization. The handle alone is free to save.</div>
      ${d.twttrMeter ? `<div class="dim" style="font-size:10.5px;margin-top:6px">Local safety meter (UTC month): <b style="color:var(--t1)">${fmtData(d.twttrMeter.bytes)}</b> observed response-byte estimate · ${d.twttrMeter.requests.toLocaleString()} network calls.</div>
      <div class="dim" style="font-size:10.5px;margin-top:3px">${d.twttrMeter.providerRequestLimit != null && d.twttrMeter.providerRequestsRemaining != null
        ? `Provider plan last observed${providerObservedLabel ? ` ${providerObservedLabel}` : ""}: <b style="color:var(--t1)">${d.twttrMeter.providerRequestsRemaining.toLocaleString()}</b> / ${d.twttrMeter.providerRequestLimit.toLocaleString()} requests remaining.`
        : "Provider quota headers have not been observed yet."} See your RapidAPI dashboard for current request limits and bandwidth fees.</div>
      <div class="dim" style="font-size:10.5px;margin-top:3px">Smart throttle: <b style="color:var(--t1)">${schedulerRateLabel} req/s</b> now · ${d.twttrMeter.schedulerActive ?? 0} active · ${d.twttrMeter.schedulerQueueDepth ?? 0} waiting${schedulerPausedFor ? ` · provider reset wait ${schedulerPausedFor}s` : ""}. Every X-data read shares this queue; clicks jump ahead, background work still gets a fair lane, and concurrency is capped at 8.${d.twttrMeter.providerRateLimit != null && d.twttrMeter.providerRateRemaining != null ? ` Provider window: ${d.twttrMeter.providerRateRemaining.toLocaleString()} / ${d.twttrMeter.providerRateLimit.toLocaleString()} remaining.` : ""}</div>` : ""}
    </div>
    <div class="li" style="display:block">
      <label class="field" for="xmyhandle">Your X handle <span class="field-hint">— for reach ranking &amp; voice learning</span></label>
      <div class="input-action">
        <input class="control" id="xmyhandle" placeholder="@yourhandle" autocomplete="off" spellcheck="false" value="${esc(d.xMyHandle)}"/>
        <button class="btn primary" data-action="save-x-data">Save X data</button>
      </div>
      <div class="actions"><a class="btn" href="community.html" target="_blank" rel="noopener">Best bets · Who comes back ↗</a>${d.hasTwttrKey ? `<button class="act danger" data-action="remove-x-data">Remove RapidAPI key</button>` : ""}</div>
      ${d.hasTwttrKey && d.xMyHandle && d.xEnabled && !d.xPaused ? `<div class="field-hint">Learn your style from up to 200 public X replies. Refreshes weekly when you open Goobi on X. You can pause in Best bets.</div>
      <button class="btn" data-action="learn-voice">Learn my voice</button>` : ""}
      <div style="display:flex;align-items:center;gap:8px;margin-top:8px">
        <label class="field-hint" for="xpremium" style="white-space:nowrap">X Premium tier</label>
        <select class="control" id="xpremium" style="flex:1">
          <option value="" ${d.xPremium === "" ? "selected" : ""}>(not set)</option>
          <option value="free" ${d.xPremium === "free" ? "selected" : ""}>Free</option>
          <option value="premium" ${d.xPremium === "premium" ? "selected" : ""}>Premium</option>
          <option value="premium+" ${d.xPremium === "premium+" ? "selected" : ""}>Premium+</option>
        </select>
      </div>
      <div class="dim" style="font-size:10.5px;margin-top:4px">Optional context for your account.</div>
    </div>
    </div>
  </details>

  <details class="fold" id="jev-analysis-settings"${d.jev.selected && !analysisReady ? " open" : ""}>
    <summary>Jev analysis <span class="field-hint">${d.jev.selected ? !d.jev.fastAnalysis ? "review data use" : d.jev.hasKey ? "connected · Claude drafts" : "key needed" : "optional"}</span></summary>
    <div class="list"><div class="li" style="display:block">
      <div class="data-disclosure"><b>Jev finds conversations. Claude writes your replies.</b> Enable Jev to analyze your feed with TypeSafe. Analysis sends visible X/LinkedIn post text, public X posts retrieved for Daily Five, quoted context, displayed author details, your shared focus, and LinkedIn thesis to TypeSafe while the copilot scans. Jev selects opportunities; Claude writes comments when you click Draft. Jev errors stay visible; there is no automatic Claude fallback. This toggle does not send SOUL.md, personal facts, drafts, voice, or own-post history to Jev.
        <label class="data-consent"><input id="jevanalysis" type="checkbox" ${d.jev.fastAnalysis ? "checked" : ""}/> <span>Use Jev only for analysis. I agree to this TypeSafe data use.</span></label>
      </div>
      <label class="field" for="jevkey">TypeSafe API key <span class="field-hint">${d.jev.hasKey ? "— saved locally" : ""}</span></label>
      <input class="control" id="jevkey" type="password" autocomplete="off" placeholder="${d.jev.hasKey ? "Leave blank to keep saved key" : "Paste your TypeSafe key"}"/>
      <details class="fold" id="jev-review-settings"><summary>Optional draft review <span class="field-hint">${d.jev.enabled ? "on" : "off"}</span></summary>
      <p>Optional comment review is separate. Jev checks requested X replies and LinkedIn comments for unsupported experience, conflicts with your POV, and empty contributions. Observation mode records potential issues without changing or blocking drafts. Its judgments can be wrong.</p>
      <div class="data-disclosure" style="margin-top:10px">When enabled, each requested comment draft sends the selected post/context, final draft, SOUL.md, supplied personal facts (including a LinkedIn Real detail when provided), and bounded own-post history to TypeSafe. Comment review does not send ambient feed scans, DMs, voice samples, or browser history. Goobi keeps only the latest 50 review summaries locally, with no post, draft, or personal-detail text. Review may add up to four seconds; provider failures leave the draft unchanged.
        <label class="data-consent"><input id="jevconsent" type="checkbox" ${d.jev.enabled ? "checked" : ""}/> <span>I agree to this TypeSafe data use and want observation mode enabled.</span></label>
      </div>
      <div class="field-hint" style="margin-top:8px">${d.jev.observations.length ? `${d.jev.observations.filter(o => o.status === "reviewed").length} completed · ${d.jev.observations.filter(o => o.status === "reviewed" && o.flags?.length).length} with potential issues · ${d.jev.observations.filter(o => o.status === "unavailable").length} unavailable. These are model observations, not verified mistakes.` : "No reviews recorded yet."}</div>
      ${d.jev.observations.slice(-5).reverse().map(o => `<div class="field-hint" style="margin-top:5px">${o.platform === "linkedin" ? "LinkedIn" : "X"} · ${Number.isFinite(o.at) ? esc(new Date(o.at).toLocaleString()) : "Unknown time"} · ${o.status === "reviewed" ? `${Math.max(0, Math.round(o.latencyMs || 0))} ms · ${o.flags?.length ? esc(o.flags.join(", ")) : "No high confidence flags"}` : `Unavailable (${esc(o.error || "unknown")})`}</div>`).join("")}
      <button class="act" data-action="clear-jev-reviews" style="margin-top:8px">Clear summaries</button>
      </details>
      <div class="actions" style="margin-top:10px"><button class="btn primary" data-action="save-jev">Save Jev settings</button>${d.jev.hasKey ? `<button class="act" data-action="remove-jev">Disconnect Jev</button>` : ""}</div>
      <div class="field-hint" style="margin-top:6px">${d.jev.selected ? analysisReady ? "Feed analysis uses Jev. Claude is still required for drafts." : "Jev is selected, but analysis is paused until its key and consent are saved." : "Claude is selected for analysis and drafts. Jev starts only after you agree and save."}</div>
    </div></div>
  </details>

  <details class="fold" id="linkedin-setup">
    <summary>Add LinkedIn <span class="field-hint">${d.liEnabled ? "enabled" : "optional"}</span></summary>
  <div class="sec"><h2>LinkedIn comment copilot</h2><label class="switch" title="${!d.liConsent ? "Review and accept the LinkedIn data disclosure first" : !liProfileReady ? "Set the LinkedIn comment thesis or shared focus before turning on LinkedIn" : "Turn the LinkedIn copilot on or off"}"><input type="checkbox" id="lion" aria-label="LinkedIn comment copilot" ${d.liEnabled ? "checked" : ""} ${d.liConsent ? "" : "disabled"}/><span class="track"><span class="knob"></span></span></label></div>
  <div class="setup" style="background:linear-gradient(145deg,rgba(10,102,194,.14),rgba(214,154,92,.035));border-color:rgba(67,137,202,.35)">
    <div class="setup-title" style="display:flex;align-items:center;gap:8px"><span aria-hidden="true" style="display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:5px;background:#0a66c2;color:white;font:700 13px system-ui">in</span>${liSetupReady ? d.liEnabled ? "LinkedIn is ready" : "LinkedIn is off" : !liProfileReady ? "Set your LinkedIn thesis" : "Add LinkedIn comments"}</div>
    <div class="setup-sub">${liSetupReady && !d.liEnabled ? "Setup is done. Turn on the switch above to use Goobi on LinkedIn." : liSetupReady ? "Open LinkedIn to find worthwhile professional conversations. Goobi drafts from your LinkedIn voice first, copies comments, and leaves every Comment control and composer untouched." : !liProfileReady ? "Define who matters, which posts are worth joining, and what you can add—or use the shared focus as a fallback." : d.hasKey ? "LinkedIn uses its comment thesis, shared focus/SOUL when available, and optional comment voice. Its consent and activity ledger stay separate from X." : "Connect Claude here or in the X setup above. Your key stays in this browser and calls Anthropic directly."}</div>
    ${d.liConsent ? `<div class="ready-line"><span class="ready-check">✓ LinkedIn data use accepted</span><span class="field-hint">draft + copy only</span></div>` : `<div class="data-disclosure"><b>Before Goobi reads LinkedIn</b>Goobi reads the LinkedIn website and adds a panel. LinkedIn may restrict accounts using third-party tools. Enable only if authorized. Scans and drafts use your paid API access. While this copilot is on, post text visible in your LinkedIn feed, the displayed author name, bounded visible headline/person-or-company/connection-label context, your saved focus, and your LinkedIn comment thesis are sent to Anthropic automatically as you scroll (or TypeSafe when you separately enable Jev fast analysis) so Goobi can score post fit, person fit, and a truthful contribution. When you request a draft, the selected feed post, the same author context and thesis, Goobi's fit guidance, your shared focus, shared voice, LinkedIn voice, SOUL.md, and steer are sent to Anthropic; redrafting also sends your edited draft. If you add a Real detail, it is sent only for that draft and is not stored. Saved thesis and LinkedIn voice stay in Chrome local storage. Clicking Copy &amp; review immediately records a local Commented activity mark and removes the opportunity; Goobi cannot verify that LinkedIn received the comment, and Undo remains available. LinkedIn activity stays in its own Chrome local ledger. Goobi does not fetch profiles, read messages, click Comment, fill a composer, submit, react, connect, or follow.<label class="data-consent"><input type="checkbox" id="lidataconsent"/> <span>I agree to this LinkedIn data use.</span></label>${d.hasKey ? `<button class="btn primary" data-action="accept-li-data" style="margin-top:9px">${liProfileReady ? "Agree and enable" : "Agree + set thesis"}</button>` : `<label class="field" for="likeyinput" style="margin-top:10px">Anthropic API key</label><div class="input-action"><input class="control" id="likeyinput" type="password" placeholder="sk-ant-..." autocomplete="off"/><button class="btn primary" data-action="save-li-key">${liProfileReady ? "Connect + enable" : "Connect + set thesis"}</button></div>`}</div>`}
    <div class="ready-line"><span class="${liProfileReady ? "ready-check" : "field-hint"}">${liStrategyConfigured ? "✓ LinkedIn thesis set" : d.xNiche.trim() ? "✓ Shared focus available as fallback" : "LinkedIn thesis or shared focus required"}</span><button class="${liProfileReady ? "act" : "btn primary"}" data-action="focus-li-strategy" aria-controls="linkedin-comment-thesis">${liStrategyConfigured ? "Edit thesis" : "Set LinkedIn thesis"}</button></div>
    ${linkedInActivityHTML(d.liActivity)}
  </div>

  <details class="fold profile-fold" id="linkedin-comment-thesis"${liStrategyConfigured ? "" : " open"}>
    <summary>LinkedIn comment thesis <span class="field-hint">${liStrategyConfigured ? "person + post strategy saved" : "decide who and what deserves attention"}</span></summary>
    <div class="list">
      <div class="li" style="display:block">
        <label class="field" for="listrategyvertical">Your professional arena</label>
        <input class="control" id="listrategyvertical" maxlength="120" value="${esc(d.liStrategy.vertical)}" placeholder="AI SaaS products for small B2B teams"/>
      </div>
      <div class="li" style="display:block">
        <label class="field" for="listrategyreputation">What should people remember you for?</label>
        <textarea class="control" id="listrategyreputation" rows="2" maxlength="240" placeholder="Practical builder judgment: implementation details, tradeoffs, and lessons from shipping.">${esc(d.liStrategy.reputationThesis)}</textarea>
      </div>
      <div class="li" style="display:block">
        <label class="field" for="listrategyaudiences">People or organizations worth meeting <span class="field-hint">— one audience per line</span></label>
        <textarea class="control" id="listrategyaudiences" rows="4" placeholder="AI SaaS founders&#10;Product and engineering leaders&#10;B2B operators working on adoption">${esc(d.liStrategy.targetAudiences.join("\n"))}</textarea>
        <div class="field-hint" style="margin-top:6px">Goobi only treats a role as known when the visible post supports it. It never fetches the profile.</div>
      </div>
      <div class="li" style="display:block">
        <label class="field" for="listrategycontexts">Posts worth joining <span class="field-hint">— one situation per line</span></label>
        <textarea class="control" id="listrategycontexts" rows="4" placeholder="Build breakdowns and postmortems&#10;Activation, retention, or pricing experiments&#10;Customer workflow friction">${esc(d.liStrategy.targetContexts.join("\n"))}</textarea>
      </div>
      <div class="li" style="display:block">
        <label class="field" for="listrategylanes">Ways you can contribute credibly <span class="field-hint">— one per line</span></label>
        <textarea class="control" id="listrategylanes" rows="4" placeholder="Add an implementation detail&#10;Name a boundary condition&#10;Ask one decision-relevant question">${esc(d.liStrategy.contributionLanes.join("\n"))}</textarea>
      </div>
      <div class="li" style="display:block">
        <label class="field" for="listrategyavoid">Stay out of <span class="field-hint">— exclusions always win</span></label>
        <textarea class="control" id="listrategyavoid" rows="3" placeholder="Generic announcements&#10;Politics or culture-war threads&#10;Claims outside my expertise">${esc(d.liStrategy.avoidTopics.join("\n"))}</textarea>
      </div>
      <div class="li" style="display:block">
        <div class="field">Protect relationship variety</div>
        <div class="goal-inputs">
          <label><span>Cooldown hours</span><input class="control" id="listrategycooldown" type="number" min="24" max="336" value="${d.liStrategy.relationship.sameAuthorCooldownHours}"/></label>
          <label><span>Max / 7 days</span><input class="control" id="listrategymax7" type="number" min="1" max="7" value="${d.liStrategy.relationship.maxSameAuthor7d}"/></label>
          <label><span>Max / 30 days</span><input class="control" id="listrategymax30" type="number" min="1" max="20" value="${d.liStrategy.relationship.maxSameAuthor30d}"/></label>
        </div>
        <label class="data-consent" style="margin-top:8px"><input type="checkbox" id="listrategyoneauthor" ${d.liStrategy.relationship.oneActivePostPerAuthor ? "checked" : ""}/> <span>Show one best active post per author</span></label>
        <div style="display:flex;gap:8px;margin-top:10px"><button class="btn primary" data-action="save-li-strategy">Save LinkedIn thesis</button>${liStrategyConfigured ? `<button class="btn" data-action="clear-li-strategy">Clear thesis</button>` : ""}</div>
      </div>
    </div>
  </details>

  <details class="fold"><summary>LinkedIn comment voice <span class="field-hint">optional</span></summary><div class="list">
    <div class="li" style="display:block">
      <label class="field" for="livoice">LinkedIn comment voice <span class="field-hint">— optional · takes priority on LinkedIn</span></label>
      <textarea class="control" id="livoice" rows="4" maxlength="2400" spellcheck="true" placeholder="Describe how you want to sound here, or paste 2–5 LinkedIn comments you are proud of…">${esc(d.liVoice)}</textarea>
      <div class="field-hint" style="margin-top:6px">Used as style evidence only, never as proof that you have a job, client, result, or experience mentioned in an example. Stored locally and sent only when you request a LinkedIn draft.</div>
    </div>
    <div class="li"><button class="btn primary" data-action="save-x">Save voice</button></div>
  </div></details>
  </details>

  <details class="fold" id="x-extra-tools">
    <summary>Extra X tools <span class="field-hint">goals, products, data and progress</span></summary>
    <details class="fold"><summary>Daily goals <span class="field-hint">optional</span></summary><div class="list">
    <div class="li" style="display:block">
      <div class="field">X daily goals <span class="field-hint">— X only · zero turns a goal off</span></div>
      <div class="goal-inputs two">
        <label><span>Replies</span><input class="control" id="xgoalreplies" type="number" min="0" max="30" inputmode="numeric" value="${d.dailyGoals.replies}"/></label>
        <label><span>Posts</span><input class="control" id="xgoalposts" type="number" min="0" max="5" inputmode="numeric" value="${d.dailyGoals.posts}"/></label>
      </div>
      <div class="field-hint" style="margin-top:7px">The X dock counts verified replies and detected/marked posts. Safety limits still win over goals.</div>
      <button class="btn primary" data-action="save-x" style="margin-top:10px">Save goals</button>
    </div>
    </div></details>
  <details class="fold">
    <summary>X reply personalization <span class="field-hint">X-only products &amp; draft defaults</span></summary>
    <div class="list">
    <div class="li" style="display:block">
      <div class="field">X products <span class="field-hint">— X only · name, link &amp; a one-liner each</span></div>
      <div id="prodrows">${(d.products.length ? d.products : [undefined]).map((p) => productRow(p)).join("")}</div>
      <button class="btn" data-action="add-product" style="padding:6px 11px;font-size:12px">+ Add product</button>
      <div class="field-hint" style="margin-top:6px">On a “drop your product” post, the copilot tags the best-fit product and drafts with it.</div>
    </div>
    <div class="li" style="display:block">
      <div class="field">Draft defaults <span class="field-hint">— what each draft opens with</span></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <label class="sr-only" for="xdefangle">Default reply angle</label><select class="control" id="xdefangle" style="flex:1;min-width:130px">
          <option value="">Angle: Auto (per post)</option>
          ${REPLY_ANGLES.map((a) => `<option value="${a.id}" ${d.xDefaultAngle === a.id ? "selected" : ""}>Angle: ${esc(a.label)}</option>`).join("")}
        </select>
        ${d.products.some((p) => p.name) ? `<label class="sr-only" for="xdefproduct">Default product</label><select class="control" id="xdefproduct" style="flex:1;min-width:130px">
          <option value="">Product: Auto (best fit)</option>
          ${d.products.filter((p) => p.name).map((p) => `<option value="${esc(p.name)}" ${d.xDefaultProduct === p.name ? "selected" : ""}>Product: ${esc(p.name)}</option>`).join("")}
        </select>` : ""}
      </div>
    </div>
    </div>
  </details>

  <details class="fold"${d.postingModel ? " open" : ""}>
    <summary>X personal posting model <span class="field-hint">${d.postingModel ? `${d.postingModel.rows.toLocaleString()} rows · ${postingModelIsActive(d.postingModel, d.xMyHandle) ? "active" : "paused"}` : "your X CSV · local aggregates only"}</span></summary>
    <div class="list">${personalPostingModelHTML(d)}</div>
  </details>

  <details class="fold"${d.safety.level !== "healthy" ? " open" : ""}>
    <summary>X progress &amp; account safety <span class="field-hint">${d.replyStats.week} replies this week · ${esc(d.safety.label)}</span></summary>
    <div class="list">${replyShowcaseHTML(d.replyStats)}${accountSafetyHTML(d.safety)}</div>
  </details>

  <details class="fold">
    <summary>X measured outcomes <span class="field-hint">${d.outcomes.state !== "ready" ? "still learning · min-N gated" : d.outcomes.settled > 0 ? `angles · sources · lanes · accounts · timing, from ${d.outcomes.settled} settled ${d.outcomes.settled === 1 ? "reply" : "replies"}` : "replies mapped · settled outcomes pending"}</span></summary>
    <div class="list">${measuredOutcomesHTML(d.outcomes)}</div>
  </details>

  <div class="dim" style="font-size:10.5px;margin:6px 2px 2px">Honesty gate: every learning panel stays silent below its minimum sample size — Goobi shows nothing rather than guessing.</div>
  <details class="fold">
    <summary>X data diagnostics <span class="field-hint">why X learning panels may be quiet</span></summary>
    <div class="list">${signalHealthHTML(d.signals)}</div>
  </details>
  <div class="actions"><button class="btn primary" data-action="save-x">Save extra settings</button></div>
  </details>
  <div class="note" style="margin-top:6px">${ICON.lock}<div>On x.com, ${d.jev.selected ? analysisReady ? "Jev analyzes timeline text; Claude writes requested comments" : "Jev analysis is paused until you finish its setup; Claude writes requested comments" : "Claude analyzes timeline text and writes requested comments"}. You type in X with a reference and post manually. Goobi never clicks Reply, fills X's composer, or submits. Finishing the typing challenge does not mark a reply as posted.</div></div>
  </div>`;
}

/** Best-effort: resolve the user's own follower count and store it, so the
 *  on-page dock can size the "in reach" sweet-spot. Never throws. */
async function resolveMyFollowers(handle: string): Promise<void> {
  try {
    const res = await send<{ ok?: boolean; data?: unknown }>({ type: "TWTTR_GET", path: "user", query: { username: handle }, intent: true });
    const u = res?.ok ? parseUser(res.data) : null;
    if (u) await chrome.storage.local.set({ [CONFIG.X_MY_FOLLOWERS_KEY]: u.followers });
  } catch { /* best-effort */ }
}

/** LinkedIn stays off after consent until it has a focus. True when saving the first one completes
 *  setup, so the copilot can start. Once a focus exists, the on/off switch belongs to the user. */
async function finishesLinkedInSetup(): Promise<boolean> {
  const s = await chrome.storage.local.get([CONFIG.LI_DATA_CONSENT_KEY, CONFIG.ANTHROPIC_KEY_KEY, CONFIG.X_NICHE_KEY, CONFIG.LI_STRATEGY_KEY]);
  return s[CONFIG.LI_DATA_CONSENT_KEY] === LI_CONSENT_VERSION && Boolean(s[CONFIG.ANTHROPIC_KEY_KEY])
    && !String(s[CONFIG.X_NICHE_KEY] || "").trim() && !linkedInStrategyConfigured(s[CONFIG.LI_STRATEGY_KEY]);
}

/** X-panel actions. Returns true when the action belongs to this panel. */
export async function handleXAction(action: string, el: HTMLElement, refresh: () => Promise<void>): Promise<boolean> {
  switch (action) {
    case "save-jev": {
      const key = (document.getElementById("jevkey") as HTMLInputElement | null)?.value.trim();
      const fastAnalysis = (document.getElementById("jevanalysis") as HTMLInputElement | null)?.checked === true;
      const enabled = (document.getElementById("jevconsent") as HTMLInputElement | null)?.checked === true;
      const stored = await chrome.storage.local.get(CONFIG.TYPESAFE_KEY_KEY);
      if ((enabled || fastAnalysis) && !key && !stored[CONFIG.TYPESAFE_KEY_KEY]) { toast("Add your TypeSafe key to enable Jev."); return true; }
      await chrome.storage.local.set({
        ...(key ? { [CONFIG.TYPESAFE_KEY_KEY]: key } : {}),
        [CONFIG.ANALYSIS_PROVIDER_KEY]: fastAnalysis ? "jev" : "claude",
        [CONFIG.JEV_ANALYSIS_CONSENT_KEY]: fastAnalysis ? "v1" : "",
        [CONFIG.JEV_REVIEW_MODE_KEY]: enabled ? "shadow" : "off",
        [CONFIG.JEV_REVIEW_CONSENT_KEY]: enabled ? JEV_CONSENT_VERSION : "",
      });
      await refresh();
      toast(fastAnalysis ? "Jev analyzes opportunities. Claude writes comments." : "Claude analyzes opportunities and writes comments.");
      break;
    }
    case "clear-jev-reviews": {
      await chrome.storage.local.remove(CONFIG.JEV_REVIEW_LOG_KEY);
      await refresh();
      toast("Review summaries cleared.");
      break;
    }
    case "remove-jev": {
      // Keep an explicit empty value so local seeding cannot reconnect this key.
      await chrome.storage.local.set({ [CONFIG.ANALYSIS_PROVIDER_KEY]: "claude", [CONFIG.JEV_ANALYSIS_CONSENT_KEY]: "", [CONFIG.JEV_REVIEW_MODE_KEY]: "off", [CONFIG.JEV_REVIEW_CONSENT_KEY]: "", [CONFIG.TYPESAFE_KEY_KEY]: "" });
      await chrome.storage.local.remove(CONFIG.JEV_REVIEW_LOG_KEY);
      await refresh();
      toast("Jev disconnected.");
      break;
    }
    case "save-li-key": {
      const input = document.getElementById("likeyinput") as HTMLInputElement | null;
      const val = input?.value.trim();
      if (!val) { toast("Paste your Anthropic key first."); return true; }
      const consent = document.getElementById("lidataconsent") as HTMLInputElement | null;
      const gate = await chrome.storage.local.get([CONFIG.LI_DATA_CONSENT_KEY, CONFIG.X_NICHE_KEY, CONFIG.LI_STRATEGY_KEY]);
      const alreadyConsented = gate[CONFIG.LI_DATA_CONSENT_KEY] === LI_CONSENT_VERSION;
      if (!alreadyConsented && !consent?.checked) { toast("Review the LinkedIn data disclosure and agree before connecting Claude."); return true; }
      const hasProfile = Boolean(String(gate[CONFIG.X_NICHE_KEY] || "").trim()) || linkedInStrategyConfigured(gate[CONFIG.LI_STRATEGY_KEY]);
      await chrome.storage.local.set({ [CONFIG.ANTHROPIC_KEY_KEY]: val, [CONFIG.LI_DATA_CONSENT_KEY]: LI_CONSENT_VERSION, [CONFIG.LI_COPILOT_KEY]: hasProfile });
      await refresh();
      toast(hasProfile ? "LinkedIn connected and ready." : "Key and consent saved. LinkedIn stays off — set your comment thesis next.");
      break;
    }
    case "save-x-key": {
      const input = document.getElementById("xkeyinput") as HTMLInputElement | null;
      const val = input?.value.trim();
      if (!val) { toast("Paste your Anthropic key first."); return true; }
      const consent = document.getElementById("xdataconsent") as HTMLInputElement | null;
      const alreadyConsented = (await chrome.storage.local.get(CONFIG.X_DATA_CONSENT_KEY))[CONFIG.X_DATA_CONSENT_KEY] === "v1";
      if (!alreadyConsented && !consent?.checked) { toast("Review the X data disclosure and agree before connecting Claude."); return true; }
      await chrome.storage.local.set({ [CONFIG.ANTHROPIC_KEY_KEY]: val, [CONFIG.X_DATA_CONSENT_KEY]: "v1", [CONFIG.X_COPILOT_KEY]: true });
      await refresh();
      toast("Claude connected — set your focus, then reload X. Voice is optional.");
      break;
    }
    case "accept-x-data": {
      const consent = document.getElementById("xdataconsent") as HTMLInputElement | null;
      if (!consent?.checked) { toast("Check the agreement box first."); return true; }
      await chrome.storage.local.set({ [CONFIG.X_DATA_CONSENT_KEY]: "v1", [CONFIG.X_COPILOT_KEY]: true });
      await refresh();
      toast("X data use accepted — reload X to start Goobi.");
      break;
    }
    case "accept-li-data": {
      const consent = document.getElementById("lidataconsent") as HTMLInputElement | null;
      if (!consent?.checked) { toast("Check the agreement box first."); return true; }
      const profile = await chrome.storage.local.get([CONFIG.X_NICHE_KEY, CONFIG.LI_STRATEGY_KEY]);
      const hasProfile = Boolean(String(profile[CONFIG.X_NICHE_KEY] || "").trim()) || linkedInStrategyConfigured(profile[CONFIG.LI_STRATEGY_KEY]);
      await chrome.storage.local.set({ [CONFIG.LI_DATA_CONSENT_KEY]: LI_CONSENT_VERSION, [CONFIG.LI_COPILOT_KEY]: hasProfile });
      await refresh();
      toast(hasProfile ? "LinkedIn data use accepted — the copilot is ready." : "LinkedIn data use accepted. The copilot stays off — set your comment thesis next.");
      break;
    }
    case "focus-li-strategy": {
      const setup = document.getElementById("linkedin-setup") as HTMLDetailsElement | null;
      if (setup) setup.open = true;
      const profile = document.getElementById("linkedin-comment-thesis") as HTMLDetailsElement | null;
      if (profile) profile.open = true;
      const arena = document.getElementById("listrategyvertical") as HTMLInputElement | null;
      if (arena) {
        arena.focus();
        arena.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      }
      break;
    }
    case "reset-pace": {
      await chrome.storage.local.set({ [CONFIG.X_PACE_RESET_KEY]: Date.now() });
      await refresh();
      toast("Goobi's local pace meter reset. Reply history and X's own limits were not reset.");
      break;
    }
    case "soul-template": {
      const ta = document.getElementById("xsoul") as HTMLTextAreaElement | null;
      if (!ta) break;
      if (ta.value.trim() && !window.confirm("Replace your current SOUL.md with the starter template?")) break;
      ta.value = SOUL_TEMPLATE; ta.focus(); ta.scrollIntoView({ block: "center" });
      break;
    }
    case "choose-posting-csv": {
      (document.getElementById("xanalyticscsv") as HTMLInputElement | null)?.click();
      break;
    }
    case "save-li-strategy": {
      const value = (id: string): string => (document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null)?.value ?? "";
      const strategy = normalizeLinkedInStrategy({
        vertical: value("listrategyvertical"),
        reputationThesis: value("listrategyreputation"),
        targetAudiences: value("listrategyaudiences"),
        targetContexts: value("listrategycontexts"),
        contributionLanes: value("listrategylanes"),
        avoidTopics: value("listrategyavoid"),
        relationship: {
          sameAuthorCooldownHours: value("listrategycooldown"),
          maxSameAuthor7d: value("listrategymax7"),
          maxSameAuthor30d: value("listrategymax30"),
          oneActivePostPerAuthor: (document.getElementById("listrategyoneauthor") as HTMLInputElement | null)?.checked !== false,
        },
      });
      const started = linkedInStrategyConfigured(strategy) && await finishesLinkedInSetup();
      await chrome.storage.local.set({ [CONFIG.LI_STRATEGY_KEY]: strategy, ...(started ? { [CONFIG.LI_COPILOT_KEY]: true } : {}) });
      await refresh();
      toast(started ? "LinkedIn comment thesis saved. The LinkedIn copilot is on." : "LinkedIn comment thesis saved. Visible opportunities will be rescored for person and post fit.");
      break;
    }
    case "clear-li-strategy": {
      await chrome.storage.local.remove(CONFIG.LI_STRATEGY_KEY);
      await refresh();
      toast("LinkedIn comment thesis cleared. Shared focus remains available as a fallback.");
      break;
    }
    case "clear-posting-model": {
      if (!window.confirm("Clear the aggregate personal posting model? You can rebuild it later by importing the CSV again.")) break;
      await chrome.storage.local.remove(CONFIG.X_POSTING_MODEL_KEY);
      postingImportState = null;
      await refresh();
      toast("Personal posting model cleared. No post history was deleted from X.");
      break;
    }
    case "save-x": {
      const niche = (document.getElementById("xniche") as HTMLTextAreaElement | null)?.value ?? "";
      const voice = (document.getElementById("xvoice") as HTMLTextAreaElement | null)?.value ?? "";
      const liVoice = ((document.getElementById("livoice") as HTMLTextAreaElement | null)?.value ?? "").trim().slice(0, 2_400);
      const soul = normalizeSoul((document.getElementById("xsoul") as HTMLTextAreaElement | null)?.value ?? "");
      const dailyGoals = normalizeDailyGoals({
        replies: (document.getElementById("xgoalreplies") as HTMLInputElement | null)?.value,
        posts: (document.getElementById("xgoalposts") as HTMLInputElement | null)?.value,
      });
      const defAngle = (document.getElementById("xdefangle") as HTMLSelectElement | null)?.value ?? "";
      const defProduct = (document.getElementById("xdefproduct") as HTMLSelectElement | null)?.value ?? "";
      const prev = await chrome.storage.local.get([CONFIG.LI_STRATEGY_KEY, CONFIG.X_NICHE_KEY]);
      const startsLinkedIn = Boolean(niche.trim()) && await finishesLinkedInSetup();
      const set: Record<string, unknown> = { [CONFIG.X_NICHE_KEY]: niche, [CONFIG.X_VOICE_KEY]: voice, [CONFIG.LI_VOICE_KEY]: liVoice, [CONFIG.X_SOUL_KEY]: soul, [CONFIG.X_DAILY_GOALS_KEY]: dailyGoals, [CONFIG.X_DEFAULT_ANGLE_KEY]: defAngle, [CONFIG.X_DEFAULT_PRODUCT_KEY]: defProduct };
      if (startsLinkedIn) set[CONFIG.LI_COPILOT_KEY] = true;
      // Clearing the focus stops both copilots. Saving other settings before one exists changes no switch.
      const clearedFocus = !niche.trim() && Boolean(String(prev[CONFIG.X_NICHE_KEY] || "").trim());
      if (clearedFocus) {
        set[CONFIG.X_COPILOT_KEY] = false;
        if (!linkedInStrategyConfigured(prev[CONFIG.LI_STRATEGY_KEY])) set[CONFIG.LI_COPILOT_KEY] = false;
      }
      await chrome.storage.local.set(set);
      const products = await saveProducts();
      toast(`${startsLinkedIn ? "Conversation settings saved. The LinkedIn copilot is on" : niche.trim() ? "Conversation settings saved" : clearedFocus ? "Focus cleared. The X copilot is off" : linkedInStrategyConfigured(prev[CONFIG.LI_STRATEGY_KEY]) ? "Settings saved. LinkedIn uses its comment thesis" : "Settings saved. LinkedIn stays off until you add a comment thesis"}${products.length ? ` (${products.length} X product${products.length === 1 ? "" : "s"})` : ""}.`);
      await refresh(); // re-render so the product favicon previews update
      break;
    }
    case "remove-x-data": {
      await chrome.storage.local.set({ [CONFIG.TWTTR_KEY_KEY]: "" });
      await refresh();
      toast("RapidAPI key removed. Your local history is unchanged.");
      break;
    }
    case "save-x-data": {
      const key = (document.getElementById("twttrkey") as HTMLInputElement).value.trim();
      const handle = (document.getElementById("xmyhandle") as HTMLInputElement).value.trim().replace(/^@/, "");
      const premium = (document.getElementById("xpremium") as HTMLSelectElement).value;
      if (handle && !/^[a-z0-9_]{1,15}$/i.test(handle)) { toast("Enter an X handle such as @alex, without a profile link."); return true; }
      const prev = await chrome.storage.local.get([CONFIG.X_MY_HANDLE_KEY, CONFIG.TWTTR_KEY_KEY, CONFIG.X_DATA_CONSENT_KEY, CONFIG.X_COPILOT_KEY, CONFIG.X_PAUSED_KEY]);
      const enabled = prev[CONFIG.X_DATA_CONSENT_KEY] === "v1" && prev[CONFIG.X_COPILOT_KEY] !== false && prev[CONFIG.X_PAUSED_KEY] !== true;
      const changed = handle.toLowerCase() !== String(prev[CONFIG.X_MY_HANDLE_KEY] || "").toLowerCase();
      if (key && !handle) { toast("Enter your X handle to check the RapidAPI key."); return true; }
      if (key && !enabled) { toast("Enable and resume the X copilot before connecting RapidAPI."); return true; }
      if (key) {
        const result = await send<ConnectionResult>({ type: "CHECK_TWTTR", candidate: key, username: handle });
        if (!result?.ok) { toast(connectionMessage(result) + " Settings unchanged."); return true; }
      }
      await chrome.storage.local.set({
        [CONFIG.X_MY_HANDLE_KEY]: handle, [CONFIG.X_PREMIUM_KEY]: premium,
        ...(changed ? { [CONFIG.X_MY_FOLLOWERS_KEY]: 0 } : {}),
      });
      if (enabled && handle && (key || (changed && prev[CONFIG.TWTTR_KEY_KEY]))) void resolveMyFollowers(handle);
      await refresh();
      toast(key ? "X data connected. Open Best bets to check reply history." : "X data settings saved.");
      break;
    }
    case "learn-voice": {
      const btn = el as HTMLButtonElement;
      const handle = (document.getElementById("xmyhandle") as HTMLInputElement).value.trim().replace(/^@/, "");
      const saved = await chrome.storage.local.get(CONFIG.X_MY_HANDLE_KEY);
      if (!handle || handle !== saved[CONFIG.X_MY_HANDLE_KEY] || (document.getElementById("twttrkey") as HTMLInputElement).value.trim()) {
        toast("Save X data before learning your voice."); return true;
      }
      const orig = btn.textContent;
      btn.disabled = true; btn.textContent = "Reading…";
      toast(`Reading @${handle}'s recent replies…`);
      try {
        const result = await send<VoiceResult>({type:"LEARN_REPLY_VOICE",username:handle});
        if (!result?.ok || !result.profile) { toast(connectionMessage(result)); return true; }
        const p = result.profile;
        toast(`Learned from ${p.samples} replies by @${p.owner}. Median length ${p.medianWords} words. See Best bets for details.`);
      } catch {
        toast("Voice-learning failed. Check your RapidAPI key.");
      } finally {
        btn.disabled = false; btn.textContent = orig ?? "Learn my voice";
      }
      break;
    }
    case "add-product": {
      document.getElementById("prodrows")?.insertAdjacentHTML("beforeend", productRow());
      (document.querySelector("#prodrows .prodrow:last-child .pname") as HTMLInputElement | null)?.focus();
      break;
    }
    case "del-product": {
      el.closest(".prodrow")?.remove();
      await saveProducts(); // persist immediately so it can't reappear on reopen
      toast("Product removed.");
      break;
    }
    default: return false;
  }
  return true;
}

/** X-panel file inputs and copilot toggles. Returns true when the input belongs to this panel. */
export async function handleXChange(target: HTMLInputElement, refresh: () => Promise<void>): Promise<boolean> {
  if (target.id === "xanalyticscsv") {
    const file = target.files?.[0];
    if (!file) return true;
    try {
      if (file.size > 10 * 1024 * 1024) { postingImportState = { kind: "error", message: "That CSV is over 10 MB. Export a shorter X analytics range and retry." }; await refresh(); return true; }
      const saved = await chrome.storage.local.get([CONFIG.X_MY_HANDLE_KEY, CONFIG.X_POSTING_MODEL_KEY]);
      const handle = ((saved[CONFIG.X_MY_HANDLE_KEY] as string) || "").trim().replace(/^@+/, "");
      if (!handle) { postingImportState = { kind: "error", message: "Set and save your X handle before importing analytics." }; await refresh(); return true; }
      if (isPersonalPostingModel(saved[CONFIG.X_POSTING_MODEL_KEY]) && !window.confirm("Replace the current personal posting model with this CSV?")) return true;
      postingImportState = { kind: "loading", message: "Reading and aggregating the CSV in this browser…" };
      await refresh();
      const model = buildPersonalPostingModel(await file.text(), handle);
      await chrome.storage.local.set({ [CONFIG.X_POSTING_MODEL_KEY]: model });
      postingImportState = null;
      await refresh();
      toast(`Model ready: ${model.originals.posts} originals and ${model.replies.posts} replies learned for @${model.ownerHandle}.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not read that analytics CSV.";
      postingImportState = { kind: "error", message };
      await refresh();
      toast(message);
    } finally {
      target.value = ""; // allow selecting the same export again after a correction
    }
  } else if (target.id === "xon") {
    if (target.checked) {
      const gate = await chrome.storage.local.get([CONFIG.X_DATA_CONSENT_KEY, CONFIG.ANTHROPIC_KEY_KEY]);
      if (gate[CONFIG.X_DATA_CONSENT_KEY] !== "v1") {
        target.checked = false; toast("Review and accept the X data disclosure first."); return true;
      }
      if (!gate[CONFIG.ANTHROPIC_KEY_KEY]) {
        target.checked = false; toast("Add your Anthropic key before turning on the X copilot."); return true;
      }
    }
    await chrome.storage.local.set({ [CONFIG.X_COPILOT_KEY]: target.checked });
    await refresh();
    toast(target.checked ? "X copilot on — reload x.com to apply." : "X copilot off — reload x.com.");
  } else if (target.id === "lion") {
    if (target.checked) {
      const gate = await chrome.storage.local.get([CONFIG.LI_DATA_CONSENT_KEY, CONFIG.ANTHROPIC_KEY_KEY, CONFIG.X_NICHE_KEY, CONFIG.LI_STRATEGY_KEY]);
      if (gate[CONFIG.LI_DATA_CONSENT_KEY] !== LI_CONSENT_VERSION) {
        target.checked = false; toast("Review and accept the LinkedIn data disclosure first."); return true;
      }
      if (!gate[CONFIG.ANTHROPIC_KEY_KEY]) {
        target.checked = false; toast("Add your Anthropic key before turning on the LinkedIn copilot."); return true;
      }
      if (!String(gate[CONFIG.X_NICHE_KEY] || "").trim() && !linkedInStrategyConfigured(gate[CONFIG.LI_STRATEGY_KEY])) {
        target.checked = false;
        await chrome.storage.local.set({ [CONFIG.LI_COPILOT_KEY]: false });
        toast("Set your LinkedIn comment thesis or shared focus before turning on the LinkedIn copilot.");
        return true;
      }
    }
    await chrome.storage.local.set({ [CONFIG.LI_COPILOT_KEY]: target.checked });
    await refresh();
    toast(target.checked ? "LinkedIn copilot on." : "LinkedIn copilot off.");
  } else return false;
  return true;
}
