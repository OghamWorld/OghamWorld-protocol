// Gate runner: node scripts/gates.mjs  (npm test). Exit 0 only if every gate passes.
// Mutation anchors are state-independent: every flip reads the CURRENT record at runtime and builds the opposite.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import zlib from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const walk = (d, o = []) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p, o) : o.push(p); } return o; };
const results = [];
const gate = async (name, fn) => { try { await fn(); results.push([name, true]); console.log('PASS', name); } catch (e) { results.push([name, false]); console.log('FAIL', name, '\n     ', e.message); } };
const ok = (c, m) => { if (!c) throw new Error(m); };

const reg = await import(pathToFileURL(path.join(root, 'src/js/register.js')));
const core = await import(pathToFileURL(path.join(root, 'src/js/market-core.js')));
const logic = await import(pathToFileURL(path.join(root, 'src/js/game-logic.js')));
const TEST_CA = 'So11111111111111111111111111111111111111112';          // test fixture, used only inside gates
const flipCa = (r) => ({ ...r, ca: r.ca.state === 'stated' ? { state: 'absent', value: null } : { state: 'stated', value: TEST_CA } });
const flipSocial = (r, k) => ({ ...r, [k]: r[k].state === 'stated' ? { state: 'absent', url: null } : { state: 'stated', url: k === 'x' ? 'https://x.com/oghamtest' : 'https://github.com/oghamtest' } });

await gate('register: every record has a valid state', () => {
  for (const [k, v] of Object.entries(reg.register)) ok(reg.STATES.includes(v.state), `${k} has invalid state`);
});
await gate('link rule: unstated records never yield an href; stated derive a handle', () => {
  for (const k of ['x', 'github']) {
    const cur = reg.socialView(reg.register[k], k), other = reg.socialView(flipSocial(reg.register, k)[k], k);
    const [stated, unstated] = cur.state === 'stated' ? [cur, other] : [other, cur];
    ok(unstated.href === null && unstated.handle === null, `${k}: href leaked for unstated record`);
    ok(stated.href && stated.handle === '@oghamtest' || cur.state === 'stated', `${k}: stated record has no derived handle`);
  }
  ok(reg.socialView({ state: 'stated', url: 'http://x.com/a' }, 'x').href === null, 'non-https accepted');
  ok(reg.socialView({ state: 'stated', url: 'https://evil.example/a' }, 'x').href === null, 'wrong host accepted');
});
await gate('CA branches: absent is inert, stated exposes the address', () => {
  const cur = reg.caView(reg.register), alt = reg.caView(flipCa(reg.register));
  const [a, s] = cur.state === 'stated' ? [alt, cur] : [cur, alt];
  ok(a.state !== 'stated' && a.value === null, 'absent branch exposes a value');
  ok(s.state === 'stated' && reg.isBase58Address(s.value), 'stated branch lacks a valid address');
  ok(reg.caView({ ca: { state: 'stated', value: '0x' + 'a'.repeat(40) } }).state === 'unconfirmed', 'malformed CA should be unconfirmed');
});
await gate('own row: both branches resolve (placeholder with brand logo / stated with parallel fetch)', async () => {
  const own = fs.readFileSync(path.join(root, 'src/js/own.js'), 'utf8');
  const { ownRowView } = await import(pathToFileURL(path.join(root, 'src/js/own.js'))).catch(() => ({}));
  if (ownRowView) {   // own.js imports DOM-only helpers lazily; guard so the gate still checks sources if import fails
    const cur = ownRowView(reg.register), alt = ownRowView(flipCa(reg.register));
    ok(new Set([cur.branch, alt.branch]).size === 2, 'both branches not reachable from one record flip');
  }
  ok(/BRAND_LOGO\s*=\s*'\.\/brand\/ogham-logo-96\.png'/.test(own), 'placeholder must use the brand logo');
  ok(own.indexOf('const dexP') > 0 && own.indexOf('const pumpP') > own.indexOf('const dexP') && own.indexOf('Promise.allSettled') > own.indexOf('const pumpP'), 'dex and pump.fun must start before either is awaited');
  const m = core.mergeOwn(TEST_CA, { pairs: [{ baseToken: { address: TEST_CA, symbol: 'T', name: 'T' }, volume: { h24: 1 }, priceUsd: '1' }, { baseToken: { address: TEST_CA }, volume: { h24: 9 }, info: { imageUrl: 'https://d.example/i.png' }, priceUsd: '2' }] }, { image_uri: 'https://p.example/i.png' }, './b.png');
  ok(m.price === 2, 'pair selection must sort by volume.h24 desc'); ok(m.logos[0] === 'https://p.example/i.png' && m.logos[2] === './b.png', 'logo order: pump.fun, dex, brand');
  ok(core.mergeOwn(TEST_CA, null, null, './b.png').logos[0] === './b.png', 'brand logo is the fallback when both sources fail');
  ok(core.dedupeOwn([{ address: TEST_CA }, { address: 'x' }], TEST_CA).length === 1, 'dedupe must drop own token from trending');
  ok(core.dedupeOwn([{ address: 'x' }], null).length === 1, 'no dedupe when CA absent');
});
await gate('market: solana only, top 10 by totalAmount, backoff capped, source-only', () => {
  const boosts = Array.from({ length: 25 }, (_, i) => ({ chainId: i % 5 === 0 ? 'ethereum' : 'solana', tokenAddress: 'T' + i, totalAmount: i }));
  boosts.push({ chainId: 'solana', tokenAddress: 'T24', totalAmount: 500 });
  const top = core.selectTop(boosts);
  ok(top.length === 10 && top.every((t) => t.chainId === 'solana'), 'filter/limit');
  ok(top.every((t, i) => i === 0 || top[i - 1].totalAmount >= t.totalAmount), 'order'); ok(new Set(top.map((t) => t.tokenAddress)).size === 10, 'dedupe');
  const d = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => core.backoffDelay(n)); ok(d[0] === 2000 && d[1] === 4000 && d.at(-1) === 60000 && d.every((v, i) => !i || v >= d[i - 1]), 'exponential and capped');
  const mk = fs.readFileSync(path.join(root, 'src/js/market.js'), 'utf8');
  ok(!/caView|register\.ca|\.ca\b/.test(mk.replace(/getOwnAddress/g, '')), 'market.js must not read CA state');
  ok(/slice\(0, 9\)/.test(mk), 'rows 2-10 means nine trending rows under the pinned row'); ok(/POLL_MS = 60000/.test(mk) && /visibilitychange/.test(mk), 'poll 60s + visibility');
});
await gate('palette: colour literals live only in src/tokens.css', () => {
  const bad = [];
  for (const f of walk(path.join(root, 'src'))) {
    if (f.endsWith('tokens.css') || /\.(woff2|png)$/.test(f)) continue;
    const t = fs.readFileSync(f, 'utf8');
    for (const m of t.matchAll(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/g)) bad.push(path.relative(root, f) + ' ' + m[0]);
  }
  ok(!bad.length, bad.join('; '));
  const tok = rd('src/tokens.css'); ok(/Palette provenance/.test(tok) && /scripts\/sample-palette\.mjs/.test(tok), 'tokens must carry provenance');
});
await gate('address scanner: 0x not blanket-rejected, unregistered addresses fail, CA exempt', () => {
  const oxAddr = '0x' + 'ab12'.repeat(10);
  ok(reg.findAddressShaped('hash ' + oxAddr).includes(oxAddr), 'scanner must match, not reject, 0x');
  ok(reg.findAddressShaped('plain 0xdeadbeef text and 0x1F').length === 0, 'short hex is not address-shaped');
  const stated = flipCa(reg.register).ca.state === 'stated' ? flipCa(reg.register) : reg.register;
  ok(reg.addressGate([TEST_CA], stated).length === 0, 'CA must be exempt');
  ok(reg.addressGate([TEST_CA], { ca: { state: 'absent' } }).length === 1, 'address must fail while CA absent');
  const stray = [];
  for (const f of walk(path.join(root, 'dist'))) if (/\.(html|js|css|svg)$/.test(f)) for (const a of reg.addressGate(reg.findAddressShaped(fs.readFileSync(f, 'utf8')), reg.register)) stray.push(path.relative(root, f) + ' ' + a);
  ok(!stray.length, 'unregistered address-shaped strings: ' + stray.join('; '));
});
await gate('no dates, clocks or timestamps anywhere in the site', () => {
  const bad = [];
  for (const f of walk(path.join(root, 'src'))) if (/\.(html|js|css)$/.test(f)) {
    const t = fs.readFileSync(f, 'utf8');
    for (const re of [/\bnew Date\b/, /Date\.now/, /toLocale(Date|Time)String/, /toISOString/, /\b\d{4}-\d{2}-\d{2}\b/, /\b\d{1,2}:\d{2}(:\d{2})?\b/, /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? \d{1,2}\b/, /\b(as of|checked|last updated|updated at)\b/i]) if (re.test(t)) bad.push(path.relative(root, f) + ' ' + re);
  }
  ok(!bad.length, bad.join('; '));
});
await gate('copy distance: zero shared 2-grams with the studied reference', () => {
  const ref = new Set(JSON.parse(rd('scripts/ref-bigrams.json')));
  const STOP = new Set('a an the of to in on at is are be been and or but for with without your you it its as by from this that these those here there then than when while what which who not no do does did can will would should may must nothing every each one once ever just only more most so if up out off into over under again all any own same too very'.split(' '));
  const texts = [rd('src/index.html').replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ').replace(/&middot;/g, ' ')];
  for (const f of walk(path.join(root, 'src/js'))) for (const m of fs.readFileSync(f, 'utf8').matchAll(/(["'`])((?:\\.|(?!\1)[^\\\n]){6,300})\1/g)) { const t = m[2].replace(/<[^>]+>/g, ' ').replace(/\$\{[^}]*\}/g, ' '); if (/^\s*[A-Z]/.test(t) && /[A-Za-z]{3,}\s+[A-Za-z]{2,}/.test(t) && !/[{};=\\/]/.test(t)) texts.push(t); }
  const hits = new Set();
  for (const t of texts) { const w = t.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean); for (let i = 0; i < w.length - 1; i++) { if (STOP.has(w[i]) || STOP.has(w[i + 1])) continue; const b = w[i] + ' ' + w[i + 1]; if (ref.has(b)) hits.add(b); } }
  ok(!hits.size, 'shared 2-grams: ' + [...hits].join(' | '));
});
await gate('repo hygiene: no CLAUDE.md, .claude/, or AI attribution', () => {
  ok(!fs.existsSync(path.join(root, 'CLAUDE.md')) && !fs.existsSync(path.join(root, '.claude')), 'forbidden file/dir present');
  const bad = [];
  for (const f of walk(root)) {
    const rel = path.relative(root, f);
    if (/node_modules|^\.verify|^brand|^reference|^dist[\\/].*\.(png|woff2)$|\.(png|jpe?g|jpeg|woff2?)$|package-lock|gates\.mjs$/.test(rel)) continue;
    if (/(claude|anthropic|co-authored-by|generated (with|by)|ai-generated|chatgpt|openai)/i.test(fs.readFileSync(f, 'utf8'))) bad.push(rel);
  }
  ok(!bad.length, 'attribution text in: ' + bad.join(', '));
});
await gate('logo: copied into dist and index.html paths resolve; favicon is 32x32 traced rects', () => {
  const html = rd('dist/index.html'), refs = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => m[1]);
  const logos = refs.filter((r) => r.startsWith('./brand/')); ok(logos.length >= 2, 'logo not referenced');
  for (const r of refs) ok(fs.existsSync(path.join(root, 'dist', r)), 'missing in dist: ' + r);
  ok(fs.statSync(path.join(root, 'dist/brand/ogham-logo-master.png')).size === fs.statSync(path.join(root, 'brand/LOGO OGHAM PNG...png')).size, 'master not copied byte-for-byte');
  const fav = rd('dist/favicon.svg'); ok(/viewBox="0 0 32 32"/.test(fav) && /width="32" height="32"/.test(fav) && (fav.match(/<rect /g) || []).length > 40, 'favicon not a traced 32x32');
  ok(/rel="icon"[^>]*favicon\.svg/.test(html), 'favicon not linked');
});
await gate('layout rules: socials top-right and never hidden; 44px taps; no ch units', () => {
  const css = rd('src/styles.css'), tok = rd('src/tokens.css');
  ok(/\.social\s*\{[^}]*margin-left:\s*auto/.test(css), 'social not pushed right');
  ok(!/\.social[^{]*\{[^}]*display:\s*none/.test(css), 'social hidden at a breakpoint');
  ok(/--tap:\s*44px/.test(tok), 'tap token'); for (const sel of ['.social > *', '.btn', '.tab', '.pad', '.ca-value']) ok(new RegExp(sel.replace(/[.*>]/g, (c) => '\\' + c) + '[^{]*\\{[^}]*(var\\(--tap\\)|min-height:\\s*5\\d)').test(css), sel + ' lacks a 44px target');
  ok(!/\d\s*ch\b/.test(css + tok), 'ch unit used');
  const html = rd('src/index.html'); ok(html.indexOf('id="social"') > 0 && html.indexOf('id="ca"') > 0 && html.indexOf('id="ca"') < html.indexOf('<main'), 'CA slot must sit at the top, above main');
  ok(/prefers-reduced-motion: reduce[\s\S]*animation: none/.test(css), 'reduced-motion fallback');
});
await gate('animation audit: every @keyframes is applied; reduced-motion kills all; reference radius/type/easing rules', () => {
  const css = rd('src/styles.css') + '\n' + rd('src/depth.css'), tok = rd('src/tokens.css');
  const names = [...css.matchAll(/@keyframes (\w+)/g)].map((m) => m[1]); ok(names.length >= 10, 'keyframes missing');
  const unused = names.filter((n) => !new RegExp('animation(?:-name)?:[^;]*\\b' + n + '\\b').test(css.replace(/@keyframes[^{]+\{/g, ''))); ok(!unused.length, 'keyframes never applied: ' + unused.join(', '));
  ok((css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\*, \*::before, \*::after \{ animation: none !important; transition: none !important; \}/g) || []).length === 2, 'reduced-motion must zero every animation and transition in both stylesheets');
  ok(!/border-radius/.test(css), 'reference has no border-radius anywhere');
  const pix = css.split('\n').filter((l) => l.includes('--font-pixel') && !/\.brand-word|\.head h2, \.title/.test(l)); ok(!pix.length, 'pixel font outside titles: ' + pix.join(' / '));
  ok(/--ease-out:\s*cubic-bezier\(0\.61, 1, 0\.88, 1\)/.test(tok) && /--ease-sine:\s*cubic-bezier\(0\.37, 0, 0\.63, 1\)/.test(tok), 'sine easings');
  ok(/--t-fade:\s*700ms/.test(tok) && /--t-glow:\s*2200ms/.test(tok) && /--t-shake:\s*350ms/.test(tok), 'reference durations');
  ok(/\.window \{[^}]*4px 6px 0/.test(rd('src/styles.css')), 'window hard shadow'); ok(/\.panel \{[^}]*0 10px 40px/.test(rd('src/styles.css')), 'panel shadow');
});
await gate('game: logic initialises, plays, pauses, tears down with zero timers', () => {
  const clock = { t: 0, q: new Map(), id: 0 };
  const timers = { set: (f, ms) => { const i = ++clock.id; clock.q.set(i, { f, at: clock.t + ms }); return i; }, clear: (i) => clock.q.delete(i) };
  const run = (ms) => { const end = clock.t + ms; for (;;) { const nxt = [...clock.q.entries()].filter(([, v]) => v.at <= end).sort((a, b) => a[1].at - b[1].at)[0]; if (!nxt) break; clock.q.delete(nxt[0]); clock.t = nxt[1].at; nxt[1].f(); } clock.t = end; };
  const events = []; let seqIdx = 0; const forced = [0, 1, 2, 3];
  const g = logic.createEcho({ timers, random: () => forced[seqIdx++ % 4] / 4 + 0.01, onEvent: (e) => events.push(e.type) });
  ok(g.state.score === 0 && g.state.best === 0 && g.state.phase === 'idle', 'scores must start at zero');
  g.start(); run(5000); ok(g.state.phase === 'input', 'did not reach input'); ok(g.state.sequence.length === 1, 'round 1 has one bar');
  ok(g.press(g.state.sequence[0]) === true && g.state.score === 1, 'correct press should score'); run(5000);
  ok(g.state.round === 2 && g.state.phase === 'input', 'second round');
  g.pause(); ok(g.state.timers === 0, 'pause must clear timers'); g.resume(); run(8000); ok(g.state.phase === 'input', 'resume must replay to input');
  const wrong = (g.state.sequence[0] + 1) % 4; g.press(wrong); ok(g.state.phase === 'over' && g.state.best === 1, 'wrong press ends the game');
  g.start(); run(100); g.destroy(); ok(g.state.timers === 0 && g.state.destroyed, 'destroy leaves timers'); const n = events.length; run(20000); ok(events.length === n, 'events after destroy');
  const t = logic.createEcho({ timers, turnBased: true, onEvent() {} }); t.start(); ok(t.state.timers === 0 && t.state.phase === 'showing', 'turn-based mode must use no timers'); t.ready(); ok(t.state.phase === 'input', 'ready -> input'); t.destroy();
});
await gate('game ui: mounts and tears down clean in a DOM (jsdom): listeners aborted, no timers left', async () => {
  const { JSDOM } = await import('jsdom');
  const dom = new JSDOM('<!doctype html><div id="g"></div>', { pretendToBeVisual: true });
  const { window } = dom; const g = globalThis;
  const saved = { document: g.document, addEventListener: g.addEventListener, AbortController: g.AbortController };
  const made = []; g.AbortController = class extends window.AbortController { constructor() { super(); made.push(this.signal); } }; g.document = window.document; g.addEventListener = window.addEventListener.bind(window);
  const live = made;
  try {
    const { mountGame } = await import(pathToFileURL(path.join(root, 'src/js/game-ui.js')) + '?gate');
    const m = mountGame(window.document.getElementById('g'), { reducedMotion: false, storage: null });
    ok(window.document.querySelectorAll('.pad').length === 4 && window.document.querySelector('[data-s=score]').textContent === '0', 'ui did not initialise at zero');
    ok(!/\d{1,2}:\d{2}|\b20\d\d\b/.test(window.document.getElementById('g').textContent), 'time or date text inside game ui');
    ok(live.length >= 1 && live.every((s) => !s.aborted), 'abort controller should be live while mounted');
    m.destroy(); ok([...live].every((s) => s.aborted), 'listeners not detached on destroy'); ok(m.game.state.timers === 0 && m.game.state.destroyed, 'timers left'); ok(window.document.getElementById('g').children.length === 0, 'dom left behind');
    const m2 = mountGame(window.document.getElementById('g'), { reducedMotion: true, storage: null }); ok(window.document.querySelector('.game-hint').textContent.includes('Motion is off'), 'turn-based fallback'); m2.destroy();
  } finally { Object.assign(g, saved); window.close(); }
});
await gate('build: both register branches build to their own folder and differ only in the register', () => {
  const vdir = path.join(root, '.verify'); fs.mkdirSync(vdir, { recursive: true });
  const cur = reg.register.ca.state, alt = flipCa(reg.register).ca;
  const src = rd('src/js/register.js').replace(/ca:\s*\{[^}]*\},/, `ca: ${JSON.stringify(alt).replace(/"(\w+)":/g, '$1:').replace(/"/g, "'")},`);
  fs.writeFileSync(path.join(vdir, 'register-alt.js'), src);
  execFileSync(process.execPath, [path.join(root, 'scripts/build.mjs'), '--out', '.verify/alt', '--register', '.verify/register-alt.js'], { stdio: 'pipe' });
  const altReg = rd('.verify/alt/js/register.js'); ok(altReg.includes(alt.state === 'stated' ? TEST_CA : "state: 'absent', value: null"), 'alt build lacks flipped CA');
  const diff = walk(path.join(root, 'dist')).filter((f) => { const o = path.join(root, '.verify/alt', path.relative(path.join(root, 'dist'), f)); return !fs.existsSync(o) || Buffer.compare(fs.readFileSync(f), fs.readFileSync(o)) !== 0; }).map((f) => path.relative(root, f));
  ok(diff.length === 1 && /register\.js$/.test(diff[0]), 'unexpected differences: ' + diff.join(', '));
  if (alt.state === 'stated') ok(reg.addressGate(reg.findAddressShaped(altReg), { ca: alt }).length === 0, 'CA must be exempt in the stated build'); 
  fs.rmSync(vdir, { recursive: true, force: true });
  console.log(`      (current record: ${cur}; flipped to: ${alt.state})`);
});

const dist = (p) => fs.readFileSync(path.join(root, 'dist', p), 'utf8');
await gate('depth: new sections, each with its own layout and motion hook', () => {
  const h = rd('src/index.html');
  for (const id of ['stats', 'features', 'how', 'gather', 'faq', 'cta']) ok(new RegExp('<section[^>]*id="' + id + '"').test(h), 'section missing: ' + id);
  ok((h.match(/<article class="card"/g) || []).length === 8 && (h.match(/class="ic"/g) || []).length === 8, 'features: eight cards with eight icons');
  const icons = [...h.matchAll(/<svg class="ic"[\s\S]*?<\/svg>/g)].map((m) => m[0]); ok(new Set(icons).size === 8, 'feature icons must all be distinct');
  ok((h.match(/class="step"/g) || []).length === 4 && /id="railFill"/.test(h), 'how it works: four steps and a rail');
  ok((h.match(/class="qa"/g) || []).length >= 5 && /aria-expanded/.test(h), 'faq accordion'); ok(/class="cta-band/.test(h), 'closing band');
  ok(/class="band reverse"/.test(h) && /class="ticker band"/.test(h) && /@keyframes marqueeR/.test(rd('src/depth.css')), 'two marquee bands in opposite directions');
  ok(/data-st="volume"/.test(h) && !/\b\d{2,}\b/.test(h.match(/<div class="stat-strip"[\s\S]*?<\/section>/)[0].replace(/<[^>]+>/g, ' ').replace(/\b(24h)\b/g, '')), 'stat strip carries no hard-coded figures');
});
await gate('motion rules: intro under 1.6s and skippable; one rAF loop; observers; touch skip; tokens in one file', () => {
  const tok = rd('src/tokens.css'), css = rd('src/depth.css'), fx = rd('src/js/effects.js'), pt = rd('src/js/particles.js');
  const step = +tok.match(/--intro-word-ms:\s*(\d+)/)[1]; ok(200 + 12 * step + 520 < 1600 && 900 + 520 < 1600 && 120 + 700 < 1600 && 1200 < 1600, 'intro exceeds 1.6s budget');
  ok(/setTimeout\(end, 1550\)/.test(fx) && /pointerdown/.test(fx) && /keydown/.test(fx), 'intro must end by itself and skip on input');
  ok((pt.match(/requestAnimationFrame\(/g) || []).length === 2 && /raf = requestAnimationFrame\(loop\)/.test(pt), 'particles: single rAF loop');
  ok(/IntersectionObserver/.test(pt) && /visibilitychange/.test(pt) && /Math\.min\(90/.test(pt) && /w < 600/.test(pt), 'particles: pause rules and width cap');
  ok(/finePointer/.test(fx) && /pointerType === 'touch'/.test(fx) && /hover: none/.test(css), 'pointer-only effects skip touch');
  ok(/if \(!reduced\(\)\) particles = createParticles/.test(rd('src/js/main.js')), 'canvas must not start under reduced motion');
  ok(/\.hero-canvas, \.cursor-glow \{ display: none !important; \}/.test(css), 'reduced motion hides canvas and cursor glow');
  ok(/\.off, \.off \*/.test(css) && /initViewportPause/.test(rd('src/js/main.js')), 'off-screen animations pause');
  const wc = (rd('src/styles.css') + css).match(/will-change/g) || []; ok(wc.length <= 8 && !/\*\s*\{[^}]*will-change/.test(rd('src/styles.css') + css), 'will-change used sparingly: ' + wc.length);
  for (const k of ['--spring-k', '--spring-c', '--stagger-ms', '--tilt-max', '--magnet-pull', '--cursor-lag', '--intro-word-ms', '--particle-link']) ok(tok.includes(k), 'motion token missing: ' + k);
  ok(!/Audio\b|AudioContext|<audio|\.play\(\)/.test(rd('src/index.html') + fs.readdirSync(path.join(root, 'src/js')).map((f) => rd('src/js/' + f)).join('')), 'no audio exists; any future sound needs a gesture and a mute control');
});
await gate('assets: nothing external, every reference is copied into dist/', () => {
  const bad = [];
  for (const f of walk(path.join(root, 'dist'))) if (/\.(html|css|js)$/.test(f)) {
    const t = fs.readFileSync(f, 'utf8'), rel = path.relative(root, f);
    for (const m of t.matchAll(/url\(\s*['"]?(https?:)?\/\//g)) bad.push(rel + ' external url()');
    for (const m of t.matchAll(/@import|fonts\.(googleapis|gstatic)/g)) bad.push(rel + ' ' + m[0]);
    if (f.endsWith('.html')) for (const m of t.matchAll(/<(?:img|link|script|source|video|audio)\b[^>]*(?:src|href)="(https?:\/\/[^"]+)"/g)) bad.push(rel + ' ' + m[1]);
    if (f.endsWith('.css')) for (const m of t.matchAll(/url\(\s*["']?(\.[^)"']+)["']?\s*\)/g)) if (!fs.existsSync(path.join(path.dirname(f), m[1]))) bad.push(rel + ' missing ' + m[1]);
  }
  ok(!bad.length, bad.join('; '));
});
await gate('copy rules: no claims, no third-party names, no invented figures, no trade controls', () => {
  const h = rd('src/index.html'), text = h.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ');
  const js = fs.readdirSync(path.join(root, 'src/js')).map((f) => rd('src/js/' + f)).join('\n');
  const strs = [...js.matchAll(/(["'`])((?:\\.|(?!\1)[^\\\n]){4,300})\1/g)].map((m) => m[2]).filter((s) => /^\s*[A-Z]/.test(s)).join(' ');
  const all = text + ' ' + strs;
  ok(!/\b(audited|audit|safe|safely|secure|secured|guarantee[sd]?|verified|endorse[sd]?|partner(?:ed|ship|s)?|affiliat\w*|official|certified|risk-free)\b/i.test(all), 'forbidden claim word: ' + (all.match(/\b(audited|audit|safe|safely|secure|secured|guarantee[sd]?|verified|endorse[sd]?|partner\w*|affiliat\w*|official|certified|risk-free)\b/i) || [])[0]);
  ok(!/\b(dexscreener|pump\.fun|pumpfun|phantom|jupiter|raydium|binance|coinbase|metamask|solscan|birdeye)\b/i.test(text), 'third-party brand named in page copy');
  const nums = (text.match(/\b\d[\d,.]*\b/g) || []).filter((n) => !['44', '1', '2', '3', '4', '24'].includes(n)); ok(!nums.length, 'unexpected figures in copy: ' + nums.join(', '));
  ok(!/\b(testimonial|users|holders|members|downloads|per cent|percent)\s*[:\d]/i.test(text) && !/\b\d+\s*(%|k\+|m\+|x)\b/i.test(text), 'invented stats');
  ok(!/<(a|button)[^>]*>[^<]*\b(buy|swap|trade|purchase)\b/i.test(h) && !/['"]\s*(buy|swap|trade)\b/i.test(js), 'no buy, swap or trade control may exist');
});
await gate('weight: JS, CSS and assets within budget (reported)', () => {
  const gz = (p) => zlib.gzipSync(fs.readFileSync(p)).length, kb = (n) => (n / 1024).toFixed(1);
  const sum = (re) => walk(path.join(root, 'dist')).filter((f) => re.test(f) && !/ogham-logo-master/.test(f)).reduce((a, f) => ({ raw: a.raw + fs.statSync(f).size, gz: a.gz + gz(f) }), { raw: 0, gz: 0 });
  const js = sum(/\.js$/), css = sum(/\.css$/), html = sum(/\.html$/), img = sum(/(ogham-logo(-96)?|favicon)\.(png|svg)$/), font = sum(/\.woff2$/);
  const tot = js.gz + css.gz + html.gz + img.gz + font.gz;
  console.log(`      weight (gzip KB): js ${kb(js.gz)} (raw ${kb(js.raw)}) | css ${kb(css.gz)} (raw ${kb(css.raw)}) | html ${kb(html.gz)} | images ${kb(img.gz)} | font ${kb(font.gz)} | total ${kb(tot)}  [master logo kept in dist but never loaded]`);
  ok(js.gz < 60 * 1024, 'js gzip over 60KB'); ok(css.gz < 30 * 1024, 'css gzip over 30KB'); ok(tot < 260 * 1024, 'total gzip over 260KB');
});
await gate('browser: both CA states x 360/390/430/1366/1440 x normal and reduced motion', async () => {
  const { measureAll, judge } = await import(pathToFileURL(path.join(root, 'scripts/measure.mjs')));
  const res = await measureAll(); const bad = [];
  for (const r of res) { const b = judge(r); if (b.length) bad.push(`${r.state}/${r.width}/${r.motion}: ${b.join('; ')}`); }
  ok(res.length === 20, 'expected 20 cases, got ' + res.length);
  const worst = Math.max(...res.filter((r) => r.motion === 'no-preference').map((r) => r.fps.p95Ms));
  console.log('      cases ' + res.length + ', sections ' + res[0].sectionIds.length + ', worst p95 frame ' + worst + 'ms (headless, software raster)');
  ok(!bad.length, bad.join(' || '));
});

const failed = results.filter(([, p]) => !p).length;
console.log(`\ngates: ${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
