import type { TextRegion } from './types';

export interface PixelRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CleanedRegionInfo {
  rect: PixelRect;
  bgColorHex: string;
  bgRgb: [number, number, number];
  bgLuminance: number;
  isComplex: boolean;
  /** True when the region was snapped to an enclosed pixel speech bubble / narration box contour */
  snapped?: boolean;
}

export function box2dToPixelRect(
  box: [number, number, number, number],
  imgW: number,
  imgH: number
): PixelRect {
  const [ymin, xmin, ymax, xmax] = box;
  const x = Math.max(0, Math.min(imgW - 1, Math.floor((xmin / 1000) * imgW)));
  const y = Math.max(0, Math.min(imgH - 1, Math.floor((ymin / 1000) * imgH)));
  const x2 = Math.max(x + 1, Math.min(imgW, Math.ceil((xmax / 1000) * imgW)));
  const y2 = Math.max(y + 1, Math.min(imgH, Math.ceil((ymax / 1000) * imgH)));
  return { x, y, w: x2 - x, h: y2 - y };
}

export function parseHexRgb(hex: string): [number, number, number] | null {
  const m = hex.trim().match(/^#([0-9a-f]{6})$/i);
  if (!m) return null;
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function relativeLuminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(rgb1: [number, number, number], rgb2: [number, number, number]): number {
  const l1 = relativeLuminance(rgb1);
  const l2 = relativeLuminance(rgb2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function colorDist(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/**
 * Samples pixels inside a sub-rectangle of `patch` to estimate dominant bubble background RGB & variance.
 */
function sampleRegionBackground(
  patch: ImageData,
  regionType: TextRegion['regionType'],
  hintBgRgb: [number, number, number] | null,
  hintTextRgb: [number, number, number],
  subRect?: PixelRect
): { bgRgb: [number, number, number]; stdDev: number } {
  const { width: w, height: h, data } = patch;
  const rx0 = subRect ? Math.max(0, subRect.x) : 0;
  const ry0 = subRect ? Math.max(0, subRect.y) : 0;
  const rw = subRect ? Math.min(w - rx0, subRect.w) : w;
  const rh = subRect ? Math.min(h - ry0, subRect.h) : h;

  const samples: Array<[number, number, number]> = [];

  const pushIfClean = (px: number, py: number) => {
    const idx = (py * w + px) * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    if (hintBgRgb) {
      const dText = colorDist(r, g, b, hintTextRgb[0], hintTextRgb[1], hintTextRgb[2]);
      const dBg = colorDist(r, g, b, hintBgRgb[0], hintBgRgb[1], hintBgRgb[2]);
      if (dText < 52 && dBg > 55) return;
    }
    samples.push([r, g, b]);
  };

  if (regionType === 'speech_bubble' || regionType === 'narration_box') {
    const cx = rx0 + rw / 2;
    const cy = ry0 + rh / 2;
    const radX = Math.max(4, rw * 0.42);
    const radY = Math.max(4, rh * 0.42);
    const stepX = Math.max(2, Math.floor(rw / 24));
    const stepY = Math.max(2, Math.floor(rh / 24));

    for (let y = ry0 + 2; y < ry0 + rh - 2; y += stepY) {
      for (let x = rx0 + 2; x < rx0 + rw - 2; x += stepX) {
        if (regionType === 'speech_bubble') {
          const dx = (x - cx) / radX;
          const dy = (y - cy) / radY;
          if (dx * dx + dy * dy > 0.92) continue;
        }
        pushIfClean(x, y);
      }
    }
  } else {
    const stepX = Math.max(1, Math.floor(w / 48));
    const stepY = Math.max(1, Math.floor(h / 48));
    for (let x = 0; x < w; x += stepX) {
      pushIfClean(x, 0);
      pushIfClean(x, Math.min(h - 1, 2));
      pushIfClean(x, h - 1);
      pushIfClean(x, Math.max(0, h - 3));
    }
    for (let y = 0; y < h; y += stepY) {
      pushIfClean(0, y);
      pushIfClean(Math.min(w - 1, 2), y);
      pushIfClean(w - 1, y);
      pushIfClean(Math.max(0, w - 3), y);
    }
  }

  if (samples.length === 0) {
    return { bgRgb: hintBgRgb ?? [255, 255, 255], stdDev: 0 };
  }

  const buckets = new Map<string, { count: number; sumR: number; sumG: number; sumB: number }>();
  for (const [r, g, b] of samples) {
    const key = `${r >> 4}_${g >> 4}_${b >> 4}`;
    const entry = buckets.get(key) ?? { count: 0, sumR: 0, sumG: 0, sumB: 0 };
    entry.count++;
    entry.sumR += r;
    entry.sumG += g;
    entry.sumB += b;
    buckets.set(key, entry);
  }

  let best = { count: 0, sumR: 0, sumG: 0, sumB: 0 };
  for (const b of buckets.values()) {
    if (b.count > best.count) best = b;
  }

  const modeRgb: [number, number, number] = [
    Math.round(best.sumR / best.count),
    Math.round(best.sumG / best.count),
    Math.round(best.sumB / best.count),
  ];

  let bgRgb = modeRgb;
  if (hintBgRgb) {
    const modeShare = best.count / samples.length;
    const distToHint = colorDist(
      modeRgb[0],
      modeRgb[1],
      modeRgb[2],
      hintBgRgb[0],
      hintBgRgb[1],
      hintBgRgb[2]
    );
    if (modeShare < 0.35 && distToHint > 65) {
      bgRgb = hintBgRgb;
    }
  }

  let sqSum = 0;
  for (const [r, g, b] of samples) {
    const d = colorDist(r, g, b, bgRgb[0], bgRgb[1], bgRgb[2]);
    sqSum += d * d;
  }
  const stdDev = Math.sqrt(sqSum / samples.length);

  return { bgRgb, stdDev };
}

/**
 * Pixel-Level Speech Bubble Contour Auto-Snapper:
 * Given a rough AI bounding box inside a drawn speech bubble or narration box,
 * performs two fast BFS passes to locate the EXACT enclosed bubble interior:
 *   Pass 1: Flood-fill connected bubble-background pixels starting from inner core seeds.
 *   Pass 2: Flood-fill exterior + drawn border wall starting from the outer search perimeter.
 * Everything trapped inside (not reached by Pass 2) is the exact bubble interior + ALL ink glyphs!
 * Erases 100% of interior ink while keeping 100% of the artist's bubble outline intact, and
 * returns the exact tail-trimmed centered PixelRect so translated Chinese aligns dead-center!
 */
export function trySnapAndEraseClosedBubble(
  patch: ImageData,
  localAiRect: PixelRect,
  bgRgb: [number, number, number],
  patchOffsetX: number,
  patchOffsetY: number
): PixelRect | null {
  const { width: w, height: h, data } = patch;
  const total = w * h;
  if (w < 16 || h < 16 || total > 900_000) return null;

  const bgTol = 38;
  const isBg = new Uint8Array(total);
  for (let p = 0; p < total; p++) {
    const o = p * 4;
    if (colorDist(data[o], data[o + 1], data[o + 2], bgRgb[0], bgRgb[1], bgRgb[2]) <= bgTol) {
      isBg[p] = 1;
    }
  }

  // Pass 1: Flood-fill connected bubble interior background from seeds inside the AI rect core
  const visitedBg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let qHead = 0;
  let qTail = 0;

  const seedX0 = Math.max(1, Math.floor(localAiRect.x + localAiRect.w * 0.16));
  const seedX1 = Math.min(w - 2, Math.ceil(localAiRect.x + localAiRect.w * 0.84));
  const seedY0 = Math.max(1, Math.floor(localAiRect.y + localAiRect.h * 0.16));
  const seedY1 = Math.min(h - 2, Math.ceil(localAiRect.y + localAiRect.h * 0.84));

  for (let y = seedY0; y <= seedY1; y += 2) {
    const row = y * w;
    for (let x = seedX0; x <= seedX1; x += 2) {
      const p = row + x;
      if (isBg[p] && !visitedBg[p]) {
        visitedBg[p] = 1;
        queue[qTail++] = p;
      }
    }
  }

  if (qTail < 12) return null;

  let perimeterHits = 0;
  while (qHead < qTail) {
    const p = queue[qHead++];
    const x = p % w;
    const y = (p - x) / w;

    if (x === 0 || x === w - 1 || y === 0 || y === h - 1) {
      perimeterHits++;
    }
    if (x > 0) {
      const np = p - 1;
      if (isBg[np] && !visitedBg[np]) {
        visitedBg[np] = 1;
        queue[qTail++] = np;
      }
    }
    if (x < w - 1) {
      const np = p + 1;
      if (isBg[np] && !visitedBg[np]) {
        visitedBg[np] = 1;
        queue[qTail++] = np;
      }
    }
    if (y > 0) {
      const np = p - w;
      if (isBg[np] && !visitedBg[np]) {
        visitedBg[np] = 1;
        queue[qTail++] = np;
      }
    }
    if (y < h - 1) {
      const np = p + w;
      if (isBg[np] && !visitedBg[np]) {
        visitedBg[np] = 1;
        queue[qTail++] = np;
      }
    }
  }

  // Reject open/borderless bubbles that leaked out to the search window edge
  const perimeterLen = 2 * (w + h);
  if (perimeterHits > Math.max(8, perimeterLen * 0.035)) {
    return null;
  }

  // Pass 2: Flood-fill exterior + drawn border wall from outer search rim through !visitedBg pixels
  const exterior = new Uint8Array(total);
  qHead = 0;
  qTail = 0;

  const seedExt = (x: number, y: number) => {
    const p = y * w + x;
    if (!visitedBg[p] && !exterior[p]) {
      exterior[p] = 1;
      queue[qTail++] = p;
    }
  };
  for (let x = 0; x < w; x++) {
    seedExt(x, 0);
    seedExt(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    seedExt(0, y);
    seedExt(w - 1, y);
  }

  while (qHead < qTail) {
    const p = queue[qHead++];
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) {
      const np = p - 1;
      if (!visitedBg[np] && !exterior[np]) {
        exterior[np] = 1;
        queue[qTail++] = np;
      }
    }
    if (x < w - 1) {
      const np = p + 1;
      if (!visitedBg[np] && !exterior[np]) {
        exterior[np] = 1;
        queue[qTail++] = np;
      }
    }
    if (y > 0) {
      const np = p - w;
      if (!visitedBg[np] && !exterior[np]) {
        exterior[np] = 1;
        queue[qTail++] = np;
      }
    }
    if (y < h - 1) {
      const np = p + w;
      if (!visitedBg[np] && !exterior[np]) {
        exterior[np] = 1;
        queue[qTail++] = np;
      }
    }
  }

  // Measure the enclosed bubble interior (every pixel with exterior[p] === 0)
  // Build row/col histograms so narrow speech tails are cleanly ignored when computing main body bounds!
  const rowCounts = new Int32Array(h);
  const colCounts = new Int32Array(w);
  let insideArea = 0;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (exterior[row + x] === 0) {
        rowCounts[y]++;
        colCounts[x]++;
        insideArea++;
      }
    }
  }

  const aiArea = localAiRect.w * localAiRect.h;
  if (insideArea < aiArea * 0.35 || insideArea > aiArea * 2.9) {
    return null;
  }

  let maxRowW = 0;
  let maxColH = 0;
  for (let y = 0; y < h; y++) if (rowCounts[y] > maxRowW) maxRowW = rowCounts[y];
  for (let x = 0; x < w; x++) if (colCounts[x] > maxColH) maxColH = colCounts[x];

  // Exclude thin protruding speech tails (< 28% of peak bubble width/height) from the text layout box
  const rowThresh = Math.max(4, Math.floor(maxRowW * 0.28));
  const colThresh = Math.max(4, Math.floor(maxColH * 0.28));

  let bodyMinY = h;
  let bodyMaxY = 0;
  for (let y = 0; y < h; y++) {
    if (rowCounts[y] >= rowThresh) {
      if (y < bodyMinY) bodyMinY = y;
      if (y > bodyMaxY) bodyMaxY = y;
    }
  }

  let bodyMinX = w;
  let bodyMaxX = 0;
  for (let x = 0; x < w; x++) {
    if (colCounts[x] >= colThresh) {
      if (x < bodyMinX) bodyMinX = x;
      if (x > bodyMaxX) bodyMaxX = x;
    }
  }

  const bodyW = bodyMaxX - bodyMinX + 1;
  const bodyH = bodyMaxY - bodyMinY + 1;

  // Sanity guard: snapped body must be reasonable relative to the AI box
  if (
    bodyW < localAiRect.w * 0.5 ||
    bodyH < localAiRect.h * 0.5 ||
    bodyW > localAiRect.w * 1.85 ||
    bodyH > localAiRect.h * 1.85
  ) {
    return null;
  }

  // Erase ALL interior pixels cleanly with bgRgb (preserving 100% of exterior & bubble border!)
  for (let p = 0; p < total; p++) {
    if (exterior[p] === 0) {
      const o = p * 4;
      data[o] = bgRgb[0];
      data[o + 1] = bgRgb[1];
      data[o + 2] = bgRgb[2];
    }
  }

  return {
    x: patchOffsetX + bodyMinX,
    y: patchOffsetY + bodyMinY,
    w: bodyW,
    h: bodyH,
  };
}

/**
 * Fallback erasure for borderless / open bubbles using perimeter BFS protection + ellipse mask.
 */
function eraseUniformBubblePatch(
  patch: ImageData,
  bgRgb: [number, number, number],
  regionType: TextRegion['regionType'],
  padPx: number
): void {
  const { width: w, height: h, data } = patch;
  const total = w * h;

  const protectedMask = new Uint8Array(total);
  const queue = new Int32Array(total);
  let qHead = 0;
  let qTail = 0;

  const borderDiffThreshold = 34;
  const isNonBg = (idxPix: number) => {
    const o = idxPix * 4;
    return colorDist(data[o], data[o + 1], data[o + 2], bgRgb[0], bgRgb[1], bgRgb[2]) > borderDiffThreshold;
  };

  const enqueueIfBorderConnected = (x: number, y: number) => {
    const p = y * w + x;
    if (protectedMask[p]) return;
    if (isNonBg(p)) {
      protectedMask[p] = 1;
      queue[qTail++] = p;
    }
  };

  for (let x = 0; x < w; x++) {
    enqueueIfBorderConnected(x, 0);
    enqueueIfBorderConnected(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    enqueueIfBorderConnected(0, y);
    enqueueIfBorderConnected(w - 1, y);
  }

  const cx = w / 2;
  const cy = h / 2;
  const coreRx = Math.max(4, (w - padPx * 2) * 0.45);
  const coreRy = Math.max(4, (h - padPx * 2) * 0.45);

  while (qHead < qTail) {
    const p = queue[qHead++];
    const px = p % w;
    const py = (p - px) / w;

    const nx = (px - cx) / coreRx;
    const ny = (py - cy) / coreRy;
    if (nx * nx + ny * ny < 0.78) continue;

    if (px > 0) {
      const np = p - 1;
      if (!protectedMask[np] && isNonBg(np)) {
        protectedMask[np] = 1;
        queue[qTail++] = np;
      }
    }
    if (px < w - 1) {
      const np = p + 1;
      if (!protectedMask[np] && isNonBg(np)) {
        protectedMask[np] = 1;
        queue[qTail++] = np;
      }
    }
    if (py > 0) {
      const np = p - w;
      if (!protectedMask[np] && isNonBg(np)) {
        protectedMask[np] = 1;
        queue[qTail++] = np;
      }
    }
    if (py < h - 1) {
      const np = p + w;
      if (!protectedMask[np] && isNonBg(np)) {
        protectedMask[np] = 1;
        queue[qTail++] = np;
      }
    }
  }

  const innerRx = Math.max(2, w / 2 - 2);
  const innerRy = Math.max(2, h / 2 - 2);
  const useEllipse = regionType === 'speech_bubble';

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (protectedMask[p]) continue;

      let alpha = 0;
      if (useEllipse) {
        const dx = (x - cx) / innerRx;
        const dy = (y - cy) / innerRy;
        const dist = Math.hypot(dx, dy);
        if (dist <= 0.96) {
          alpha = 1;
        } else if (dist < 1.04) {
          alpha = (1.04 - dist) / 0.08;
        }
      } else {
        const margin = Math.max(1, padPx * 0.45);
        const distEdge = Math.min(x - margin, w - 1 - margin - x, y - margin, h - 1 - margin - y);
        if (distEdge >= 1.5) {
          alpha = 1;
        } else if (distEdge > -0.5) {
          alpha = (distEdge + 0.5) / 2;
        }
      }

      if (alpha <= 0) continue;
      const o = p * 4;
      data[o] = Math.round(data[o] * (1 - alpha) + bgRgb[0] * alpha);
      data[o + 1] = Math.round(data[o + 1] * (1 - alpha) + bgRgb[1] * alpha);
      data[o + 2] = Math.round(data[o + 2] * (1 - alpha) + bgRgb[2] * alpha);
    }
  }
}

/**
 * Multi-pass harmonic diffusion inpainting for SFX / signs over complex manga art or photos.
 */
function inpaintComplexPatch(
  patch: ImageData,
  textRgb: [number, number, number],
  outlineRgb: [number, number, number] | null,
  bgRgb: [number, number, number]
): void {
  const { width: w, height: h, data } = patch;
  const total = w * h;
  const mask = new Uint8Array(total);

  const inset = 2;
  const textThresh = 88;
  const outlineThresh = 64;

  let maskedCount = 0;
  for (let y = inset; y < h - inset; y++) {
    for (let x = inset; x < w - inset; x++) {
      const p = y * w + x;
      const o = p * 4;
      const r = data[o];
      const g = data[o + 1];
      const b = data[o + 2];

      const dText = colorDist(r, g, b, textRgb[0], textRgb[1], textRgb[2]);
      const dOutline = outlineRgb
        ? colorDist(r, g, b, outlineRgb[0], outlineRgb[1], outlineRgb[2])
        : 999;
      const dBg = colorDist(r, g, b, bgRgb[0], bgRgb[1], bgRgb[2]);

      if (dText < textThresh || (outlineRgb && dOutline < outlineThresh && dBg > 35)) {
        mask[p] = 1;
        maskedCount++;
      }
    }
  }

  if (maskedCount < total * 0.04) {
    for (let y = inset + 2; y < h - inset - 2; y++) {
      for (let x = inset + 2; x < w - inset - 2; x++) {
        mask[y * w + x] = 1;
      }
    }
  } else {
    const dilated = new Uint8Array(mask);
    for (let pass = 0; pass < 3; pass++) {
      const src = pass === 0 ? mask : dilated.slice();
      for (let y = inset; y < h - inset; y++) {
        for (let x = inset; x < w - inset; x++) {
          const p = y * w + x;
          if (src[p] || src[p - 1] || src[p + 1] || src[p - w] || src[p + w]) {
            dilated[p] = 1;
          }
        }
      }
    }
    mask.set(dilated);
  }

  const bufR = new Float32Array(total);
  const bufG = new Float32Array(total);
  const bufB = new Float32Array(total);

  for (let p = 0; p < total; p++) {
    const o = p * 4;
    if (mask[p]) {
      bufR[p] = bgRgb[0];
      bufG[p] = bgRgb[1];
      bufB[p] = bgRgb[2];
    } else {
      bufR[p] = data[o];
      bufG[p] = data[o + 1];
      bufB[p] = data[o + 2];
    }
  }

  const iterations = Math.min(34, Math.max(18, Math.round(Math.min(w, h) * 0.28)));
  for (let it = 0; it < iterations; it++) {
    for (let y = inset; y < h - inset; y++) {
      const row = y * w;
      for (let x = inset; x < w - inset; x++) {
        const p = row + x;
        if (!mask[p]) continue;
        bufR[p] = (bufR[p - 1] + bufR[p + 1] + bufR[p - w] + bufR[p + w]) * 0.25;
        bufG[p] = (bufG[p - 1] + bufG[p + 1] + bufG[p - w] + bufG[p + w]) * 0.25;
        bufB[p] = (bufB[p - 1] + bufB[p + 1] + bufB[p - w] + bufB[p + w]) * 0.25;
      }
    }
  }

  for (let p = 0; p < total; p++) {
    if (!mask[p]) continue;
    const o = p * 4;
    data[o] = Math.round(Math.max(0, Math.min(255, bufR[p])));
    data[o + 1] = Math.round(Math.max(0, Math.min(255, bufG[p])));
    data[o + 2] = Math.round(Math.max(0, Math.min(255, bufB[p])));
  }
}

/**
 * Cleans original foreign text from a region on the target canvas while snapping
 * speech bubbles & narration boxes to their EXACT drawn pixel contours for studio-grade alignment.
 */
export function eraseTextRegion(
  ctx: CanvasRenderingContext2D,
  imgW: number,
  imgH: number,
  region: TextRegion
): CleanedRegionInfo {
  const aiRect = box2dToPixelRect(region.box_2d, imgW, imgH);
  const hintTextRgb = parseHexRgb(region.textColor) ?? [17, 17, 17];
  const hintOutlineRgb = region.outlineColor ? parseHexRgb(region.outlineColor) : null;
  const hintBgRgb = region.bgColor !== 'complex' ? parseHexRgb(region.bgColor) : null;

  // 1. Try pixel-level closed speech bubble / narration box contour snapping first!
  if (
    (region.regionType === 'speech_bubble' || region.regionType === 'narration_box') &&
    region.bgColor !== 'complex'
  ) {
    const expX = Math.max(18, Math.min(96, Math.round(aiRect.w * 0.42)));
    const expY = Math.max(18, Math.min(96, Math.round(aiRect.h * 0.42)));
    const sx = Math.max(0, aiRect.x - expX);
    const sy = Math.max(0, aiRect.y - expY);
    const sw = Math.min(imgW - sx, aiRect.w + expX * 2);
    const sh = Math.min(imgH - sy, aiRect.h + expY * 2);

    const searchPatch = ctx.getImageData(sx, sy, sw, sh);
    const localAiRect: PixelRect = {
      x: aiRect.x - sx,
      y: aiRect.y - sy,
      w: aiRect.w,
      h: aiRect.h,
    };

    const { bgRgb, stdDev } = sampleRegionBackground(
      searchPatch,
      region.regionType,
      hintBgRgb,
      hintTextRgb,
      localAiRect
    );

    if (stdDev < 55) {
      const snappedRect = trySnapAndEraseClosedBubble(
        searchPatch,
        localAiRect,
        bgRgb,
        sx,
        sy
      );
      if (snappedRect) {
        ctx.putImageData(searchPatch, sx, sy);
        return {
          rect: snappedRect,
          bgColorHex: rgbToHex(bgRgb[0], bgRgb[1], bgRgb[2]),
          bgRgb,
          bgLuminance: relativeLuminance(bgRgb),
          isComplex: false,
          snapped: true,
        };
      }
    }
  }

  // 2. Fallback path for borderless bubbles, SFX, and complex backgrounds
  const padPx =
    region.regionType === 'sfx'
      ? Math.max(8, Math.min(22, Math.round(Math.min(aiRect.w, aiRect.h) * 0.12)))
      : Math.max(5, Math.min(14, Math.round(Math.min(aiRect.w, aiRect.h) * 0.08)));

  const px = Math.max(0, aiRect.x - padPx);
  const py = Math.max(0, aiRect.y - padPx);
  const pw = Math.min(imgW - px, aiRect.w + padPx * 2);
  const ph = Math.min(imgH - py, aiRect.h + padPx * 2);

  const patch = ctx.getImageData(px, py, pw, ph);
  const { bgRgb, stdDev } = sampleRegionBackground(
    patch,
    region.regionType,
    hintBgRgb,
    hintTextRgb
  );

  const isComplex =
    region.bgColor === 'complex' ||
    region.regionType === 'sfx' ||
    (region.regionType !== 'speech_bubble' && region.regionType !== 'narration_box' && stdDev > 34);

  if (isComplex) {
    inpaintComplexPatch(patch, hintTextRgb, hintOutlineRgb, bgRgb);
  } else {
    eraseUniformBubblePatch(patch, bgRgb, region.regionType, padPx);
  }

  ctx.putImageData(patch, px, py);

  return {
    rect: aiRect,
    bgColorHex: rgbToHex(bgRgb[0], bgRgb[1], bgRgb[2]),
    bgRgb,
    bgLuminance: relativeLuminance(bgRgb),
    isComplex,
    snapped: false,
  };
}
