import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { decodePts } from '../src/core/pts.js';
import { PAIRS } from '../src/library/pairs.js';

const MODELS = JSON.parse(readFileSync('library/models.json', 'utf8'));

test('manifest lists the 10 pairs and credits the model-sourced subjects', () => {
  const manifest = JSON.parse(readFileSync('library/manifest.json', 'utf8'));
  assert.equal(manifest.version, 1);
  assert.equal(manifest.count, 20000);
  assert.deepEqual(manifest.pairs, PAIRS);
  assert.deepEqual(
    manifest.credits,
    MODELS.map(({ subject, title, author, authorUrl, source, licence, licenceUrl, changes }) => ({ subject, title, author, authorUrl, source, licence, licenceUrl, changes })),
  );
  assert.deepEqual(manifest.credits.map((c) => c.subject).sort(), ['brain', 'car', 'lightbulb']);
});

test('every manifest credit carries the seven CC BY attribution fields', () => {
  const manifest = JSON.parse(readFileSync('library/manifest.json', 'utf8'));
  for (const c of manifest.credits) {
    for (const field of ['title', 'author', 'authorUrl', 'source', 'licence', 'licenceUrl', 'changes']) {
      assert.equal(typeof c[field], 'string', `${c.subject}.${field}`);
      assert.ok(c[field].length > 0, `${c.subject}.${field}`);
    }
    assert.equal(c.licence, 'CC BY 4.0', c.subject);
    assert.equal(c.licenceUrl, 'https://creativecommons.org/licenses/by/4.0/', c.subject);
    assert.equal(c.changes, 'Sampled to points; textures and colours not used.', c.subject);
    assert.match(c.authorUrl, /^https:\/\//, c.subject);
    assert.match(c.source, /^https:\/\//, c.subject);
  }
});

test('every model source file is in the repo and used by a pair', () => {
  const used = PAIRS.flatMap((p) => [p.a, p.b]);
  for (const m of MODELS) {
    assert.ok(statSync(`library/${m.file}`).size > 0, m.file);
    assert.ok(used.includes(m.subject), m.subject);
    assert.equal(m.rotate.length, 3);
  }
});

test('every subject file decodes to 20,000 points without colours', () => {
  for (const pair of PAIRS) {
    for (const name of [pair.a, pair.b]) {
      const bytes = new Uint8Array(readFileSync(`library/${name}.pts`));
      assert.equal(bytes.length, 120009, name);
      const ps = decodePts(bytes);
      assert.equal(ps.count, 20000, name);
      assert.equal(ps.colors, null, name);
    }
  }
});

// WCAG 2.x contrast ratio between two #rrggbb colours.
function contrast(a, b) {
  const lum = (hex) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test('each pair palette is a light neutral twice plus two accents, distinct and readable on near-black', () => {
  const seen = new Set();
  for (const { id, palette } of PAIRS) {
    assert.equal(palette.length, 4, id);
    const [n1, a1, n2, a2] = palette.map((c) => c.toLowerCase());
    assert.equal(n1, n2, `${id}: the neutral appears twice`);
    assert.ok(contrast(n1, '#ffffff') < 1.25, `${id}: ${n1} is a light neutral`);
    assert.ok(new Set([n1, a1, a2]).size === 3, `${id}: two accents besides the neutral`);
    for (const c of palette) assert.ok(contrast(c, '#0a0a0a') >= 4.5, `${id}: ${c} on #0a0a0a`);
    const key = [n1, a1, a2].join();
    assert.ok(!seen.has(key), `${id}: palette is distinct`);
    seen.add(key);
  }
  assert.equal(new Set(PAIRS.map((p) => [p.palette[1], p.palette[3]].sort().join())).size, PAIRS.length, 'accent pairs differ');
});

test('every procedural library file is what the sampler makes today (run npm run library if not)', async () => {
  const { sampleSubject } = await import('../src/samplers/procedural.js');
  const { encodePts } = await import('../src/core/pts.js');
  const modelled = new Set(MODELS.map((m) => m.subject));
  const procedural = [...new Set(PAIRS.flatMap((p) => [p.a, p.b]))].filter((name) => !modelled.has(name));
  assert.equal(procedural.length, 17);
  for (const name of procedural) {
    const committed = new Uint8Array(readFileSync(`library/${name}.pts`));
    assert.ok(Buffer.from(committed).equals(Buffer.from(encodePts(sampleSubject(name, 20000)))), `library/${name}.pts is stale`);
  }
});
