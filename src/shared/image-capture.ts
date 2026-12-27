import { computeBoxIoU } from './providers';
import type { ImageTranslationPayload, PlatformTransport, TextRegion } from './types';

export type TranslatableMediaElement = HTMLImageElement | HTMLCanvasElement;

export interface CapturedImageSource {
  canvas: HTMLCanvasElement;
  naturalWidth: number;
  naturalHeight: number;
  cacheSeed: string;
  demoId?: string;
}

export interface VerticalTileSpec {
  yStart: number;
  yEnd: number;
  width: number;
  height: number;
}

/**
 * For very tall Korean/Chinese Webtoon strips (e.g. 800x6000), split into
 * overlapping vertical tiles so Vision OCR maintains crisp resolution on every bubble.
 */
export function computeVerticalTiles(
  width: number,
  height: number,
  maxTileHeight = 1600,
  overlapPx = 160
): VerticalTileSpec[] {
  const aspect = height / Math.max(1, width);
  if (height <= 2000 || aspect < 2.2) {
    return [{ yStart: 0, yEnd: height, width, height }];
  }

  const effectiveMax = Math.max(900, Math.min(maxTileHeight, Math.round(width * 2.0)));
  const overlap = Math.min(overlapPx, Math.round(effectiveMax * 0.14));
  const step = Math.max(400, effectiveMax - overlap);

  const tiles: VerticalTileSpec[] = [];
  let y = 0;
  while (y < height) {
    const yEnd = Math.min(height, y + effectiveMax);
    tiles.push({ yStart: y, yEnd, width, height: yEnd - y });
    if (yEnd >= height) break;
    y += step;
  }
  return tiles;
}

/** Map a tile's 0..1000 box_2d back into full-image 0..1000 coordinates */
export function mapTileRegionToFullImage(
  region: TextRegion,
  tile: VerticalTileSpec,
  fullHeight: number
): TextRegion {
  const [ty1, tx1, ty2, tx2] = region.box_2d;
  const absY1 = tile.yStart + (ty1 / 1000) * tile.height;
  const absY2 = tile.yStart + (ty2 / 1000) * tile.height;
  const fullY1 = Math.max(0, Math.min(1000, Math.round((absY1 / fullHeight) * 1000)));
  const fullY2 = Math.max(0, Math.min(1000, Math.round((absY2 / fullHeight) * 1000)));
  return {
    ...region,
    box_2d: [fullY1, tx1, fullY2, tx2],
  };
}

/** Merge regions from overlapping vertical tiles, dropping duplicate detections in overlap zones */
export function mergeTiledRegions(tileRegionLists: TextRegion[][]): TextRegion[] {
  const merged: TextRegion[] = [];
  for (const list of tileRegionLists) {
    for (const region of list) {
      const dupIdx = merged.findIndex(
        (existing) => computeBoxIoU(existing.box_2d, region.box_2d) > 0.42
      );
      if (dupIdx === -1) {
        merged.push(region);
      } else {
        // Keep the region with more complete text or larger area
        const existing = merged[dupIdx];
        const areaA = (existing.box_2d[2] - existing.box_2d[0]) * (existing.box_2d[3] - existing.box_2d[1]);
        const areaB = (region.box_2d[2] - region.box_2d[0]) * (region.box_2d[3] - region.box_2d[1]);
        if (region.translatedText.length > existing.translatedText.length || areaB > areaA * 1.15) {
          merged[dupIdx] = region;
        }
      }
    }
  }
  return merged;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('無法載入圖片像素資料'));
    img.src = src;
  });
}

/**
 * Safely captures a clean (non-tainted) full-resolution HTMLCanvasElement from any
 * <img> or <canvas> on the page, automatically bypassing cross-origin restrictions
 * via the platform transport (Chrome Background Worker or iOS Safari GM_xmlhttpRequest).
 */
export async function captureElementToCanvas(
  el: TranslatableMediaElement,
  transport: PlatformTransport
): Promise<CapturedImageSource> {
  const demoId = el.dataset.mangalensDemoId || undefined;

  if (el instanceof HTMLCanvasElement) {
    const w = el.width;
    const h = el.height;
    if (w === 0 || h === 0) throw new Error('畫布尺寸為 0');
    const copy = document.createElement('canvas');
    copy.width = w;
    copy.height = h;
    const ctx = copy.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('無法建立 Canvas 2D Context');
    ctx.drawImage(el, 0, 0);
    // Verify readability (will throw if tainted)
    ctx.getImageData(0, 0, 1, 1);
    const sampleData = copy.toDataURL('image/jpeg', 0.4).slice(0, 160);
    return {
      canvas: copy,
      naturalWidth: w,
      naturalHeight: h,
      cacheSeed: `canvas:${w}x${h}:${demoId ?? sampleData}`,
      demoId,
    };
  }

  // HTMLImageElement
  const srcUrl = el.currentSrc || el.src;
  const w = el.naturalWidth || el.clientWidth;
  const h = el.naturalHeight || el.clientHeight;
  if (!srcUrl || w === 0 || h === 0) {
    throw new Error('圖片尚未載入完成');
  }

  // Fast path: draw directly if same-origin / data URL / CORS-enabled
  try {
    const directCanvas = document.createElement('canvas');
    directCanvas.width = w;
    directCanvas.height = h;
    const ctx = directCanvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.drawImage(el, 0, 0, w, h);
      // Probe 1 pixel to confirm canvas is NOT tainted
      ctx.getImageData(0, 0, 1, 1);
      return {
        canvas: directCanvas,
        naturalWidth: w,
        naturalHeight: h,
        cacheSeed: `img:${w}x${h}:${demoId ?? srcUrl.slice(0, 240)}`,
        demoId,
      };
    }
  } catch {
    // Tainted cross-origin image -> fallback to CORS-bypass proxy fetch
  }

  // CORS bypass via extension background worker or GM_xmlhttpRequest
  const fetched = await transport.fetchImageAsDataUrl(srcUrl);
  if (!fetched.ok || !fetched.dataUrl) {
    throw new Error(`無法跨網域讀取圖片（${fetched.error ?? 'CORS 限制'}）`);
  }

  const cleanImg = await loadImageElement(fetched.dataUrl);
  const cw = cleanImg.naturalWidth || w;
  const ch = cleanImg.naturalHeight || h;
  const cleanCanvas = document.createElement('canvas');
  cleanCanvas.width = cw;
  cleanCanvas.height = ch;
  const ctx = cleanCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('無法建立 Canvas 2D Context');
  ctx.drawImage(cleanImg, 0, 0, cw, ch);

  return {
    canvas: cleanCanvas,
    naturalWidth: cw,
    naturalHeight: ch,
    cacheSeed: `img:${cw}x${ch}:${demoId ?? srcUrl.slice(0, 240)}`,
    demoId,
  };
}

/**
 * Encodes a tile (or full canvas) downscaled cleanly for fast, economical Vision API inference.
 */
export function encodeTilePayload(
  sourceCanvas: HTMLCanvasElement,
  tile: VerticalTileSpec,
  demoId?: string,
  maxLongestEdge = 1560
): ImageTranslationPayload {
  const longest = Math.max(tile.width, tile.height);
  const scale = longest > maxLongestEdge ? maxLongestEdge / longest : 1;
  const targetW = Math.max(1, Math.round(tile.width * scale));
  const targetH = Math.max(1, Math.round(tile.height * scale));

  const out = document.createElement('canvas');
  out.width = targetW;
  out.height = targetH;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('無法建立編碼用畫布');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    sourceCanvas,
    0,
    tile.yStart,
    tile.width,
    tile.height,
    0,
    0,
    targetW,
    targetH
  );

  const dataUrl = out.toDataURL('image/jpeg', 0.88);
  const base64Data = dataUrl.split(',')[1] ?? '';

  return {
    base64Data,
    mimeType: 'image/jpeg',
    width: targetW,
    height: targetH,
    demoId,
  };
}
