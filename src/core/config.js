export const GLYPHS = ['triangle', 'dot', 'ring', 'square', 'plus', 'cross', 'hexagon', 'star', 'diamond', 'dash'];
export const HOVER_MODES = ['repel', 'magnet', 'swirl', 'ripple', 'spin'];

export const DEFAULTS = Object.freeze({
  subjects: [],
  count: 20000,
  glyphs: ['triangle'],
  glyphSize: 0.014,
  palette: ['#f4f1ea', '#ff7a59', '#f4f1ea', '#3ddbd9'],
  background: '#0b0b0c',
  useSubjectColors: false,
  colorGrouping: 0.7, // 0: every particle picks its own palette colour; 1: neighbours share one, in bands
  colorScale: 1.6, // how fine the bands are (higher is finer)
  fieldCount: 0, // extra glyphs drifting at several depths behind and in front of the sculpture
  direction: 'down',
  transitionSeconds: 5, // how long a full morph takes when it plays by itself (arrow buttons, Play)
  hover: { mode: 'repel', radius: 0.35 },
  idleRotation: true,
  poster: null,
  posterAlt: '',
});

const HEX = /^#[0-9a-f]{6}$/i;
const clamp = (v, lo, hi, fallback) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback);

export function resolveConfig(input = {}) {
  const hover = input.hover || {};
  const glyphs = Array.isArray(input.glyphs) ? input.glyphs.filter((g) => GLYPHS.includes(g)) : [];
  const palette = Array.isArray(input.palette) ? input.palette.filter((c) => HEX.test(c)).slice(0, 4) : [];
  return {
    subjects: Array.isArray(input.subjects) ? input.subjects.slice(0, 2) : [],
    count: Math.round(clamp(input.count, 1000, 60000, DEFAULTS.count)),
    glyphs: glyphs.length ? glyphs : [...DEFAULTS.glyphs],
    glyphSize: clamp(input.glyphSize, 0.004, 0.05, DEFAULTS.glyphSize),
    palette: palette.length ? palette : [...DEFAULTS.palette],
    background: HEX.test(input.background) ? input.background : DEFAULTS.background,
    useSubjectColors: input.useSubjectColors === true,
    colorGrouping: clamp(input.colorGrouping, 0, 1, DEFAULTS.colorGrouping),
    colorScale: clamp(input.colorScale, 0.4, 6, DEFAULTS.colorScale),
    fieldCount: Math.round(clamp(input.fieldCount, 0, 2000, DEFAULTS.fieldCount)),
    direction: input.direction === 'side' ? 'side' : 'down',
    transitionSeconds: clamp(input.transitionSeconds, 2, 10, DEFAULTS.transitionSeconds),
    hover: {
      mode: HOVER_MODES.includes(hover.mode) ? hover.mode : DEFAULTS.hover.mode,
      radius: clamp(hover.radius, 0.05, 1, DEFAULTS.hover.radius),
    },
    idleRotation: input.idleRotation !== false,
    poster: typeof input.poster === 'string' ? input.poster : null,
    posterAlt: typeof input.posterAlt === 'string' ? input.posterAlt : '',
  };
}

export function effectiveCount(count, { mobile }) {
  return mobile ? Math.min(count, 8000) : count;
}

export function effectiveFieldCount(fieldCount, { mobile }) {
  return mobile ? Math.min(fieldCount, 300) : fieldCount;
}
