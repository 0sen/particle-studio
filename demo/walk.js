// Plays a walk along several stops: glide to the next stop, rest there, go on; at the last stop rest
// longer, run back to the first, and start again. It only reads and sets a position (0 to stops - 1).
export { shouldAutoplay } from '../src/studio/playback.js';

const STEP_MS = 3200; // one stop to the next
const REST_MS = 1300; // at each stop
const END_REST_MS = 2600; // at the last stop, before going back
const RETURN_MS = 1800; // the whole way back

export function createPlaybackClock({ stops, getPosition, setPosition, reduced = false, onState = () => {} }) {
  const last = stops - 1;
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

  function glide(to, duration, done = () => {}) {
    const from = getPosition();
    if (reduced || from === to || duration <= 0) {
      setPosition(to);
      done();
      return;
    }
    const started = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - started) / duration);
      const eased = t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
      setPosition(from + (to - from) * eased);
      if (t < 1) {
        frame = requestAnimationFrame(step);
      } else {
        frame = 0;
        done();
      }
    };
    frame = requestAnimationFrame(step);
  }

  function leg() {
    const at = getPosition();
    if (at >= last) {
      timer = setTimeout(() => glide(0, RETURN_MS, () => { timer = setTimeout(leg, REST_MS); }), END_REST_MS);
      return;
    }
    const to = Math.min(last, Math.floor(at + 1e-6) + 1);
    glide(to, STEP_MS * (to - at), () => { timer = setTimeout(leg, REST_MS); });
  }

  return {
    get playing() { return playing; },
    // With reduced motion there is no walk to play: Play moves one stop on and stops.
    play() {
      cancel();
      if (reduced) {
        const at = Math.round(getPosition());
        setPosition(at >= last ? 0 : at + 1);
        return;
      }
      setPlaying(true);
      if (getPosition() >= last) glide(0, RETURN_MS, () => { timer = setTimeout(leg, REST_MS); });
      else leg();
    },
    stop() { cancel(); setPlaying(false); },
    toggle() { if (playing) this.stop(); else this.play(); },
    // Stops playing and goes to one stop.
    goTo(stop) {
      cancel();
      setPlaying(false);
      glide(stop, Math.min(STEP_MS, 900 * Math.abs(stop - getPosition()) + 500));
    },
  };
}
