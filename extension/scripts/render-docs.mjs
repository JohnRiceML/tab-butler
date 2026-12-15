/** Render documentation from the actual popup components, using only fictional fixtures.
 * Set HEADLESS_SHELL to a Chromium headless-shell binary. No live browser/profile is used. */
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const shell = process.env.HEADLESS_SHELL;
if (!shell) throw Error("Specify a Chromium HEADLESS_SHELL binary.");
const root = fileURLToPath(new URL("../", import.meta.url));
const output = join(root, "../docs/images");
const temp = mkdtempSync(join(tmpdir(), "goobi-documentation-"));
try {
  mkdirSync(output, {recursive:true});
  cpSync(join(root,"src/icons"),join(temp,"icons"),{recursive:true});
  const {outputFiles} = await build({bundle:true, write:false, format:"iife",
    stdin:{resolveDir:root, contents:`
      import {renderFree,bindFree} from "./src/popup/free";
      import {mountGoobi} from "./src/lib/goobi";
      import {renderXOnboarding} from "./src/popup/x-onboarding";
      const page = location.hash.slice(1), app = document.getElementById("app");
      if (page === "setup") {
        app.innerHTML = renderXOnboarding({});
        mountGoobi(document.getElementById("onboarding-goobi"), {reducedMotion:true});
      }
      else {
        app.innerHTML = renderFree();
        bindFree(app, () => {});
        if (page === "sample") app.querySelector('[data-free="demo"]').click();
      }
      document.querySelector(":focus")?.blur();
      window.scrollTo(0,0);
    `},
  });
  const html = readFileSync(join(root,"src/popup/popup.html"),"utf8")
    .replace('<script type="module" src="./popup.js"></script>', '<script src="fixture.js"></script>');
  writeFileSync(join(temp,"fixture.js"),outputFiles[0].text);
  const doc = join(temp,"preview.html");
  writeFileSync(doc,html);
  for (const [page,width,height] of [["free",396,732],["sample",396,950],["setup",396,830]]) {
    const image = join(output, page+".png");
    execFileSync(shell, ["--user-data-dir="+join(temp,"profile"),"--disable-background-networking","--disable-gpu","--hide-scrollbars",
      "--window-size="+width+","+height, "--screenshot="+image, pathToFileURL(doc).href+"#"+page], {timeout:20000});
  }
} finally {
  rmSync(temp, {recursive:true, force:true});
}
