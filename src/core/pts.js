import { makePointSet } from './pointset.js';

const MAGIC = [0x50, 0x54, 0x53, 0x31]; // "PTS1"
const HEADER = 9;

export function encodePts(ps) {
  const n = ps.count;
  const hasColors = !!ps.colors;
  const bytes = new Uint8Array(HEADER + n * 6 + (hasColors ? n * 3 : 0));
  const dv = new DataView(bytes.buffer);
  bytes.set(MAGIC, 0);
  dv.setUint32(4, n, true);
  dv.setUint8(8, hasColors ? 1 : 0);
  for (let i = 0; i < n * 3; i++) {
    const v = Math.max(-1, Math.min(1, ps.positions[i]));
    dv.setInt16(HEADER + i * 2, Math.round(v * 32767), true);
  }
  if (hasColors) bytes.set(ps.colors, HEADER + n * 6);
  return bytes;
}

export function decodePts(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (MAGIC.some((m, i) => i < bytes.length && bytes[i] !== m)) {
    throw new Error('Not a PTS1 file');
  }
  if (bytes.length < HEADER) throw new Error('Truncated PTS1 file');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = dv.getUint32(4, true);
  const hasColors = (dv.getUint8(8) & 1) === 1;
  if (bytes.length < HEADER + n * 6 + (hasColors ? n * 3 : 0)) throw new Error('Truncated PTS1 file');
  const positions = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) positions[i] = dv.getInt16(HEADER + i * 2, true) / 32767;
  const colors = hasColors ? bytes.slice(HEADER + n * 6, HEADER + n * 9) : null;
  return makePointSet(positions, colors);
}
