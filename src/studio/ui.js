// Presentation helpers for the studio page: slider readouts, the phone bottom sheet and
// keeping a new error message in view. No studio state lives here; it only reads the DOM.
const $ = (selector) => document.querySelector(selector);

const FORMAT = {
  count: (v) => Number(v).toLocaleString('en'),
  size: (v) => Number(v).toFixed(3),
  progress: (v) => `${Math.round(Number(v) * 100)}%`,
  radius: (v) => Number(v).toFixed(2),
  tenth: (v) => Number(v).toFixed(1),
  seconds: (v) => `${Number(v).toFixed(1)} s`,
};

// Readouts and the filled part of each range track.
function paintRange(input) {
  const min = Number(input.min) || 0;
  const max = Number(input.max) || 1;
  const fill = ((Number(input.value) - min) / (max - min)) * 100;
  input.style.setProperty('--fill', `${Math.max(0, Math.min(100, fill))}%`);
  const out = document.querySelector(`output[for="${input.id}"]`);
  if (out) out.textContent = FORMAT[out.dataset.readout](input.value);
}

const ranges = [...document.querySelectorAll('.panel input[type="range"]')];
for (const input of ranges) {
  paintRange(input);
  input.addEventListener('input', () => paintRange(input));
  input.addEventListener('change', () => paintRange(input));
}
// The studio sets slider values from code when it starts; catch up once it has settled.
requestAnimationFrame(() => ranges.forEach(paintRange));

// Phone bottom sheet: a peek height by default, taller on request. The sheet never overlays
// the preview; the preview shrinks to the space above it.
const studio = $('#studio');
const toggle = $('#sheet-toggle');
toggle.addEventListener('click', () => {
  const open = toggle.getAttribute('aria-expanded') !== 'true';
  toggle.setAttribute('aria-expanded', String(open));
  studio.dataset.sheet = open ? 'open' : 'peek';
});

// A new error message scrolls into view inside the panel, so it is seen even when the
// panel was scrolled elsewhere (for example on a phone with the sheet at peek height).
const error = $('#error');
new MutationObserver(() => {
  if (!error.textContent) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  error.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
}).observe(error, { childList: true, characterData: true, subtree: true });
