// Market board runtime. Follows the marketSource record only; the contract-address state has no effect on fetching.
import { register } from './register.js';
import { selectTop, pickPair, normalize, backoffDelay, dedupeOwn } from './market-core.js';
import { fmtPrice, fmtCompact, fmtPct, dirOf, DASH } from './format.js';
import { countUp, reduced } from './fx.js';
import { tile } from './tile.js';

const POLL_MS = 60000;
const TIMEOUT_MS = 12000;

async function getJson(url, signal) {
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  const onAbort = () => ctl.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error('http ' + r.status);
    return await r.json();
  } finally { clearTimeout(to); signal?.removeEventListener('abort', onAbort); }
}

export function createMarket({ rowsEl, tickerEl, noteEl, footEl, setStatus, getOwnAddress }) {
  const src = register.marketSource;
  const ac = new AbortController();
  let items = [];            // last good data
  let failures = 0, timer = 0, running = false, inflight = null, firstDone = false;
  const rowMap = new Map();  // address -> {el, cells, last}
  const listeners = new Set();

  const skeleton = () => {
    rowsEl.innerHTML = Array.from({ length: 9 }, (_, i) =>
      `<div class="row skeleton" style="--i:${i}" aria-hidden="true"><span class="skel" style="width:16px;height:12px;justify-self:end"></span><span class="skel tile"></span><span class="skel" style="width:70%;height:16px"></span><span class="skel" style="height:14px"></span><span class="skel" style="height:14px"></span><span class="skel hide-s" style="height:14px"></span><span class="skel hide-s" style="height:14px"></span></div>`).join('');
    tickerEl.innerHTML = Array.from({ length: 12 }, () => '<span class="skel tk-skel"></span>').join('');
  };

  async function load() {
    const boosts = await getJson(src.boosts, ac.signal);
    const top = selectTop(boosts, 10);
    if (!top.length) throw new Error('empty');
    const results = await Promise.all(top.map(async (b) => {
      try {
        const pairs = await getJson(src.tokens + encodeURIComponent(b.tokenAddress), ac.signal);
        return normalize(pickPair(pairs, b.tokenAddress), b);
      } catch { return normalize(null, b); }
    }));
    const live = results.filter((r) => r.price !== null || r.volume !== null);
    if (!live.length) throw new Error('no pairs');
    return results;
  }

  function cell(el, key, value, fmt, raw) {
    const slot = el.querySelector(`[data-k="${key}"]`);
    if (!slot) return;
    const prev = slot._v;
    slot._v = value;
    const dir = key === 'change' ? dirOf(value) : '';
    slot.classList.toggle('up', dir === 'up'); slot.classList.toggle('down', dir === 'down');
    if (typeof value !== 'number') { slot.textContent = DASH; return; }
    if (typeof prev === 'number' && prev !== value) {
      countUp(slot, prev, value, fmt);
      if (!reduced()) {
        el.classList.toggle('flash-up', value > prev); el.classList.toggle('flash-down', value < prev);
        slot.classList.remove('flash'); void slot.offsetWidth; slot.classList.add('flash');
      }
    } else slot.textContent = fmt(value);
  }

  function render() {
    const ownAddr = getOwnAddress();
    const all = dedupeOwn(items, ownAddr);
    const list = all.slice(0, 9);          // ranks 2-10; rank 1 belongs to the own-token row
    const frag = document.createDocumentFragment();
    const first = rowMap.size === 0;
    const seen = new Set();
    list.forEach((t, idx) => {
      let r = rowMap.get(t.address);
      if (!r) {
        const el = document.createElement(t.url ? 'a' : 'div');
        el.className = 'row' + (first ? ' fade-in' : '');
        el.style.setProperty('--i', String(idx));
        el.setAttribute('role', 'row'); el.setAttribute('data-spot', '');
        if (t.url) { el.href = t.url; el.target = '_blank'; el.rel = 'noopener noreferrer'; }
        el.innerHTML = `<span class="rank"></span><span class="tilewrap"></span><span class="tok"><b></b><small></small></span><span class="num" data-k="price"></span><span class="num" data-k="change"></span><span class="num hide-s" data-k="volume"></span><span class="num hide-s" data-k="liquidity"></span>`;
        r = { el, logo: null };
        rowMap.set(t.address, r);
      }
      seen.add(t.address);
      const el = r.el;
      el.querySelector('.rank').textContent = String(idx + 2);
      el.querySelector('b').textContent = t.symbol || DASH;
      el.querySelector('small').textContent = t.name || '';
      if (r.logo !== t.logo) { r.logo = t.logo; el.querySelector('.tilewrap').replaceChildren(tile([t.logo], t.symbol || t.name || '?')); }
      cell(el, 'price', t.price, fmtPrice); cell(el, 'change', t.change, fmtPct);
      cell(el, 'volume', t.volume, fmtCompact); cell(el, 'liquidity', t.liquidity, fmtCompact);
      frag.append(el);
    });
    for (const [a, r] of rowMap) if (!seen.has(a)) { r.el.remove(); rowMap.delete(a); }
    rowsEl.replaceChildren(frag);   // re-appends keeping node identity, so in-place updates and animations persist

    // ticker uses the same data, doubled for a seamless loop
    const mk = (t) => `<span class="tk"><span class="sym">${esc(t.symbol || DASH)}</span><span>${fmtPrice(t.price)}</span><span class="chg ${dirOf(t.change)}">${fmtPct(t.change)}</span></span>`;
    const one = all.map(mk).join('');
    tickerEl.innerHTML = one + one;
    tickerEl.setAttribute('aria-hidden', 'true');
  }

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function tick() {
    if (!running) return;
    setStatus('loading');
    try {
      const data = await load();
      items = data; failures = 0; firstDone = true;
      render();
      setStatus('live'); noteEl.textContent = ''; noteEl.classList.remove('err');
      footEl.textContent = 'Refreshes about once a minute while this tab is open.';
      schedule(POLL_MS);
    } catch (e) {
      if (ac.signal.aborted) return;
      failures += 1;
      const wait = backoffDelay(failures);
      setStatus('error');
      noteEl.classList.add('err');
      noteEl.textContent = items.length ? 'Source unreachable · showing last good data' : 'Source unreachable · retrying';
      if (!items.length) showDashes();
      schedule(wait);
    }
    listeners.forEach((f) => f(items));
  }

  function showDashes() {
    rowsEl.innerHTML = `<div class="row" role="row"><span></span><span></span><span class="tok"><b>${DASH}</b><small>No data yet</small></span><span class="num">${DASH}</span><span class="num">${DASH}</span><span class="num hide-s">${DASH}</span><span class="num hide-s">${DASH}</span></div>`;
    tickerEl.innerHTML = `<span class="tk"><span class="sym">${DASH}</span><span>${DASH}</span></span>`;
    rowMap.clear();
  }

  function schedule(ms) { clearTimeout(timer); if (running && !document.hidden) timer = setTimeout(tick, ms); }

  function onVis() {
    if (document.hidden) { clearTimeout(timer); timer = 0; }
    else if (running) { clearTimeout(timer); tick(); }
  }

  return {
    start() {
      if (running) return; running = true; skeleton();
      document.addEventListener('visibilitychange', onVis, { signal: ac.signal });
      if (!document.hidden) tick();
    },
    rerender() { if (items.length) render(); },
    onUpdate(f) { listeners.add(f); },
    stop() { running = false; clearTimeout(timer); ac.abort(); },
    get state() { return { failures, count: items.length, firstDone, hidden: document.hidden }; },
  };
}
