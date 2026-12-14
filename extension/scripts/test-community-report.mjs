/** A chronological replay with fictional local data, independent of network access. */
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
const bundle = await build({entryPoints:[fileURLToPath(new URL("../src/lib/community-report.ts", import.meta.url))],
  bundle:true, write:false, format:"esm"});
const {communityReport,regularFeedUrl} = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const day = 86400000, now = Date.UTC(2026, 4, 14, 18);
const ago = d => now - d * day;
let id = 0;
const visit = (handle,d,extra={}) => ({ownerHandle:"Me", handle, at:ago(d), kind:"reply", postId:String(++id), ...extra});
const first = visit("@Regular",12);
const data = {
  handle:"@ME", learningOwner:"me",
  ledger:{ownerHandle:"me",sent:[
    {at:ago(11),author:"regular",postId:first.postId,confirmation:"manual"},
    {at:ago(10),author:"burst",postId:"3"},
  ]},
  events:[
    first, first, visit("regular",10), visit("regular",10), visit("regular",0),
    ...Array.from({length:9},()=>visit("burst",9)),
    visit("single",6), visit("single",5), visit("hello",2,{kind:"mention"}),
    visit("promo",2,{text:"follow for follow"}),visit("me",4),visit("excluded",4,{ownerHandle:"another"}),
    visit("late",-2),visit("old",61), visit("early",10,{ownerHandle:undefined}),
  ],
};
const before = structuredClone(data);
const r = communityReport(data,now);
assert.deepEqual(data,before);
assert.equal(r.owner,"me");
assert.equal(r.legacy,true);
assert.equal(r.windowDays,6);
assert.equal(r.sent,1);
assert.equal(r.people.length,5);
const [a] = r.people;
assert.equal(a.handle,"regular");
assert.equal(a.replies,4);
assert.equal(a.replyDays,3);
assert.equal(a.answered,1);
assert.equal(a.later,1);
assert.equal(r.people.find(p=>p.handle==="burst").answered,0);
assert.deepEqual(r.groups.map(g=>[g.n,g.returned]),[[0,0],[2,1],[1,0],[1,1],[0,0]]);
assert.equal(communityReport({},now),null);
assert.equal(communityReport({...data,handle:"another"},now).people.length,1);
assert.equal(communityReport({...data,handle:"another"},now).sent,0);
const oneDay = communityReport({handle:"me", events:[visit("a",0,{text:"Agreed!"}),visit("b",0,{text:"Try a dry run"}),visit("b",0,{text:"Wow"})]},now);
assert.equal(oneDay.windowDays,0);
assert.equal(oneDay.comparison,null);
assert.deepEqual(oneDay.people.map(p=>p.replyWeight),[1,0.5]);
const history = Array.from({length:10},(_,i)=>[visit("p"+i,12),visit("p"+i,8),visit("p"+i,0)]).flat();
const noise = Array.from({length:20},()=>visit("noisy",7));
const replay = communityReport({handle:"me",events:[...history,...noise]},now);
assert.deepEqual(replay.comparison,{days:10,volume:9});
const mem = {version:1,owners:{me:{accounts:{regular:{exchanges:{[first.postId]:ago(11)}}}}}};
assert.equal(communityReport({...data,ledger:undefined,memory:mem},now).people[0].later,1);
assert.equal(communityReport({...data,handle:"other",memory:mem},now).people.length,0);
console.log("✓ Community report, daily weights, exact exchanges, owner isolation and replay");

{
  const own = (id,d) => visit("friend",d,{replyToId:id,replyScope:"original"});
  const report = communityReport({handle:"me",ledger:{ownerHandle:"me",sent:[
    {at:ago(6),author:"friend",postId:"543",confirmation:"manual"}]},
    events:[own("123",5),own("123",4),own("124",2),visit("friend",1,{replyToId:"42",replyScope:"thread"}),visit("friend",0)]},now);
  assert.equal(report.originals,1); assert.equal(report.regulars,1); assert.equal(report.resolved,4);
  assert.equal(report.afterOutreach,1); assert.equal(report.people[0].returns.posts,2);
  assert.equal(report.people[0].originalId,"124");
}
{
  const sample = [];
  for(let i=0;i<10;i++){
    const h="p"+i;
    const add=(offset,d)=>sample.push(visit(h,d,{replyScope:"original",replyToId:String(4000+i*10+offset)}));
    add(1,24);add(2,20);add(i===3?2:3,0);
  }
  for(let i=0;i<8;i++)sample.push(visit("busy",18,{replyScope:"original",replyToId:"5000"}));
  sample.push(visit("busy",0,{replyScope:"thread",replyToId:"5001"}));
  const checked=communityReport({handle:"me",events:sample},now);
  assert.deepEqual(checked.originalComparison,{candidates:11,weighted:9,volume:8});
}

{
  const original = (h,d,key,extra={}) => visit(h,d,{replyScope:"original",replyToId:String(key),...extra});
  const events = [
    original("Regular",3,9001),original("regular",1,9002),
    original("recent",2,9003),original("recent",0,9004),
    original("sameDay",1,9005),original("sameDay",1,9006),
    original("oneThread",2,9007),original("oneThread",1,9007),
    original("stale",21,9008),original("stale",16,9009),
    original("other",2,9010,{ownerHandle:"alt"}),original("other",1,9011,{ownerHandle:"alt"}),
    original("single",1,9012),visit("single",0),
    original("best",5,9013),original("best",3,9014),original("best",0,9015)
  ];
  const sent=[{at:ago(.5),author:"@Recent",postId:"111",confirmation:"manual"},
    {at:ago(2),author:"best",postId:"112",confirmation:"manual"}];
  const r=communityReport({handle:"me",events,ledger:{ownerHandle:"me",sent}},now);
  assert.deepEqual(r.regularHandles,["best","regular"]);
  assert.deepEqual(communityReport({handle:"me",events,ledger:{ownerHandle:"alt",sent}},now).regularHandles,["best","recent","regular"]);
  const url=new URL(regularFeedUrl([...r.regularHandles,"@REGULAR","bad OR from:bad"]));
  assert.equal(url.origin,"https://x.com");
  assert.equal(url.searchParams.get("q"),"(from:best OR from:regular) -filter:replies -filter:retweets");
  assert.equal(url.searchParams.get("f"),"live");
  assert.equal(regularFeedUrl([]),undefined);
  assert.equal(regularFeedUrl(Array.from({length:20},(_,i)=>"name"+i)).match(/from%3A/g).length,12);
}
