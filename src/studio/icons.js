// Small inline SVG previews of the glyph shapes and palettes, for the studio's buttons.
// Presentation only: the shapes follow the glyph() distance functions in src/engine/shaders.js.
const NS = 'http://www.w3.org/2000/svg';

const SHAPES = {
  triangle: '<path d="M12 4.5 20 18.5H4z" class="o"/>',
  dot: '<circle cx="12" cy="12" r="5" class="f"/>',
  ring: '<circle cx="12" cy="12" r="6.5" class="o"/>',
  square: '<rect x="5.5" y="5.5" width="13" height="13" class="o"/>',
  plus: '<path d="M12 4v16M4 12h16" class="s"/>',
  cross: '<path d="M6 6l12 12M18 6 6 18" class="s"/>',
  hexagon: '<path d="M12 4.5 18.5 8.25v7.5L12 19.5 5.5 15.75v-7.5z" class="o"/>',
  star: '<path d="M12 3.5l2.4 5.3 5.6.6-4.2 3.8 1.2 5.6L12 16l-5 2.8 1.2-5.6L4 9.4l5.6-.6z" class="f"/>',
  diamond: '<path d="M12 4l8 8-8 8-8-8z" class="o"/>',
  dash: '<path d="M4.5 12h15" class="s"/>',
};

export function glyphIcon(name) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('class', 'glyph-icon');
  svg.innerHTML = SHAPES[name] || SHAPES.dot;
  return svg;
}

export function paletteStrip(colours) {
  const strip = document.createElement('span');
  strip.className = 'strip';
  strip.setAttribute('aria-hidden', 'true');
  for (const colour of colours) {
    const chip = document.createElement('span');
    chip.style.background = colour;
    strip.append(chip);
  }
  return strip;
}
