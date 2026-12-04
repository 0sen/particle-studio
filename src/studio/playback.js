// Plays the morph back and forth: glide to the other shape, hold, glide back, and so on until stopped.
// It only knows how to read and set a progress value (0 to 1), so the studio and the demo page share it.

const HOLD_MS = 1400; // rest on each shape before turning round

// Whether the page should start playing by itself. Visitors who ask for reduced motion never get it.
// A browser under automation (tests, crawlers) does not either, so what it sees holds still;
// ?autoplay=1 turns it on there, and ?autoplay=0 turns it off for anyone.
export function shouldAutoplay({ search = location.search, reduced = false, automated = navigator.webdriver === true } = {}) {
  if (reduced) return false;
  const choice = new URLSearchParams(search).get('autoplay');
  if (choice === '1') return true;
  if (choice === '0') return false;
  return !automated;
}

// options.getProgress and options.setProgress read and move the morph. options.getDuration returns how
// long a full morph takes, in ms; shorter moves take proportionally less. options.reduced: make one glide
// and stop, never loop (with reduced motion the engine cross-fades the shapes instead of moving particles). options.onState(playing) is called whenever playing starts or stops.
export function createPlayback({ getProgress, setProgress, getDuration = () => 5000, reduced = false, onState = () => {} }) {
  let frame = 0;
  let timer = 0;
  let playing = false;

  const cancel = () => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = 0;
    timer = 0;
  };
  const setPlaying = (value) => {
    if (playing === value) return;
    playing = value;
    onState(value);
  };

  function glide(to, done = () => {}) {
    const from = getProgress();
    if (from === to) {
      setProgress(to);
      done();
      return;
    }
    const duration = getDuration() * Math.abs(to - from);
    const started = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - started) / duration);
      const eased = t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
      setProgress(from + (to - from) * eased);
      if (t < 1) {
        frame = requestAnimationFrame(step);
      } else {
        frame = 0;
        done();
      }
    };
    frame = requestAnimationFrame(step);
  }

  let legsLeft = Infinity;
  function leg() {
    glide(getProgress() < 0.5 ? 1 : 0, () => {
      legsLeft -= 1;
      if (reduced || legsLeft <= 0) setPlaying(false);
      else timer = setTimeout(leg, HOLD_MS);
    });
  }

  return {
    get playing() { return playing; },
    // legs: how many glides to make before stopping by itself (2 is there and back); endless when left out.
    play(legs = Infinity) { cancel(); legsLeft = legs; setPlaying(true); leg(); },
    stop() { cancel(); setPlaying(false); },
    toggle() { if (playing) this.stop(); else this.play(); },
    // Stops playing and moves to one position (0 is the first shape, 1 the second).
    goTo(p) { cancel(); setPlaying(false); glide(p); },
  };
}
