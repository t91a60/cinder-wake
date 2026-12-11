import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const url = process.env.PLAY_URL || "http://127.0.0.1:8080/";
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
);
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("pageerror", (err) => errors.push(String(err)));

try {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForFunction(() => window.__ready === true && window.__controlsTest, null, { timeout: 30000 });
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForTimeout(400);

  const before = await page.evaluate(() => window.__controlsTest.getX());
  await page.evaluate(() => window.__controlsTest.setKeys(["KeyA", "KeyW"]));
  await page.waitForTimeout(500);
  const left = await page.evaluate(() => window.__controlsTest.getX());
  if (!(left < before - 15)) throw new Error(`A did not strafe left (${before} -> ${left})`);

  await page.evaluate(() => window.__controlsTest.setKeys(["KeyD", "KeyW"]));
  await page.waitForTimeout(500);
  const right = await page.evaluate(() => window.__controlsTest.getX());
  if (!(right > left + 15)) throw new Error(`D did not strafe right (${left} -> ${right})`);

  await page.evaluate(() => window.__controlsTest.setKeys(["Space"]));
  await page.waitForTimeout(350);
  const shots = await page.evaluate(() => window.__controlsTest.getShots());
  if (shots < 1) throw new Error("ship did not fire");
  await page.evaluate(() => window.__controlsTest.setKeys([]));

  mkdirSync("screenshots", { recursive: true });
  await page.screenshot({ path: "screenshots/actions-play.png" });
  if (errors.length) throw new Error(errors.join("\n"));
  console.log(JSON.stringify({ ok: true, before, left, right, shots }));
} finally {
  await browser.close();
}
