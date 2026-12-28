import { chromium } from "playwright";
import fs from "fs";

const browser = await chromium.launch({ headless: false, slowMo: 300 });
const page = await browser.newPage({
  locale: "id-ID",
  viewport: { width: 1366, height: 900 },
  userAgent:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
});

await page.goto("https://bri.co.id/web/guest/kurs-detail", {
  waitUntil: "domcontentloaded",
  timeout: 60000,
});
await page.waitForTimeout(15000);

console.log("Judul halaman:", await page.title());
console.log("Jumlah div.border-b:", await page.locator("div.border-b").count());
console.log(
  "Ada teks TT COUNTER:",
  await page.getByText("TT COUNTER").count(),
);

await page.screenshot({ path: "debug.png", fullPage: true });
fs.writeFileSync("debug.html", await page.content());
console.log("Tersimpan: debug.png dan debug.html");

await browser.close();