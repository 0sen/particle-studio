import test from 'node:test';
import assert from 'node:assert/strict';
import { scrollProgress } from '../src/engine/transition.js';

test('tall element acts as a scroll track', () => {
  assert.equal(scrollProgress({ top: 200, height: 2000 }, 1000), 0);
  assert.equal(scrollProgress({ top: 0, height: 2000 }, 1000), 0);
  assert.equal(scrollProgress({ top: -500, height: 2000 }, 1000), 0.5);
  assert.equal(scrollProgress({ top: -1000, height: 2000 }, 1000), 1);
  assert.equal(scrollProgress({ top: -1500, height: 2000 }, 1000), 1);
});

test('short element progresses as its centre crosses the middle half of the viewport', () => {
  assert.equal(scrollProgress({ top: 900, height: 400 }, 1000), 0);
  assert.equal(scrollProgress({ top: 550, height: 400 }, 1000), 0);
  assert.equal(scrollProgress({ top: 300, height: 400 }, 1000), 0.5);
  assert.equal(scrollProgress({ top: 50, height: 400 }, 1000), 1);
  assert.equal(scrollProgress({ top: -300, height: 400 }, 1000), 1);
});

import { createSideController } from '../src/engine/transition.js';

function setupFakes() {
  const saved = {};
  const names = ['addEventListener', 'removeEventListener', 'requestAnimationFrame', 'cancelAnimationFrame'];
  for (const n of names) saved[n] = Object.getOwnPropertyDescriptor(globalThis, n);
  const makeTarget = () => {
    const map = new Map();
    return {
      map,
      add(type, fn) { if (!map.has(type)) map.set(type, new Set()); map.get(type).add(fn); },
      remove(type, fn) { map.get(type)?.delete(fn); },
      fire(type, e) { for (const fn of [...(map.get(type) || [])]) fn(e); },
      count() { let n = 0; for (const s of map.values()) n += s.size; return n; },
    };
  };
  const win = makeTarget();
  const elT = makeTarget();
  const captures = [];
  const el = {
    clientWidth: 400,
    addEventListener: (t, f) => elT.add(t, f),
    removeEventListener: (t, f) => elT.remove(t, f),
    setPointerCapture: (id) => captures.push(['set', id]),
    releasePointerCapture: (id) => captures.push(['release', id]),
  };
  let queue = [];
  let id = 0;
  const define = (n, value) => Object.defineProperty(globalThis, n, { value, configurable: true, writable: true });
  define('addEventListener', (t, f) => win.add(t, f));
  define('removeEventListener', (t, f) => win.remove(t, f));
  define('requestAnimationFrame', (cb) => { queue.push([++id, cb]); return id; });
  define('cancelAnimationFrame', (rid) => { queue = queue.filter(([i]) => i !== rid); });
  let t = 0;
  return {
    el, win, elT, captures,
    // Run animation frames until none remain (timestamps advance 16ms each)
    flush() {
      for (let i = 0; i < 1000 && queue.length; i++) {
        const [[, cb]] = queue.splice(0, 1);
        t += 16;
        cb(t + 1e6);
      }
    },
    restore() {
      for (const n of names) {
        if (saved[n]) Object.defineProperty(globalThis, n, saved[n]);
        else delete globalThis[n];
      }
    },
  };
}

const ptr = (extra = {}) => ({ isPrimary: true, pointerType: 'mouse', button: 0, pointerId: 1, clientX: 300, ...extra });

function withSide(fn) {
  const f = setupFakes();
  const origNow = performance.now;
  // keep performance.now in step with the fake frame timestamps
  performance.now = () => 1e6;
  const seen = [];
  const ctl = createSideController(f.el, (p) => seen.push(p), { duration: 100 });
  try { fn(f, ctl, seen); } finally { ctl.dispose(); performance.now = origNow; f.restore(); }
}

test('side controller: drag left by half the width then pointerup settles at 1', () => {
  withSide((f, ctl) => {
    f.elT.fire('pointerdown', ptr({ clientX: 300 }));
    f.win.fire('pointermove', ptr({ clientX: 100 }));
    assert.ok(Math.abs(ctl.progress - 0.5) < 1e-9);
    f.win.fire('pointerup', ptr({ clientX: 100 }));
    f.flush();
    assert.equal(ctl.progress, 1);
  });
});

test('side controller: pointercancel after a drag settles at an end, never a fraction', () => {
  withSide((f, ctl) => {
    f.elT.fire('pointerdown', ptr({ clientX: 300 }));
    f.win.fire('pointermove', ptr({ clientX: 240 }));
    assert.ok(ctl.progress > 0 && ctl.progress < 0.5);
    f.win.fire('pointercancel', ptr());
    f.elT.fire('pointercancel', ptr());
    f.flush();
    assert.ok(ctl.progress === 0 || ctl.progress === 1, `progress ${ctl.progress}`);
  });
});

test('side controller: non-primary pointers and right mouse button do not start a drag', () => {
  withSide((f, ctl) => {
    f.elT.fire('pointerdown', ptr({ isPrimary: false }));
    f.win.fire('pointermove', ptr({ clientX: 100 }));
    assert.equal(ctl.progress, 0);
    f.win.fire('pointerup', ptr());
    f.elT.fire('pointerdown', ptr({ button: 2 }));
    f.win.fire('pointermove', ptr({ clientX: 100 }));
    assert.equal(ctl.progress, 0);
  });
});

test('side controller: dispose removes every listener', () => {
  const f = setupFakes();
  const ctl = createSideController(f.el, () => {});
  assert.ok(f.elT.count() + f.win.count() > 0);
  ctl.dispose();
  assert.equal(f.elT.count(), 0);
  assert.equal(f.win.count(), 0);
  f.restore();
});

test('side controller: set() cancels a running animation, clamps, and becomes the new start point', () => {
  withSide((f, ctl, seen) => {
    ctl.go(1);
    ctl.set(0.25);
    f.flush();
    assert.equal(ctl.progress, 0.25, 'animation was cancelled');
    assert.equal(seen.at(-1), 0.25);
    ctl.set(7);
    assert.equal(ctl.progress, 1);
    ctl.set(-3);
    assert.equal(ctl.progress, 0);
    ctl.set(0.9);
    ctl.go(0);
    f.flush();
    assert.ok(seen.some((p) => p < 0.9 && p > 0), 'go() animated from the set value');
    assert.equal(ctl.progress, 0);
  });
});
