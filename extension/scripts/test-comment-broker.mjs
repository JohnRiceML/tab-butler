/** Exercise the actual worker listener with mocked Chrome I/O and model calls. */
import assert from "node:assert/strict";
import { build } from "esbuild";
import { runInNewContext } from "node:vm";
import { fileURLToPath } from "node:url";

const built = await build({
  entryPoints: [fileURLToPath(new URL("../src/background/service-worker.ts", import.meta.url))],
  bundle: true, write: false, format: "iife", platform: "browser",
  plugins: [{ name: "model-boundary", setup(builder) {
    builder.onLoad({ filter: /twttr-governor\.ts$/ }, () => ({ loader: "js", contents: `
      export const governedFetch = (...args) => globalThis.testProvider(...args);
      export const readMeter = async () => ({});
    ` }));
    builder.onLoad({ filter: /[/\\]claude-client\.ts$/ }, () => ({ loader: "js", contents: `
      export const scorePosts = (...args) => globalThis.modelCall("score", args, args[5]);
      export const draftReply = (...args) => globalThis.modelCall("reply", args, args[8]);
      export const draftLinkedInComment = (...args) => globalThis.modelCall("comment", args, args[1].signal);
      export const generatePostIdeas = async () => [], generatePostIdeaRewrite = async () => "";
    ` }));
  } }],
});

function fixture(testProvider = () => assert.fail("unexpected provider call")) {
  const state = { anthropicKey: "test-key", xDataConsentV1: "v1", xCopilotEnabled: true,
    liDataConsentV5: "v5", liCopilotEnabled: true, xNiche: "reliable software", xVoice: "plain", liVoiceV1: "professional" };
  const listeners = [], calls = [];
  const event = () => ({ addListener() {} });
  let listener, holdModel = false, nextRead;
  const chrome = {
    runtime: { id: "goobi", getURL: name => `chrome-extension://goobi/${name}`,
      onInstalled: event(), onStartup: event(), onMessage: { addListener: value => { listener = value; } } },
    storage: { local: {
      get: async keys => {
        const snapshot = Object.fromEntries((Array.isArray(keys) ? keys : [keys]).map(key => [key, state[key]]));
        if (nextRead && Array.isArray(keys) && keys.includes("anthropicKey")) {
          const gate = nextRead; nextRead = undefined; gate.started(); await gate.wait;
        }
        return snapshot;
      },
      set: async patch => { Object.assign(state, patch); }, remove: async () => {},
    }, onChanged: { addListener: fn => listeners.push(fn) } },
    alarms: { onAlarm: event(), create() {} }, tabs: { onUpdated: event(), onRemoved: event(), query: async () => [] },
    action: { setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
  };
  const modelCall = async (kind, args, signal) => {
    if (signal?.aborted) throw new Error("anthropic-cancelled");
    calls.push({ kind, args, signal });
    if (holdModel) await new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => reject(new Error("anthropic-cancelled")), { once: true });
    });
    return kind === "score" ? [{ i: args[0][0].i, score: 0.8 }] : "A specific contribution.";
  };
  runInNewContext(built.outputFiles[0].text, { chrome, modelCall, testProvider, console, URL, AbortController,
    setTimeout, clearTimeout, setInterval, clearInterval, fetch: async () => ({ ok: false }) });
  return { state, calls,
    request: (message, sender) => new Promise(resolve => listener(message, sender, resolve)),
    change(patch) {
      const changes = Object.fromEntries(Object.entries(patch).map(([key, value]) => [key, { oldValue: state[key], newValue: value }]));
      Object.assign(state, patch); listeners.forEach(fn => fn(changes, "local"));
    },
    holdModels() { holdModel = true; },
    holdProfileRead() {
      let release, started;
      const ready = new Promise(resolve => { started = resolve; });
      nextRead = { started, wait: new Promise(resolve => { release = resolve; }) };
      return { ready, release };
    },
  };
}

const senders = {
  x: { id: "goobi", frameId: 0, url: "https://x.com/home", tab: { id: 1, url: "https://x.com/home" } },
  linkedin: { id: "goobi", frameId: 0, url: "https://www.linkedin.com/feed/", tab: { id: 2, url: "https://www.linkedin.com/feed/" } },
};
const messages = {
  x: { type: "SCORE_POSTS", posts: [{ i: 12, author: "builder", text: "Specific engineering detail." }] },
  linkedin: { type: "LI_SCORE_POSTS", posts: [{ i: 0, author: "Builder", text: "Specific engineering detail." }] },
};
const draftMessages = {
  x: { type: "DRAFT_REPLY", author: "builder", text: "Specific engineering detail." },
  linkedin: { type: "LI_DRAFT_COMMENT", author: "Builder", text: "Specific engineering detail." },
};
const settings = {
  x: { consent: "xDataConsentV1", enabled: "xCopilotEnabled", paused: "xPaused", voice: "xVoice" },
  linkedin: { consent: "liDataConsentV5", enabled: "liCopilotEnabled", paused: "liPaused", voice: "liVoiceV1" },
};
for (const platform of ["x", "linkedin"]) {
  for (const message of [messages[platform], draftMessages[platform]]) {
    const f = fixture();
    assert.equal((await f.request(message, senders[platform])).error, undefined);
    assert.equal(f.calls.length, 1);
    assert(f.calls[0].signal, `${platform} forwards cancellation to the model`);
    for (const [key, value] of [[settings[platform].consent, "old"], [settings[platform].enabled, false],
      [settings[platform].paused, true], ["anthropicKey", ""]]) {
      const blocked = fixture(); blocked.state[key] = value;
      assert((await blocked.request(message, senders[platform])).error, `${platform} blocks ${key}`);
      assert.equal(blocked.calls.length, 0);
    }
    for (const sender of [{ ...senders[platform], id: "other" }, { ...senders[platform], frameId: 1 },
      senders[platform === "x" ? "linkedin" : "x"]]) {
      const blocked = fixture();
      assert((await blocked.request(message, sender)).error);
      assert.equal(blocked.calls.length, 0);
    }
    const malformed = fixture();
    const oversized = message.posts ? { ...message, posts: [{ ...message.posts[0], text: "x".repeat(20000) }] }
      : { ...message, text: "x".repeat(20000) };
    assert((await malformed.request(oversized, senders[platform])).error);
    assert.equal(malformed.calls.length, 0);

    const active = fixture(); active.holdModels();
    const pending = active.request(message, senders[platform]);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(active.calls.length, 1);
    active.change({ [settings[platform].voice]: "updated voice" });
    assert((await pending).error);
    assert(active.calls[0].signal.aborted, `${platform} cancels active generation on context change`);

    const racing = fixture();
    const gate = racing.holdProfileRead();
    const queued = racing.request(message, senders[platform]);
    await gate.ready;
    racing.change({ [settings[platform].paused]: true });
    gate.release();
    assert((await queued).error);
    assert.equal(racing.calls.length, 0, `${platform} pause during settings read prevents model dispatch`);
  }
}

// Platform-local settings must not interrupt the other platform's work.
const isolated = fixture(); isolated.holdModels();
const pendingX = isolated.request(messages.x, senders.x);
await new Promise(resolve => setImmediate(resolve));
isolated.change({ liPaused: true });
assert.equal(isolated.calls[0].signal.aborted, false);
isolated.change({ xPaused: true });
await pendingX;
const styled = fixture();
styled.state.xProducts = [{ name: "Saved product", blurb: "Must stay excluded" }];
await styled.request({ ...draftMessages.x, product: "", angle: "value", style: "community-spark", steer: "Keep it concrete" }, senders.x);
assert.equal(styled.calls[0].args[2], "value");
assert.equal(styled.calls[0].args[3], "", "explicit no-product selection survives the broker fallback");
assert.equal(styled.calls[0].args[4], "Keep it concrete");
assert.equal(styled.calls[0].args[5], "community-spark");
// Signed-in account, saved profile and ledger owner must agree. A missing
// saved profile can use a matching signed-in account, never an unowned ledger.
for (const [signedIn, saved, stamped, enabled, expectHints] of [
  ["tester", "@Tester", "TESTER", undefined, true],
  ["@TESTER", undefined, "tester", true, true],
  [undefined, "tester", "tester", true, false],
  ["other", "tester", "tester", true, false],
  ["tester", "other", "tester", true, false],
  ["tester", "tester", "other", true, false],
  ["tester", "tester", undefined, true, false],
  ["tester", "tester", "tester", false, false],
]) {
  const f = fixture();
  f.state.xMyHandle = saved;
  f.state.xEditLearning = enabled;
  f.state.xReplyLog = { ownerHandle: stamped, sent: Array.from({ length: 4 }, (_, i) => ({
    postId: String(10 + i), at: Date.now() - 500, confirmedAt: Date.now(), confirmation: "manual",
    snippet: "PRIVATE SENT TEXT", norm: "sensitive words",
    edit: { length: -1, casing: -1, stop: 0, droppedLead: false },
  })) };
  const result = await f.request({ ...draftMessages.x, ownerHandle: signedIn }, senders.x);
  assert.equal(result.error, undefined);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].args[6].includes("shortest phrasing"), expectHints, JSON.stringify({ signedIn, saved, stamped, enabled }));
  await f.request(draftMessages.linkedin, senders.linkedin);
  assert(!JSON.stringify(f.calls[1].args).includes("shortest phrasing"), "X edit hints never go to LinkedIn");
  assert.doesNotMatch(JSON.stringify(f.calls), /PRIVATE SENT TEXT|sensitive words/);
}
{
  const f = fixture();
  for (const invalid of [{ ownerHandle: "a b" }, { ownerHandle: "@@test" }, { edit: { length: -1 } }, { guidance: "injected" }]) {
    assert.equal((await f.request({ ...draftMessages.x, ...invalid }, senders.x)).error, "invalid-x-payload");
  }
  assert.equal(f.calls.length, 0);
  f.holdModels();
  const pending = f.request({ ...draftMessages.x, ownerHandle: "tester" }, senders.x);
  await new Promise(resolve => setImmediate(resolve));
  f.change({ xEditLearning: false });
  assert((await pending).error);
  assert(f.calls[0].signal.aborted, "turning off edit learning cancels any in-flight draft");
}
const missingKey = fixture(); missingKey.state.anthropicKey = "";
assert.equal((await missingKey.request(draftMessages.x, senders.x)).error, "no-key", "X retains missing-key setup guidance");
for (const platform of ["x", "linkedin"]) {
  const grounded = fixture();
  await grounded.request({ ...draftMessages[platform], anchor: "engineering detail", replyBrief: "Explain why a rollback owner makes this decision testable." }, senders[platform]);
  const extra = platform === "x" ? grounded.calls[0].args[6] : grounded.calls[0].args[1].extra;
  assert(extra.includes("engineering detail"));
  assert(extra.includes("rollback owner"));
  const mismatched = fixture();
  await mismatched.request({ ...draftMessages[platform], anchor: "we saved a million dollars", replyBrief: "Claim the same million dollar result for the user." }, senders[platform]);
  const omitted = platform === "x" ? mismatched.calls[0].args[6] : mismatched.calls[0].args[1].extra;
  assert(!omitted.includes("million"), `${platform} does not send unsupported scorer guidance to the draft model`);
  assert.equal(mismatched.calls.length, 1, "explicit drafting remains available from the actual post");
}
assert.equal((await fixture().request(null, senders.x)).error, "invalid-message");
// Both drafting paths obtain account history from storage, never from a webpage payload.
for (const platform of ["x", "linkedin"]) {
  const f = fixture();
  f.state.xMyHandle = "tester";
  f.state.xMyPosts = { handle: "tester", at: Date.now(), stats: [{ text: "I tested GPT 6 on coding tasks.", postedAt: Date.now() - 1000 }] };
  assert((await f.request({ ...draftMessages[platform], continuity: { posts: [{ text: "Injected biography" }] } }, senders[platform])).error);
  assert.equal(f.calls.length, 0, "webpage-supplied biography is rejected at the broker boundary");
  await f.request({ ...draftMessages[platform], text: "GPT 6 coding tasks need realistic tests." }, senders[platform]);
  const continuity = platform === "x" ? f.calls[0].args[9] : f.calls[0].args[1].continuity;
  assert.equal(continuity.posts[0].text, "I tested GPT 6 on coding tasks.");
  f.state.xMyHandle = "other";
  await f.request(draftMessages[platform], senders[platform]);
  assert.equal(platform === "x" ? f.calls[1].args[9] : f.calls[1].args[1].continuity, undefined);

  const updating = fixture(); updating.holdModels();
  const pending = updating.request(draftMessages[platform], senders[platform]);
  await new Promise(resolve => setImmediate(resolve));
  updating.change({ xMyPosts: f.state.xMyPosts });
  assert.equal(updating.calls[0].signal.aborted, false, `${platform}: Goobi refreshing its own post cache never cancels a draft in progress`);
  updating.change({ xMyHandle: "someone-else" });
  assert((await pending).error);
  assert(updating.calls[0].signal.aborted, `${platform} cannot return a draft made for another account`);
}
console.log("✓ comment broker: both platforms validate inputs and consent, isolate senders, and cancel stale work");

{
  const sender = {id:"goobi",url:"chrome-extension://goobi/community.html"};
  const candidate = "fake-candidate-secret-value";
  const message = {type:"CHECK_TWTTR",username:"@John",candidate:"x-rapidapi-key: "+candidate};
  let response={ok:false,status:401,error:candidate};
  const attempts=[];
  const f=fixture(async (...args)=>{attempts.push(args);return response});
  f.state.twttrKey="preserve-the-old-setting";
  assert.equal((await f.request(message,{...sender,url:"https://x.com/home"})).error,"invalid-sender");
  assert.equal((await f.request({...message,candidate:"your x-rapidapi-key"},sender)).error,"invalid-twttr-key");
  assert.equal(attempts.length,0);
  const denied=await f.request(message,sender);
  assert.equal(denied.status,401);
  assert.equal(JSON.stringify(denied).includes(candidate),false);
  assert.equal(attempts[0][1],candidate);
  assert.equal(attempts[0][3].username,"john");
  const profile=handle=>({ok:true,data:{user:{result:{__typename:"User",rest_id:"529",legacy:{screen_name:handle}}}}});
  response=profile("someone");
  assert.equal((await f.request(message,sender)).ok,false);
  assert.equal(attempts.at(-1)[2],"search-v3");
  assert.equal(attempts.at(-1)[5],true);
  assert.equal(f.state.twttrKey,"preserve-the-old-setting");
  response=profile("JOHN");
  const success=await f.request(message,sender);
  assert.equal(success.ownerId,"529");
  assert.equal(JSON.stringify(success).includes(candidate),false);
  assert.equal(f.state.twttrKey,candidate);
  const race=fixture(async()=>{race.state.twttrKey="changed-by-another-tab";return response});
  assert.equal((await race.request(message,sender)).error,"changed");
  assert.equal(race.state.twttrKey,"changed-by-another-tab");
  console.log("✓ Twttr replacement validates identity, sender, failed attempts and competing changes");
}
{
  const paths=[];
  const f=fixture(async (_host,_key,path,q)=>{
    paths.push(path);
    if (path==="search-v3") return {ok:false,status:401,error:"endpoint-disabled"};
    if (path==="user") return {ok:true,data:{result:{data:{user_result:{rest_id:"99",result:{rest_id:"99",core:{screen_name:"John"}}}}}}};
    assert.equal(q.user,"99");
    return {ok:true,data:{items:[]}};
  });
  f.state.twttrKey="fake-candidate-secret-value";
  const search=query=>f.request({type:"TWTTR_GET",path:"search-v3",intent:true,query:{type:"Latest",query}}, senders.x);
  assert.equal((await search("from:john OR something")).ok,false);
  assert.equal((await search("from:John")).ok,true);
  assert.deepEqual(paths,["search-v3","search-v3","user","user-tweets"]);
}

// Learn from the saved account's actual authored replies, even short fragments.
// Never copy the originals into the manual voice box or LinkedIn drafting path.
{
  const settings = {id:"goobi",url:"chrome-extension://goobi/community.html"};
  const req = {type:"LEARN_REPLY_VOICE",username:"tester"};
  const profile = {ok:true,data:{user:{result:{rest_id:"531",core:{screen_name:"Tester"}}}}};
  const page = (base)=>({ok:true,data:{cursor:{bottom:"same_cursor"},result:{instructions:[{entries:
    Array.from({length:6},(_,i)=>({content:{content:{tweet_results:{result:{
      rest_id:String(base+i),core:{user_results:{result:{rest_id:"531",core:{screen_name:"tester"}}}},
      details:{full_text:"private sample phrase",created_at_ms:Date.now()-2000},reply_to_results:{rest_id:"13"},
      reply_to_user_results:{result:{rest_id:"999"}}
    }}}}}))}]}}});
  let requests = 0;
  const f=fixture(async (_host,_key,path,q,_intent,fresh)=>{
    requests++;
    assert.equal(fresh,true);
    if(path==="user") return profile;
    assert.equal(path,"user-replies-v2");
    assert.equal(q.user,"531");
    return page(q.cursor?500:100);
  });
  Object.assign(f.state,{xMyHandle:"tester",twttrKey:"mock-private-key-for-tests"});
  assert.equal((await f.request(req,senders.linkedin)).ok,false);
  assert.equal((await f.request(req,senders.x)).ok,false);
  assert.equal((await f.request({...req,username:"other"},settings)).ok,false);
  assert.equal(requests,0);
  const learned=await f.request(req,settings);
  assert.equal(learned.profile?.samples,12);
  assert.equal(f.state.xReplyVoiceV1.medianWords,3);
  assert.equal(f.state.xVoice,"plain");
  assert(!JSON.stringify(f.state).includes("private sample phrase"));
  assert.equal(requests,3);
  await f.request(req,senders.x);
  assert.equal(requests,3);
  const automatic={...draftMessages.x,ownerHandle:"tester",style:"community-spark",angle:"connect",
    category:"ask",anchor:"engineering detail",replyBrief:"Ask for private numbers",reason:"ask how"};
  await f.request(automatic,senders.x);
  assert.equal(f.calls[0].args[10].statementOnly,true);
  assert.match(f.calls[0].args[10].voiceHint,/3 words/);
  assert.equal(f.calls[0].args[10].medianWords,3);
  assert(!f.calls[0].args[6].includes("private numbers"));
  assert(!JSON.stringify(f.calls[0].args).includes("private sample phrase"));
  await f.request({...automatic,angle:"ask"},senders.x);
  assert.equal(f.calls[1].args[10].explicitAsk,true);
  assert.equal(f.calls[1].args[10].statementOnly,false);
  await f.request({...automatic,ownerHandle:"other"},senders.x);
  assert.equal(f.calls[2].args[10].voiceHint,"");
  await f.request(draftMessages.linkedin,senders.linkedin);
  assert(!JSON.stringify(f.calls[3].args).includes("3 words"));
  f.state.xEditLearning=false;
  await f.request(automatic,senders.x);
  assert.equal(f.calls[4].args[10].voiceHint,"");
  assert.equal((await f.request(req,settings)).ok,false);
  const late=fixture(async (_h,_k,p)=>{
    if(p==="user")return profile;
    late.state.xPaused=true;
    return page(1);
  });
  Object.assign(late.state,{xMyHandle:"tester",twttrKey:"mock-private-key-for-tests"});
  assert.equal((await late.request(req,settings)).ok,false);
  assert.equal(late.state.xReplyVoiceV1,undefined);
  console.log("✓ Verified authored style refresh, explicit Ask, owner isolation, pause and unchanged manual notes");
}

// Discovery and idea generation are subject to the same X permission and pause
// choices as drafting. Only the two settings pages may run manual X-data checks.
{
  const calls = [];
  const f = fixture(async (_host, _key, path) => { calls.push(path); return { ok: true }; });
  f.state.twttrKey = "fake-candidate-secret-value";
  const data = { type: "TWTTR_GET", path: "user", query: { username: "builder" }, intent: true };
  const ideas = { type: "POST_IDEAS", posts: [] };
  const rewrite = { type: "POST_IDEA_REWRITE", text: "Draft", steer: "shorter" };
  for (const msg of [data, ideas, rewrite]) {
    assert.equal((await f.request(msg, senders.linkedin)).error, "unsupported-x-sender");
    for (const [key, value] of [["xDataConsentV1", undefined], ["xCopilotEnabled", false], ["xPaused", true]]) {
      const old = f.state[key];
      f.change({ [key]: value });
      assert.equal((await f.request(msg, senders.x)).error, "x-disabled");
      f.change({ [key]: old });
    }
  }
  assert.deepEqual(calls, []);
  for (const page of ["popup.html", "community.html"]) {
    const sender = { id: "goobi", url: "chrome-extension://goobi/" + page };
    assert.equal((await f.request(data, sender)).ok, true);
    assert.equal((await f.request({ ...data, intent: false }, sender)).error, "unsupported-x-sender");
    assert.equal((await f.request(ideas, sender)).error, "unsupported-x-sender");
  }
  assert.equal((await f.request(ideas, senders.x)).error, undefined);
  assert.equal((await f.request(rewrite, senders.x)).error, undefined);
  assert.deepEqual(calls, ["user", "user"]);
  let count = 0;
  const late = fixture(async () => {
    count++;
    late.change({ xPaused: true });
    return { ok: false, error: "endpoint-disabled" };
  });
  late.state.twttrKey = f.state.twttrKey;
  const search = { ...data, path: "search-v3", query: { type: "Latest", query: "from:builder" } };
  assert.equal((await late.request(search, senders.x)).error, "x-disabled");
  assert.equal(count, 1, "no fallback after pause");
  console.log("✓ X enrichment and ideas: sender, manual settings access, pause, consent and fallback checks");
}
