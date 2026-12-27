import { MangaLensEngine } from '../shared/engine';
import { blobToDataUrl, mergeSettings } from '../shared/transport';
import type {
  FetchImageResponse,
  HttpProxyRequest,
  HttpProxyResponse,
  MangaLensSettings,
  PlatformTransport,
} from '../shared/types';

// Userscript GM_* API declarations (supported by iOS Safari Userscripts, Stay, Tampermonkey, Violentmonkey)
declare function GM_xmlhttpRequest(details: {
  method?: string;
  url: string;
  headers?: Record<string, string>;
  data?: string;
  responseType?: 'text' | 'blob' | 'arraybuffer';
  timeout?: number;
  onload?: (res: { status: number; responseText?: string; response?: any; responseHeaders?: string }) => void;
  onerror?: (err: any) => void;
  ontimeout?: () => void;
}): void;

declare function GM_getValue<T>(key: string, defaultValue?: T): T;
declare function GM_setValue(key: string, value: unknown): void;
declare function GM_registerMenuCommand(name: string, callback: () => void): void;

const STORAGE_KEY = 'mangalens_userscript_settings_v1';

function hasGmXhr(): boolean {
  return typeof GM_xmlhttpRequest === 'function';
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

class UserscriptTransport implements PlatformTransport {
  readonly platformName = 'userscript' as const;
  private listeners = new Set<(s: MangaLensSettings) => void>();

  async loadSettings(): Promise<MangaLensSettings> {
    try {
      if (typeof GM_getValue === 'function') {
        const raw = GM_getValue<string | Partial<MangaLensSettings> | null>(STORAGE_KEY, null);
        if (typeof raw === 'string') return mergeSettings(JSON.parse(raw));
        if (raw && typeof raw === 'object') return mergeSettings(raw);
      }
    } catch {
      // fallback to localStorage
    }
    try {
      const local = localStorage.getItem(STORAGE_KEY);
      if (local) return mergeSettings(JSON.parse(local));
    } catch {
      // ignore
    }
    return mergeSettings();
  }

  async saveSettings(partial: Partial<MangaLensSettings>): Promise<MangaLensSettings> {
    const cur = await this.loadSettings();
    const next = mergeSettings({ ...cur, ...partial });
    const serialized = JSON.stringify(next);
    try {
      if (typeof GM_setValue === 'function') {
        GM_setValue(STORAGE_KEY, serialized);
      }
    } catch {
      // ignore
    }
    try {
      localStorage.setItem(STORAGE_KEY, serialized);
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
    if (!hasGmXhr()) {
      try {
        const res = await fetch(url);
        if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
        const blob = await res.blob();
        const dataUrl = await blobToDataUrl(blob);
        return { ok: true, dataUrl, mimeType: blob.type || 'image/jpeg' };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }

    return new Promise((resolve) => {
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        responseType: 'arraybuffer',
        timeout: 30000,
        onload: (res) => {
          if (res.status < 200 || res.status >= 300) {
            resolve({ ok: false, error: `HTTP ${res.status}` });
            return;
          }
          const mimeMatch = res.responseHeaders?.match(/content-type:\s*([^;\r\n]+)/i);
          const mimeType = mimeMatch?.[1]?.trim() || 'image/jpeg';

          if (res.response instanceof ArrayBuffer) {
            const b64 = arrayBufferToBase64(res.response);
            resolve({ ok: true, mimeType, dataUrl: `data:${mimeType};base64,${b64}` });
          } else if (res.response instanceof Blob) {
            void blobToDataUrl(res.response)
              .then((dataUrl) => resolve({ ok: true, mimeType: res.response.type || mimeType, dataUrl }))
              .catch((err) => resolve({ ok: false, error: String(err) }));
          } else {
            resolve({ ok: false, error: '無法解析圖片二進位資料' });
          }
        },
        onerror: () => resolve({ ok: false, error: 'GM_xmlhttpRequest 跨網域抓圖失敗' }),
        ontimeout: () => resolve({ ok: false, error: '抓圖逾時' }),
      });
    });
  }

  async httpRequest(req: HttpProxyRequest): Promise<HttpProxyResponse> {
    if (!hasGmXhr()) {
      try {
        const res = await fetch(req.url, {
          method: req.method ?? 'GET',
          headers: req.headers,
          body: req.body,
        });
        const text = await res.text();
        return { ok: res.ok, status: res.status, text };
      } catch (err) {
        return { ok: false, status: 0, text: '', error: err instanceof Error ? err.message : String(err) };
      }
    }

    return new Promise((resolve) => {
      GM_xmlhttpRequest({
        method: req.method ?? 'GET',
        url: req.url,
        headers: req.headers,
        data: req.body,
        responseType: 'text',
        timeout: req.timeoutMs ?? 48000,
        onload: (res) => {
          resolve({
            ok: res.status >= 200 && res.status < 300,
            status: res.status,
            text: res.responseText ?? '',
          });
        },
        onerror: () => resolve({ ok: false, status: 0, text: '', error: '網路請求失敗' }),
        ontimeout: () => resolve({ ok: false, status: 0, text: '', error: 'API 請求逾時' }),
      });
    });
  }
}

const win = window as unknown as { __MANGALENS_ENGINE__?: MangaLensEngine };

if (window.self === window.top && !win.__MANGALENS_ENGINE__) {
  const transport = new UserscriptTransport();
  const engine = new MangaLensEngine(transport);
  win.__MANGALENS_ENGINE__ = engine;
  void engine.init();

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('開啟／關閉自動翻譯', () => void engine.toggleEnabled());
    GM_registerMenuCommand('立即掃描目前畫面', () => engine.scanNow());
    GM_registerMenuCommand('切換原圖／譯文對照', () => engine.toggleShowOriginal());
    GM_registerMenuCommand('開啟 MangaLens 設定面板', () => engine.openSettings());
  }
}
