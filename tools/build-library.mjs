import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { SUBJECT_NAMES } from '../src/samplers/procedural.js';
import { PAIRS } from '../src/library/pairs.js';
import { decodePts, encodePts } from '../src/core/pts.js';
import { bake, openBaker } from './bake.mjs';

const COUNT = 20000;
const MODELS = JSON.parse(readFileSync('library/models.json', 'utf8'));
const subjects = PAIRS.flatMap((p) => [p.a, p.b]);
const missing = subjects.filter((s) => !SUBJECT_NAMES.includes(s) && !MODELS.some((m) => m.subject === s));
if (missing.length) throw new Error(`No procedural subject or model for: ${missing.join(', ')}`);

// Library subjects are geometry only, so any colours a model carries are dropped.
const geometryOnly = (bytes) => {
  const ps = decodePts(bytes);
  return ps.colors ? encodePts({ ...ps, colors: null }) : bytes;
};

mkdirSync('library', { recursive: true });
const baker = await openBaker();
try {
  for (const name of subjects) {
    const model = MODELS.find((m) => m.subject === name);
    const bytes = model
      ? geometryOnly(await bake(`library/${model.file}`, COUNT, { rotate: model.rotate, baker }))
      : await bake(`procedural:${name}`, COUNT);
    writeFileSync(`library/${name}.pts`, bytes);
    console.log(`  ${name} (${model ? model.file : 'procedural'})`);
  }
} finally {
  await baker.close();
}
// Everything CC BY 4.0 asks a credit to carry: title, author, source, licence with its link, and the changes made.
const credits = MODELS.map(({ subject, title, author, authorUrl, source, licence, licenceUrl, changes }) => (
  { subject, title, author, authorUrl, source, licence, licenceUrl, changes }
));
writeFileSync('library/manifest.json', `${JSON.stringify({ version: 1, count: COUNT, pairs: PAIRS, credits }, null, 2)}\n`);
console.log(`Baked ${subjects.length} subjects at ${COUNT} points (${MODELS.length} from models)`);
