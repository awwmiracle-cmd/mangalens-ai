import { translateDomBatchWithProvider } from './providers';
import type { DomTextItem, MangaLensSettings, PlatformTransport } from './types';

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'CODE',
  'PRE',
  'KBD',
  'SAMP',
  'SVG',
  'MATH',
  'TEXTAREA',
  'INPUT',
  'SELECT',
  'OPTION',
  'CANVAS',
  'IFRAME',
  'VIDEO',
  'AUDIO',
]);

const BLOCK_SELECTORS =
  'p, h1, h2, h3, h4, h5, h6, li, blockquote, figcaption, td, th, dt, dd, label, a, button, span';

/**
 * Automatically detects whether a piece of text contains foreign (non-Chinese) language
 * that should be translated into Traditional Chinese.
 */
export function detectNeedsTranslation(rawText: string): boolean {
  const text = rawText.trim();
  if (text.length < 2) return false;
  // Ignore URLs, emails, pure numbers/punctuation
  if (
    /^(https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+|[\d\s.,:%$€£¥+\-*/=()#?!@#\[\]{}<>|\\'"~`^&_]+)$/i.test(
      text
    )
  ) {
    return false;
  }

  // Japanese Hiragana / Katakana => definitely translate
  if (/[\u3040-\u309F\u30A0-\u30FF\u31F0-\u31FF]/.test(text)) {
    return true;
  }

  // Korean Hangul => definitely translate
  if (/[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/.test(text)) {
    return true;
  }

  // Count CJK Hanzi vs non-CJK alphabetic characters (Latin, Cyrillic, Greek, Arabic, Thai, etc.)
  const cjkCount = (text.match(/[\u4E00-\u9FFF\u3400-\u4DBF]/g) ?? []).length;
  const foreignAlphaMatches = text.match(
    /[A-Za-z\u00C0-\u024F\u0400-\u04FF\u0370-\u03FF\u0600-\u06FF\u0E00-\u0E7F]/g
  );
  const foreignCount = foreignAlphaMatches?.length ?? 0;

  // Skip purely Chinese text (with minor English brand names/acronyms)
  if (cjkCount > 0 && cjkCount >= foreignCount * 0.6) {
    return false;
  }

  // Require meaningful alphabetic content (avoid short codes like "HD", "4K", "UI")
  if (foreignCount < 4) return false;
  if (foreignCount < 8 && !/\s/.test(text) && /^[A-Z0-9_-]+$/.test(text)) {
    return false;
  }

  return true;
}

interface TranslatedNodeRecord {
  el: HTMLElement;
  originalHtml: string;
  originalText: string;
  bilingualEl?: HTMLElement;
  mode: 'replace' | 'bilingual';
  translatedText: string;
}

export class DomTranslator {
  private records = new Map<HTMLElement, TranslatedNodeRecord>();
  private queued = new Set<HTMLElement>();
  private observer: IntersectionObserver | null = null;
  private flushTimer: number | null = null;
  private pendingBatch: HTMLElement[] = [];
  private active = false;
  private showingOriginal = false;
  private idCounter = 0;

  constructor(
    private getSettings: () => MangaLensSettings,
    private transport: PlatformTransport,
    private onProgress: (deltaBlocks: number, inFlightDelta: number, err?: string) => void
  ) {}

  start(): void {
    this.active = true;
    this.showingOriginal = false;
    this.ensureObserver();
    this.scanDocument();
  }

  stop(): void {
    this.active = false;
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
    if (this.flushTimer !== null) {
      window.clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    this.pendingBatch = [];
    this.queued.clear();
  }

  restoreAll(): void {
    this.stop();
    for (const rec of this.records.values()) {
      this.restoreRecord(rec);
    }
    this.records.clear();
  }

  setShowOriginal(showOriginal: boolean): void {
    this.showingOriginal = showOriginal;
    for (const rec of this.records.values()) {
      if (showOriginal) {
        this.restoreRecord(rec);
      } else {
        this.applyTranslatedRecord(rec, this.getSettings().domDisplayMode);
      }
    }
  }

  updateDisplayMode(mode: 'replace' | 'bilingual'): void {
    if (this.showingOriginal) return;
    for (const rec of this.records.values()) {
      this.restoreRecord(rec);
      this.applyTranslatedRecord(rec, mode);
    }
  }

  scanDocument(root: ParentNode = document.body): void {
    if (!this.active || !root) return;
    this.ensureObserver();

    const candidates = root.querySelectorAll<HTMLElement>(BLOCK_SELECTORS);
    for (const el of candidates) {
      if (!this.isEligibleElement(el)) continue;
      if (this.records.has(el) || this.queued.has(el)) continue;
      this.queued.add(el);
      this.observer!.observe(el);
    }
  }

  private ensureObserver(): void {
    if (this.observer) return;
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          this.observer?.unobserve(el);
          if (!this.active || this.records.has(el)) continue;
          this.pendingBatch.push(el);
        }
        if (this.pendingBatch.length > 0 && this.flushTimer === null) {
          this.flushTimer = window.setTimeout(() => {
            this.flushTimer = null;
            void this.flushPendingBatch();
          }, 180);
        }
      },
      { rootMargin: '250px 0px' }
    );
  }

  private isEligibleElement(el: HTMLElement): boolean {
    if (SKIP_TAGS.has(el.tagName)) return false;
    if (el.isContentEditable) return false;
    if (el.closest('[data-mangalens-ignore="true"]')) return false;
    if (el.hasAttribute('data-mangalens-bilingual')) return false;

    // Avoid translating both parent and nested block child: only pick leaf-like text containers
    const hasNestedTextBlock = el.querySelector('p, h1, h2, h3, h4, h5, h6, li, blockquote, div');
    if (hasNestedTextBlock) return false;

    // For inline elements like span/a/button, skip if parent p/h1..h6/li will already handle it
    if (el.tagName === 'SPAN' || el.tagName === 'A') {
      const parentBlock = el.parentElement?.closest('p, h1, h2, h3, h4, h5, h6, li, blockquote, figcaption');
      if (parentBlock && !parentBlock.closest('[data-mangalens-ignore="true"]')) {
        return false;
      }
    }

    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;

    const text = el.innerText?.trim() ?? '';
    if (text.length < 3 || text.length > 2200) return false;
    return detectNeedsTranslation(text);
  }

  private async flushPendingBatch(): Promise<void> {
    if (!this.active || this.pendingBatch.length === 0) return;

    const batchEls = this.pendingBatch.splice(0, 14);
    const items: DomTextItem[] = [];
    const idMap = new Map<string, HTMLElement>();

    for (const el of batchEls) {
      if (!document.contains(el) || this.records.has(el)) continue;
      const text = el.innerText?.trim() ?? '';
      if (!detectNeedsTranslation(text)) continue;
      const id = `d${++this.idCounter}`;
      items.push({ id, text });
      idMap.set(id, el);
    }

    if (items.length === 0) return;

    const settings = this.getSettings();
    this.onProgress(0, 1);

    try {
      const translated = await translateDomBatchWithProvider(items, settings, this.transport);
      let appliedCount = 0;

      for (const res of translated) {
        const el = idMap.get(res.id);
        const text = res.translatedText?.trim();
        if (!el || !text || !document.contains(el)) continue;

        const record: TranslatedNodeRecord = {
          el,
          originalHtml: el.innerHTML,
          originalText: el.innerText,
          mode: settings.domDisplayMode,
          translatedText: text,
        };
        this.records.set(el, record);

        if (!this.showingOriginal) {
          this.applyTranslatedRecord(record, settings.domDisplayMode);
        }
        appliedCount++;
      }

      this.onProgress(appliedCount, -1);
    } catch (err) {
      this.onProgress(0, -1, err instanceof Error ? err.message : String(err));
    }

    if (this.pendingBatch.length > 0 && this.active) {
      void this.flushPendingBatch();
    }
  }

  private applyTranslatedRecord(rec: TranslatedNodeRecord, mode: 'replace' | 'bilingual'): void {
    rec.mode = mode;
    if (mode === 'replace') {
      if (rec.bilingualEl) {
        rec.bilingualEl.remove();
        rec.bilingualEl = undefined;
      }
      rec.el.setAttribute('data-mangalens-translated', '1');
      rec.el.textContent = rec.translatedText;
    } else {
      rec.el.innerHTML = rec.originalHtml;
      rec.el.setAttribute('data-mangalens-translated', '1');
      const sub = document.createElement('span');
      sub.setAttribute('data-mangalens-bilingual', '1');
      sub.setAttribute('data-mangalens-ignore', 'true');
      sub.textContent = rec.translatedText;
      sub.style.cssText =
        'display:block;margin-top:0.35em;padding-left:0.55em;border-left:2.5px solid #6366f1;opacity:0.94;font-weight:inherit;line-height:1.55;';
      rec.el.appendChild(sub);
      rec.bilingualEl = sub;
    }
  }

  private restoreRecord(rec: TranslatedNodeRecord): void {
    if (rec.bilingualEl) {
      rec.bilingualEl.remove();
      rec.bilingualEl = undefined;
    }
    rec.el.innerHTML = rec.originalHtml;
    rec.el.removeAttribute('data-mangalens-translated');
  }
}
