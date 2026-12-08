// Renders every .mmd in DIR to a PNG beside it with Mermaid in headless Chromium.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
const require = createRequire(process.env.UI + "/package.json");
const { chromium } = require("@playwright/test");
const dir = process.env.DIR;
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 2.5, viewport: { width: 1400, height: 1000 } });
await page.setContent(`<html><body style="margin:0;background:#fff"><div id="o"></div></body></html>`);
await page.addScriptTag({ path: path.join(process.env.MERMAID) });
await page.evaluate(() => mermaid.initialize({ startOnLoad: false, theme: "neutral",
  themeVariables: { fontFamily: "Times New Roman, serif", fontSize: "16px" },
  flowchart: { htmlLabels: true, curve: "basis" }, sequence: { mirrorActors: false, useMaxWidth: false }, er: { useMaxWidth: false } }));
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".mmd"))) {
  const src = fs.readFileSync(path.join(dir, f), "utf8");
  const ok = await page.evaluate(async (src) => {
    try { const { svg } = await mermaid.render("d" + Math.random().toString(36).slice(2), src);
      document.getElementById("o").innerHTML = svg; const s = document.querySelector("#o svg");
      s.style.maxWidth = "none"; return "ok"; } catch (e) { return String(e.message || e); }
  }, src);
  if (ok !== "ok") { console.log("FAIL", f, ok.slice(0, 200)); continue; }
  await page.locator("#o svg").screenshot({ path: path.join(dir, f.replace(".mmd", ".png")) });
  console.log("ok", f);
}
await browser.close();
