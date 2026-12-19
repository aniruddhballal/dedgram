import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "../collector/node_modules/playwright/index.mjs";

const folder = path.dirname(fileURLToPath(import.meta.url));
const input = path.join(folder, "bots.md");
const output = path.join(folder, "unavailable bots.md");
const text = await fs.readFile(input, "utf8");
const unavailableText = await fs.readFile(output, "utf8").catch(() => "");
const allUrls = [...new Set(text.match(/https?:\/\/(?:www\.)?instagram\.com\/[A-Za-z0-9._]+\/?/g) ?? [])];
const unavailableUrls = new Set(
  unavailableText.match(/https?:\/\/(?:www\.)?instagram\.com\/[A-Za-z0-9._]+\/?/g) ?? [],
);
const urls = allUrls.filter((url) => !unavailableUrls.has(url));
console.log(`Availability check: ${input} -> ${output}`);
console.log(`Checking ${urls.length} profiles; skipping ${allUrls.length - urls.length} already listed as unavailable.`);
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
const unavailable = [];

for (const [index, url] of urls.entries()) {
  try {
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForTimeout(1500);
    const html = (await page.content()).toLowerCase();
    const title = (await page.title()).toLowerCase();
    const finalUrl = page.url().toLowerCase();
    const unavailablePage = [
      "sorry, this page isn't available",
      "the link you followed may be broken",
      "page isn't available",
      "profile isn't available",
      "user not found",
      "this page is not available",
    ].some((phrase) => html.includes(phrase));
    const unavailableStatus = response && response.status() >= 400;
    const unavailableTitle = /page isn't available|user not found|profile.*not found/.test(title);
    const notLoginOrChallenge = !finalUrl.includes("/accounts/login") && !html.includes("challenge_required");

    if ((unavailableStatus || unavailablePage || unavailableTitle) && notLoginOrChallenge) {
      unavailable.push(url);
      await fs.appendFile(output, `${url}\n`);
    }
    console.log(`${index + 1}/${urls.length} ${url}`);
  } catch (error) {
    console.log(`Skipped ${url}: ${error.message}`);
  }
}

await browser.close();
console.log(`Found ${unavailable.length} new unavailable profiles; results appended to ${output}`);
