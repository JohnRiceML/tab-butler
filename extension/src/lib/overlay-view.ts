/** Preserve the user's place through a synchronous shadow-root repaint. */
export function rememberOverlayView(root: ShadowRoot): () => void {
  const scrolls = [".d", ".dl", ".kmenu"].map(selector => ({
    selector, top: (root.querySelector(selector) as HTMLElement | null)?.scrollTop ?? 0,
  }));
  const focus = root.activeElement as HTMLElement | null;
  const key = focus?.dataset.focusKey;
  return () => {
    if (!root.host.isConnected) return;
    // An async repaint must never pull focus back from X or another panel.
    if (key && (document.activeElement === document.body || document.activeElement === root.host)) {
      const next = Array.from(root.querySelectorAll<HTMLElement>("[data-focus-key]"))
        .find(el => el.dataset.focusKey === key);
      next?.focus({ preventScroll: true });
    }
    for (const { selector, top } of scrolls) {
      const element = root.querySelector(selector) as HTMLElement | null;
      if (element) element.scrollTop = top;
    }
  };
}
