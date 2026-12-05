import { replyTypingProgress, typingCompletionEarned, typingGraphemes, updateReplyTypingState, type ReplyTypingState } from "../lib/reply-typing";

const EDITOR = '[data-testid="tweetTextarea_0"][contenteditable="true"]';
const ARTICLE = "article";
type ComposerContext = "match" | "ambiguous" | "other" | "standalone";
interface ReplySource { author: string; text: string }

function sourceText(text: string): string { return text.normalize("NFC").replace(/\s+/g, " ").trim(); }

/** The compact reply dialog omits its source permalink, but retains these fields. */
function articleSource(article: Element): ReplySource | null {
  const own = (node: Element) => {
    if (node.closest(ARTICLE) !== article || node.closest('[data-testid="quoteTweet"]') || node.closest('[data-testid="attachments"]')) return false;
    for (let parent = node.parentElement; parent && parent !== article; parent = parent.parentElement) {
      if (parent.getAttribute("role") === "link") return false;
    }
    return true;
  };
  const text = Array.from(article.querySelectorAll('[data-testid="tweetText"]')).find(own)?.textContent || "";
  const name = Array.from(article.querySelectorAll('[data-testid="User-Name"]')).find(own);
  let author = "";
  for (const link of Array.from(name?.querySelectorAll('a[href]') || [])) {
    const handle = link.getAttribute("href")?.match(/^\/([a-zA-Z0-9_]{1,15})\/?$/)?.[1];
    if (handle) { author = handle.toLowerCase(); break; }
  }
  author ||= name?.textContent?.match(/@([a-zA-Z0-9_]{1,15})\b/)?.[1].toLowerCase() || "";
  return author && sourceText(text) ? { author, text: sourceText(text) } : null;
}

function replyArticles(editor: HTMLElement, dialog: Element): Element[] {
  return Array.from(dialog.querySelectorAll(ARTICLE)).filter((article) => article.closest('[role="dialog"]') === dialog
    && !article.closest('[data-testid="quoteTweet"]') && !article.closest('[data-testid="attachments"]')
    && !article.contains(editor) && !!(article.compareDocumentPosition(editor) & 4));
}

function statusId(href: string): string | null {
  try { return new URL(href, "https://x.com").pathname.match(/^\/[^/]+\/status\/(\d+)\/?$/)?.[1] ?? null; }
  catch { return null; }
}

function articleId(article: Element): string | null {
  // Never treat a nested quoted post's link as this article's identity.
  const time = Array.from(article.querySelectorAll('a[href*="/status/"] time'))
    .find((node) => {
      if (node.closest(ARTICLE) !== article) return false;
      // X's canonical timestamp anchor itself has role=link. Only a wrapping
      // quoted-card link disqualifies it, not the timestamp's own anchor.
      for (let parent = node.closest("a")?.parentElement; parent && parent !== article; parent = parent.parentElement) {
        if (parent.getAttribute("role") === "link") return false;
      }
      return true;
    });
  return statusId(time?.closest("a")?.getAttribute("href") || "");
}

/** An editor is not a reply solely because a matching tweet exists elsewhere. */
export function replyComposerContext(editor: HTMLElement, postId: string, pathname: string): ComposerContext {
  if (!/^\d+$/.test(postId) || !editor.matches(EDITOR)) return "other";
  const dialog = editor.closest('[role="dialog"]');
  if (dialog) {
    // A reply dialog shows the source post before its editor. A standalone
    // quote-post composer shows its quoted card after the editor; do not bind it.
    const articles = replyArticles(editor, dialog);
    if (!articles.length) return "standalone";
    const ids = articles.map(articleId);
    if (ids.length === 1 && ids[0] === postId) return "match";
    if (ids.some(Boolean) && !ids.includes(postId)) return "other";
    return "ambiguous";
  }
  const routeId = statusId(pathname);
  if (routeId) {
    if (routeId !== postId || !editor.closest("main")) return "other";
    const parentArticle = editor.closest(ARTICLE);
    if (parentArticle && articleId(parentArticle) !== postId) return "other";
    return "match";
  }
  const parentArticle = editor.closest(ARTICLE);
  if (parentArticle) return articleId(parentArticle) === postId ? "ambiguous" : "other";
  return "standalone";
}

/** Read-only native editor companion. Never writes, focuses, clicks, or submits on X. */
export function mountReplyTyping(container: HTMLElement, options: { text: string; postId: string; author?: string; postText?: string; onText: (text: string) => void }): { dispose(): void } {
  const doc = container.ownerDocument;
  const section = doc.createElement("section"); section.className = "typing-game";
  section.setAttribute("aria-label", "Reply typing game");
  const heading = doc.createElement("div"); heading.className = "typing-heading"; heading.textContent = "Type your reply";
  const instructions = doc.createElement("p"); instructions.className = "typing-instructions";
  instructions.textContent = "Click X’s reply box and type the suggestion below. Make it your own as you go — there’s no timer.";
  const target = doc.createElement("div"); target.className = "typing-target";
  target.setAttribute("aria-label", `Suggested reply: ${options.text}`);
  const characters = typingGraphemes(options.text.normalize("NFC").replace(/\r\n?/g, "\n")).map((char) => {
    const span = doc.createElement("span"); span.className = "typing-char"; span.textContent = char; span.setAttribute("aria-hidden", "true"); target.append(span); return span;
  });
  const progress = doc.createElement("progress"); progress.className = "typing-progress"; progress.max = 100; progress.value = 0;
  progress.setAttribute("aria-label", "Suggested characters matched");
  const metrics = doc.createElement("div"); metrics.className = "typing-metrics";
  const status = doc.createElement("p"); status.className = "typing-status"; status.setAttribute("role", "status"); status.setAttribute("aria-live", "polite");
  const bind = doc.createElement("button"); bind.type = "button"; bind.className = "typing-bind"; bind.textContent = "Use focused reply box";
  const confirmation = doc.createElement("div"); confirmation.className = "typing-confirm"; confirmation.hidden = true;
  const confirmationText = doc.createElement("p"); confirmationText.textContent = `Confirm this box is replying to post ${options.postId}. Goobi will read only this reply’s text.`;
  const confirmActions = doc.createElement("div"); confirmActions.className = "typing-confirm-actions";
  const confirm = doc.createElement("button"); confirm.type = "button"; confirm.textContent = "Yes, use this reply box";
  const cancel = doc.createElement("button"); cancel.type = "button"; cancel.textContent = "Cancel";
  confirmActions.append(confirm, cancel); confirmation.append(confirmationText, confirmActions);
  section.append(heading, instructions, target, progress, metrics, status, bind, confirmation); container.append(section);

  let current: HTMLElement | null = null;
  let candidate: HTMLElement | null = null;
  let confirming: HTMLElement | null = null;
  let confirmed = false;
  let composing = false;
  let state: ReplyTypingState = { text: "", source: "typed" };
  let pastePending = false;
  let disposed = false;
  let lastReported = "";
  // This intent comes only from the user's native Reply click on the exact post.
  // It bridges X's portal transition without treating matching text elsewhere as proof.
  let replyIntent: { source: ReplySource; at: number; dialog?: Element; editor?: HTMLElement } | null = null;
  const pathname = () => doc.defaultView?.location.pathname || "";
  function context(editor: HTMLElement): ComposerContext {
    const kind = replyComposerContext(editor, options.postId, pathname());
    if (!replyIntent || (kind !== "ambiguous" && kind !== "standalone")) return kind;
    if (!replyIntent.editor && Date.now() - replyIntent.at > 15_000) { replyIntent = null; return kind; }
    const dialog = editor.closest('[role="dialog"]');
    if (!dialog || (replyIntent.dialog && replyIntent.dialog !== dialog) || (replyIntent.editor && replyIntent.editor !== editor)) return kind;
    // Remember the portal even while its source article is still loading, so
    // closing an incomplete dialog also retires this click intent.
    replyIntent.dialog = dialog;
    if (kind !== "ambiguous") return kind;
    const articles = replyArticles(editor, dialog);
    if (articles.length !== 1 || articleId(articles[0])) return kind;
    const source = articleSource(articles[0]);
    if (!source || source.author !== replyIntent.source.author || source.text !== replyIntent.source.text) return kind;
    replyIntent.dialog = dialog; replyIntent.editor = editor;
    return "match";
  }
  function editorFrom(node: EventTarget | null): HTMLElement | null {
    return node instanceof Element ? node.closest<HTMLElement>(EDITOR) : null;
  }
  function setStatus(message: string): void { if (status.textContent !== message) status.textContent = message; }
  function render(): void {
    const result = replyTypingProgress(options.text, state.text);
    characters.forEach((span, index) => { span.className = `typing-char is-${result.states[index] || "pending"}`; });
    progress.value = result.percent;
    metrics.textContent = `${result.matched} / ${result.total} matched · Current match: ${result.accuracy === null ? "—" : `${result.accuracy}%`}`;
    bind.hidden = !!current;
    section.classList.toggle("is-complete", !!current && typingCompletionEarned(options.text, state));
    if (!current) setStatus("Waiting for the reply box for this post.");
    else if (state.source === "pasted") setStatus("Pasted text · edit and review on X");
    else if (typingCompletionEarned(options.text, state)) setStatus("Reply ready — review and post on X");
    else if ((state.text && result.states.includes("error")) || result.typed > result.total) setStatus("Your own wording is welcome. Review and post when you’re ready.");
    else if (state.source === "existing") setStatus("Existing reply text · edit and review on X");
    else setStatus("Reply box connected. Type at your own pace.");
  }
  function read(source: ReplyTypingState["source"]): void {
    if (!current || composing) return;
    const renderedText = current.innerText ?? current.textContent ?? "";
    // DraftJS's empty <br> placeholder renders as one newline. It must not
    // turn a fresh typing attempt into preexisting text; keep real line breaks.
    const text = current.textContent === "" && /^\r?\n$/.test(renderedText) ? "" : renderedText;
    state = updateReplyTypingState(state, text, source);
    // Native editors often clear or disappear after posting. Preserve the last actual
    // nonempty reply for the user's separate manual posting confirmation.
    if (text.trim() && text !== lastReported) { lastReported = text; options.onText(text); }
    render();
  }
  function reset(): void {
    current = null; confirmed = false; composing = false; pastePending = false;
    state = { text: "", source: "typed" }; render();
  }
  function reconcile(): void {
    if (replyIntent && ((replyIntent.dialog && !replyIntent.dialog.isConnected) || (replyIntent.editor && !replyIntent.editor.isConnected))) replyIntent = null;
    if (current && !validCurrent()) {
      if (replyIntent?.editor === current) replyIntent = null;
      reset();
    }
  }
  function validCurrent(): boolean {
    if (!current?.isConnected) return false;
    const kind = context(current);
    return kind === "match" || (confirmed && kind === "ambiguous");
  }
  function connect(editor: HTMLElement, explicit = false, source: ReplyTypingState["source"] | null = "existing"): void {
    if (editor === current) return;
    current = editor; confirmed = explicit; composing = false; pastePending = false;
    state = { text: "", source: "typed" }; confirmation.hidden = true; confirming = null;
    if (source) read(source); else render();
  }
  function focus(event: Event): void {
    if (!event.isTrusted || disposed) return;
    const editor = editorFrom(event.target);
    if (!editor) return;
    candidate = editor;
    reconcile();
    const kind = context(editor);
    if (kind === "match") connect(editor);
    else if (!current) setStatus(kind === "ambiguous" ? "Check the target post, then choose Use focused reply box." : "Choose the reply box for the post shown above.");
  }
  function click(event: Event): void {
    if (!event.isTrusted || disposed) return;
    const node = event.target instanceof Element ? event.target : null;
    const reply = node?.closest('[data-testid="reply"]');
    if (reply) {
      replyIntent = null;
      const article = reply.closest(ARTICLE);
      if (article && articleId(article) === options.postId) {
        const hints = options.author && options.postText ? { author: options.author.replace(/^@/, "").toLowerCase(), text: sourceText(options.postText) } : null;
        const source = articleSource(article) || hints;
        if (source?.author && source.text) replyIntent = { source, at: Date.now() };
      }
      reconcile();
      return;
    }
    if (replyIntent?.dialog && node?.closest('[data-testid="app-bar-close"]')?.closest('[role="dialog"]') === replyIntent.dialog) {
      replyIntent = null; reconcile();
    }
    // Clicking an already focused editor does not emit another focusin event.
    focus(event);
  }
  function nativeEvent(event: Event): void {
    if (!event.isTrusted || disposed) return;
    const editor = editorFrom(event.target);
    if (!editor) return;
    candidate = editor;
    reconcile();
    // X can mount the source context after autofocus, or replace its editor.
    // Read the first input as typed, rather than marking it as preexisting text.
    if (editor !== current && context(editor) === "match") connect(editor, false, event.type === "paste" || event.type === "drop" ? "existing" : null);
    if (editor !== current) return;
    if (event.type === "compositionstart") { composing = true; return; }
    if (event.type === "compositionend") { composing = false; read(pastePending ? "pasted" : "typed"); pastePending = false; return; }
    if (event.type === "paste" || event.type === "drop") { pastePending = true; return; }
    if (event.type === "input") {
      if (composing || (event as InputEvent).isComposing) return;
      const inputType = (event as InputEvent).inputType;
      read(pastePending || inputType === "insertFromPaste" || inputType === "insertFromDrop" ? "pasted" : "typed"); pastePending = false;
    }
  }
  function requestBind(): void {
    reconcile();
    const editor = candidate;
    if (!editor?.isConnected) { setStatus("Click X’s reply box first, then return here to connect it."); return; }
    const kind = context(editor);
    if (kind === "match") { connect(editor); return; }
    if (kind !== "ambiguous") { setStatus("That box is not a reply to this post. Open this post’s reply box first."); return; }
    confirming = editor; confirmation.hidden = false;
  }
  function acceptBind(): void {
    if (confirming?.isConnected && (context(confirming) === "ambiguous" || context(confirming) === "match")) connect(confirming, true);
    else { confirmation.hidden = true; confirming = null; setStatus("The reply box changed. Click the intended reply box again."); }
  }
  function cancelBind(): void { confirmation.hidden = true; confirming = null; }
  bind.addEventListener("click", requestBind); confirm.addEventListener("click", acceptBind); cancel.addEventListener("click", cancelBind);
  doc.addEventListener("focusin", focus, true);
  doc.addEventListener("click", click, true);
  const events = ["input", "paste", "drop", "compositionstart", "compositionend"];
  events.forEach((name) => doc.addEventListener(name, nativeEvent, true));
  const observer = new MutationObserver(() => {
    reconcile();
    const focused = editorFrom(doc.activeElement);
    if (focused && focused !== current && context(focused) === "match") { candidate = focused; connect(focused); }
  });
  observer.observe(doc.documentElement, { childList: true, subtree: true });
  const initial = editorFrom(doc.activeElement);
  if (initial) { candidate = initial; if (context(initial) === "match") connect(initial); else render(); }
  else render();
  return { dispose() {
    disposed = true; observer.disconnect(); doc.removeEventListener("focusin", focus, true); doc.removeEventListener("click", click, true);
    events.forEach((name) => doc.removeEventListener(name, nativeEvent, true));
    bind.removeEventListener("click", requestBind); confirm.removeEventListener("click", acceptBind); cancel.removeEventListener("click", cancelBind);
    current = null; candidate = null; confirming = null; replyIntent = null; section.remove();
  } };
}
