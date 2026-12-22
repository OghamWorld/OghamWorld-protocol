// Build: src/ -> dist/ (or --out). Copies the logo explicitly, generates logo sizes with a premultiplied resize,
// traces favicon.svg from the real pixel grid of the logo, and verifies the logo reference resolves inside the output.
//   node scripts/build.mjs [--out dir] [--register file.js]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const out = path.resolve(root, arg('--out') || 'dist');
const regOverride = arg('--register');
const LOGO_SRC = path.join(root, 'brand', 'LOGO OGHAM PNG...png');   // RGBA master (colortype 6)

if (!out.startsWith(root + path.sep)) throw new Error('refusing to write outside the project folder: ' + out);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.cpSync(path.join(root, 'src'), out, { recursive: true });
if (regOverride) fs.copyFileSync(path.resolve(root, regOverride), path.join(out, 'js', 'register.js'));

// fonts
const fontDir = path.join(root, 'node_modules', '@fontsource', 'silkscreen', 'files');
fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
fs.copyFileSync(path.join(fontDir, 'silkscreen-latin-400-normal.woff2'), path.join(out, 'fonts', 'silkscreen-latin-400-normal.woff2'));

// ---- logo: premultiplied pipeline (the master carries pure-black RGB under alpha 0) ----
const { data, info } = await sharp(LOGO_SRC).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height;
let x0 = W, y0 = H, x1 = 0, y1 = 0;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
const side = Math.max(x1 - x0 + 1, y1 - y0 + 1) + 40;               // square canvas with a little air
const cx = (x0 + x1) >> 1, cy = (y0 + y1) >> 1;
const sx = Math.max(0, Math.min(W - side, cx - (side >> 1))), sy = Math.max(0, Math.min(H - side, cy - (side >> 1)));
const S = Math.min(side, W - sx, H - sy);
const rgb = Buffer.alloc(S * S * 3), alpha = Buffer.alloc(S * S);
for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
  const i = ((sy + y) * W + sx + x) * 4, o = y * S + x, a = data[i + 3];
  alpha[o] = a;
  for (let k = 0; k < 3; k++) rgb[o * 3 + k] = Math.round((data[i + k] * a) / 255);   // premultiply
}
async function resizePremult(size, kernel = 'lanczos3') {
  const r = await sharp(rgb, { raw: { width: S, height: S, channels: 3 } }).resize(size, size, { kernel }).raw().toBuffer();
  const a = await sharp(alpha, { raw: { width: S, height: S, channels: 1 } }).resize(size, size, { kernel }).raw().toBuffer();
  const px = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const al = a[i * 3];   // sharp returns greyscale as 3 identical channels
    for (let k = 0; k < 3; k++) px[i * 4 + k] = al ? Math.min(255, Math.round((r[i * 3 + k] * 255) / al)) : 0;   // unpremultiply
    px[i * 4 + 3] = al;
  }
  return { px, size };
}
fs.mkdirSync(path.join(out, 'brand'), { recursive: true });
for (const size of [96, 512]) {
  const { px } = await resizePremult(size);
  const name = size === 512 ? 'ogham-logo.png' : 'ogham-logo-96.png';
  await sharp(px, { raw: { width: size, height: size, channels: 4 } }).png({ compressionLevel: 9 }).toFile(path.join(out, 'brand', name));
}
fs.copyFileSync(LOGO_SRC, path.join(out, 'brand', 'ogham-logo-master.png'));   // explicit copy of the original asset

// ---- favicon: 32x32 grid traced from the logo pixels ----
{
  // area-average (box) each of the 32x32 cells over the source pixels it covers: no ringing, no colour outside the asset's range
  const px = Buffer.alloc(32 * 32 * 4), cell = S / 32;
  for (let cy2 = 0; cy2 < 32; cy2++) for (let cx2 = 0; cx2 < 32; cx2++) {
    let ar = 0, ag = 0, ab = 0, aa = 0, n = 0;
    for (let y = Math.floor(cy2 * cell); y < Math.floor((cy2 + 1) * cell); y++) for (let x = Math.floor(cx2 * cell); x < Math.floor((cx2 + 1) * cell); x++) {
      const o = y * S + x; ar += rgb[o * 3]; ag += rgb[o * 3 + 1]; ab += rgb[o * 3 + 2]; aa += alpha[o]; n++;
    }
    const o = (cy2 * 32 + cx2) * 4, al = aa / n;
    px[o + 3] = Math.round(al);
    if (aa) { px[o] = Math.round((ar / n) * 255 / al); px[o + 1] = Math.round((ag / n) * 255 / al); px[o + 2] = Math.round((ab / n) * 255 / al); }
  }
  const hex = (r, g, b) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  let rects = '';
  for (let y = 0; y < 32; y++) {
    let x = 0;
    while (x < 32) {
      const i = (y * 32 + x) * 4;
      if (px[i + 3] < 128) { x++; continue; }
      const c = hex(px[i], px[i + 1], px[i + 2]);
      let w = 1;
      while (x + w < 32) { const j = (y * 32 + x + w) * 4; if (px[j + 3] < 128 || hex(px[j], px[j + 1], px[j + 2]) !== c) break; w++; }
      rects += `<rect x="${x}" y="${y}" width="${w}" height="1" fill="${c}"/>`;
      x += w;
    }
  }
  fs.writeFileSync(path.join(out, 'favicon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" shape-rendering="crispEdges">${rects}</svg>\n`);
}

// ---- verify the logo made it into the output and index.html points at it ----
const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
const refs = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => m[1]);
const missing = refs.filter((r) => !fs.existsSync(path.join(out, r)));
const logoRefs = refs.filter((r) => r.startsWith('./brand/'));
if (missing.length) throw new Error('index.html references missing files: ' + missing.join(', '));
if (!logoRefs.length) throw new Error('index.html does not reference the logo');
console.log(`build ok -> ${path.relative(root, out)}  (logo refs: ${logoRefs.join(', ')}; crop ${S}px from ${W}px master)`);
