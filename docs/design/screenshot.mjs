// Maakt screenshots van docs/design/richtingen/*.html (1440 px breed, volledige pagina).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const dir = join(dirname(fileURLToPath(import.meta.url)), "richtingen");
const files = JSON.parse(readFileSync(join(dir, "index.json"), "utf8"));
const browser = await chromium.launch();
for (const file of files) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(pathToFileURL(join(dir, file)).href);
  await page.screenshot({ path: join(dir, file.replace(".html", ".png")), fullPage: true });
  await page.close();
}
await browser.close();
console.log(`${files.length} screenshots`);
