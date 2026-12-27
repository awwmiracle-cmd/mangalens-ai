// src/shared/types.ts
var PROVIDER_DEFAULTS = {
  gemini: {
    label: "Google Gemini\uFF08\u63A8\u85A6\u30FB\u6F2B\u756B\u6700\u6E96\uFF09",
    defaultModel: "gemini-3.5-flash-lite",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    models: ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.6-flash"]
  },
  openai: {
    label: "OpenAI Vision",
    defaultModel: "gpt-4o-mini",
    baseUrl: "https://api.openai.com/v1",
    models: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini"]
  },
  "openai-compatible": {
    label: "\u81EA\u8A02 OpenAI \u76F8\u5BB9\u7AEF\u9EDE\uFF08OpenRouter / \u672C\u5730\uFF09",
    defaultModel: "google/gemini-3.5-flash-lite",
    baseUrl: "https://openrouter.ai/api/v1",
    models: []
  },
  demo: {
    label: "\u5167\u5EFA\u9AD4\u9A57\u6A21\u5F0F\uFF08\u514D API Key\u30FB\u793A\u7BC4\u9801\u7528\uFF09",
    defaultModel: "mangalens-demo-v1",
    baseUrl: "",
    models: ["mangalens-demo-v1"]
  }
};
var DEFAULT_SETTINGS = {
  enabled: false,
  provider: "gemini",
  apiKey: "",
  model: PROVIDER_DEFAULTS.gemini.defaultModel,
  customBaseUrl: PROVIDER_DEFAULTS["openai-compatible"].baseUrl,
  style: "zh-TW",
  scope: "both",
  domDisplayMode: "replace",
  orientationPref: "auto",
  translateSfx: true,
  autoScanScroll: true,
  showFloatingPill: true,
  minImageSize: 150,
  maxConcurrency: 2,
  showOriginalOnHover: true,
  fontScale: 1,
  incognitoMode: true
};

// src/shared/transport.ts
var DEPRECATED_GEMINI_MODELS = /* @__PURE__ */ new Set([
  "gemini-2.5-flash",
  "gemini-2.0-flash",
  "gemini-2.0-flash-exp",
  "gemini-1.5-flash",
  "gemini-1.5-pro"
]);
function mergeSettings(raw) {
  const merged = {
    ...DEFAULT_SETTINGS,
    ...raw ?? {}
  };
  if (merged.provider === "gemini" && DEPRECATED_GEMINI_MODELS.has(merged.model.trim())) {
    merged.model = PROVIDER_DEFAULTS.gemini.defaultModel;
  }
  if (!merged.model && merged.provider && PROVIDER_DEFAULTS[merged.provider]) {
    merged.model = PROVIDER_DEFAULTS[merged.provider].defaultModel;
  }
  return merged;
}

// src/extension/background.ts
var STORAGE_KEY = "mangalens_settings";
function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 32768;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}
async function fetchImageDataUrl(url) {
  try {
    let res;
    try {
      res = await fetch(url, { credentials: "include" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch {
      res = await fetch(url, { credentials: "omit" });
    }
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    const mimeType = res.headers.get("content-type")?.split(";")[0]?.trim() || "image/jpeg";
    const buf = await res.arrayBuffer();
    const b64 = arrayBufferToBase64(buf);
    return {
      ok: true,
      mimeType,
      dataUrl: `data:${mimeType};base64,${b64}`
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}
async function proxyHttpRequest(req) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), req.timeoutMs ?? 48e3);
  try {
    const res = await fetch(req.url, {
      method: req.method ?? "GET",
      headers: req.headers,
      body: req.body,
      signal: controller.signal
    });
    const text = await res.text();
    return { ok: res.ok, status: res.status, text };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      text: "",
      error: err instanceof Error ? err.message : String(err)
    };
  } finally {
    clearTimeout(timer);
  }
}
async function updateBadgeFromSettings(settings) {
  if (!chrome.action?.setBadgeText) return;
  const s = settings ? mergeSettings(settings) : mergeSettings((await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY]);
  await chrome.action.setBadgeText({ text: s.enabled ? "\u8B6F" : "" }).catch(() => {
  });
  await chrome.action.setBadgeBackgroundColor({ color: "#4f46e5" }).catch(() => {
  });
}
chrome.runtime.onInstalled.addListener(() => {
  if (chrome.contextMenus?.removeAll) {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: "mangalens-translate-image",
        title: "MangaLens\uFF1A\u7FFB\u8B6F\u9019\u5F35\u5716\u7247\uFF08\u7E41\u9AD4\u4E2D\u6587\uFF09",
        contexts: ["image"]
      });
      chrome.contextMenus.create({
        id: "mangalens-toggle-page",
        title: "MangaLens\uFF1A\u958B\u555F\uFF0F\u95DC\u9589\u5168\u9801\u81EA\u52D5\u7FFB\u8B6F",
        contexts: ["page", "selection"]
      });
      chrome.contextMenus.create({
        id: "mangalens-toggle-original",
        title: "MangaLens\uFF1A\u5207\u63DB\u539F\u5716\uFF0F\u8B6F\u6587\u5C0D\u7167",
        contexts: ["page", "image"]
      });
    });
  }
  void updateBadgeFromSettings();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[STORAGE_KEY]) {
    void updateBadgeFromSettings(changes[STORAGE_KEY].newValue);
  }
});
if (chrome.contextMenus?.onClicked) {
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (!tab?.id) return;
    const tabId = tab.id;
    if (info.menuItemId === "mangalens-translate-image") {
      chrome.tabs.sendMessage(tabId, {
        type: "ML_CMD_TRANSLATE_IMAGE",
        srcUrl: info.srcUrl
      }).catch(() => {
      });
    } else if (info.menuItemId === "mangalens-toggle-page") {
      chrome.tabs.sendMessage(tabId, { type: "ML_CMD_TOGGLE" }).catch(() => {
      });
    } else if (info.menuItemId === "mangalens-toggle-original") {
      chrome.tabs.sendMessage(tabId, { type: "ML_CMD_TOGGLE_ORIGINAL" }).catch(() => {
      });
    }
  });
}
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== "object") return false;
  if (msg.type === "ML_FETCH_IMAGE") {
    void fetchImageDataUrl(String(msg.url ?? "")).then(sendResponse);
    return true;
  }
  if (msg.type === "ML_HTTP_REQUEST") {
    void proxyHttpRequest(msg.payload).then(sendResponse);
    return true;
  }
  return false;
});
