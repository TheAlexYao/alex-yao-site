// Build-time halftone of the Aineko cat (public/img/cat-serious.jpg) as an SVG.
// It is the masthead's static picture: shown as-is without JavaScript, and
// replaced by the live canvas (src/scripts/halftone-cat.ts) once that has drawn.
// Both use the same crop and tone settings from HALFTONE.
import sharp from 'sharp';
import { HALFTONE } from './halftone-params';

// Relative to the project root (where astro build runs), not to this file:
// the build executes it from a bundled chunk.
const SOURCE = 'public/img/cat-serious.jpg';

export async function halftoneSvg(): Promise<string> {
  const { crop, cols, width } = HALFTONE;
  const rows = Math.round((cols * crop.height) / crop.width);
  const ss = 2; // supersample, then box-average down to the grid
  const W = cols * ss;
  const H = rows * ss;

  const base = sharp(SOURCE).extract(crop).greyscale().resize(W, H, { fit: 'fill' });
  const [sharpData, blurData] = await Promise.all([
    base.clone().raw().toBuffer(),
    base.clone().blur(HALFTONE.detailSigma * ss).raw().toBuffer(),
  ]);

  const g = width / cols; // grid step in output px
  const pitch = g * Math.SQRT2; // nearest-neighbour spacing on the 45deg lattice
  const height = rows * g;
  const circles: string[] = [];

  for (let y = 0; y < rows; y++) {
    for (let x = y & 1; x < cols; x += 2) {
      let L = 0;
      let B = 0;
      for (let dy = 0; dy < ss; dy++) {
        for (let dx = 0; dx < ss; dx++) {
          const i = (y * ss + dy) * W + (x * ss + dx);
          L += sharpData[i]! / 255;
          B += blurData[i]! / 255;
        }
      }
      L /= ss * ss;
      B /= ss * ss;
      const r = radiusFor(toneFor(L, B)) * pitch;
      if (r < HALFTONE.minRadius) continue;
      // Mirror horizontally so the cat looks toward the text on the left.
      const cx = width - (x + 0.5) * g;
      const cy = (y + 0.5) * g;
      circles.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(2)}"/>`);
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height.toFixed(1)}" fill="#F3EBD8"><title>Aineko cat, halftone</title>${circles.join('')}</svg>`;
}

export function toneFor(L: number, blurred: number): number {
  const { black, white, gamma, detail, floor } = HALFTONE;
  let base = (L - black) / (white - black);
  base = base <= 0 ? 0 : base >= 1 ? 1 : base;
  const t = Math.pow(base, gamma) + detail * (L - blurred);
  return t < floor ? 0 : t > 1 ? 1 : t;
}

// Dot coverage -> radius as a fraction of pitch. Round dots until they touch,
// then a slight overlap, capped so a little blue always shows through.
export function radiusFor(t: number): number {
  if (t <= 0) return 0;
  if (t <= 0.785) return Math.sqrt(t / Math.PI);
  return 0.5 + ((Math.min(1, t) - 0.785) / 0.215) * (HALFTONE.rMax - 0.5);
}
