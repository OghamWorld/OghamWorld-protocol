// Single source of truth for every external fact. Each record: state = stated | absent | unconfirmed.
// Absent and unconfirmed records render inert (no href, no copy action, no handlers).

export const STATES = Object.freeze(['stated', 'absent', 'unconfirmed']);

export const register = {
  chain: { state: 'stated', name: 'Solana', cluster: 'mainnet', rpc: 'https://solana-rpc.publicnode.com' },
  // Contract address: absent until stated. Set { state: 'stated', value: '<mint>' } to open the stated branch.
  ca: { state: 'absent', value: null },
  x: { state: 'absent', url: null },
  github: { state: 'absent', url: null },
  marketSource: {
    state: 'stated',
    boosts: 'https://api.dexscreener.com/token-boosts/top/v1',
    tokens: 'https://api.dexscreener.com/tokens/v1/solana/',
    ownDex: 'https://api.dexscreener.com/latest/dex/tokens/',
    ownPump: 'https://frontend-api.pump.fun/coins/',
  },
};

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const isBase58Address = (s) => typeof s === 'string' && BASE58.test(s);

function safeUrl(u) {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

/** Effective state of a record after shape checks: a stated record with a malformed value is unconfirmed. */
export function resolve(rec, kind) {
  if (!rec || rec.state !== 'stated') return rec && rec.state === 'unconfirmed' ? 'unconfirmed' : 'absent';
  if (kind === 'ca') return isBase58Address(rec.value) ? 'stated' : 'unconfirmed';
  if (kind === 'url') return safeUrl(rec.url) ? 'stated' : 'unconfirmed';
  return 'stated';
}

/** Store URL, derive handle. Never returns an href for unstated records. */
export function socialView(rec, kind) {
  if (resolve(rec, 'url') !== 'stated') return { state: resolve(rec, 'url'), href: null, handle: null };
  const url = safeUrl(rec.url);
  const seg = url.pathname.split('/').filter(Boolean)[0] || '';
  const ok = kind === 'x' ? /(^|\.)(x|twitter)\.com$/.test(url.hostname) : /(^|\.)github\.com$/.test(url.hostname);
  if (!ok) return { state: 'unconfirmed', href: null, handle: null };
  return { state: 'stated', href: url.href, handle: seg ? '@' + seg : null };
}

export function caView(reg = register) {
  const st = resolve(reg.ca, 'ca');
  return { state: st, value: st === 'stated' ? reg.ca.value : null };
}

/** Address-shaped strings (Solana base58 or 0x40-hex) in arbitrary text. Used by the build gate. */
export function findAddressShaped(text) {
  const out = new Set();
  for (const m of text.matchAll(/\b0x[0-9a-fA-F]{40}\b/g)) out.add(m[0]);
  for (const m of text.matchAll(/(?<![A-Za-z0-9_])[1-9A-HJ-NP-Za-km-z]{32,44}(?![A-Za-z0-9_])/g)) {
    if (/\d/.test(m[0]) && /[a-z]/.test(m[0]) && /[A-Z]/.test(m[0])) out.add(m[0]);
  }
  return [...out];
}

/** Gate 3: an address-shaped string passes only if it matches the stated registry. The CA itself is exempt. */
export function addressGate(found, reg = register) {
  const allowed = new Set();
  const ca = caView(reg);
  if (ca.state === 'stated') allowed.add(ca.value);
  return found.filter((a) => !allowed.has(a));
}
