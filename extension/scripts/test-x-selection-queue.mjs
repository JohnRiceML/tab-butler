/** Execute the real queue selector: automatic recommendations and explicit pins are distinct. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as esbuild from "esbuild";
const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(here, "../src/content/x-copilot.ts"), "utf8");
const parsed = ts.createSourceFile("x.ts", source, ts.ScriptTarget.Latest, true);
const fn = parsed.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === "topOpps");
assert(fn);
const built = await esbuild.build({ entryPoints: [join(here, "../src/lib/x-contribution.ts")], bundle: true, format: "esm", write: false });
const { assessXContribution, xSurfaceRisk } = await import("data:text/javascript;base64," + Buffer.from(built.outputFiles[0].text).toString("base64"));
const code = esbuild.transformSync(fn.getText(parsed) + "\nmodule.exports=topOpps;", { loader: "ts", format: "cjs" }).code;
const good = { id: "good", author: "builder", score: 0.7, text: "Activation fell after removing the sample project.", anchor: "removing the sample project", replyMove: "add_detail", replyBrief: "Suggest testing a guided first success before removing the example.", risk: "none" };
for (const dockSort of ["best", "reach", "recent", "easy"]) {
  const context = {
    module: { exports: {} }, Date, dockFilter: "", dockSort, assessXContribution,
    opps: new Map([["good", good], ["inflated", { ...good, id: "inflated", score: 1, risk: "hostile" }], ["pin", { ...good, id: "pin", score: 1, anchor: "invented detail", manual: true }]]),
    currentFreshOpeningScore: () => 0, bestFreshOpening: () => undefined, supporterSignals: () => ({}),
    rankScore: (o) => assessXContribution(o).eligible ? o.score : 0,
    recommendationFor: (o) => ({ discovery: assessXContribution(o).eligible ? o.score : 0 }), easyScore: (o) => assessXContribution(o).eligible ? o.score : 0,
  };
  runInNewContext(code, context);
  const rows = context.module.exports();
  assert(rows.some((o) => o.id === "good")); assert(rows.some((o) => o.id === "pin"));
  assert(!rows.some((o) => o.id === "inflated"), `${dockSort} cannot resurface a rejected assessment`);
}

{
  const posts = ["a", "@A", "b", "c", "d", "e", "f"].map((author, i) => ({ ...good, author, id: String(i), score: .95 - i * .035 }));
  const context = {
    module: { exports: {} }, Date, dockFilter: "", dockSort: "best", assessXContribution,
    opps: new Map(posts.map(o => [o.id, o])), rankScore: o => o.score,
    currentFreshOpeningScore: o => o.author === "d" ? 1 : 0, recommendationFor: o => ({ discovery: o.score }),
  };
  runInNewContext(code, context);
  assert.equal(context.module.exports().map(o => o.author).join(), "a,b,c,d,e,@A,f", "Best offers five distinct people before repeats without a cold pin");
  context.dockSort = "reach";
  assert.equal(context.module.exports()[0].author, "d", "Reach still highlights the best observed opening");
}
{
  // Exercise the real Best fit path, including an active concentration guard.
  // Eight contacts all replied previously, but only one visited distinct originals.
  const lib = async name => {
    const bundle = await esbuild.build({entryPoints:[join(here,"../src/lib/"+name+".ts")],bundle:true,format:"esm",write:false});
    return import("data:text/javascript;base64,"+Buffer.from(bundle.outputFiles[0].text).toString("base64"));
  };
  const now = Date.now(), day = 86_400_000;
  const sent = Array.from({length:8}, (_,i) => ({author:"visitor"+i,at:now-5*day,confirmation:"manual"}));
  const inbound = sent.flatMap(({author},i) => [0,1,2].map(d => ({
    ownerHandle:"me",handle:author,kind:"reply",at:now-60000-d*day,postId:String(100+i*10+d),
    replyScope:i===0?"original":"thread",replyToId:String(500+d),text:"Try the sample project"
  })));
  const posts = ["new", "visitor1", "@Visitor0", "visitor0", "other", "more", "last"].map((author,i) => ({
    ...good,author,id:String(i),score:i === 0 ? .84 : .79,replies:2,postedAt:now-8*60000
  }));
  const functions = parsed.statements.filter(node => ts.isFunctionDeclaration(node) &&
    ["supporterSignals","recentRepliesTo","recommendationFor","rankScore","topOpps"].includes(node.name?.text));
  const ctx = {
    ...await lib("supporters"), ...await lib("reply-recommendation"), ...await lib("learn-stats"),
    Date, dockSort:"best", dockFilter:"", opps:new Map(posts.map(p=>[p.id,p])), assessXContribution, xSurfaceRisk,
    _supporterMemo:{key:""},inboundRevision:1,inboundOwner:"me",inbound,replyLog:{ownerHandle:"me",sent,authors:{}},
    DAY_MS:day,authorSignals:()=>({}),authorReach:new Map(),knownFollowers:()=>4000,myFollowers:500,bandHiFor:()=>10,
    builderTierFor:()=>0,connectionEvidence:()=>undefined,relationshipMemory:{},learnLoopOn:false,
    applyMomentum:score=>score,opportunityMomentum:()=>undefined,currentFreshOpeningScore:()=>0
  };
  runInNewContext(esbuild.transformSync(functions.map(n=>n.getText(parsed)).join("\n"),{loader:"ts"}).code,ctx);
  assert.equal(ctx.supporterSignals(now).visitor0.paused,true);
  const ranked = ctx.topOpps();
  assert.equal(ranked[0].author,"@Visitor0","repeat original visits outrank a slightly higher cold fit even during concentration");
  assert.equal(ranked[1].author,"new","ordinary replies in threads receive no residual lift");
  assert.equal(new Set(ranked.slice(0,5).map(o=>o.author.replace(/^@/,"").toLowerCase())).size,5);
  ctx.dockSort = "reach";
  assert.equal(ctx.topOpps()[0].author,"new","explicit Reach is still independent");
}
{
  const log = parsed.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "logSentReply");
  const context = {
    inboundOwner: "me", replyLog: { ownerHandle: "me", sent: [] }, draftOppId: "123", draftOppAuthor: "@Liz",
    inbound: [{ handle: "liz", kind: "reply", postId: "123", at: 100, followers: 42 }],
    normalizeWatchHandle: x => x.slice(1).toLowerCase(), normalizeReply: x => x,
    sentSeq: 0, commentedIds: new Set(), invalidateLearnedMults() {}, SENT_MAX: 500,
  };
  const test = esbuild.transformSync(log.getText(parsed) + '\nlogSentReply(150, "blank as null?", undefined, undefined, undefined, "manual");', { loader: "ts" }).code;
  runInNewContext(test, context);
  const row = context.replyLog.sent[0];
  assert.equal(row.lane, "inbound"); assert.equal(row.source, "showed-up");
  assert.equal(row.ageMs, 50); assert.equal(row.followers, 42); assert.equal(row.score, undefined);
  context.inboundOwner = "different";
  runInNewContext(test, context);
  assert.equal(context.replyLog.sent[1].lane, undefined, "never infer from another account");
}

console.log("✓ X selection queue: every sort excludes ungrounded automatic opportunities and preserves explicit pins");

// Use the production handoff features and ledger writer without touching a user's data.
{
  const module = await esbuild.build({entryPoints:[join(here,"../src/lib/edit-learning.ts")],bundle:true,format:"esm",write:false});
  const edits = await import("data:text/javascript;base64,"+Buffer.from(module.outputFiles[0].text).toString("base64"));
  const functions = parsed.statements.filter(node => ts.isFunctionDeclaration(node) && ["draftSource","logSentReply"].includes(node.name?.text));
  const js = esbuild.transformSync(functions.map(n=>n.getText(parsed)).join("\n"),{loader:"ts"}).code;
  const ctx = { ...edits, inboundOwner:"me", editLearningOn:true, replyLog:{ownerHandle:"me",sent:[]},
    draftOppAuthor:"@Liz", inbound:[], normalizeWatchHandle:x=>x.toLowerCase(), normalizeReply:x=>x,
    sentSeq:0, commentedIds:new Set(), invalidateLearnedMults(){}, SENT_MAX:500, getSelf:()=>"me" };
  runInNewContext(js,ctx);
  const confirm = (id,account) => {
    ctx.draftOppId = String(id);
    const source = ctx.draftSource("Good point, this will save time for everyone.",ctx.draftOppId,account);
    ctx.logSentReply(id,"saves time",undefined,undefined,"community-spark","manual",source.before);
  };
  confirm(1,"other");
  ctx.editLearningOn = false; confirm(2,"me"); ctx.editLearningOn = true;
  for (let i=3;i<=5;i++) confirm(i,"me");
  const read = () => edits.editLearning(ctx.replyLog,"me",10);
  assert.equal(read().samples,3); assert.equal(read().guidance,"");
  confirm(6,"me"); assert.equal(read().samples,4); assert.match(read().guidance,/shortest/);
  assert(!JSON.stringify(ctx.replyLog.sent).includes("Good point"),"original draft text is not added to the ledger");
}
{
  const angle = parsed.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==="initialAngle");
  const js = esbuild.transformSync(angle.getText(parsed),{loader:"ts"}).code;
  const ctx={xDefaultAngle:"",learnedBestAngle:()=>"ask"};
  runInNewContext(js,ctx);
  assert.equal(ctx.initialAngle("ask"),"connect");
  assert.equal(ctx.initialAngle("value"),"value");
  ctx.xDefaultAngle="ask";
  assert.equal(ctx.initialAngle("value"),"ask");
}
