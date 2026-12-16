import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "../collector/node_modules/playwright/index.mjs";

const folder = path.dirname(fileURLToPath(import.meta.url));
const input = path.join(folder, "all bots.md");
const output = path.join(folder, "unavailable bots.md");
const text = await fs.readFile(input, "utf8");
const urls = [...new Set(text.match(/https?:\/\/(?:www\.)?instagram\.com\/[A-Za-z0-9._]+\/?/g) ?? [])];
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
const unavailable = [];

for (const [index, url] of urls.entries()) {
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    const body = (await page.locator("body").innerText()).toLowerCase();
    if (body.includes("sorry, this page isn't available") || body.includes("page isn't available")) {
      unavailable.push(url);
    }
    console.log(`${index + 1}/${urls.length} ${url}`);
  } catch (error) {
    console.log(`Skipped ${url}: ${error.message}`);
  }
}

await browser.close();
await fs.writeFile(output, unavailable.length ? `${unavailable.join("\n")}\n` : "");
console.log(`Wrote ${unavailable.length} unavailable profiles to ${output}`);
