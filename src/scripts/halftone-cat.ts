// Live halftone cat for the homepage masthead.
// Samples public/img/cat-serious.jpg into cream dots on a canvas at the
// screen's pixel density. Dots part gently around the pointer and spring back.
// The static SVG under the canvas stays visible until the first frame is drawn,
// so the masthead is never blank (no JavaScript, slow image, or an error).
import { HALFTONE } from '../lib/halftone-params';

const CREAM = '#F3EBD8';
const PUSH_RADIUS = 46; // CSS px
const PUSH = 9; // max push in CSS px
const OMEGA = 14; // spring stiffness
const ZETA = 0.75; // spring damping ratio

function toneFor(L: number, blurred: number): number {
  const { black, white, gamma, detail, floor } = HALFTONE;
  let base = (L - black) / (white - black);
  base = base <= 0 ? 0 : base >= 1 ? 1 : base;
  const t = Math.pow(base, gamma) + detail * (L - blurred);
  return t < floor ? 0 : t > 1 ? 1 : t;
}

function radiusFor(t: number): number {
  if (t <= 0) return 0;
  if (t <= 0.785) return Math.sqrt(t / Math.PI);
  return 0.5 + ((Math.min(1, t) - 0.785) / 0.215) * (HALFTONE.rMax - 0.5);
}

function luminance(img: HTMLImageElement, W: number, H: number): Float32Array {
  const work = document.createElement('canvas');
  work.width = W;
  work.height = H;
  const ctx = work.getContext('2d', { willReadFrequently: true })!;
  const { crop } = HALFTONE;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, crop.left, crop.top, crop.width, crop.height, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data;
  const L = new Float32Array(W * H);
  for (let i = 0, j = 0; i < L.length; i++, j += 4) {
    L[i] = (0.2126 * d[j]! + 0.7152 * d[j + 1]! + 0.0722 * d[j + 2]!) / 255;
  }
  return L;
}

// Separable box blur, run twice (close to a gaussian of the same spread).
function blur(src: Float32Array, W: number, H: number, sigma: number): Float32Array {
  const R = Math.max(1, Math.round(sigma));
  const span = 2 * R + 1;
  let a = Float32Array.from(src);
  let b = new Float32Array(src.length);
  const pass = (from: Float32Array, to: Float32Array, lines: number, len: number, stride: number, step: number) => {
    for (let line = 0; line < lines; line++) {
      const base = line * stride;
      let acc = 0;
      for (let k = -R; k <= R; k++) acc += from[base + Math.min(len - 1, Math.max(0, k)) * step]!;
      for (let i = 0; i < len; i++) {
        to[base + i * step] = acc / span;
        acc += from[base + Math.min(len - 1, i + R + 1) * step]! - from[base + Math.max(0, i - R) * step]!;
      }
    }
  };
  for (let it = 0; it < 2; it++) {
    pass(a, b, H, W, W, 1);
    pass(b, a, W, H, 1, W);
  }
  return a;
}

function start(root: HTMLElement) {
  const canvas = root.querySelector('canvas');
  const src = root.dataset.src;
  if (!canvas || !src) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const img = new Image();
  img.decoding = 'async';

  // Dot state: home position, offset, velocity, radius (CSS px).
  let n = 0;
  let hx = new Float32Array(0), hy = new Float32Array(0);
  let ox = new Float32Array(0), oy = new Float32Array(0);
  let vx = new Float32Array(0), vy = new Float32Array(0);
  let rad = new Float32Array(0);
  let cssW = 0, cssH = 0, dpr = 1;
  const ptr = { x: -1e4, y: -1e4, active: false };
  let raf = 0, last = 0;

  function build() {
    const box = root.getBoundingClientRect();
    if (!box.width) return;
    const { cols, crop } = HALFTONE;
    const rows = Math.round((cols * crop.height) / crop.width);
    cssW = box.width;
    const g = cssW / cols;
    cssH = rows * g;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas!.width = Math.round(cssW * dpr);
    canvas!.height = Math.round(cssH * dpr);
    canvas!.style.height = `${cssH}px`;

    const ss = 2, W = cols * ss, H = rows * ss;
    const sharpL = luminance(img, W, H);
    const blurL = blur(sharpL, W, H, HALFTONE.detailSigma * ss);
    const pitch = g * Math.SQRT2;
    const minR = (HALFTONE.minRadius * cssW) / HALFTONE.width;

    const xs: number[] = [], ys: number[] = [], rs: number[] = [];
    for (let y = 0; y < rows; y++) {
      for (let x = y & 1; x < cols; x += 2) {
        let L = 0, B = 0;
        for (let dy = 0; dy < ss; dy++) for (let dx = 0; dx < ss; dx++) {
          const i = (y * ss + dy) * W + (x * ss + dx);
          L += sharpL[i]!;
          B += blurL[i]!;
        }
        const r = radiusFor(toneFor(L / (ss * ss), B / (ss * ss))) * pitch;
        if (r < minR) continue;
        xs.push(cssW - (x + 0.5) * g); // mirrored, like the SVG
        ys.push((y + 0.5) * g);
        rs.push(r);
      }
    }
    n = xs.length;
    hx = Float32Array.from(xs); hy = Float32Array.from(ys); rad = Float32Array.from(rs);
    ox = new Float32Array(n); oy = new Float32Array(n);
    vx = new Float32Array(n); vy = new Float32Array(n);
    draw();
    root.classList.add('is-live');
  }

  function draw() {
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx!.clearRect(0, 0, cssW, cssH);
    ctx!.fillStyle = CREAM;
    ctx!.beginPath();
    for (let j = 0; j < n; j++) {
      const x = hx[j]! + ox[j]!, y = hy[j]! + oy[j]!;
      ctx!.moveTo(x + rad[j]!, y);
      ctx!.arc(x, y, rad[j]!, 0, Math.PI * 2);
    }
    ctx!.fill();
  }

  function step(t: number) {
    if (reduced.matches) {
      raf = 0;
      ox.fill(0); oy.fill(0); vx.fill(0); vy.fill(0);
      draw();
      return;
    }
    const dt = Math.min(0.033, (t - last) / 1000 || 0.016);
    last = t;
    let moving = false;
    const k = OMEGA * OMEGA, c = 2 * ZETA * OMEGA;
    for (let j = 0; j < n; j++) {
      let gx = 0, gy = 0;
      const homeX = hx[j]!, homeY = hy[j]!;
      if (ptr.active) {
        const dx = homeX - ptr.x, dy = homeY - ptr.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < PUSH_RADIUS * PUSH_RADIUS) {
          const d = Math.sqrt(d2) || 1;
          const f = 1 - d / PUSH_RADIUS;
          const push = PUSH * f * f;
          gx = (dx / d) * push;
          gy = (dy / d) * push;
        }
      }
      let px = ox[j]!, py = oy[j]!, sx = vx[j]!, sy = vy[j]!;
      sx += (k * (gx - px) - c * sx) * dt;
      sy += (k * (gy - py) - c * sy) * dt;
      px += sx * dt;
      py += sy * dt;
      ox[j] = px; oy[j] = py; vx[j] = sx; vy[j] = sy;
      if (Math.abs(sx) > 0.02 || Math.abs(sy) > 0.02 || Math.abs(px - gx) > 0.05 || Math.abs(py - gy) > 0.05) moving = true;
    }
    draw();
    raf = moving ? requestAnimationFrame(step) : 0;
  }

  function wake() {
    if (reduced.matches || raf) return;
    last = performance.now();
    raf = requestAnimationFrame(step);
  }

  reduced.addEventListener('change', () => {
    if (reduced.matches) {
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      ptr.active = false;
      ox.fill(0); oy.fill(0); vx.fill(0); vy.fill(0);
      draw();
    }
  });

  root.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const box = canvas.getBoundingClientRect();
    ptr.x = e.clientX - box.left;
    ptr.y = e.clientY - box.top;
    ptr.active = true;
    wake();
  });
  root.addEventListener('pointerleave', () => {
    ptr.active = false;
    wake();
  });

  let resizeTimer = 0;
  new ResizeObserver(() => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => img.complete && img.naturalWidth && build(), 120);
  }).observe(root);

  img.onload = build;
  img.src = src;
}

document.querySelectorAll<HTMLElement>('[data-halftone-cat]').forEach(start);
