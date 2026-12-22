// Pointer, scroll and intro effects. Every one is skipped under reduced motion; pointer-only ones also skip touch devices.
import { reduced } from './fx.js';

export const tok = (name, fallback) => {
  const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
  return Number.isFinite(v) ? v : fallback;
};
const finePointer = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Split text into spans; the original text stays available to assistive tech through aria-label. */
export function splitText(el, mode = 'words') {
  if (el.dataset.splitDone) return;
  el.dataset.splitDone = '1';
  const text = el.textContent.trim();
  el.setAttribute('aria-label', text);
  el.textContent = '';
  const mk = (t, i) => { const s = document.createElement('span'); s.className = 'w'; s.setAttribute('aria-hidden', 'true'); s.style.setProperty('--wi', String(i)); s.textContent = t; return s; };
  if (mode === 'chars') [...text].forEach((c, i) => el.append(mk(c, i)));
  else text.split(/\s+/).forEach((w, i, a) => { el.append(mk(w, i)); if (i < a.length - 1) el.append(document.createTextNode(' ')); });
}

export function initSplit(signal) {
  const els = [...document.querySelectorAll('[data-split]')];
  els.forEach((el) => splitText(el, el.dataset.split));
  if (reduced() || !('IntersectionObserver' in window)) return;
  const titles = els.filter((el) => !el.closest('.hero'));
  titles.forEach((el) => el.classList.add('sr'));
  const io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.35 });
  titles.forEach((el) => io.observe(el));
  signal?.addEventListener('abort', () => io.disconnect());
}

/** Intro: the inline head script adds .intro (never under reduced motion). It ends by itself, or on the first input. */
export function initIntro(signal) {
  const root = document.documentElement;
  if (!root.classList.contains('intro')) return;
  const end = () => root.classList.remove('intro');
  const t = setTimeout(end, 1550);
  const skip = () => { clearTimeout(t); end(); };
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(ev, skip, { once: true, passive: true, signal });
  signal?.addEventListener('abort', () => clearTimeout(t));
}

/** One shared damped loop; stops itself when every target has settled. */
function dampLoop(step) {
  let raf = 0;
  const frame = () => { raf = 0; if (step()) raf = requestAnimationFrame(frame); };
  return { kick() { if (!raf && !document.hidden) raf = requestAnimationFrame(frame); }, stop() { cancelAnimationFrame(raf); raf = 0; } };
}

export function initTilt(signal) {
  if (reduced() || !finePointer()) return;
  const max = tok('--tilt-max', 8), damp = tok('--tilt-damp', 0.12);
  const cards = [...document.querySelectorAll('[data-tilt]')].map((el) => ({ el, rx: 0, ry: 0, tx: 0, ty: 0, hot: false }));
  const loop = dampLoop(() => {
    let live = false;
    for (const c of cards) {
      c.rx += (c.tx - c.rx) * damp; c.ry += (c.ty - c.ry) * damp;
      c.el.style.setProperty('--rx', c.rx.toFixed(2) + 'deg'); c.el.style.setProperty('--ry', c.ry.toFixed(2) + 'deg');
      const moving = Math.abs(c.tx - c.rx) > 0.02 || Math.abs(c.ty - c.ry) > 0.02 || c.hot;
      if (!moving && c.el.classList.contains('tilting')) c.el.classList.remove('tilting');
      live = live || moving;
    }
    return live;
  });
  for (const c of cards) {
    c.el.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const r = c.el.getBoundingClientRect();
      c.ty = ((e.clientX - r.left) / r.width - 0.5) * 2 * max; c.tx = -((e.clientY - r.top) / r.height - 0.5) * 2 * max;
      c.hot = true; c.el.classList.add('tilting'); loop.kick();
    }, { signal });
    c.el.addEventListener('pointerleave', () => { c.tx = 0; c.ty = 0; c.hot = false; loop.kick(); }, { signal });
  }
  signal?.addEventListener('abort', () => loop.stop());
}

export function initMagnet(signal) {
  if (reduced() || !finePointer()) return;
  const pull = tok('--magnet-pull', 0.28);
  const btns = [...document.querySelectorAll('[data-magnet]')].map((el) => ({ el, x: 0, y: 0, tx: 0, ty: 0 }));
  const loop = dampLoop(() => {
    let live = false;
    for (const b of btns) {
      b.x += (b.tx - b.x) * 0.2; b.y += (b.ty - b.y) * 0.2;
      b.el.style.setProperty('--tx', b.x.toFixed(2) + 'px'); b.el.style.setProperty('--ty', b.y.toFixed(2) + 'px');
      const moving = Math.abs(b.tx - b.x) > 0.05 || Math.abs(b.ty - b.y) > 0.05;
      if (!moving && b.tx === 0 && b.el.classList.contains('mag')) b.el.classList.remove('mag');
      live = live || moving;
    }
    return live;
  });
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    for (const b of btns) {
      if (b.el.disabled) continue;
      const r = b.el.getBoundingClientRect(); if (r.bottom < -80 || r.top > innerHeight + 80) { b.tx = b.ty = 0; continue; }
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2, dx = e.clientX - cx, dy = e.clientY - cy;
      const near = Math.abs(dx) < r.width / 2 + 36 && Math.abs(dy) < r.height / 2 + 36;
      b.tx = near ? dx * pull : 0; b.ty = near ? dy * pull : 0;
      if (near) b.el.classList.add('mag');
    }
    loop.kick();
  }, { passive: true, signal });
  signal?.addEventListener('abort', () => loop.stop());
}

export function initCursorGlow(signal) {
  const el = document.getElementById('cursorGlow');
  if (!el || reduced() || !finePointer()) return;
  const lag = tok('--cursor-lag', 0.18);
  let x = innerWidth / 2, y = innerHeight / 2, tx = x, ty = y;
  const loop = dampLoop(() => {
    x += (tx - x) * lag; y += (ty - y) * lag;
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    return Math.abs(tx - x) > 0.4 || Math.abs(ty - y) > 0.4;
  });
  addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') return; tx = e.clientX; ty = e.clientY; el.classList.add('on'); loop.kick(); }, { passive: true, signal });
  document.documentElement.addEventListener('pointerleave', () => el.classList.remove('on'), { signal });
  signal?.addEventListener('abort', () => loop.stop());
}

/** Scroll-linked page layers (translate only), throttled to one write per frame. */
export function initScrollLayers(signal) {
  if (reduced()) return;
  const layers = [...document.querySelectorAll('[data-depth-scroll]')];
  if (!layers.length) return;
  let q = false;
  const upd = () => { q = false; for (const el of layers) el.style.transform = `translate3d(0, ${(-scrollY * parseFloat(el.dataset.depthScroll)).toFixed(1)}px, 0)`; };
  addEventListener('scroll', () => { if (!q) { q = true; requestAnimationFrame(upd); } }, { passive: true, signal });
  upd();
}

/** Sections that are off-screen pause their CSS animations. */
export function initViewportPause(signal) {
  if (!('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((entries) => entries.forEach((e) => e.target.classList.toggle('off', !e.isIntersecting)), { rootMargin: '120px' });
  document.querySelectorAll('main > section').forEach((s) => io.observe(s));
  signal?.addEventListener('abort', () => io.disconnect());
}

/** The rail between the steps is generated for the real height, then drawn as the section scrolls past. */
export function initPathDraw(signal) {
  const wrap = document.getElementById('steps');
  if (!wrap) return;
  const svg = wrap.querySelector('.steps-path'), fill = svg.querySelector('.rail-fill'), rail = svg.querySelector('.rail');
  const steps = [...wrap.querySelectorAll('.step')];
  let len = 0;
  const build = () => {
    const H = Math.max(40, wrap.offsetHeight);
    svg.setAttribute('viewBox', `0 0 24 ${H}`); svg.style.height = H + 'px';
    let d = 'M12 0'; for (let y = 0, i = 0; y < H; y += 110, i++) d += ` Q ${i % 2 ? 2 : 22} ${y + 55} 12 ${Math.min(H, y + 110)}`;
    rail.setAttribute('d', d); fill.setAttribute('d', d);
    len = fill.getTotalLength(); fill.style.strokeDasharray = String(len);
  };
  const upd = () => {
    const r = wrap.getBoundingClientRect();
    const p = reduced() ? 1 : clamp((innerHeight * 0.66 - r.top) / r.height, 0, 1);
    fill.style.strokeDashoffset = String(len * (1 - p));
    for (const s of steps) { const b = s.getBoundingClientRect(); s.classList.toggle('on', reduced() || b.top + b.height / 2 < innerHeight * 0.66); }
  };
  let q = false; const on = () => { if (!q) { q = true; requestAnimationFrame(() => { q = false; upd(); }); } };
  build(); upd();
  addEventListener('scroll', on, { passive: true, signal });
  const ro = new ResizeObserver(() => { build(); upd(); }); ro.observe(wrap);
  signal?.addEventListener('abort', () => ro.disconnect());
}
