import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
async function load(module) {
  const result = await build({entryPoints:[fileURLToPath(new URL("../src/lib/"+module+".ts",import.meta.url))],bundle:true,write:false,format:"esm"});
  return import("data:text/javascript;base64,"+Buffer.from(result.outputFiles[0].text).toString("base64"));
}
const {backfillHistory,combineHistory} = await load("community-backfill");
const {rapidKey,connectionMessage} = await load("twttr-connection");
const mock="mock-value-for-unit-tests";
assert.equal(rapidKey("  X-RapidAPI-Key: '"+mock+"' "),mock);
for (const input of [null,34,"your x-rapidapi-key (twitter241)","your-rapidapi-key-here",mock+"\nHeader: etc","a".repeat(601)]) assert.equal(rapidKey(input),"");
for (const status of [401,403,429]) {
  const msg=connectionMessage({ok:false,status,error:mock});
  assert.match(msg,new RegExp(String(status)));
  assert(!msg.includes(mock));
}
const now=Date.UTC(2026,11,14), day=86400000;
function tweet(id,parent,conversation,recipient="99",at=now-day) {
  const result={rest_id:id,core:{user_results:{result:{rest_id:"102",legacy:{screen_name:"alice"}}}},
    legacy:{full_text:"@john does that work offline?",created_at:new Date(at).toUTCString(),conversation_id_str:conversation,
      in_reply_to_status_id_str:parent,in_reply_to_user_id_str:recipient,in_reply_to_screen_name:"john"}};
  return { content:{itemContent:{tweet_results:{result}}} };
}
const page=(...entries)=>({ok:true,data:{timeline:{instructions:[{entries}]}}});
const first=tweet("2131000000000000001","10","10");
const batches=[],queries=[], options={owner:"john",ownerId:"99",now,originals:new Set(),ownReplies:new Set(["12"]),
  async save(batch){batches.push(batch)},stopped:()=>false};
const pages=[page(first,first,tweet("1","10","10","88"),tweet("2","10","10","99",now-day*61)),
  page(first,tweet("2130000000000000002","12","10")),{ok:false,status:401}];
const res=await backfillHistory({...options,async fetchPage({query}){queries.push(query);return pages.shift()}});
assert.equal(res.count,2);
assert.equal(res.pages,2);
assert.match(res.reason,/401/);
assert.match(queries[0],/to:john -from:john filter:replies since:2026-10-15/);
assert.match(queries[1],/max_id:2131000000000000000$/);
assert.match(queries[2],/max_id:2130000000000000001$/);
assert.deepEqual(batches.flat().map(e=>e.replyScope),["original","thread"]);
const original=batches[0][0], unknown={...original,legacy:true};
const stored=[unknown,{...original,ownerHandle:"someone"}];
const merge=(raw)=>combineHistory(raw,batches.flat(),"john","john",now,options.originals,options.ownReplies);
assert.deepEqual(merge(merge(stored)),merge(stored));
assert.equal(merge(stored).length,3);
assert.equal(merge(stored).filter(e=>e.ownerHandle==="john"&&!e.legacy).length,2);
let calls=0;
assert.equal((await backfillHistory({...options,async fetchPage(){calls++;return page(first)}})).count,1);
assert.equal(calls,2);
assert.equal((await backfillHistory({...options,stopped:()=>true,fetchPage:()=>assert.fail()})).pages,0);
await assert.rejects(()=>backfillHistory({...options,owner:"john OR something"}),/Invalid profile/);
console.log("✓ History sync preserves partial results, exact IDs, correct owners, deduplication, and stop conditions");
const {backfillOriginals}=await load("community-backfill");
const {parseUser}=await load("twttr");
const profile=parseUser({result:{data:{user_result:{rest_id:"99",result:{rest_id:"99",core:{screen_name:"John"}}}}}});
assert.equal(profile.handle,"John");
function originalPost(id,days) {
  return {content:{content:{tweet_results:{result:{rest_id:id,core:{user_results:{result:{rest_id:"99",core:{screen_name:"john"}}}},
    details:{created_at_ms:now-days*day,full_text:"what worked?"}}}}}};
}
function paged(entries,bottom) {return {ok:true,data:{result:{instructions:[{entries}]},cursor:{bottom}}}}
const timeline=[paged([originalPost("5",90),originalPost("10",7)],"older"),paged([originalPost("11",12),originalPost("7",62)]),
  paged([first,first,tweet("35","13","10"),tweet("38","10","10","91")],"more"),
  paged([first,tweet("42","10","10")]),paged([tweet("60","11","11")])];
const endpoints=[],events=[];
const validated=await backfillOriginals({...options,originals:new Set(),ownReplies:new Set(),
  async fetchPage(path,q){endpoints.push([path,q.cursor,q.pid]);return timeline.shift()},
  async save(rows){events.push(...rows)}});
assert.equal(validated.boundary,true);
assert.equal(validated.found,2);
assert.equal(validated.checked,2);
assert.equal(validated.count,3);
assert.deepEqual(events.map(e=>e.replyToId),["10","10","11"]);
assert.deepEqual(endpoints,[["user-tweets",undefined,undefined],["user-tweets","older",undefined],
  ["comments",undefined,"10"],["comments","more","10"],["comments",undefined,"11"]]);
assert.equal(events.every(e=>e.replyScope==="original"),true);
const interrupted=[paged([originalPost("10",7),originalPost("11",12)]),paged([first]),{ok:false,status:401,error:"endpoint-disabled"}];
const partial=await backfillOriginals({...options,async fetchPage(){return interrupted.shift()}});
assert.equal(partial.count,1);assert.equal(partial.checked,1);assert.match(partial.reason,/disabled/);
console.log("✓ Original post backfill handles nested profiles, cursors, pinned posts, direct parents and interrupted checks");
