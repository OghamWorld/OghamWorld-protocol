// Real-browser measurement (Edge via puppeteer-core): both CA states x five widths x motion preference.
// Usage: node scripts/measure.mjs [--motion both|normal|reduce] [--json]   (exports measureAll for the gate suite)
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const WIDTHS = [360, 390, 430, 1366, 1440];
const TEST_CA = 'So11111111111111111111111111111111111111112';
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

function serve(dir) {
  return new Promise((resolve) => {
    const s = http.createServer((q, r) => {
      let p = path.join(dir, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (p.endsWith(path.sep)) p += 'index.html';
      if (!p.startsWith(dir) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(p).pipe(r);
    }).listen(0, '127.0.0.1', () => resolve({ port: s.address().port, close: () => s.close() }));
  });
}
const findBrowser = () => [process.env.OGHAM_BROWSER, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean).find((p) => fs.existsSync(p));

function buildStated() {
  const vdir = path.join(root, '.verify'); fs.mkdirSync(vdir, { recursive: true });
  let s = fs.readFileSync(path.join(root, 'src/js/register.js'), 'utf8');
  s = s.replace(/ca:\s*\{[^}]*\},/, `ca: { state: 'stated', value: '${TEST_CA}' },`)
       .replace(/x:\s*\{ state: '\w+', url: [^}]*\},/, "x: { state: 'stated', url: 'https://x.com/oghamtest' },")
       .replace(/github:\s*\{ state: '\w+', url: [^}]*\},/, "github: { state: 'stated', url: 'https://github.com/oghamtest' },");
  fs.writeFileSync(path.join(vdir, 'register-stated.js'), s);
  execFileSync(process.execPath, [path.join(root, 'scripts/build.mjs'), '--out', '.verify/stated', '--register', '.verify/register-stated.js'], { stdio: 'pipe' });
  return path.join(vdir, 'stated');
}

async function runCase(browser, base, state, width, motion) {
  const page = await browser.newPage(); await page.bringToFront();
  const mobile = width <= 430;
  await page.setViewport({ width, height: mobile ? 800 : 900, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1 });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: motion }]);
  const errors = [], bytes = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|CORS|net::|fetch/i.test(m.text())) errors.push(m.text()); });
  page.on('response', async (r) => { try { if (r.url().startsWith(base)) bytes.push([r.url(), await r.buffer()]); } catch { /* redirects, aborted */ } });
  await page.goto(base + '/', { waitUntil: 'load', timeout: 30000 });
  await new Promise((r) => setTimeout(r, 2000));                       // intro + first market answer
  // walk the page so reveals, path draw and lazy tiles run, then settle
  await page.evaluate(async () => { document.documentElement.style.scrollBehavior = 'auto'; for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 55)); } });
  await new Promise((r) => setTimeout(r, 900));
  const data = await page.evaluate(async (TEST_CA) => {
    const cs = (sel, prop) => { const e = document.querySelector(sel); return e ? getComputedStyle(e)[prop] : 'MISSING:' + sel; };
    const q = (s) => document.querySelector(s), qa = (s) => [...document.querySelectorAll(s)];
    scrollTo(0, 1100); await new Promise((r) => setTimeout(r, 400));
    const ca = q('#ca').getBoundingClientRect(), caTxt = q('#caText');
    const visible = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const small = qa('a[href], button, [role="tab"]').filter(visible).filter((e) => !e.closest('.q') || true).map((e) => { const r = e.getBoundingClientRect(); return { n: (e.className || e.tagName).toString().slice(0, 24), w: Math.round(r.width), h: Math.round(r.height) }; }).filter((x) => Math.min(x.w, x.h) < 44);
    const soc = qa('#social > *').map((e) => ({ tag: e.tagName, href: e.getAttribute('href'), right: Math.round(innerWidth - e.getBoundingClientRect().right), top: Math.round(e.getBoundingClientRect().top) }));
    const cards = qa('#socialCards > *').map((e) => ({ tag: e.tagName, href: e.getAttribute('href'), inert: e.classList.contains('inert') }));
    const copyBtns = qa('.copy-btn').map((b) => b.disabled);
    // frame behaviour with the hero on screen
    scrollTo(0, 0); await new Promise((r) => setTimeout(r, 300));
    const deltas = []; await new Promise((res) => { let last = 0; const t0 = performance.now(); setTimeout(res, 4000); const f = (t) => { if (last) deltas.push(t - last); last = t; if (t - t0 < 2200) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    deltas.sort((a, b) => a - b);
    const avg = deltas.reduce((s, v) => s + v, 0) / (deltas.length || 1);
    const sectionIds = ['hero', 'stats', 'market', 'features', 'how', 'echo', 'gather', 'path', 'faq', 'cta'].filter((id) => !!document.getElementById(id));
    return {
      overflow: document.documentElement.scrollWidth - innerWidth, sectionIds,
      ca: { visible: ca.top >= 0 && ca.bottom <= innerHeight && ca.width > 0, h: Math.round(ca.height), fits: caTxt.scrollWidth <= caTxt.clientWidth + 1, text: caTxt.textContent.slice(0, 12) + (caTxt.textContent.length > 12 ? '…' : ''), state: q('#ca').dataset.state, full: caTxt.textContent === TEST_CA },
      small, soc, cards, copyBtns,
      anims: document.getAnimations().length,
      canvasDisplay: cs('#heroCanvas', 'display'), glowDisplay: cs('#cursorGlow', 'display'),
      introClass: document.documentElement.classList.contains('intro'),
      titleWordOpacity: cs('#featuresTitle .w', 'opacity'),
      bandAnim: cs('.band-track', 'animationName'),
      logos: qa('img[src^="./brand"]').map((i) => i.complete && i.naturalWidth > 0),
      fps: { frames: deltas.length, avgMs: +avg.toFixed(1), p95Ms: +(deltas[Math.floor(deltas.length * 0.95)] || 0).toFixed(1), maxMs: +(deltas[deltas.length - 1] || 0).toFixed(1), over33: deltas.filter((d) => d > 33.4).length },
      stats: qa('[data-st="count"], [data-st="volume"]').map((e) => e.textContent),
      rows: qa('#rows .row').length,
    };
  }, TEST_CA);
  await page.close();
  const weight = {};
  for (const [u, b] of bytes) { const ext = path.extname(new URL(u).pathname) || '.html'; const k = weight[ext] ||= { raw: 0, gz: 0, n: 0 }; k.raw += b.length; k.gz += zlib.gzipSync(b).length; k.n++; }
  return { state, width, motion, errors, weight, ...data };
}

export async function measureAll({ motions = ['no-preference', 'reduce'], states = ['absent', 'stated'], widths = WIDTHS } = {}) {
  const exe = findBrowser(); if (!exe) throw new Error('no Edge/Chrome found; set OGHAM_BROWSER');
  const statedDir = states.includes('stated') ? buildStated() : null;
  const servers = { absent: await serve(path.join(root, 'dist')), ...(statedDir ? { stated: await serve(statedDir) } : {}) };
  const browser = await puppeteer.launch({ executablePath: exe, headless: true, protocolTimeout: 90000, args: ['--no-sandbox', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] });
  const jobs = [];
  for (const state of states) for (const motion of motions) for (const width of widths) jobs.push([state, width, motion]);
  const results = []; let next = 0;
  await Promise.all(Array.from({ length: 1 }, async () => { while (next < jobs.length) { const [s, w, m] = jobs[next++]; results.push(await runCase(browser, `http://127.0.0.1:${servers[s].port}`, s, w, m)); } }));
  await browser.close(); Object.values(servers).forEach((s) => s.close());
  fs.rmSync(path.join(root, '.verify'), { recursive: true, force: true });
  return results.sort((a, b) => a.state.localeCompare(b.state) || a.motion.localeCompare(b.motion) || a.width - b.width);
}

export function judge(r) {
  const bad = [];
  if (r.overflow > 0) bad.push(`overflow ${r.overflow}px`);
  if (r.small.length) bad.push('taps <44: ' + r.small.map((s) => `${s.n} ${s.w}x${s.h}`).join(', '));
  if (!r.ca.visible || !r.ca.fits) bad.push('CA bar hidden or clipped');
  if (r.state === 'absent' && (r.soc.some((s) => s.href) || r.cards.some((c) => c.href) || !r.copyBtns.every(Boolean))) bad.push('absent branch leaked a link or an enabled copy button');
  if (r.state === 'stated' && (!r.ca.full || r.soc.some((s) => !s.href) || r.copyBtns.some(Boolean))) bad.push('stated branch not live');
  if (r.soc.length !== 2 || Math.min(...r.soc.map((s) => s.right)) > 40 || r.soc.some((s) => s.top > 20)) bad.push('socials not top-right');
  if (!r.logos.every(Boolean)) bad.push('logo failed to render');
  if (r.errors.length) bad.push('page errors: ' + r.errors.join(' | ').slice(0, 160));
  if (r.motion === 'reduce' && (r.anims !== 0 || r.canvasDisplay !== 'none' || r.introClass || r.titleWordOpacity !== '1' || r.bandAnim !== 'none')) bad.push(`reduced motion not still: animations=${r.anims} canvas=${r.canvasDisplay} intro=${r.introClass} title=${r.titleWordOpacity} band=${r.bandAnim}`);
  return bad;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const m = process.argv.includes('--motion') ? process.argv[process.argv.indexOf('--motion') + 1] : 'both';
  const res = await measureAll({ motions: m === 'normal' ? ['no-preference'] : m === 'reduce' ? ['reduce'] : ['no-preference', 'reduce'] });
  let fails = 0;
  for (const r of res) {
    const bad = judge(r); fails += bad.length ? 1 : 0;
    console.log(`${bad.length ? 'FAIL' : 'ok  '} ${r.state.padEnd(6)} ${String(r.width).padStart(4)} ${r.motion.padEnd(13)} overflow=${r.overflow} ca=${r.ca.visible ? 'visible' : 'HIDDEN'}(${r.ca.h}px) smallTaps=${r.small.length} rows=${r.rows} anims=${r.anims} fps avg=${r.fps.avgMs}ms p95=${r.fps.p95Ms}ms max=${r.fps.maxMs}ms >33ms=${r.fps.over33}/${r.fps.frames}${bad.length ? '\n       ' + bad.join('\n       ') : ''}`);
  }
  const w = res.find((r) => r.state === 'absent' && r.width === 1440 && r.motion === 'no-preference')?.weight || {};
  const tot = Object.values(w).reduce((a, k) => ({ raw: a.raw + k.raw, gz: a.gz + k.gz }), { raw: 0, gz: 0 });
  console.log('\npage weight (1440, loaded files): ' + Object.entries(w).map(([e, k]) => `${e} ${k.n}f ${(k.raw / 1024).toFixed(1)}KB (gz ${(k.gz / 1024).toFixed(1)})`).join(' | ') + ` | TOTAL ${(tot.raw / 1024).toFixed(1)}KB raw, ${(tot.gz / 1024).toFixed(1)}KB gzip`);
  console.log('sections present:', res[0].sectionIds.join(', '));
  process.exit(fails ? 1 : 0);
}
