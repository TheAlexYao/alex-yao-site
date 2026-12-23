// Shared by the build-time SVG (halftone.ts) and the live canvas (scripts/halftone-cat.ts).
export const HALFTONE = {
  // Region of the 1024 x 1024 source photo that holds the cat.
  crop: { left: 170, top: 40, width: 840, height: 724 },
  cols: 84, // grid columns (dots sit on every other cell, a 45deg lattice)
  width: 300, // SVG width in CSS px
  black: 0.06,
  white: 0.96,
  gamma: 1.35,
  detail: 1.8, // high-pass boost so eyes, nose and whiskers read
  detailSigma: 1.2,
  floor: 0.04,
  rMax: 0.62,
  minRadius: 0.18,
} as const;
