import type { DailyPick } from "../lib/daily-five";

/** Presentation only. Ranking, day boundaries and completion live in the dock. */
export type DailyFivePick = Pick<DailyPick, "id" | "author" | "name" | "avatar" | "text" | "postedAt" | "reason">;

export interface DailyFiveView {
  picks: readonly DailyFivePick[];
  done: number;
  loading: boolean;
  message?: string;
  heading?: string;
  sourceHint?: string;
  refreshDisabled?: boolean;
  scanPage?: boolean;
  undo?: { id: string; author: string; action: "done" | "skip"; restore: () => void };
  updatedAt?: number;
  selectedId?: string;
  onSelect?: (id: string) => void;
  onDraft: (id: string) => void;
  onSkip: (id: string) => void;
  onDone: (id: string) => void;
  onRefresh: () => void;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) {
  const el = document.createElement(tag);
  el.className = cls;
  if (text) el.textContent = text;
  return el;
}

function action(key: string, text: string, label: string, click: () => void) {
  const button = element("button", "five-btn", text);
  button.type = "button";
  button.dataset.focusKey = "five-" + key;
  button.title = label;
  button.setAttribute("aria-label", label);
  button.onclick = click;
  return button;
}

function age(time: number): string {
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60000));
  if (minutes < 1) return "now";
  if (minutes < 60) return minutes + "m";
  if (minutes < 1440) return Math.floor(minutes / 60) + "h";
  return Math.floor(minutes / 1440) + "d";
}

function portrait(author: string, avatar?: string) {
  const face = element("span", "five-face", author[0].toUpperCase());
  face.setAttribute("aria-hidden", "true");
  if (avatar && /^https:\/\/pbs\.twimg\.com\//i.test(avatar)) {
    const image = element("img", "five-photo");
    image.alt = "";
    image.referrerPolicy = "no-referrer";
    image.onerror = () => image.remove();
    image.src = avatar;
    face.append(image);
  }
  return face;
}

function postDetails(pick: DailyFivePick, handle: string, view: DailyFiveView) {
  const detail = element("div", "five-detail");
  detail.id = "five-post-" + pick.id;
  const post = element("a", "five-post");
  post.href = `https://x.com/${handle.slice(1)}/status/${pick.id}`;
  post.target = "_blank";
  post.rel = "noopener noreferrer";
  post.dataset.focusKey = detail.id;
  post.title = "Open " + handle + "’s post on X in a new tab";
  const excerpt = element("span", "five-excerpt", pick.text.trim() || "View post on X");
  excerpt.dir = "auto";
  const arrow = element("span", "five-arrow", "↗");
  arrow.setAttribute("aria-hidden", "true");
  post.append(excerpt, arrow);
  const actions = element("div", "five-actions");
  const draft = action("draft-" + pick.id, "Draft", "Draft a reply to " + handle, () => view.onDraft(pick.id));
  draft.className += " five-primary";
  actions.append(
    draft,
    action("skip-" + pick.id, "Skip", "Skip " + handle + " for today", () => view.onSkip(pick.id)),
    action("done-" + pick.id, "Mark done", "Mark " + handle + " as done for today without posting", () => view.onDone(pick.id)),
  );
  detail.append(post, actions, element("span", "five-hint", "Skip hides them today. Mark done counts without posting."));
  return detail;
}

export function buildDailyFive(view: DailyFiveView): HTMLElement {
  const root = element("section", "dl daily-five");
  root.setAttribute("aria-label", "Daily Five");
  const done = Math.min(5, Math.max(0, Math.trunc(view.done)));
  const bar = element("div", "five-bar");
  const track = element("span", "five-track");
  track.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 5; i++) track.append(element("span", i < done ? "five-filled" : ""));
  bar.append(track, element("strong", "five-count", `${done} of 5 done`));
  const undo = view.undo;
  if (undo) {
    const label = undo.action === "skip" ? "Undo skipping @" + undo.author : "Undo marking @" + undo.author + " done";
    const button = action(undo.action + "-" + undo.id, "Undo", label, undo.restore);
    button.className += " five-undo";
    bar.append(button);
  }
  if (done < 5) {
    if (!undo && view.updatedAt && !view.loading) {
      const elapsed = age(view.updatedAt);
      const updated = element("span", "five-updated", elapsed === "now" ? "Updated now" : `Updated ${elapsed} ago`);
      updated.title = new Date(view.updatedAt).toLocaleString();
      bar.append(updated);
    }
    const refresh = action("refresh", view.loading ? "Checking…" : view.scanPage ? "Scan page" : "Refresh",
      view.scanPage ? "Scan page for Daily Five with your analysis provider" : "Refresh Daily Five", view.onRefresh);
    refresh.title = view.scanPage ? "Check posts on this page again. Analysis charges may apply."
      : "Check recent timelines again. X data and analysis charges may apply.";
    refresh.disabled = view.loading || !!view.refreshDisabled;
    bar.append(refresh);
  }
  root.append(bar);

  const list = element("ol", "five-list");
  list.start = done + 1;
  const rows: { id: string; button: HTMLButtonElement; detail: HTMLElement }[] = [];
  function select(id: string) {
    for (const row of rows) {
      row.button.setAttribute("aria-expanded", String(row.id === id));
      row.button.setAttribute("aria-disabled", String(row.id === id));
      row.detail.hidden = row.id !== id;
    }
  }

  const authors = new Set<string>();
  for (const pick of view.picks) {
    if (rows.length >= 5 - done) break;
    const author = pick.author.trim().replace(/^@/, "");
    if (!/^[a-z0-9_]{1,15}$/i.test(author) || !/^[1-9]\d{0,24}$/.test(pick.id)) continue;
    if (authors.has(author.toLowerCase()) || rows.some(row => row.id === pick.id)) continue;
    authors.add(author.toLowerCase());

    const handle = "@" + author;
    const card = element("li", "five-card");
    const button = element("button", "five-summary");
    button.type = "button";
    button.dataset.focusKey = "five-select-" + pick.id;
    const rank = element("span", "five-rank", String(done + rows.length + 1));
    rank.setAttribute("aria-hidden", "true");
    const meta = element("span", "five-meta");
    const line = element("span", "five-author");
    line.append(element("strong", "five-handle", handle));
    if (pick.name && pick.name !== author) line.append(element("span", "five-name", pick.name));
    const reason = element("span", "five-reason", pick.reason);
    reason.title = pick.reason;
    meta.append(line, reason);
    button.append(rank, portrait(author, pick.avatar), meta);
    if (pick.postedAt) button.append(element("span", "five-age", age(pick.postedAt)));
    const detail = postDetails(pick, handle, view);
    button.setAttribute("aria-controls", detail.id);
    button.onclick = () => {
      if (!detail.hidden) return;
      select(pick.id);
      view.onSelect?.(pick.id);
      // A short or resized dock can still need a small internal scroll.
      if (card.offsetTop < root.scrollTop + bar.offsetHeight || card.offsetHeight > root.clientHeight - bar.offsetHeight) {
        root.scrollTop = Math.max(0, card.offsetTop - bar.offsetHeight);
      }
      else if (card.offsetTop + card.offsetHeight > root.scrollTop + root.clientHeight) {
        root.scrollTop = card.offsetTop + card.offsetHeight - root.clientHeight;
      }
    };
    rows.push({ id: pick.id, button, detail });
    card.append(button, detail);
    list.append(card);
  }

  const status = element("div", "five-status");
  status.setAttribute("role", "status");
  if (!rows.length) {
    status.className += " five-empty";
    if (done === 5) {
      status.append(element("strong", "", "That’s five for today"), element("span", "", "Come back tomorrow for your next picks."));
    } else {
      status.append(element("strong", "", view.heading || (view.loading ? "Finding your best bets…" : "No fresh picks yet")));
      status.append(element("span", "", view.message || (view.loading ? "Checking recent posts." : "Try refreshing in a few minutes.")));
    }
  } else {
    select(rows.find(row => row.id === view.selectedId)?.id ?? rows[0].id);
    root.append(list);
    if (view.message) status.textContent = view.message;
    else if (rows.length + done < 5) {
      status.textContent = view.loading ? "Looking for more picks…" : "Refresh later for more picks.";
    } else return root;
  }
  if (view.sourceHint && done < 5) status.append(element("span", "five-source", view.sourceHint));
  root.append(status);
  return root;
}
