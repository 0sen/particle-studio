// Writes library/thumbs.json: a tiny front-view silhouette of every library shape, for the studio's
// preset tiles. Each is a SIZE x SIZE bitmap, row by row from the top, packed as hex (4 cells a digit).
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { decodePts } from '../src/core/pts.js';

export const SIZE = 24;
const MIN_POINTS = 3; // points a cell needs before it counts as filled, so stray points leave no speckle

// The silhouette of a point set seen from the front, fitted to the bitmap with its proportions kept.
export function thumbnail(positions, size = SIZE) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    minX = Math.min(minX, positions[i]); maxX = Math.max(maxX, positions[i]);
    minY = Math.min(minY, positions[i + 1]); maxY = Math.max(maxY, positions[i + 1]);
  }
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const counts = new Uint16Array(size * size);
  for (let i = 0; i < positions.length; i += 3) {
    const col = Math.min(size - 1, Math.floor(((positions[i] - midX) / span + 0.5) * size));
    const row = Math.min(size - 1, Math.floor((0.5 - (positions[i + 1] - midY) / span) * size));
    counts[row * size + col]++;
  }
  let hex = '';
  for (let i = 0; i < counts.length; i += 4) {
    let digit = 0;
    for (let k = 0; k < 4; k++) if (counts[i + k] >= MIN_POINTS) digit |= 8 >> k;
    hex += digit.toString(16);
  }
  return hex;
}

export async function buildThumbs(libraryUrl = new URL('../library/', import.meta.url)) {
  const subjects = {};
  const files = (await readdir(libraryUrl)).filter((name) => name.endsWith('.pts')).sort();
  for (const file of files) {
    const ps = decodePts(new Uint8Array(await readFile(new URL(file, libraryUrl))));
    subjects[file.slice(0, -4)] = thumbnail(ps.positions);
  }
  return { size: SIZE, subjects };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === (await import('node:path')).resolve(process.argv[1])) {
  const thumbs = await buildThumbs();
  await writeFile(new URL('../library/thumbs.json', import.meta.url), `${JSON.stringify(thumbs, null, 1)}\n`);
  console.log(`Wrote library/thumbs.json (${Object.keys(thumbs.subjects).length} shapes)`);
}
