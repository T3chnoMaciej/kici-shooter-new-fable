#!/usr/bin/env node
/**
 * Headless screenshot helper (software WebGL).
 *   node tools/shot.mjs <url> <out.png> [--wait=ms] [--size=1280x720] [--eval="js to run in page before the shot"] [--click=x,y] [--keys=KeyW,Space]
 * Prints console errors / page errors to stdout. Exit code 1 if the page threw.
 * The page may set window.__ready = true to signal it is ready (waited for up to --wait ms, default 4000).
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('/opt/node-tools/node_modules/playwright'));
}

const args = process.argv.slice(2);
const url = args[0];
const out = args[1];
const opt = Object.fromEntries(args.slice(2).map((a) => a.replace(/^--/, '').split(/=(.*)/s).slice(0, 2)));
const wait = Number(opt.wait ?? 4000);
const [w, h] = (opt.size ?? '1280x720').split('x').map(Number);

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
let failed = false;
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') console.log(`[console.${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => {
  failed = true;
  console.log(`[pageerror] ${e.message}`);
});
await page.goto(url, { waitUntil: 'load' });
const t0 = Date.now();
while (Date.now() - t0 < wait) {
  if (await page.evaluate(() => (window).__ready === true).catch(() => false)) break;
  await page.waitForTimeout(100);
}
if (opt.click) {
  const [x, y] = opt.click.split(',').map(Number);
  await page.mouse.click(x, y);
  await page.waitForTimeout(300);
}
if (opt.keys) {
  for (const k of opt.keys.split(',')) await page.keyboard.press(k);
  await page.waitForTimeout(300);
}
if (opt.eval) {
  const r = await page.evaluate(opt.eval).catch((e) => `eval error: ${e.message}`);
  if (r !== undefined) console.log('[eval]', typeof r === 'string' ? r : JSON.stringify(r));
  await page.waitForTimeout(Number(opt.after ?? 500));
}
await page.screenshot({ path: out });
await browser.close();
console.log(`saved ${out}`);
process.exit(failed ? 1 : 0);
