#!/usr/bin/env node
/**
 * Kici-Shooter 67 - headless end-to-end smoke test (software WebGL).
 *
 *   npm run build && node tools/e2e.mjs [--scenario=offline|online|menus|all] [--maps=pokoj,kuchnia] [--out=dir] [--base=http://host:port] [--seconds=14]
 *
 * offline: for each map, autostart a bot match, drive the local player (aim at nearest enemy, run, shoot),
 *          take first-person + third-person screenshots, collect console errors and renderer stats.
 * online:  starts the dedicated server, connects two browser pages through quick play, checks they see each other.
 * menus:   screenshots of the main menu.
 * Exit code 1 if any page error / console error occurred or a check failed.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('/opt/node-tools/node_modules/playwright'));
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const opt = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split(/=(.*)/s).slice(0, 2)));
const scenario = opt.scenario ?? 'all';
const out = path.resolve(opt.out ?? path.join(root, 'test-results', 'e2e'));
const seconds = Number(opt.seconds ?? 14);
const port = Number(opt.port ?? 6799);
fs.mkdirSync(out, { recursive: true });

const problems = [];
const note = (m) => console.log(m);
const fail = (m) => {
  problems.push(m);
  console.log('FAIL: ' + m);
};

let server = null;
let base = opt.base;
if (!base) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kici-e2e-'));
  server = spawn(process.execPath, [path.join(root, 'dist-server', 'server.cjs')], {
    env: { ...process.env, PORT: String(port), KICI_DATA_DIR: dataDir, KICI_STATIC_DIR: path.join(root, 'dist') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (d) => process.stdout.write('[server] ' + d));
  server.stderr.on('data', (d) => process.stdout.write('[server:err] ' + d));
  base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 50 && !up; i++) {
    await new Promise((r) => setTimeout(r, 200));
    up = await fetch(base + '/health').then((r) => r.ok).catch(() => false);
  }
  if (!up) {
    fail('server did not start');
    server.kill();
    process.exit(1);
  }
}

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--autoplay-policy=no-user-gesture-required'],
});

async function newPage(tag, size = { width: 1280, height: 720 }) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    if (/GPU stall|GL Driver Message|favicon/.test(text)) return;
    fail(`[${tag}] console.error: ${text}`);
  });
  page.on('pageerror', (e) => fail(`[${tag}] pageerror: ${e.message}\n${e.stack ?? ''}`));
  return page;
}

const DRIVE = `(() => {
  const k = window.__kici; const g = k && k.game; const c = g && g.client; if (!c) return null;
  const v = c.view; const me = v.local;
  const info = { phase: v.match.phase, timeLeft: v.match.timeLeft, players: v.players.size, alive: !!(me && me.alive), hp: me ? me.hp : 0,
    kills: 0, deaths: 0, fps: k.engine.fps, calls: k.engine.renderer.info.render.calls, tris: k.engine.renderer.info.render.triangles, map: v.map.id, ping: v.ping };
  const r = v.roster.find((x) => x.id === v.localId); if (r) { info.kills = r.kills; info.deaths = r.deaths; }
  if (!me || !me.alive) return info;
  let best = null, bd = 1e9;
  for (const p of v.players.values()) { if (p.isLocal || !(p.flags & 1)) continue; const d = Math.hypot(p.pos.x - me.eye.x, p.pos.y - me.eye.y, p.pos.z - me.eye.z); if (d < bd) { bd = d; best = p; } }
  if (best) { const dx = best.pos.x - me.eye.x, dz = best.pos.z - me.eye.z; k.input.yaw = Math.atan2(-dx, -dz); k.input.pitch = Math.atan2(best.pos.y + 0.95 - me.eye.y, Math.hypot(dx, dz)); info.target = bd; }
  return info;
})()`;

async function waitFor(page, expr, ms, what) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await page.evaluate(expr).catch(() => false)) return true;
    await page.waitForTimeout(150);
  }
  fail(`timeout waiting for ${what}`);
  return false;
}

async function playFor(page, tag, secs, shots) {
  await page.mouse.move(640, 360);
  await page.keyboard.down('KeyW');
  await page.mouse.down();
  let last = null;
  const t0 = Date.now();
  let shotIdx = 0;
  while (Date.now() - t0 < secs * 1000) {
    last = (await page.evaluate(DRIVE).catch((e) => ({ error: String(e) }))) ?? last;
    const el = (Date.now() - t0) / 1000;
    if (shotIdx < shots.length && el >= shots[shotIdx].at) {
      const s = shots[shotIdx++];
      if (s.before) await s.before(page);
      await page.screenshot({ path: path.join(out, `${tag}-${s.name}.png`) });
    }
    await page.waitForTimeout(90);
  }
  await page.mouse.up();
  await page.keyboard.up('KeyW');
  return last;
}

async function offline(mapId) {
  const tag = `offline-${mapId}`;
  const page = await newPage(tag);
  await page.goto(`${base}/?autostart=1&map=${mapId}&bots=8&lang=pl&time=90&frags=50`, { waitUntil: 'load' });
  if (!(await waitFor(page, '!!(window.__kici && window.__kici.game && window.__kici.game.client && window.__kici.game.client.view.local)', 30000, `${tag} local player`))) {
    await page.screenshot({ path: path.join(out, `${tag}-timeout.png`) });
    await page.context().close();
    return;
  }
  await waitFor(page, 'window.__kici.game.client.view.match.phase === "live"', 15000, `${tag} live phase`);
  const info = await playFor(page, tag, seconds, [
    { at: 1.0, name: 'fp1' },
    { at: 5, name: 'fp2' },
    { at: 8, name: 'tp', before: (p) => p.keyboard.press('KeyV') },
    { at: 10.5, name: 'score', before: async (p) => { await p.keyboard.press('KeyV'); await p.keyboard.down('Tab'); await p.waitForTimeout(250); } },
  ]);
  await page.keyboard.up('Tab');
  note(`[${tag}] ${JSON.stringify(info)}`);
  if (!info || info.error) fail(`${tag}: drive failed ${info && info.error}`);
  else {
    if (info.players < 8) fail(`${tag}: expected 8 players, got ${info.players}`);
    if (info.calls > 320) fail(`${tag}: draw calls ${info.calls} over budget`);
    if (info.tris > 400000) fail(`${tag}: triangles ${info.tris} over budget`);
  }
  await page.context().close();
}

async function online() {
  const a = await newPage('online-a');
  const b = await newPage('online-b');
  await a.goto(`${base}/?autojoin=&lang=pl&class=psotka`, { waitUntil: 'load' });
  await b.goto(`${base}/?autojoin=&lang=en&class=babel`, { waitUntil: 'load' });
  const ready = '!!(window.__kici && window.__kici.game && window.__kici.game.client && window.__kici.game.client.view.local)';
  const okA = await waitFor(a, ready, 30000, 'online-a local player');
  const okB = await waitFor(b, ready, 30000, 'online-b local player');
  if (okA && okB) {
    await waitFor(a, 'window.__kici.game.client.view.match.phase === "live"', 15000, 'online live phase');
    const [ia, ib] = await Promise.all([
      playFor(a, 'online-a', 9, [{ at: 4, name: 'fp' }]),
      playFor(b, 'online-b', 9, [{ at: 5, name: 'fp' }]),
    ]);
    note(`[online-a] ${JSON.stringify(ia)}`);
    note(`[online-b] ${JSON.stringify(ib)}`);
    const humans = await a.evaluate('window.__kici.game.client.view.roster.filter((r) => !r.bot).length');
    if (humans !== 2) fail(`online: expected 2 humans in the room, got ${humans}`);
    const sameRoom = await Promise.all([a, b].map((p) => p.evaluate('window.__kici.game.client.view.room && window.__kici.game.client.view.room.id')));
    if (!sameRoom[0] || sameRoom[0] !== sameRoom[1]) fail(`online: clients are in different rooms ${sameRoom}`);
    await a.keyboard.press('Enter');
    await a.waitForTimeout(200);
    await a.keyboard.type('six seven');
    await a.keyboard.press('Enter');
    await b.waitForTimeout(800);
    await b.screenshot({ path: path.join(out, 'online-b-chat.png') });
  }
  await a.context().close();
  await b.context().close();
}

async function menus() {
  const page = await newPage('menus');
  await page.goto(`${base}/?lang=pl`, { waitUntil: 'load' });
  await waitFor(page, 'window.__ready === true', 15000, 'menu ready');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(out, 'menu-main.png') });
  const small = await newPage('menus-small', { width: 1024, height: 640 });
  await small.goto(`${base}/?lang=en`, { waitUntil: 'load' });
  await small.waitForTimeout(3000);
  await small.screenshot({ path: path.join(out, 'menu-main-1024-en.png') });
  await page.context().close();
  await small.context().close();
}

try {
  if (scenario === 'menus' || scenario === 'all') await menus();
  if (scenario === 'offline' || scenario === 'all') {
    const maps = (opt.maps ?? 'pokoj,kuchnia,plac,karton,kosmos').split(',');
    for (const m of maps) await offline(m);
  }
  if (scenario === 'online' || scenario === 'all') await online();
} finally {
  await browser.close();
  if (server) server.kill();
}
console.log(problems.length ? `\n${problems.length} problem(s)` : '\nE2E OK');
console.log(`screenshots in ${out}`);
process.exit(problems.length ? 1 : 0);
