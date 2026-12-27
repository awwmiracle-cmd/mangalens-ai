import { testProviderConnection } from '../shared/providers';
import { mergeSettings } from '../shared/transport';
import {
  PROVIDER_DEFAULTS,
  type HttpProxyRequest,
  type HttpProxyResponse,
  type MangaLensSettings,
  type PlatformTransport,
  type ProviderId,
} from '../shared/types';

const STORAGE_KEY = 'mangalens_settings';

const popupTransport: PlatformTransport = {
  platformName: 'chrome-extension',
  async loadSettings() {
    const res = await chrome.storage.local.get(STORAGE_KEY);
    return mergeSettings(res[STORAGE_KEY]);
  },
  async saveSettings(partial) {
    const cur = await this.loadSettings();
    const next = mergeSettings({ ...cur, ...partial });
    await chrome.storage.local.set({ [STORAGE_KEY]: next });
    return next;
  },
  async fetchImageAsDataUrl(url) {
    return chrome.runtime.sendMessage({ type: 'ML_FETCH_IMAGE', url });
  },
  async httpRequest(payload: HttpProxyRequest): Promise<HttpProxyResponse> {
    return chrome.runtime.sendMessage({ type: 'ML_HTTP_REQUEST', payload });
  },
};

function $<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

function showFeedback(text: string, ok: boolean): void {
  const el = $<HTMLDivElement>('feedback');
  el.hidden = false;
  el.className = `feedback ${ok ? 'ok' : 'err'}`;
  el.textContent = text;
}

function updateProviderVisibility(provider: ProviderId): void {
  const info = PROVIDER_DEFAULTS[provider];
  $<HTMLDivElement>('customUrlField').hidden = provider !== 'openai-compatible';
  $<HTMLDivElement>('apiKeyField').hidden = provider === 'demo';
  $<HTMLDivElement>('modelField').hidden = provider === 'demo';

  const datalist = $<HTMLDataListElement>('modelSuggestions');
  datalist.innerHTML = info.models.map((m) => `<option value="${m}"></option>`).join('');
  $<HTMLInputElement>('model').placeholder = info.defaultModel;
}

async function sendToActiveTab(message: Record<string, unknown>): Promise<any> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return null;
  try {
    return await chrome.tabs.sendMessage(tab.id, message);
  } catch {
    return null;
  }
}

function readFormSettings(): Partial<MangaLensSettings> {
  return {
    enabled: $<HTMLInputElement>('enabledToggle').checked,
    provider: $<HTMLSelectElement>('provider').value as ProviderId,
    customBaseUrl: $<HTMLInputElement>('customBaseUrl').value.trim(),
    apiKey: $<HTMLInputElement>('apiKey').value.trim(),
    model: $<HTMLInputElement>('model').value.trim(),
    style: $<HTMLSelectElement>('style').value as MangaLensSettings['style'],
    scope: $<HTMLSelectElement>('scope').value as MangaLensSettings['scope'],
    orientationPref: $<HTMLSelectElement>('orientationPref').value as MangaLensSettings['orientationPref'],
    domDisplayMode: $<HTMLSelectElement>('domDisplayMode').value as MangaLensSettings['domDisplayMode'],
    incognitoMode: $<HTMLInputElement>('incognitoMode').checked,
    translateSfx: $<HTMLInputElement>('translateSfx').checked,
    showFloatingPill: $<HTMLInputElement>('showFloatingPill').checked,
  };
}

function fillForm(s: MangaLensSettings): void {
  $<HTMLInputElement>('enabledToggle').checked = s.enabled;
  $<HTMLSelectElement>('provider').value = s.provider;
  $<HTMLInputElement>('customBaseUrl').value = s.customBaseUrl;
  $<HTMLInputElement>('apiKey').value = s.apiKey;
  $<HTMLInputElement>('model').value = s.model;
  $<HTMLSelectElement>('style').value = s.style;
  $<HTMLSelectElement>('scope').value = s.scope;
  $<HTMLSelectElement>('orientationPref').value = s.orientationPref;
  $<HTMLSelectElement>('domDisplayMode').value = s.domDisplayMode;
  $<HTMLInputElement>('incognitoMode').checked = s.incognitoMode;
  $<HTMLInputElement>('translateSfx').checked = s.translateSfx;
  $<HTMLInputElement>('showFloatingPill').checked = s.showFloatingPill;
  updateProviderVisibility(s.provider);
}

async function initPopup(): Promise<void> {
  const settings = await popupTransport.loadSettings();
  fillForm(settings);

  // Pull live stats from the active tab if content script is active
  const status = await sendToActiveTab({ type: 'ML_CMD_GET_STATUS' });
  if (status?.ok && status.stats) {
    $<HTMLElement>('statImages').textContent = String(status.stats.imagesTranslated ?? 0);
    $<HTMLElement>('statRegions').textContent = String(status.stats.regionsTranslated ?? 0);
    $<HTMLElement>('statBlocks').textContent = String(status.stats.textBlocksTranslated ?? 0);
    $<HTMLElement>('statCache').textContent = String(status.stats.cacheHits ?? 0);
  }

  $<HTMLSelectElement>('provider').addEventListener('change', () => {
    const prov = $<HTMLSelectElement>('provider').value as ProviderId;
    updateProviderVisibility(prov);
    $<HTMLInputElement>('model').value = PROVIDER_DEFAULTS[prov].defaultModel;
  });

  $<HTMLInputElement>('enabledToggle').addEventListener('change', async () => {
    const saved = await popupTransport.saveSettings(readFormSettings());
    showFeedback(saved.enabled ? '已開啟即時翻譯！' : '已暫停即時翻譯。', true);
  });

  $<HTMLButtonElement>('saveBtn').addEventListener('click', async () => {
    await popupTransport.saveSettings(readFormSettings());
    showFeedback('設定已儲存並同步至目前分頁！', true);
  });

  $<HTMLButtonElement>('testBtn').addEventListener('click', async () => {
    const saved = await popupTransport.saveSettings(readFormSettings());
    showFeedback('正在連線測試 API…', true);
    const res = await testProviderConnection(saved, popupTransport);
    showFeedback(res.message, res.ok);
  });

  $<HTMLButtonElement>('scanNowBtn').addEventListener('click', async () => {
    const res = await sendToActiveTab({ type: 'ML_CMD_SCAN_NOW' });
    if (res?.ok) {
      showFeedback('已觸發掃描目前畫面圖片與外語文字！', true);
    } else {
      showFeedback('此分頁無法執行翻譯（例如 chrome:// 系統頁面）。請切換到一般網頁或漫畫網站再試。', false);
    }
  });

  $<HTMLButtonElement>('toggleOriginalBtn').addEventListener('click', async () => {
    await sendToActiveTab({ type: 'ML_CMD_TOGGLE_ORIGINAL' });
  });

  $<HTMLButtonElement>('clearCacheBtn').addEventListener('click', async () => {
    await sendToActiveTab({ type: 'ML_CMD_CLEAR_CACHE' });
    showFeedback('已清除此分頁快取並準備重新翻譯。', true);
  });
}

void initPopup();
