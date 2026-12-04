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

// A shape's silhouette from library/thumbs.json (a size x size bitmap packed as hex), drawn as dots.
export function shapeThumb(hex, size) {
  const canvas = document.createElement('canvas');
  const scale = 3; // canvas pixels per cell: sharp on a 2x screen at the size the tiles show it
  canvas.width = canvas.height = size * scale;
  canvas.className = 'thumb';
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#eeede8';
  for (let i = 0; i < size * size; i++) {
    if (!(parseInt(hex[i >> 2], 16) & (8 >> (i & 3)))) continue;
    ctx.beginPath();
    ctx.arc(((i % size) + 0.5) * scale, (Math.floor(i / size) + 0.5) * scale, scale * 0.42, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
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
