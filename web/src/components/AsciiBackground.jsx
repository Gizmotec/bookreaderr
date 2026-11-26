import { useEffect, useRef } from 'react';

// Flowing "silk" ASCII waves for the sign-in and setup pages.
// Our own take on the Ascii Waves look: a full grid of characters whose brightness
// forms big, soft wave folds. Bright folds use "@ # %", dark gaps use ". : -".
//
// How: each cell gets a phase = a slanted band across the screen + a slow sideways
// wobble down the screen (the twist) + smooth noise (the warp). The brightness is a
// sine of that phase, shaped by the tension. The mouse adds a soft ripple.
//
// Speed: glyphs are drawn once into an atlas and copied with drawImage. It runs at
// 20 fps, stops when the tab is hidden, and draws one still frame if the user
// prefers reduced motion.

const DEFAULTS = {
  characters: ' .:-+*=%@#',
  elementSize: 16, // grid cell height in px
  noiseScale: 1.0, // zoom of the pattern. Higher = more, smaller folds
  speed: 0.3, // slow on purpose
  intensity: 1.0, // how much the noise bends the folds
  waveTension: 0.5, // higher = thinner, sharper bright folds
  waveTwist: 0.1, // how much the folds lean and curl
  interactionIntensity: 1.0,
  cursor: true,
};
const FPS = 20;

function buildAtlas(chars, size, dpr) {
  const w = Math.ceil(size * 0.78 * dpr);
  const h = Math.ceil(size * dpr);
  const c = document.createElement('canvas');
  c.width = w * chars.length;
  c.height = h;
  const g = c.getContext('2d');
  g.font = `500 ${Math.round(size * 0.78 * dpr)}px "Geist Mono", ui-monospace, monospace`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const n = chars.length - 1;
  for (let i = 1; i <= n; i++) {
    const k = i / n;
    // Grey ramp that ends in a light, slightly green white on the top character.
    const grey = Math.round(58 + k * 150);
    g.fillStyle = i === n ? 'rgb(170,235,195)' : `rgb(${grey},${grey},${grey})`;
    g.fillText(chars[i], i * w + w / 2, h / 2);
  }
  return { canvas: c, w, h };
}

// Smooth value noise (no dependencies).
const P = new Uint8Array(512);
{
  const p = Array.from({ length: 256 }, (_, i) => i);
  let s = 4242;
  for (let i = 255; i > 0; i--) {
    s = (s * 16807) % 2147483647;
    const j = s % (i + 1);
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
}
const fade = (t) => t * t * (3 - 2 * t);
function vnoise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const X = xi & 255;
  const Y = yi & 255;
  const a = P[P[X] + Y] / 255;
  const b = P[P[X + 1] + Y] / 255;
  const c = P[P[X] + Y + 1] / 255;
  const d = P[P[X + 1] + Y + 1] / 255;
  const u = fade(xf);
  const v = fade(yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y) => vnoise(x, y) * 0.65 + vnoise(x * 2.1 + 17, y * 2.1 - 9) * 0.35;

export default function AsciiBackground({ className = '', ...props }) {
  const ref = useRef(null);
  const o = { ...DEFAULTS, ...props };
  const key = JSON.stringify(o);

  useEffect(() => {
    const opt = JSON.parse(key);
    const chars = opt.characters;
    const S = opt.elementSize;
    const canvas = ref.current;
    const ctx = canvas.getContext('2d', { alpha: false });
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let dpr = 1;
    let atlas = null;
    let cols = 0;
    let rows = 0;
    let cw = S * 0.78;
    let W = 1;
    let raf = 0;
    let last = 0;
    const start = performance.now();
    const mouse = { x: -1e4, y: -1e4, tx: -1e4, ty: -1e4, on: 0, ton: 0 };

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const { width, height } = canvas.getBoundingClientRect();
      W = width;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      atlas = buildAtlas(chars, S, dpr);
      cw = atlas.w / dpr;
      cols = Math.ceil(width / cw) + 1;
      rows = Math.ceil(height / S) + 1;
      draw(performance.now(), true);
    };

    function draw(now, force) {
      if (!force && now - last < 1000 / FPS) return;
      last = now;
      const t = (reduce ? 25 : (now - start) / 1000) * opt.speed;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (!atlas) return;

      mouse.x += (mouse.tx - mouse.x) * 0.06;
      mouse.y += (mouse.ty - mouse.y) * 0.06;
      mouse.on += (mouse.ton - mouse.on) * 0.05;

      const n = chars.length - 1;
      const aw = atlas.w;
      const ah = atlas.h;
      // Pattern units: about 700 px per unit at noiseScale 1, so a big screen shows a few folds.
      const unit = 700 / opt.noiseScale;
      const sharp = 0.6 + opt.waveTension * 1.6;
      const twist = opt.waveTwist;
      const r2 = 180 * 180;

      for (let y = 0; y < rows; y++) {
        const py = y * S;
        const Y = py / unit;
        for (let x = 0; x < cols; x++) {
          const px = x * cw;
          const X = px / unit;
          // Smooth warp field that slowly drifts.
          const w = fbm(X * 1.6 + t * 0.12, Y * 1.6 - t * 0.08);
          // Slanted bands + a slow sideways wobble down the screen (twist) + warp.
          let phase = X * 9.5 + Y * (1.2 + twist * 6) + Math.sin(Y * 3.2 + X * 1.4 + t * 0.6) * (0.9 + twist * 4) + w * opt.intensity * 5.5 - t * 0.9;
          if (opt.cursor && mouse.on > 0.01) {
            const dx = px - mouse.x;
            const dy = py - mouse.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < r2 * 4) phase += Math.exp(-d2 / r2) * Math.sin(Math.sqrt(d2) * 0.035 - t * 8) * 1.4 * opt.interactionIntensity * mouse.on;
          }
          let b = 0.5 + 0.5 * Math.sin(phase);
          b = Math.pow(b, sharp);
          // A second, slower fold layer adds depth.
          b = b * 0.82 + 0.18 * (0.5 + 0.5 * Math.sin(phase * 0.5 + w * 3 + t * 0.3));
          b = 0.13 + b * 0.87; // dark gaps still show faint . : - like the reference
          const i = Math.min(n, Math.floor(b * (n + 0.999)));
          if (i === 0) continue;
          ctx.drawImage(atlas.canvas, i * aw, 0, aw, ah, Math.round(px * dpr), Math.round(py * dpr), aw, ah);
        }
      }
    }

    const loop = (now) => {
      draw(now);
      raf = requestAnimationFrame(loop);
    };
    const onMove = (e) => {
      const r = canvas.getBoundingClientRect();
      mouse.tx = e.clientX - r.left;
      mouse.ty = e.clientY - r.top;
      mouse.ton = 1;
      if (mouse.x < -999) {
        mouse.x = mouse.tx;
        mouse.y = mouse.ty;
      }
    };
    const onLeave = () => (mouse.ton = 0);
    const onVis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !reduce) raf = requestAnimationFrame(loop);
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    document.fonts?.ready.then(resize);
    resize();
    if (!reduce) {
      raf = requestAnimationFrame(loop);
      window.addEventListener('pointermove', onMove, { passive: true });
      document.addEventListener('pointerleave', onLeave);
      document.addEventListener('visibilitychange', onVis);
    }
    void W;
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [key]);

  return <canvas ref={ref} aria-hidden="true" className={`pointer-events-none fixed inset-0 h-full w-full ${className}`} />;
}
