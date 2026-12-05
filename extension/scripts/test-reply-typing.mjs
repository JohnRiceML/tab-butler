/** Pure matching plus native-observer regressions; the DOM fixture never types for a user. */
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

function bundle(relative) {
  return buildSync({ entryPoints: [fileURLToPath(new URL(relative, import.meta.url))], bundle: true, write: false, format: "cjs", platform: "browser" }).outputFiles[0].text;
}
const coreModule = { exports: {} };
runInNewContext(bundle("../src/lib/reply-typing.ts"), { module: coreModule, exports: coreModule.exports, Intl });
const { replyTypingProgress: progress, updateReplyTypingState: update, typingCompletionEarned: earned } = coreModule.exports;
assert.equal(progress("Hello", "Hel").matched, 3);
assert.equal(progress("Hello", "Hex").accuracy, 67);
assert.equal(progress("Hello", "He").states[2], "next", "backspace restores the next-character marker");
assert.equal(progress("Hello", "Hello!").complete, false, "extra input prevents an exact match");
assert.equal(progress("Hello", "Hello").complete, true);
assert.equal(progress("Hello", "").accuracy, null);
assert.equal(progress("", "").complete, false, "empty suggestions do not earn completion");
assert.equal(progress("It’s café 👨‍👩‍👧‍👦", "It's cafe\u0301 👨‍👩‍👧‍👦").complete, true, "curly punctuation, NFC and joined emoji compare fairly");
assert.equal(progress("👨‍👩‍👧‍👦👍🏽", "👨‍👩‍👧‍👦").total, 2, "graphemes count, not code units");
assert.equal(progress("a\r\nb\u00a0c", "a\nb c").complete, true);
let state = update({ text: "", source: "typed" }, "Hi", "pasted");
assert.equal(earned("Hi", state), false, "paste is never typing completion");
state = update(state, "Hi!", "typed");
assert.equal(state.source, "pasted", "editing pasted text retains neutral disposition");
state = update(state, "", "typed");
state = update(state, "Hi", "typed");
assert.equal(earned("Hi", state), true, "starting again from empty permits a new typing attempt");
assert.equal(earned("Hi", update({ text: "", source: "typed" }, "Hi", "existing")), false);

class ElementFixture {
  constructor(tag, doc) { this.tagName = tag.toUpperCase(); this.ownerDocument = doc; this.attrs = {}; this.children = []; this.parent = null; this.listeners = new Map(); this.className = ""; this.hidden = false; this._text = ""; this.classList = { toggle: (name, on) => { const classes = new Set(this.className.split(" ")); on ? classes.add(name) : classes.delete(name); this.className = [...classes].join(" "); } }; }
  setAttribute(key, value) { this.attrs[key] = value; }
  getAttribute(key) { return this.attrs[key] ?? null; }
  append(...children) { for (const child of children) { child.parent = this; this.children.push(child); } }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); this.parent = null; }
  contains(node) { return node === this || this.children.some(child => child.contains(node)); }
  compareDocumentPosition(other) { const flatten = node => [node, ...node.children.flatMap(flatten)]; const nodes = flatten(this.ownerDocument.documentElement); return nodes.indexOf(this) < nodes.indexOf(other) ? 4 : 2; }
  get isConnected() { return this.ownerDocument.documentElement.contains(this); }
  get parentElement() { return this.parent; }
  get textContent() { return this._text + this.children.map(child => child.textContent).join(""); }
  set textContent(value) { this._text = value; this._renderedText = undefined; for (const child of this.children) child.parent = null; this.children = []; }
  get innerText() { return this._renderedText ?? this.textContent; }
  set innerText(value) { this.textContent = value; }
  matches(selector) {
    if (selector === '[data-testid="tweetTextarea_0"][contenteditable="true"]') return this.attrs["data-testid"] === "tweetTextarea_0" && this.attrs.contenteditable === "true";
    if (selector === 'article[data-testid="tweet"]') return this.tagName === "ARTICLE" && this.attrs["data-testid"] === "tweet";
    if (selector === '[role="dialog"]') return this.attrs.role === "dialog";
    if (selector === '[role="link"]') return this.attrs.role === "link";
    if (selector === '[data-testid="quoteTweet"]') return this.attrs["data-testid"] === "quoteTweet";
    if (selector === '[data-testid="attachments"]') return this.attrs["data-testid"] === "attachments";
    if (selector === 'a[href]') return this.tagName === "A" && this.attrs.href !== undefined;
    if (/^\[data-testid="[^"]+"\]$/.test(selector)) return this.attrs["data-testid"] === selector.match(/"([^"]+)"/)[1];
    if (selector === 'a[href*="/status/"] time') return this.tagName === "TIME" && this.parent?.tagName === "A" && this.parent.attrs.href?.includes("/status/");
    return this.tagName.toLowerCase() === selector;
  }
  closest(selector) { for (let node = this; node; node = node.parent) if (node.matches(selector)) return node; return null; }
  querySelectorAll(selector) { return this.children.flatMap(child => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]); }
  addEventListener(name, fn) { if (!this.listeners.has(name)) this.listeners.set(name, new Set()); this.listeners.get(name).add(fn); }
  removeEventListener(name, fn) { this.listeners.get(name)?.delete(fn); }
  fire(type, more = {}) { for (const fn of this.listeners.get(type) || []) fn({ type, target: this, isTrusted: true, ...more }); }
  focus() { throw new Error("Must never focus a native element"); }
  click() { throw new Error("Must never click a native element"); }
}
function fixture(path = "/author/status/123") {
  const listeners = new Map();
  const doc = { defaultView: { location: { pathname: path } }, activeElement: null,
    createElement: tag => new ElementFixture(tag, doc),
    addEventListener(name, fn) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); },
    removeEventListener(name, fn) { listeners.get(name)?.delete(fn); },
    fire(type, target, extra = {}) { if (type === "focusin") this.activeElement = target; for (const fn of listeners.get(type) || []) fn({ type, target, isTrusted: true, ...extra }); },
  };
  doc.documentElement = doc.createElement("html");
  const main = doc.createElement("main"); doc.documentElement.append(main);
  const container = doc.createElement("aside"); doc.documentElement.append(container);
  const observers = [];
  class Observer { constructor(fn) { this.fn = fn; this.active = true; observers.push(this); } observe() {} disconnect() { this.active = false; } }
  const module = { exports: {} };
  runInNewContext(bundle("../src/content/x-reply-typing.ts"), { module, exports: module.exports, Element: ElementFixture, MutationObserver: Observer, Intl, URL });
  function editor(parent = main, text = "") { const node = doc.createElement("div"); node.setAttribute("data-testid", "tweetTextarea_0"); node.setAttribute("contenteditable", "true"); node.textContent = text; parent.append(node); return node; }
  function article(parent, id, quote = false) { const node = doc.createElement("article"); parent.append(node); if (id) { const link = doc.createElement("a"); link.setAttribute("href", `/author/status/${id}`); link.setAttribute("role", "link"); link.append(doc.createElement("time")); if (quote) { const wrapper = doc.createElement("div"); wrapper.setAttribute("role", "link"); wrapper.append(link); node.append(wrapper); } else node.append(link); } return node; }
  function source(article, text = "Small wins make the next step easier.", author = "alicebuilds") {
    const name = doc.createElement("div"); name.setAttribute("data-testid", "User-Name"); name.textContent = `Alice Builds @${author}`;
    const profile = doc.createElement("a"); profile.setAttribute("href", `/${author}`); profile.setAttribute("role", "link"); name.append(profile);
    const content = doc.createElement("div"); content.setAttribute("data-testid", "tweetText"); content.textContent = text;
    const reply = doc.createElement("button"); reply.setAttribute("data-testid", "reply"); article.append(name, content, reply);
    return { name, content, reply };
  }
  function dialog() { const node = doc.createElement("div"); node.setAttribute("role", "dialog"); main.append(node); return node; }
  function classNode(className) { const scan = node => node.className.split(" ").includes(className) ? node : node.children.map(scan).find(Boolean); return scan(container); }
  const reports = [];
  const mount = (options = {}) => module.exports.mountReplyTyping(container, { text: "Hi 👋", postId: "123", onText: text => reports.push(text), ...options });
  return { doc, main, container, editor, article, source, dialog, classNode, reports, listeners, observers, mount, context: module.exports.replyComposerContext };
}
{
  const f = fixture(); const box = f.editor(); f.doc.activeElement = box; const handle = f.mount();
  assert.equal(f.classNode("typing-bind").hidden, true, "exact status inline composer binds");
  box.textContent = "Hi 👋";
  f.doc.fire("input", box, { isTrusted: false }); assert.equal(f.reports.length, 0, "synthetic input is ignored");
  f.doc.fire("input", box); assert.equal(f.reports.at(-1), "Hi 👋");
  assert.match(f.classNode("typing-status").textContent, /Reply ready/);
  box.textContent = ""; f.doc.fire("input", box); assert.equal(f.reports.at(-1), "Hi 👋", "native clear preserves last actual reply");
  f.doc.fire("paste", box); box.textContent = "Hi 👋"; f.doc.fire("input", box, { inputType: "insertFromPaste" });
  assert.match(f.classNode("typing-status").textContent, /Pasted text/);
  assert.equal(f.classNode("typing-game").className.includes("is-complete"), false);
  box.remove(); f.observers.forEach(observer => observer.fn());
  assert.match(f.classNode("typing-metrics").textContent, /^0 \/ 4/);
  const replacement = f.editor(); f.doc.fire("focusin", replacement); f.doc.fire("compositionstart", replacement);
  replacement.textContent = "Hi 👋"; f.doc.fire("input", replacement, { isComposing: true });
  assert.match(f.classNode("typing-metrics").textContent, /^0 \//, "IME composition is not scored mid-composition");
  f.doc.fire("compositionend", replacement); assert.match(f.classNode("typing-status").textContent, /Reply ready/);
  handle.dispose(); assert.equal(f.container.children.length, 0); assert.equal([...f.listeners.values()].every(set => !set.size), true); assert.equal(f.observers.every(observer => !observer.active), true);
}
{
  const f = fixture("/home"); const standalone = f.editor(); const modal = f.dialog(); f.article(modal, "123"); const correct = f.editor(modal);
  const otherModal = f.dialog(); f.article(otherModal, "456"); const other = f.editor(otherModal);
  const quotePostModal = f.dialog(); const quotePost = f.editor(quotePostModal); f.article(quotePostModal, "123");
  const attachmentModal = f.dialog(); const attachment = f.doc.createElement("div"); attachment.setAttribute("data-testid", "attachments"); attachmentModal.append(attachment); f.article(attachment, "123"); const attachmentEditor = f.editor(attachmentModal);
  const quoteModal = f.dialog(); f.article(quoteModal, "123", true); const quote = f.editor(quoteModal);
  assert.equal(f.context(standalone, "123", "/home"), "standalone");
  assert.equal(f.context(correct, "123", "/home"), "match", "bare X article and canonical timestamp anchor role=link are supported");
  assert.equal(f.context(other, "123", "/home"), "other");
  assert.equal(f.context(quotePost, "123", "/home"), "standalone", "a quote-post card after the composer cannot be mistaken for a reply target");
  assert.equal(f.context(attachmentEditor, "123", "/home"), "standalone", "attached quoted cards cannot establish reply context even before the editor");
  assert.equal(f.context(quote, "123", "/home"), "ambiguous", "quoted permalink cannot silently establish post identity");
  const handle = f.mount(); f.doc.fire("focusin", other); other.textContent = "Private to another post"; f.doc.fire("input", other); assert.equal(f.reports.length, 0);
  f.doc.fire("focusin", standalone); f.classNode("typing-bind").fire("click"); assert.match(f.classNode("typing-status").textContent, /not a reply/);
  f.doc.fire("focusin", quote); f.classNode("typing-bind").fire("click"); assert.equal(f.classNode("typing-confirm").hidden, false); assert.equal(f.reports.length, 0);
  f.classNode("typing-confirm-actions").children[0].fire("click"); quote.textContent = "My own reply"; f.doc.fire("input", quote); assert.equal(f.reports.at(-1), "My own reply");
  handle.dispose();
}
{
  const f = fixture("/author/status/456"); const box = f.editor(); assert.equal(f.context(box, "123", f.doc.defaultView.location.pathname), "other");
  f.doc.defaultView.location.pathname = "/author/status/123"; f.doc.activeElement = box; const handle = f.mount();
  f.doc.defaultView.location.pathname = "/author/status/456"; box.textContent = "Other post"; f.doc.fire("input", box); assert.equal(f.reports.length, 0, "route changes invalidate a binding before reading");
  handle.dispose();
}
{
  const f = fixture("/home"); const box = f.editor(); const handle = f.mount(); f.doc.fire("focusin", box);
  f.doc.defaultView.location.pathname = "/author/status/123";
  box.textContent = "Hi 👋"; f.doc.fire("input", box);
  assert.equal(f.reports.at(-1), "Hi 👋", "first trusted input retries a context that became ready after focus");
  assert.match(f.classNode("typing-status").textContent, /Reply ready/, "first input remains typed, not preexisting");
  box.remove(); const replacement = f.editor(); replacement.textContent = "Hi 👋"; f.doc.fire("input", replacement);
  assert.match(f.classNode("typing-status").textContent, /Reply ready/, "native editor replacement recovers on input without another focus event");
  handle.dispose();
}
{
  const f = fixture("/home"); const box = f.editor(); const handle = f.mount(); f.doc.fire("focusin", box);
  f.doc.defaultView.location.pathname = "/author/status/123"; f.doc.fire("click", box);
  assert.equal(f.classNode("typing-bind").hidden, true, "clicking the already focused native box retries binding");
  handle.dispose();
}
{
  const f = fixture("/home"); const target = f.source(f.article(f.main, "123")); const handle = f.mount();
  f.doc.fire("click", target.reply); f.doc.defaultView.location.pathname = "/compose/post";
  const modal = f.dialog(); const compact = f.article(modal); const box = f.editor(modal);
  f.doc.fire("focusin", box);
  assert.equal(f.classNode("typing-bind").hidden, false, "autofocus may precede source hydration");
  f.source(compact); f.observers.forEach(observer => observer.fn());
  assert.equal(f.classNode("typing-bind").hidden, true, "observed X linkless reply source binds after the user's exact native Reply click");
  box.textContent = "Hi 👋"; f.doc.fire("input", box); assert.match(f.classNode("typing-status").textContent, /Reply ready/);
  const different = f.source(f.article(f.main, "456")); f.doc.fire("click", different.reply);
  assert.equal(f.classNode("typing-bind").hidden, false, "another post's Reply click retires the linkless binding");
  box.textContent = "Wrong reply"; f.doc.fire("input", box); assert.equal(f.reports.at(-1), "Hi 👋");
  handle.dispose();
}
{
  const f = fixture("/home"); const target = f.source(f.article(f.main, "123")); const handle = f.mount();
  f.doc.fire("click", target.reply); const modal = f.dialog(); const compact = f.source(f.article(modal)); const box = f.editor(modal);
  f.doc.fire("focusin", box); assert.equal(f.classNode("typing-bind").hidden, true);
  compact.content.textContent = "Another post by the same author"; f.observers.forEach(observer => observer.fn());
  box.textContent = "Wrong source"; f.doc.fire("input", box); assert.equal(f.reports.length, 0, "source identity is revalidated before every read");
  compact.content.textContent = target.content.textContent; f.doc.fire("input", box);
  assert.equal(f.reports.length, 0, "changed source retires intent rather than silently reconnecting");
  handle.dispose();
}
{
  const f = fixture("/home"); const target = f.source(f.article(f.main, "123")); const handle = f.mount();
  f.doc.fire("click", target.reply); const modal = f.dialog(); f.source(f.article(modal)); const box = f.editor(modal);
  f.doc.fire("focusin", box); modal.remove(); f.observers.forEach(observer => observer.fn());
  const second = f.dialog(); f.source(f.article(second)); const secondBox = f.editor(second);
  f.doc.fire("focusin", secondBox); secondBox.textContent = "New dialog"; f.doc.fire("input", secondBox);
  assert.equal(f.reports.length, 0, "closed modal intent cannot bind a later dialog with identical source text");
  handle.dispose();
}
{
  const f = fixture("/home"); const target = f.source(f.article(f.main, "123")); const handle = f.mount();
  f.doc.fire("click", target.reply); const modal = f.dialog(); const box = f.editor(modal); f.doc.fire("focusin", box);
  const close = f.doc.createElement("button"); close.setAttribute("data-testid", "app-bar-close"); modal.append(close); f.doc.fire("click", close);
  const compact = f.article(modal); f.source(compact); modal.children = [compact, box, close]; f.doc.fire("input", box);
  assert.equal(f.classNode("typing-bind").hidden, false, "closing an unhydrated modal retires pending intent immediately");
  handle.dispose();
}
for (const scenario of ["no-intent", "wrong-source", "wrong-author", "synthetic-click", "quote-after-editor"]) {
  const f = fixture("/home"); const target = f.source(f.article(f.main, "123")); const handle = f.mount({ author: "alicebuilds", postText: target.content.textContent });
  if (scenario !== "no-intent") f.doc.fire("click", target.reply, { isTrusted: scenario !== "synthetic-click" });
  const modal = f.dialog(); let box;
  if (scenario === "quote-after-editor") box = f.editor(modal);
  f.source(f.article(modal), scenario === "wrong-source" ? "A different post" : target.content.textContent, scenario === "wrong-author" ? "bobbuilds" : "alicebuilds");
  box ||= f.editor(modal); f.doc.fire("focusin", box); box.textContent = "Do not read this"; f.doc.fire("input", box);
  assert.equal(f.reports.length, 0, `${scenario} cannot establish an exact target binding`);
  handle.dispose();
}
{
  const f = fixture(); const box = f.editor(); const handle = f.mount();
  f.doc.fire("compositionstart", box); box.textContent = "Hi 👋"; f.doc.fire("input", box, { isComposing: true });
  assert.equal(f.reports.length, 0, "input recovery keeps composing text unscored");
  f.doc.fire("compositionend", box); assert.match(f.classNode("typing-status").textContent, /Reply ready/); handle.dispose();
}
{
  const f = fixture(); const box = f.editor(); box._renderedText = "\n"; f.doc.activeElement = box; const handle = f.mount();
  assert.match(f.classNode("typing-status").textContent, /Reply box connected/, "empty DraftJS placeholder is a fresh attempt");
  box.textContent = "Hi 👋"; f.doc.fire("input", box);
  assert.match(f.classNode("typing-status").textContent, /Reply ready/, "real typing after an empty placeholder earns completion");
  handle.dispose();
}
{
  const f = fixture(); const box = f.editor(f.main, "Hi "); f.doc.activeElement = box; const handle = f.mount();
  box.textContent = "Hi 👋"; f.doc.fire("input", box);
  assert.match(f.classNode("typing-status").textContent, /Existing reply text/, "editing genuine preexisting text remains neutral");
  assert.equal(f.classNode("typing-game").className.includes("is-complete"), false);
  box.textContent = ""; box._renderedText = "\n"; f.doc.fire("input", box);
  assert.match(f.classNode("typing-status").textContent, /Reply box connected/, "deleting to the native placeholder resets the attempt");
  box.textContent = "Hi 👋"; f.doc.fire("input", box);
  assert.match(f.classNode("typing-status").textContent, /Reply ready/, "fresh typing after native deletion earns completion");
  handle.dispose();
}
{
  const f = fixture(); const box = f.editor(); const text = "\nHi\n👋\n"; const handle = f.mount({ text });
  f.doc.fire("focusin", box); box.textContent = "Hi👋"; box._renderedText = text; f.doc.fire("input", box);
  assert.equal(f.reports.at(-1), text, "meaningful multiline content keeps leading, internal, and trailing newlines");
  assert.match(f.classNode("typing-status").textContent, /Reply ready/); handle.dispose();
}
console.log("✓ reply-typing: matching, paste, Unicode, IME, target specificity, DraftJS placeholders and observer cleanup passed");
