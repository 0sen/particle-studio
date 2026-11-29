export const VERTEX = /* glsl */ `
attribute vec3 aPosA;
attribute vec3 aPosB;
attribute vec3 aColA;
attribute vec3 aColB;
attribute float aSeed;
attribute float aGlyph;
attribute float aField;

uniform float uProgress;
uniform float uTime;
uniform float uSize;
uniform float uCount;
uniform float uViewHeight;
uniform float uPixelRatio;
uniform float uSweepAxis;
uniform float uHoverMode;
uniform float uHoverRadius;
uniform float uHoverStrength;
uniform float uScatter;
uniform float uMotion;
uniform float uCrossfade;
uniform vec3 uRayOrigin;
uniform vec3 uRayDir;

varying vec2 vUv;
varying vec3 vColor;
varying float vGlyph;
varying float vSpin;
varying float vAccent;
varying float vAlpha;
varying float vPx;
varying float vBlur;

// Glyphs never draw smaller than this many CSS pixels across their quad, so an outline stays an outline.
// Outlined shapes span about 0.6 (ring) to 0.7 (triangle) of their quad, so this keeps them about 5 CSS
// pixels across.
const float MIN_QUAD_CSS_PX = 8.0;
// Depth fade: particles fade from full strength at DEPTH_NEAR (and nearer) to 20% at DEPTH_FAR.
const float DEPTH_NEAR = 0.35;
const float DEPTH_FAR = -0.6;

void main() {
  float coord = uSweepAxis < 0.5 ? (aPosA.x + 1.0) * 0.5 : (1.0 - aPosA.y) * 0.5;
  float delay = clamp(coord * 0.5 + aSeed * 0.1, 0.0, 0.6);
  float t = clamp((uProgress - delay) / 0.4, 0.0, 1.0);
  t = t * t * (3.0 - 2.0 * t);

  vec3 swirl = vec3(sin(aSeed * 91.7), sin(aSeed * 47.3 + 1.7), sin(aSeed * 23.1 + 4.2));
  vec3 pos;
  vAlpha = 1.0;
  if (uCrossfade > 0.5) {
    t = aSeed < uProgress ? 1.0 : 0.0;
    pos = mix(aPosA, aPosB, t);
    float edge = min(uProgress, 1.0 - uProgress);
    vAlpha = mix(1.0, smoothstep(0.0, 0.1, abs(uProgress - aSeed)), smoothstep(0.0, 0.05, edge));
  } else {
    pos = mix(aPosA, aPosB, t) + swirl * sin(t * 3.14159265) * 0.35;
  }

  pos *= 1.0 + uMotion * 0.015 * sin(uTime * 0.8);
  vec3 scatterV = pos + swirl * 0.2;
  pos += (scatterV / max(length(scatterV), 1e-4)) * uScatter * (0.4 + aSeed);

  vec3 toPoint = pos - uRayOrigin;
  vec3 away = toPoint - uRayDir * dot(toPoint, uRayDir);
  float dist = length(away);
  vec3 dirAway = dist > 0.0001 ? away / dist : vec3(0.0);
  float influence = (1.0 - smoothstep(0.0, uHoverRadius, dist)) * uHoverStrength * uMotion;

  float scale = 1.0;
  vSpin = aSeed * 6.2831853;
  vAccent = 0.0;
  if (uHoverMode < 0.5) {
    pos += dirAway * influence * 0.25;
  } else if (uHoverMode < 1.5) {
    // Full pull over the inner half of the radius, fading over the outer half; never past 85% of the way
    // to the ray, so particles gather around it without crossing it or collapsing onto one line.
    float pull = (1.0 - smoothstep(uHoverRadius * 0.5, uHoverRadius, dist)) * uHoverStrength * uMotion * 0.3;
    pos -= dirAway * min(pull, dist * 0.85);
  } else if (uHoverMode < 2.5) {
    // Particles near the ray orbit it: each turns about the ray by a fixed twist plus a full turn every four
    // seconds (from its own phase), both scaled by the influence, so they settle back as the hover fades.
    // Where a particle's turn wraps, the jump is a whole turn at full influence (invisible); at partial
    // influence it would show, so the particle fades out and back in around the wrap.
    float phase = fract(uTime * 0.25 + aSeed);
    float turn = influence * (1.2 + 6.2831853 * phase);
    pos += (away * cos(turn) + cross(uRayDir, away) * sin(turn)) - away;
    float wrap = smoothstep(0.0, 0.06, phase) * (1.0 - smoothstep(0.94, 1.0, phase));
    vAlpha *= mix(1.0, wrap, clamp(influence * (1.0 - influence) * 4.0, 0.0, 1.0));
  } else if (uHoverMode < 3.5) {
    float ring = 1.0 - smoothstep(0.0, 0.08, abs(dist - fract(uTime * 0.6) * uHoverRadius));
    vAccent = ring * step(dist, uHoverRadius) * uHoverStrength * uMotion;
  } else {
    scale = 1.0 + influence * 1.5;
    vSpin += influence * 6.2831853;
  }

  vBlur = 0.0;
  vec4 mv;
  float baseSize;
  if (aField > 0.5) {
    // A background glyph: it ignores the morph, the hover and the sculpture's rotation, and only drifts.
    // Those towards the lens draw large, soft and faint, as if out of focus; those far behind draw small
    // and dim. The sculpture's own depth (z = 0) is the plane in focus.
    vec3 drift = vec3(sin(uTime * 0.11 + aSeed * 40.0), cos(uTime * 0.09 + aSeed * 70.0), sin(uTime * 0.07 + aSeed * 20.0));
    mv = viewMatrix * vec4(aPosA + drift * 0.18 * uMotion, 1.0);
    float near = smoothstep(0.2, 2.4, aPosA.z);
    float far = smoothstep(0.5, 6.0, -aPosA.z);
    vBlur = near;
    vAlpha = mix(0.6, 0.25, max(near, far));
    vAccent = 0.0;
    vSpin = aSeed * 6.2831853 + uTime * 0.2 * uMotion * (aSeed - 0.5);
    scale = 1.0;
    baseSize = uSize * 1.8;
  } else {
  mv = modelViewMatrix * vec4(pos, 1.0);
  // Depth fade: the sculpture's far side draws faint and a little smaller, so in dense subjects the front
  // surface reads as separate glyphs instead of mixing with the back one into texture. depth is the
  // particle's view-space z relative to the sculpture's centre (the subject fits a unit sphere): +1 is
  // the nearest point, -1 the farthest. It follows rotation, tilt and the morph, as it is taken from the
  // particle's drawn position.
  float depth = clamp(mv.z - (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).z, -1.0, 1.0);
  float front = smoothstep(DEPTH_FAR, DEPTH_NEAR, depth);
  vAlpha *= mix(0.2, 1.0, front);
  // Half the quad's side, in view units: fewer particles draw larger, so the ink stays about the same
  // across counts, and the quad never projects to fewer than MIN_QUAD_CSS_PX CSS pixels (the depth
  // shrink applies before that floor, so far glyphs stay legible).
  // pxPerUnit turns a half side in view units into the full side in device pixels.
  baseSize = uSize * sqrt(20000.0 / max(uCount, 1.0)) * mix(0.8, 1.0, front);
  }
  float pxPerUnit = projectionMatrix[1][1] * uViewHeight / max(-mv.z, 1e-3);
  float halfSize = max(baseSize, MIN_QUAD_CSS_PX * uPixelRatio / pxPerUnit) * scale;
  mv.xy += position.xy * halfSize;
  gl_Position = projectionMatrix * mv;
  vPx = halfSize * pxPerUnit; // the quad's full side in device pixels

  vUv = uv;
  vColor = mix(aColA, aColB, t);
  vGlyph = aGlyph;
}
`;

export const FRAGMENT = /* glsl */ `
uniform vec3 uAccent;
uniform float uPixelRatio;

varying vec2 vUv;
varying vec3 vColor;
varying float vGlyph;
varying float vSpin;
varying float vAccent;
varying float vAlpha;
varying float vPx;
varying float vBlur;

float sdBox(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

float sdTriangle(vec2 p, float r) {
  const float k = 1.7320508;
  p.x = abs(p.x) - r;
  p.y = p.y + r / k;
  if (p.x + k * p.y > 0.0) p = vec2(p.x - k * p.y, -k * p.x - p.y) / 2.0;
  p.x -= clamp(p.x, -2.0 * r, 0.0);
  return -length(p) * sign(p.y);
}

float sdHexagon(vec2 p, float r) {
  const vec3 k = vec3(-0.866025404, 0.5, 0.577350269);
  p = abs(p);
  p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;
  p -= vec2(clamp(p.x, -k.z * r, k.z * r), r);
  return length(p) * sign(p.y);
}

float sdStar(vec2 p, float r, float rf) {
  const vec2 k1 = vec2(0.809016994, -0.587785252);
  const vec2 k2 = vec2(-0.809016994, -0.587785252);
  p.x = abs(p.x);
  p -= 2.0 * max(dot(k1, p), 0.0) * k1;
  p -= 2.0 * max(dot(k2, p), 0.0) * k2;
  p.x = abs(p.x);
  p.y -= r;
  vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0.0, 1.0);
  float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}

// Order matches GLYPHS in src/core/config.js.
// w: half the outline stroke, in glyph units.
float glyph(vec2 p, float g, float w) {
  if (g < 0.5) return abs(sdTriangle(p, 0.7)) - w;
  if (g < 1.5) return length(p) - 0.45;
  if (g < 2.5) return abs(length(p) - 0.6) - w;
  if (g < 3.5) return abs(sdBox(p, vec2(0.55))) - w;
  if (g < 4.5) return min(sdBox(p, vec2(0.75, 0.12)), sdBox(p, vec2(0.12, 0.75)));
  if (g < 5.5) {
    vec2 q = vec2(p.x + p.y, p.y - p.x) * 0.70710678;
    return min(sdBox(q, vec2(0.8, 0.11)), sdBox(q, vec2(0.11, 0.8)));
  }
  if (g < 6.5) return abs(sdHexagon(p, 0.6)) - w;
  if (g < 7.5) return sdStar(p, 0.8, 0.45);
  if (g < 8.5) return abs(abs(p.x) + abs(p.y) - 0.7) * 0.70710678 - w;
  return sdBox(p, vec2(0.75, 0.13));
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float c = cos(vSpin);
  float s = sin(vSpin);
  p = vec2(c * p.x - s * p.y, s * p.x + c * p.y) * 1.25;
  // The quad is 2.5 glyph units across and vPx device pixels. The stroke is 7.2% of the quad, held
  // between 1 and 1.5 CSS pixels so small glyphs keep a visible line and large ones stay light.
  float strokeCss = clamp(0.072 * vPx / uPixelRatio, 1.0, 1.5);
  float w = 0.5 * strokeCss * uPixelRatio * 2.5 / max(vPx, 1.0);
  float d = glyph(p, vGlyph, w);
  // vBlur widens the edge into a soft falloff: an out-of-focus background glyph.
  float aa = fwidth(d) + vBlur * 0.3;
  float alpha = (1.0 - smoothstep(-aa, aa, d)) * vAlpha;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(mix(vColor, uAccent, vAccent), alpha);
}
`;
