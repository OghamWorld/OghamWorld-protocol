import { register } from './register.js';
import { renderCa, renderSocial, renderSocialCards, initStatus, initTabs, initFaq } from './ui.js';
import { initReveal, initProgress, initParallax, initSpotlight, reduced } from './fx.js';
import { initSplit, initIntro, initTilt, initMagnet, initCursorGlow, initScrollLayers, initViewportPause, initPathDraw } from './effects.js';
import { createParticles } from './particles.js';
import { createStats } from './stats.js';
import { createMarket } from './market.js';
import { createOwnRow } from './own.js';
import { mountGame } from './game-ui.js';

const ac = new AbortController();
const { signal } = ac;

// theme-color from the token, so no colour literal lives in markup
const meta = document.querySelector('meta[name="theme-color"]');
if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue('--color-bg').trim();

document.querySelectorAll('[data-copy-root]').forEach((r) => renderCa(r, register, signal));
renderSocial(document.getElementById('social'), register);
renderSocialCards(document.getElementById('socialCards'), register);

initSplit(signal); initIntro(signal);
initProgress(signal); initParallax(signal); initSpotlight(signal); initReveal(signal);
initScrollLayers(signal); initViewportPause(signal); initPathDraw(signal);
initTilt(signal); initMagnet(signal); initCursorGlow(signal);
initTabs(document.getElementById('pathTabs').parentElement, signal);
initFaq(document.getElementById('faqList'), signal);

let particles = null;
if (!reduced()) particles = createParticles(document.getElementById('heroCanvas'), document.getElementById('hero'));

const own = createOwnRow(document.getElementById('ownSlot'), register);
const market = createMarket({
  rowsEl: document.getElementById('rows'),
  tickerEl: document.getElementById('tickerTrack'),
  noteEl: document.getElementById('marketNote'),
  footEl: document.getElementById('marketFoot'),
  setStatus: initStatus(),
  getOwnAddress: () => own.address,
});
const stats = createStats(document.getElementById('statStrip'));
market.onUpdate((items) => stats.update(items));
market.start();

let storage = null;
try { storage = localStorage; } catch { storage = null; }
const game = mountGame(document.getElementById('game'), { reducedMotion: reduced(), storage });

addEventListener('pagehide', (e) => { if (e.persisted) return; market.stop(); own.stop(); game.destroy(); particles?.destroy(); ac.abort(); }, { signal });
