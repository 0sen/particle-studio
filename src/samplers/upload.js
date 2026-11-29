const IMAGE = ['png', 'jpg', 'jpeg', 'svg'];
const MODEL = ['glb', 'obj'];

export const LIMITS = { image: 10 * 1024 * 1024, model: 25 * 1024 * 1024 };

const UNSUPPORTED = 'Unsupported file. Use PNG, JPG or SVG (up to 10 MB), or GLB or OBJ (up to 25 MB).';

export function validateUpload({ name, size }) {
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  const kind = IMAGE.includes(ext) ? 'image' : MODEL.includes(ext) ? 'model' : null;
  if (!kind || typeof size !== 'number' || !Number.isFinite(size) || size < 0) throw new Error(UNSUPPORTED);
  if (size > LIMITS[kind]) {
    throw new Error(kind === 'image' ? 'Image is too large. The limit is 10 MB.' : '3D file is too large. The limit is 25 MB.');
  }
  return kind;
}
