import { TranslationCache } from './cache';
import { DomTranslator } from './dom-translator';
import { FloatingUI } from './floating-ui';
import type { TranslatableMediaElement } from './image-capture';
import { OverlayManager } from './overlay-manager';
import {
  DEFAULT_SETTINGS,
  type EngineStats,
  type MangaLensSettings,
  type PlatformTransport,
} from './types';

export class MangaLensEngine {
  private settings: MangaLensSettings = { ...DEFAULT_SETTINGS };
  private stats: EngineStats = {
    imagesTranslated: 0,
    regionsTranslated: 0,
    textBlocksTranslated: 0,
    inFlight: 0,
    cacheHits: 0,
    lastError: null,
  };

  private cache = new TranslationCache();
  private overlays: OverlayManager;
  private domTranslator: DomTranslator;
  private ui: FloatingUI;
  private mutationObserver: MutationObserver | null = null;
  private mutationTimer: number | null = null;
  private showingOriginal = false;
  private lastContextTarget: TranslatableMediaElement | null = null;
  private statusListeners = new Set<(s: MangaLensSettings, st: EngineStats) => void>();

  constructor(private transport: PlatformTransport) {
    this.overlays = new OverlayManager(
      () => this.settings,
      this.transport,
      this.cache,
      (ev) => {
        this.stats.imagesTranslated += ev.imagesDelta;
        this.stats.regionsTranslated += ev.regionsDelta;
        this.stats.inFlight = Math.max(0, this.stats.inFlight + ev.inFlightDelta);
        this.stats.cacheHits += ev.cacheHitDelta;
        if (ev.error) this.stats.lastError = ev.error;
        this.notifyUi();
      }
    );

    this.domTranslator = new DomTranslator(
      () => this.settings,
      this.transport,
      (deltaBlocks, inFlightDelta, err) => {
        this.stats.textBlocksTranslated += deltaBlocks;
        this.stats.inFlight = Math.max(0, this.stats.inFlight + inFlightDelta);
        if (err) this.stats.lastError = err;
        this.notifyUi();
      }
    );

    this.ui = new FloatingUI(
      () => this.settings,
      () => this.stats,
      this.transport,
      {
        onToggleEnabled: () => void this.toggleEnabled(),
        onToggleOriginal: () => this.toggleShowOriginal(),
        onScanNow: () => this.scanNow(),
        onUpdateSettings: (partial, rerenderOnly) => this.updateSettings(partial, rerenderOnly),
        onClearCacheAndRetranslate: () => this.clearCacheAndRetranslate(),
      }
    );
  }

  async init(): Promise<void> {
    this.settings = await this.transport.loadSettings();
    this.cache.setIncognito(this.settings.incognitoMode);
    this.ui.mount();
    this.bindGlobalEvents();

    if (this.transport.onSettingsChanged) {
      this.transport.onSettingsChanged((next) => {
        const prev = this.settings;
        this.settings = next;
        this.handleSettingsTransition(prev, next);
      });
    }

    if (this.settings.enabled) {
      this.activateTranslation();
    }
    this.notifyUi();
  }

  getSettings(): MangaLensSettings {
    return this.settings;
  }

  getStats(): EngineStats {
    return { ...this.stats };
  }

  subscribe(cb: (s: MangaLensSettings, st: EngineStats) => void): () => void {
    this.statusListeners.add(cb);
    cb(this.settings, this.getStats());
    return () => this.statusListeners.delete(cb);
  }

  async toggleEnabled(forceState?: boolean): Promise<void> {
    const nextEnabled = forceState ?? !this.settings.enabled;
    await this.updateSettings({ enabled: nextEnabled });
  }

  toggleShowOriginal(forceState?: boolean): void {
    this.showingOriginal = forceState ?? !this.showingOriginal;
    this.overlays.setGlobalShowOriginal(this.showingOriginal);
    this.domTranslator.setShowOriginal(this.showingOriginal);
    this.ui.setShowingOriginal(this.showingOriginal);
    this.notifyUi();
  }

  scanNow(): void {
    this.stats.lastError = null;
    if (this.settings.scope === 'both' || this.settings.scope === 'images') {
      this.overlays.translateVisibleNow();
    }
    if (this.settings.scope === 'both' || this.settings.scope === 'text') {
      this.domTranslator.start();
    }
    this.notifyUi();
  }

  translateSingleImage(el: TranslatableMediaElement, forceRefresh = false): void {
    this.stats.lastError = null;
    this.overlays.translateElement(el, forceRefresh);
    this.notifyUi();
  }

  translateLastRightClickedImage(srcUrl?: string): void {
    if (this.lastContextTarget && document.contains(this.lastContextTarget)) {
      this.translateSingleImage(this.lastContextTarget, true);
      return;
    }
    if (srcUrl) {
      const imgs = Array.from(document.querySelectorAll('img'));
      const matched = imgs.find((img) => img.currentSrc === srcUrl || img.src === srcUrl);
      if (matched) {
        this.translateSingleImage(matched, true);
        return;
      }
    }
    this.scanNow();
  }

  openSettings(): void {
    this.ui.openDrawer('settings');
  }

  async updateSettings(
    partial: Partial<MangaLensSettings>,
    rerenderOnly = false
  ): Promise<void> {
    const prev = this.settings;
    this.settings = await this.transport.saveSettings(partial);

    if (rerenderOnly) {
      this.overlays.rerenderAll();
      this.notifyUi();
      return;
    }

    this.handleSettingsTransition(prev, this.settings);
  }

  async clearCacheAndRetranslate(): Promise<void> {
    await this.cache.clear();
    this.stats.imagesTranslated = 0;
    this.stats.regionsTranslated = 0;
    this.stats.textBlocksTranslated = 0;
    this.stats.cacheHits = 0;
    this.stats.lastError = null;

    this.overlays.clearAllOverlays();
    this.domTranslator.restoreAll();

    if (this.settings.enabled) {
      this.activateTranslation();
      this.scanNow();
    }
    this.notifyUi();
  }

  private handleSettingsTransition(prev: MangaLensSettings, next: MangaLensSettings): void {
    this.stats.lastError = null;
    if (prev.incognitoMode !== next.incognitoMode) {
      this.cache.setIncognito(next.incognitoMode);
    }

    const styleOrProviderChanged =
      prev.style !== next.style ||
      prev.provider !== next.provider ||
      prev.model !== next.model ||
      prev.translateSfx !== next.translateSfx;

    const layoutOnlyChanged =
      prev.orientationPref !== next.orientationPref || prev.fontScale !== next.fontScale;

    if (prev.domDisplayMode !== next.domDisplayMode) {
      this.domTranslator.updateDisplayMode(next.domDisplayMode);
    }

    if (!next.enabled) {
      this.deactivateTranslation();
      this.notifyUi();
      return;
    }

    if (styleOrProviderChanged) {
      // Re-translate with new language style or provider
      this.overlays.clearAllOverlays();
      this.domTranslator.restoreAll();
      this.stats.imagesTranslated = 0;
      this.stats.regionsTranslated = 0;
      this.stats.textBlocksTranslated = 0;
      this.activateTranslation();
      this.scanNow();
      this.notifyUi();
      return;
    }

    if (layoutOnlyChanged) {
      this.overlays.rerenderAll();
    }

    if (!prev.enabled || prev.scope !== next.scope) {
      this.deactivateTranslation(false);
      this.activateTranslation();
    }

    this.notifyUi();
  }

  private activateTranslation(): void {
    this.showingOriginal = false;
    this.ui.setShowingOriginal(false);

    if (this.settings.scope === 'both' || this.settings.scope === 'images') {
      this.overlays.startAutoScan();
      this.overlays.translateVisibleNow();
    } else {
      this.overlays.stopAutoScan();
    }

    if (this.settings.scope === 'both' || this.settings.scope === 'text') {
      this.domTranslator.start();
    } else {
      this.domTranslator.restoreAll();
    }

    this.startMutationWatch();
  }

  private deactivateTranslation(clearRendered = true): void {
    this.stopMutationWatch();
    if (clearRendered) {
      this.overlays.clearAllOverlays();
      this.domTranslator.restoreAll();
    } else {
      this.overlays.stopAutoScan();
      this.domTranslator.stop();
    }
  }

  private startMutationWatch(): void {
    if (this.mutationObserver || !document.body) return;
    this.mutationObserver = new MutationObserver(() => {
      if (!this.settings.enabled || !this.settings.autoScanScroll) return;
      if (this.mutationTimer !== null) return;
      this.mutationTimer = window.setTimeout(() => {
        this.mutationTimer = null;
        if (!this.settings.enabled) return;
        if (this.settings.scope === 'both' || this.settings.scope === 'images') {
          this.overlays.scanImages(document.body);
        }
        if (this.settings.scope === 'both' || this.settings.scope === 'text') {
          this.domTranslator.scanDocument(document.body);
        }
      }, 450);
    });

    this.mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  private stopMutationWatch(): void {
    this.mutationObserver?.disconnect();
    this.mutationObserver = null;
    if (this.mutationTimer !== null) {
      window.clearTimeout(this.mutationTimer);
      this.mutationTimer = null;
    }
  }

  private bindGlobalEvents(): void {
    // Track right-clicked <img> / <canvas> for Chrome context menu translation
    document.addEventListener(
      'contextmenu',
      (e) => {
        const target = e.target as HTMLElement | null;
        if (target instanceof HTMLImageElement || target instanceof HTMLCanvasElement) {
          this.lastContextTarget = target;
        }
      },
      { capture: true, passive: true }
    );

    // Keyboard shortcuts: Alt+M toggle translate, Alt+O toggle original compare
    window.addEventListener('keydown', (e) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const key = e.key.toLowerCase();
      if (key === 'm') {
        e.preventDefault();
        void this.toggleEnabled();
      } else if (key === 'o') {
        e.preventDefault();
        this.toggleShowOriginal();
      }
    });
  }

  private notifyUi(): void {
    this.ui.render();
    const snap = this.getStats();
    for (const cb of this.statusListeners) {
      cb(this.settings, snap);
    }
  }
}
