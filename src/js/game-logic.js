// Rune echo: game logic only. No DOM, no globals. Time comes from an injected scheduler so it can be paused,
// torn down, and exercised by the gate with a fake clock.
//
// phases: idle -> showing -> input -> (showing | over)
// Score = rounds cleared; starts at 0. Nothing is persisted or invented.

export const PADS = 4;

export function createEcho({
  random = Math.random,
  timers = { set: (f, ms) => setTimeout(f, ms), clear: (id) => clearTimeout(id) },
  turnBased = false,
  onEvent = () => {},
} = {}) {
  let phase = 'idle', seq = [], pos = 0, score = 0, best = 0, pending = null, paused = false, destroyed = false, lit = -1;
  const live = new Set();

  const emit = (type, extra = {}) => { if (!destroyed) onEvent({ type, phase, score, best, round: seq.length, pos, ...extra }); };
  const after = (ms, fn) => { const id = timers.set(() => { live.delete(id); fn(); }, ms); live.add(id); return id; };
  const clearAll = () => { for (const id of live) timers.clear(id); live.clear(); };
  const stepMs = () => Math.max(260, 620 - seq.length * 22);   // damped: speeds up, never below 260ms

  function startRound() {
    seq.push(Math.floor(random() * PADS) % PADS);
    pos = 0; phase = 'showing';
    emit('round', { sequence: turnBased ? [...seq] : undefined });
    if (turnBased) return;                       // static fallback: the player presses ready, no timed playback
    playback(0);
  }

  function playback(i) {
    if (destroyed) return;
    if (i >= seq.length) { phase = 'input'; pos = 0; lit = -1; pending = null; emit('input'); return; }
    pending = { kind: 'playback', i };
    after(i === 0 ? 500 : 140, () => {
      lit = seq[i]; emit('flash', { pad: lit, on: true });
      after(stepMs(), () => { emit('flash', { pad: lit, on: false }); lit = -1; playback(i + 1); });
    });
  }

  const api = {
    start() {
      if (destroyed) return;
      clearAll(); seq = []; score = 0; pos = 0; paused = false; pending = null;
      emit('reset');
      startRound();
    },
    ready() {                                    // turn-based only: hide the shown sequence and take input
      if (destroyed || !turnBased || phase !== 'showing') return;
      phase = 'input'; pos = 0; emit('input');
    },
    press(pad) {
      if (destroyed || paused || phase !== 'input' || !(pad >= 0 && pad < PADS)) return false;
      if (pad !== seq[pos]) {
        phase = 'over'; best = Math.max(best, score); emit('over', { pad, expected: seq[pos] }); return false;
      }
      pos += 1; emit('hit', { pad });
      if (pos === seq.length) {
        score += 1; best = Math.max(best, score); phase = 'showing'; emit('clear');
        pending = { kind: 'next' };
        after(700, () => { if (!destroyed) startRound(); });
      }
      return true;
    },
    pause() {
      if (destroyed || paused || phase === 'idle' || phase === 'over') return;
      paused = true; clearAll();
      if (lit >= 0) { emit('flash', { pad: lit, on: false }); lit = -1; }
      emit('paused');
    },
    resume() {
      if (destroyed || !paused) return;
      paused = false; emit('resumed');
      if (pending?.kind === 'next') after(400, startRound);
      else if (pending?.kind === 'playback' && phase === 'showing' && !turnBased) playback(0);   // replay the round from the top
    },
    destroy() { if (destroyed) return; clearAll(); destroyed = true; pending = null; },
    get state() { return { phase, score, best, round: seq.length, pos, paused, destroyed, timers: live.size, sequence: [...seq] }; },
  };
  return api;
}
