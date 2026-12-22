// Pure market logic: selection, normalisation, backoff. No DOM, so gates can run it in node.
const num = (v) => { const n = typeof v === 'string' ? parseFloat(v) : v; return typeof n === 'number' && Number.isFinite(n) ? n : null; };

/** Solana only, de-duplicated by token address, top N by totalAmount. */
export function selectTop(boosts, n = 10) {
  if (!Array.isArray(boosts)) return [];
  const seen = new Set();
  return boosts
    .filter((b) => b && b.chainId === 'solana' && typeof b.tokenAddress === 'string' && b.tokenAddress)
    .sort((a, b) => (num(b.totalAmount) ?? 0) - (num(a.totalAmount) ?? 0))
    .filter((b) => (seen.has(b.tokenAddress) ? false : seen.add(b.tokenAddress)))
    .slice(0, n);
}

/** The pair that actually trades the token: sort by volume.h24 desc, take the first. */
export function pickPair(pairs, tokenAddress) {
  if (!Array.isArray(pairs)) return null;
  const list = pairs.filter((p) => p && (!tokenAddress || p.baseToken?.address === tokenAddress));
  const use = list.length ? list : pairs.filter(Boolean);
  return [...use].sort((a, b) => (num(b.volume?.h24) ?? 0) - (num(a.volume?.h24) ?? 0))[0] || null;
}

export function normalize(pair, boost) {
  const address = pair?.baseToken?.address || boost?.tokenAddress || null;
  return {
    address,
    symbol: pair?.baseToken?.symbol || null,
    name: pair?.baseToken?.name || null,
    logo: pair?.info?.imageUrl || boost?.icon || null,
    price: num(pair?.priceUsd),
    change: num(pair?.priceChange?.h24),
    volume: num(pair?.volume?.h24),
    liquidity: num(pair?.liquidity?.usd),
    url: typeof pair?.url === 'string' && pair.url.startsWith('https://') ? pair.url : null,
  };
}

export const backoffDelay = (failures, base = 2000, cap = 60000) => Math.min(cap, base * 2 ** Math.max(0, failures - 1));

/** Own-token merge. Logo order: pump.fun image_uri, DexScreener, brand folder, letter tile (handled by the renderer). */
export function mergeOwn(ca, dexJson, pumpJson, brandLogo) {
  const pair = pickPair(dexJson?.pairs, ca) || pickPair(dexJson?.pairs);
  const n = normalize(pair, null);
  const logos = [pumpJson?.image_uri, n.logo, brandLogo].filter((u) => typeof u === 'string' && u);
  return {
    address: ca,
    symbol: n.symbol || pumpJson?.symbol || null,
    name: n.name || pumpJson?.name || null,
    logos,
    price: n.price, change: n.change, volume: n.volume, liquidity: n.liquidity, url: n.url,
    hasData: !!pair,
  };
}

/** Trending list as rendered: own token removed from rows 2-10 when present. Never touches fetch state. */
export const dedupeOwn = (list, ownAddress) => (ownAddress ? list.filter((t) => t.address !== ownAddress) : list);
