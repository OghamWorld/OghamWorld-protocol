// Number formatting for market cells. All pure.
export const DASH = '—';
const fin = (n) => typeof n === 'number' && Number.isFinite(n);

export function fmtPrice(n) {
  if (!fin(n)) return DASH;
  if (n === 0) return '$0';
  const a = Math.abs(n);
  if (a >= 1000) return '$' + n.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (a >= 1) return '$' + n.toFixed(2);
  if (a >= 0.01) return '$' + n.toFixed(4);
  const z = Math.floor(-Math.log10(a));            // leading zeros after the point
  return '$' + n.toFixed(Math.min(z + 4, 12)).replace(/0+$/, '');
}
export function fmtCompact(n) {
  if (!fin(n)) return DASH;
  const a = Math.abs(n);
  const u = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']].find(([v]) => a >= v);
  return '$' + (u ? (n / u[0]).toFixed(a / u[0] >= 100 ? 0 : 2).replace(/\.?0+$/, '') + u[1] : n.toFixed(0));
}
export function fmtPct(n) {
  if (!fin(n)) return DASH;
  return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
}
export const dirOf = (n) => (!fin(n) || n === 0 ? '' : n > 0 ? 'up' : 'down');
