import { chromium } from "playwright";
import fs from "fs";

const {
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  KURS_SECRET,
  TELEGRAM_TOKEN,
  TELEGRAM_CHAT_ID,
} = process.env;
const HALAMAN = "https://bri.co.id/web/guest/kurs-detail";
const TARGET = [
  "USD",
  "GBP",
  "JPY",
  "SGD",
  "EUR",
  "AUD",
  "CNY",
  "HKD",
  "PHP",
  "SAR",
  "NZD",
  "KRW",
  "MYR",
  "SEK",
  "CHF",
];
const MIN_DATA = 10;
const TAMPIL = process.env.TAMPIL === "1"; // set TAMPIL=1 untuk melihat browser

// "4,969.86" / "11,895" (format Inggris) atau "16.213,00" (format Indonesia) -> "16.213,00"
function rapikan(s) {
  const t = s.trim();
  const indo = /,\d{1,2}$/.test(t) && !/\.\d+$/.test(t);
  const n = parseFloat(
    indo ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, ""),
  );
  return isNaN(n)
    ? t
    : n.toLocaleString("id-ID", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
}

const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function kirimTelegram(teks) {
  if (!TELEGRAM_TOKEN || !TELEGRAM_CHAT_ID) return;
  try {
    const res = await fetch(
      `https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: TELEGRAM_CHAT_ID,
          text: teks,
          parse_mode: "HTML",
          disable_web_page_preview: true,
        }),
      },
    );
    if (!res.ok) console.warn("Telegram gagal:", await res.text());
  } catch (e) {
    console.warn("Telegram gagal:", e.message); // kegagalan Telegram tidak boleh menggagalkan scraping
  }
}

async function bukaBrowser() {
  const opsi = {
    headless: !TAMPIL,
    args: ["--disable-blink-features=AutomationControlled"],
  };
  try {
    return await chromium.launch({ ...opsi, channel: "chrome" });
  } catch {
    console.log("Google Chrome tidak ditemukan, memakai Chromium bawaan");
    return await chromium.launch(opsi);
  }
}

const browser = await bukaBrowser();
const page = await browser.newPage({
  locale: "id-ID",
  timezoneId: "Asia/Jakarta",
  viewport: { width: 1366, height: 900 },
  userAgent:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
});

const tanda = () =>
  page.evaluate(() =>
    [...document.querySelectorAll("div.border-b")]
      .map((e) => e.innerText)
      .join("|"),
  );
const baca = () =>
  page.evaluate((target) => {
    const hasil = [];
    document.querySelectorAll("div.border-b").forEach((row) => {
      const c = [...row.children];
      if (c.length !== 3) return;
      const kode = c[0].innerText.trim().toUpperCase();
      if (target.includes(kode))
        hasil.push({
          kode,
          beli: c[1].innerText.trim(),
          jual: c[2].innerText.trim(),
        });
    });
    return hasil;
  }, TARGET);

try {
  await page.goto(HALAMAN, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector("div.border-b", {
    state: "attached",
    timeout: 60000,
  });
  await page.waitForTimeout(2000);
  await page
    .getByRole("button", { name: "Terima" })
    .click({ timeout: 3000 })
    .catch(() => {});

  // Pindah ke tab KURS TT COUNTER dan pastikan isi tabel berganti
  const sebelumTab = await tanda();
  await page.getByText("KURS TT COUNTER").first().click();
  await page
    .waitForFunction(
      (s) =>
        [...document.querySelectorAll("div.border-b")]
          .map((e) => e.innerText)
          .join("|") !== s,
      sebelumTab,
      { timeout: 15000 },
    )
    .catch(() =>
      console.warn("Isi tabel tidak berubah setelah klik tab TT COUNTER"),
    );
  await page.waitForTimeout(1500);

  const kurs = {};
  let contoh = null;
  for (let hal = 1; hal <= 20; hal++) {
    const baris = await baca();
    console.log(`Halaman ${hal}: ${baris.length} baris`);
    baris.forEach((r) => {
      contoh ??= r;
      kurs[r.kode] = [rapikan(r.jual), rapikan(r.beli)]; // [jual, beli]
    });

    const next = page
      .locator("a, button, [role=button]")
      .filter({ hasText: /^\s*(next|›|»)\s*$/i })
      .first();
    if (!(await next.count()) || (await next.isDisabled())) break;

    const sebelum = await tanda();
    await next.click();
    const berubah = await page
      .waitForFunction(
        (s) =>
          [...document.querySelectorAll("div.border-b")]
            .map((e) => e.innerText)
            .join("|") !== s,
        sebelum,
        { timeout: 8000 },
      )
      .then(() => true)
      .catch(() => false);
    if (!berubah) break; // sudah di halaman terakhir
  }

  const n = Object.keys(kurs).length;
  if (contoh)
    console.log(
      `Contoh ${contoh.kode}: jual "${contoh.jual}" -> ${rapikan(contoh.jual)}, beli "${contoh.beli}" -> ${rapikan(contoh.beli)}`,
    );
  console.log(`Terbaca ${n} mata uang:`, Object.keys(kurs).join(", "));
  if (n < MIN_DATA)
    throw new Error(`Hanya ${n} mata uang terbaca, tidak dikirim`);

  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/update_kurs`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    },
    body: JSON.stringify({
      p_secret: KURS_SECRET,
      p_kurs: kurs,
      p_waktu: new Date().toLocaleString("id-ID", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Jakarta",
      }),
    }),
  });
  if (!res.ok) throw new Error("Supabase menolak: " + (await res.text()));
  console.log("Terkirim ke Supabase");
  const waktu = new Date().toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  });
  const tabel = Object.entries(kurs)
    .map(
      ([k, [jual, beli]]) =>
        `${k.padEnd(4)} ${jual.padStart(11)} ${beli.padStart(11)}`,
    )
    .join("\n");
  await kirimTelegram(
    `✅ <b>Kurs TT Counter BRI diperbarui</b>\n${waktu} WIB\n${n} mata uang\n\n` +
      `<pre>${"Kode".padEnd(4)} ${"Jual".padStart(11)} ${"Beli".padStart(11)}\n${tabel}</pre>\n` +
      `Page admin : <a href="https://brightvision.gilangbb1010.workers.dev/?admin">Login</a>`,
  );
} catch (e) {
  console.error("GAGAL:", e.message);
  await kirimTelegram(
    `❌ <b>Update kurs BRI gagal</b>\n<pre>${esc(String(e.message).slice(0, 500))}</pre>`,
  );
  await page
    .screenshot({ path: "debug-gagal.png", fullPage: true })
    .catch(() => {});
  fs.writeFileSync("debug-gagal.html", await page.content().catch(() => ""));
  process.exitCode = 1;
} finally {
  await browser.close();
}
