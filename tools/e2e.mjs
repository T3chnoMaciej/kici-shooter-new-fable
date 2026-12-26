#!/usr/bin/env node
/**
 * Kici-Shooter 67 - headless end-to-end smoke test (software WebGL).
 *
 *   npm run build && node tools/e2e.mjs [--scenario=offline|online|menus|phone|all] [--maps=pokoj,kuchnia] [--out=dir] [--base=http://host:port] [--seconds=14]
 *
 * offline: for each map, autostart a bot match, drive the local player (aim at nearest enemy, run, shoot),
 *          take first-person + third-person screenshots, collect console errors and renderer stats.
 * online:  starts the dedicated server, connects two browser pages through quick play, checks they see each other.
 * menus:   screenshots of the main menu.
 * phone:   leaving through the map vote, then a pretend PS5 pad: menus, guns, a fight, the vote, unplugging.
 *          --part=vote,pad,thumbs,ios runs some of it.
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

/** A pretend DualSense: window.__pad.press(0) / .hold(7) / .free(7) / .stick('l', x, y). */
const FAKE_PAD = () => {
  const buttons = Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 }));
  const pad = { id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons, timestamp: 0 };
  let here = false;
  navigator.getGamepads = () => [here ? pad : null, null, null, null];
  const set = (i, on) => Object.assign(buttons[i], { pressed: on, value: on ? 1 : 0 });
  const frames = (n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); });
  window.__pad = {
    async plug() { here = true; window.dispatchEvent(new Event('gamepadconnected')); await this.press(16); },
    unplug() { here = false; },
    hold: async (i) => { set(i, true); await frames(3); },
    free: async (i) => { set(i, false); await frames(3); },
    async press(i) { await this.hold(i); await this.free(i); },
    stick: async (side, x, y) => { const o = side === 'l' ? 0 : 2; pad.axes[o] = x; pad.axes[o + 1] = y; await frames(3); },
  };
};
const GAME = 'window.__kici.game';
const PHASE = `(${GAME}.client ? ${GAME}.client.view.match.phase : '')`;

async function newPhone(tag, query, init) {
  const ctx = await browser.newContext({ viewport: { width: 874, height: 402 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && !/GPU stall|GL Driver Message|favicon/.test(m.text()) && fail(`[${tag}] console.error: ${m.text()}`));
  page.on('pageerror', (e) => fail(`[${tag}] pageerror: ${e.message}\n${e.stack ?? ''}`));
  await page.addInitScript(FAKE_PAD);
  if (init) await page.addInitScript(init);
  await page.goto(`${base}/?touch=1&q=low&${query}`, { waitUntil: 'load' });
  await waitFor(page, 'window.__ready === true', 15000, `${tag} ready`);
  return page;
}
const shot = (page, name) => page.screenshot({ path: path.join(out, name + '.png') });
const want = async (page, expr, what) => {
  if (!(await page.evaluate(expr))) fail(what);
};

/** The way out of the result page and the map vote, by finger; settings left open while the next map starts. */
async function voteExit() {
  const page = await newPhone('vote', 'autostart=1&map=pokoj&bots=3&lang=pl&time=3&frags=50');
  await waitFor(page, `${PHASE} === "end"`, 40000, 'vote: end phase');
  await page.touchscreen.tap(80, 372); // a thumb that was still walking
  await want(page, `${GAME}.running && !${GAME}.paused`, 'vote: a thumb from the fight pressed "quit"');
  await page.waitForTimeout(6000);
  await shot(page, 'phone-end');
  await waitFor(page, `${PHASE} === "vote"`, 20000, 'vote: vote phase');
  await page.waitForTimeout(500);
  await shot(page, 'phone-vote');
  await page.locator('.kh-endbar .kh-btn-blue').tap();
  await want(page, `${GAME}.paused && !document.querySelector('.kh-pause').classList.contains('kh-off')`, 'vote: the pause card did not open');
  await shot(page, 'phone-vote-pause');
  await page.locator('.kh-pause .kh-btn-blue').tap(); // settings stay open over the map change
  await want(page, 'window.__kici.menus.visible', 'vote: settings did not open');
  await waitFor(page, `${PHASE} === "warmup" || ${PHASE} === "live"`, 30000, 'vote: next map');
  await page.waitForTimeout(4000);
  await page.locator('.kh-pause .kh-btn-go').tap();
  await page.waitForTimeout(300);
  await want(page, 'window.__kici.input.enabled', 'vote: no controls on the next map after settings were open during the vote');
  await waitFor(page, `${PHASE} === "vote"`, 60000, 'vote: second vote');
  await page.locator('.kh-endbar .kh-btn-quit').tap();
  await waitFor(page, `!${GAME}.running && !!document.querySelector('[data-screen="main"]')`, 5000, 'vote: back in the main menu');
  await page.context().close();
}

/** Thumbs: a far push sprints, crouch and aim end it, a push ends a latched aim. */
async function thumbs() {
  const page = await newPhone('thumbs', 'autostart=1&map=karton&bots=2&level=kociak&lang=pl&time=60');
  const me = `${GAME}.client.view.local`;
  await waitFor(page, `${PHASE} === "live" && ${me} && ${me}.alive`, 40000, 'thumbs: live');
  // made-up touch events: DevTools cannot lift one finger while another one stays down
  const finger = (type, p) => page.evaluate(([kind, q]) => {
    const down = (window.__fingers ??= new Map());
    const target = down.get(q.id)?.target ?? document.elementFromPoint(q.x, q.y);
    const touch = new Touch({ identifier: q.id, target, clientX: q.x, clientY: q.y });
    if (kind === 'touchend') down.delete(q.id);
    else down.set(q.id, touch);
    const touches = [...down.values()];
    target.dispatchEvent(new TouchEvent(kind, { touches, targetTouches: touches, changedTouches: [touch], bubbles: true, cancelable: true }));
  }, [type, p]);
  const stick = (y) => ({ x: 92, y, id: 1 });
  const at = async (sel) => { const r = await page.locator(sel).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, id: 2 }; };
  const [crouch, aim] = [await at('.kt-crouch'), await at('.kt-alt')];
  const push = async () => { for (const y of [270, 230, 208]) await finger('touchmove', stick(y)); await page.waitForTimeout(250); };
  const tap = async (b) => { await finger('touchstart', b); await finger('touchend', b); await finger('touchmove', stick(207)); await finger('touchmove', stick(208)); await page.waitForTimeout(250); };
  await finger('touchstart', stick(300));
  await push();
  await want(page, `${me}.core.sprint || !${me}.alive`, 'thumbs: a far push does not sprint');
  await shot(page, 'thumb-sprint');
  await tap(crouch);
  await want(page, `(!${me}.core.sprint && ${me}.core.crouch > 0.9) || !${me}.alive`, 'thumbs: crouch does not end the sprint');
  await finger('touchmove', stick(290));
  await push();
  await want(page, `(${me}.core.sprint && ${me}.core.crouch < 0.1) || !${me}.alive`, 'thumbs: no sprint out of a crouch');
  await tap(aim);
  await want(page, `(${me}.core.aim > 0.5 && !${me}.core.sprint) || !${me}.alive`, 'thumbs: the magnifier does not aim out of a sprint');
  await finger('touchmove', stick(290));
  await push();
  await want(page, `(${me}.core.sprint && !${me}.core.zoom) || !${me}.alive`, 'thumbs: a push does not end the aim');
  await finger('touchend', stick(208));
  await page.context().close();
}

/** PS5 pad on a phone: menus, guns, a fight, the vote, unplugging. */
async function gamepad() {
  const page = await newPhone('pad', 'lang=pl', () => {
    if (!localStorage.getItem('kici67.profile.v1')) localStorage.setItem('kici67.profile.v1', JSON.stringify({ seenHowTo: true, classKills: { psotka: 100 } }));
  });
  const pad = (code) => page.evaluate(`window.__pad.${code}`);
  await pad('plug()');
  await want(page, 'document.documentElement.classList.contains("is-pad")', 'pad: not recognised');
  await page.waitForTimeout(400);
  await want(page, '!!document.querySelector("[data-pad-focus]")', 'pad: nothing is focused in the main menu');
  await shot(page, 'pad-menu');
  const gun = await page.evaluate('window.__kici.profile.gear.miauk47');
  if (!gun || !gun.includes('rolka')) fail('pad: old frags did not unlock attachments');
  // cats screen, guns tab, all by pad
  await page.evaluate('window.__kici.menus.go("cats")');
  await page.waitForTimeout(300);
  await pad('press(5)');
  await page.waitForTimeout(300);
  await want(page, '!!document.querySelector(".ksm-gunmod")', 'pad: R1 did not turn to the guns tab');
  await shot(page, 'pad-guns');
  for (let i = 0; i < 3; i++) await pad('press(13)');
  await shot(page, 'pad-guns-focus');
  await pad('press(1)');
  await waitFor(page, '!!document.querySelector(\'[data-screen="main"]\')', 3000, 'pad: circle goes back');
  await page.evaluate('window.__kici.menus.go("settings")');
  await page.waitForTimeout(300);
  await pad('press(5)');
  await pad('press(5)');
  await page.waitForTimeout(300);
  await shot(page, 'pad-settings');
  await page.evaluate('window.__kici.menus.go("howto")');
  await page.waitForTimeout(300);
  await pad('stick("r", 0, 1)');
  await page.waitForTimeout(300);
  await want(page, '!!document.querySelector(".ksm-hlines").scrollTop', 'pad: the right stick does not scroll the how-to page');
  await pad('stick("r", 0, 0)');
  await page.evaluate('window.__kici.menus.back()');

  await page.evaluate('window.__kici.startOffline({ mapId: "karton", bots: 4, botLevel: "kociak", matchS: 24, fragLimit: 50 })');
  await waitFor(page, `${PHASE} === "live" && !window.__kici.menus.visible && ${GAME}.client.view.local.alive`, 40000, 'pad: live');
  const me = `${GAME}.client.view.local`;
  const before = await page.evaluate(`({ x: ${me}.core.pos.x, z: ${me}.core.pos.z, yaw: window.__kici.input.yaw })`);
  await pad('stick("l", 0, -1)');
  await pad('stick("r", 0.9, 0)');
  await pad('hold(7)');
  await page.waitForTimeout(700);
  await shot(page, 'pad-fight');
  const after = await page.evaluate(`({ x: ${me}.core.pos.x, z: ${me}.core.pos.z, yaw: window.__kici.input.yaw, ammo: ${me}.core.ammo[0] })`);
  await pad('free(7)');
  await pad('stick("l", 0, 0)');
  await pad('stick("r", 0, 0)');
  if (Math.hypot(after.x - before.x, after.z - before.z) < 0.5) fail('pad: the left stick does not move the cat');
  if (!(after.yaw < before.yaw - 0.3)) fail('pad: the right stick does not turn right');
  if (after.ammo >= 40) fail('pad: R2 does not fire');
  await pad('stick("l", 0, -1)');
  await pad('press(10)');
  await page.waitForTimeout(500);
  await shot(page, 'pad-sprint');
  await want(page, `${me}.core.sprint || !${me}.alive`, 'pad: L3 does not sprint');
  await pad('stick("l", 0, 0)');
  await page.waitForTimeout(200);
  await want(page, `!${me}.core.sprint`, 'pad: the sprint goes on after the stick was let go');
  await pad('hold(6)');
  await page.waitForTimeout(400);
  await shot(page, 'pad-sight');
  await want(page, `${me}.core.zoom || !${me}.alive`, 'pad: L2 does not aim');
  await pad('free(6)');
  // triangle: rifle <-> pistol, both ways; R1 throws and the pistol comes back; L1 plants
  const slot = () => page.evaluate(`${me}.alive ? (${me}.core.switchTo >= 0 ? ${me}.core.switchTo : ${me}.core.weapon) : -1`);
  const expectSlot = async (n, what) => { const got = await slot(); if (got !== n && got !== -1) fail(`pad: ${what} (slot ${got})`); };
  await pad('press(3)');
  await page.waitForTimeout(150);
  await expectSlot(1, 'triangle does not bring the pistol');
  await pad('press(3)');
  await page.waitForTimeout(150);
  await expectSlot(0, 'triangle does not bring the rifle back');
  await pad('press(3)');
  await page.waitForTimeout(400);
  const fish = await page.evaluate(`${me}.core.ammo[3]`);
  await pad('press(5)');
  await page.waitForTimeout(1300);
  await want(page, `${me}.core.ammo[3] === ${fish - 1} || !${me}.alive`, 'pad: R1 does not throw a herring');
  await expectSlot(1, 'the pistol does not come back after a throw');
  await pad('press(4)');
  await page.waitForTimeout(1300);
  await want(page, `${me}.core.ammo[4] === 0 || !${me}.alive`, 'pad: L1 does not plant a mine');
  await expectSlot(1, 'the pistol does not come back after a mine');
  await pad('hold(12)');
  await pad('stick("r", 0, -1)');
  await shot(page, 'pad-wheel');
  await pad('stick("r", 0, 0)');
  await pad('stick("l", 1, 0)'); // third face, by the left stick, still tilted when the button goes up
  await pad('free(12)');
  await waitFor(page, `${me}.core.emote === window.__kici.profile.wheel[2] || !${me}.alive`, 2500, 'pad: a dance picked with the left stick');
  await pad('stick("l", 0, 0)');
  await pad('press(9)');
  await want(page, `${GAME}.paused`, 'pad: options does not pause');
  await page.waitForTimeout(200);
  await shot(page, 'pad-pause');
  await pad('press(0)');
  await want(page, `!${GAME}.paused`, 'pad: cross does not resume');
  await waitFor(page, `${PHASE} === "vote"`, 60000, 'pad: vote');
  await page.waitForTimeout(1200);
  await pad('press(15)');
  await pad('press(0)');
  await page.waitForTimeout(300);
  await shot(page, 'pad-vote');
  await want(page, '!!document.querySelector(".kh-cover.is-mine")', 'pad: cross does not vote');
  await waitFor(page, `(${PHASE} === "warmup" || ${PHASE} === "live") && !window.__kici.menus.visible`, 40000, 'pad: next map');
  await page.evaluate('window.__pad.unplug()');
  await page.waitForTimeout(400);
  await want(page, `${GAME}.paused && !document.documentElement.classList.contains("is-pad")`, 'pad: losing the pad should pause and bring the thumbs back');
  await shot(page, 'pad-lost');
  await page.context().close();
}

/** iOS: nothing may ask for gamepads before the first tap (the phone would never hand one over), after it everything works. */
async function iosTap() {
  const ctx = await browser.newContext({ viewport: { width: 874, height: 402 }, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => fail(`[ios] pageerror: ${e.message}`));
  await page.addInitScript(FAKE_PAD);
  await page.addInitScript(() => {
    window.__early = 0;
    const real = navigator.getGamepads;
    navigator.getGamepads = () => (window.__early++, real());
    const add = window.addEventListener;
    window.addEventListener = function (type, ...rest) { if (type === 'gamepadconnected') window.__early++; return add.call(this, type, ...rest); };
    localStorage.setItem('kici67.profile.v1', JSON.stringify({ seenHowTo: true }));
  });
  await page.goto(`${base}/?lang=pl&q=low`, { waitUntil: 'load' });
  await waitFor(page, 'window.__ready === true', 15000, 'ios ready');
  await page.waitForTimeout(700);
  if (await page.evaluate('window.__early')) fail('ios: asked for gamepads before the first tap');
  await page.locator('.ksm-nav-small', { hasText: 'Ustawienia' }).tap();
  await page.waitForTimeout(600);
  await page.locator('.ksm-tab').nth(2).tap();
  await page.waitForTimeout(4300);
  page.once('dialog', (d) => d.accept());
  await page.locator('.ksm-padbox .ksm-btn').tap(); // "still nothing?": a system window, then the pad shows up
  await page.evaluate('window.__pad.plug()');
  await page.waitForTimeout(300);
  await want(page, 'document.documentElement.classList.contains("is-pad") && !!document.querySelector(".ksm-padstate.is-on")', 'ios: the pad is not seen after a tap');
  await shot(page, 'ios-pad');
  await ctx.close();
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
  if (scenario === 'phone' || scenario === 'all') {
    const part = { vote: voteExit, pad: gamepad, thumbs, ios: iosTap };
    await Promise.all((opt.part ?? 'vote,pad,thumbs,ios').split(',').map((p) => part[p]()));
  }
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
