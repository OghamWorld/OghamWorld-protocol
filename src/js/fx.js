// Motion helpers. Every effect has an instant, motionless fallback under prefers-reduced-motion.
const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
export const reduced = () => mq.matches;

/** Damped harmonic oscillator, semi-implicit Euler at a fixed sub-step. Returns position per call. */
export function springSolver({ k = 170, c = 16, from = 0, to = 1 } = {}) {
  let x = from, v = 0;
  return (dt) => {
    const h = 1 / 240;
    let t = Math.min(dt, 0.05);
    while (t > 0) {
      const s = Math.min(h, t);
      v += (-k * (x - to) - c * v) * s;
      x += v * s;
      t -= s;
    }
    return { x, done: Math.abs(x - to) < 0.0008 && Math.abs(v) < 0.01 };
  };
}

export function initReveal(signal) {
  const items = [...document.querySelectorAll('[data-reveal]')];
  if (reduced() || !('IntersectionObserver' in window)) { items.forEach((el) => { el.style.opacity = '1'; }); return; }
  const io = new IntersectionObserver((entries) => {
    const batch = entries.filter((e) => e.isIntersecting);
    batch.forEach((e, i) => { io.unobserve(e.target); play(e.target, i * (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--stagger-ms')) || 70)); });
  }, { threshold: 0.12 });
  items.forEach((el) => io.observe(el));
  signal?.addEventListener('abort', () => io.disconnect());
}

function play(el, delay) {
  const cs = getComputedStyle(document.documentElement);
  const solve = springSolver({ k: parseFloat(cs.getPropertyValue('--spring-k')) || 170, c: parseFloat(cs.getPropertyValue('--spring-c')) || 15 });
  let last = 0, started = false, done_ = false;
  const t0 = performance.now() + delay;
  const frame = (now) => {
    if (done_) return;
    if (now < t0) return requestAnimationFrame(frame);
    if (!started) { started = true; last = now; }
    const { x, done } = solve((now - last) / 1000);
    last = now;
    el.style.opacity = String(Math.max(0, Math.min(1, x)));
    el.style.transform = `translate3d(0, ${(1 - x) * 34}px, 0) scale(${0.97 + 0.03 * x})`;
    if (done) { el.style.opacity = '1'; el.style.transform = ''; return; }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  // safety net: if frames are throttled (hidden pane, background tab) land on the final state anyway
  setTimeout(() => { el.style.opacity = '1'; el.style.transform = ''; done_ = true; }, delay + 1800);
}

export function initProgress(signal) {
  const bar = document.querySelector('#progress span');
  let queued = false;
  const upd = () => {
    queued = false;
    const h = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${h > 0 ? Math.min(1, scrollY / h) : 0})`;
  };
  const on = () => { if (!queued) { queued = true; requestAnimationFrame(upd); } };
  addEventListener('scroll', on, { passive: true, signal });
  addEventListener('resize', on, { passive: true, signal });
  upd();
}

export function initParallax(signal) {
  const hero = document.getElementById('hero');
  if (!hero || reduced()) return;
  const layers = [...hero.querySelectorAll('[data-depth]')];
  let px = 0, py = 0, tx = 0, ty = 0, raf = 0, sy = 0;
  const loop = () => {
    px += (tx - px) * 0.08; py += (ty - py) * 0.08;
    for (const el of layers) {
      const d = parseFloat(el.dataset.depth);
      el.style.transform = `translate3d(${px * d * 26}px, ${py * d * 18 + sy * d * -0.12}px, 0)`;
    }
    raf = (Math.abs(tx - px) > 0.001 || Math.abs(ty - py) > 0.001) ? requestAnimationFrame(loop) : 0;
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
  hero.addEventListener('pointermove', (e) => {
    const r = hero.getBoundingClientRect();
    tx = (e.clientX - r.left) / r.width - 0.5; ty = (e.clientY - r.top) / r.height - 0.5; kick();
  }, { signal });
  hero.addEventListener('pointerleave', () => { tx = 0; ty = 0; kick(); }, { signal });
  addEventListener('scroll', () => { sy = Math.min(scrollY, innerHeight); kick(); }, { passive: true, signal });
  signal?.addEventListener('abort', () => cancelAnimationFrame(raf));
}

export function initSpotlight(signal) {
  document.addEventListener('pointermove', (e) => {
    const el = e.target.closest?.('[data-spot]');
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - r.left}px`);
    el.style.setProperty('--my', `${e.clientY - r.top}px`);
  }, { passive: true, signal });
}

/** Animate el.textContent from a to b with ease-out. Returns a cancel function. */
export function countUp(el, a, b, fmt, ms = 700) {
  if (reduced() || !Number.isFinite(a) || a === b) { el.textContent = fmt(b); return () => {}; }
  let raf = 0; const t0 = performance.now();
  const safety = setTimeout(() => { cancelAnimationFrame(raf); el.textContent = fmt(b); }, ms + 600);
  const step = (now) => {
    const p = Math.min(1, (now - t0) / ms), e = Math.sin((p * Math.PI) / 2);   /* Sine.easeOut, as in the reference */
    el.textContent = fmt(a + (b - a) * e);
    if (p < 1) raf = requestAnimationFrame(step); else el.textContent = fmt(b);
  };
  raf = requestAnimationFrame(step);
  return () => { cancelAnimationFrame(raf); clearTimeout(safety); };
}
