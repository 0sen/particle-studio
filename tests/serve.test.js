import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../tools/serve.mjs';

const PORT = 4199;
const ROOT_NAME = basename(resolve(fileURLToPath(new URL('..', import.meta.url))));

function get(path) {
  return new Promise((ok, fail) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path, method: 'GET', agent: false }, (res) => {
      res.resume();
      res.on('end', () => ok(res.statusCode));
    });
    req.on('error', fail);
    req.end();
  });
}

test('serve: normal files, malformed URLs and traversal', async () => {
  const server = await startServer(PORT);
  try {
    assert.equal(await get('/package.json'), 200);
    assert.equal(await get('/%E0%A4%A'), 400);
    assert.equal(await get('/package.json'), 200);
    assert.notEqual(await get('/..%2f..%2fwhatever'), 200);
    assert.notEqual(await get(`/..%2f${ROOT_NAME}-evil%2fpackage.json`), 200);
    assert.equal(await get(`/..%2f${ROOT_NAME}-evil%2fpackage.json`), 403);
  } finally {
    await new Promise((ok) => server.close(ok));
  }
});

test('serve: listens on the loopback interface only', async () => {
  const server = await startServer(PORT);
  try {
    assert.equal(server.address().address, '127.0.0.1');
  } finally {
    await new Promise((ok) => server.close(ok));
  }
});

test('serve: refuses any path with a segment that starts with a dot', async () => {
  const server = await startServer(PORT);
  try {
    for (const path of ['/.git/HEAD', '/.gitignore', '/.superpowers/sdd/x.md', '/e2e/.hidden', '/%2egit/HEAD', '/library/%2E%2E%2F.git/HEAD', '/.claude/settings.json']) {
      assert.equal(await get(path), 404, path);
    }
    assert.equal(await get('/index.html'), 200);
    assert.equal(await get('/vendor/three/LICENSE'), 200);
  } finally {
    await new Promise((ok) => server.close(ok));
  }
});
