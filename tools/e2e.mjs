// Runs `playwright test` with Playwright's ESM transform loader switched off.
// Playwright 1.49 registers that loader through node:module.register, and on
// Node 24 loading this "type": "module" project's config then hangs forever.
// The project has no TypeScript, so Node's own ESM loader is all it needs.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

// The browser tests load dist/particle-sculpture.js, so rebuild it first or a stale bundle goes unnoticed.
const esbuild = createRequire(import.meta.url).resolve('esbuild/bin/esbuild');
const build = spawnSync(process.execPath, [esbuild, 'src/embed/particle-sculpture.js', '--bundle', '--format=esm', '--minify', '--outfile=dist/particle-sculpture.js', '--log-level=warning'], { stdio: 'inherit' });
if (build.error || build.status !== 0) {
  console.error('e2e: the embed build failed (npm run embed); not running the browser tests.');
  process.exit(build.status || 1);
}

const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
const result = spawnSync(process.execPath, [cli, 'test', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, PW_DISABLE_TS_ESM: '1' },
});
if (result.error) {
  console.error(result.error);
  process.exit(1);
}
process.exit(result.status ?? 1);
