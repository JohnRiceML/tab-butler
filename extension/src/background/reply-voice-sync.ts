import { CONFIG as K } from "../lib/config";
import { parseTimelineTweets, parseUser, type TwttrTweet } from "../lib/twttr";
import { governedFetch, type GovResult } from "../lib/twttr-governor";
import { rapidKey, type ConnectionResult } from "../lib/twttr-connection";
import { MIN_REPLY_VOICE, learnReplyVoice, readReplyVoice, type ReplyVoice } from "../lib/reply-voice";
import { replyTypingOwner } from "../lib/reply-typing-handoff";

export interface VoiceResult extends ConnectionResult { profile?:ReplyVoice; }
const WEEK = 7*86400000;
const MAX_PAGES = 16;
const running = new Map<string,Promise<VoiceResult>>();

// A manual refresh comes from extension settings. The X tab can only refresh
// an existing, opted-in profile when the weekly interval has elapsed.
export async function syncReplyVoice(username:string, manual:boolean):Promise<VoiceResult> {
  const owner = replyTypingOwner(username);
  if (!owner) return {ok:false,error:"invalid-handle"};
  const active = running.get(owner);
  if (active) return active;
  const job = collect(owner,manual);
  running.set(owner,job);
  try { return await job; } finally { running.delete(owner); }
}

async function collect(owner:string,manual:boolean):Promise<VoiceResult> {
  const current = async () => {
    const s = await chrome.storage.local.get([K.X_MY_HANDLE_KEY,K.X_DATA_CONSENT_KEY,K.X_COPILOT_KEY,
      K.X_PAUSED_KEY,K.X_EDIT_LEARNING_KEY,K.X_REPLY_VOICE_KEY,K.TWTTR_KEY_KEY]);
    if (replyTypingOwner(s[K.X_MY_HANDLE_KEY]) !== owner || s[K.X_DATA_CONSENT_KEY] !== "v1" ||
        s[K.X_COPILOT_KEY] === false || s[K.X_PAUSED_KEY] || s[K.X_EDIT_LEARNING_KEY] === false) return;
    return {key:rapidKey(s[K.TWTTR_KEY_KEY]),profile:readReplyVoice(s[K.X_REPLY_VOICE_KEY],owner)};
  };
  const settings = await current();
  if (!settings) return {ok:false,error:"voice-settings"};
  const {key,profile} = settings;
  if (!key) return {ok:false,error:"no-twttr-config"};
  const now = Date.now();
  // Saved, not kept in memory: Chrome stops this worker after about 30 idle seconds, and a forgotten
  // attempt would repeat up to 17 paid lookups each time it wakes.
  const last = (await chrome.storage.local.get(K.X_REPLY_VOICE_ATTEMPT_KEY))[K.X_REPLY_VOICE_ATTEMPT_KEY] as {owner?:string;at?:number}|undefined;
  if (!manual && (!profile || now-profile.at<WEEK || (last?.owner===owner && now-(last.at??0)<86400000))) return {ok:false,error:"not-due"};
  await chrome.storage.local.set({[K.X_REPLY_VOICE_ATTEMPT_KEY]:{owner,at:now}});
  const valid = async () => {
    const latest = await current();
    return latest?.key===key && latest.profile?.at===profile?.at;
  };
  const failure = (r:GovResult) => ({ok:false,status:r.status,error:r.error?.startsWith("budget-")?"budget-limit":
    r.error==="endpoint-disabled"?"endpoint-disabled":"provider"});
  const lookup = await governedFetch(K.TWTTR_HOST,key,"user",{username:owner},manual,true);
  if (!lookup.ok) return failure(lookup);
  const user = parseUser(lookup.data);
  if (!user || !/^\d+$/.test(user.id) || user.handle.toLowerCase()!==owner) return {ok:false,error:"bad-profile"};
  const records:TwttrTweet[] = [];
  const cursors = new Set<string>();
  let cursor = "";
  let learned:ReplyVoice|undefined;
  for (let page=0;page<MAX_PAGES;page++) {
    if (!await valid()) return {ok:false,error:"changed"};
    // Bypass the persistent provider cache for this feature. The raw public
    // reply texts are only used by the local feature extractor.
    const res = await governedFetch(K.TWTTR_HOST,key,"user-replies-v2",
      {user:user.id,count:"80",...(cursor?{cursor}:{})},manual,true);
    if (!res.ok) return failure(res);
    const tweets = parseTimelineTweets(res.data);
    if (!tweets.length) break;
    records.push(...tweets);
    learned = learnReplyVoice(records,owner,user.id,now);
    const next = (res.data as {cursor?:{bottom?:unknown}})?.cursor?.bottom;
    if (learned?.samples===200 || typeof next!=="string" || !next || next.length>4096 || cursors.has(next)) break;
    cursors.add(next);
    cursor = next;
  }
  if (!learned || learned.samples<MIN_REPLY_VOICE) return {ok:false,error:"thin-voice"};
  if (!await valid()) return {ok:false,error:"changed"};
  await chrome.storage.local.set({[K.X_REPLY_VOICE_KEY]:learned});
  return {ok:true,profile:learned};
}
