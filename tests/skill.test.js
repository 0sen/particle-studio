import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { skillSources } from '../tools/build-skill.mjs';
import { resolveConfig } from '../src/core/config.js';

const skill = new URL('../skill/particle-sculpture/', import.meta.url);
const root = new URL('../', import.meta.url);
const read = async (url) => (await readFile(url, 'utf8')).replace(/\r\n/g, '\n');

test('the skill names itself and says when to use it', async () => {
  const front = (await read(new URL('SKILL.md', skill))).match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(front, 'frontmatter');
  assert.match(front[1], /^name: particle-sculpture$/m);
  const description = front[1].match(/^description: (.+)$/m)[1];
  assert.ok(description.length > 100 && description.length <= 1024);
});

test('the skill assets are the project files (run "npm run skill" after changing them)', async () => {
  const sources = await skillSources();
  assert.equal(sources.filter(([, to]) => to.endsWith('.pts')).length, 20);
  for (const [from, to] of sources) {
    const [a, b] = await Promise.all([readFile(new URL(from, root)), readFile(new URL(`assets/${to}`, skill))]);
    assert.ok(a.equals(b), `${to} differs from ${from}`);
  }
});

test('the example config is valid and its subjects are in the skill', async () => {
  const raw = JSON.parse(await read(new URL('assets/sculpture.json', skill)));
  const config = resolveConfig(raw);
  for (const key of ['direction', 'palette', 'background', 'glyphs', 'fieldCount']) assert.deepEqual(config[key], raw[key], key);
  assert.equal(raw.subjects.length, 2);
  for (const subject of raw.subjects) await readFile(new URL(`assets/${subject}`, skill));
});

test('the shapes the skill lists are the shapes it ships', async () => {
  const text = await read(new URL('SKILL.md', skill));
  const listed = text.match(/The 20 library shapes: (.+?)\. Any two/)[1].match(/`(\w+)`/g).map((s) => s.slice(1, -1)).sort();
  const shipped = (await skillSources()).map(([, to]) => to).filter((to) => to.endsWith('.pts')).map((to) => to.slice('library/'.length, -4)).sort();
  assert.deepEqual(listed, shipped);
});
