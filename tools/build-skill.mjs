// Fills the skill's assets from the project (the embed bundle, the library, the three.js licence) and
// writes dist/particle-sculpture-skill.zip, the skill folder ready to install.
// Run `npm run embed` first if the engine changed.
import { readFile, writeFile, readdir, mkdir, copyFile, stat } from 'node:fs/promises';
import { join, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeZip } from '../src/core/zip.js';
import { licencesText } from '../src/studio/export.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const skill = join(root, 'skill', 'particle-sculpture');
const assets = join(skill, 'assets');

// The files the skill takes from the project: [source, path under assets/].
export async function skillSources() {
  const names = (await readdir(join(root, 'library'))).filter((n) => n.endsWith('.pts') || n === 'manifest.json');
  return [
    ['dist/particle-sculpture.js', 'particle-sculpture.js'],
    ...names.sort().map((n) => [`library/${n}`, `library/${n}`]),
  ];
}

async function walk(dir) {
  const out = [];
  for (const name of (await readdir(dir)).sort()) {
    const path = join(dir, name);
    if ((await stat(path)).isDirectory()) out.push(...await walk(path));
    else out.push(path);
  }
  return out;
}

export async function buildSkill() {
  await mkdir(join(assets, 'library'), { recursive: true });
  for (const [from, to] of await skillSources()) await copyFile(join(root, from), join(assets, to));
  const licence = await readFile(join(root, 'vendor/three/LICENSE'), 'utf8');
  await writeFile(join(assets, 'LICENSES.txt'), licencesText(licence));

  const files = [];
  for (const path of await walk(skill)) {
    files.push({ name: `particle-sculpture/${relative(skill, path).replaceAll('\\', '/')}`, data: new Uint8Array(await readFile(path)) });
  }
  const zip = makeZip(files);
  await mkdir(join(root, 'dist'), { recursive: true });
  await writeFile(join(root, 'dist/particle-sculpture-skill.zip'), zip);
  return { files: files.length, bytes: zip.length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { files, bytes } = await buildSkill();
  console.log(`Skill assets updated; dist/particle-sculpture-skill.zip holds ${files} files (${bytes} bytes)`);
}
