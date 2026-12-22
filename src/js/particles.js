// Hero constellation: one canvas, one requestAnimationFrame loop, pointer attraction, palette colours only.
// Particle count is capped by viewport width. The loop runs only while the hero is on screen and the tab is visible.
import { tok } from './effects.js';

export function createParticles(canvas, hero) {
  const ctx = canvas.getContext('2d');
  const ac = new AbortController(); const { signal } = ac;
  const css = getComputedStyle(document.documentElement);
  const colors = ['--gold-hi', '--gold', '--amber', '--sunset', '--violet'].map((n) => css.getPropertyValue(n).trim());
  const link = tok('--particle-link', 120);
  let w = 0, h = 0, dpr = 1, raf = 0, running = false, onScreen = true, last = 0, parts = [], px = 0, py = 0, pointer = false;
  const perf = { frames: 0, stepMs: 0, maxStepMs: 0, count: 0 };

  const target = () => (w < 600 ? Math.min(26, Math.round(w / 14)) : Math.min(90, Math.max(30, Math.round(w / 16))));
  function resize() {
    const r = hero.getBoundingClientRect(); w = r.width; h = r.height; dpr = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.max(1, Math.round(w * dpr)); canvas.height = Math.max(1, Math.round(h * dpr)); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = target();
    while (parts.length < n) parts.push({ x: Math.random() * w, y: Math.random() * h, vx: (Math.random() - 0.5) * 0.25, vy: (Math.random() - 0.5) * 0.25, c: Math.floor(Math.random() * colors.length), s: Math.random() < 0.25 ? 3 : 2 });
    parts.length = n; perf.count = n;
    if (!running) draw();
  }
  function step(dt) {
    const k = dt / 16.7;
    for (const p of parts) {
      if (pointer) { const dx = px - p.x, dy = py - p.y, d2 = dx * dx + dy * dy; if (d2 < 32400 && d2 > 64) { const f = (1 - Math.sqrt(d2) / 180) * 0.012 * k; p.vx += dx * f * 0.05; p.vy += dy * f * 0.05; } }
      p.vx *= 0.995; p.vy *= 0.995;
      const sp = Math.hypot(p.vx, p.vy); if (sp > 1.1) { p.vx *= 1.1 / sp; p.vy *= 1.1 / sp; }
      p.x += p.vx * k; p.y += p.vy * k;
      if (p.x < -10) p.x = w + 10; else if (p.x > w + 10) p.x = -10;
      if (p.y < -10) p.y = h + 10; else if (p.y > h + 10) p.y = -10;
    }
  }
  function draw() {
    ctx.clearRect(0, 0, w, h);
    ctx.lineWidth = 1; ctx.strokeStyle = colors[2];
    const L2 = link * link;
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
      const a = parts[i], b = parts[j], dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
      if (d2 < L2) { ctx.globalAlpha = (1 - d2 / L2) * 0.28; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    }
    for (const p of parts) { ctx.globalAlpha = 0.85; ctx.fillStyle = colors[p.c]; ctx.fillRect(p.x, p.y, p.s, p.s); }
    ctx.globalAlpha = 1;
  }
  function loop(t) {
    if (!running) return;
    const t0 = performance.now(); const dt = Math.min(40, t - last || 16.7); last = t;
    step(dt); draw();
    const ms = performance.now() - t0; perf.frames++; perf.stepMs += ms; if (ms > perf.maxStepMs) perf.maxStepMs = ms;
    raf = requestAnimationFrame(loop);
  }
  const start = () => { if (running || !onScreen || document.hidden) return; running = true; last = 0; raf = requestAnimationFrame(loop); };
  const stop = () => { running = false; cancelAnimationFrame(raf); };

  const io = new IntersectionObserver((es) => { onScreen = es[0].isIntersecting; onScreen ? start() : stop(); });
  io.observe(hero);
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()), { signal });
  hero.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') return; const r = hero.getBoundingClientRect(); px = e.clientX - r.left; py = e.clientY - r.top; pointer = true; }, { signal });
  hero.addEventListener('pointerleave', () => { pointer = false; }, { signal });
  const ro = new ResizeObserver(resize); ro.observe(hero);
  resize(); start();
  return { stop, perf, get running() { return running; }, destroy() { stop(); io.disconnect(); ro.disconnect(); ac.abort(); } };
}
