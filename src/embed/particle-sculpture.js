import { createSculpture, isWebGLAvailable } from '../engine/sculpture.js';
import { bindScroll, createSideController } from '../engine/transition.js';
import { decodePts } from '../core/pts.js';
import { resolveConfig } from '../core/config.js';

const STYLES = `
  :host { display: block; position: relative; height: 100%; min-height: 320px; }
  :host(:focus-visible) { outline: 2px solid #fff; outline-offset: -4px; }
  .stage { position: sticky; top: 0; width: 100%; overflow: hidden; }
  canvas, img { width: 100%; height: 100%; display: block; }
  img { object-fit: contain; }
  .nav { position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%); display: flex; gap: 8px; }
  .nav button {
    width: 44px; height: 44px; border-radius: 50%; border: 1px solid rgba(255, 255, 255, 0.35);
    background: rgba(0, 0, 0, 0.35); color: #fff; font: 18px/1 system-ui, sans-serif; cursor: pointer;
  }
  .nav button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
  [hidden] { display: none !important; }
`;

const MARKUP = `
<div class="stage">
  <canvas></canvas>
  <img hidden alt="">
  <div class="nav" hidden>
    <button type="button" data-go="0" aria-label="Show first shape">&larr;</button>
    <button type="button" data-go="1" aria-label="Show second shape">&rarr;</button>
  </div>
</div>`;

// The styles go in as a constructed stylesheet where the browser has them: a page whose Content Security
// Policy has no 'unsafe-inline' in style-src blocks a <style> element, but not an adopted sheet. One sheet
// is shared by every element on the page. Elsewhere a <style> element is the fallback.
let sheet = null;
function applyStyles(root) {
  if ('adoptedStyleSheets' in Document.prototype && 'replaceSync' in CSSStyleSheet.prototype) {
    if (!sheet) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(STYLES);
    }
    root.adoptedStyleSheets = [sheet];
    root.innerHTML = MARKUP;
  } else {
    root.innerHTML = `<style>${STYLES}</style>${MARKUP}`;
  }
}

class ParticleSculpture extends HTMLElement {
  static observedAttributes = ['config'];

  #sculpture = null;
  #side = null;
  #envCleanup = []; // resize observers: live while connected
  #loadCleanup = []; // controllers and listeners: live while a sculpture exists
  #abort = null;
  #started = false;
  #pending = null; // progress set by the host before the sculpture exists
  #ready;
  #resolveReady;
  #readyFresh = true;
  #addedTabindex = false;

  constructor() {
    super();
    this.#newReady();
    applyStyles(this.attachShadow({ mode: 'open' }));
  }

  #newReady() {
    this.#ready = new Promise((resolve) => { this.#resolveReady = resolve; });
  }

  get ready() { return this.#ready; }
  get sculpture() { return this.#sculpture; }
  get progress() { return this.#sculpture ? this.#sculpture.progress : (this.#pending ?? 0); }
  set progress(value) {
    const p = Math.max(0, Math.min(1, Number(value) || 0));
    if (!this.#sculpture) this.#pending = p;
    else if (this.#side) this.#side.set(p);
    else this.#sculpture.setProgress(p); // in down mode this holds until the next scroll event
  }

  connectedCallback() {
    if (this.#started) return;
    this.#started = true;
    const stage = this.shadowRoot.querySelector('.stage');
    const fit = () => { stage.style.height = `${Math.min(this.clientHeight, innerHeight)}px`; };
    const observer = new ResizeObserver(fit);
    observer.observe(this);
    addEventListener('resize', fit);
    this.#envCleanup.push(() => observer.disconnect(), () => removeEventListener('resize', fit));
    fit();
    this.#load();
  }

  disconnectedCallback() {
    for (const fn of this.#envCleanup.splice(0)) fn();
    this.#teardown();
    this.#started = false;
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (!this.#started || oldValue === newValue) return;
    this.#teardown();
    this.#pending = null;
    this.#load();
  }

  // Cancels the running load, disposes whatever it built and returns the shadow DOM to its initial state.
  #teardown() {
    if (this.#abort) this.#abort.abort();
    this.#abort = null;
    for (const fn of this.#loadCleanup.splice(0)) fn();
    if (this.#sculpture) this.#sculpture.dispose();
    this.#sculpture = null;
    this.#side = null;
    if (this.#addedTabindex) this.removeAttribute('tabindex');
    this.#addedTabindex = false;
    const root = this.shadowRoot;
    root.querySelector('.stage').style.touchAction = '';
    root.querySelector('.nav').hidden = true;
    const img = root.querySelector('img');
    img.hidden = true;
    img.removeAttribute('src');
    img.alt = '';
    // a disposed sculpture force-loses its WebGL context, so the next load needs a fresh canvas
    const canvas = root.querySelector('canvas');
    const fresh = document.createElement('canvas');
    canvas.replaceWith(fresh);
    this.#resolveReady(false);
  }

  async #load() {
    if (this.#readyFresh) this.#readyFresh = false;
    else this.#newReady();
    const abort = new AbortController();
    this.#abort = abort;
    const { signal } = abort;
    const root = this.shadowRoot;
    const canvas = root.querySelector('canvas');
    const nav = root.querySelector('.nav');
    const base = new URL(this.getAttribute('config') || '', document.baseURI);
    let config = null;
    let sculpture = null;
    try {
      const response = await fetch(base, { signal });
      if (signal.aborted) return;
      if (!response.ok) throw new Error(`Failed to load config ${base}`);
      config = resolveConfig(await response.json());
      if (signal.aborted) return;
      if (config.subjects.length !== 2) throw new Error('Config needs two subjects');
      if (!isWebGLAvailable()) throw new Error('WebGL unavailable');
      const [a, b] = await Promise.all(config.subjects.map(async (path) => {
        const r = await fetch(new URL(path, base), { signal });
        if (!r.ok) throw new Error(`Failed to load ${path}`);
        const bytes = new Uint8Array(await r.arrayBuffer());
        return decodePts(bytes);
      }));
      if (signal.aborted) return;
      sculpture = createSculpture(canvas, config);
      sculpture.setSubjects(a, b);
      this.#sculpture = sculpture;
      if (config.direction === 'side') {
        const buttons = [...nav.querySelectorAll('button[data-go]')];
        const sync = (p) => { buttons[0].disabled = p <= 0; buttons[1].disabled = p >= 1; };
        const side = createSideController(canvas, (p) => { sculpture.setProgress(p); sync(p); }, { duration: config.transitionSeconds * 1000 });
        this.#side = side;
        sync(0);
        nav.hidden = false;
        root.querySelector('.stage').style.touchAction = 'pan-y';
        if (!this.hasAttribute('tabindex')) { this.setAttribute('tabindex', '0'); this.#addedTabindex = true; }
        const onClick = (e) => {
          const button = e.target.closest('button[data-go]');
          if (button) side.go(Number(button.dataset.go));
        };
        const onKey = (e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          side.go(e.key === 'ArrowLeft' ? 0 : 1);
        };
        nav.addEventListener('click', onClick);
        this.addEventListener('keydown', onKey);
        this.#loadCleanup.push(
          () => side.dispose(),
          () => nav.removeEventListener('click', onClick),
          () => this.removeEventListener('keydown', onKey),
        );
      } else {
        this.#loadCleanup.push(bindScroll(this, (p) => sculpture.setProgress(p)));
      }
      if (this.#pending !== null) {
        const p = this.#pending;
        this.#pending = null;
        this.progress = p;
      }
      this.#resolveReady(true);
    } catch (error) {
      if (signal.aborted) return;
      console.error('[particle-sculpture]', error.message);
      for (const fn of this.#loadCleanup.splice(0)) fn();
      if (sculpture) sculpture.dispose();
      this.#sculpture = null;
      this.#side = null;
      canvas.hidden = true;
      if (config && config.poster) {
        const img = root.querySelector('img');
        img.alt = config.posterAlt;
        img.src = new URL(config.poster, base).href;
        img.hidden = false;
      }
      this.#resolveReady(false);
    }
  }
}

if (!customElements.get('particle-sculpture')) {
  customElements.define('particle-sculpture', ParticleSculpture);
}
