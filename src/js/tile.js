// Logo tile with an ordered fallback chain, ending in a letter tile. Image failures advance to the next candidate.
const TINTS = ['--gold', '--amber', '--orange', '--sunset', '--rose', '--violet', '--moss', '--mist'];

function hash(s) { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h; }

export function letterTile(label) {
  const el = document.createElement('span');
  el.className = 'tile';
  el.style.setProperty('--c', `var(${TINTS[hash(label) % TINTS.length]})`);
  el.textContent = (String(label).trim()[0] || '?').toUpperCase();
  el.setAttribute('aria-hidden', 'true');
  return el;
}

/** candidates: ordered image URLs (null/empty skipped). The letter tile is always underneath, so there is never an empty box. */
export function tile(candidates, label, { brand = false } = {}) {
  const urls = candidates.filter((u) => typeof u === 'string' && u);
  const base = letterTile(label);
  if (!urls.length) return base;
  if (brand) { base.classList.add('logo'); base.textContent = ''; }
  let i = 0;
  const img = new Image();
  img.alt = ''; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
  img.style.cssText = 'position:absolute;inset:0;opacity:0;transition:opacity 300ms';
  base.style.position = 'relative';
  const next = () => { if (i >= urls.length) { img.remove(); return; } img.src = urls[i++]; };
  img.addEventListener('error', next);
  img.addEventListener('load', () => { if (!img.naturalWidth) return next(); img.style.opacity = '1'; if (!brand) base.style.color = 'transparent'; });
  base.append(img);
  next();
  return base;
}
