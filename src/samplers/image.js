import { makePointSet, normalise } from '../core/pointset.js';
import { OVERSAMPLE, evenOrder, takePoints } from '../core/spacing.js';

export function pickImagePoints({ data, width, height }, count, rng = Math.random) {
  let translucent = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 250) translucent++;
  }
  const transparent = translucent > width * height * 0.005;
  const corners = [0, width - 1, (height - 1) * width, height * width - 1];
  const bg = [0, 1, 2].map((k) => corners.reduce((s, c) => s + data[c * 4 + k], 0) / 4);

  const candidates = [];
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    if (transparent) {
      if (data[o + 3] > 25) candidates.push(i);
    } else if (Math.hypot(data[o] - bg[0], data[o + 1] - bg[1], data[o + 2] - bg[2]) > 48) {
      candidates.push(i);
    }
  }
  if (!candidates.length) throw new Error('No shape found in this image.');

  const scale = 2 / Math.max(width, height);
  // Candidates are picked at random from the shape's pixels; the evenly spaced ones are kept.
  const total = count * OVERSAMPLE;
  const positions = new Float32Array(total * 3);
  const colors = new Uint8Array(total * 3);
  for (let n = 0; n < total; n++) {
    const i = candidates[Math.floor(rng() * candidates.length)];
    const o = i * 4;
    const x = (i % width) + rng();
    const y = Math.floor(i / width) + rng();
    const lum = (0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2]) / 255;
    positions[n * 3] = (x - width / 2) * scale;
    positions[n * 3 + 1] = (height / 2 - y) * scale;
    positions[n * 3 + 2] = (lum - 0.5) * 0.3;
    colors[n * 3] = data[o];
    colors[n * 3 + 1] = data[o + 1];
    colors[n * 3 + 2] = data[o + 2];
  }
  const even = takePoints(evenOrder(positions, count), positions, colors);
  return normalise(makePointSet(even.positions, even.colors));
}

// Browser only. Works for PNG, JPG and SVG.
export async function sampleImageFile(file, count) {
  const unreadable = () => new Error('This image could not be read.');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      throw unreadable();
    }
    const w0 = img.naturalWidth || 512;
    const h0 = img.naturalHeight || 512;
    const k = 512 / Math.max(w0, h0);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w0 * k));
    canvas.height = Math.max(1, Math.round(h0 * k));
    let imageData;
    try {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw unreadable();
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    } catch {
      throw unreadable();
    }
    return pickImagePoints(imageData, count);
  } finally {
    URL.revokeObjectURL(url);
  }
}
