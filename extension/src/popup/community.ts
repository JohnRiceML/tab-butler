import { readReplyVoice } from "../lib/reply-voice";
import type { VoiceResult } from "../background/reply-voice-sync";
import { connectionMessage } from "../lib/twttr-connection";
import { mountSync } from "./community-sync";
import { editLearning, MIN_STYLE_EDITS } from "../lib/edit-learning";
import { CONFIG } from "../lib/config";
import { communityReport, regularFeedUrl } from "../lib/community-report";

const byId = (id: string) => document.getElementById(id)!;
const make = (tag: string, text = "", cls = "") => {
  const node = document.createElement(tag); node.textContent = text; node.className = cls; return node;
};
const date = (at: number) => new Date(at).toLocaleDateString("en-US", {month:"short",day:"numeric",timeZone:"UTC"});
const count = (n: number, singular: string, plural = singular + "s") => n+" "+(n===1 ? singular : plural);
async function load() {
  const store = await chrome.storage.local.get([CONFIG.X_MY_HANDLE_KEY, CONFIG.X_REPLY_LOG_KEY, CONFIG.X_SUPPORTERS_KEY,
    CONFIG.X_LEARN_STATS_KEY, CONFIG.X_PROFILE_KEY, CONFIG.X_RELATIONSHIP_MEMORY_KEY, CONFIG.X_EDIT_LEARNING_KEY, CONFIG.X_REPLY_VOICE_KEY, CONFIG.TWTTR_KEY_KEY, CONFIG.X_MY_POSTS_KEY]);
  const now = Date.now();
  const report = communityReport({ handle: store[CONFIG.X_MY_HANDLE_KEY], ledger: store[CONFIG.X_REPLY_LOG_KEY],
    profile: store[CONFIG.X_PROFILE_KEY], events: store[CONFIG.X_SUPPORTERS_KEY], learningOwner: store[CONFIG.X_LEARN_STATS_KEY]?.handle, memory: store[CONFIG.X_RELATIONSHIP_MEMORY_KEY] }, now);
  if (!report) { byId("status").textContent = "Save your X handle in Goobi to view your history."; return; }
  mountSync(report.owner,store);
  const { people, first, last, sent, replies, mentions, groups } = report;
  const since = new Date(now - 60*86400000).toISOString().slice(0,10);
  const search = (end = "") => "https://x.com/search?q=" + encodeURIComponent(
    `to:${report.owner} -from:${report.owner} filter:replies ${end}since:${since}`) + "&f=live";
  (byId("historyX") as HTMLAnchorElement).href = search();
  if (first && new Date(first).toISOString().slice(0,10) > since) {
    const older = byId("olderX") as HTMLAnchorElement;
    older.hidden = false;
    older.href = search("until:"+new Date(first).toISOString().slice(0,10)+" ");
  }
  byId("owner").textContent = "@"+report.owner+" · On this device";
  byId("status").textContent = first && last
    ? `${date(first)} – ${date(last)} · ${count(report.distinct,"active day")} · ${count(replies,"reply","replies")} · ${count(mentions,"mention")} · ${count(people.length,"person","people")} · ${sent} confirmed Goobi sends in 60 days`
    : `No inbound activity captured in 60 days. ${sent} confirmed replies from you.`;
  if (report.legacy) byId("status").after(make("p","Includes older, unverified notification records. Check the thread before relying on them."));
  if (report.concentration) byId("status").after(make("p",
    `${report.concentration.count} of your last 8 confirmed replies went to recent visitors. Goobi now gives less weight to repeat comments on different originals and pauses other visitor bonuses.`));
  const latest = regularFeedUrl(report.regularHandles);
  if (latest) {
    (byId("regularLink") as HTMLAnchorElement).href = latest;
    byId("regularDetails").textContent = `Search X for new posts by ${count(report.regularHandles.length, "person", "people")} who commented on different originals on separate days. Skips anyone you’ve replied to through Goobi in the past 24 hours.`;
    byId("regularFeed").hidden = false;
  }
  const patterns = editLearning(store[CONFIG.X_REPLY_LOG_KEY], report.owner, now);
  const learn = byId("learn") as HTMLInputElement;
  learn.checked = store[CONFIG.X_EDIT_LEARNING_KEY] !== false;
  learn.disabled = false;
  const refresh = byId("learnVoice") as HTMLButtonElement;
  const stats = byId("voiceStats");
  let voice = readReplyVoice(store[CONFIG.X_REPLY_VOICE_KEY],report.owner,now);
  function showPatterns() {
    refresh.disabled = !learn.checked;
    refresh.textContent = voice ? "Refresh my X reply style" : "Learn from my X replies";
    stats.textContent = !learn.checked ? "Style learning paused." : !voice ? "No public reply style saved yet." :
      `@${voice.owner} · ${voice.samples} authored replies · ${voice.medianWords} words at the median · ${voice.questions} likely questions · ${voice.bareEnds} bare endings · updated ${date(voice.at)}`;
    byId("patterns").textContent = !learn.checked ? "Paused. Previous changes are saved but unused."
      : count(patterns.samples, "style edit") + " · " + (patterns.hints.length ? patterns.hints.join(" · ") :
        `Waiting for a consistent pattern across at least ${MIN_STYLE_EDITS} edits.`);
  }
  refresh.onclick = async () => {
    if (!learn.checked || refresh.disabled) return;
    refresh.disabled = true;
    stats.textContent = "Reading your recent public replies…";
    try {
      const result:VoiceResult = await chrome.runtime.sendMessage({type:"LEARN_REPLY_VOICE",username:report.owner});
      const updated = readReplyVoice(result?.profile,report.owner);
      if (!result?.ok || !updated) { stats.textContent=connectionMessage(result); return; }
      voice = updated;
      showPatterns();
    } catch { stats.textContent = "Could not read your replies. Try again."; }
    finally { refresh.disabled = !learn.checked; }
  };
  learn.onchange = async () => {
    learn.disabled = true;
    try { await chrome.storage.local.set({ [CONFIG.X_EDIT_LEARNING_KEY]: learn.checked }); showPatterns(); }
    catch { learn.checked = !learn.checked; byId("patterns").textContent = "Couldn’t save this setting. Please retry."; }
    finally { learn.disabled = false; }
  };
  showPatterns();
  for (const [n, label] of [[report.originals, "People on originals"], [report.regulars, "Repeat commenters"], [report.afterOutreach, "After outreach"]] as const) {
    const metric = make("div"); metric.append(make("b",String(n)),document.createTextNode(label)); byId("totals").append(metric);
  }
  byId("coverage").textContent = `Parent classified for ${report.resolved} of ${replies} replies. ${count(report.observedOriginals,"original post")} with verified comments. ${replies-report.resolved} replies still unclassified.`;
  if (report.resolved < replies) {
    const hint = make("p","For more matches, open ");
    const profile = make("a","your Posts tab","source") as HTMLAnchorElement;
    profile.href = "https://x.com/"+report.owner; profile.target = "_blank"; profile.rel = "noopener noreferrer";
    hint.append(profile, document.createTextNode(" and visit individual replies from Notifications. Unclassified replies count only toward conversation history."));
    byId("coverage").after(hint);
  }
  if (report.originalComparison && last) {
    const {candidates,weighted,volume} = report.originalComparison;
    byId("coverage").after(make("p",
      `Of ${candidates} prior commenters through ${date(report.cutoff)}, ${weighted} of the top 10 by weighted days on originals returned on a different original by ${date(last)}. For the top 10 by total replies, ${volume} returned.`));
  }
  const unmatched = byId("unmatched");
  const weights = new Map(people.map(p => [p.handle,p.replyWeight]));
  const pending = report.pending.sort((a,b) => (weights.get(b.handle)??0)-(weights.get(a.handle)??0) || b.at-a.at);
  for (const e of pending) {
    const link = make("a", "@"+e.handle+" · "+date(e.at)+" ↗") as HTMLAnchorElement;
    link.href = "https://x.com/"+e.handle+"/status/"+e.postId;
    link.target = "_blank"; link.rel = "noopener noreferrer";
    unmatched.append(link);
  }
  byId("pending").textContent = `Review ${pending.length} unmatched replies on X`;
  const select = byId("filter") as HTMLSelectElement;
  if (report.originals) select.value = "original";
  const lookup = byId("lookup") as HTMLInputElement;
  const previous = byId("previous") as HTMLButtonElement;
  const next = byId("next") as HTMLButtonElement;
  const pageSize = 25;
  let offset = 0;
  function render() {
    const list = byId("people"); list.replaceChildren();
    const query = lookup.value.trim().replace(/^@/,"").toLowerCase();
    const rows = people.filter(p => p.handle.includes(query)).filter(p => select.value === "original" ? p.originalPosts > 0 : select.value === "after" ? p.returns?.posts :
      select.value === "all" || p.replyDays >= (select.value === "recent" ? 1 : 2));
    if (select.value === "original") rows.sort((a,b) => b.originalWeight - a.originalWeight || b.lastOriginalAt - a.lastOriginalAt);
    if (select.value === "after") rows.sort((a,b) => b.returns.weight - a.returns.weight || b.returns.lastAt - a.returns.lastAt);
    if (select.value === "recent") rows.sort((a,b) => b.last - a.last);
    if (!rows.length) list.append(make("p",people.length ? "No matches yet. Choose All activity to see the rest." : "Visit X notifications with Goobi enabled to collect recent conversations.", "empty"));
    byId("range").textContent = rows.length ? `${offset+1}–${Math.min(offset+pageSize,rows.length)} of ${rows.length}` : "0 matches";
    byId("pages").hidden = rows.length <= pageSize;
    previous.disabled = offset === 0;
    next.disabled = offset + pageSize >= rows.length;
    rows.slice(offset,offset+pageSize).forEach((p,i) => {
      const row = make("article","","person");
      const name = make("div","","name");
      const link = document.createElement("a"); link.href = "https://x.com/"+p.handle; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = "@"+p.handle+" ↗";
      const facts = [];
      if (p.originalPosts) facts.push(count(p.originalPosts, "original") + " on " + count(p.originalDays, "day"));
      if (p.returns?.posts) facts.push(count(p.returns.posts, "original") + " after outreach");
      if (p.threadReplies) facts.push(count(p.threadReplies, "thread reply", "thread replies"));
      if (p.replies) facts.push(count(p.replies, "total reply", "total replies"));
      if (p.mentions) facts.push(count(p.mentions, "mention"));
      if (p.answered) facts.push("You answered " + p.answered);
      if (p.later) facts.push("Back on " + count(p.later, "later day"));
      name.append(link, make("p", facts.join(" · ")));
      if (p.originalId) {
        const parent = make("a", "View your post ↗", "source") as HTMLAnchorElement;
        parent.href = "https://x.com/"+report!.owner+"/status/"+p.originalId; parent.target = link.target; parent.rel = link.rel;
        name.append(parent);
      }
      if (p.originalReplyId) {
        const verified = make("a","Their comment ↗","source") as HTMLAnchorElement;
        verified.href = link.href+"/status/"+p.originalReplyId;
        verified.rel = link.rel; verified.target = link.target;
        name.append(verified);
      }
      if (p.latest && p.latest !== p.originalReplyId) {
        const thread = document.createElement("a");
        thread.href = link.href+"/status/"+p.latest;
        thread.rel = link.rel; thread.target = link.target; thread.textContent = p.reaction ? "Latest reaction ↗" : "Latest reply ↗";
        name.append(thread);
      }
      const stats = make("div","","stats");
      const days = make("div","","days");
      for (let d = 29; d >= 0; d--) {
        const day = Math.floor(now/86400000)-d;
        const tick = make("i","",p.dates.includes(day) ? "yes" : "");
        tick.title = date(day*86400000)+(tick.className ? " · Replied" : " · No reply observed"); days.append(tick);
      }
      stats.append(make("b",p.replyDays+" reply "+(p.replyDays===1?"day":"days")),document.createTextNode(p.last ? " · Last "+date(p.last) : " · Mention only"),days);
      row.append(make("span",String(offset+i+1).padStart(2,"0"),"rank"),name,stats); list.append(row);
    });
  }
  select.onchange = lookup.oninput = () => { offset = 0; render(); };
  const turn = (n:number) => { offset += n*pageSize; render(); lookup.scrollIntoView({block:"start"}); };
  previous.onclick = () => turn(-1);
  next.onclick = () => turn(1);
  render();
  byId("comparison").append(make("p",report.windowDays && last
    ? `Grouped by activity through ${date(report.cutoff)}. Counts show who replied again from ${date(report.cutoff+1)} through ${date(last)}. Small groups are descriptive only.`
    : "Check again after a few days of activity."));
  if (report.comparison) byId("comparison").append(make("p",
    `Of the top 10 by weighted reply days, ${report.comparison.days} came back. Of the top 10 by raw reply count, ${report.comparison.volume} came back.`));
  for (const g of groups) if (report.windowDays && g.n) byId("comparison").append(make("p",g.label+" · "+g.returned+" of "+g.n));
}
load().catch(() => { byId("status").textContent = "Could not load local history. Reload Goobi and try again."; });
