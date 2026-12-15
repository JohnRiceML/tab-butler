import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../src/lib/free-five.ts", import.meta.url))],
  bundle:true, write:false, format:"esm",
});
const { parseFreeLink, freeList, freePicks, addFreePosts, toggleFavorite } =
  await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
const now = new Date(2026,11,14,23,59).getTime();
const list = freeList(undefined, now);
assert.deepEqual(parseFreeLink("https://twitter.com/Mo/status/123/photo/1?s=20 a note"), {author:"Mo",id:"123",note:"a note",done:false});
for (const bad of ["javascript:alert(1)", "https://x.com@bad.example/name/status/5", "http://x.com/ok/status/2",
  "https://x.com/i/status/1", "https://x.com.evil.test/hi/status/1", "https://x.com/author/status/oops", "x.com/messages"])
  assert.equal(parseFreeLink(bad), undefined);
const lines = Array.from({length:8}, (_,i) => "x.com/person" + i + "/status/100" + i).join("\n");
const result = addFreePosts(list, lines + "\nx.com/person0/status/1000\nx.com/Person7/status/1100\nwrong");
assert.deepEqual(result, {added:9, duplicates:1, rejected:["wrong"]});
const ids = () => freePicks(list).picks.map(p => p.id);
assert.deepEqual(ids(), ["1100","1006","1005","1004","1003"]);
toggleFavorite(list,"Person1");
assert.equal(ids()[0],"1001");
list.posts[1].done = true;
assert.deepEqual(ids(), ["1100","1006","1005","1004"]);
assert.deepEqual(freeList(structuredClone(list), now),list);
const tomorrow = freeList(list,now+60000);
assert.deepEqual(tomorrow.posts,[]);
assert.deepEqual(tomorrow.favorites,["person1"]);
assert.equal(freeList({...list,posts:[{author:"<img>",id:"1"}]},now).posts.length,0);
assert.equal(addFreePosts(tomorrow,Array.from({length:51},(_,i)=>"x.com/name/status/"+(i+1)).join("\n")).added,50);
console.log("✓ Free Daily Five: safe links, batch input, favorites, deduplication, limit, restore and local midnight");
