// Register-driven chrome: contract slots, social icons and cards, status pill, tabs, FAQ.
import { register, caView, socialView } from './register.js';

// Official marks: X logo (24x24 grid) and GitHub Octicon mark-github (16x16 grid).
export const ICON_X = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>';
export const ICON_GH = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z"/></svg>';
const SOCIALS = [['x', 'X', ICON_X], ['github', 'GitHub', ICON_GH]];

export function renderSocial(nav, reg = register) {
  nav.replaceChildren(...SOCIALS.map(([kind, name, svg]) => {
    const v = socialView(reg[kind], kind);
    if (v.state === 'stated') {
      const a = document.createElement('a');
      a.href = v.href; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.setAttribute('aria-label', v.handle ? `${name} ${v.handle}` : name);
      a.innerHTML = svg; return a;
    }
    const s = document.createElement('span');          // inert: no href, no handler
    s.className = 'inert'; s.setAttribute('role', 'img'); s.setAttribute('aria-label', `${name}, not announced yet`);
    s.setAttribute('aria-disabled', 'true'); s.dataset.kind = kind; s.innerHTML = svg; return s;
  }));
}

const CARD_COPY = {
  x: ['X', 'Not announced yet. This card becomes a link once the account is written into the record.'],
  github: ['GitHub', 'Not announced yet. Source and docs appear here once a repository is written into the record.'],
};
export function renderSocialCards(box, reg = register) {
  box.replaceChildren(...SOCIALS.map(([kind, name, svg]) => {
    const v = socialView(reg[kind], kind);
    if (v.state === 'stated') {
      const a = document.createElement('a'); a.className = 'scard'; a.href = v.href; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.innerHTML = `${svg}<div><b>${name}</b><span class="s">${v.handle || 'Open the page'}</span></div>`; return a;
    }
    const d = document.createElement('div'); d.className = 'scard inert'; d.setAttribute('aria-disabled', 'true'); d.dataset.kind = kind;
    d.innerHTML = `${svg}<div><b>${name}</b><span class="s">${CARD_COPY[kind][1]}</span></div>`; return d;
  }));
}

/** One bind for every contract slot (top bar, community block, closing band). All read the same record. */
export function renderCa(root, reg = register, signal) {
  const v = caView(reg);
  const val = root.querySelector('.ca-value'), text = root.querySelector('.ca-text'), fb = root.querySelector('.ca-feedback');
  const copyBtn = root.querySelector('.copy-btn'), label = copyBtn?.querySelector('.copy-label');
  const wait = label?.textContent; const ready = root.id === 'ctaBand' ? 'Copy contract' : 'Copy address';
  root.dataset.state = v.state;
  const targets = [val, copyBtn].filter(Boolean);
  if (!fb) return;
  if (v.state !== 'stated') {
    if (text) text.textContent = v.state === 'unconfirmed' ? 'Pending a check' : 'Not announced yet';
    for (const b of targets) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }
    val?.removeAttribute('title'); if (fb) fb.textContent = '';
    return;
  }
  if (text) text.textContent = v.value;
  for (const b of targets) { b.disabled = false; b.removeAttribute('aria-disabled'); }
  val?.setAttribute('aria-label', `Contract ${v.value}. Activate to copy.`); val && (val.title = 'Tap to copy');
  if (label) label.textContent = ready;
  let t = 0, t2 = 0;
  const say = (m, warn) => {
    fb.textContent = m; fb.classList.toggle('warn', !!warn); fb.classList.remove('fade'); clearTimeout(t);
    t = setTimeout(() => { fb.classList.add('fade'); t = setTimeout(() => { fb.textContent = ''; }, 1000); }, 1400);
    if (warn && val) { val.classList.remove('shake'); void val.offsetWidth; val.classList.add('shake'); val.addEventListener('animationend', () => val.classList.remove('shake'), { once: true }); }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(v.value); say('Copied');
      if (copyBtn) { copyBtn.classList.remove('done'); void copyBtn.offsetWidth; copyBtn.classList.add('done'); label.textContent = 'Copied'; clearTimeout(t2); t2 = setTimeout(() => { label.textContent = ready; copyBtn.classList.remove('done'); }, 1800); }
    } catch {
      const r = document.createRange(); r.selectNodeContents(text);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r); say('Selected', true);
    }
  };
  for (const b of targets) b.addEventListener('click', copy, { signal });
  void wait;
}

export function initStatus() {
  const pill = document.getElementById('statusPill'), txt = document.getElementById('statusText');
  const label = { loading: 'Syncing', live: 'Live', error: 'Retrying' };
  return (s) => { pill.dataset.state = s; txt.textContent = label[s] || s; };
}

export function initTabs(root, signal) {
  const tabs = [...root.querySelectorAll('[role="tab"]')];
  const pick = (i, focus) => tabs.forEach((t, j) => {
    const on = i === j; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    if (on && focus) t.focus();
  });
  root.addEventListener('click', (e) => { const i = tabs.indexOf(e.target.closest('[role="tab"]')); if (i >= 0) pick(i); }, { signal });
  root.addEventListener('keydown', (e) => {
    const i = tabs.indexOf(document.activeElement); if (i < 0) return;
    const k = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (k === undefined) return; e.preventDefault(); pick((k + tabs.length) % tabs.length, true);
  }, { signal });
}

/** Accordion: one open at a time; height animates through grid rows (instant under reduced motion). */
export function initFaq(root, signal) {
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('.q'); if (!btn) return;
    const item = btn.closest('.qa'), open = !item.classList.contains('open');
    root.querySelectorAll('.qa.open').forEach((o) => { o.classList.remove('open'); o.querySelector('.q').setAttribute('aria-expanded', 'false'); });
    item.classList.toggle('open', open); btn.setAttribute('aria-expanded', String(open));
  }, { signal });
}
