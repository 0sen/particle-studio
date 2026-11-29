const clamp01 = (v) => Math.max(0, Math.min(1, v));

export function scrollProgress(rect, viewportH) {
  if (rect.height > viewportH + 1) return clamp01(-rect.top / (rect.height - viewportH));
  const centre = rect.top + rect.height / 2;
  return clamp01((viewportH * 0.75 - centre) / (viewportH * 0.5));
}

export function bindScroll(el, onProgress) {
  const update = () => onProgress(scrollProgress(el.getBoundingClientRect(), innerHeight));
  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', update);
  update();
  return () => {
    removeEventListener('scroll', update);
    removeEventListener('resize', update);
  };
}

export function createSideController(el, onProgress, { duration = 1200 } = {}) {
  let progress = 0;
  let raf = 0;
  let drag = null;

  const set = (p) => { progress = clamp01(p); onProgress(progress); };

  function go(target) {
    cancelAnimationFrame(raf);
    const from = progress;
    const total = duration * Math.abs(target - from);
    if (total === 0) return;
    const start = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - start) / total);
      const eased = k < 0.5 ? 2 * k * k : 1 - ((-2 * k + 2) ** 2) / 2;
      set(from + (target - from) * eased);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  const onDown = (e) => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag = { x: e.clientX, from: progress, moved: false, id: e.pointerId };
    try { el.setPointerCapture(e.pointerId); } catch { /* synthetic events can't be captured */ }
  };
  const onMove = (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 5) drag.moved = true;
    if (drag.moved && el.clientWidth > 0) { cancelAnimationFrame(raf); set(drag.from - dx / el.clientWidth); }
  };
  function endDrag() {
    if (!drag) return;
    const { id, moved } = drag;
    drag = null;
    try { el.releasePointerCapture(id); } catch { /* capture may already be gone */ }
    if (moved) go(progress >= 0.5 ? 1 : 0);
  }

  el.addEventListener('pointerdown', onDown);
  addEventListener('pointermove', onMove);
  addEventListener('pointerup', endDrag);
  addEventListener('pointercancel', endDrag);

  return {
    go,
    set(p) { cancelAnimationFrame(raf); set(p); },
    get progress() { return progress; },
    dispose() {
      cancelAnimationFrame(raf);
      if (drag) {
        try { el.releasePointerCapture(drag.id); } catch { /* ignore */ }
        drag = null;
      }
      el.removeEventListener('pointerdown', onDown);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', endDrag);
      removeEventListener('pointercancel', endDrag);
    },
  };
}
