import { mergeSettings } from '../shared/transport';
import type {
  FetchImageResponse,
  HttpProxyRequest,
  HttpProxyResponse,
  MangaLensSettings,
} from '../shared/types';

const STORAGE_KEY = 'mangalens_settings';

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function fetchImageDataUrl(url: string): Promise<FetchImageResponse> {
  try {
    let res: Response;
    try {
      res = await fetch(url, { credentials: 'include' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch {
      res = await fetch(url, { credentials: 'omit' });
    }

    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }

    const mimeType = res.headers.get('content-type')?.split(';')[0]?.trim() || 'image/jpeg';
    const buf = await res.arrayBuffer();
    const b64 = arrayBufferToBase64(buf);
    return {
      ok: true,
      mimeType,
      dataUrl: `data:${mimeType};base64,${b64}`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function proxyHttpRequest(req: HttpProxyRequest): Promise<HttpProxyResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), req.timeoutMs ?? 48000);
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

async function updateBadgeFromSettings(settings?: Partial<MangaLensSettings>): Promise<void> {
  if (!chrome.action?.setBadgeText) return;
  const s = settings
    ? mergeSettings(settings)
    : mergeSettings((await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY]);

  await chrome.action.setBadgeText({ text: s.enabled ? '譯' : '' }).catch(() => {});
  await chrome.action.setBadgeBackgroundColor({ color: '#4f46e5' }).catch(() => {});
}

chrome.runtime.onInstalled.addListener(() => {
  // Firefox for Android does not expose contextMenus; guard safely
  if (chrome.contextMenus?.removeAll) {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: 'mangalens-translate-image',
        title: 'MangaLens：翻譯這張圖片（繁體中文）',
        contexts: ['image'],
      });
      chrome.contextMenus.create({
        id: 'mangalens-toggle-page',
        title: 'MangaLens：開啟／關閉全頁自動翻譯',
        contexts: ['page', 'selection'],
      });
      chrome.contextMenus.create({
        id: 'mangalens-toggle-original',
        title: 'MangaLens：切換原圖／譯文對照',
        contexts: ['page', 'image'],
      });
    });
  }

  void updateBadgeFromSettings();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[STORAGE_KEY]) {
    void updateBadgeFromSettings(changes[STORAGE_KEY].newValue);
  }
});

if (chrome.contextMenus?.onClicked) {
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (!tab?.id) return;
    const tabId = tab.id;

    if (info.menuItemId === 'mangalens-translate-image') {
      chrome.tabs
        .sendMessage(tabId, {
          type: 'ML_CMD_TRANSLATE_IMAGE',
          srcUrl: info.srcUrl,
        })
        .catch(() => {});
    } else if (info.menuItemId === 'mangalens-toggle-page') {
      chrome.tabs.sendMessage(tabId, { type: 'ML_CMD_TOGGLE' }).catch(() => {});
    } else if (info.menuItemId === 'mangalens-toggle-original') {
      chrome.tabs.sendMessage(tabId, { type: 'ML_CMD_TOGGLE_ORIGINAL' }).catch(() => {});
    }
  });
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return false;

  if (msg.type === 'ML_FETCH_IMAGE') {
    void fetchImageDataUrl(String(msg.url ?? '')).then(sendResponse);
    return true;
  }

  if (msg.type === 'ML_HTTP_REQUEST') {
    void proxyHttpRequest(msg.payload as HttpProxyRequest).then(sendResponse);
    return true;
  }

  return false;
});
