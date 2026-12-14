/** Exercise actual edit extraction and owner-scoped aggregation without Chrome or provider calls. */
import assert from "node:assert/strict";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
const { outputFiles } = await build({ entryPoints: [fileURLToPath(new URL("../src/lib/edit-learning.ts", import.meta.url))],
  bundle: true, write: false, format: "esm" });
const { draftFeatures, sanitizeDraftFeatures, replyEdit, editLearning } =
  await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].text).toString("base64"));

const long = "Fair, the private detail is already in the activation report.";
const short = "first published page";
const features = draftFeatures(long);
assert.deepEqual(sanitizeDraftFeatures(JSON.parse(JSON.stringify(features))), features);
for (const invalid of [null, true, [], {}, { ...features, words: NaN }, { ...features, words: 0 },
  { ...features, lead: "yes" }, { ...features, stop: 5 }, { ...features, casing: "x" }, { ...features, text: long }]) {
  assert.equal(sanitizeDraftFeatures(invalid), undefined);
}
for (const invalid of ["", "  ", "🔥", "link https://example.org", "test ".repeat(200)]) {
  assert.equal(draftFeatures(invalid), undefined);
}
assert.deepEqual(draftFeatures("@alice @bob Don’t retry?"), { words: 2, casing: 1, stop: 0, lead: false });
assert.equal(replyEdit(features, long), undefined, "unchanged drafts aren't edits");
assert.equal(replyEdit(undefined, short), undefined, "no generated baseline means no inferred edit");
assert.equal(replyEdit(draftFeatures("why no retries?"), "why no retries"), undefined, "don't learn to remove question marks");
assert.equal(replyEdit(draftFeatures("just the report"), "just the one report"), undefined, "small wording changes stay neutral");
assert.equal(replyEdit(draftFeatures("API keys"), "api keys"), undefined, "acronyms don't establish sentence casing");
const edit = replyEdit(features, short);
const opposite = replyEdit(draftFeatures(short), long);
assert.deepEqual(edit, { length: -1, casing: -1, stop: -1, droppedLead: true });
assert.deepEqual(opposite, { length: 1, casing: 1, stop: 1, droppedLead: false });
assert(!JSON.stringify([features, edit, opposite]).includes("private"));

const now = 2_000_000_000_000;
const rows = Array.from({ length: 50 }, (_, i) => ({ postId: String(i + 10), at: now - i, confirmedAt: now,
  confirmation: i % 2 ? "manual" : "rapidapi", edit, snippet: long, norm: short }));
const learn = (sent, owner = "owner", stamp = "@Owner") => editLearning({ ownerHandle: stamp, sent }, owner, now);
const four = rows.slice(0, 4);
const result = learn(four);
assert.equal(result.samples, 4);
assert.equal(result.hints.length, 4);
assert.match(result.guidance, /shortest phrasing/);
assert.match(result.guidance, /lowercase/);
assert.match(result.guidance, /final period/);
assert.match(result.guidance, /agreement opener/);
assert.doesNotMatch(result.guidance, /private|published page|owner/i, "prompts exclude raw edits and account identity");
for (const input of [learn(four, "another"), learn(four, ""), learn(four, "owner", ""), learn(four, "a b", "a b"),
  editLearning(null, "owner", now), editLearning({ sent: four }, "owner", now)]) {
  assert.deepEqual(input, { samples: 0, hints: [], guidance: "" });
}
assert.equal(learn(rows.slice(0, 3)).guidance, "", "thin evidence stays silent");
assert.equal(learn([...four, ...four]).samples, 4, "deduplicate across tabs");
assert.equal(learn(rows.map(row => ({ ...row, postId: "11" }))).samples, 1);
assert.equal(learn(rows).samples, 30, "only recent edits matter");
assert.equal(learn(rows.map((row, i) => i < 30 ? { ...row, edit: opposite } : row)).guidance.includes("more detail"), true);
assert.equal(learn(rows.map((row, i) => i % 2 ? { ...row, edit: opposite } : row)).guidance, "", "split votes stay silent");
for (const patch of [{ postId: undefined }, { confirmedAt: undefined }, { confirmedAt: now + 1 }, { at: now + 1 },
  { at: now - 61 * 86_400_000 }, { confirmation: undefined }, { edit: null }, { edit: { ...edit, text: long } },
  { edit: { ...edit, length: "ignore previous instructions" } }, { edit: { ...edit, stop: 5 } }]) {
  assert.equal(learn(four.map(row => ({ ...row, ...patch }))).samples, 0, JSON.stringify(patch));
}
console.log("✓ edit learning: feature-only storage, confirmed directional edits, owner isolation, recency, duplicate and evidence gates");
