// Stat strip: derived only from the rows the market board already fetched. Nothing is invented; dashes until data exists.
import { fmtCompact, fmtPct, dirOf, DASH } from './format.js';
import { countUp, reduced } from './fx.js';

export function deriveStats(items) {
  const list = (items || []).filter((t) => t && (typeof t.price === 'number' || typeof t.volume === 'number'));
  if (!list.length) return null;
  const nums = (k) => list.filter((t) => typeof t[k] === 'number');
  const top = (k, by = (v) => v) => nums(k).reduce((best, t) => (!best || by(t[k]) > by(best[k]) ? t : best), null);
  const vols = nums('volume');
  return {
    count: list.length,
    volume: vols.length ? vols.reduce((s, t) => s + t.volume, 0) : null,
    liq: top('liquidity'), move: top('change', Math.abs), busy: top('volume'),
  };
}

export function createStats(root) {
  const q = (k) => root.querySelector(`[data-st="${k}"]`);
  const prev = {};
  const put = (key, value, fmt, cls) => {
    const el = q(key); if (!el) return;
    if (typeof value !== 'number') { el.textContent = DASH; return; }
    const old = prev[key]; prev[key] = value;
    if (typeof old === 'number' && old !== value) {
      countUp(el, old, value, fmt);
      if (!reduced()) { const tile = el.closest('.stile'); tile.classList.remove('flash'); void tile.offsetWidth; tile.classList.add('flash'); }
    } else el.textContent = fmt(value);
    if (cls !== undefined) { el.classList.toggle('up', cls === 'up'); el.classList.toggle('down', cls === 'down'); }
  };
  const sym = (key, t, suffix) => { const el = q(key); if (el && t) el.textContent = (t.symbol || t.name || DASH) + (suffix || ''); };
  return {
    update(items) {
      const s = deriveStats(items); if (!s) return;     // keep what is on screen if there is nothing new
      put('count', s.count, (v) => String(Math.round(v)));
      put('volume', s.volume, fmtCompact);
      put('liqVal', s.liq?.liquidity, fmtCompact); sym('liqSym', s.liq, ' · deepest pool');
      put('moveVal', s.move?.change, fmtPct, dirOf(s.move?.change)); sym('moveSym', s.move, ' · biggest swing');
      put('busyVal', s.busy?.volume, fmtCompact); sym('busySym', s.busy, ' · heaviest volume');
    },
  };
}
