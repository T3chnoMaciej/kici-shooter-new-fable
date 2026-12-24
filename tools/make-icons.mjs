#!/usr/bin/env node
/**
 * Kici-Shooter 67 - app icon generator.
 *
 *   node tools/make-icons.mjs            (or: npm run icons)
 *
 * Draws the ORIGINAL storybook icon (cream tile, ink outline, round-headed cat, chunky "67")
 * as an SVG, renders it with headless Chromium (Playwright) and writes:
 *
 *   build/icon.png            1024x1024, macOS icon grid (transparent margin)   -> fallback for every platform
 *   build/icon.icns           macOS icon (PNG entries 32..1024)
 *   build/icon.ico            Windows icon (16..256, full-bleed variant)
 *   build/icons/NxN.png       Linux icon set (full-bleed variant)
 *   electron/icon.png         256x256 window / taskbar icon used at runtime on Windows + Linux
 *   public/apple-touch-icon.png, public/icon-192.png, public/icon-512.png
 *                             home-screen icons: opaque, edge to edge, no corners (the phone cuts them)
 *
 *   node tools/make-icons.mjs --web      only the home-screen icons
 *
 * No dependencies besides Playwright and the Baloo 2 font that the game already ships.
 */
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('/opt/node-tools/node_modules/playwright'));
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fontFile = require.resolve('@fontsource/baloo-2/files/baloo-2-latin-800-normal.woff2');
const fontB64 = readFileSync(fontFile).toString('base64');

// Theme colours (src/client/ui/theme.css) + the charcoal fur of the first cat class.
const C = {
  paper: '#fffaf0',
  ink: '#2a2233',
  fur: '#3f3f4b',
  mask: '#faf6ee',
  ear: '#f4a6b8',
  nose: '#ff7eb6',
  yellow: '#ffd23f',
  red: '#e8413c',
  sky: '#bfe8e4',
  skyDot: '#a5dcd7',
};

/**
 * The drawing lives in a 1000x1000 design box.
 * @param {number} size   output size in px
 * @param {number} margin transparent margin in 1024-space (100 = macOS icon grid, 24 = full bleed)
 * @param {number} bold   extra stroke width for tiny sizes so the outlines survive downscaling
 * @param {boolean} tile  false = no tile, corners or shadow: paper to the very edge (home-screen icons)
 */
function iconSvg(size, margin, bold = 0, tile = true) {
  const k = (1024 - margin * 2) / 1000;
  const sw = (w) => w + bold;
  const clip = tile ? ' clip-path="url(#tile)"' : '';
  return `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">
  <defs>
    <clipPath id="tile"><rect x="28" y="20" width="944" height="930" rx="205"/></clipPath>
  </defs>
  ${tile ? '' : `<rect width="1024" height="1024" fill="${C.paper}"/>`}
  <g transform="translate(${margin} ${margin}) scale(${k})">
    ${tile ? `<!-- hard storybook shadow + cream tile -->
    <rect x="28" y="50" width="944" height="930" rx="205" fill="${C.ink}"/>
    <rect x="28" y="20" width="944" height="930" rx="205" fill="${C.paper}"/>` : ''}
    <g${clip}>
      <circle cx="500" cy="455" r="372" fill="${C.sky}"/>
      <g fill="${C.skyDot}">
        <circle cx="236" cy="300" r="15"/><circle cx="772" cy="262" r="15"/><circle cx="820" cy="470" r="15"/>
        <circle cx="180" cy="500" r="15"/><circle cx="330" cy="150" r="15"/><circle cx="676" cy="140" r="15"/>
      </g>
      <!-- sparkles -->
      <g fill="${C.yellow}" stroke="${C.ink}" stroke-width="${sw(11)}" stroke-linejoin="round">
        <path d="M842 118 l17 43 43 17 -43 17 -17 43 -17 -43 -43 -17 43 -17z"/>
        <path d="M150 196 l12 30 30 12 -30 12 -12 30 -12 -30 -30 -12 30 -12z"/>
      </g>
    </g>
    ${tile ? `<rect x="28" y="20" width="944" height="930" rx="205" fill="none" stroke="${C.ink}" stroke-width="${sw(30)}"/>` : ''}

    <g transform="translate(0 -40)">
    <!-- cat: ears -->
    <g stroke="${C.ink}" stroke-width="${sw(24)}" stroke-linejoin="round" stroke-linecap="round">
      <path d="M270 330 L262 118 L452 208 Z" fill="${C.fur}"/>
      <path d="M730 330 L738 118 L548 208 Z" fill="${C.fur}"/>
    </g>
    <path d="M304 268 L300 176 L384 216 Z" fill="${C.ear}" stroke="${C.ear}" stroke-width="16" stroke-linejoin="round"/>
    <path d="M696 268 L700 176 L616 216 Z" fill="${C.ear}" stroke="${C.ear}" stroke-width="16" stroke-linejoin="round"/>
    <!-- head -->
    <circle cx="500" cy="418" r="258" fill="${C.fur}" stroke="${C.ink}" stroke-width="${sw(24)}"/>
    <!-- cream face mask -->
    <path d="M500 268 C560 268 596 300 646 306 C706 314 722 372 722 432 C722 560 624 652 500 652 C376 652 278 560 278 432 C278 372 294 314 354 306 C404 300 440 268 500 268 Z" fill="${C.mask}"/>
    <!-- whiskers -->
    <g stroke="${C.ink}" stroke-width="${sw(11)}" stroke-linecap="round" fill="none">
      <path d="M318 470 L156 440"/><path d="M316 508 L150 516"/><path d="M324 546 L170 590"/>
      <path d="M682 470 L844 440"/><path d="M684 508 L850 516"/><path d="M676 546 L830 590"/>
    </g>
    <!-- cheeks -->
    <circle cx="372" cy="512" r="40" fill="${C.ear}" opacity="0.75"/>
    <circle cx="628" cy="512" r="40" fill="${C.ear}" opacity="0.75"/>
    <!-- dot eyes -->
    <circle cx="408" cy="424" r="${27 + bold * 0.6}" fill="${C.ink}"/>
    <circle cx="592" cy="424" r="${27 + bold * 0.6}" fill="${C.ink}"/>
    <circle cx="417" cy="414" r="8" fill="#fff"/>
    <circle cx="601" cy="414" r="8" fill="#fff"/>
    <!-- nose + mouth -->
    <path d="M474 478 Q500 468 526 478 Q522 506 500 514 Q478 506 474 478 Z" fill="${C.nose}" stroke="${C.ink}" stroke-width="${sw(10)}" stroke-linejoin="round"/>
    <path d="M500 516 L500 540 M500 540 Q470 574 440 546 M500 540 Q530 574 560 546" fill="none" stroke="${C.ink}" stroke-width="${sw(11)}" stroke-linecap="round"/>

    </g>

    <!-- chunky 67: yellow face, red extrusion, ink outline -->
    <g transform="rotate(-5 500 800) translate(500 0) scale(1.15 1) translate(-500 0)" font-family="'Baloo 2'" font-weight="800" font-size="430" text-anchor="middle"
       stroke-linejoin="round" paint-order="stroke">
      <text x="516" y="870" fill="${C.ink}" stroke="${C.ink}" stroke-width="${sw(58)}">67</text>
      <text x="516" y="870" fill="${C.red}" stroke="${C.red}" stroke-width="${sw(24)}">67</text>
      <text x="494" y="846" fill="${C.yellow}" stroke="${C.ink}" stroke-width="${sw(22)}">67</text>
    </g>

    <!-- paws holding the number -->
    <g stroke="${C.ink}" stroke-width="${sw(20)}" stroke-linecap="round" stroke-linejoin="round">
      <ellipse cx="262" cy="644" rx="68" ry="54" fill="${C.mask}" transform="rotate(-14 262 644)"/>
      <ellipse cx="748" cy="600" rx="68" ry="54" fill="${C.mask}" transform="rotate(10 748 600)"/>
      <path d="M242 616 L238 644 M272 612 L272 642" fill="none" stroke-width="${sw(10)}"/>
      <path d="M732 570 L730 598 M762 572 L764 600" fill="none" stroke-width="${sw(10)}"/>
    </g>
  </g>
</svg>`;
}

const MAC_MARGIN = 100; // 824 px artwork inside 1024, like every other macOS app icon
const FULL_MARGIN = 26;
const WEB_MARGIN = 78; // keeps the cat inside the round "maskable" safe zone

/** ICO container: 32-bit BMP entries below 256 px, a PNG entry for 256 px. */
function buildIco(entries) {
  const images = entries.map(({ size, png, rgba }) => {
    if (size >= 256) return { size, data: png };
    const header = Buffer.alloc(40);
    header.writeUInt32LE(40, 0);
    header.writeInt32LE(size, 4);
    header.writeInt32LE(size * 2, 8); // XOR + AND mask
    header.writeUInt16LE(1, 12);
    header.writeUInt16LE(32, 14);
    header.writeUInt32LE(size * size * 4, 20);
    const xor = Buffer.alloc(size * size * 4);
    for (let y = 0; y < size; y++) {
      const src = (size - 1 - y) * size * 4; // bottom-up rows
      for (let x = 0; x < size; x++) {
        const s = src + x * 4;
        const d = (y * size + x) * 4;
        xor[d] = rgba[s + 2];
        xor[d + 1] = rgba[s + 1];
        xor[d + 2] = rgba[s];
        xor[d + 3] = rgba[s + 3];
      }
    }
    const maskRow = Math.ceil(size / 32) * 4;
    const and = Buffer.alloc(maskRow * size); // all zero: alpha channel decides
    return { size, data: Buffer.concat([header, xor, and]) };
  });
  const dir = Buffer.alloc(6 + images.length * 16);
  dir.writeUInt16LE(0, 0);
  dir.writeUInt16LE(1, 2);
  dir.writeUInt16LE(images.length, 4);
  let offset = dir.length;
  images.forEach((im, i) => {
    const o = 6 + i * 16;
    dir[o] = im.size >= 256 ? 0 : im.size;
    dir[o + 1] = im.size >= 256 ? 0 : im.size;
    dir.writeUInt16LE(1, o + 4);
    dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(im.data.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += im.data.length;
  });
  return Buffer.concat([dir, ...images.map((im) => im.data)]);
}

/** ICNS container with PNG entries (the format iconutil writes for 10.7+). */
function buildIcns(pngBySize) {
  const types = [
    ['ic11', 32], // 16@2x
    ['ic12', 64], // 32@2x
    ['ic07', 128],
    ['ic13', 256], // 128@2x
    ['ic08', 256],
    ['ic14', 512], // 256@2x
    ['ic09', 512],
    ['ic10', 1024], // 512@2x
  ];
  const chunks = types.map(([type, size]) => {
    const png = pngBySize.get(size);
    const head = Buffer.alloc(8);
    head.write(type, 0, 'ascii');
    head.writeUInt32BE(png.length + 8, 4);
    return Buffer.concat([head, png]);
  });
  const body = Buffer.concat(chunks);
  const head = Buffer.alloc(8);
  head.write('icns', 0, 'ascii');
  head.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([head, body]);
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
await page.setContent(`<!doctype html><html><head><style>
  @font-face { font-family: 'Baloo 2'; font-weight: 800; src: url(data:font/woff2;base64,${fontB64}) format('woff2'); }
  html, body { margin: 0; background: transparent; }
  #stage { position: absolute; left: 0; top: 0; line-height: 0; }
</style></head><body><div id="stage"></div></body></html>`);
await page.evaluate(() => document.fonts.load("800 100px 'Baloo 2'"));

/** Renders one size; returns PNG bytes (+ straight RGBA when asked). */
async function render(size, margin, wantRgba = false) {
  const bold = size <= 24 ? 8 : size <= 48 ? 5 : size <= 64 ? 2 : 0;
  await page.evaluate((svg) => {
    document.getElementById('stage').innerHTML = svg;
  }, iconSvg(size, margin, bold));
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: size, height: size }, omitBackground: true, type: 'png' });
  if (!wantRgba) return { size, png };
  const b64 = await page.evaluate(async (data) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + data;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    let s = '';
    for (let i = 0; i < px.length; i += 0x8000) s += String.fromCharCode.apply(null, px.subarray(i, i + 0x8000));
    return btoa(s);
  }, png.toString('base64'));
  return { size, png, rgba: Buffer.from(b64, 'base64') };
}

const out = (p) => join(root, p);

// Home screen (iPhone + Android): opaque and square
for (const [file, size] of [['apple-touch-icon', 180], ['icon-192', 192], ['icon-512', 512]]) {
  await page.evaluate((svg) => {
    document.getElementById('stage').innerHTML = svg;
  }, iconSvg(size, WEB_MARGIN, 0, false));
  writeFileSync(out(`public/${file}.png`), await page.screenshot({ clip: { x: 0, y: 0, width: size, height: size }, type: 'png' }));
}
if (process.argv.includes('--web')) {
  await browser.close();
  console.log('icons written: public/apple-touch-icon.png, public/icon-192.png, public/icon-512.png');
  process.exit(0);
}

mkdirSync(out('build/icons'), { recursive: true });
mkdirSync(out('electron'), { recursive: true });

// macOS: icon grid variant
const macPngs = new Map();
for (const size of [32, 64, 128, 256, 512, 1024]) macPngs.set(size, (await render(size, MAC_MARGIN)).png);
writeFileSync(out('build/icon.png'), macPngs.get(1024));
writeFileSync(out('build/icon.icns'), buildIcns(macPngs));

// Windows + Linux: full-bleed variant
const icoEntries = [];
for (const size of [16, 24, 32, 48, 64, 128, 256]) icoEntries.push(await render(size, FULL_MARGIN, true));
writeFileSync(out('build/icon.ico'), buildIco(icoEntries));
for (const size of [16, 24, 32, 48, 64, 128, 256, 512, 1024]) {
  const { png } = await render(size, FULL_MARGIN);
  writeFileSync(out(`build/icons/${size}x${size}.png`), png);
  if (size === 256) writeFileSync(out('electron/icon.png'), png);
}

await browser.close();
console.log('icons written: build/icon.png, build/icon.icns, build/icon.ico, build/icons/*.png, electron/icon.png, public/apple-touch-icon.png, public/icon-192.png, public/icon-512.png');
