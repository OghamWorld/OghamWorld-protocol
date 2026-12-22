// Row #1 of the market board: the project's own token. Both branches are live.
//  - CA absent/unconfirmed: inert placeholder with the brand logo; pulse animation still runs (CSS).
//  - CA stated: DexScreener and pump.fun are fetched in parallel; neither blocks the other.
import { register, caView } from './register.js';
import { mergeOwn } from './market-core.js';
import { fmtPrice, fmtCompact, fmtPct, dirOf, DASH } from './format.js';
import { tile } from './tile.js';
import { countUp, reduced } from './fx.js';

const BRAND_LOGO = './brand/ogham-logo-96.png';
const POLL_MS = 60000;

async function getJson(url, signal) {
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), 12000);
  signal?.addEventListener('abort', () => ctl.abort(), { once: true });
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error('http ' + r.status);
    return await r.json();
  } finally { clearTimeout(to); }
}

export function ownRowView(reg = register) {
  const ca = caView(reg);
  return ca.state === 'stated' ? { branch: 'stated', ca: ca.value } : { branch: 'placeholder', ca: null };
}

export function createOwnRow(slot, reg = register) {
  const view = ownRowView(reg);
  const ac = new AbortController();
  let timer = 0, last = null, el = null;

  const base = (tag) => {
    const e = document.createElement(tag);
    e.className = 'row own';
    e.setAttribute('role', 'row');
    e.innerHTML = `<span class="rank">1</span><span class="tilewrap"></span><span class="tok"><b></b><small></small></span><span class="num" data-k="price"></span><span class="num" data-k="change"></span><span class="num hide-s" data-k="volume"></span><span class="num hide-s" data-k="liquidity"></span>`;
    return e;
  };

  if (view.branch === 'placeholder') {
    el = base('div');
    el.classList.add('inert', 'placeholder');
    el.setAttribute('aria-disabled', 'true');
    el.querySelector('.tilewrap').append(tile([BRAND_LOGO], 'O', { brand: true }));
    el.querySelector('b').textContent = 'OGHAM';
    el.querySelector('small').textContent = 'Awaiting contract';
    for (const k of ['price', 'change', 'volume', 'liquidity']) el.querySelector(`[data-k="${k}"]`).textContent = '· · · · ·';
    slot.replaceChildren(el);
    return { branch: 'placeholder', address: null, stop() { ac.abort(); }, rowEl: el };
  }

  const ca = view.ca;
  const paint = (m) => {
    const tag = m.url ? 'a' : 'div';
    if (!el || el.tagName.toLowerCase() !== tag) { el = base(tag); slot.replaceChildren(el); last = null; }
    if (m.url) { el.href = m.url; el.target = '_blank'; el.rel = 'noopener noreferrer'; }
    el.setAttribute('data-spot', '');
    el.querySelector('b').textContent = m.symbol || 'OGHAM';
    el.querySelector('small').textContent = m.name || (m.hasData ? '' : 'Waiting for first trades');
    const key = m.logos.join('|');
    if (!last || last.key !== key) el.querySelector('.tilewrap').replaceChildren(tile(m.logos.length ? m.logos : [BRAND_LOGO], m.symbol || 'O', { brand: !m.logos.length || m.logos[0] === BRAND_LOGO }));
    const set = (k, v, f) => {
      const s = el.querySelector(`[data-k="${k}"]`); const prev = s._v; s._v = v;
      s.classList.toggle('up', k === 'change' && dirOf(v) === 'up'); s.classList.toggle('down', k === 'change' && dirOf(v) === 'down');
      if (typeof v !== 'number') { s.textContent = DASH; return; }
      if (typeof prev === 'number' && prev !== v) {
        countUp(s, prev, v, f);
        if (!reduced()) { el.classList.toggle('flash-up', v > prev); el.classList.toggle('flash-down', v < prev); s.classList.remove('flash'); void s.offsetWidth; s.classList.add('flash'); }
      } else s.textContent = f(v);
    };
    set('price', m.price, fmtPrice); set('change', m.change, fmtPct); set('volume', m.volume, fmtCompact); set('liquidity', m.liquidity, fmtCompact);
    last = { key };
  };

  async function refresh() {
    if (ac.signal.aborted) return;
    // Parallel and independent: each settles on its own; a slow or failed one never holds the other.
    const dexP = getJson(register.marketSource.ownDex + encodeURIComponent(ca), ac.signal);
    const pumpP = getJson(register.marketSource.ownPump + encodeURIComponent(ca), ac.signal);
    let dex = null, pump = null;
    const apply = () => paint(mergeOwn(ca, dex, pump, BRAND_LOGO));
    apply();   // immediate: letter/brand tile + dashes, so the row exists before any network settles
    await Promise.allSettled([
      dexP.then((j) => { dex = j; apply(); }).catch(() => {}),
      pumpP.then((j) => { pump = j; apply(); }).catch(() => {}),
    ]);
    if (!ac.signal.aborted && !document.hidden) timer = setTimeout(refresh, POLL_MS);
  }
  const onVis = () => { clearTimeout(timer); if (!document.hidden) refresh(); };
  document.addEventListener('visibilitychange', onVis, { signal: ac.signal });
  if (!document.hidden) refresh();
  return { branch: 'stated', address: ca, stop() { clearTimeout(timer); ac.abort(); }, get rowEl() { return el; } };
}
