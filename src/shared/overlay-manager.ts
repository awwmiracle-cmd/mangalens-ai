import { hashString, TranslationCache } from './cache';
import {
  captureElementToCanvas,
  computeVerticalTiles,
  encodeTilePayload,
  mapTileRegionToFullImage,
  mergeTiledRegions,
  type TranslatableMediaElement,
} from './image-capture';
import { box2dToPixelRect, eraseTextRegion } from './inpainting';
import { translateImageWithProvider } from './providers';
import { renderTypesetRegion } from './typesetter';
import type {
  MangaLensSettings,
  PlatformTransport,
  TextRegion,
  VisionTranslationResult,
} from './types';

interface ManagedOverlay {
  target: TranslatableMediaElement;
  wrapper: HTMLDivElement;
  canvas: HTMLCanvasElement;
  badgeBar: HTMLDivElement;
  toggleBtn: HTMLButtonElement;
  tooltip: HTMLDivElement;
  sourceCanvas: HTMLCanvasElement | null;
  result: VisionTranslationResult | null;
  showingOriginal: boolean;
  status: 'idle' | 'loading' | 'done' | 'empty' | 'error';
  errorMsg?: string;
}

export interface OverlayProgressEvent {
  imagesDelta: number;
  regionsDelta: number;
  inFlightDelta: number;
  cacheHitDelta: number;
  error?: string;
}

export class OverlayManager {
  private layerHost: HTMLDivElement | null = null;
  private shadowRoot: ShadowRoot | null = null;
  private overlays = new Map<TranslatableMediaElement, ManagedOverlay>();
  private observed = new WeakSet<TranslatableMediaElement>();
  private io: IntersectionObserver | null = null;
  private ro: ResizeObserver | null = null;
  private rafSyncId: number | null = null;
  private activeQueue: TranslatableMediaElement[] = [];
  private activeWorkers = 0;
  private autoScanActive = false;
  private globalShowOriginal = false;

  constructor(
    private getSettings: () => MangaLensSettings,
    private transport: PlatformTransport,
    private cache: TranslationCache,
    private onProgress: (ev: OverlayProgressEvent) => void
  ) {
    this.handleViewportChange = this.handleViewportChange.bind(this);
  }

  private ensureLayer(): ShadowRoot {
    if (this.shadowRoot && this.layerHost && document.documentElement.contains(this.layerHost)) {
      return this.shadowRoot;
    }

    const host = document.createElement('div');
    host.id = 'mangalens-overlay-layer';
    host.setAttribute('data-mangalens-ignore', 'true');
    host.style.cssText =
      'position:absolute;top:0;left:0;width:0;height:0;overflow:visible;pointer-events:none;z-index:2147483000;';
    document.documentElement.appendChild(host);

    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      .ml-wrap {
        position: absolute;
        pointer-events: none;
        box-sizing: border-box;
        overflow: hidden;
        transition: opacity 160ms ease;
      }
      .ml-canvas {
        position: absolute;
        left: 0;
        top: 0;
        display: block;
        pointer-events: none;
        user-select: none;
        -webkit-user-select: none;
        transition: opacity 150ms ease;
      }
      .ml-canvas.is-hidden {
        opacity: 0;
      }
      .ml-bar {
        position: absolute;
        top: 8px;
        right: 8px;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3px 6px;
        border-radius: 999px;
        background: rgba(15, 23, 42, 0.78);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        border: 1px solid rgba(255, 255, 255, 0.18);
        color: #f8fafc;
        font: 600 11px/1.2 -apple-system, BlinkMacSystemFont, "Noto Sans TC", "PingFang TC", sans-serif;
        pointer-events: auto;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
        opacity: 0.92;
        transition: opacity 140ms ease, transform 140ms ease;
        z-index: 4;
      }
      .ml-bar:hover {
        opacity: 1;
      }
      .ml-btn {
        appearance: none;
        border: 0;
        background: rgba(255, 255, 255, 0.12);
        color: #f8fafc;
        border-radius: 999px;
        padding: 3px 8px;
        font: inherit;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 3px;
        transition: background 120ms ease;
      }
      .ml-btn:hover {
        background: rgba(99, 102, 241, 0.85);
      }
      .ml-btn.is-active {
        background: #4f46e5;
      }
      .ml-status {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 2px 6px;
      }
      .ml-spin {
        width: 10px;
        height: 10px;
        border-radius: 50%;
        border: 2px solid rgba(255,255,255,0.28);
        border-top-color: #38bdf8;
        animation: mlspin 0.7s linear infinite;
      }
      .ml-err {
        color: #fca5a5;
        max-width: 220px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .ml-tip {
        position: absolute;
        left: 0;
        top: 0;
        max-width: 260px;
        padding: 6px 9px;
        border-radius: 8px;
        background: rgba(15, 23, 42, 0.92);
        color: #e2e8f0;
        border: 1px solid rgba(148, 163, 184, 0.3);
        font: 500 11.5px/1.4 -apple-system, BlinkMacSystemFont, "Noto Sans TC", sans-serif;
        box-shadow: 0 8px 20px rgba(0, 0, 0, 0.35);
        pointer-events: none;
        opacity: 0;
        transform: translateY(4px);
        transition: opacity 120ms ease, transform 120ms ease;
        z-index: 6;
        word-break: break-word;
      }
      .ml-tip.visible {
        opacity: 1;
        transform: translateY(0);
      }
      .ml-tip-label {
        font-size: 10px;
        color: #93c5fd;
        margin-bottom: 2px;
      }
      @keyframes mlspin {
        to { transform: rotate(360deg); }
      }
    `;
    shadow.appendChild(style);

    window.addEventListener('scroll', this.handleViewportChange, { passive: true, capture: true });
    window.addEventListener('resize', this.handleViewportChange, { passive: true });

    this.ro = new ResizeObserver(() => this.scheduleSync());
    this.layerHost = host;
    this.shadowRoot = shadow;
    return shadow;
  }

  startAutoScan(): void {
    this.autoScanActive = true;
    this.ensureLayer();
    this.ensureIntersectionObserver();
    this.scanImages(document.body);
  }

  stopAutoScan(): void {
    this.autoScanActive = false;
    if (this.io) {
      this.io.disconnect();
      this.io = null;
    }
    this.activeQueue = [];
  }

  scanImages(root: ParentNode = document.body): void {
    if (!root) return;
    this.ensureIntersectionObserver();
    const candidates = root.querySelectorAll<TranslatableMediaElement>('img, canvas');
    for (const el of candidates) {
      if (!this.isEligibleMedia(el)) continue;
      if (this.overlays.has(el) || this.observed.has(el)) continue;
      this.observed.add(el);
      this.io?.observe(el);
    }
  }

  /** Force-translate all currently visible eligible images immediately */
  translateVisibleNow(): void {
    const candidates = document.querySelectorAll<TranslatableMediaElement>('img, canvas');
    const vh = window.innerHeight;
    for (const el of candidates) {
      if (!this.isEligibleMedia(el)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.bottom < -vh * 0.5 || rect.top > vh * 1.8) continue;
      const existing = this.overlays.get(el);
      if (existing && (existing.status === 'loading' || existing.status === 'done')) continue;
      this.enqueueImage(el, false);
    }
  }

  /** Translate a specific image element (e.g. from right-click context menu or manual trigger) */
  translateElement(el: TranslatableMediaElement, forceRefresh = false): void {
    this.enqueueImage(el, forceRefresh);
  }

  /** Re-render all already-translated canvases instantly when fontScale / orientation changes */
  rerenderAll(): void {
    const settings = this.getSettings();
    for (const ov of this.overlays.values()) {
      if (ov.status === 'done' && ov.sourceCanvas && ov.result) {
        this.compositeTranslation(ov, settings);
      }
    }
  }

  setGlobalShowOriginal(showOriginal: boolean): void {
    this.globalShowOriginal = showOriginal;
    for (const ov of this.overlays.values()) {
      ov.showingOriginal = showOriginal;
      this.updateOverlayVisibility(ov);
    }
  }

  clearAllOverlays(): void {
    this.stopAutoScan();
    for (const ov of this.overlays.values()) {
      this.ro?.unobserve(ov.target);
      ov.wrapper.remove();
    }
    this.overlays.clear();
    this.observed = new WeakSet();
  }

  getTranslatedCount(): number {
    let n = 0;
    for (const ov of this.overlays.values()) {
      if (ov.status === 'done') n++;
    }
    return n;
  }

  private ensureIntersectionObserver(): void {
    if (this.io) return;
    this.io = new IntersectionObserver(
      (entries) => {
        if (!this.autoScanActive) return;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as TranslatableMediaElement;
          this.io?.unobserve(el);
          if (!this.isEligibleMedia(el)) continue;
          this.enqueueImage(el, false);
        }
      },
      { rootMargin: '420px 0px' } // Pre-translate 1 manga page ahead while scrolling!
    );
  }

  private isEligibleMedia(el: TranslatableMediaElement): boolean {
    if (el.closest('[data-mangalens-ignore="true"]')) return false;
    if (el.dataset.mangalensSkip === '1') return false;

    const minSize = this.getSettings().minImageSize;
    const rect = el.getBoundingClientRect();
    if (rect.width < minSize || rect.height < minSize) return false;

    if (el instanceof HTMLImageElement) {
      if (!el.complete || el.naturalWidth < minSize || el.naturalHeight < minSize) return false;
      const src = (el.currentSrc || el.src || '').toLowerCase();
      if (!src || src.endsWith('.svg') || src.startsWith('data:image/svg')) return false;
    } else {
      if (el.width < minSize || el.height < minSize) return false;
    }

    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
      return false;
    }
    return true;
  }

  private enqueueImage(el: TranslatableMediaElement, forceRefresh: boolean): void {
    const existing = this.overlays.get(el);
    if (existing && existing.status === 'loading') return;
    if (existing && existing.status === 'done' && !forceRefresh) return;

    if (forceRefresh && existing) {
      existing.status = 'idle';
    }
    if (!this.activeQueue.includes(el)) {
      this.activeQueue.push(el);
    }
    this.drainQueue(forceRefresh);
  }

  private drainQueue(forceRefresh = false): void {
    const concurrency = Math.max(1, Math.min(4, this.getSettings().maxConcurrency));
    while (this.activeWorkers < concurrency && this.activeQueue.length > 0) {
      const el = this.activeQueue.shift()!;
      if (!document.contains(el)) continue;
      this.activeWorkers++;
      void this.processImage(el, forceRefresh).finally(() => {
        this.activeWorkers--;
        this.drainQueue(false);
      });
    }
  }

  private getOrCreateOverlay(el: TranslatableMediaElement): ManagedOverlay {
    const existing = this.overlays.get(el);
    if (existing) return existing;

    const shadow = this.ensureLayer();
    const wrapper = document.createElement('div');
    wrapper.className = 'ml-wrap';

    const canvas = document.createElement('canvas');
    canvas.className = 'ml-canvas is-hidden';

    const badgeBar = document.createElement('div');
    badgeBar.className = 'ml-bar';

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'ml-btn';

    const tooltip = document.createElement('div');
    tooltip.className = 'ml-tip';

    wrapper.appendChild(canvas);
    wrapper.appendChild(badgeBar);
    wrapper.appendChild(tooltip);
    shadow.appendChild(wrapper);

    const ov: ManagedOverlay = {
      target: el,
      wrapper,
      canvas,
      badgeBar,
      toggleBtn,
      tooltip,
      sourceCanvas: null,
      result: null,
      showingOriginal: this.globalShowOriginal,
      status: 'idle',
    };

    // Hover original-text inspection on desktop (passive, non-blocking)
    el.addEventListener('mousemove', (ev) => this.handleHoverTooltip(ov, ev as MouseEvent), { passive: true });
    el.addEventListener('mouseleave', () => ov.tooltip.classList.remove('visible'), { passive: true });

    this.ro?.observe(el);
    this.overlays.set(el, ov);
    this.syncOverlayGeometry(ov);
    return ov;
  }

  private async processImage(el: TranslatableMediaElement, forceRefresh: boolean): Promise<void> {
    const ov = this.getOrCreateOverlay(el);
    ov.status = 'loading';
    ov.errorMsg = undefined;
    this.renderBadge(ov);
    this.syncOverlayGeometry(ov);

    this.onProgress({ imagesDelta: 0, regionsDelta: 0, inFlightDelta: 1, cacheHitDelta: 0 });

    try {
      const settings = this.getSettings();
      const captured = await captureElementToCanvas(el, this.transport);
      ov.sourceCanvas = captured.canvas;

      const cacheKey = hashString(
        `${captured.cacheSeed}|${settings.provider}|${settings.model}|${settings.style}|sfx:${settings.translateSfx}`
      );

      let result: VisionTranslationResult | null = null;
      if (!forceRefresh) {
        result = await this.cache.get(cacheKey);
      }

      let cacheHitDelta = 0;
      if (result) {
        cacheHitDelta = 1;
      } else {
        const tiles = computeVerticalTiles(captured.naturalWidth, captured.naturalHeight);
        if (tiles.length === 1) {
          const payload = encodeTilePayload(captured.canvas, tiles[0], captured.demoId);
          result = await translateImageWithProvider(payload, settings, this.transport);
        } else {
          // Tall webtoon strip: translate overlapping tiles IN PARALLEL (up to 3 concurrent) for ~3x faster speed!
          const started = performance.now();
          let detectedLanguage: string | undefined;
          const tileResults: TextRegion[][] = new Array(tiles.length);
          let nextIdx = 0;
          const workerCount = Math.min(3, tiles.length);

          await Promise.all(
            Array.from({ length: workerCount }, async () => {
              while (nextIdx < tiles.length) {
                const idx = nextIdx++;
                const tile = tiles[idx];
                const payload = encodeTilePayload(captured.canvas, tile, captured.demoId);
                const tileRes = await translateImageWithProvider(payload, settings, this.transport);
                if (!detectedLanguage && tileRes.detectedLanguage) {
                  detectedLanguage = tileRes.detectedLanguage;
                }
                tileResults[idx] = tileRes.regions.map((r) =>
                  mapTileRegionToFullImage(r, tile, captured.naturalHeight)
                );
              }
            })
          );

          result = {
            detectedLanguage,
            regions: mergeTiledRegions(tileResults.filter(Boolean)),
            provider: settings.provider,
            model: settings.model,
            elapsedMs: Math.round(performance.now() - started),
          };
        }

        await this.cache.set(cacheKey, result);
      }

      ov.result = result;
      if (!result.regions.length) {
        ov.status = 'empty';
        ov.canvas.classList.add('is-hidden');
        this.renderBadge(ov);
        this.onProgress({ imagesDelta: 0, regionsDelta: 0, inFlightDelta: -1, cacheHitDelta });
        return;
      }

      this.compositeTranslation(ov, settings);
      ov.status = 'done';
      this.updateOverlayVisibility(ov);
      this.renderBadge(ov);
      this.syncOverlayGeometry(ov);

      this.onProgress({
        imagesDelta: 1,
        regionsDelta: result.regions.length,
        inFlightDelta: -1,
        cacheHitDelta,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      ov.status = 'error';
      ov.errorMsg = msg;
      this.renderBadge(ov);
      this.onProgress({
        imagesDelta: 0,
        regionsDelta: 0,
        inFlightDelta: -1,
        cacheHitDelta: 0,
        error: msg,
      });
    }
  }

  private compositeTranslation(ov: ManagedOverlay, settings: MangaLensSettings): void {
    if (!ov.sourceCanvas || !ov.result) return;
    const w = ov.sourceCanvas.width;
    const h = ov.sourceCanvas.height;

    ov.canvas.width = w;
    ov.canvas.height = h;
    const ctx = ov.canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    // 1. Copy original crisp source pixels
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(ov.sourceCanvas, 0, 0);

    // 2. Erase original foreign text regions (pixel-level closed bubble auto-snapper + diffusion inpainting)
    const cleanedList = ov.result.regions.map((region) => eraseTextRegion(ctx, w, h, region));

    // 3. Typeset Traditional Chinese matching original orientation, font style, color & proportions
    for (let i = 0; i < ov.result.regions.length; i++) {
      renderTypesetRegion(ctx, ov.result.regions[i], cleanedList[i], settings);
    }
  }

  private updateOverlayVisibility(ov: ManagedOverlay): void {
    if (ov.status !== 'done') {
      ov.canvas.classList.add('is-hidden');
      return;
    }
    ov.canvas.classList.toggle('is-hidden', ov.showingOriginal);
    this.renderBadge(ov);
  }

  private renderBadge(ov: ManagedOverlay): void {
    ov.badgeBar.innerHTML = '';

    if (ov.status === 'loading') {
      const span = document.createElement('span');
      span.className = 'ml-status';
      span.innerHTML = `<span class="ml-spin"></span><span>辨識排版中…</span>`;
      ov.badgeBar.appendChild(span);
      return;
    }

    if (ov.status === 'error') {
      const errSpan = document.createElement('span');
      errSpan.className = 'ml-err';
      errSpan.title = ov.errorMsg ?? '翻譯失敗';
      errSpan.textContent = ov.errorMsg ?? '翻譯失敗';

      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'ml-btn';
      retryBtn.textContent = '重試';
      retryBtn.onclick = (e) => {
        e.stopPropagation();
        this.translateElement(ov.target, true);
      };

      ov.badgeBar.append(errSpan, retryBtn);
      return;
    }

    if (ov.status === 'empty') {
      ov.badgeBar.style.display = 'none';
      return;
    }

    if (ov.status === 'done') {
      ov.badgeBar.style.display = 'inline-flex';
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = `ml-btn ${ov.showingOriginal ? '' : 'is-active'}`;
      toggle.textContent = ov.showingOriginal ? '看譯文' : '看原圖';
      toggle.title = '切換對照原圖與繁體中文譯文';
      toggle.onclick = (e) => {
        e.stopPropagation();
        ov.showingOriginal = !ov.showingOriginal;
        this.updateOverlayVisibility(ov);
      };

      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'ml-btn';
      saveBtn.textContent = '儲存';
      saveBtn.title = '下載翻譯後的高解析漫畫圖 (PNG)';
      saveBtn.onclick = (e) => {
        e.stopPropagation();
        this.downloadCanvas(ov.canvas);
      };

      const redoBtn = document.createElement('button');
      redoBtn.type = 'button';
      redoBtn.className = 'ml-btn';
      redoBtn.textContent = '↻';
      redoBtn.title = '重新識別翻譯此圖';
      redoBtn.onclick = (e) => {
        e.stopPropagation();
        this.translateElement(ov.target, true);
      };

      ov.badgeBar.append(toggle, saveBtn, redoBtn);
    }
  }

  private downloadCanvas(canvas: HTMLCanvasElement): void {
    try {
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `mangalens-translated-${Date.now()}.png`;
      a.click();
    } catch {
      // ignore
    }
  }

  private handleHoverTooltip(ov: ManagedOverlay, ev: MouseEvent): void {
    if (!this.getSettings().showOriginalOnHover || ov.status !== 'done' || ov.showingOriginal || !ov.result) {
      ov.tooltip.classList.remove('visible');
      return;
    }

    const box = computeRenderedMediaBox(ov.target, ov.sourceCanvas);
    if (!box || box.drawW <= 0 || box.drawH <= 0) return;
    const imgLeft = box.contentLeft + box.offsetX;
    const imgTop = box.contentTop + box.offsetY;
    const relX = ((ev.clientX - imgLeft) / box.drawW) * 1000;
    const relY = ((ev.clientY - imgTop) / box.drawH) * 1000;

    const hit = ov.result.regions.find((r) => {
      const [y1, x1, y2, x2] = r.box_2d;
      return relX >= x1 && relX <= x2 && relY >= y1 && relY <= y2;
    });

    if (!hit || !hit.originalText) {
      ov.tooltip.classList.remove('visible');
      return;
    }

    const pxRect = box2dToPixelRect(hit.box_2d, box.drawW, box.drawH);
    ov.tooltip.innerHTML = `<div class="ml-tip-label">原文對照</div><div>${escapeHtml(hit.originalText)}</div>`;
    ov.tooltip.style.left = `${Math.max(6, Math.min(box.contentW - 220, box.offsetX + pxRect.x))}px`;
    ov.tooltip.style.top = `${Math.max(6, box.offsetY + pxRect.y - 46)}px`;
    ov.tooltip.classList.add('visible');
  }

  private handleViewportChange(): void {
    this.scheduleSync();
  }

  private scheduleSync(): void {
    if (this.rafSyncId !== null) return;
    this.rafSyncId = window.requestAnimationFrame(() => {
      this.rafSyncId = null;
      for (const [el, ov] of this.overlays) {
        if (!document.contains(el)) {
          this.ro?.unobserve(el);
          ov.wrapper.remove();
          this.overlays.delete(el);
          continue;
        }
        this.syncOverlayGeometry(ov);
      }
    });
  }

  private syncOverlayGeometry(ov: ManagedOverlay): void {
    const box = computeRenderedMediaBox(ov.target, ov.sourceCanvas);
    if (!box || box.contentW <= 0 || box.contentH <= 0) {
      ov.wrapper.style.display = 'none';
      return;
    }

    const cs = window.getComputedStyle(ov.target);
    ov.wrapper.style.display = 'block';
    ov.wrapper.style.left = `${box.contentLeft + window.scrollX}px`;
    ov.wrapper.style.top = `${box.contentTop + window.scrollY}px`;
    ov.wrapper.style.width = `${box.contentW}px`;
    ov.wrapper.style.height = `${box.contentH}px`;
    ov.wrapper.style.borderRadius = cs.borderRadius;

    ov.canvas.style.left = `${box.offsetX}px`;
    ov.canvas.style.top = `${box.offsetY}px`;
    ov.canvas.style.width = `${box.drawW}px`;
    ov.canvas.style.height = `${box.drawH}px`;
  }
}

export interface RenderedBoxMetrics {
  contentLeft: number;
  contentTop: number;
  contentW: number;
  contentH: number;
  offsetX: number;
  offsetY: number;
  drawW: number;
  drawH: number;
}

function parseObjectPositionRatio(token: string | undefined): number {
  if (!token) return 0.5;
  if (token === 'left' || token === 'top') return 0;
  if (token === 'right' || token === 'bottom') return 1;
  if (token === 'center') return 0.5;
  if (token.endsWith('%')) {
    const n = parseFloat(token);
    if (Number.isFinite(n)) return n / 100;
  }
  return 0.5;
}

/**
 * Pure geometric calculator for exact image placement inside an <img> or <canvas>
 * accounting for border, padding, object-fit (contain/cover/scale-down/none/fill), and object-position.
 */
export function computeRenderedBoxFromMetrics(params: {
  rectLeft: number;
  rectTop: number;
  rectWidth: number;
  rectHeight: number;
  borderLeft: number;
  borderRight: number;
  borderTop: number;
  borderBottom: number;
  paddingLeft: number;
  paddingRight: number;
  paddingTop: number;
  paddingBottom: number;
  naturalW: number;
  naturalH: number;
  objectFit: string;
  objectPosition: string;
}): RenderedBoxMetrics {
  const contentLeft = params.rectLeft + params.borderLeft + params.paddingLeft;
  const contentTop = params.rectTop + params.borderTop + params.paddingTop;
  const contentW = Math.max(
    0,
    params.rectWidth - params.borderLeft - params.borderRight - params.paddingLeft - params.paddingRight
  );
  const contentH = Math.max(
    0,
    params.rectHeight - params.borderTop - params.borderBottom - params.paddingTop - params.paddingBottom
  );

  const natW = params.naturalW;
  const natH = params.naturalH;
  if (contentW <= 0 || contentH <= 0 || natW <= 0 || natH <= 0) {
    return { contentLeft, contentTop, contentW, contentH, offsetX: 0, offsetY: 0, drawW: contentW, drawH: contentH };
  }

  const posParts = params.objectPosition.trim().split(/\s+/);
  const posX = parseObjectPositionRatio(posParts[0]);
  const posY = parseObjectPositionRatio(posParts[1] ?? posParts[0]);

  let drawW = contentW;
  let drawH = contentH;

  switch (params.objectFit) {
    case 'contain': {
      const scale = Math.min(contentW / natW, contentH / natH);
      drawW = natW * scale;
      drawH = natH * scale;
      break;
    }
    case 'cover': {
      const scale = Math.max(contentW / natW, contentH / natH);
      drawW = natW * scale;
      drawH = natH * scale;
      break;
    }
    case 'none': {
      drawW = natW;
      drawH = natH;
      break;
    }
    case 'scale-down': {
      const scale = Math.min(1, contentW / natW, contentH / natH);
      drawW = natW * scale;
      drawH = natH * scale;
      break;
    }
    case 'fill':
    default: {
      drawW = contentW;
      drawH = contentH;
      break;
    }
  }

  const offsetX = (contentW - drawW) * posX;
  const offsetY = (contentH - drawH) * posY;
  return { contentLeft, contentTop, contentW, contentH, offsetX, offsetY, drawW, drawH };
}

function computeRenderedMediaBox(
  el: TranslatableMediaElement,
  sourceCanvas: HTMLCanvasElement | null
): RenderedBoxMetrics | null {
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const cs = window.getComputedStyle(el);

  const naturalW =
    sourceCanvas?.width || (el instanceof HTMLImageElement ? el.naturalWidth : el.width) || rect.width;
  const naturalH =
    sourceCanvas?.height || (el instanceof HTMLImageElement ? el.naturalHeight : el.height) || rect.height;

  return computeRenderedBoxFromMetrics({
    rectLeft: rect.left,
    rectTop: rect.top,
    rectWidth: rect.width,
    rectHeight: rect.height,
    borderLeft: parseFloat(cs.borderLeftWidth) || 0,
    borderRight: parseFloat(cs.borderRightWidth) || 0,
    borderTop: parseFloat(cs.borderTopWidth) || 0,
    borderBottom: parseFloat(cs.borderBottomWidth) || 0,
    paddingLeft: parseFloat(cs.paddingLeft) || 0,
    paddingRight: parseFloat(cs.paddingRight) || 0,
    paddingTop: parseFloat(cs.paddingTop) || 0,
    paddingBottom: parseFloat(cs.paddingBottom) || 0,
    naturalW,
    naturalH,
    objectFit: cs.objectFit || 'fill',
    objectPosition: cs.objectPosition || '50% 50%',
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
