// Rune echo: DOM binding. All listeners hang off one AbortController; destroy() aborts it and the logic timers.
import { createEcho, PADS } from './game-logic.js';

const TINT = ['--gold-hi', '--gold', '--amber', '--orange'];
const LABEL = ['One', 'Two', 'Three', 'Four'];

export function mountGame(root, { reducedMotion = false, storage = null } = {}) {
  const ac = new AbortController();
  const { signal } = ac;
  const turnBased = !!reducedMotion;
  let bestSaved = 0;
  try { bestSaved = Math.max(0, parseInt(storage?.getItem('ogham.echo.best') || '0', 10) || 0); } catch { bestSaved = 0; }

  root.innerHTML = `
    <div class="window-head"><span class="window-title">Echo ritual</span><span class="window-note">${turnBased ? 'Turn-based mode' : 'Keys 1 to 4'}</span></div>
    <div class="game-hud">
      <div class="stat"><b data-s="score">0</b><span>Cleared</span></div>
      <div class="stat"><b data-s="best">0</b><span>Best</span></div>
      <div class="stat"><b data-s="round">0</b><span>Bars</span></div>
      <div class="track" aria-hidden="true"><i data-s="bar"></i></div>
    </div>
    <div class="game-body">
      <p class="game-msg" data-s="msg" role="status" aria-live="polite">Press start. Watch the bars, then repeat them.</p>
      <div class="seq" data-s="seq" hidden></div>
      <div class="stage" tabindex="0" role="group" aria-label="Four gold bars. Press keys 1 to 4 or tap a bar.">
        ${Array.from({ length: PADS }, (_, i) => `<button class="pad" type="button" data-pad="${i}" style="--p:var(${TINT[i]})" aria-label="Bar ${LABEL[i]}" disabled><span>${LABEL[i]}</span><kbd>${i + 1}</kbd></button>`).join('')}
      </div>
      <div class="game-actions">
        <button class="btn" type="button" data-s="start">Start</button>
        <button class="btn quiet" type="button" data-s="ready" hidden>Hide and repeat</button>
      </div>
      <p class="game-hint">${turnBased ? 'Motion is off. Study the order, press the button to hide it, then enter it from memory.' : 'The game pauses when you leave the tab.'}</p>
    </div>`;

  const $ = (k) => root.querySelector(`[data-s="${k}"]`);
  const pads = [...root.querySelectorAll('.pad')];
  const setPads = (on) => pads.forEach((p) => { p.disabled = !on; });
  const hud = (s) => { $('score').textContent = String(s.score); $('best').textContent = String(Math.max(s.best, bestSaved)); $('round').textContent = String(s.round); };
  const bar = (s) => { $('bar').style.width = s.round ? `${Math.round((s.pos / s.round) * 100)}%` : '0%'; };
  const msg = (t) => { $('msg').textContent = t; };

  const game = createEcho({
    turnBased,
    onEvent(e) {
      const st = { score: e.score, best: e.best, round: e.round, pos: e.pos };
      switch (e.type) {
        case 'reset': hud(st); bar(st); pads.forEach((p) => p.classList.remove('lit', 'wrong')); $('seq').hidden = true; break;
        case 'round':
          hud(st); bar(st); setPads(false); $('start').textContent = 'Restart';
          if (turnBased) {
            $('seq').hidden = false; $('ready').hidden = false;
            $('seq').innerHTML = e.sequence.map((p) => `<b style="--p:var(${TINT[p]})">${p + 1}</b>`).join('');
            msg('Study this order.');
          } else msg('Watch closely.');
          break;
        case 'flash': pads[e.pad]?.classList.toggle('lit', e.on); break;
        case 'input': $('seq').hidden = true; $('ready').hidden = true; setPads(true); bar(st); msg('Your turn.'); break;
        case 'hit': bar(st); break;
        case 'clear': hud(st); setPads(false); msg('Cleared. One more bar is coming.'); break;
        case 'over':
          setPads(false); pads[e.pad]?.classList.add('wrong'); hud(st); $('ready').hidden = true; $('seq').hidden = true;
          if (e.best > bestSaved) { bestSaved = e.best; try { storage?.setItem('ogham.echo.best', String(e.best)); } catch { /* storage unavailable */ } hud(st); }
          msg(`Broken. The next bar was ${e.expected + 1}. Start again when ready.`);
          break;
        case 'paused': setPads(false); msg('Paused while the tab is hidden.'); break;
        case 'resumed': msg('Back. Watch closely.'); break;
      }
    },
  });

  root.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b || !root.contains(b)) return;
    if (b.dataset.s === 'start') game.start();
    else if (b.dataset.s === 'ready') game.ready();
    else if (b.dataset.pad !== undefined) game.press(Number(b.dataset.pad));
  }, { signal });

  root.addEventListener('keydown', (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const n = ['1', '2', '3', '4'].indexOf(ev.key);
    if (n >= 0 && !ev.target.closest('[data-s="start"],[data-s="ready"]')) { ev.preventDefault(); if (game.press(n) !== undefined) { /* handled */ } }
  }, { signal });

  const vis = () => (document.hidden ? game.pause() : game.resume());
  document.addEventListener('visibilitychange', vis, { signal });
  addEventListener('pagehide', () => game.pause(), { signal });

  hud(game.state);
  return {
    game,
    destroy() { ac.abort(); game.destroy(); root.replaceChildren(); },
  };
}
