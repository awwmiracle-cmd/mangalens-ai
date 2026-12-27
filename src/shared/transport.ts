import {
  DEFAULT_SETTINGS,
  PROVIDER_DEFAULTS,
  type FetchImageResponse,
  type HttpProxyRequest,
  type HttpProxyResponse,
  type MangaLensSettings,
  type PlatformTransport,
} from './types';

const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-2.0-flash-exp',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
]);

export function mergeSettings(raw?: Partial<MangaLensSettings> | null): MangaLensSettings {
  const merged: MangaLensSettings = {
    ...DEFAULT_SETTINGS,
    ...(raw ?? {}),
  };
  if (merged.provider === 'gemini' && DEPRECATED_GEMINI_MODELS.has(merged.model.trim())) {
    merged.model = PROVIDER_DEFAULTS.gemini.defaultModel;
  }
  if (!merged.model && merged.provider && PROVIDER_DEFAULTS[merged.provider]) {
    merged.model = PROVIDER_DEFAULTS[merged.provider].defaultModel;
  }
  return merged;
}

const LOCAL_STORAGE_KEY = 'mangalens_settings_v1';

/**
 * Browser-direct transport used in the standalone Interactive Demo / Test Bench.
 * Supports local same-origin images, data/blob URLs, and direct API calls (Gemini / OpenRouter / OpenAI).
 */
export class DirectBrowserTransport implements PlatformTransport {
  readonly platformName = 'demo-browser' as const;
  private listeners = new Set<(s: MangaLensSettings) => void>();
  private defaultsOverride: Partial<MangaLensSettings>;

  constructor(defaultsOverride: Partial<MangaLensSettings> = {}) {
    this.defaultsOverride = defaultsOverride;
  }

  async loadSettings(): Promise<MangaLensSettings> {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (saved) {
        return mergeSettings({ ...this.defaultsOverride, ...JSON.parse(saved) });
      }
    } catch {
      // ignore storage failure
    }
    return mergeSettings(this.defaultsOverride);
  }

  async saveSettings(partial: Partial<MangaLensSettings>): Promise<MangaLensSettings> {
    const current = await this.loadSettings();
    const next = mergeSettings({ ...current, ...partial });
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    for (const cb of this.listeners) cb(next);
    return next;
  }

  onSettingsChanged(cb: (settings: MangaLensSettings) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  async fetchImageAsDataUrl(url: string): Promise<FetchImageResponse> {
    try {
      const res = await fetch(url);
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
      const blob = await res.blob();
      const dataUrl = await blobToDataUrl(blob);
      return { ok: true, dataUrl, mimeType: blob.type || 'image/png' };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async httpRequest(req: HttpProxyRequest): Promise<HttpProxyResponse> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), req.timeoutMs ?? 45000);
    try {
      const res = await fetch(req.url, {
        method: req.method ?? 'GET',
        headers: req.headers,
        body: req.body,
        signal: controller.signal,
      });
      const text = await res.text();
      return { ok: res.ok, status: res.status, text };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        text: '',
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob'));
    reader.readAsDataURL(blob);
  });
}
