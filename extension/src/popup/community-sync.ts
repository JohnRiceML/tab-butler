import { CONFIG as K } from "../lib/config";
import { rapidKey, connectionMessage, type ConnectionResult } from "../lib/twttr-connection";
import { backfillOriginals, combineHistory, type Page } from "../lib/community-backfill";
import { canonicalHandle } from "../lib/relationship-memory";
import type { EngagedRecord } from "../lib/supporters";

export function mountSync(owner:string, store:Record<string,any>) {
  const get = (id:string) => document.getElementById(id)!;
  const status = get("syncStatus");
  const input = get("key") as HTMLInputElement;
  const test = get("test") as HTMLButtonElement;
  const run = get("backfill") as HTMLButtonElement;
  const stop = get("stop") as HTMLButtonElement;
  const local = get("localKey") as HTMLButtonElement;
  // An unpacked development build may have a local setup file. Verify explicitly
  // before replacing a saved key. Never print the candidate or populate the field.
  let setupKey = "";
  void fetch(chrome.runtime.getURL("goobi.local.json")).then(async response => {
    if (!response.ok) return;
    setupKey = rapidKey((await response.json()).rapidApiKey);
    if (setupKey) local.hidden = false;
  }).catch(()=>{});
  local.onclick = () => { if (setupKey) void sync(false,setupKey); };
  const raw = store[K.TWTTR_KEY_KEY];
  status.textContent = !raw ? "No RapidAPI key saved." : !rapidKey(raw) ? "The saved RapidAPI key is a placeholder or malformed."
    : raw !== rapidKey(raw) ? "Saved key needs cleanup. Check to verify and repair." : "Saved key found. Check the connection or backfill recent comments.";
  let stopped = false;
  stop.onclick = () => { stopped = true; stop.disabled = true; };
  async function sync(history:boolean, imported?:string) {
    if (test.disabled) return;
    test.disabled = run.disabled = input.disabled = true;
    stopped = false;
    stop.hidden = !history;
    stop.disabled = false;
    const candidate = imported || input.value.trim() || undefined;
    input.value = "";
    let saved = 0;
    try {
      const active = async () => {
        const s = await chrome.storage.local.get([K.X_MY_HANDLE_KEY,K.X_PAUSED_KEY,K.X_COPILOT_KEY,K.X_DATA_CONSENT_KEY,K.X_SUPPORTERS_KEY,K.X_LEARN_STATS_KEY,K.X_REPLY_LOG_KEY]);
        const account = canonicalHandle(s[K.X_MY_HANDLE_KEY] || s[K.X_REPLY_LOG_KEY]?.ownerHandle || s[K.X_LEARN_STATS_KEY]?.handle || "");
        if (account !== owner || s[K.X_PAUSED_KEY] || s[K.X_COPILOT_KEY] === false || s[K.X_DATA_CONSENT_KEY] !== "v1") throw new Error("account");
        return s;
      };
      await active();
      status.textContent = "Checking Twttr with your public X profile…";
      const check:ConnectionResult = await chrome.runtime.sendMessage({type:"CHECK_TWTTR",username:owner,candidate});
      if (check?.ok && imported) { setupKey=""; local.hidden=true; }
      if (!check?.ok || !check.ownerId || !history || stopped) { status.textContent = connectionMessage(check); return; }
      const originals = new Set<string>();
      const ownReplies = new Set<string>();
      if (canonicalHandle(store[K.X_PROFILE_KEY]?.ownerHandle) === owner) {
        for (const id of Object.keys(store[K.X_PROFILE_KEY]?.visiblePosts ?? {})) originals.add(id);
      }
      if (canonicalHandle(store[K.X_MY_POSTS_KEY]?.handle) === owner) {
        for (const t of store[K.X_MY_POSTS_KEY]?.stats ?? []) if (t.authorId === check.ownerId) originals.add(t.id);
      }
      if (canonicalHandle(store[K.X_REPLY_LOG_KEY]?.ownerHandle) === owner) {
        for (const r of store[K.X_REPLY_LOG_KEY]?.sent ?? []) if (r.outcome?.tweetId) ownReplies.add(r.outcome.tweetId);
      }
      const result = await backfillOriginals({
        owner,ownerId:check.ownerId,now:Date.now(),originals,ownReplies,stopped:()=>stopped,
        progress: message => { status.textContent=message; },
        async fetchPage(path,query):Promise<Page> {
          await active();
          if (stopped) return {ok:false};
          return chrome.runtime.sendMessage({type:"TWTTR_GET",path,query,intent:true});
        },
        async save(batch:EngagedRecord[],page) {
          const s = await active();
          if (stopped) return;
          const legacy = s[K.X_LEARN_STATS_KEY]?.handle || s[K.X_REPLY_LOG_KEY]?.ownerHandle || owner;
          const next = combineHistory(s[K.X_SUPPORTERS_KEY],batch,owner,legacy,Date.now(),originals,ownReplies);
          await chrome.storage.local.set({[K.X_SUPPORTERS_KEY]:next});
          saved = page;
          status.textContent = `Saved comments through page ${page}. Checking older replies…`;
        },
      });
      status.textContent = `${result.reason} ${result.checked} of ${result.found} originals checked · ${result.count} distinct direct comments · ${result.pages} pages · ${result.incomplete} incomplete. Existing matches count once.`;
    } catch (e) {
      status.textContent = e instanceof Error && e.message === "account" ? "Check the active Goobi account and resume the X copilot before syncing."
        : "The check stopped. Previously saved history is still available.";
    } finally {
      if (saved) get("reloadHistory").hidden = false;
      stop.hidden = true;
      test.disabled = run.disabled = input.disabled = false;
    }
  }
  test.onclick = () => void sync(false);
  run.onclick = () => void sync(true);
  get("reloadHistory").onclick = () => location.reload();
}
