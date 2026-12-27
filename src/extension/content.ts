import { MangaLensEngine } from '../shared/engine';
import { mergeSettings } from '../shared/transport';
import type {
  FetchImageResponse,
  HttpProxyRequest,
  HttpProxyResponse,
  MangaLensSettings,
  PlatformTransport,
} from '../shared/types';

const STORAGE_KEY = 'mangalens_settings';

class ChromeExtensionTransport implements PlatformTransport {
  readonly platformName = 'chrome-extension' as const;

  async loadSettings(): Promise<MangaLensSettings> {
    const res = await chrome.storage.local.get(STORAGE_KEY);
    return mergeSettings(res[STORAGE_KEY] as Partial<MangaLensSettings> | undefined);
  }

  async saveSettings(partial: Partial<MangaLensSettings>): Promise<MangaLensSettings> {
    const current = await this.loadSettings();
    const next = mergeSettings({ ...current, ...partial });
    await chrome.storage.local.set({ [STORAGE_KEY]: next });
    return next;
  }

  onSettingsChanged(cb: (settings: MangaLensSettings) => void): () => void {
    const handler = (
      changes: Record<string, chrome.storage.StorageChange>,
      area: string
    ) => {
      if (area === 'local' && changes[STORAGE_KEY]?.newValue) {
        cb(mergeSettings(changes[STORAGE_KEY].newValue as Partial<MangaLensSettings>));
      }
    };
    chrome.storage.onChanged.addListener(handler);
    return () => chrome.storage.onChanged.removeListener(handler);
  }

  async fetchImageAsDataUrl(url: string): Promise<FetchImageResponse> {
    try {
      const resp = await chrome.runtime.sendMessage({ type: 'ML_FETCH_IMAGE', url });
      return (resp as FetchImageResponse) ?? { ok: false, error: 'Background 無回應' };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  async httpRequest(payload: HttpProxyRequest): Promise<HttpProxyResponse> {
    try {
      const resp = await chrome.runtime.sendMessage({ type: 'ML_HTTP_REQUEST', payload });
      return (
        (resp as HttpProxyResponse) ?? { ok: false, status: 0, text: '', error: 'Background 無回應' }
      );
    } catch (err) {
      return {
        ok: false,
        status: 0,
        text: '',
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}

// Guard against duplicate injection
const win = window as unknown as { __MANGALENS_ENGINE__?: MangaLensEngine };

if (window.self === window.top && !win.__MANGALENS_ENGINE__) {
  const transport = new ChromeExtensionTransport();
  const engine = new MangaLensEngine(transport);
  win.__MANGALENS_ENGINE__ = engine;
  void engine.init();

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg !== 'object') return false;

    switch (msg.type) {
      case 'ML_CMD_TOGGLE':
        void engine.toggleEnabled().then(() => sendResponse({ ok: true }));
        return true;
      case 'ML_CMD_SCAN_NOW':
        engine.scanNow();
        sendResponse({ ok: true });
        return false;
      case 'ML_CMD_TOGGLE_ORIGINAL':
        engine.toggleShowOriginal();
        sendResponse({ ok: true });
        return false;
      case 'ML_CMD_TRANSLATE_IMAGE':
        engine.translateLastRightClickedImage(msg.srcUrl);
        sendResponse({ ok: true });
        return false;
      case 'ML_CMD_CLEAR_CACHE':
        void engine.clearCacheAndRetranslate().then(() => sendResponse({ ok: true }));
        return true;
      case 'ML_CMD_GET_STATUS':
        sendResponse({
          ok: true,
          settings: engine.getSettings(),
          stats: engine.getStats(),
        });
        return false;
      default:
        return false;
    }
  });
}
