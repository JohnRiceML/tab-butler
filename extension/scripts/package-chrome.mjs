/** Package a fixed list, never the working directory. Run after production verification. */
import "./check-dist.mjs";
import { files } from "./release-files.mjs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const base = fileURLToPath(new URL("../../", import.meta.url));
const output = join(base, "downloads");
const name = "goobi-chrome.zip";
const check = process.argv.includes("--check");
const stage = mkdtempSync(join(tmpdir(), "goobi-zip-"));
try {
  for (const entry of files) {
    const file = join(stage,entry);
    mkdirSync(dirname(file),{recursive:true});
    copyFileSync(join(base,"extension/dist",entry), file);
    chmodSync(file,0o644);
    utimesSync(file, 946684800, 946684800);
  }
  const path = join(check ? output : stage, name);
  if (!check) {
    execFileSync("zip", ["-q", "-X", "-9", path, ...files], { cwd: stage, env: {...process.env, TZ:"UTC"} });
  }
  const contents = execFileSync("unzip", ["-Z1", path], {encoding:"utf8"}).trim().split("\n");
  assert.deepEqual(contents, files, "ZIP must contain exactly the production files in the expected order");
  for (const entry of files) {
    const bytes = execFileSync("unzip", ["-p", path, entry], {maxBuffer: 10*1024*1024});
    assert(bytes.equals(readFileSync(join(stage,entry))), "Stale ZIP entry: " + entry);
  }
  const hash = createHash("sha256").update(readFileSync(path)).digest("hex");
  const checksum = hash + "  " + name + "\n";
  if (check) assert.equal(readFileSync(join(output,name+".sha256"),"utf8"), checksum);
  else {
    mkdirSync(output, {recursive:true});
    copyFileSync(path,join(output,name));
    writeFileSync(join(output,name+".sha256"), checksum);
  }
  console.log("Verified " + contents.length + " release files. SHA-256 " + hash);
} finally {
  rmSync(stage,{recursive:true,force:true});
}
