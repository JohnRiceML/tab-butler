import { CONFIG } from "./config";

export type OverlayKind = "dock" | "draft";
export interface OverlaySize { width: number; height?: number }
export interface OverlayPosition { x: number; y: number }
const keys = { dock: CONFIG.X_DOCK_SIZE_KEY, draft: CONFIG.X_DRAFT_SIZE_KEY };
const positionKeys = { dock: CONFIG.X_DOCK_POSITION_KEY, draft: CONFIG.X_DRAFT_POSITION_KEY };
const defaults = { dock: { width: 380, height: 520 }, draft: { width: 320, height: 480 } };
const sizes: Partial<Record<OverlayKind, OverlaySize>> = {};
const positions: Partial<Record<OverlayKind, OverlayPosition>> = {};
const frames = new Map<HTMLElement, { apply: () => void; dispose: () => void }>();
let listening = false;
let resizing = false;
let moving = false;

export function validOverlayPosition(value: unknown): OverlayPosition | undefined {
  if (!value || typeof value !== "object") return;
  const pos = value as OverlayPosition;
  if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return;
  return { x: pos.x, y: pos.y };
}

export function fitOverlayPosition(pos: OverlayPosition, size: { width: number; height: number }, viewport: { width: number; height: number }): OverlayPosition {
  const clamp = (value: number, max: number) => Math.round(Math.max(18, Math.min(value, max - 18)));
  return { x: clamp(pos.x, viewport.width - size.width), y: clamp(pos.y, viewport.height - size.height) };
}

export function validOverlaySize(value: unknown): OverlaySize | undefined {
  if (!value || typeof value !== "object") return;
  const size = value as OverlaySize;
  if (!Number.isFinite(size.width) || size.width <= 0 || (size.height !== undefined && (!Number.isFinite(size.height) || size.height <= 0))) return;
  return { width: size.width, ...(size.height !== undefined ? { height: size.height } : {}) };
}

/** Clamp the display, not the saved preference, so a smaller window never destroys a preferred size. */
export function fitOverlaySize(kind: OverlayKind, saved: OverlaySize | undefined, viewport: { width: number; height: number }): { width: number; height?: number; maxHeight: number } {
  const maxWidth = Math.max(1, viewport.width - 36);
  const maxHeight = Math.max(1, viewport.height - 36);
  const clamp = (n: number, min: number, max: number) => Math.round(Math.max(Math.min(min, max), Math.min(n, max)));
  return {
    width: clamp(saved?.width ?? defaults[kind].width, 280, maxWidth),
    ...(saved?.height !== undefined ? { height: clamp(saved.height, 240, maxHeight) } : {}),
    maxHeight: saved?.height !== undefined ? maxHeight : Math.min(defaults[kind].height, maxHeight),
  };
}

export function draggedOverlaySize(kind: OverlayKind, start: OverlaySize & { height: number }, dx: number, dy: number): OverlaySize {
  return { width: start.width + (kind === "dock" ? dx : -dx), height: start.height - dy };
}

export async function loadOverlaySizes(): Promise<void> {
  try {
    const store = await chrome.storage.local.get([...Object.values(keys), ...Object.values(positionKeys)]);
    for (const kind of ["dock", "draft"] as const) {
      sizes[kind] = validOverlaySize(store[keys[kind]]);
      positions[kind] = validOverlayPosition(store[positionKeys[kind]]);
    }
  } catch { /* Compact defaults work even when storage is unavailable. */ }
}

function refreshFrames(): void {
  for (const [frame, handlers] of frames) {
    if (frame.isConnected) handlers.apply(); else { handlers.dispose(); frames.delete(frame); }
  }
}
export function isOverlayResizing(): boolean { return resizing || moving; }
export function disposeOverlayFrames(): void {
  window.removeEventListener("resize", refreshFrames);
  for (const handlers of frames.values()) handlers.dispose();
  frames.clear(); listening = false; resizing = false; moving = false;
}
export function resetOverlayPositions(kind?: OverlayKind): void {
  const selected = kind ? [kind] : ["dock", "draft"] as const;
  for (const item of selected) delete positions[item];
  refreshFrames();
  void chrome.storage.local.remove(selected.map(item => positionKeys[item])).catch(() => {});
}
export function resetOverlayLayout(): void { resetOverlayPositions(); resetOverlaySizes(); }
export function resetOverlaySizes(kind?: OverlayKind): void {
  const selected = kind ? [kind] : ["dock", "draft"] as const;
  for (const item of selected) delete sizes[item];
  refreshFrames();
  void chrome.storage.local.remove(selected.map(item => keys[item])).catch(() => {});
}

/** The grip is a sibling of the scrolling content, so it remains usable at every scroll position. */
export function overlayFrame(content: HTMLElement, kind: OverlayKind): HTMLElement {
  const frame = document.createElement("div");
  frame.style.cssText = "position:relative;min-width:0;container-type:inline-size;container-name:goobi-overlay;";
  const grip = document.createElement("button");
  grip.type = "button";
  grip.dataset.focusKey = `resize-${kind}`;
  const label = kind === "dock" ? "reply dock" : "draft panel";
  grip.setAttribute("aria-label", `Resize ${label}. Use arrow keys; Enter resets this panel.`);
  grip.title = `Drag to resize ${label}. Arrow keys also resize. Double-click or Enter to reset this panel.`;
  grip.textContent = "⤢";
  grip.style.cssText = `position:absolute;top:-7px;${kind === "dock" ? "right" : "left"}:-7px;width:24px;height:24px;padding:0;z-index:5;border:1px solid #765637;border-radius:7px;background:#221c15;color:#d69a5c;cursor:${kind === "dock" ? "nesw" : "nwse"}-resize;touch-action:none;font:16px/1 system-ui;`;
  content.style.boxSizing = "border-box";
  content.style.overflow = "auto";
  const place = () => {
    const saved = positions[kind];
    if (!saved) { frame.style.position = "relative"; frame.style.left = ""; frame.style.top = ""; return; }
    const rect = content.getBoundingClientRect();
    const pos = fitOverlayPosition(saved, { width: rect.width, height: rect.height }, { width: window.innerWidth, height: window.innerHeight });
    frame.style.position = "fixed";
    frame.style.left = `${pos.x}px`; frame.style.top = `${pos.y}px`;
  };
  const apply = () => {
    const fit = fitOverlaySize(kind, sizes[kind], { width: window.innerWidth, height: window.innerHeight });
    frame.style.width = `${fit.width}px`;
    content.style.width = `${fit.width}px`;
    content.style.maxWidth = `${fit.width}px`;
    content.style.height = fit.height === undefined ? "" : `${fit.height}px`;
    content.style.maxHeight = `${fit.maxHeight}px`;
    place();
  };
  const savePosition = () => {
    if (positions[kind]) void chrome.storage.local.set({ [positionKeys[kind]]: positions[kind] }).catch(() => {});
  };
  const save = () => {
    const size = sizes[kind];
    if (size) void chrome.storage.local.set({ [keys[kind]]: size }).catch(() => {});
    savePosition();
  };
  const update = (requested: OverlaySize) => {
    const rect = content.getBoundingClientRect();
    const fit = fitOverlaySize(kind, requested, { width: window.innerWidth, height: window.innerHeight });
    sizes[kind] = { width: fit.width, height: fit.height };
    if (positions[kind]) positions[kind] = {
      x: rect.left + (kind === "draft" ? rect.width - fit.width : 0),
      y: rect.top + rect.height - (fit.height ?? rect.height),
    };
    apply();
  };
  let drag: { id: number; x: number; y: number; width: number; height: number } | undefined;
  grip.onpointerdown = (event) => {
    if (event.button !== 0) return;
    event.preventDefault(); event.stopPropagation();
    const rect = content.getBoundingClientRect();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, width: rect.width, height: rect.height };
    resizing = true;
    grip.setPointerCapture(event.pointerId);
  };
  grip.onpointermove = (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    event.preventDefault();
    update(draggedOverlaySize(kind, drag, event.clientX - drag.x, event.clientY - drag.y));
  };
  const finish = () => { if (drag) save(); drag = undefined; resizing = false; };
  grip.onpointerup = finish;
  grip.onpointercancel = finish;
  grip.onlostpointercapture = finish;
  grip.ondblclick = () => resetOverlaySizes(kind);
  grip.onkeydown = (event) => {
    if (event.key === "Enter") { event.preventDefault(); resetOverlaySizes(kind); return; }
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    const delta = event.shiftKey ? 40 : 10;
    const rect = content.getBoundingClientRect();
    update(draggedOverlaySize(kind, { width: rect.width, height: rect.height }, event.key === "ArrowLeft" ? -delta : event.key === "ArrowRight" ? delta : 0, event.key === "ArrowUp" ? -delta : event.key === "ArrowDown" ? delta : 0));
    save();
  };
  const header = content.querySelector<HTMLElement>(kind === "dock" ? ".dh" : ".h");
  if (header) {
    header.style.cursor = "grab"; header.style.touchAction = "none";
    header.tabIndex = 0; header.dataset.focusKey = `move-${kind}`;
    header.setAttribute("role", "group");
    header.setAttribute("aria-label", `Move ${label}. Drag the header or use arrow keys. Enter resets its position.`);
    header.title = "Drag to move. Arrow keys also move. Double-click or Enter to reset position.";
    let move: { id: number; x: number; y: number; left: number; top: number } | undefined;
    const interactive = (target: EventTarget | null) => target instanceof Element && target !== header && !!target.closest("button,input,textarea,a,select,[role=button]");
    const moveTo = (x: number, y: number) => {
      const rect = content.getBoundingClientRect();
      positions[kind] = fitOverlayPosition({ x, y }, rect, { width: window.innerWidth, height: window.innerHeight });
      place();
    };
    header.onpointerdown = event => {
      if (event.button !== 0 || interactive(event.target)) return;
      event.preventDefault(); event.stopPropagation();
      const rect = content.getBoundingClientRect();
      move = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
      moving = true; header.style.cursor = "grabbing"; header.setPointerCapture(event.pointerId);
    };
    header.onpointermove = event => {
      if (!move || move.id !== event.pointerId) return;
      moveTo(move.left + event.clientX - move.x, move.top + event.clientY - move.y);
    };
    const finishMove = () => { if (move) savePosition(); move = undefined; moving = false; header.style.cursor = "grab"; };
    header.onpointerup = finishMove; header.onpointercancel = finishMove; header.onlostpointercapture = finishMove;
    header.ondblclick = event => { if (!interactive(event.target)) resetOverlayPositions(kind); };
    header.onkeydown = event => {
      if (event.target !== header) return;
      if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); resetOverlayPositions(kind); return; }
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation();
      const rect = content.getBoundingClientRect(), step = event.shiftKey ? 40 : 10;
      moveTo(rect.left + (event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0), rect.top + (event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0));
      savePosition();
    };
  }
  frame.append(content, grip);
  refreshFrames(); // Drop detached frames after a dock repaint.
  const observer = new ResizeObserver(place); observer.observe(content);
  frames.set(frame, { apply, dispose: () => observer.disconnect() }); apply();
  if (!listening) { window.addEventListener("resize", refreshFrames); listening = true; }
  return frame;
}
