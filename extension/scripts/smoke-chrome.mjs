/** Optional offline clean-profile release test. Requires a Chrome for Testing executable and unzip. */
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const chrome = process.env.CHROME_FOR_TESTING;
if (!chrome) throw Error("Point CHROME_FOR_TESTING at your Chrome for Testing binary.");
const folder = realpathSync(mkdtempSync(join(tmpdir(), "goobi-chrome-smoke-")));
try {
  const unpacked = join(folder, "extension");
  const archive = fileURLToPath(new URL("../../downloads/goobi-chrome.zip",import.meta.url));
  execFileSync("unzip", ["-qq", archive, "-d", unpacked]);
  console.log("Verify the automatic welcome tab, Free mode, sample and optional setup. Quit this temporary browser when finished.");
  execFileSync(chrome, [
    "--no-first-run", "--no-default-browser-check", "--disable-background-networking",
    "--host-resolver-rules=MAP * ~NOTFOUND", "--user-data-dir="+join(folder, "profile"),
    "--load-extension="+unpacked, "--disable-extensions-except="+unpacked, "about:blank",
  ], {stdio:"ignore"});
} finally {
  rmSync(folder, {recursive:true, force:true, maxRetries:3});
}
