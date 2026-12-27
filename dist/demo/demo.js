"use strict";
(() => {
  // src/shared/cache.ts
  var DB_NAME = "mangalens_cache_v1";
  var STORE_NAME = "image_translations";
  var MAX_ENTRIES = 240;
  var TranslationCache = class {
    mem = /* @__PURE__ */ new Map();
    dbPromise = null;
    incognito = true;
    setIncognito(enabled) {
      this.incognito = enabled;
      if (enabled) {
        void this.purgeDiskCache();
      }
    }
    isIncognito() {
      return this.incognito;
    }
    openDb() {
      if (this.dbPromise) return this.dbPromise;
      if (typeof indexedDB === "undefined") {
        this.dbPromise = Promise.resolve(null);
        return this.dbPromise;
      }
      this.dbPromise = new Promise((resolve) => {
        try {
          const req = indexedDB.open(DB_NAME, 1);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
              const store = db.createObjectStore(STORE_NAME, { keyPath: "key" });
              store.createIndex("updatedAt", "updatedAt", { unique: false });
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
      return this.dbPromise;
    }
    async get(key) {
      const hit = this.mem.get(key);
      if (hit) return { ...hit, fromCache: true };
      if (this.incognito) return null;
      const db = await this.openDb();
      if (!db) return null;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, "readonly");
          const store = tx.objectStore(STORE_NAME);
          const req = store.get(key);
          req.onsuccess = () => {
            const rec = req.result;
            if (rec?.value) {
              this.mem.set(key, rec.value);
              resolve({ ...rec.value, fromCache: true });
            } else {
              resolve(null);
            }
          };
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }
    async set(key, value) {
      this.mem.set(key, value);
      if (this.mem.size > (this.incognito ? 40 : MAX_ENTRIES)) {
        const oldestKey = this.mem.keys().next().value;
        if (oldestKey) this.mem.delete(oldestKey);
      }
      if (this.incognito) return;
      const db = await this.openDb();
      if (!db) return;
      await new Promise((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, "readwrite");
          const store = tx.objectStore(STORE_NAME);
          store.put({ key, value, updatedAt: Date.now() });
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    async purgeDiskCache() {
      if (typeof indexedDB === "undefined") return;
      try {
        const db = await this.openDb();
        if (db) {
          await new Promise((resolve) => {
            try {
              const tx = db.transaction(STORE_NAME, "readwrite");
              tx.objectStore(STORE_NAME).clear();
              tx.oncomplete = () => resolve();
              tx.onerror = () => resolve();
            } catch {
              resolve();
            }
          });
        }
      } catch {
      }
    }
    async clear() {
      this.mem.clear();
      await this.purgeDiskCache();
    }
  };
  function hashString(input) {
    let hash = 2166136261;
    for (let i = 0; i < input.length; i++) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  // src/shared/prompts.ts
  function getStyleDirective(style) {
    switch (style) {
      case "zh-TW":
        return [
          "\u76EE\u6A19\u8A9E\u8A00\uFF1A\u9053\u5730\u300C\u53F0\u7063\u7E41\u9AD4\u4E2D\u6587\u300D\uFF08\u6B63\u9AD4\u4E2D\u6587\uFF0C\u7B26\u5408\u53F0\u7063\u6B63\u5F0F\u51FA\u7248\u6F2B\u756B\u8207\u65E5\u5E38\u7528\u8A9E\uFF09\u3002",
          "\u7528\u8A5E\u7FD2\u6163\uFF1A\u4F7F\u7528\u53F0\u7063\u6163\u7528\u8A9E\u5F59\uFF08\u4F8B\u5982\uFF1A\u6C92\u8FA6\u6CD5\u3001\u62DC\u8A17\u3001\u641E\u4EC0\u9EBC\u9B3C\u3001\u592A\u626F\u4E86\u5427\u3001\u767D\u7661\u3001\u7B28\u86CB\u3001\u6C92\u554F\u984C\u3001\u5F71\u7247\u3001\u8EDF\u9AD4\u3001\u87A2\u5E55\u3001\u624B\u6A5F\uFF09\uFF0C\u907F\u514D\u5927\u9678\u7528\u8A9E\u6216\u6E2F\u5F0F\u53E3\u8A9E\u3002",
          "\u8A9E\u6C23\u8207\u6A19\u9EDE\uFF1A\u4F9D\u89D2\u8272\u60C5\u7DD2\u4FDD\u7559\u71B1\u8840\u3001\u5410\u69FD\u3001\u9A5A\u8A1D\u3001\u6EAB\u67D4\u6216\u53CD\u6D3E\u8A9E\u6C23\uFF0C\u4F7F\u7528\u5168\u5F62\u4E2D\u6587\u6A19\u9EDE\uFF08\uFF01\u3001\uFF1F\u3001\u2026\u2026\u3001\u2014\u2014\u3001\u300C\u300D\uFF09\uFF0C\u7D50\u5C3E\u53EF\u7701\u7565\u53E5\u865F\u4EE5\u7B26\u5408\u6F2B\u756B\u5C0D\u767D\u7F8E\u611F\u3002"
        ].join("\n");
      case "zh-HK-written":
        return [
          "\u76EE\u6A19\u8A9E\u8A00\uFF1A\u81EA\u7136\u6D41\u66A2\u7684\u300C\u9999\u6E2F\u7E41\u9AD4\u4E2D\u6587\u66F8\u9762\u8A9E\u300D\u3002",
          "\u7528\u8A5E\u7FD2\u6163\uFF1A\u7B26\u5408\u9999\u6E2F\u5E38\u898B\u66F8\u9762\u8B6F\u6CD5\u8207\u7FD2\u6163\u7528\u8A9E\uFF0C\u4F7F\u7528\u6A19\u6E96\u7E41\u9AD4\u5B57\u8207\u5168\u5F62\u4E2D\u6587\u6A19\u9EDE\u3002",
          "\u8A9E\u6C23\u81EA\u7136\u7CBE\u7149\uFF0C\u9069\u5408\u6F2B\u756B\u5C0D\u767D\u8207\u7DB2\u9801\u6587\u7AE0\u95B1\u8B80\u3002"
        ].join("\n");
      case "zh-HK-cantonese":
        return [
          "\u76EE\u6A19\u8A9E\u8A00\uFF1A\u5730\u9053\u8CBC\u5730\u7684\u300C\u9999\u6E2F\u5EE3\u6771\u8A71\u53E3\u8A9E\u7E41\u9AD4\u4E2D\u6587\u300D\uFF08\u6E2F\u6F2B\u98A8\u683C\uFF09\u3002",
          "\u7528\u8A5E\u7FD2\u6163\uFF1A\u81EA\u7136\u904B\u7528\u5EE3\u6771\u8A71\u53E3\u8A9E\u8A5E\u5F59\uFF08\u4F8B\u5982\uFF1A\u5514\u4FC2\u5569\u3001\u641E\u54A9\u5440\u3001\u9EDE\u7B97\u597D\u3001\u52C1\u5440\u3001\u6536\u76AE\u5566\u3001\u7121\u554F\u984C\u3001\u4F62\u3001\u55BA\u3001\u5605\u3001\u5481\uFF09\uFF0C\u65C1\u767D\u6216\u6B63\u5F0F\u544A\u793A\u5247\u4FDD\u6301\u6E05\u6670\u66F8\u9762\u7E41\u9AD4\u3002",
          "\u8B93\u6F2B\u756B\u89D2\u8272\u5C0D\u8A71\u751F\u52D5\u50B3\u795E\uFF0C\u9577\u5EA6\u7CBE\u7C21\u65B9\u4FBF\u6392\u5165\u5C0D\u767D\u6846\u3002"
        ].join("\n");
    }
  }
  function buildVisionSystemPrompt(style, translateSfx) {
    return `\u4F60\u662F\u9AD8\u901F\u7CBE\u6E96\u7684\u300C\u6F2B\u756B\u5D4C\u5B57\u8207\u8996\u89BA\u7FFB\u8B6F\u5F15\u64CE\u300D\u3002\u5075\u6E2C\u5716\u4E2D\u6240\u6709\u975E\u7E41\u9AD4\u4E2D\u6587\u7684\u5916\u8A9E\u6587\u5B57\u5340\u57DF\uFF0C\u8F38\u51FA\u7CBE\u7C21 JSON \u4F9B\u7A0B\u5F0F\u539F\u4F4D\u62B9\u5B57\u8207\u6392\u7248\u3002

${getStyleDirective(style)}

\u6838\u5FC3\u898F\u5247\uFF1A
1. **\u5408\u4F75\u540C\u4E00\u5C0D\u767D\u6846**\uFF1A\u540C\u4E00\u6C23\u6CE1\u6216\u65C1\u767D\u6846\u5167\u6240\u6709\u6587\u5B57\u5408\u4F75\u6210 1 \u7B46\u3002
2. **\u7CBE\u6E96\u5EA7\u6A19 b\uFF08box_2d\uFF09**\uFF1A\`[ymin, xmin, ymax, xmax]\`\uFF080\uFF5E1000 \u6574\u6578\uFF09\uFF0C\u5FC5\u9808\u5B8C\u6574\u5305\u8986\u8A72\u5C0D\u767D\u6846\u5167\u6240\u6709\u539F\u6587\uFF08\u542B\u65E5\u6587\u632F\u5047\u540D/\u3075\u308A\u304C\u306A\uFF09\uFF0C\u8CBC\u8FD1\u6587\u5B57\u5916\u7DE3\u4F46\u76E1\u91CF\u4E0D\u58D3\u5230\u6C23\u6CE1\u9ED1\u8272\u5916\u6846\u3002
3. **\u7CBE\u7C21\u6B04\u4F4D**\uFF1A
   - \`b\`: \`[ymin, xmin, ymax, xmax]\`
   - \`t\`: \u7E41\u9AD4\u4E2D\u6587\u8B6F\u6587\uFF08\u7CBE\u7149\u8CBC\u5408\u539F\u5B57\u5BC6\u5EA6\uFF0C\u907F\u514D\u6490\u7206\u6C23\u6CE1\uFF09
   - \`o\`: \u539F\u6587\uFF08\u7C21\u77ED\u4FDD\u7559\uFF09
   - \`d\`: \u65B9\u5411 \`"v"\`\uFF08\u65E5\u5F0F\u76F4\u6392\uFF09\u6216 \`"h"\`\uFF08\u6A6B\u6392\uFF09
   - \`k\`: \u985E\u578B \`"b"\`\uFF08\u5C0D\u767D\u6C23\u6CE1\uFF09\u3001\`"n"\`\uFF08\u65B9\u5F62\u65C1\u767D\u6846\uFF09\u3001\`"s"\`\uFF08\u64EC\u8072\u8A5E SFX${translateSfx ? "\uFF0C\u8B6F\u70BA\u7C21\u77ED\u4E2D\u6587\u64EC\u8072\u8A5E" : "\uFF0C\u4F7F\u7528\u8005\u5DF2\u95DC\u9589\u8ACB\u7565\u904E\u4E0D\u8F38\u51FA"}\uFF09\u3001\`"g"\`\uFF08\u62DB\u724C/UI/\u5176\u4ED6\uFF09
   - \`f\`: \u98A8\u683C \`"d"\`\uFF08\u4E00\u822C\u5C0D\u767D\uFF09\u3001\`"b"\`\uFF08\u5927\u558A\u7C97\u9AD4/\u64EC\u8072\uFF09\u3001\`"r"\`\uFF08\u65C1\u767D\u660E\u9AD4\uFF09\u3001\`"h"\`\uFF08\u624B\u5BEB/\u5C0F\u5B57\uFF09
   - \`c\`: \u5B57\u8272 Hex\uFF08\u5982 \`"#111111"\` \u6216 \`"#ffffff"\`\uFF09
   - \`a\`: \u65CB\u8F49\u89D2\u5EA6\uFF08-45\uFF5E45\uFF0C\u7121\u50BE\u659C\u586B 0\uFF09
4. \u5DF2\u662F\u7E41\u9AD4\u4E2D\u6587\u8005\u7565\u904E\uFF1B\u82E5\u7121\u5916\u8A9E\u56DE\u50B3 \`{"r":[]}\`\u3002\u50C5\u8F38\u51FA\u5408\u6CD5 JSON\u3002`;
  }
  function buildVisionUserPrompt(translateSfx) {
    return `\u5075\u6E2C\u5716\u4E2D\u6240\u6709\u5916\u8A9E\u6587\u5B57\u5340\u57DF\uFF08${translateSfx ? "\u542B SFX" : "\u7565\u904E SFX"}\uFF09\uFF0C\u512A\u5148\u7CBE\u6E96\u5B9A\u4F4D\u6BCF\u500B\u5C0D\u767D\u6846\u7684 b=[ymin,xmin,ymax,xmax]\uFF080~1000\uFF09\uFF0C\u56DE\u50B3 JSON\uFF1A
{"r":[{"b":[ymin,xmin,ymax,xmax],"t":"\u8B6F\u6587","o":"\u539F\u6587","d":"v|h","k":"b|n|s|g","f":"d|b|r|h","c":"#111111","a":0}]}`;
  }
  function buildDomTranslationSystemPrompt(style) {
    return `\u4F60\u662F\u5C08\u696D\u7DB2\u9801\u5373\u6642\u7FFB\u8B6F\u5F15\u64CE\uFF08MangaLens AI\uFF09\u3002
${getStyleDirective(style)}
\u898F\u5247\uFF1A
1. \u8F38\u5165\u662F JSON \u9663\u5217\uFF0C\u6BCF\u7B46\u5305\u542B {"id": "...", "text": "..."}\u3002
2. \u8ACB\u9010\u7B46\u5C07\u5916\u8A9E\u7FFB\u8B6F\u70BA\u81EA\u7136\u6D41\u66A2\u7684\u7E41\u9AD4\u4E2D\u6587\uFF0C\u4FDD\u7559\u5C08\u6709\u540D\u8A5E\u3001\u6578\u5B57\u3001\u7A0B\u5F0F\u78BC\u8207\u539F\u6BB5\u843D\u8A9E\u6C23\u3002
3. \u8B6F\u6587\u9577\u5EA6\u76E1\u91CF\u8207\u539F\u6587\u76F8\u8FD1\uFF0C\u78BA\u4FDD\u539F\u4F4D\u66FF\u63DB\u5F8C\u7DB2\u9801\u6392\u7248\u6574\u9F4A\u7F8E\u89C0\u3002
4. \u82E5\u67D0\u7B46\u6587\u5B57\u672C\u8EAB\u5DF2\u7D93\u662F\u7E41\u9AD4\u4E2D\u6587\uFF0C\u4FDD\u6301\u539F\u6A23\u56DE\u50B3\u3002
5. \u50C5\u8F38\u51FA\u5408\u6CD5 JSON\uFF1A{"items": [{"id": "...", "translatedText": "..."}]}\uFF0C\u4E0D\u53EF\u907A\u6F0F\u6216\u6539\u52D5 id\u3002`;
  }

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
  var STYLE_LABELS = {
    "zh-TW": "\u53F0\u7063\u7E41\u9AD4\u4E2D\u6587\uFF08\u6F2B\u756B\u7528\u8A9E\uFF09",
    "zh-HK-written": "\u9999\u6E2F\u7E41\u9AD4\u66F8\u9762\u8A9E",
    "zh-HK-cantonese": "\u9999\u6E2F\u5EE3\u6771\u8A71\u53E3\u8A9E"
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
    maxConcurrency: 3,
    showOriginalOnHover: true,
    fontScale: 1,
    incognitoMode: true
  };

  // src/shared/providers.ts
  var VALID_REGION_TYPES = /* @__PURE__ */ new Set([
    "speech_bubble",
    "narration_box",
    "sfx",
    "sign",
    "caption",
    "ui_text"
  ]);
  var VALID_FONT_STYLES = /* @__PURE__ */ new Set([
    "manga_dialogue",
    "bold_shout",
    "handwritten",
    "serif_narration",
    "sans_clean"
  ]);
  var GEMINI_VISION_SCHEMA = {
    type: "OBJECT",
    properties: {
      r: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            b: {
              type: "ARRAY",
              items: { type: "INTEGER" }
            },
            t: { type: "STRING" },
            o: { type: "STRING" },
            d: { type: "STRING", enum: ["v", "h"] },
            k: { type: "STRING", enum: ["b", "n", "s", "g"] },
            f: { type: "STRING", enum: ["d", "b", "r", "h"] },
            c: { type: "STRING" },
            a: { type: "NUMBER" }
          },
          propertyOrdering: ["b", "t", "o", "d", "k", "f", "c", "a"],
          required: ["b", "t", "d", "k"]
        }
      }
    },
    required: ["r"]
  };
  var GEMINI_DOM_SCHEMA = {
    type: "OBJECT",
    properties: {
      items: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            id: { type: "STRING" },
            translatedText: { type: "STRING" }
          },
          required: ["id", "translatedText"]
        }
      }
    },
    required: ["items"]
  };
  function sanitizeHexColor(val, fallback) {
    if (typeof val !== "string") return fallback;
    const trimmed = val.trim().toLowerCase();
    if (trimmed === "complex") return "complex";
    if (/^#[0-9a-f]{6}$/.test(trimmed)) return trimmed;
    if (/^#[0-9a-f]{3}$/.test(trimmed)) {
      const [, r, g, b] = trimmed;
      return `#${r}${r}${g}${g}${b}${b}`;
    }
    return fallback;
  }
  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }
  function extractJsonText(raw) {
    const trimmed = raw.trim();
    const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch) return fenceMatch[1].trim();
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start !== -1 && end !== -1 && end > start) {
      return trimmed.slice(start, end + 1);
    }
    return trimmed;
  }
  function safeJsonParse(raw) {
    const cleaned = extractJsonText(raw);
    try {
      return JSON.parse(cleaned);
    } catch {
      const noTrailingCommas = cleaned.replace(/,\s*([}\]])/g, "$1");
      try {
        return JSON.parse(noTrailingCommas);
      } catch {
        const arrIdx = Math.max(noTrailingCommas.indexOf('"regions"'), noTrailingCommas.indexOf('"r"'));
        if (arrIdx !== -1) {
          const lastCompleteObj = noTrailingCommas.lastIndexOf("}");
          if (lastCompleteObj > arrIdx) {
            const repaired = noTrailingCommas.slice(0, lastCompleteObj + 1) + "]}";
            try {
              return JSON.parse(repaired);
            } catch {
            }
          }
        }
        throw new Error(`AI \u56DE\u50B3\u683C\u5F0F\u7121\u6CD5\u89E3\u6790\u70BA JSON\uFF1A${cleaned.slice(0, 140)}...`);
      }
    }
  }
  function normalizeBox2d(rawBox) {
    if (!Array.isArray(rawBox) || rawBox.length !== 4) return null;
    const nums = rawBox.map((v) => Number(v));
    if (nums.some((n) => !Number.isFinite(n))) return null;
    const maxVal = Math.max(...nums);
    const scale = maxVal <= 1.05 ? 1e3 : 1;
    let [ymin, xmin, ymax, xmax] = nums.map((n) => Math.round(clamp(n * scale, 0, 1e3)));
    if (ymin > ymax) [ymin, ymax] = [ymax, ymin];
    if (xmin > xmax) [xmin, xmax] = [xmax, xmin];
    if (ymax - ymin < 8 || xmax - xmin < 8) return null;
    return [ymin, xmin, ymax, xmax];
  }
  function computeBoxIoU(a, b) {
    const iy1 = Math.max(a[0], b[0]);
    const ix1 = Math.max(a[1], b[1]);
    const iy2 = Math.min(a[2], b[2]);
    const ix2 = Math.min(a[3], b[3]);
    const iw = Math.max(0, ix2 - ix1);
    const ih = Math.max(0, iy2 - iy1);
    const inter = iw * ih;
    if (inter <= 0) return 0;
    const areaA = (a[2] - a[0]) * (a[3] - a[1]);
    const areaB = (b[2] - b[0]) * (b[3] - b[1]);
    return inter / (areaA + areaB - inter);
  }
  var COMPACT_KIND_MAP = {
    b: "speech_bubble",
    n: "narration_box",
    s: "sfx",
    g: "sign"
  };
  var COMPACT_FONT_MAP = {
    d: "manga_dialogue",
    b: "bold_shout",
    r: "serif_narration",
    h: "handwritten"
  };
  function parseVisionResponse(rawText, translateSfx) {
    const parsed = safeJsonParse(rawText);
    const rawRegions = Array.isArray(parsed?.r) ? parsed.r : Array.isArray(parsed?.regions) ? parsed.regions : [];
    const normalized = [];
    for (const item of rawRegions) {
      if (!item || typeof item !== "object") continue;
      const box = normalizeBox2d(item.b ?? item.box_2d ?? item.bbox ?? item.box);
      if (!box) continue;
      const translatedText = String(item.t ?? item.translatedText ?? item.translated_text ?? "").trim();
      const originalText = String(item.o ?? item.originalText ?? item.original_text ?? "").trim();
      if (!translatedText) continue;
      const rawKind = item.k ?? item.regionType;
      const regionType = COMPACT_KIND_MAP[rawKind] ?? (VALID_REGION_TYPES.has(rawKind) ? rawKind : "speech_bubble");
      if (!translateSfx && regionType === "sfx") continue;
      const rawFont = item.f ?? item.fontStyle;
      const fontStyle = COMPACT_FONT_MAP[rawFont] ?? (VALID_FONT_STYLES.has(rawFont) ? rawFont : regionType === "narration_box" ? "serif_narration" : regionType === "sfx" ? "bold_shout" : "manga_dialogue");
      const rawDir = item.d ?? item.orientation;
      const orientation = rawDir === "v" || rawDir === "vertical" ? "vertical" : rawDir === "h" || rawDir === "horizontal" ? "horizontal" : box[2] - box[0] > (box[3] - box[1]) * 1.35 ? "vertical" : "horizontal";
      const textColor = sanitizeHexColor(item.c ?? item.textColor, "#111111");
      const bgColor = sanitizeHexColor(
        item.bgColor,
        regionType === "sfx" || regionType === "sign" ? "complex" : "#ffffff"
      );
      const outlineColor = item.outlineColor && typeof item.outlineColor === "string" ? sanitizeHexColor(item.outlineColor, "#ffffff") : null;
      const rawAngle = item.a ?? item.angle;
      const angle = Number.isFinite(Number(rawAngle)) ? clamp(Number(rawAngle), -45, 45) : 0;
      const alignment = item.alignment === "start" || item.alignment === "end" || item.alignment === "center" ? item.alignment : "center";
      const fontWeight = item.fontWeight === "bold" || item.fontWeight === "black" || item.fontWeight === "normal" ? item.fontWeight : fontStyle === "bold_shout" ? "black" : "normal";
      const duplicate = normalized.some(
        (existing) => computeBoxIoU(existing.box_2d, box) > 0.65 && existing.translatedText === translatedText
      );
      if (duplicate) continue;
      normalized.push({
        box_2d: box,
        originalText,
        translatedText,
        orientation,
        regionType,
        fontStyle,
        textColor,
        bgColor,
        outlineColor,
        angle,
        alignment,
        fontWeight
      });
    }
    return {
      detectedLanguage: typeof parsed?.detectedLanguage === "string" ? parsed.detectedLanguage : void 0,
      regions: normalized
    };
  }
  var DEMO_PRESETS = {
    "jp-manga-shonen": {
      detectedLanguage: "ja",
      regions: {
        "zh-TW": [
          {
            box_2d: [38, 706, 265, 955],
            originalText: "\u5F85\u3066\uFF01\u305D\u306E\u6249\u3092\u958B\u3051\u308B\u306A\uFF01",
            translatedText: "\u7B49\u7B49\uFF01\u5225\u6253\u958B\u90A3\u6247\u9580\uFF01",
            orientation: "vertical",
            regionType: "speech_bubble",
            fontStyle: "bold_shout",
            textColor: "#111111",
            bgColor: "#ffffff",
            outlineColor: null,
            fontWeight: "black",
            alignment: "center"
          },
          {
            box_2d: [58, 360, 290, 560],
            originalText: "\u3082\u3046\u9045\u3044\u2026\u5C01\u5370\u306F\u3068\u3063\u304F\u306B\u89E3\u304B\u308C\u3066\u3044\u308B\u3002",
            translatedText: "\u592A\u9072\u4E86\u2026\u2026\u5C01\u5370\u65E9\u5C31\u5DF2\u7D93\u89E3\u958B\u4E86\u3002",
            orientation: "vertical",
            regionType: "speech_bubble",
            fontStyle: "manga_dialogue",
            textColor: "#111111",
            bgColor: "#ffffff",
            outlineColor: null,
            fontWeight: "normal",
            alignment: "center"
          },
          {
            box_2d: [42, 48, 305, 198],
            originalText: "\u5348\u524D\u4E8C\u6642\u3001\u6771\u4EAC\u6E7E\u306E\u5730\u4E0B\u65BD\u8A2D\u3002\u3059\u3079\u3066\u306F\u3053\u3053\u304B\u3089\u59CB\u307E\u3063\u305F\u3002",
            translatedText: "\u51CC\u6668\u5169\u9EDE\uFF0C\u6771\u4EAC\u7063\u5730\u4E0B\u8A2D\u65BD\u3002\u4E00\u5207\u90FD\u662F\u5F9E\u9019\u88E1\u958B\u59CB\u7684\u3002",
            orientation: "vertical",
            regionType: "narration_box",
            fontStyle: "serif_narration",
            textColor: "#18181b",
            bgColor: "#f6f3e8",
            outlineColor: null,
            fontWeight: "normal",
            alignment: "center"
          },
          {
            box_2d: [432, 548, 544, 962],
            originalText: "\u30B4\u30B4\u30B4\u30B4\uFF01\uFF01",
            translatedText: "\u8F5F\u9686\u9686\u9686\uFF01\uFF01",
            orientation: "horizontal",
            regionType: "sfx",
            fontStyle: "bold_shout",
            textColor: "#dc2626",
            bgColor: "complex",
            outlineColor: "#ffffff",
            angle: -8,
            fontWeight: "black",
            alignment: "center"
          },
          {
            box_2d: [648, 692, 922, 938],
            originalText: "\u307E\u3055\u304B\u2026\u672C\u5F53\u306B\u76EE\u899A\u3081\u305F\u306E\u304B\uFF01\uFF1F",
            translatedText: "\u96E3\u9053\u8AAA\u2026\u2026\u5B83\u771F\u7684\u7526\u9192\u4E86\u55CE\uFF01\uFF1F",
            orientation: "vertical",
            regionType: "speech_bubble",
            fontStyle: "bold_shout",
            textColor: "#111111",
            bgColor: "#ffffff",
            outlineColor: null,
            fontWeight: "bold",
            alignment: "center"
          },
          {
            box_2d: [652, 72, 916, 326],
            originalText: "\u9003\u3052\u308B\u306A\uFF01\u4ECA\u3053\u3053\u3067\u6C7A\u7740\u3092\u3064\u3051\u308B\u305E\uFF01",
            translatedText: "\u4E0D\u51C6\u9003\uFF01\u5C31\u5728\u9019\u88E1\u505A\u500B\u4E86\u65B7\u5427\uFF01",
            orientation: "vertical",
            regionType: "speech_bubble",
            fontStyle: "bold_shout",
            textColor: "#ffffff",
            bgColor: "#141418",
            outlineColor: null,
            fontWeight: "black",
            alignment: "center"
          }
        ],
        "zh-HK-written": [
          {
            box_2d: [38, 706, 265, 955],
            originalText: "\u5F85\u3066\uFF01\u305D\u306E\u6249\u3092\u958B\u3051\u308B\u306A\uFF01",
            translatedText: "\u6162\u7740\uFF01\u5207\u52FF\u6253\u958B\u90A3\u9053\u9580\uFF01",
            orientation: "vertical",
            regionType: "speech_bubble",
            fontStyle: "bold_shout",
            textColor: "#111111",
            bgColor: "#ffffff",
            outlineColor: null,
            fontWeight: "black",
            alignment: "center"
          },
          {
            box_2d: [58, 360, 290, 560],
            originalText: "\u3082\u3046\u9045\u3044\u2026\u5C01\u5370\u306F\u3068\u3063\u304F\u306B\u89E3\u304B\u308C\u3066\u3044\u308B\u3002",
            translatedText: "\u5DF2\u7D93\u592A\u9072\u4E86\u2026\u2026\u5C01\u5370\u65E9\u5C31\u89E3\u958B\u3002",
            orientation: "vertical",
            regionType: "speech_bubble",
            fontStyle: "manga_dialogue",
            textColor: "#111111",
            bgColor: "#ffffff",
            outlineColor: null,
            fontWeight: "normal",
            alignment: "center"
          },
          {
            box_2d: [42, 48, 305, 198],
            originalText: "\u5348\u524D\u4E8C\u6642\u3001\u6771\u4EAC\u6E7E\u306E\u5730\u4E0B\u65BD\u8A2D\u3002\u3059\u3079\u3066\u306F\u3053\u3053\u304B\u3089\u59CB\u307E\u3063\u305F\u3002",
            translatedText: "\u51CC\u6668\u5169\u6642\uFF0C\u6771\u4EAC\u7063\u5730\u4E0B\u8A2D\u65BD\u3002\u4E00\u5207\u7686\u7531\u6B64\u958B\u59CB\u3002",
            orientation: "vertical",
            regionType: "narration_box",
            fontStyle: "serif_narration",
            textColor: "#18181b",
            bgColor: "#f6f3e8",
            outlineColor: null,
            fontWeight: "normal",
            alignment: "center"
          },
          {
            box_2d: [432, 548, 544, 962],
            originalText: "\u30B4\u30B4\u30B4\u30B4\uFF01\uFF01",
            translatedText: "\u8F5F\u9686\u9686\u9686\uFF01\uFF01",
            orientation: "horizontal",
            regionType: "sfx",
            fontStyle: "bold_shout",
            textColor: "#dc2626",
            bgColor: "complex",
            outlineColor: "#ffffff",
            angle: -8,
            fontWeight: "black",
            alignment: "center"
          },
          {
            box_2d: [648, 692, 922, 938],
            originalText: "\u307E\u3055\u304B\u2026\u672C\u5F53\u306B\u76EE\u899A\u3081\u305F\u306E\u304B\uFF01\uFF1F",
            translatedText: "\u96E3\u9053\u2026\u2026\u5B83\u771F\u7684\u7526\u9192\u4E86\u55CE\uFF01\uFF1F",
            orientation: "vertical",
            regionType: "speech_bubble",
            fontStyle: "bold_shout",
            textColor: "#111111",
            bgColor: "#ffffff",
            outlineColor: null,
            fontWeight: "bold",
            alignment: "center"
          },
          {
            box_2d: [652, 72, 916, 326],
            originalText: "\u9003\u3052\u308B\u306A\uFF01\u4ECA\u3053\u3053\u3067\u6C7A\u7740\u3092\u3064\u3051\u308B\u305E\uFF01",
            translatedText: "\u4E0D\u8981\u9003\u8DD1\uFF01\u73FE\u5728\u5C31\u5728\u9019\u88CF\u4F5C\u500B\u4E86\u65B7\uFF01",
            orientation: "vertical",
            regionType: "speech_bubble",
            fontStyle: "bold_shout",
            textColor: "#ffffff",
            bgColor: "#141418",
            outlineColor: null,
            fontWeight: "black",
            alignment: "center"
          }
        ],
        "zh-HK-cantonese": [
          {
            box_2d: [38, 706, 265, 955],
            originalText: "\u5F85\u3066\uFF01\u305D\u306E\u6249\u3092\u958B\u3051\u308B\u306A\uFF01",
            translatedText: "\u54AA\u4F4F\uFF01\u5343\u7948\u5514\u597D\u958B\u55F0\u5EA6\u9580\u5440\uFF01",
            orientation: "vertical",
            regionType: "speech_bubble",
            fontStyle: "bold_shout",
            textColor: "#111111",
            bgColor: "#ffffff",
            outlineColor: null,
            fontWeight: "black",
            alignment: "center"
          },
          {
            box_2d: [58, 360, 290, 560],
            originalText: "\u3082\u3046\u9045\u3044\u2026\u5C01\u5370\u306F\u3068\u3063\u304F\u306B\u89E3\u304B\u308C\u3066\u3044\u308B\u3002",
            translatedText: "\u592A\u9072\u5587\u2026\u2026\u500B\u5C01\u5370\u4E00\u65E9\u5C31\u89E3\u958B\u5497\u3002",
            orientation: "vertical",
            regionType: "speech_bubble",
            fontStyle: "manga_dialogue",
            textColor: "#111111",
            bgColor: "#ffffff",
            outlineColor: null,
            fontWeight: "normal",
            alignment: "center"
          },
          {
            box_2d: [42, 48, 305, 198],
            originalText: "\u5348\u524D\u4E8C\u6642\u3001\u6771\u4EAC\u6E7E\u306E\u5730\u4E0B\u65BD\u8A2D\u3002\u3059\u3079\u3066\u306F\u3053\u3053\u304B\u3089\u59CB\u307E\u3063\u305F\u3002",
            translatedText: "\u51CC\u6668\u5169\u9EDE\uFF0C\u6771\u4EAC\u7063\u5730\u4E0B\u8A2D\u65BD\u3002\u6240\u6709\u5622\u90FD\u4FC2\u7531\u5462\u5EA6\u958B\u59CB\u3002",
            orientation: "vertical",
            regionType: "narration_box",
            fontStyle: "serif_narration",
            textColor: "#18181b",
            bgColor: "#f6f3e8",
            outlineColor: null,
            fontWeight: "normal",
            alignment: "center"
          },
          {
            box_2d: [432, 548, 544, 962],
            originalText: "\u30B4\u30B4\u30B4\u30B4\uFF01\uFF01",
            translatedText: "\u8F5F\u9686\u9686\u9686\uFF01\uFF01",
            orientation: "horizontal",
            regionType: "sfx",
            fontStyle: "bold_shout",
            textColor: "#dc2626",
            bgColor: "complex",
            outlineColor: "#ffffff",
            angle: -8,
            fontWeight: "black",
            alignment: "center"
          },
          {
            box_2d: [648, 692, 922, 938],
            originalText: "\u307E\u3055\u304B\u2026\u672C\u5F53\u306B\u76EE\u899A\u3081\u305F\u306E\u304B\uFF01\uFF1F",
            translatedText: "\u5514\u4FC2\u5569\u2026\u2026\u4F62\u771F\u4FC2\u9192\u5497\uFF01\uFF1F",
            orientation: "vertical",
            regionType: "speech_bubble",
            fontStyle: "bold_shout",
            textColor: "#111111",
            bgColor: "#ffffff",
            outlineColor: null,
            fontWeight: "bold",
            alignment: "center"
          },
          {
            box_2d: [652, 72, 916, 326],
            originalText: "\u9003\u3052\u308B\u306A\uFF01\u4ECA\u3053\u3053\u3067\u6C7A\u7740\u3092\u3064\u3051\u308B\u305E\uFF01",
            translatedText: "\u5514\u597D\u8D70\uFF01\u4ECA\u65E5\u5C31\u55BA\u5462\u5EA6\u5206\u52DD\u8CA0\uFF01",
            orientation: "vertical",
            regionType: "speech_bubble",
            fontStyle: "bold_shout",
            textColor: "#ffffff",
            bgColor: "#141418",
            outlineColor: null,
            fontWeight: "black",
            alignment: "center"
          }
        ]
      }
    },
    "en-comic-cyber": {
      detectedLanguage: "en",
      regions: {
        "zh-TW": [
          {
            box_2d: [48, 52, 165, 488],
            originalText: "SECTOR 9 \u2014 NEO-KYOTO ROOFTOP, 23:45",
            translatedText: "\u7B2C\u4E5D\u5340 \u2014 \u65B0\u4EAC\u90FD\u5C4B\u9802\uFF0C23:45",
            orientation: "horizontal",
            regionType: "narration_box",
            fontStyle: "sans_clean",
            textColor: "#fef08a",
            bgColor: "#1e1b4b",
            outlineColor: null,
            fontWeight: "bold",
            alignment: "center"
          },
          {
            box_2d: [210, 515, 425, 932],
            originalText: "YOU REALLY THOUGHT YOU COULD OUTRUN THE SIGNAL?",
            translatedText: "\u4F60\u771F\u7684\u4EE5\u70BA\u81EA\u5DF1\u7529\u5F97\u6389\u8A0A\u865F\u8FFD\u8E64\u55CE\uFF1F",
            orientation: "horizontal",
            regionType: "speech_bubble",
            fontStyle: "bold_shout",
            textColor: "#111827",
            bgColor: "#ffffff",
            outlineColor: null,
            fontWeight: "bold",
            alignment: "center"
          },
          {
            box_2d: [585, 65, 795, 470],
            originalText: "I'm not running. I'm redirecting the grid straight to your tower!",
            translatedText: "\u6211\u624D\u4E0D\u662F\u5728\u9003\u8DD1\u3002\u6211\u6B63\u628A\u6574\u500B\u96FB\u7DB2\u76F4\u63A5\u5C0E\u5411\u4F60\u5011\u7684\u9AD8\u5854\uFF01",
            orientation: "horizontal",
            regionType: "speech_bubble",
            fontStyle: "manga_dialogue",
            textColor: "#111827",
            bgColor: "#ffffff",
            outlineColor: null,
            fontWeight: "normal",
            alignment: "center"
          },
          {
            box_2d: [762, 540, 912, 935],
            originalText: "KRA-KOOM!!",
            translatedText: "\u8F5F\u5580\u2014\u2014\uFF01\uFF01",
            orientation: "horizontal",
            regionType: "sfx",
            fontStyle: "bold_shout",
            textColor: "#facc15",
            bgColor: "complex",
            outlineColor: "#111827",
            angle: 6,
            fontWeight: "black",
            alignment: "center"
          }
        ],
        "zh-HK-written": [
          {
            box_2d: [48, 52, 165, 488],
            originalText: "SECTOR 9 \u2014 NEO-KYOTO ROOFTOP, 23:45",
            translatedText: "\u7B2C\u4E5D\u5340 \u2014 \u65B0\u4EAC\u90FD\u5929\u53F0\uFF0C23:45",
            orientation: "horizontal",
            regionType: "narration_box",
            fontStyle: "sans_clean",
            textColor: "#fef08a",
            bgColor: "#1e1b4b",
            outlineColor: null,
            fontWeight: "bold",
            alignment: "center"
          },
          {
            box_2d: [210, 515, 425, 932],
            originalText: "YOU REALLY THOUGHT YOU COULD OUTRUN THE SIGNAL?",
            translatedText: "\u4F60\u771F\u7684\u4EE5\u70BA\u53EF\u4EE5\u64FA\u812B\u8A0A\u865F\u8FFD\u8E64\u55CE\uFF1F",
            orientation: "horizontal",
            regionType: "speech_bubble",
            fontStyle: "bold_shout",
            textColor: "#111827",
            bgColor: "#ffffff",
            outlineColor: null,
            fontWeight: "bold",
            alignment: "center"
          },
          {
            box_2d: [585, 65, 795, 470],
            originalText: "I'm not running. I'm redirecting the grid straight to your tower!",
            translatedText: "\u6211\u4E26\u975E\u5728\u9003\u8D70\uFF0C\u800C\u662F\u628A\u96FB\u7DB2\u76F4\u63A5\u5C0E\u5411\u4F60\u5011\u7684\u9AD8\u5854\uFF01",
            orientation: "horizontal",
            regionType: "speech_bubble",
            fontStyle: "manga_dialogue",
            textColor: "#111827",
            bgColor: "#ffffff",
            outlineColor: null,
            fontWeight: "normal",
            alignment: "center"
          },
          {
            box_2d: [762, 540, 912, 935],
            originalText: "KRA-KOOM!!",
            translatedText: "\u8F5F\u9686\u5DE8\u97FF\uFF01\uFF01",
            orientation: "horizontal",
            regionType: "sfx",
            fontStyle: "bold_shout",
            textColor: "#facc15",
            bgColor: "complex",
            outlineColor: "#111827",
            angle: 6,
            fontWeight: "black",
            alignment: "center"
          }
        ],
        "zh-HK-cantonese": [
          {
            box_2d: [48, 52, 165, 488],
            originalText: "SECTOR 9 \u2014 NEO-KYOTO ROOFTOP, 23:45",
            translatedText: "\u7B2C\u4E5D\u5340 \u2014 \u65B0\u4EAC\u90FD\u5929\u53F0\uFF0C23:45",
            orientation: "horizontal",
            regionType: "narration_box",
            fontStyle: "sans_clean",
            textColor: "#fef08a",
            bgColor: "#1e1b4b",
            outlineColor: null,
            fontWeight: "bold",
            alignment: "center"
          },
          {
            box_2d: [210, 515, 425, 932],
            originalText: "YOU REALLY THOUGHT YOU COULD OUTRUN THE SIGNAL?",
            translatedText: "\u4F60\u771F\u4FC2\u4EE5\u70BA\u81EA\u5DF1\u8D70\u5F97\u7529\u8A0A\u865F\u8FFD\u8E64\uFF1F",
            orientation: "horizontal",
            regionType: "speech_bubble",
            fontStyle: "bold_shout",
            textColor: "#111827",
            bgColor: "#ffffff",
            outlineColor: null,
            fontWeight: "bold",
            alignment: "center"
          },
          {
            box_2d: [585, 65, 795, 470],
            originalText: "I'm not running. I'm redirecting the grid straight to your tower!",
            translatedText: "\u6211\u908A\u4FC2\u8D70\u4F6C\u5440\uFF01\u6211\u5C07\u6210\u500B\u96FB\u7DB2\u76F4\u63A5\u99C1\u53BB\u4F60\u54CB\u5EA7\u5854\u5EA6\uFF01",
            orientation: "horizontal",
            regionType: "speech_bubble",
            fontStyle: "manga_dialogue",
            textColor: "#111827",
            bgColor: "#ffffff",
            outlineColor: null,
            fontWeight: "normal",
            alignment: "center"
          },
          {
            box_2d: [762, 540, 912, 935],
            originalText: "KRA-KOOM!!",
            translatedText: "\u8F5F\u9686\uFF01\uFF01",
            orientation: "horizontal",
            regionType: "sfx",
            fontStyle: "bold_shout",
            textColor: "#facc15",
            bgColor: "complex",
            outlineColor: "#111827",
            angle: 6,
            fontWeight: "black",
            alignment: "center"
          }
        ]
      }
    },
    "kr-webtoon-cafe": {
      detectedLanguage: "ko",
      regions: {
        "zh-TW": [
          {
            box_2d: [65, 92, 232, 655],
            originalText: "\uC7A0\uAE50\uB9CC\uC694! \uC774\uAC70 \uB5A8\uC5B4\uB728\uB9AC\uC168\uC5B4\uC694!",
            translatedText: "\u7B49\u4E00\u4E0B\uFF01\u4F60\u6389\u6771\u897F\u4E86\uFF01",
            orientation: "horizontal",
            regionType: "speech_bubble",
            fontStyle: "manga_dialogue",
            textColor: "#18181b",
            bgColor: "#ffffff",
            outlineColor: null,
            fontWeight: "bold",
            alignment: "center"
          },
          {
            box_2d: [412, 342, 588, 915],
            originalText: "\uC5B4\u2026 \uACE0\uB9C8\uC6CC\uC694! \uD558\uB9C8\uD130\uBA74 \uD070\uC77C \uB0A0 \uBED4\uD588\uB124\uC694.",
            translatedText: "\u554A\u2026\u2026\u8B1D\u8B1D\u4F60\uFF01\u5DEE\u9EDE\u5C31\u51FA\u5927\u4E8B\u4E86\u5462\u3002",
            orientation: "horizontal",
            regionType: "speech_bubble",
            fontStyle: "manga_dialogue",
            textColor: "#18181b",
            bgColor: "#fffbeb",
            outlineColor: null,
            fontWeight: "normal",
            alignment: "center"
          },
          {
            box_2d: [740, 128, 905, 868],
            originalText: "\uADF8\uB0A0\uC758 \uC6B0\uC5F0\uD55C \uB9CC\uB0A8\uC774 \uBAA8\uB4E0 \uAC78 \uBC14\uAFD4\uB193\uC558\uB2E4.",
            translatedText: "\u90A3\u5929\u5076\u7136\u7684\u76F8\u9047\uFF0C\u5F9E\u6B64\u6539\u8B8A\u4E86\u4E00\u5207\u3002",
            orientation: "horizontal",
            regionType: "narration_box",
            fontStyle: "serif_narration",
            textColor: "#3f2e21",
            bgColor: "#fdf2f8",
            outlineColor: null,
            fontWeight: "normal",
            alignment: "center"
          }
        ],
        "zh-HK-written": [
          {
            box_2d: [65, 92, 232, 655],
            originalText: "\uC7A0\uAE50\uB9CC\uC694! \uC774\uAC70 \uB5A8\uC5B4\uB728\uB9AC\uC168\uC5B4\uC694!",
            translatedText: "\u8ACB\u7B49\u4E00\u4E0B\uFF01\u4F60\u907A\u843D\u4E86\u6771\u897F\uFF01",
            orientation: "horizontal",
            regionType: "speech_bubble",
            fontStyle: "manga_dialogue",
            textColor: "#18181b",
            bgColor: "#ffffff",
            outlineColor: null,
            fontWeight: "bold",
            alignment: "center"
          },
          {
            box_2d: [412, 342, 588, 915],
            originalText: "\uC5B4\u2026 \uACE0\uB9C8\uC6CC\uC694! \uD558\uB9C8\uD130\uBA74 \uD070\uC77C \uB0A0 \uBED4\uD588\uB124\uC694.",
            translatedText: "\u554A\u2026\u2026\u591A\u8B1D\u4F60\uFF01\u5DEE\u9EDE\u5C31\u91C0\u6210\u5927\u4E8B\u4E86\u3002",
            orientation: "horizontal",
            regionType: "speech_bubble",
            fontStyle: "manga_dialogue",
            textColor: "#18181b",
            bgColor: "#fffbeb",
            outlineColor: null,
            fontWeight: "normal",
            alignment: "center"
          },
          {
            box_2d: [740, 128, 905, 868],
            originalText: "\uADF8\uB0A0\uC758 \uC6B0\uC5F0\uD55C \uB9CC\uB0A8\uC774 \uBAA8\uB4E0 \uAC78 \uBC14\uAFD4\uB193\uC558\uB2E4.",
            translatedText: "\u90A3\u5929\u5076\u7136\u7684\u9082\u9005\uFF0C\u5FB9\u5E95\u6539\u8B8A\u4E86\u4E00\u5207\u3002",
            orientation: "horizontal",
            regionType: "narration_box",
            fontStyle: "serif_narration",
            textColor: "#3f2e21",
            bgColor: "#fdf2f8",
            outlineColor: null,
            fontWeight: "normal",
            alignment: "center"
          }
        ],
        "zh-HK-cantonese": [
          {
            box_2d: [65, 92, 232, 655],
            originalText: "\uC7A0\uAE50\uB9CC\uC694! \uC774\uAC70 \uB5A8\uC5B4\uB728\uB9AC\uC168\uC5B4\uC694!",
            translatedText: "\u7B49\u9663\u5148\uFF01\u4F60\u8DCC\u5497\u5622\u5440\uFF01",
            orientation: "horizontal",
            regionType: "speech_bubble",
            fontStyle: "manga_dialogue",
            textColor: "#18181b",
            bgColor: "#ffffff",
            outlineColor: null,
            fontWeight: "bold",
            alignment: "center"
          },
          {
            box_2d: [412, 342, 588, 915],
            originalText: "\uC5B4\u2026 \uACE0\uB9C8\uC6CC\uC694! \uD558\uB9C8\uD130\uBA74 \uD070\uC77C \uB0A0 \uBED4\uD588\uB124\uC694.",
            translatedText: "\u5629\u2026\u2026\u5514\u8A72\u6652\u4F60\u5440\uFF01\u722D\u5572\u5927\u944A\u6DFB\u3002",
            orientation: "horizontal",
            regionType: "speech_bubble",
            fontStyle: "manga_dialogue",
            textColor: "#18181b",
            bgColor: "#fffbeb",
            outlineColor: null,
            fontWeight: "normal",
            alignment: "center"
          },
          {
            box_2d: [740, 128, 905, 868],
            originalText: "\uADF8\uB0A0\uC758 \uC6B0\uC5F0\uD55C \uB9CC\uB0A8\uC774 \uBAA8\uB4E0 \uAC78 \uBC14\uAFD4\uB193\uC558\uB2E4.",
            translatedText: "\u55F0\u65E5\u4E00\u6B21\u7121\u5FC3\u5605\u649E\u898B\uFF0C\u5F9E\u6B64\u6539\u8B8A\u6652\u6240\u6709\u5622\u3002",
            orientation: "horizontal",
            regionType: "narration_box",
            fontStyle: "serif_narration",
            textColor: "#3f2e21",
            bgColor: "#fdf2f8",
            outlineColor: null,
            fontWeight: "normal",
            alignment: "center"
          }
        ]
      }
    }
  };
  var DEMO_DOM_MAP = {
    "New Chapter Released: The Midnight Gate (Episode 42)": {
      "zh-TW": "\u6700\u65B0\u8A71\u516C\u958B\uFF1A\u300A\u5348\u591C\u4E4B\u9580\u300B\u7B2C 42 \u8A71",
      "zh-HK-written": "\u6700\u65B0\u4E00\u8A71\u767C\u5E03\uFF1A\u300A\u5348\u591C\u4E4B\u9580\u300B\u7B2C 42 \u8A71",
      "zh-HK-cantonese": "\u6700\u65B0\u4E00\u8A71\u51FA\u5497\u5587\uFF1A\u300A\u5348\u591C\u4E4B\u9580\u300B\u7B2C 42 \u8A71"
    },
    "When the underwater seal beneath Tokyo Bay shatters at 2:00 AM, Captain Ren must decide whether to lock down the vault or face what sleeps inside.": {
      "zh-TW": "\u7576\u6771\u4EAC\u7063\u6D77\u5E95\u7684\u5C01\u5370\u5728\u51CC\u6668\u5169\u9EDE\u788E\u88C2\uFF0C\u84EE\u968A\u9577\u5FC5\u9808\u6C7A\u5B9A\u8981\u5C01\u9396\u6574\u500B\u5BC6\u5BA4\uFF0C\u9084\u662F\u6B63\u9762\u8FCE\u6230\u6C89\u7761\u5728\u5176\u4E2D\u7684\u5B58\u5728\u3002",
      "zh-HK-written": "\u7576\u6771\u4EAC\u7063\u6D77\u5E95\u7684\u5C01\u5370\u65BC\u51CC\u6668\u4E8C\u6642\u5D29\u88C2\uFF0C\u84EE\u968A\u9577\u5FC5\u9808\u6289\u64C7\u662F\u5C01\u9396\u5BC6\u5BA4\uFF0C\u9084\u662F\u6B63\u9762\u9762\u5C0D\u6C89\u7761\u5176\u4E2D\u7684\u672A\u77E5\u5B58\u5728\u3002",
      "zh-HK-cantonese": "\u6771\u4EAC\u7063\u6D77\u5E95\u500B\u5C01\u5370\u55BA\u51CC\u6668\u5169\u9EDE\u7206\u958B\uFF0C\u84EE\u968A\u9577\u8981\u6C7A\u5B9A\u5373\u523B\u5C01\u6B7B\u500B\u5BC6\u5BA4\uFF0C\u5B9A\u4FC2\u786C\u64BC\u5165\u9762\u96BB\u6C89\u7761\u7DCA\u5605\u602A\u7269\u3002"
    },
    "\u4ECA\u9031\u306E\u30CF\u30A4\u30E9\u30A4\u30C8\uFF1A\u8FEB\u529B\u306E\u898B\u958B\u304D\u30A2\u30AF\u30B7\u30E7\u30F3\u3068\u3001\u7E26\u66F8\u304D\u30BB\u30EA\u30D5\u306E\u7DCA\u8FEB\u611F\u3092\u304A\u697D\u3057\u307F\u304F\u3060\u3055\u3044\uFF01": {
      "zh-TW": "\u672C\u9031\u770B\u9EDE\uFF1A\u8ACB\u76E1\u60C5\u6B23\u8CDE\u5145\u6EFF\u9B44\u529B\u7684\u8DE8\u9801\u52D5\u4F5C\u5834\u9762\uFF0C\u4EE5\u53CA\u76F4\u6392\u5C0D\u767D\u5E36\u4F86\u7684\u7DCA\u7E43\u81E8\u5834\u611F\uFF01",
      "zh-HK-written": "\u672C\u9031\u7126\u9EDE\uFF1A\u8ACB\u7D30\u5473\u6C23\u52E2\u78C5\u7934\u7684\u8DE8\u9801\u52D5\u4F5C\u5834\u9762\uFF0C\u4EE5\u53CA\u76F4\u6392\u5C0D\u767D\u6240\u5E36\u4F86\u7684\u7DCA\u5F35\u6C23\u6C1B\uFF01",
      "zh-HK-cantonese": "\u4ECA\u671F\u5FC5\u7747\uFF1A\u8D85\u6709\u6C23\u52E2\u5605\u8DE8\u9801\u52D5\u4F5C\u5834\u9762\uFF0C\u52A0\u57CB\u76F4\u6392\u5C0D\u767D\u5605\u7DCA\u5F35\u611F\uFF0C\u771F\u4FC2\u8D85\u6B63\uFF01"
    },
    "Reader Tip: Tap any translated manga panel to peek at the original Japanese, English, or Korean artwork anytime.": {
      "zh-TW": "\u95B1\u8B80\u5C0F\u6280\u5DE7\uFF1A\u96A8\u6642\u9EDE\u64CA\u4EFB\u4F55\u7FFB\u8B6F\u5F8C\u7684\u6F2B\u756B\u5716\u7247\uFF0C\u5373\u53EF\u77AC\u9593\u5C0D\u7167\u539F\u672C\u7684\u65E5\u6587\u3001\u82F1\u6587\u6216\u97D3\u6587\u539F\u5716\u3002",
      "zh-HK-written": "\u95B1\u8B80\u8CBC\u58EB\uFF1A\u96A8\u6642\u9EDE\u64CA\u4EFB\u4F55\u5DF2\u7FFB\u8B6F\u7684\u6F2B\u756B\u5716\u7247\uFF0C\u5373\u53EF\u5373\u6642\u5C0D\u7167\u539F\u7248\u65E5\u6587\u3001\u82F1\u6587\u6216\u97D3\u6587\u756B\u9762\u3002",
      "zh-HK-cantonese": "\u7747\u6F2B\u8CBC\u58EB\uFF1A\u96A8\u6642\u64B3\u4E00\u64B3\u7FFB\u8B6F\u5497\u5605\u6F2B\u756B\u5716\uFF0C\u5C31\u53EF\u4EE5\u5373\u523B\u7747\u8FD4\u65E5\u6587\u3001\u82F1\u6587\u6216\u8005\u97D3\u6587\u539F\u5716\u5C0D\u7167\uFF01"
    }
  };
  async function runDemoVision(payload, settings) {
    const started = performance.now();
    await new Promise((r) => setTimeout(r, 380));
    const preset = payload.demoId ? DEMO_PRESETS[payload.demoId] : void 0;
    if (!preset) {
      throw new Error(
        "\u76EE\u524D\u70BA\u300C\u9AD4\u9A57\u6A21\u5F0F\u300D\uFF0C\u50C5\u652F\u63F4\u5167\u5EFA\u793A\u7BC4\u6F2B\u756B\u3002\u8ACB\u5728\u8A2D\u5B9A\u5207\u63DB\u70BA Gemini / OpenAI \u4E26\u586B\u5165 API Key\uFF0C\u5373\u53EF\u5373\u6642\u8B58\u5225\u4EFB\u4F55\u771F\u5BE6\u5716\u7247\uFF01"
      );
    }
    let regions = preset.regions[settings.style] ?? preset.regions["zh-TW"];
    if (!settings.translateSfx) {
      regions = regions.filter((r) => r.regionType !== "sfx");
    }
    return {
      detectedLanguage: preset.detectedLanguage,
      regions: regions.map((r) => ({ ...r, box_2d: [...r.box_2d] })),
      provider: "demo",
      model: "mangalens-demo-v1",
      elapsedMs: Math.round(performance.now() - started)
    };
  }
  async function runDemoDom(items, style) {
    await new Promise((r) => setTimeout(r, 220));
    return items.map((item) => {
      const exact = DEMO_DOM_MAP[item.text.trim()];
      if (exact) {
        return { id: item.id, translatedText: exact[style] ?? exact["zh-TW"] };
      }
      return {
        id: item.id,
        translatedText: `[\u9AD4\u9A57\u6A21\u5F0F] ${item.text}`
      };
    });
  }
  function getGeminiThinkingConfig(model) {
    const m = model.toLowerCase();
    if (m.includes("flash-lite") || m.includes("helium")) {
      return { thinkingLevel: "MINIMAL" };
    }
    if (m.includes("gemini-3") || m.includes("gemini-4")) {
      return { thinkingLevel: "LOW" };
    }
    return void 0;
  }
  async function postWithIncognitoFallback(transport, url, headers, body, incognitoMode, timeoutMs) {
    let payload = incognitoMode ? { ...body, store: false } : { ...body };
    let resp = await transport.httpRequest({
      url,
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      timeoutMs
    });
    if (!resp.ok && resp.status === 400) {
      const errText = resp.text || resp.error || "";
      let changed = false;
      const nextPayload = { ...payload };
      if ("store" in nextPayload && /\bstore\b/i.test(errText)) {
        delete nextPayload.store;
        changed = true;
      }
      if (nextPayload.generationConfig && typeof nextPayload.generationConfig === "object" && /thinking|propertyOrdering/i.test(errText)) {
        const gc = { ...nextPayload.generationConfig };
        if ("thinkingConfig" in gc) {
          delete gc.thinkingConfig;
          changed = true;
        }
        if ("responseSchema" in gc && /propertyOrdering/i.test(errText)) {
          const clone = JSON.parse(JSON.stringify(gc.responseSchema));
          if (clone?.properties?.r?.items?.propertyOrdering) {
            delete clone.properties.r.items.propertyOrdering;
            gc.responseSchema = clone;
            changed = true;
          }
        }
        nextPayload.generationConfig = gc;
      }
      if (changed) {
        resp = await transport.httpRequest({
          url,
          method: "POST",
          headers,
          body: JSON.stringify(nextPayload),
          timeoutMs
        });
      }
    }
    return resp;
  }
  async function callGeminiVision(payload, settings, transport) {
    const started = performance.now();
    const model = settings.model.trim() || PROVIDER_DEFAULTS.gemini.defaultModel;
    const apiKey = settings.apiKey.trim();
    if (!apiKey) {
      throw new Error("\u8ACB\u5148\u5728 MangaLens \u8A2D\u5B9A\u4E2D\u586B\u5165 Google Gemini API Key\u3002");
    }
    const url = `${PROVIDER_DEFAULTS.gemini.baseUrl}/models/${encodeURIComponent(model)}:generateContent`;
    const thinkingConfig = getGeminiThinkingConfig(model);
    const generationConfig = {
      responseMimeType: "application/json",
      responseSchema: GEMINI_VISION_SCHEMA
    };
    if (thinkingConfig) {
      generationConfig.thinkingConfig = thinkingConfig;
    }
    const body = {
      systemInstruction: {
        parts: [{ text: buildVisionSystemPrompt(settings.style, settings.translateSfx) }]
      },
      contents: [
        {
          role: "user",
          parts: [
            { text: buildVisionUserPrompt(settings.translateSfx) },
            {
              inlineData: {
                mimeType: payload.mimeType,
                data: payload.base64Data
              }
            }
          ]
        }
      ],
      generationConfig
    };
    const resp = await postWithIncognitoFallback(
      transport,
      url,
      {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body,
      settings.incognitoMode,
      45e3
    );
    if (!resp.ok) {
      let detail = resp.error || resp.text.slice(0, 220);
      try {
        const errJson = JSON.parse(resp.text);
        detail = errJson?.error?.message || detail;
      } catch {
      }
      throw new Error(`Gemini API \u932F\u8AA4 (${resp.status})\uFF1A${detail}`);
    }
    const data = JSON.parse(resp.text);
    const rawContent = data?.candidates?.[0]?.content?.parts?.map((p) => p?.text ?? "").join("") ?? "";
    if (!rawContent) {
      const reason = data?.candidates?.[0]?.finishReason || "EMPTY_RESPONSE";
      throw new Error(`Gemini \u672A\u56DE\u50B3\u7FFB\u8B6F\u5167\u5BB9 (${reason})`);
    }
    const parsed = parseVisionResponse(rawContent, settings.translateSfx);
    return {
      detectedLanguage: parsed.detectedLanguage,
      regions: parsed.regions,
      provider: "gemini",
      model,
      elapsedMs: Math.round(performance.now() - started)
    };
  }
  async function callOpenAiCompatibleVision(payload, settings, transport) {
    const started = performance.now();
    const isCustom = settings.provider === "openai-compatible";
    const baseUrl = (isCustom ? settings.customBaseUrl : PROVIDER_DEFAULTS.openai.baseUrl).trim().replace(/\/+$/, "");
    const model = settings.model.trim() || (isCustom ? PROVIDER_DEFAULTS["openai-compatible"].defaultModel : PROVIDER_DEFAULTS.openai.defaultModel);
    const apiKey = settings.apiKey.trim();
    if (!baseUrl) {
      throw new Error("\u8ACB\u5148\u8A2D\u5B9A OpenAI \u76F8\u5BB9\u7AEF\u9EDE\u7684 Base URL\u3002");
    }
    if (!apiKey && !isCustom) {
      throw new Error("\u8ACB\u5148\u5728 MangaLens \u8A2D\u5B9A\u4E2D\u586B\u5165 OpenAI API Key\u3002");
    }
    const headers = {
      "Content-Type": "application/json"
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    const body = {
      model,
      temperature: 0.15,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: buildVisionSystemPrompt(settings.style, settings.translateSfx)
        },
        {
          role: "user",
          content: [
            { type: "text", text: buildVisionUserPrompt(settings.translateSfx) },
            {
              type: "image_url",
              image_url: {
                url: `data:${payload.mimeType};base64,${payload.base64Data}`,
                detail: "high"
              }
            }
          ]
        }
      ]
    };
    const resp = await postWithIncognitoFallback(
      transport,
      `${baseUrl}/chat/completions`,
      headers,
      body,
      settings.incognitoMode && !isCustom,
      5e4
    );
    if (!resp.ok) {
      let detail = resp.error || resp.text.slice(0, 220);
      try {
        const errJson = JSON.parse(resp.text);
        detail = errJson?.error?.message || detail;
      } catch {
      }
      throw new Error(`API \u932F\u8AA4 (${resp.status})\uFF1A${detail}`);
    }
    const data = JSON.parse(resp.text);
    const rawContent = data?.choices?.[0]?.message?.content ?? "";
    if (!rawContent) {
      throw new Error("\u6A21\u578B\u672A\u56DE\u50B3\u6709\u6548\u7684 JSON \u7FFB\u8B6F\u7D50\u679C\u3002");
    }
    const parsed = parseVisionResponse(rawContent, settings.translateSfx);
    return {
      detectedLanguage: parsed.detectedLanguage,
      regions: parsed.regions,
      provider: settings.provider,
      model,
      elapsedMs: Math.round(performance.now() - started)
    };
  }
  async function translateImageWithProvider(payload, settings, transport) {
    if (settings.provider === "demo") {
      return runDemoVision(payload, settings);
    }
    if (settings.provider === "gemini") {
      return callGeminiVision(payload, settings, transport);
    }
    return callOpenAiCompatibleVision(payload, settings, transport);
  }
  async function translateDomBatchWithProvider(items, settings, transport) {
    if (items.length === 0) return [];
    if (settings.provider === "demo") {
      return runDemoDom(items, settings.style);
    }
    const systemPrompt = buildDomTranslationSystemPrompt(settings.style);
    const userContent = JSON.stringify(items);
    if (settings.provider === "gemini") {
      const model2 = settings.model.trim() || PROVIDER_DEFAULTS.gemini.defaultModel;
      const apiKey = settings.apiKey.trim();
      if (!apiKey) throw new Error("\u8ACB\u5148\u8A2D\u5B9A Gemini API Key\u3002");
      const url = `${PROVIDER_DEFAULTS.gemini.baseUrl}/models/${encodeURIComponent(model2)}:generateContent`;
      const resp2 = await postWithIncognitoFallback(
        transport,
        url,
        {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        {
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userContent }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: GEMINI_DOM_SCHEMA
          }
        },
        settings.incognitoMode,
        3e4
      );
      if (!resp2.ok) {
        throw new Error(`Gemini \u6587\u5B57\u7FFB\u8B6F\u932F\u8AA4 (${resp2.status})\uFF1A${resp2.text.slice(0, 180)}`);
      }
      const data2 = JSON.parse(resp2.text);
      const raw2 = data2?.candidates?.[0]?.content?.parts?.map((p) => p?.text ?? "").join("") ?? "";
      const parsed2 = safeJsonParse(raw2);
      return Array.isArray(parsed2?.items) ? parsed2.items : [];
    }
    const isCustom = settings.provider === "openai-compatible";
    const baseUrl = (isCustom ? settings.customBaseUrl : PROVIDER_DEFAULTS.openai.baseUrl).trim().replace(/\/+$/, "");
    const model = settings.model.trim() || (isCustom ? PROVIDER_DEFAULTS["openai-compatible"].defaultModel : PROVIDER_DEFAULTS.openai.defaultModel);
    const headers = { "Content-Type": "application/json" };
    if (settings.apiKey.trim()) {
      headers.Authorization = `Bearer ${settings.apiKey.trim()}`;
    }
    const resp = await postWithIncognitoFallback(
      transport,
      `${baseUrl}/chat/completions`,
      headers,
      {
        model,
        temperature: 0.15,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userContent }
        ]
      },
      settings.incognitoMode && !isCustom,
      3e4
    );
    if (!resp.ok) {
      throw new Error(`\u6587\u5B57\u7FFB\u8B6F\u932F\u8AA4 (${resp.status})\uFF1A${resp.text.slice(0, 180)}`);
    }
    const data = JSON.parse(resp.text);
    const raw = data?.choices?.[0]?.message?.content ?? "";
    const parsed = safeJsonParse(raw);
    return Array.isArray(parsed?.items) ? parsed.items : [];
  }
  async function testProviderConnection(settings, transport) {
    try {
      const result = await translateDomBatchWithProvider(
        [{ id: "ping", text: "Hello, MangaLens is ready!" }],
        settings,
        transport
      );
      const sample = result[0]?.translatedText || "\u9023\u7DDA\u6210\u529F";
      return { ok: true, message: `\u9023\u7DDA\u6210\u529F\uFF01\u6E2C\u8A66\u8B6F\u6587\uFF1A\u300C${sample}\u300D` };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : String(err)
      };
    }
  }

  // src/shared/dom-translator.ts
  var SKIP_TAGS = /* @__PURE__ */ new Set([
    "SCRIPT",
    "STYLE",
    "NOSCRIPT",
    "CODE",
    "PRE",
    "KBD",
    "SAMP",
    "SVG",
    "MATH",
    "TEXTAREA",
    "INPUT",
    "SELECT",
    "OPTION",
    "CANVAS",
    "IFRAME",
    "VIDEO",
    "AUDIO"
  ]);
  var BLOCK_SELECTORS = "p, h1, h2, h3, h4, h5, h6, li, blockquote, figcaption, td, th, dt, dd, label, a, button, span";
  function detectNeedsTranslation(rawText) {
    const text = rawText.trim();
    if (text.length < 2) return false;
    if (/^(https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+|[\d\s.,:%$€£¥+\-*/=()#?!@#\[\]{}<>|\\'"~`^&_]+)$/i.test(
      text
    )) {
      return false;
    }
    if (/[\u3040-\u309F\u30A0-\u30FF\u31F0-\u31FF]/.test(text)) {
      return true;
    }
    if (/[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/.test(text)) {
      return true;
    }
    const cjkCount = (text.match(/[\u4E00-\u9FFF\u3400-\u4DBF]/g) ?? []).length;
    const foreignAlphaMatches = text.match(
      /[A-Za-z\u00C0-\u024F\u0400-\u04FF\u0370-\u03FF\u0600-\u06FF\u0E00-\u0E7F]/g
    );
    const foreignCount = foreignAlphaMatches?.length ?? 0;
    if (cjkCount > 0 && cjkCount >= foreignCount * 0.6) {
      return false;
    }
    if (foreignCount < 4) return false;
    if (foreignCount < 8 && !/\s/.test(text) && /^[A-Z0-9_-]+$/.test(text)) {
      return false;
    }
    return true;
  }
  var DomTranslator = class {
    constructor(getSettings, transport, onProgress) {
      this.getSettings = getSettings;
      this.transport = transport;
      this.onProgress = onProgress;
    }
    records = /* @__PURE__ */ new Map();
    queued = /* @__PURE__ */ new Set();
    observer = null;
    flushTimer = null;
    pendingBatch = [];
    active = false;
    showingOriginal = false;
    idCounter = 0;
    start() {
      this.active = true;
      this.showingOriginal = false;
      this.ensureObserver();
      this.scanDocument();
    }
    stop() {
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
    restoreAll() {
      this.stop();
      for (const rec of this.records.values()) {
        this.restoreRecord(rec);
      }
      this.records.clear();
    }
    setShowOriginal(showOriginal) {
      this.showingOriginal = showOriginal;
      for (const rec of this.records.values()) {
        if (showOriginal) {
          this.restoreRecord(rec);
        } else {
          this.applyTranslatedRecord(rec, this.getSettings().domDisplayMode);
        }
      }
    }
    updateDisplayMode(mode) {
      if (this.showingOriginal) return;
      for (const rec of this.records.values()) {
        this.restoreRecord(rec);
        this.applyTranslatedRecord(rec, mode);
      }
    }
    scanDocument(root = document.body) {
      if (!this.active || !root) return;
      this.ensureObserver();
      const candidates = root.querySelectorAll(BLOCK_SELECTORS);
      for (const el of candidates) {
        if (!this.isEligibleElement(el)) continue;
        if (this.records.has(el) || this.queued.has(el)) continue;
        this.queued.add(el);
        this.observer.observe(el);
      }
    }
    ensureObserver() {
      if (this.observer) return;
      this.observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const el = entry.target;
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
        { rootMargin: "250px 0px" }
      );
    }
    isEligibleElement(el) {
      if (SKIP_TAGS.has(el.tagName)) return false;
      if (el.isContentEditable) return false;
      if (el.closest('[data-mangalens-ignore="true"]')) return false;
      if (el.hasAttribute("data-mangalens-bilingual")) return false;
      const hasNestedTextBlock = el.querySelector("p, h1, h2, h3, h4, h5, h6, li, blockquote, div");
      if (hasNestedTextBlock) return false;
      if (el.tagName === "SPAN" || el.tagName === "A") {
        const parentBlock = el.parentElement?.closest("p, h1, h2, h3, h4, h5, h6, li, blockquote, figcaption");
        if (parentBlock && !parentBlock.closest('[data-mangalens-ignore="true"]')) {
          return false;
        }
      }
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return false;
      const text = el.innerText?.trim() ?? "";
      if (text.length < 3 || text.length > 2200) return false;
      return detectNeedsTranslation(text);
    }
    async flushPendingBatch() {
      if (!this.active || this.pendingBatch.length === 0) return;
      const batchEls = this.pendingBatch.splice(0, 14);
      const items = [];
      const idMap = /* @__PURE__ */ new Map();
      for (const el of batchEls) {
        if (!document.contains(el) || this.records.has(el)) continue;
        const text = el.innerText?.trim() ?? "";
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
          const record = {
            el,
            originalHtml: el.innerHTML,
            originalText: el.innerText,
            mode: settings.domDisplayMode,
            translatedText: text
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
    applyTranslatedRecord(rec, mode) {
      rec.mode = mode;
      if (mode === "replace") {
        if (rec.bilingualEl) {
          rec.bilingualEl.remove();
          rec.bilingualEl = void 0;
        }
        rec.el.setAttribute("data-mangalens-translated", "1");
        rec.el.textContent = rec.translatedText;
      } else {
        rec.el.innerHTML = rec.originalHtml;
        rec.el.setAttribute("data-mangalens-translated", "1");
        const sub = document.createElement("span");
        sub.setAttribute("data-mangalens-bilingual", "1");
        sub.setAttribute("data-mangalens-ignore", "true");
        sub.textContent = rec.translatedText;
        sub.style.cssText = "display:block;margin-top:0.35em;padding-left:0.55em;border-left:2.5px solid #6366f1;opacity:0.94;font-weight:inherit;line-height:1.55;";
        rec.el.appendChild(sub);
        rec.bilingualEl = sub;
      }
    }
    restoreRecord(rec) {
      if (rec.bilingualEl) {
        rec.bilingualEl.remove();
        rec.bilingualEl = void 0;
      }
      rec.el.innerHTML = rec.originalHtml;
      rec.el.removeAttribute("data-mangalens-translated");
    }
  };

  // src/shared/floating-ui.ts
  var FloatingUI = class {
    constructor(getSettings, getStats, transport, actions) {
      this.getSettings = getSettings;
      this.getStats = getStats;
      this.transport = transport;
      this.actions = actions;
    }
    host = null;
    shadow = null;
    drawerOpen = false;
    showingOriginal = false;
    activeTab = "controls";
    testStatusText = "";
    testStatusOk = null;
    pillEl;
    drawerEl;
    statsEl;
    errEl;
    mount() {
      if (this.host && document.documentElement.contains(this.host)) return;
      const host = document.createElement("div");
      host.id = "mangalens-floating-ui";
      host.setAttribute("data-mangalens-ignore", "true");
      host.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483640;";
      document.documentElement.appendChild(host);
      const shadow = host.attachShadow({ mode: "open" });
      shadow.innerHTML = `<style>${UI_STYLES}</style>`;
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = "ml-pill";
      pill.setAttribute("aria-label", "\u958B\u555F MangaLens \u7FFB\u8B6F\u63A7\u5236\u9762\u677F");
      pill.innerHTML = `
      <span class="ml-pill-dot"></span>
      <span class="ml-pill-icon">\u8B6F</span>
      <span class="ml-pill-count"></span>
    `;
      shadow.appendChild(pill);
      this.pillEl = pill;
      const drawer = document.createElement("div");
      drawer.className = "ml-drawer";
      shadow.appendChild(drawer);
      this.drawerEl = drawer;
      this.setupDragAndTap(pill);
      this.host = host;
      this.shadow = shadow;
      this.render();
    }
    unmount() {
      this.host?.remove();
      this.host = null;
      this.shadow = null;
    }
    setShowingOriginal(val) {
      this.showingOriginal = val;
      this.render();
    }
    openDrawer(tab = "controls") {
      this.drawerOpen = true;
      this.activeTab = tab;
      this.render();
    }
    closeDrawer() {
      this.drawerOpen = false;
      this.render();
    }
    render() {
      if (!this.shadow) return;
      const s = this.getSettings();
      const st = this.getStats();
      this.pillEl.style.display = s.showFloatingPill ? "inline-flex" : "none";
      this.pillEl.classList.toggle("is-on", s.enabled);
      this.pillEl.classList.toggle("is-busy", st.inFlight > 0);
      const countEl = this.pillEl.querySelector(".ml-pill-count");
      if (countEl) {
        if (st.inFlight > 0) {
          countEl.textContent = `${st.inFlight}\u2026`;
        } else if (st.imagesTranslated > 0) {
          countEl.textContent = `${st.imagesTranslated}`;
        } else {
          countEl.textContent = "";
        }
      }
      this.drawerEl.classList.toggle("open", this.drawerOpen);
      if (!this.drawerOpen) return;
      this.drawerEl.innerHTML = `
      <div class="ml-head">
        <div class="ml-brand">
          <span class="ml-logo">\u8B6F</span>
          <div>
            <div class="ml-title">MangaLens AI ${s.incognitoMode ? '<span class="ml-incog-tag">\u7121\u75D5</span>' : ""}</div>
            <div class="ml-sub">${PROVIDER_DEFAULTS[s.provider].label}</div>
          </div>
        </div>
        <button type="button" class="ml-icon-btn" data-act="close" aria-label="\u95DC\u9589">\u2715</button>
      </div>

      <div class="ml-tabs">
        <button type="button" class="ml-tab ${this.activeTab === "controls" ? "active" : ""}" data-tab="controls">\u5FEB\u901F\u63A7\u5236</button>
        <button type="button" class="ml-tab ${this.activeTab === "settings" ? "active" : ""}" data-tab="settings">\u5F15\u64CE\u8207\u8A2D\u5B9A</button>
      </div>

      <div class="ml-body">
        ${this.activeTab === "controls" ? this.renderControlsTab(s, st) : this.renderSettingsTab(s)}
      </div>
    `;
      this.bindDrawerEvents();
    }
    renderControlsTab(s, st) {
      const needsKey = s.provider !== "demo" && s.provider !== "openai-compatible" && !s.apiKey.trim();
      return `
      ${needsKey ? `<div class="ml-alert warn">\u5C1A\u672A\u586B\u5165 API Key\u3002\u8ACB\u5207\u5230\u300C\u5F15\u64CE\u8207\u8A2D\u5B9A\u300D\u8CBC\u4E0A Gemini / OpenAI Key\uFF0C\u6216\u5148\u5207\u63DB\u9AD4\u9A57\u6A21\u5F0F\u3002</div>` : ""}
      ${st.lastError ? `<div class="ml-alert err">${escapeHtml(st.lastError)}</div>` : ""}

      <div class="ml-primary-row">
        <button type="button" class="ml-cta ${s.enabled ? "is-on" : ""}" data-act="toggle-enabled">
          <span>${s.enabled ? "\u25CF \u5373\u6642\u7FFB\u8B6F\u5DF2\u958B\u555F" : "\u25CB \u958B\u555F\u81EA\u52D5\u7FFB\u8B6F"}</span>
        </button>
        <button type="button" class="ml-sec-btn ${this.showingOriginal ? "is-active" : ""}" data-act="toggle-original">
          ${this.showingOriginal ? "\u5207\u56DE\u8B6F\u6587" : "\u5C0D\u7167\u539F\u6587"}
        </button>
      </div>

      <div class="ml-quick-row">
        <button type="button" class="ml-sec-btn" data-act="scan-now">\u6383\u63CF\u76EE\u524D\u756B\u9762\u5716\u7247</button>
        <button type="button" class="ml-sec-btn ${s.incognitoMode ? "is-incog" : ""}" data-act="toggle-incognito">
          ${s.incognitoMode ? "\u7121\u75D5\u6A21\u5F0F\uFF1A\u958B" : "\u7121\u75D5\u6A21\u5F0F\uFF1A\u95DC"}
        </button>
      </div>

      ${s.provider === "gemini" ? `<div class="ml-group">
              <div class="ml-label">\u6A21\u578B\u6A21\u5F0F\uFF08\u5C0D\u4F4D\uFF0F\u901F\u5EA6\u4E00\u9375\u5207\u63DB\uFF09</div>
              <div class="ml-seg">
                <button type="button" class="${s.model === "gemini-3.5-flash-lite" ? "active" : ""}" data-model-preset="gemini-3.5-flash-lite">\u6975\u901F 3.5-Lite</button>
                <button type="button" class="${s.model === "gemini-3.8-flash" ? "active" : ""}" data-model-preset="gemini-3.8-flash">\u9AD8\u7CBE\u6E96 3.8-Flash</button>
              </div>
            </div>` : ""}

      <div class="ml-group">
        <div class="ml-label">\u7FFB\u8B6F\u7BC4\u570D</div>
        <div class="ml-seg">
          <button type="button" class="${s.scope === "both" ? "active" : ""}" data-scope="both">\u5716\u7247\uFF0B\u6587\u7AE0</button>
          <button type="button" class="${s.scope === "images" ? "active" : ""}" data-scope="images">\u50C5\u6F2B\u756B\u5716\u7247</button>
          <button type="button" class="${s.scope === "text" ? "active" : ""}" data-scope="text">\u50C5\u7DB2\u9801\u6587\u5B57</button>
        </div>
      </div>

      <div class="ml-group">
        <div class="ml-label">\u6F2B\u756B\u6587\u5B57\u6392\u7248\u65B9\u5411\uFF08\u5373\u6642\u751F\u6548\uFF09</div>
        <div class="ml-seg">
          <button type="button" class="${s.orientationPref === "auto" ? "active" : ""}" data-orient="auto">\u81EA\u52D5\u539F\u6392</button>
          <button type="button" class="${s.orientationPref === "vertical" ? "active" : ""}" data-orient="vertical">\u5F37\u5236\u76F4\u6392</button>
          <button type="button" class="${s.orientationPref === "horizontal" ? "active" : ""}" data-orient="horizontal">\u5F37\u5236\u6A6B\u6392</button>
        </div>
      </div>

      <div class="ml-group">
        <div class="ml-label">\u7DB2\u9801\u6587\u7AE0\u986F\u793A\u65B9\u5F0F</div>
        <div class="ml-seg">
          <button type="button" class="${s.domDisplayMode === "replace" ? "active" : ""}" data-dommode="replace">\u539F\u4F4D\u66FF\u63DB</button>
          <button type="button" class="${s.domDisplayMode === "bilingual" ? "active" : ""}" data-dommode="bilingual">\u96D9\u8A9E\u5C0D\u7167</button>
        </div>
      </div>

      <div class="ml-group">
        <div class="ml-label-row">
          <span>\u5D4C\u5B57\u5B57\u9AD4\u7E2E\u653E\uFF08\u5373\u6642\u91CD\u7E6A\uFF09</span>
          <strong id="ml-scale-val">${Math.round(s.fontScale * 100)}%</strong>
        </div>
        <input class="ml-range" type="range" min="0.8" max="1.25" step="0.05" value="${s.fontScale}" data-field="fontScale" />
      </div>

      <div class="ml-stats">
        <div><span>\u5DF2\u8B6F\u5716\u7247</span><strong>${st.imagesTranslated}</strong></div>
        <div><span>\u5C0D\u767D\u6846</span><strong>${st.regionsTranslated}</strong></div>
        <div><span>\u6587\u7AE0\u6BB5</span><strong>${st.textBlocksTranslated}</strong></div>
        <div><span>\u5FEB\u53D6</span><strong>${st.cacheHits}</strong></div>
      </div>
    `;
    }
    renderSettingsTab(s) {
      const provInfo = PROVIDER_DEFAULTS[s.provider];
      const showKey = s.provider !== "demo";
      const showCustomUrl = s.provider === "openai-compatible";
      return `
      <div class="ml-group">
        <label class="ml-label">AI \u8996\u89BA\u8207\u7FFB\u8B6F\u4F9B\u61C9\u5546</label>
        <select class="ml-input" data-field="provider">
          ${["gemini", "openai", "openai-compatible", "demo"].map(
        (id) => `<option value="${id}" ${s.provider === id ? "selected" : ""}>${PROVIDER_DEFAULTS[id].label}</option>`
      ).join("")}
        </select>
      </div>

      ${showCustomUrl ? `<div class="ml-group">
              <label class="ml-label">API Base URL</label>
              <input class="ml-input" type="url" placeholder="https://openrouter.ai/api/v1" value="${escapeAttr(s.customBaseUrl)}" data-field="customBaseUrl" />
            </div>` : ""}

      ${showKey ? `<div class="ml-group">
              <label class="ml-label">API Key\uFF08\u50C5\u5132\u5B58\u65BC\u672C\u6A5F\u88DD\u7F6E\uFF09</label>
              <input class="ml-input" type="password" placeholder="\u8CBC\u4E0A\u4F60\u7684 API Key..." value="${escapeAttr(s.apiKey)}" data-field="apiKey" autocomplete="off" />
            </div>` : ""}

      ${s.provider !== "demo" ? `<div class="ml-group">
              <label class="ml-label">\u6A21\u578B\u540D\u7A31</label>
              <input class="ml-input" type="text" list="ml-models-list" value="${escapeAttr(s.model)}" placeholder="${escapeAttr(provInfo.defaultModel)}" data-field="model" />
              <datalist id="ml-models-list">
                ${provInfo.models.map((m) => `<option value="${escapeAttr(m)}"></option>`).join("")}
              </datalist>
            </div>` : ""}

      <div class="ml-group">
        <label class="ml-label">\u7E41\u9AD4\u4E2D\u6587\u7FFB\u8B6F\u98A8\u683C</label>
        <select class="ml-input" data-field="style">
          ${["zh-TW", "zh-HK-written", "zh-HK-cantonese"].map(
        (st) => `<option value="${st}" ${s.style === st ? "selected" : ""}>${STYLE_LABELS[st]}</option>`
      ).join("")}
        </select>
      </div>

      <div class="ml-checks">
        <label class="ml-check">
          <input type="checkbox" ${s.incognitoMode ? "checked" : ""} data-field="incognitoMode" />
          <span>\u7121\u75D5\u6A21\u5F0F\uFF08\u4E0D\u5B58\u672C\u5730\u5FEB\u53D6\uFF0C\u4E26\u505C\u7528 API \u8A18\u9304\uFF09</span>
        </label>
        <label class="ml-check">
          <input type="checkbox" ${s.translateSfx ? "checked" : ""} data-field="translateSfx" />
          <span>\u540C\u6642\u7FFB\u8B6F\u6F2B\u756B\u64EC\u8072\u8A5E\uFF08SFX\uFF09</span>
        </label>
        <label class="ml-check">
          <input type="checkbox" ${s.showOriginalOnHover ? "checked" : ""} data-field="showOriginalOnHover" />
          <span>\u6ED1\u9F20\u61F8\u505C\u5C0D\u767D\u6846\u986F\u793A\u539F\u6587\u63D0\u793A</span>
        </label>
      </div>

      <div class="ml-quick-row">
        <button type="button" class="ml-cta is-on" data-act="save-settings">\u5132\u5B58\u8A2D\u5B9A</button>
        <button type="button" class="ml-sec-btn" data-act="test-api">\u6E2C\u8A66\u9023\u7DDA</button>
      </div>
      <button type="button" class="ml-sec-btn" data-act="clear-cache">\u6E05\u9664\u5FEB\u53D6\u4E26\u91CD\u65B0\u7FFB\u8B6F</button>

      ${this.testStatusText ? `<div class="ml-alert ${this.testStatusOk ? "ok" : "err"}">${escapeHtml(this.testStatusText)}</div>` : ""}
      <div class="ml-footnote">\u57F7\u884C\u74B0\u5883\uFF1A${this.transport.platformName} \xB7 \u5FEB\u6377\u9375 Alt+M \u958B\u95DC / Alt+O \u5C0D\u7167\u539F\u5716</div>
    `;
    }
    bindDrawerEvents() {
      const root = this.drawerEl;
      root.querySelector('[data-act="close"]')?.addEventListener("click", () => this.closeDrawer());
      root.querySelectorAll("[data-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.activeTab = btn.dataset.tab;
          this.render();
        });
      });
      root.querySelector('[data-act="toggle-enabled"]')?.addEventListener("click", () => {
        this.actions.onToggleEnabled();
      });
      root.querySelector('[data-act="toggle-original"]')?.addEventListener("click", () => {
        this.actions.onToggleOriginal();
      });
      root.querySelector('[data-act="scan-now"]')?.addEventListener("click", () => {
        this.actions.onScanNow();
      });
      root.querySelector('[data-act="toggle-incognito"]')?.addEventListener("click", () => {
        const next = !this.getSettings().incognitoMode;
        void this.actions.onUpdateSettings({ incognitoMode: next });
      });
      root.querySelector('[data-act="clear-cache"]')?.addEventListener("click", () => {
        void this.actions.onClearCacheAndRetranslate();
      });
      root.querySelectorAll("[data-model-preset]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const model = btn.dataset.modelPreset;
          if (model) {
            void this.actions.onUpdateSettings({ provider: "gemini", model });
          }
        });
      });
      root.querySelectorAll("[data-scope]").forEach((btn) => {
        btn.addEventListener("click", () => {
          void this.actions.onUpdateSettings({ scope: btn.dataset.scope });
        });
      });
      root.querySelectorAll("[data-orient]").forEach((btn) => {
        btn.addEventListener("click", () => {
          void this.actions.onUpdateSettings(
            { orientationPref: btn.dataset.orient },
            true
          );
        });
      });
      root.querySelectorAll("[data-dommode]").forEach((btn) => {
        btn.addEventListener("click", () => {
          void this.actions.onUpdateSettings({
            domDisplayMode: btn.dataset.dommode
          });
        });
      });
      const range = root.querySelector('input[data-field="fontScale"]');
      if (range) {
        range.addEventListener("input", () => {
          const val = parseFloat(range.value);
          const label = root.querySelector("#ml-scale-val");
          if (label) label.textContent = `${Math.round(val * 100)}%`;
          void this.actions.onUpdateSettings({ fontScale: val }, true);
        });
      }
      const providerSel = root.querySelector('select[data-field="provider"]');
      if (providerSel) {
        providerSel.addEventListener("change", () => {
          const prov = providerSel.value;
          void this.actions.onUpdateSettings({
            provider: prov,
            model: PROVIDER_DEFAULTS[prov].defaultModel
          });
        });
      }
      root.querySelector('[data-act="save-settings"]')?.addEventListener("click", async () => {
        const partial = this.readSettingsForm();
        this.testStatusText = "\u8A2D\u5B9A\u5DF2\u5132\u5B58\uFF01";
        this.testStatusOk = true;
        await this.actions.onUpdateSettings(partial);
      });
      root.querySelector('[data-act="test-api"]')?.addEventListener("click", async () => {
        const partial = this.readSettingsForm();
        await this.actions.onUpdateSettings(partial);
        this.testStatusText = "\u6B63\u5728\u6E2C\u8A66\u9023\u7DDA\u2026";
        this.testStatusOk = true;
        this.render();
        const res = await testProviderConnection(this.getSettings(), this.transport);
        this.testStatusText = res.message;
        this.testStatusOk = res.ok;
        this.render();
      });
    }
    readSettingsForm() {
      const root = this.drawerEl;
      const partial = {};
      const provider = root.querySelector('select[data-field="provider"]')?.value;
      if (provider) partial.provider = provider;
      const apiKey = root.querySelector('input[data-field="apiKey"]')?.value;
      if (apiKey !== void 0) partial.apiKey = apiKey.trim();
      const model = root.querySelector('input[data-field="model"]')?.value;
      if (model !== void 0 && model.trim()) partial.model = model.trim();
      const customBaseUrl = root.querySelector('input[data-field="customBaseUrl"]')?.value;
      if (customBaseUrl !== void 0) partial.customBaseUrl = customBaseUrl.trim();
      const style = root.querySelector('select[data-field="style"]')?.value;
      if (style) partial.style = style;
      const incog = root.querySelector('input[data-field="incognitoMode"]');
      if (incog) partial.incognitoMode = incog.checked;
      const sfx = root.querySelector('input[data-field="translateSfx"]');
      if (sfx) partial.translateSfx = sfx.checked;
      const hover = root.querySelector('input[data-field="showOriginalOnHover"]');
      if (hover) partial.showOriginalOnHover = hover.checked;
      return partial;
    }
    setupDragAndTap(pill) {
      let dragging = false;
      let moved = false;
      let startX = 0;
      let startY = 0;
      let origRight = 18;
      let origBottom = 26;
      const onStart = (clientX, clientY) => {
        dragging = true;
        moved = false;
        startX = clientX;
        startY = clientY;
        const rect = pill.getBoundingClientRect();
        origRight = window.innerWidth - rect.right;
        origBottom = window.innerHeight - rect.bottom;
      };
      const onMove = (clientX, clientY) => {
        if (!dragging) return;
        const dx = clientX - startX;
        const dy = clientY - startY;
        if (Math.hypot(dx, dy) > 6) moved = true;
        if (!moved) return;
        const nextRight = Math.max(8, Math.min(window.innerWidth - 64, origRight - dx));
        const nextBottom = Math.max(12, Math.min(window.innerHeight - 64, origBottom - dy));
        pill.style.right = `${nextRight}px`;
        pill.style.bottom = `${nextBottom}px`;
      };
      let suppressNextClick = false;
      const onEnd = () => {
        if (!dragging) return;
        dragging = false;
        if (moved) {
          suppressNextClick = true;
          setTimeout(() => {
            suppressNextClick = false;
          }, 80);
        }
      };
      pill.addEventListener("click", (e) => {
        e.stopPropagation();
        if (suppressNextClick) return;
        this.drawerOpen = !this.drawerOpen;
        this.render();
      });
      pill.addEventListener("mousedown", (e) => {
        onStart(e.clientX, e.clientY);
      });
      window.addEventListener("mousemove", (e) => onMove(e.clientX, e.clientY));
      window.addEventListener("mouseup", () => onEnd());
      pill.addEventListener(
        "touchstart",
        (e) => {
          if (e.touches.length !== 1) return;
          onStart(e.touches[0].clientX, e.touches[0].clientY);
        },
        { passive: true }
      );
      window.addEventListener(
        "touchmove",
        (e) => {
          if (!dragging || e.touches.length !== 1) return;
          onMove(e.touches[0].clientX, e.touches[0].clientY);
        },
        { passive: true }
      );
      window.addEventListener("touchend", () => onEnd());
    }
  };
  function escapeHtml(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  function escapeAttr(s) {
    return escapeHtml(s).replace(/"/g, "&quot;");
  }
  var UI_STYLES = `
  * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif; }

  .ml-pill {
    position: fixed;
    right: 18px;
    bottom: 26px;
    height: 46px;
    min-width: 46px;
    padding: 0 13px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: linear-gradient(135deg, #1e1b4b 0%, #312e81 55%, #4338ca 100%);
    color: #fff;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    box-shadow: 0 10px 28px rgba(15, 23, 42, 0.42);
    cursor: pointer;
    pointer-events: auto;
    user-select: none;
    -webkit-user-select: none;
    touch-action: none;
    transition: transform 140ms ease, box-shadow 140ms ease;
  }
  .ml-pill:active { transform: scale(0.95); }
  .ml-pill.is-on {
    background: linear-gradient(135deg, #4f46e5 0%, #0284c7 100%);
    box-shadow: 0 10px 30px rgba(79, 70, 229, 0.55);
  }
  .ml-pill-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #94a3b8;
  }
  .ml-pill.is-on .ml-pill-dot {
    background: #4ade80;
    box-shadow: 0 0 8px #4ade80;
  }
  .ml-pill.is-busy .ml-pill-dot {
    background: #38bdf8;
    animation: mlpulse 0.9s ease-in-out infinite;
  }
  .ml-pill-icon {
    font-size: 16px;
    font-weight: 800;
    letter-spacing: 0.02em;
  }
  .ml-pill-count {
    font-size: 11px;
    font-weight: 700;
    color: #e0f2fe;
  }
  .ml-pill-count:empty { display: none; }

  .ml-drawer {
    position: fixed;
    right: 18px;
    bottom: 84px;
    width: 344px;
    max-width: calc(100vw - 24px);
    max-height: min(78vh, 620px);
    display: none;
    flex-direction: column;
    border-radius: 18px;
    background: rgba(15, 23, 42, 0.95);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    border: 1px solid rgba(148, 163, 184, 0.22);
    color: #f8fafc;
    box-shadow: 0 22px 54px rgba(0, 0, 0, 0.5);
    overflow: hidden;
    pointer-events: auto;
  }
  .ml-drawer.open { display: flex; }

  @media (max-width: 560px) {
    .ml-drawer {
      left: 10px;
      right: 10px;
      bottom: 82px;
      width: auto;
      max-width: none;
      max-height: 76vh;
      border-radius: 20px;
    }
  }

  .ml-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 13px 15px 10px;
    border-bottom: 1px solid rgba(148, 163, 184, 0.14);
  }
  .ml-brand { display: flex; align-items: center; gap: 10px; }
  .ml-logo {
    width: 30px; height: 30px; border-radius: 9px;
    background: linear-gradient(135deg, #6366f1, #0ea5e9);
    display: inline-flex; align-items: center; justify-content: center;
    font-weight: 900; font-size: 15px; color: #fff;
  }
  .ml-title { font-weight: 800; font-size: 14px; line-height: 1.2; display: flex; align-items: center; gap: 6px; }
  .ml-incog-tag {
    font-size: 10px;
    font-weight: 700;
    padding: 1px 6px;
    border-radius: 999px;
    background: rgba(168, 85, 247, 0.25);
    border: 1px solid rgba(192, 132, 252, 0.55);
    color: #e9d5ff;
  }
  .ml-sub { font-size: 11px; color: #94a3b8; margin-top: 2px; }
  .ml-icon-btn {
    width: 28px; height: 28px; border-radius: 8px; border: 0;
    background: rgba(255,255,255,0.08); color: #cbd5e1; cursor: pointer;
    font-size: 13px;
  }
  .ml-icon-btn:hover { background: rgba(255,255,255,0.16); color: #fff; }

  .ml-tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
    padding: 8px 14px 4px;
  }
  .ml-tab {
    border: 0;
    border-radius: 9px;
    padding: 7px 10px;
    background: rgba(255,255,255,0.06);
    color: #94a3b8;
    font-size: 12.5px;
    font-weight: 700;
    cursor: pointer;
  }
  .ml-tab.active {
    background: rgba(99, 102, 241, 0.25);
    color: #e0e7ff;
    box-shadow: inset 0 0 0 1px rgba(129, 140, 248, 0.5);
  }

  .ml-body {
    padding: 12px 14px 15px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 11px;
  }

  .ml-primary-row, .ml-quick-row {
    display: grid;
    grid-template-columns: 1.4fr 1fr;
    gap: 8px;
  }
  .ml-quick-row { grid-template-columns: 1fr 1fr; }

  .ml-cta {
    border: 0;
    border-radius: 11px;
    padding: 10px 12px;
    background: rgba(255,255,255,0.1);
    color: #f8fafc;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    transition: background 140ms ease;
  }
  .ml-cta.is-on {
    background: linear-gradient(135deg, #4f46e5, #0284c7);
  }
  .ml-sec-btn {
    border: 1px solid rgba(148,163,184,0.24);
    border-radius: 11px;
    padding: 9px 10px;
    background: rgba(255,255,255,0.05);
    color: #e2e8f0;
    font-size: 12.5px;
    font-weight: 600;
    cursor: pointer;
  }
  .ml-sec-btn.is-active {
    background: rgba(245, 158, 11, 0.22);
    border-color: rgba(251, 191, 36, 0.6);
    color: #fde68a;
  }
  .ml-sec-btn.is-incog {
    background: rgba(168, 85, 247, 0.2);
    border-color: rgba(192, 132, 252, 0.55);
    color: #e9d5ff;
  }

  .ml-group { display: flex; flex-direction: column; gap: 5px; }
  .ml-label, .ml-label-row {
    font-size: 11.5px;
    font-weight: 600;
    color: #94a3b8;
  }
  .ml-label-row { display: flex; justify-content: space-between; align-items: center; }
  .ml-label-row strong { color: #e2e8f0; }

  .ml-seg {
    display: flex;
    gap: 4px;
    background: rgba(255,255,255,0.05);
    padding: 3px;
    border-radius: 10px;
  }
  .ml-seg button {
    flex: 1;
    border: 0;
    border-radius: 8px;
    padding: 6px 4px;
    background: transparent;
    color: #cbd5e1;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .ml-seg button.active {
    background: #4f46e5;
    color: #fff;
  }

  .ml-input {
    width: 100%;
    padding: 8px 10px;
    border-radius: 9px;
    border: 1px solid rgba(148,163,184,0.28);
    background: rgba(15, 23, 42, 0.85);
    color: #f8fafc;
    font-size: 12.5px;
    outline: none;
  }
  .ml-input:focus { border-color: #6366f1; }

  .ml-range { width: 100%; accent-color: #6366f1; }

  .ml-checks { display: flex; flex-direction: column; gap: 7px; }
  .ml-check {
    display: flex; align-items: center; gap: 8px;
    font-size: 12.5px; color: #e2e8f0; cursor: pointer;
  }
  .ml-check input { accent-color: #6366f1; width: 15px; height: 15px; }

  .ml-stats {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
    padding-top: 6px;
    border-top: 1px solid rgba(148,163,184,0.14);
  }
  .ml-stats > div {
    background: rgba(255,255,255,0.04);
    border-radius: 9px;
    padding: 6px 4px;
    text-align: center;
  }
  .ml-stats span { display: block; font-size: 10px; color: #94a3b8; }
  .ml-stats strong { display: block; font-size: 14px; color: #f8fafc; margin-top: 2px; }

  .ml-alert {
    padding: 8px 10px;
    border-radius: 9px;
    font-size: 12px;
    line-height: 1.45;
  }
  .ml-alert.warn { background: rgba(245,158,11,0.16); border: 1px solid rgba(251,191,36,0.4); color: #fde68a; }
  .ml-alert.err { background: rgba(239,68,68,0.16); border: 1px solid rgba(248,113,113,0.4); color: #fecaca; }
  .ml-alert.ok { background: rgba(34,197,94,0.16); border: 1px solid rgba(74,222,128,0.4); color: #bbf7d0; }

  .ml-footnote {
    font-size: 10.5px;
    color: #64748b;
    text-align: center;
  }

  @keyframes mlpulse {
    0%, 100% { transform: scale(1); opacity: 1; }
    50% { transform: scale(1.45); opacity: 0.65; }
  }
`;

  // src/shared/image-capture.ts
  function computeVerticalTiles(width, height, maxTileHeight = 1600, overlapPx = 160) {
    const aspect = height / Math.max(1, width);
    if (height <= 2e3 || aspect < 2.2) {
      return [{ yStart: 0, yEnd: height, width, height }];
    }
    const effectiveMax = Math.max(900, Math.min(maxTileHeight, Math.round(width * 2)));
    const overlap = Math.min(overlapPx, Math.round(effectiveMax * 0.14));
    const step = Math.max(400, effectiveMax - overlap);
    const tiles = [];
    let y = 0;
    while (y < height) {
      const yEnd = Math.min(height, y + effectiveMax);
      tiles.push({ yStart: y, yEnd, width, height: yEnd - y });
      if (yEnd >= height) break;
      y += step;
    }
    return tiles;
  }
  function mapTileRegionToFullImage(region, tile, fullHeight) {
    const [ty1, tx1, ty2, tx2] = region.box_2d;
    const absY1 = tile.yStart + ty1 / 1e3 * tile.height;
    const absY2 = tile.yStart + ty2 / 1e3 * tile.height;
    const fullY1 = Math.max(0, Math.min(1e3, Math.round(absY1 / fullHeight * 1e3)));
    const fullY2 = Math.max(0, Math.min(1e3, Math.round(absY2 / fullHeight * 1e3)));
    return {
      ...region,
      box_2d: [fullY1, tx1, fullY2, tx2]
    };
  }
  function mergeTiledRegions(tileRegionLists) {
    const merged = [];
    for (const list of tileRegionLists) {
      for (const region of list) {
        const dupIdx = merged.findIndex(
          (existing) => computeBoxIoU(existing.box_2d, region.box_2d) > 0.42
        );
        if (dupIdx === -1) {
          merged.push(region);
        } else {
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
  function loadImageElement(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("\u7121\u6CD5\u8F09\u5165\u5716\u7247\u50CF\u7D20\u8CC7\u6599"));
      img.src = src;
    });
  }
  async function captureElementToCanvas(el, transport) {
    const demoId = el.dataset.mangalensDemoId || void 0;
    if (el instanceof HTMLCanvasElement) {
      const w2 = el.width;
      const h2 = el.height;
      if (w2 === 0 || h2 === 0) throw new Error("\u756B\u5E03\u5C3A\u5BF8\u70BA 0");
      const copy = document.createElement("canvas");
      copy.width = w2;
      copy.height = h2;
      const ctx2 = copy.getContext("2d", { willReadFrequently: true });
      if (!ctx2) throw new Error("\u7121\u6CD5\u5EFA\u7ACB Canvas 2D Context");
      ctx2.drawImage(el, 0, 0);
      ctx2.getImageData(0, 0, 1, 1);
      const sampleData = copy.toDataURL("image/jpeg", 0.4).slice(0, 160);
      return {
        canvas: copy,
        naturalWidth: w2,
        naturalHeight: h2,
        cacheSeed: `canvas:${w2}x${h2}:${demoId ?? sampleData}`,
        demoId
      };
    }
    const srcUrl = el.currentSrc || el.src;
    const w = el.naturalWidth || el.clientWidth;
    const h = el.naturalHeight || el.clientHeight;
    if (!srcUrl || w === 0 || h === 0) {
      throw new Error("\u5716\u7247\u5C1A\u672A\u8F09\u5165\u5B8C\u6210");
    }
    try {
      const directCanvas = document.createElement("canvas");
      directCanvas.width = w;
      directCanvas.height = h;
      const ctx2 = directCanvas.getContext("2d", { willReadFrequently: true });
      if (ctx2) {
        ctx2.drawImage(el, 0, 0, w, h);
        ctx2.getImageData(0, 0, 1, 1);
        return {
          canvas: directCanvas,
          naturalWidth: w,
          naturalHeight: h,
          cacheSeed: `img:${w}x${h}:${demoId ?? srcUrl.slice(0, 240)}`,
          demoId
        };
      }
    } catch {
    }
    const fetched = await transport.fetchImageAsDataUrl(srcUrl);
    if (!fetched.ok || !fetched.dataUrl) {
      throw new Error(`\u7121\u6CD5\u8DE8\u7DB2\u57DF\u8B80\u53D6\u5716\u7247\uFF08${fetched.error ?? "CORS \u9650\u5236"}\uFF09`);
    }
    const cleanImg = await loadImageElement(fetched.dataUrl);
    const cw = cleanImg.naturalWidth || w;
    const ch = cleanImg.naturalHeight || h;
    const cleanCanvas = document.createElement("canvas");
    cleanCanvas.width = cw;
    cleanCanvas.height = ch;
    const ctx = cleanCanvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("\u7121\u6CD5\u5EFA\u7ACB Canvas 2D Context");
    ctx.drawImage(cleanImg, 0, 0, cw, ch);
    return {
      canvas: cleanCanvas,
      naturalWidth: cw,
      naturalHeight: ch,
      cacheSeed: `img:${cw}x${ch}:${demoId ?? srcUrl.slice(0, 240)}`,
      demoId
    };
  }
  function encodeTilePayload(sourceCanvas, tile, demoId, maxLongestEdge = 1120) {
    const longest = Math.max(tile.width, tile.height);
    const scale = longest > maxLongestEdge ? maxLongestEdge / longest : 1;
    const targetW = Math.max(1, Math.round(tile.width * scale));
    const targetH = Math.max(1, Math.round(tile.height * scale));
    const out = document.createElement("canvas");
    out.width = targetW;
    out.height = targetH;
    const ctx = out.getContext("2d");
    if (!ctx) throw new Error("\u7121\u6CD5\u5EFA\u7ACB\u7DE8\u78BC\u7528\u756B\u5E03");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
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
    const dataUrl = out.toDataURL("image/jpeg", 0.8);
    const base64Data = dataUrl.split(",")[1] ?? "";
    return {
      base64Data,
      mimeType: "image/jpeg",
      width: targetW,
      height: targetH,
      demoId
    };
  }

  // src/shared/inpainting.ts
  function box2dToPixelRect(box, imgW, imgH) {
    const [ymin, xmin, ymax, xmax] = box;
    const x = Math.max(0, Math.min(imgW - 1, Math.floor(xmin / 1e3 * imgW)));
    const y = Math.max(0, Math.min(imgH - 1, Math.floor(ymin / 1e3 * imgH)));
    const x2 = Math.max(x + 1, Math.min(imgW, Math.ceil(xmax / 1e3 * imgW)));
    const y2 = Math.max(y + 1, Math.min(imgH, Math.ceil(ymax / 1e3 * imgH)));
    return { x, y, w: x2 - x, h: y2 - y };
  }
  function parseHexRgb(hex) {
    const m = hex.trim().match(/^#([0-9a-f]{6})$/i);
    if (!m) return null;
    const v = parseInt(m[1], 16);
    return [v >> 16 & 255, v >> 8 & 255, v & 255];
  }
  function rgbToHex(r, g, b) {
    const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }
  function relativeLuminance(rgb) {
    const [r, g, b] = rgb.map((c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function contrastRatio(rgb1, rgb2) {
    const l1 = relativeLuminance(rgb1);
    const l2 = relativeLuminance(rgb2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function colorDist(r1, g1, b1, r2, g2, b2) {
    const dr = r1 - r2;
    const dg = g1 - g2;
    const db = b1 - b2;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  }
  function sampleRegionBackground(patch, regionType, hintBgRgb, hintTextRgb, subRect) {
    const { width: w, height: h, data } = patch;
    const rx0 = subRect ? Math.max(0, subRect.x) : 0;
    const ry0 = subRect ? Math.max(0, subRect.y) : 0;
    const rw = subRect ? Math.min(w - rx0, subRect.w) : w;
    const rh = subRect ? Math.min(h - ry0, subRect.h) : h;
    const samples = [];
    const pushIfClean = (px, py) => {
      const idx = (py * w + px) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      if (hintBgRgb) {
        const dText = colorDist(r, g, b, hintTextRgb[0], hintTextRgb[1], hintTextRgb[2]);
        const dBg = colorDist(r, g, b, hintBgRgb[0], hintBgRgb[1], hintBgRgb[2]);
        if (dText < 52 && dBg > 55) return;
      }
      samples.push([r, g, b]);
    };
    if (regionType === "speech_bubble" || regionType === "narration_box") {
      const cx = rx0 + rw / 2;
      const cy = ry0 + rh / 2;
      const radX = Math.max(4, rw * 0.42);
      const radY = Math.max(4, rh * 0.42);
      const stepX = Math.max(2, Math.floor(rw / 24));
      const stepY = Math.max(2, Math.floor(rh / 24));
      for (let y = ry0 + 2; y < ry0 + rh - 2; y += stepY) {
        for (let x = rx0 + 2; x < rx0 + rw - 2; x += stepX) {
          if (regionType === "speech_bubble") {
            const dx = (x - cx) / radX;
            const dy = (y - cy) / radY;
            if (dx * dx + dy * dy > 0.92) continue;
          }
          pushIfClean(x, y);
        }
      }
    } else {
      const stepX = Math.max(1, Math.floor(w / 48));
      const stepY = Math.max(1, Math.floor(h / 48));
      for (let x = 0; x < w; x += stepX) {
        pushIfClean(x, 0);
        pushIfClean(x, Math.min(h - 1, 2));
        pushIfClean(x, h - 1);
        pushIfClean(x, Math.max(0, h - 3));
      }
      for (let y = 0; y < h; y += stepY) {
        pushIfClean(0, y);
        pushIfClean(Math.min(w - 1, 2), y);
        pushIfClean(w - 1, y);
        pushIfClean(Math.max(0, w - 3), y);
      }
    }
    if (samples.length === 0) {
      return { bgRgb: hintBgRgb ?? [255, 255, 255], stdDev: 0 };
    }
    const buckets = /* @__PURE__ */ new Map();
    for (const [r, g, b] of samples) {
      const key = `${r >> 4}_${g >> 4}_${b >> 4}`;
      const entry = buckets.get(key) ?? { count: 0, sumR: 0, sumG: 0, sumB: 0 };
      entry.count++;
      entry.sumR += r;
      entry.sumG += g;
      entry.sumB += b;
      buckets.set(key, entry);
    }
    let best = { count: 0, sumR: 0, sumG: 0, sumB: 0 };
    for (const b of buckets.values()) {
      if (b.count > best.count) best = b;
    }
    const modeRgb = [
      Math.round(best.sumR / best.count),
      Math.round(best.sumG / best.count),
      Math.round(best.sumB / best.count)
    ];
    let bgRgb = modeRgb;
    if (hintBgRgb) {
      const modeShare = best.count / samples.length;
      const distToHint = colorDist(
        modeRgb[0],
        modeRgb[1],
        modeRgb[2],
        hintBgRgb[0],
        hintBgRgb[1],
        hintBgRgb[2]
      );
      if (modeShare < 0.35 && distToHint > 65) {
        bgRgb = hintBgRgb;
      }
    }
    let sqSum = 0;
    for (const [r, g, b] of samples) {
      const d = colorDist(r, g, b, bgRgb[0], bgRgb[1], bgRgb[2]);
      sqSum += d * d;
    }
    const stdDev = Math.sqrt(sqSum / samples.length);
    return { bgRgb, stdDev };
  }
  function trySnapAndEraseClosedBubble(patch, localAiRect, bgRgb, patchOffsetX, patchOffsetY) {
    const { width: w, height: h, data } = patch;
    const total = w * h;
    if (w < 16 || h < 16 || total > 9e5) return null;
    const bgTol = 38;
    const isBg = new Uint8Array(total);
    for (let p = 0; p < total; p++) {
      const o = p * 4;
      if (colorDist(data[o], data[o + 1], data[o + 2], bgRgb[0], bgRgb[1], bgRgb[2]) <= bgTol) {
        isBg[p] = 1;
      }
    }
    const visitedBg = new Uint8Array(total);
    const queue = new Int32Array(total);
    let qHead = 0;
    let qTail = 0;
    const seedX0 = Math.max(1, Math.floor(localAiRect.x + localAiRect.w * 0.16));
    const seedX1 = Math.min(w - 2, Math.ceil(localAiRect.x + localAiRect.w * 0.84));
    const seedY0 = Math.max(1, Math.floor(localAiRect.y + localAiRect.h * 0.16));
    const seedY1 = Math.min(h - 2, Math.ceil(localAiRect.y + localAiRect.h * 0.84));
    for (let y = seedY0; y <= seedY1; y += 2) {
      const row = y * w;
      for (let x = seedX0; x <= seedX1; x += 2) {
        const p = row + x;
        if (isBg[p] && !visitedBg[p]) {
          visitedBg[p] = 1;
          queue[qTail++] = p;
        }
      }
    }
    if (qTail < 12) return null;
    let perimeterHits = 0;
    while (qHead < qTail) {
      const p = queue[qHead++];
      const x = p % w;
      const y = (p - x) / w;
      if (x === 0 || x === w - 1 || y === 0 || y === h - 1) {
        perimeterHits++;
      }
      if (x > 0) {
        const np = p - 1;
        if (isBg[np] && !visitedBg[np]) {
          visitedBg[np] = 1;
          queue[qTail++] = np;
        }
      }
      if (x < w - 1) {
        const np = p + 1;
        if (isBg[np] && !visitedBg[np]) {
          visitedBg[np] = 1;
          queue[qTail++] = np;
        }
      }
      if (y > 0) {
        const np = p - w;
        if (isBg[np] && !visitedBg[np]) {
          visitedBg[np] = 1;
          queue[qTail++] = np;
        }
      }
      if (y < h - 1) {
        const np = p + w;
        if (isBg[np] && !visitedBg[np]) {
          visitedBg[np] = 1;
          queue[qTail++] = np;
        }
      }
    }
    const perimeterLen = 2 * (w + h);
    if (perimeterHits > Math.max(8, perimeterLen * 0.035)) {
      return null;
    }
    const exterior = new Uint8Array(total);
    qHead = 0;
    qTail = 0;
    const seedExt = (x, y) => {
      const p = y * w + x;
      if (!visitedBg[p] && !exterior[p]) {
        exterior[p] = 1;
        queue[qTail++] = p;
      }
    };
    for (let x = 0; x < w; x++) {
      seedExt(x, 0);
      seedExt(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      seedExt(0, y);
      seedExt(w - 1, y);
    }
    while (qHead < qTail) {
      const p = queue[qHead++];
      const x = p % w;
      const y = (p - x) / w;
      if (x > 0) {
        const np = p - 1;
        if (!visitedBg[np] && !exterior[np]) {
          exterior[np] = 1;
          queue[qTail++] = np;
        }
      }
      if (x < w - 1) {
        const np = p + 1;
        if (!visitedBg[np] && !exterior[np]) {
          exterior[np] = 1;
          queue[qTail++] = np;
        }
      }
      if (y > 0) {
        const np = p - w;
        if (!visitedBg[np] && !exterior[np]) {
          exterior[np] = 1;
          queue[qTail++] = np;
        }
      }
      if (y < h - 1) {
        const np = p + w;
        if (!visitedBg[np] && !exterior[np]) {
          exterior[np] = 1;
          queue[qTail++] = np;
        }
      }
    }
    const rowCounts = new Int32Array(h);
    const colCounts = new Int32Array(w);
    let insideArea = 0;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        if (exterior[row + x] === 0) {
          rowCounts[y]++;
          colCounts[x]++;
          insideArea++;
        }
      }
    }
    const aiArea = localAiRect.w * localAiRect.h;
    if (insideArea < aiArea * 0.35 || insideArea > aiArea * 2.9) {
      return null;
    }
    let maxRowW = 0;
    let maxColH = 0;
    for (let y = 0; y < h; y++) if (rowCounts[y] > maxRowW) maxRowW = rowCounts[y];
    for (let x = 0; x < w; x++) if (colCounts[x] > maxColH) maxColH = colCounts[x];
    const rowThresh = Math.max(4, Math.floor(maxRowW * 0.28));
    const colThresh = Math.max(4, Math.floor(maxColH * 0.28));
    let bodyMinY = h;
    let bodyMaxY = 0;
    for (let y = 0; y < h; y++) {
      if (rowCounts[y] >= rowThresh) {
        if (y < bodyMinY) bodyMinY = y;
        if (y > bodyMaxY) bodyMaxY = y;
      }
    }
    let bodyMinX = w;
    let bodyMaxX = 0;
    for (let x = 0; x < w; x++) {
      if (colCounts[x] >= colThresh) {
        if (x < bodyMinX) bodyMinX = x;
        if (x > bodyMaxX) bodyMaxX = x;
      }
    }
    const bodyW = bodyMaxX - bodyMinX + 1;
    const bodyH = bodyMaxY - bodyMinY + 1;
    if (bodyW < localAiRect.w * 0.5 || bodyH < localAiRect.h * 0.5 || bodyW > localAiRect.w * 1.85 || bodyH > localAiRect.h * 1.85) {
      return null;
    }
    for (let p = 0; p < total; p++) {
      if (exterior[p] === 0) {
        const o = p * 4;
        data[o] = bgRgb[0];
        data[o + 1] = bgRgb[1];
        data[o + 2] = bgRgb[2];
      }
    }
    return {
      x: patchOffsetX + bodyMinX,
      y: patchOffsetY + bodyMinY,
      w: bodyW,
      h: bodyH
    };
  }
  function eraseUniformBubblePatch(patch, bgRgb, regionType, padPx) {
    const { width: w, height: h, data } = patch;
    const total = w * h;
    const protectedMask = new Uint8Array(total);
    const queue = new Int32Array(total);
    let qHead = 0;
    let qTail = 0;
    const borderDiffThreshold = 34;
    const isNonBg = (idxPix) => {
      const o = idxPix * 4;
      return colorDist(data[o], data[o + 1], data[o + 2], bgRgb[0], bgRgb[1], bgRgb[2]) > borderDiffThreshold;
    };
    const enqueueIfBorderConnected = (x, y) => {
      const p = y * w + x;
      if (protectedMask[p]) return;
      if (isNonBg(p)) {
        protectedMask[p] = 1;
        queue[qTail++] = p;
      }
    };
    for (let x = 0; x < w; x++) {
      enqueueIfBorderConnected(x, 0);
      enqueueIfBorderConnected(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      enqueueIfBorderConnected(0, y);
      enqueueIfBorderConnected(w - 1, y);
    }
    const cx = w / 2;
    const cy = h / 2;
    const coreRx = Math.max(4, (w - padPx * 2) * 0.45);
    const coreRy = Math.max(4, (h - padPx * 2) * 0.45);
    while (qHead < qTail) {
      const p = queue[qHead++];
      const px = p % w;
      const py = (p - px) / w;
      const nx = (px - cx) / coreRx;
      const ny = (py - cy) / coreRy;
      if (nx * nx + ny * ny < 0.78) continue;
      if (px > 0) {
        const np = p - 1;
        if (!protectedMask[np] && isNonBg(np)) {
          protectedMask[np] = 1;
          queue[qTail++] = np;
        }
      }
      if (px < w - 1) {
        const np = p + 1;
        if (!protectedMask[np] && isNonBg(np)) {
          protectedMask[np] = 1;
          queue[qTail++] = np;
        }
      }
      if (py > 0) {
        const np = p - w;
        if (!protectedMask[np] && isNonBg(np)) {
          protectedMask[np] = 1;
          queue[qTail++] = np;
        }
      }
      if (py < h - 1) {
        const np = p + w;
        if (!protectedMask[np] && isNonBg(np)) {
          protectedMask[np] = 1;
          queue[qTail++] = np;
        }
      }
    }
    const innerRx = Math.max(2, w / 2 - 2);
    const innerRy = Math.max(2, h / 2 - 2);
    const useEllipse = regionType === "speech_bubble";
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (protectedMask[p]) continue;
        let alpha = 0;
        if (useEllipse) {
          const dx = (x - cx) / innerRx;
          const dy = (y - cy) / innerRy;
          const dist = Math.hypot(dx, dy);
          if (dist <= 0.96) {
            alpha = 1;
          } else if (dist < 1.04) {
            alpha = (1.04 - dist) / 0.08;
          }
        } else {
          const margin = Math.max(1, padPx * 0.45);
          const distEdge = Math.min(x - margin, w - 1 - margin - x, y - margin, h - 1 - margin - y);
          if (distEdge >= 1.5) {
            alpha = 1;
          } else if (distEdge > -0.5) {
            alpha = (distEdge + 0.5) / 2;
          }
        }
        if (alpha <= 0) continue;
        const o = p * 4;
        data[o] = Math.round(data[o] * (1 - alpha) + bgRgb[0] * alpha);
        data[o + 1] = Math.round(data[o + 1] * (1 - alpha) + bgRgb[1] * alpha);
        data[o + 2] = Math.round(data[o + 2] * (1 - alpha) + bgRgb[2] * alpha);
      }
    }
  }
  function inpaintComplexPatch(patch, textRgb, outlineRgb, bgRgb) {
    const { width: w, height: h, data } = patch;
    const total = w * h;
    const mask = new Uint8Array(total);
    const inset = 2;
    const textThresh = 88;
    const outlineThresh = 64;
    let maskedCount = 0;
    for (let y = inset; y < h - inset; y++) {
      for (let x = inset; x < w - inset; x++) {
        const p = y * w + x;
        const o = p * 4;
        const r = data[o];
        const g = data[o + 1];
        const b = data[o + 2];
        const dText = colorDist(r, g, b, textRgb[0], textRgb[1], textRgb[2]);
        const dOutline = outlineRgb ? colorDist(r, g, b, outlineRgb[0], outlineRgb[1], outlineRgb[2]) : 999;
        const dBg = colorDist(r, g, b, bgRgb[0], bgRgb[1], bgRgb[2]);
        if (dText < textThresh || outlineRgb && dOutline < outlineThresh && dBg > 35) {
          mask[p] = 1;
          maskedCount++;
        }
      }
    }
    if (maskedCount < total * 0.04) {
      for (let y = inset + 2; y < h - inset - 2; y++) {
        for (let x = inset + 2; x < w - inset - 2; x++) {
          mask[y * w + x] = 1;
        }
      }
    } else {
      const dilated = new Uint8Array(mask);
      for (let pass = 0; pass < 3; pass++) {
        const src = pass === 0 ? mask : dilated.slice();
        for (let y = inset; y < h - inset; y++) {
          for (let x = inset; x < w - inset; x++) {
            const p = y * w + x;
            if (src[p] || src[p - 1] || src[p + 1] || src[p - w] || src[p + w]) {
              dilated[p] = 1;
            }
          }
        }
      }
      mask.set(dilated);
    }
    const bufR = new Float32Array(total);
    const bufG = new Float32Array(total);
    const bufB = new Float32Array(total);
    for (let p = 0; p < total; p++) {
      const o = p * 4;
      if (mask[p]) {
        bufR[p] = bgRgb[0];
        bufG[p] = bgRgb[1];
        bufB[p] = bgRgb[2];
      } else {
        bufR[p] = data[o];
        bufG[p] = data[o + 1];
        bufB[p] = data[o + 2];
      }
    }
    const iterations = Math.min(34, Math.max(18, Math.round(Math.min(w, h) * 0.28)));
    for (let it = 0; it < iterations; it++) {
      for (let y = inset; y < h - inset; y++) {
        const row = y * w;
        for (let x = inset; x < w - inset; x++) {
          const p = row + x;
          if (!mask[p]) continue;
          bufR[p] = (bufR[p - 1] + bufR[p + 1] + bufR[p - w] + bufR[p + w]) * 0.25;
          bufG[p] = (bufG[p - 1] + bufG[p + 1] + bufG[p - w] + bufG[p + w]) * 0.25;
          bufB[p] = (bufB[p - 1] + bufB[p + 1] + bufB[p - w] + bufB[p + w]) * 0.25;
        }
      }
    }
    for (let p = 0; p < total; p++) {
      if (!mask[p]) continue;
      const o = p * 4;
      data[o] = Math.round(Math.max(0, Math.min(255, bufR[p])));
      data[o + 1] = Math.round(Math.max(0, Math.min(255, bufG[p])));
      data[o + 2] = Math.round(Math.max(0, Math.min(255, bufB[p])));
    }
  }
  function eraseTextRegion(ctx, imgW, imgH, region) {
    const aiRect = box2dToPixelRect(region.box_2d, imgW, imgH);
    const hintTextRgb = parseHexRgb(region.textColor) ?? [17, 17, 17];
    const hintOutlineRgb = region.outlineColor ? parseHexRgb(region.outlineColor) : null;
    const hintBgRgb = region.bgColor !== "complex" ? parseHexRgb(region.bgColor) : null;
    if ((region.regionType === "speech_bubble" || region.regionType === "narration_box") && region.bgColor !== "complex") {
      const expX = Math.max(18, Math.min(96, Math.round(aiRect.w * 0.42)));
      const expY = Math.max(18, Math.min(96, Math.round(aiRect.h * 0.42)));
      const sx = Math.max(0, aiRect.x - expX);
      const sy = Math.max(0, aiRect.y - expY);
      const sw = Math.min(imgW - sx, aiRect.w + expX * 2);
      const sh = Math.min(imgH - sy, aiRect.h + expY * 2);
      const searchPatch = ctx.getImageData(sx, sy, sw, sh);
      const localAiRect = {
        x: aiRect.x - sx,
        y: aiRect.y - sy,
        w: aiRect.w,
        h: aiRect.h
      };
      const { bgRgb: bgRgb2, stdDev: stdDev2 } = sampleRegionBackground(
        searchPatch,
        region.regionType,
        hintBgRgb,
        hintTextRgb,
        localAiRect
      );
      if (stdDev2 < 55) {
        const snappedRect = trySnapAndEraseClosedBubble(
          searchPatch,
          localAiRect,
          bgRgb2,
          sx,
          sy
        );
        if (snappedRect) {
          ctx.putImageData(searchPatch, sx, sy);
          return {
            rect: snappedRect,
            bgColorHex: rgbToHex(bgRgb2[0], bgRgb2[1], bgRgb2[2]),
            bgRgb: bgRgb2,
            bgLuminance: relativeLuminance(bgRgb2),
            isComplex: false,
            snapped: true
          };
        }
      }
    }
    const padPx = region.regionType === "sfx" ? Math.max(8, Math.min(22, Math.round(Math.min(aiRect.w, aiRect.h) * 0.12))) : Math.max(5, Math.min(14, Math.round(Math.min(aiRect.w, aiRect.h) * 0.08)));
    const px = Math.max(0, aiRect.x - padPx);
    const py = Math.max(0, aiRect.y - padPx);
    const pw = Math.min(imgW - px, aiRect.w + padPx * 2);
    const ph = Math.min(imgH - py, aiRect.h + padPx * 2);
    const patch = ctx.getImageData(px, py, pw, ph);
    const { bgRgb, stdDev } = sampleRegionBackground(
      patch,
      region.regionType,
      hintBgRgb,
      hintTextRgb
    );
    const isComplex = region.bgColor === "complex" || region.regionType === "sfx" || region.regionType !== "speech_bubble" && region.regionType !== "narration_box" && stdDev > 34;
    if (isComplex) {
      inpaintComplexPatch(patch, hintTextRgb, hintOutlineRgb, bgRgb);
    } else {
      eraseUniformBubblePatch(patch, bgRgb, region.regionType, padPx);
    }
    ctx.putImageData(patch, px, py);
    return {
      rect: aiRect,
      bgColorHex: rgbToHex(bgRgb[0], bgRgb[1], bgRgb[2]),
      bgRgb,
      bgLuminance: relativeLuminance(bgRgb),
      isComplex,
      snapped: false
    };
  }

  // src/shared/typesetter.ts
  var VERTICAL_CHAR_MAP = {
    "\u300C": "\uFE41",
    "\u300D": "\uFE42",
    "\u300E": "\uFE43",
    "\u300F": "\uFE44",
    "\uFF08": "\uFE35",
    "\uFF09": "\uFE36",
    "(": "\uFE35",
    ")": "\uFE36",
    "\u3010": "\uFE3B",
    "\u3011": "\uFE3C",
    "\u300A": "\uFE3D",
    "\u300B": "\uFE3E",
    "\u3008": "\uFE3F",
    "\u3009": "\uFE40",
    "\u2014": "\uFE31",
    "\u2500": "\uFE31",
    "\uFF5E": "\uFE34",
    "~": "\uFE34",
    "\u2026": "\u22EE"
  };
  var VERTICAL_QUADRANT_PUNCT = /* @__PURE__ */ new Set(["\uFF0C", "\u3002", "\u3001"]);
  var NO_LINE_START = /* @__PURE__ */ new Set([
    "\uFF0C",
    "\u3002",
    "\u3001",
    "\uFF01",
    "\uFF1F",
    "!",
    "?",
    "\uFF1A",
    "\uFF1B",
    "\u300D",
    "\u300F",
    "\uFF09",
    ")",
    "\u3011",
    "\u300B",
    "\u3009",
    "\u2026",
    "\u2014",
    "\uFF5E",
    "\uFE42",
    "\uFE44",
    "\uFE36",
    "\uFE3C",
    "\uFE3E",
    "\uFE40",
    "\u22EE",
    "\uFE31",
    "\uFE34",
    "\uFF01\uFF1F",
    "\uFF01\uFF01",
    "\uFF1F\uFF1F",
    "!?",
    "!!",
    "??"
  ]);
  var NO_LINE_END = /* @__PURE__ */ new Set(["\u300C", "\u300E", "\uFF08", "(", "\u3010", "\u300A", "\u3008", "\uFE41", "\uFE43", "\uFE35", "\uFE3B", "\uFE3D", "\uFE3F"]);
  function tokenizeVerticalText(rawText) {
    const text = rawText.replace(/\.\.\./g, "\u2026").replace(/\r\n/g, "\n").trim();
    const chars = Array.from(text);
    const tokens = [];
    let i = 0;
    while (i < chars.length) {
      const ch = chars[i];
      const next = chars[i + 1];
      if (ch === "\n") {
        tokens.push({ text: "\n", tateChuYoko: false, quadrantPunct: false, rotate90: false });
        i++;
        continue;
      }
      if (ch === "\u2026") {
        tokens.push({ text: "\u22EE", tateChuYoko: false, quadrantPunct: false, rotate90: false });
        i++;
        continue;
      }
      if ((ch === "\uFF01" || ch === "\uFF1F" || ch === "!" || ch === "?") && (next === "\uFF01" || next === "\uFF1F" || next === "!" || next === "?")) {
        const pair = (ch === "!" ? "\uFF01" : ch === "?" ? "\uFF1F" : ch) + (next === "!" ? "\uFF01" : next === "?" ? "\uFF1F" : next);
        tokens.push({ text: pair, tateChuYoko: true, quadrantPunct: false, rotate90: false });
        i += 2;
        continue;
      }
      if (/[0-9]/.test(ch) && next && /[0-9]/.test(next) && !/[0-9]/.test(chars[i + 2] ?? "")) {
        tokens.push({ text: ch + next, tateChuYoko: true, quadrantPunct: false, rotate90: false });
        i += 2;
        continue;
      }
      if (ch === " ") {
        i++;
        continue;
      }
      const mapped = VERTICAL_CHAR_MAP[ch] ?? ch;
      const isAsciiWord = /^[A-Za-z0-9\-:]$/.test(mapped);
      tokens.push({
        text: mapped,
        tateChuYoko: false,
        quadrantPunct: VERTICAL_QUADRANT_PUNCT.has(mapped),
        rotate90: isAsciiWord
      });
      i++;
    }
    return tokens;
  }
  function layoutVerticalColumns(tokens, maxTokensPerCol) {
    const limit = Math.max(2, maxTokensPerCol);
    const paragraphs = [[]];
    for (const tok of tokens) {
      if (tok.text === "\n") {
        if (paragraphs[paragraphs.length - 1].length > 0) paragraphs.push([]);
      } else {
        paragraphs[paragraphs.length - 1].push(tok);
      }
    }
    const columns = [];
    for (const para of paragraphs) {
      if (para.length === 0) continue;
      const numCols = Math.max(1, Math.ceil(para.length / limit));
      const balancedTarget = Math.min(limit, Math.ceil(para.length / numCols));
      let current = [];
      for (let i = 0; i < para.length; i++) {
        const tok = para[i];
        current.push(tok);
        const isLast = i === para.length - 1;
        if (isLast) {
          columns.push(current);
          current = [];
          continue;
        }
        const nextTok = para[i + 1];
        const reachedTarget = current.length >= balancedTarget;
        const reachedHardLimit = current.length >= limit;
        if (reachedTarget) {
          if (NO_LINE_START.has(nextTok.text) && current.length <= limit) {
            continue;
          }
          if (NO_LINE_END.has(tok.text) && !reachedHardLimit) {
            continue;
          }
          columns.push(current);
          current = [];
        }
      }
      if (current.length > 0) columns.push(current);
    }
    return columns;
  }
  function layoutHorizontalLines(ctx, rawText, maxWidth) {
    const paragraphs = rawText.replace(/\r\n/g, "\n").split("\n");
    const allLines = [];
    for (const para of paragraphs) {
      const trimmed = para.trim();
      if (!trimmed) continue;
      const units = trimmed.match(/[A-Za-z0-9'’-]+|\s+|./gu) ?? [trimmed];
      const totalWidth = ctx.measureText(trimmed).width;
      const estLines = Math.max(1, Math.ceil(totalWidth / Math.max(12, maxWidth)));
      const targetWidth = estLines > 1 ? Math.min(maxWidth, totalWidth / estLines * 1.14) : maxWidth;
      let currentLine = "";
      for (let i = 0; i < units.length; i++) {
        const unit = units[i];
        if (!currentLine && /^\s+$/.test(unit)) continue;
        const candidate = currentLine + unit;
        const candWidth = ctx.measureText(candidate).width;
        if (candWidth <= targetWidth || !currentLine) {
          currentLine = candidate;
        } else if (NO_LINE_START.has(unit.trim()) && candWidth <= maxWidth * 1.08) {
          currentLine = candidate;
        } else {
          const lastChar = currentLine.slice(-1);
          if (NO_LINE_END.has(lastChar) && currentLine.length > 1) {
            allLines.push(currentLine.slice(0, -1).trimEnd());
            currentLine = lastChar + unit.trimStart();
          } else {
            allLines.push(currentLine.trimEnd());
            currentLine = unit.trimStart();
          }
        }
      }
      if (currentLine.trim()) allLines.push(currentLine.trim());
    }
    return allLines;
  }
  function resolveFontFamily(fontStyle) {
    switch (fontStyle) {
      case "serif_narration":
        return '"Noto Serif CJK TC", "Noto Serif TC", "Songti TC", "PMingLiU", "Times New Roman", serif';
      case "handwritten":
        return '"BiauKai", "DFKai-SB", "Kaiti TC", "Noto Serif CJK TC", "PingFang TC", cursive, serif';
      case "bold_shout":
        return '"Noto Sans CJK TC", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", "Heiti TC", sans-serif';
      case "sans_clean":
        return '"Noto Sans CJK TC", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
      case "manga_dialogue":
      default:
        return '"Noto Sans CJK TC", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", "Heiti TC", sans-serif';
    }
  }
  function resolveFontWeight(region) {
    if (region.fontWeight === "black" || region.fontStyle === "bold_shout" || region.regionType === "sfx") {
      return 900;
    }
    if (region.fontWeight === "bold") return 700;
    return region.fontStyle === "serif_narration" ? 600 : 500;
  }
  function resolveOrientation(region, settings) {
    if (settings.orientationPref === "horizontal") return "horizontal";
    if (settings.orientationPref === "vertical") {
      if (region.regionType === "speech_bubble" || region.regionType === "narration_box") {
        return "vertical";
      }
    }
    return region.orientation;
  }
  function resolveColors(region, cleaned) {
    let textRgb = parseHexRgb(region.textColor) ?? [17, 17, 17];
    let fillStyle = region.textColor;
    const ratio = contrastRatio(textRgb, cleaned.bgRgb);
    if (!cleaned.isComplex && ratio < 3.4) {
      if (cleaned.bgLuminance > 0.45) {
        fillStyle = "#111114";
        textRgb = [17, 17, 20];
      } else {
        fillStyle = "#fafafa";
        textRgb = [250, 250, 250];
      }
    }
    let strokeStyle = region.outlineColor ?? null;
    let strokeWidthRatio = 0.16;
    if (region.regionType === "sfx") {
      strokeStyle = strokeStyle ?? (cleaned.bgLuminance > 0.45 ? "#ffffff" : "#111111");
      strokeWidthRatio = 0.22;
    } else if (cleaned.isComplex && !strokeStyle) {
      const textLum = (0.2126 * textRgb[0] + 0.7152 * textRgb[1] + 0.0722 * textRgb[2]) / 255;
      strokeStyle = textLum > 0.5 ? "rgba(12, 12, 18, 0.92)" : "rgba(255, 255, 255, 0.94)";
      strokeWidthRatio = 0.18;
    }
    return { fillStyle, strokeStyle, strokeWidthRatio };
  }
  function renderTypesetRegion(ctx, region, cleaned, settings) {
    const { rect } = cleaned;
    const text = region.translatedText.trim();
    if (!text) return;
    const orientation = resolveOrientation(region, settings);
    const fontFamily = resolveFontFamily(region.fontStyle);
    const fontWeight = resolveFontWeight(region);
    const { fillStyle, strokeStyle, strokeWidthRatio } = resolveColors(region, cleaned);
    const padXRatio = region.regionType === "speech_bubble" ? 0.155 : region.regionType === "narration_box" ? 0.085 : 0.03;
    const padYRatio = region.regionType === "speech_bubble" ? 0.145 : region.regionType === "narration_box" ? 0.085 : 0.04;
    const innerW = Math.max(16, rect.w * (1 - padXRatio * 2));
    const innerH = Math.max(16, rect.h * (1 - padYRatio * 2));
    const centerX = rect.x + rect.w / 2;
    const centerY = rect.y + rect.h / 2;
    ctx.save();
    ctx.translate(centerX, centerY);
    if (region.angle && Math.abs(region.angle) > 0.5) {
      ctx.rotate(region.angle * Math.PI / 180);
    }
    if (orientation === "vertical") {
      drawVerticalTextBlock(ctx, {
        text,
        innerW,
        innerH,
        fontFamily,
        fontWeight,
        fillStyle,
        strokeStyle,
        strokeWidthRatio,
        fontScale: settings.fontScale,
        isShout: region.fontStyle === "bold_shout" || region.regionType === "sfx",
        preferSingleLine: false
      });
    } else {
      drawHorizontalTextBlock(ctx, {
        text,
        innerW,
        innerH,
        fontFamily,
        fontWeight,
        fillStyle,
        strokeStyle,
        strokeWidthRatio,
        fontScale: settings.fontScale,
        alignment: region.alignment ?? "center",
        isShout: region.fontStyle === "bold_shout" || region.regionType === "sfx",
        preferSingleLine: region.regionType === "sfx" && Array.from(text).length <= 8
      });
    }
    ctx.restore();
  }
  function drawVerticalTextBlock(ctx, p) {
    const tokens = tokenizeVerticalText(p.text);
    if (tokens.length === 0) return;
    const minFont = Math.max(11, Math.min(p.innerW, p.innerH) * 0.08);
    const maxFont = Math.min(
      Math.max(minFont + 4, Math.min(p.innerW * 0.42, p.innerH * 0.28)),
      p.isShout ? 46 : 36
    );
    const charStepRatio = 1.08;
    const colStepRatio = 1.28;
    let lo = minFont;
    let hi = maxFont;
    let bestSize = minFont;
    let bestCols = [tokens];
    for (let iter = 0; iter < 14; iter++) {
      const mid = (lo + hi) * 0.5;
      const maxCharsPerCol = Math.max(2, Math.floor(p.innerH / (mid * charStepRatio)));
      const cols = layoutVerticalColumns(tokens, maxCharsPerCol);
      const maxColLen = Math.max(...cols.map((c) => c.length));
      const totalW = (cols.length - 1) * (mid * colStepRatio) + mid;
      const totalH = maxColLen * (mid * charStepRatio);
      if (totalW <= p.innerW && totalH <= p.innerH) {
        bestSize = mid;
        bestCols = cols;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const finalSize = Math.max(10, bestSize * Math.min(1.12, Math.max(0.8, p.fontScale)));
    const charStep = finalSize * charStepRatio;
    const colStep = finalSize * colStepRatio;
    const totalBlockW = (bestCols.length - 1) * colStep + finalSize;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.fillStyle = p.fillStyle;
    if (p.strokeStyle) {
      ctx.strokeStyle = p.strokeStyle;
      ctx.lineWidth = Math.max(2, finalSize * p.strokeWidthRatio);
    }
    const rightMostX = totalBlockW / 2 - finalSize / 2;
    for (let cIdx = 0; cIdx < bestCols.length; cIdx++) {
      const col = bestCols[cIdx];
      const colX = rightMostX - cIdx * colStep;
      const colH = col.length * charStep;
      const startY = -colH / 2 + charStep / 2;
      for (let rIdx = 0; rIdx < col.length; rIdx++) {
        const tok = col[rIdx];
        let drawX = colX;
        let drawY = startY + rIdx * charStep;
        if (tok.tateChuYoko) {
          ctx.save();
          ctx.font = `${p.fontWeight} ${Math.round(finalSize * 0.78)}px ${p.fontFamily}`;
          ctx.translate(drawX, drawY);
          ctx.scale(0.82, 1.05);
          if (p.strokeStyle) ctx.strokeText(tok.text, 0, 0);
          ctx.fillText(tok.text, 0, 0);
          ctx.restore();
        } else if (tok.rotate90) {
          ctx.save();
          ctx.font = `${p.fontWeight} ${Math.round(finalSize * 0.9)}px ${p.fontFamily}`;
          ctx.translate(drawX, drawY);
          ctx.rotate(Math.PI / 2);
          if (p.strokeStyle) ctx.strokeText(tok.text, 0, 0);
          ctx.fillText(tok.text, 0, 0);
          ctx.restore();
        } else {
          ctx.font = `${p.fontWeight} ${Math.round(finalSize)}px ${p.fontFamily}`;
          if (tok.quadrantPunct) {
            drawX += finalSize * 0.24;
            drawY -= finalSize * 0.22;
          }
          if (p.strokeStyle) ctx.strokeText(tok.text, drawX, drawY);
          ctx.fillText(tok.text, drawX, drawY);
        }
      }
    }
  }
  function drawHorizontalTextBlock(ctx, p) {
    const minFont = Math.max(11, Math.min(p.innerW, p.innerH) * 0.08);
    const maxFont = Math.min(
      Math.max(minFont + 4, p.innerH * 0.78),
      p.isShout ? 84 : 48
    );
    const lineHeightRatio = p.isShout ? 1.16 : 1.26;
    let lo = minFont;
    let hi = maxFont;
    let bestSize = minFont;
    let bestLines = [p.text];
    for (let iter = 0; iter < 14; iter++) {
      const mid = (lo + hi) * 0.5;
      ctx.font = `${p.fontWeight} ${mid.toFixed(1)}px ${p.fontFamily}`;
      const lines = p.preferSingleLine ? [p.text] : layoutHorizontalLines(ctx, p.text, p.innerW);
      const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const totalH2 = lines.length * mid * lineHeightRatio;
      if (maxLineW <= p.innerW && totalH2 <= p.innerH) {
        bestSize = mid;
        bestLines = lines;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const finalSize = Math.max(10, bestSize * Math.min(1.12, Math.max(0.8, p.fontScale)));
    const lineH = finalSize * lineHeightRatio;
    const totalH = bestLines.length * lineH;
    ctx.font = `${p.fontWeight} ${Math.round(finalSize)}px ${p.fontFamily}`;
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.fillStyle = p.fillStyle;
    if (p.strokeStyle) {
      ctx.strokeStyle = p.strokeStyle;
      ctx.lineWidth = Math.max(2.5, finalSize * p.strokeWidthRatio);
    }
    let anchorX = 0;
    if (p.alignment === "start") {
      ctx.textAlign = "left";
      anchorX = -p.innerW / 2;
    } else if (p.alignment === "end") {
      ctx.textAlign = "right";
      anchorX = p.innerW / 2;
    } else {
      ctx.textAlign = "center";
      anchorX = 0;
    }
    const startY = -totalH / 2 + lineH / 2;
    for (let i = 0; i < bestLines.length; i++) {
      const line = bestLines[i];
      const y = startY + i * lineH;
      const maxW = p.innerW * 1.02;
      if (p.strokeStyle) ctx.strokeText(line, anchorX, y, maxW);
      ctx.fillText(line, anchorX, y, maxW);
    }
  }

  // src/shared/overlay-manager.ts
  var OverlayManager = class {
    constructor(getSettings, transport, cache, onProgress) {
      this.getSettings = getSettings;
      this.transport = transport;
      this.cache = cache;
      this.onProgress = onProgress;
      this.handleViewportChange = this.handleViewportChange.bind(this);
    }
    layerHost = null;
    shadowRoot = null;
    overlays = /* @__PURE__ */ new Map();
    observed = /* @__PURE__ */ new WeakSet();
    io = null;
    ro = null;
    rafSyncId = null;
    activeQueue = [];
    activeWorkers = 0;
    autoScanActive = false;
    globalShowOriginal = false;
    ensureLayer() {
      if (this.shadowRoot && this.layerHost && document.documentElement.contains(this.layerHost)) {
        return this.shadowRoot;
      }
      const host = document.createElement("div");
      host.id = "mangalens-overlay-layer";
      host.setAttribute("data-mangalens-ignore", "true");
      host.style.cssText = "position:absolute;top:0;left:0;width:0;height:0;overflow:visible;pointer-events:none;z-index:2147483000;";
      document.documentElement.appendChild(host);
      const shadow = host.attachShadow({ mode: "open" });
      const style = document.createElement("style");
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
      window.addEventListener("scroll", this.handleViewportChange, { passive: true, capture: true });
      window.addEventListener("resize", this.handleViewportChange, { passive: true });
      this.ro = new ResizeObserver(() => this.scheduleSync());
      this.layerHost = host;
      this.shadowRoot = shadow;
      return shadow;
    }
    startAutoScan() {
      this.autoScanActive = true;
      this.ensureLayer();
      this.ensureIntersectionObserver();
      this.scanImages(document.body);
    }
    stopAutoScan() {
      this.autoScanActive = false;
      if (this.io) {
        this.io.disconnect();
        this.io = null;
      }
      this.activeQueue = [];
    }
    scanImages(root = document.body) {
      if (!root) return;
      this.ensureIntersectionObserver();
      const candidates = root.querySelectorAll("img, canvas");
      for (const el of candidates) {
        if (!this.isEligibleMedia(el)) continue;
        if (this.overlays.has(el) || this.observed.has(el)) continue;
        this.observed.add(el);
        this.io?.observe(el);
      }
    }
    /** Force-translate all currently visible eligible images immediately */
    translateVisibleNow() {
      const candidates = document.querySelectorAll("img, canvas");
      const vh = window.innerHeight;
      for (const el of candidates) {
        if (!this.isEligibleMedia(el)) continue;
        const rect = el.getBoundingClientRect();
        if (rect.bottom < -vh * 0.5 || rect.top > vh * 1.8) continue;
        const existing = this.overlays.get(el);
        if (existing && (existing.status === "loading" || existing.status === "done")) continue;
        this.enqueueImage(el, false);
      }
    }
    /** Translate a specific image element (e.g. from right-click context menu or manual trigger) */
    translateElement(el, forceRefresh = false) {
      this.enqueueImage(el, forceRefresh);
    }
    /** Re-render all already-translated canvases instantly when fontScale / orientation changes */
    rerenderAll() {
      const settings = this.getSettings();
      for (const ov of this.overlays.values()) {
        if (ov.status === "done" && ov.sourceCanvas && ov.result) {
          this.compositeTranslation(ov, settings);
        }
      }
    }
    setGlobalShowOriginal(showOriginal) {
      this.globalShowOriginal = showOriginal;
      for (const ov of this.overlays.values()) {
        ov.showingOriginal = showOriginal;
        this.updateOverlayVisibility(ov);
      }
    }
    clearAllOverlays() {
      this.stopAutoScan();
      for (const ov of this.overlays.values()) {
        this.ro?.unobserve(ov.target);
        ov.wrapper.remove();
      }
      this.overlays.clear();
      this.observed = /* @__PURE__ */ new WeakSet();
    }
    getTranslatedCount() {
      let n = 0;
      for (const ov of this.overlays.values()) {
        if (ov.status === "done") n++;
      }
      return n;
    }
    ensureIntersectionObserver() {
      if (this.io) return;
      this.io = new IntersectionObserver(
        (entries) => {
          if (!this.autoScanActive) return;
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const el = entry.target;
            this.io?.unobserve(el);
            if (!this.isEligibleMedia(el)) continue;
            this.enqueueImage(el, false);
          }
        },
        { rootMargin: "420px 0px" }
        // Pre-translate 1 manga page ahead while scrolling!
      );
    }
    isEligibleMedia(el) {
      if (el.closest('[data-mangalens-ignore="true"]')) return false;
      if (el.dataset.mangalensSkip === "1") return false;
      const minSize = this.getSettings().minImageSize;
      const rect = el.getBoundingClientRect();
      if (rect.width < minSize || rect.height < minSize) return false;
      if (el instanceof HTMLImageElement) {
        if (!el.complete || el.naturalWidth < minSize || el.naturalHeight < minSize) return false;
        const src = (el.currentSrc || el.src || "").toLowerCase();
        if (!src || src.endsWith(".svg") || src.startsWith("data:image/svg")) return false;
      } else {
        if (el.width < minSize || el.height < minSize) return false;
      }
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) === 0) {
        return false;
      }
      return true;
    }
    enqueueImage(el, forceRefresh) {
      const existing = this.overlays.get(el);
      if (existing && existing.status === "loading") return;
      if (existing && existing.status === "done" && !forceRefresh) return;
      if (forceRefresh && existing) {
        existing.status = "idle";
      }
      if (!this.activeQueue.includes(el)) {
        this.activeQueue.push(el);
      }
      this.drainQueue(forceRefresh);
    }
    drainQueue(forceRefresh = false) {
      const concurrency = Math.max(1, Math.min(4, this.getSettings().maxConcurrency));
      while (this.activeWorkers < concurrency && this.activeQueue.length > 0) {
        const el = this.activeQueue.shift();
        if (!document.contains(el)) continue;
        this.activeWorkers++;
        void this.processImage(el, forceRefresh).finally(() => {
          this.activeWorkers--;
          this.drainQueue(false);
        });
      }
    }
    getOrCreateOverlay(el) {
      const existing = this.overlays.get(el);
      if (existing) return existing;
      const shadow = this.ensureLayer();
      const wrapper = document.createElement("div");
      wrapper.className = "ml-wrap";
      const canvas = document.createElement("canvas");
      canvas.className = "ml-canvas is-hidden";
      const badgeBar = document.createElement("div");
      badgeBar.className = "ml-bar";
      const toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "ml-btn";
      const tooltip = document.createElement("div");
      tooltip.className = "ml-tip";
      wrapper.appendChild(canvas);
      wrapper.appendChild(badgeBar);
      wrapper.appendChild(tooltip);
      shadow.appendChild(wrapper);
      const ov = {
        target: el,
        wrapper,
        canvas,
        badgeBar,
        toggleBtn,
        tooltip,
        sourceCanvas: null,
        result: null,
        showingOriginal: this.globalShowOriginal,
        status: "idle"
      };
      el.addEventListener("mousemove", (ev) => this.handleHoverTooltip(ov, ev), { passive: true });
      el.addEventListener("mouseleave", () => ov.tooltip.classList.remove("visible"), { passive: true });
      this.ro?.observe(el);
      this.overlays.set(el, ov);
      this.syncOverlayGeometry(ov);
      return ov;
    }
    async processImage(el, forceRefresh) {
      const ov = this.getOrCreateOverlay(el);
      ov.status = "loading";
      ov.errorMsg = void 0;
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
        let result = null;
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
            const started = performance.now();
            let detectedLanguage;
            const tileResults = new Array(tiles.length);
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
                  tileResults[idx] = tileRes.regions.map(
                    (r) => mapTileRegionToFullImage(r, tile, captured.naturalHeight)
                  );
                }
              })
            );
            result = {
              detectedLanguage,
              regions: mergeTiledRegions(tileResults.filter(Boolean)),
              provider: settings.provider,
              model: settings.model,
              elapsedMs: Math.round(performance.now() - started)
            };
          }
          await this.cache.set(cacheKey, result);
        }
        ov.result = result;
        if (!result.regions.length) {
          ov.status = "empty";
          ov.canvas.classList.add("is-hidden");
          this.renderBadge(ov);
          this.onProgress({ imagesDelta: 0, regionsDelta: 0, inFlightDelta: -1, cacheHitDelta });
          return;
        }
        this.compositeTranslation(ov, settings);
        ov.status = "done";
        this.updateOverlayVisibility(ov);
        this.renderBadge(ov);
        this.syncOverlayGeometry(ov);
        this.onProgress({
          imagesDelta: 1,
          regionsDelta: result.regions.length,
          inFlightDelta: -1,
          cacheHitDelta
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        ov.status = "error";
        ov.errorMsg = msg;
        this.renderBadge(ov);
        this.onProgress({
          imagesDelta: 0,
          regionsDelta: 0,
          inFlightDelta: -1,
          cacheHitDelta: 0,
          error: msg
        });
      }
    }
    compositeTranslation(ov, settings) {
      if (!ov.sourceCanvas || !ov.result) return;
      const w = ov.sourceCanvas.width;
      const h = ov.sourceCanvas.height;
      ov.canvas.width = w;
      ov.canvas.height = h;
      const ctx = ov.canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(ov.sourceCanvas, 0, 0);
      const cleanedList = ov.result.regions.map((region) => eraseTextRegion(ctx, w, h, region));
      for (let i = 0; i < ov.result.regions.length; i++) {
        renderTypesetRegion(ctx, ov.result.regions[i], cleanedList[i], settings);
      }
    }
    updateOverlayVisibility(ov) {
      if (ov.status !== "done") {
        ov.canvas.classList.add("is-hidden");
        return;
      }
      ov.canvas.classList.toggle("is-hidden", ov.showingOriginal);
      this.renderBadge(ov);
    }
    renderBadge(ov) {
      ov.badgeBar.innerHTML = "";
      if (ov.status === "loading") {
        const span = document.createElement("span");
        span.className = "ml-status";
        span.innerHTML = `<span class="ml-spin"></span><span>\u8FA8\u8B58\u6392\u7248\u4E2D\u2026</span>`;
        ov.badgeBar.appendChild(span);
        return;
      }
      if (ov.status === "error") {
        const errSpan = document.createElement("span");
        errSpan.className = "ml-err";
        errSpan.title = ov.errorMsg ?? "\u7FFB\u8B6F\u5931\u6557";
        errSpan.textContent = ov.errorMsg ?? "\u7FFB\u8B6F\u5931\u6557";
        const retryBtn = document.createElement("button");
        retryBtn.type = "button";
        retryBtn.className = "ml-btn";
        retryBtn.textContent = "\u91CD\u8A66";
        retryBtn.onclick = (e) => {
          e.stopPropagation();
          this.translateElement(ov.target, true);
        };
        ov.badgeBar.append(errSpan, retryBtn);
        return;
      }
      if (ov.status === "empty") {
        ov.badgeBar.style.display = "none";
        return;
      }
      if (ov.status === "done") {
        ov.badgeBar.style.display = "inline-flex";
        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = `ml-btn ${ov.showingOriginal ? "" : "is-active"}`;
        toggle.textContent = ov.showingOriginal ? "\u770B\u8B6F\u6587" : "\u770B\u539F\u5716";
        toggle.title = "\u5207\u63DB\u5C0D\u7167\u539F\u5716\u8207\u7E41\u9AD4\u4E2D\u6587\u8B6F\u6587";
        toggle.onclick = (e) => {
          e.stopPropagation();
          ov.showingOriginal = !ov.showingOriginal;
          this.updateOverlayVisibility(ov);
        };
        const saveBtn = document.createElement("button");
        saveBtn.type = "button";
        saveBtn.className = "ml-btn";
        saveBtn.textContent = "\u5132\u5B58";
        saveBtn.title = "\u4E0B\u8F09\u7FFB\u8B6F\u5F8C\u7684\u9AD8\u89E3\u6790\u6F2B\u756B\u5716 (PNG)";
        saveBtn.onclick = (e) => {
          e.stopPropagation();
          this.downloadCanvas(ov.canvas);
        };
        const redoBtn = document.createElement("button");
        redoBtn.type = "button";
        redoBtn.className = "ml-btn";
        redoBtn.textContent = "\u21BB";
        redoBtn.title = "\u91CD\u65B0\u8B58\u5225\u7FFB\u8B6F\u6B64\u5716";
        redoBtn.onclick = (e) => {
          e.stopPropagation();
          this.translateElement(ov.target, true);
        };
        ov.badgeBar.append(toggle, saveBtn, redoBtn);
      }
    }
    downloadCanvas(canvas) {
      try {
        const url = canvas.toDataURL("image/png");
        const a = document.createElement("a");
        a.href = url;
        a.download = `mangalens-translated-${Date.now()}.png`;
        a.click();
      } catch {
      }
    }
    handleHoverTooltip(ov, ev) {
      if (!this.getSettings().showOriginalOnHover || ov.status !== "done" || ov.showingOriginal || !ov.result) {
        ov.tooltip.classList.remove("visible");
        return;
      }
      const box = computeRenderedMediaBox(ov.target, ov.sourceCanvas);
      if (!box || box.drawW <= 0 || box.drawH <= 0) return;
      const imgLeft = box.contentLeft + box.offsetX;
      const imgTop = box.contentTop + box.offsetY;
      const relX = (ev.clientX - imgLeft) / box.drawW * 1e3;
      const relY = (ev.clientY - imgTop) / box.drawH * 1e3;
      const hit = ov.result.regions.find((r) => {
        const [y1, x1, y2, x2] = r.box_2d;
        return relX >= x1 && relX <= x2 && relY >= y1 && relY <= y2;
      });
      if (!hit || !hit.originalText) {
        ov.tooltip.classList.remove("visible");
        return;
      }
      const pxRect = box2dToPixelRect(hit.box_2d, box.drawW, box.drawH);
      ov.tooltip.innerHTML = `<div class="ml-tip-label">\u539F\u6587\u5C0D\u7167</div><div>${escapeHtml2(hit.originalText)}</div>`;
      ov.tooltip.style.left = `${Math.max(6, Math.min(box.contentW - 220, box.offsetX + pxRect.x))}px`;
      ov.tooltip.style.top = `${Math.max(6, box.offsetY + pxRect.y - 46)}px`;
      ov.tooltip.classList.add("visible");
    }
    handleViewportChange() {
      this.scheduleSync();
    }
    scheduleSync() {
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
    syncOverlayGeometry(ov) {
      const box = computeRenderedMediaBox(ov.target, ov.sourceCanvas);
      if (!box || box.contentW <= 0 || box.contentH <= 0) {
        ov.wrapper.style.display = "none";
        return;
      }
      const cs = window.getComputedStyle(ov.target);
      ov.wrapper.style.display = "block";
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
  };
  function parseObjectPositionRatio(token) {
    if (!token) return 0.5;
    if (token === "left" || token === "top") return 0;
    if (token === "right" || token === "bottom") return 1;
    if (token === "center") return 0.5;
    if (token.endsWith("%")) {
      const n = parseFloat(token);
      if (Number.isFinite(n)) return n / 100;
    }
    return 0.5;
  }
  function computeRenderedBoxFromMetrics(params) {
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
      case "contain": {
        const scale = Math.min(contentW / natW, contentH / natH);
        drawW = natW * scale;
        drawH = natH * scale;
        break;
      }
      case "cover": {
        const scale = Math.max(contentW / natW, contentH / natH);
        drawW = natW * scale;
        drawH = natH * scale;
        break;
      }
      case "none": {
        drawW = natW;
        drawH = natH;
        break;
      }
      case "scale-down": {
        const scale = Math.min(1, contentW / natW, contentH / natH);
        drawW = natW * scale;
        drawH = natH * scale;
        break;
      }
      case "fill":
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
  function computeRenderedMediaBox(el, sourceCanvas) {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const cs = window.getComputedStyle(el);
    const naturalW = sourceCanvas?.width || (el instanceof HTMLImageElement ? el.naturalWidth : el.width) || rect.width;
    const naturalH = sourceCanvas?.height || (el instanceof HTMLImageElement ? el.naturalHeight : el.height) || rect.height;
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
      objectFit: cs.objectFit || "fill",
      objectPosition: cs.objectPosition || "50% 50%"
    });
  }
  function escapeHtml2(text) {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  // src/shared/engine.ts
  var MangaLensEngine = class {
    constructor(transport) {
      this.transport = transport;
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
          onClearCacheAndRetranslate: () => this.clearCacheAndRetranslate()
        }
      );
    }
    settings = { ...DEFAULT_SETTINGS };
    stats = {
      imagesTranslated: 0,
      regionsTranslated: 0,
      textBlocksTranslated: 0,
      inFlight: 0,
      cacheHits: 0,
      lastError: null
    };
    cache = new TranslationCache();
    overlays;
    domTranslator;
    ui;
    mutationObserver = null;
    mutationTimer = null;
    showingOriginal = false;
    lastContextTarget = null;
    statusListeners = /* @__PURE__ */ new Set();
    async init() {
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
    getSettings() {
      return this.settings;
    }
    getStats() {
      return { ...this.stats };
    }
    subscribe(cb) {
      this.statusListeners.add(cb);
      cb(this.settings, this.getStats());
      return () => this.statusListeners.delete(cb);
    }
    async toggleEnabled(forceState) {
      const nextEnabled = forceState ?? !this.settings.enabled;
      await this.updateSettings({ enabled: nextEnabled });
    }
    toggleShowOriginal(forceState) {
      this.showingOriginal = forceState ?? !this.showingOriginal;
      this.overlays.setGlobalShowOriginal(this.showingOriginal);
      this.domTranslator.setShowOriginal(this.showingOriginal);
      this.ui.setShowingOriginal(this.showingOriginal);
      this.notifyUi();
    }
    scanNow() {
      this.stats.lastError = null;
      if (this.settings.scope === "both" || this.settings.scope === "images") {
        this.overlays.translateVisibleNow();
      }
      if (this.settings.scope === "both" || this.settings.scope === "text") {
        this.domTranslator.start();
      }
      this.notifyUi();
    }
    translateSingleImage(el, forceRefresh = false) {
      this.stats.lastError = null;
      this.overlays.translateElement(el, forceRefresh);
      this.notifyUi();
    }
    translateLastRightClickedImage(srcUrl) {
      if (this.lastContextTarget && document.contains(this.lastContextTarget)) {
        this.translateSingleImage(this.lastContextTarget, true);
        return;
      }
      if (srcUrl) {
        const imgs = Array.from(document.querySelectorAll("img"));
        const matched = imgs.find((img) => img.currentSrc === srcUrl || img.src === srcUrl);
        if (matched) {
          this.translateSingleImage(matched, true);
          return;
        }
      }
      this.scanNow();
    }
    openSettings() {
      this.ui.openDrawer("settings");
    }
    async updateSettings(partial, rerenderOnly = false) {
      const prev = this.settings;
      this.settings = await this.transport.saveSettings(partial);
      if (rerenderOnly) {
        this.overlays.rerenderAll();
        this.notifyUi();
        return;
      }
      this.handleSettingsTransition(prev, this.settings);
    }
    async clearCacheAndRetranslate() {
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
    handleSettingsTransition(prev, next) {
      this.stats.lastError = null;
      if (prev.incognitoMode !== next.incognitoMode) {
        this.cache.setIncognito(next.incognitoMode);
      }
      const styleOrProviderChanged = prev.style !== next.style || prev.provider !== next.provider || prev.model !== next.model || prev.translateSfx !== next.translateSfx;
      const layoutOnlyChanged = prev.orientationPref !== next.orientationPref || prev.fontScale !== next.fontScale;
      if (prev.domDisplayMode !== next.domDisplayMode) {
        this.domTranslator.updateDisplayMode(next.domDisplayMode);
      }
      if (!next.enabled) {
        this.deactivateTranslation();
        this.notifyUi();
        return;
      }
      if (styleOrProviderChanged) {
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
    activateTranslation() {
      this.showingOriginal = false;
      this.ui.setShowingOriginal(false);
      if (this.settings.scope === "both" || this.settings.scope === "images") {
        this.overlays.startAutoScan();
        this.overlays.translateVisibleNow();
      } else {
        this.overlays.stopAutoScan();
      }
      if (this.settings.scope === "both" || this.settings.scope === "text") {
        this.domTranslator.start();
      } else {
        this.domTranslator.restoreAll();
      }
      this.startMutationWatch();
    }
    deactivateTranslation(clearRendered = true) {
      this.stopMutationWatch();
      if (clearRendered) {
        this.overlays.clearAllOverlays();
        this.domTranslator.restoreAll();
      } else {
        this.overlays.stopAutoScan();
        this.domTranslator.stop();
      }
    }
    startMutationWatch() {
      if (this.mutationObserver || !document.body) return;
      this.mutationObserver = new MutationObserver(() => {
        if (!this.settings.enabled || !this.settings.autoScanScroll) return;
        if (this.mutationTimer !== null) return;
        this.mutationTimer = window.setTimeout(() => {
          this.mutationTimer = null;
          if (!this.settings.enabled) return;
          if (this.settings.scope === "both" || this.settings.scope === "images") {
            this.overlays.scanImages(document.body);
          }
          if (this.settings.scope === "both" || this.settings.scope === "text") {
            this.domTranslator.scanDocument(document.body);
          }
        }, 450);
      });
      this.mutationObserver.observe(document.body, {
        childList: true,
        subtree: true
      });
    }
    stopMutationWatch() {
      this.mutationObserver?.disconnect();
      this.mutationObserver = null;
      if (this.mutationTimer !== null) {
        window.clearTimeout(this.mutationTimer);
        this.mutationTimer = null;
      }
    }
    bindGlobalEvents() {
      document.addEventListener(
        "contextmenu",
        (e) => {
          const target = e.target;
          if (target instanceof HTMLImageElement || target instanceof HTMLCanvasElement) {
            this.lastContextTarget = target;
          }
        },
        { capture: true, passive: true }
      );
      window.addEventListener("keydown", (e) => {
        if (!e.altKey || e.ctrlKey || e.metaKey) return;
        const key = e.key.toLowerCase();
        if (key === "m") {
          e.preventDefault();
          void this.toggleEnabled();
        } else if (key === "o") {
          e.preventDefault();
          this.toggleShowOriginal();
        }
      });
    }
    notifyUi() {
      this.ui.render();
      const snap = this.getStats();
      for (const cb of this.statusListeners) {
        cb(this.settings, snap);
      }
    }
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
  var LOCAL_STORAGE_KEY = "mangalens_settings_v1";
  var DirectBrowserTransport = class {
    platformName = "demo-browser";
    listeners = /* @__PURE__ */ new Set();
    defaultsOverride;
    constructor(defaultsOverride = {}) {
      this.defaultsOverride = defaultsOverride;
    }
    async loadSettings() {
      try {
        const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (saved) {
          return mergeSettings({ ...this.defaultsOverride, ...JSON.parse(saved) });
        }
      } catch {
      }
      return mergeSettings(this.defaultsOverride);
    }
    async saveSettings(partial) {
      const current = await this.loadSettings();
      const next = mergeSettings({ ...current, ...partial });
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(next));
      } catch {
      }
      for (const cb of this.listeners) cb(next);
      return next;
    }
    onSettingsChanged(cb) {
      this.listeners.add(cb);
      return () => this.listeners.delete(cb);
    }
    async fetchImageAsDataUrl(url) {
      try {
        const res = await fetch(url);
        if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
        const blob = await res.blob();
        const dataUrl = await blobToDataUrl(blob);
        return { ok: true, dataUrl, mimeType: blob.type || "image/png" };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : String(err)
        };
      }
    }
    async httpRequest(req) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), req.timeoutMs ?? 45e3);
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
  };
  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error ?? new Error("Failed to read blob"));
      reader.readAsDataURL(blob);
    });
  }

  // src/demo/demo-panels.ts
  function drawVerticalJapanese(ctx, lines, cx, cy, fontSize, color, bold = false) {
    ctx.save();
    ctx.font = `${bold ? 900 : 600} ${fontSize}px "Noto Sans CJK JP", "Hiragino Sans", "Yu Gothic", sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const colStep = fontSize * 1.24;
    const charStep = fontSize * 1.06;
    const totalW = (lines.length - 1) * colStep;
    const startX = cx + totalW / 2;
    for (let c = 0; c < lines.length; c++) {
      const chars = Array.from(lines[c]);
      const x = startX - c * colStep;
      const totalH = (chars.length - 1) * charStep;
      const startY = cy - totalH / 2;
      for (let r = 0; r < chars.length; r++) {
        let ch = chars[r];
        if (ch === "\u2026") ch = "\u22EE";
        ctx.fillText(ch, x, startY + r * charStep);
      }
    }
    ctx.restore();
  }
  function drawSpeechBubble(ctx, x, y, w, h, fill, stroke, tailTarget) {
    const cx = x + w / 2;
    const cy = y + h / 2;
    const rx = w / 2;
    const ry = h / 2;
    ctx.save();
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 4;
    if (tailTarget) {
      ctx.beginPath();
      ctx.moveTo(cx - rx * 0.22, cy + ry * 0.65);
      ctx.lineTo(tailTarget[0], tailTarget[1]);
      ctx.lineTo(cx + rx * 0.12, cy + ry * 0.72);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (tailTarget) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx - 3, ry - 3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  function drawMangaHalftone(ctx, x, y, w, h, dotColor = "rgba(20, 22, 30, 0.14)", spacing = 9) {
    ctx.save();
    ctx.fillStyle = dotColor;
    for (let py = y; py < y + h; py += spacing) {
      const offset = py / spacing % 2 * (spacing * 0.5);
      for (let px = x + offset; px < x + w; px += spacing) {
        ctx.beginPath();
        ctx.arc(px, py, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  function generateJapaneseMangaPanel() {
    const W = 820;
    const H = 1140;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#faf8f2";
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.strokeStyle = "#111114";
    ctx.lineWidth = 5;
    ctx.fillStyle = "#e5e7eb";
    ctx.fillRect(24, 22, W - 48, 340);
    drawMangaHalftone(ctx, 24, 22, W - 48, 340, "rgba(15,23,42,0.16)", 8);
    ctx.fillStyle = "#27272a";
    ctx.fillRect(215, 70, 130, 290);
    ctx.strokeStyle = "#52525b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(280, 200, 42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#18181b";
    ctx.beginPath();
    ctx.arc(625, 220, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(565, 362);
    ctx.quadraticCurveTo(625, 255, 695, 362);
    ctx.fill();
    ctx.strokeStyle = "#111114";
    ctx.lineWidth = 5;
    ctx.strokeRect(24, 22, W - 48, 340);
    ctx.restore();
    drawSpeechBubble(ctx, 565, 32, 228, 280, "#ffffff", "#111114", [635, 336]);
    drawVerticalJapanese(ctx, ["\u5F85\u3066\uFF01", "\u305D\u306E\u6249\u3092", "\u958B\u3051\u308B\u306A\uFF01"], 679, 172, 26, "#111111", true);
    drawSpeechBubble(ctx, 285, 52, 184, 292, "#ffffff", "#111114", [340, 348]);
    drawVerticalJapanese(
      ctx,
      ["\u3082\u3046\u9045\u3044\u2026", "\u5C01\u5370\u306F", "\u3068\u3063\u304F\u306B", "\u89E3\u304B\u308C\u3066", "\u3044\u308B\u3002"],
      377,
      198,
      22,
      "#111111",
      false
    );
    ctx.save();
    ctx.fillStyle = "#f6f3e8";
    ctx.strokeStyle = "#18181b";
    ctx.lineWidth = 3.5;
    ctx.fillRect(36, 40, 130, 316);
    ctx.strokeRect(36, 40, 130, 316);
    drawVerticalJapanese(
      ctx,
      ["\u5348\u524D\u4E8C\u6642\u3001", "\u6771\u4EAC\u6E7E\u306E\u5730\u4E0B\u65BD\u8A2D\u3002", "\u3059\u3079\u3066\u306F\u3053\u3053\u304B\u3089", "\u59CB\u307E\u3063\u305F\u3002"],
      101,
      198,
      18,
      "#18181b",
      false
    );
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(24, 386, W - 48, 232);
    ctx.clip();
    const grad = ctx.createLinearGradient(24, 386, W - 24, 618);
    grad.addColorStop(0, "#0f172a");
    grad.addColorStop(0.55, "#334155");
    grad.addColorStop(1, "#94a3b8");
    ctx.fillStyle = grad;
    ctx.fillRect(24, 386, W - 48, 232);
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 42; i++) {
      const ang = -0.55 + i / 41 * 1.1;
      ctx.beginPath();
      ctx.moveTo(140, 502);
      ctx.lineTo(140 + Math.cos(ang) * 760, 502 + Math.sin(ang) * 760);
      ctx.stroke();
    }
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(160, 390);
    ctx.lineTo(205, 465);
    ctx.lineTo(175, 520);
    ctx.lineTo(235, 615);
    ctx.stroke();
    ctx.save();
    ctx.translate(620, 558);
    ctx.rotate(-8 * Math.PI / 180);
    ctx.font = '900 54px "Noto Sans CJK JP", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = 11;
    ctx.strokeStyle = "#ffffff";
    ctx.strokeText("\u30B4\u30B4\u30B4\u30B4\uFF01\uFF01", 0, 0);
    ctx.fillStyle = "#dc2626";
    ctx.fillText("\u30B4\u30B4\u30B4\u30B4\uFF01\uFF01", 0, 0);
    ctx.restore();
    ctx.restore();
    ctx.strokeStyle = "#111114";
    ctx.lineWidth = 5;
    ctx.strokeRect(24, 386, W - 48, 232);
    ctx.save();
    ctx.fillStyle = "#f1f5f9";
    ctx.fillRect(424, 642, 372, 470);
    drawMangaHalftone(ctx, 424, 642, 372, 470, "rgba(30,41,59,0.12)", 10);
    ctx.strokeStyle = "#111114";
    ctx.lineWidth = 5;
    ctx.strokeRect(424, 642, 372, 470);
    ctx.restore();
    drawSpeechBubble(ctx, 556, 725, 224, 340, "#ffffff", "#111114", [512, 920]);
    drawVerticalJapanese(ctx, ["\u307E\u3055\u304B\u2026", "\u672C\u5F53\u306B", "\u76EE\u899A\u3081\u305F", "\u306E\u304B\uFF01\uFF1F"], 668, 895, 26, "#111111", true);
    ctx.save();
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(24, 642, 380, 470);
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 24; i++) {
      ctx.beginPath();
      ctx.moveTo(24 + i * 18, 642);
      ctx.lineTo(24 + i * 18 - 60, 1112);
      ctx.stroke();
    }
    ctx.strokeStyle = "#111114";
    ctx.lineWidth = 5;
    ctx.strokeRect(24, 642, 380, 470);
    ctx.restore();
    drawSpeechBubble(ctx, 48, 728, 232, 330, "#141418", "#ffffff", [310, 910]);
    drawVerticalJapanese(ctx, ["\u9003\u3052\u308B\u306A\uFF01", "\u4ECA\u3053\u3053\u3067", "\u6C7A\u7740\u3092", "\u3064\u3051\u308B\u305E\uFF01"], 164, 893, 25, "#ffffff", true);
    return c.toDataURL("image/png");
  }
  function generateEnglishComicPanel() {
    const W = 860;
    const H = 680;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#0f172a");
    sky.addColorStop(0.55, "#312e81");
    sky.addColorStop(1, "#4c1d95");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    const buildings = [
      [20, 310, 95, 370],
      [130, 260, 110, 420],
      [260, 340, 80, 340],
      [360, 220, 125, 460],
      [510, 290, 100, 390],
      [630, 240, 120, 440],
      [765, 320, 80, 360]
    ];
    ctx.fillStyle = "#090d1c";
    for (const [bx, by, bw, bh] of buildings) {
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = "rgba(56, 189, 248, 0.35)";
      for (let wy = by + 18; wy < H - 30; wy += 24) {
        for (let wx = bx + 12; wx < bx + bw - 14; wx += 22) {
          if ((wx + wy) % 3 !== 0) ctx.fillRect(wx, wy, 10, 10);
        }
      }
      ctx.fillStyle = "#090d1c";
    }
    ctx.strokeStyle = "#020617";
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, W - 20, H - 20);
    ctx.fillStyle = "#1e1b4b";
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 3.5;
    ctx.fillRect(38, 28, 388, 90);
    ctx.strokeRect(38, 28, 388, 90);
    ctx.fillStyle = "#fef08a";
    ctx.font = "800 18px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("SECTOR 9 \u2014 NEO-KYOTO", 232, 58);
    ctx.fillText("ROOFTOP, 23:45", 232, 88);
    drawSpeechBubble(ctx, 434, 134, 376, 164, "#ffffff", "#111827", [490, 345]);
    ctx.fillStyle = "#111827";
    ctx.font = "800 20px system-ui, sans-serif";
    ctx.fillText("YOU REALLY THOUGHT", 622, 192);
    ctx.fillText("YOU COULD OUTRUN", 622, 218);
    ctx.fillText("THE SIGNAL?", 622, 244);
    drawSpeechBubble(ctx, 46, 388, 368, 162, "#ffffff", "#111827", [320, 355]);
    ctx.fillStyle = "#111827";
    ctx.font = "700 18px system-ui, sans-serif";
    ctx.fillText("I'm not running. I'm redirecting", 230, 448);
    ctx.fillText("the grid straight to your tower!", 230, 478);
    ctx.save();
    ctx.translate(634, 569);
    ctx.rotate(6 * Math.PI / 180);
    ctx.font = "900 50px Impact, system-ui, sans-serif";
    ctx.lineJoin = "round";
    ctx.lineWidth = 10;
    ctx.strokeStyle = "#111827";
    ctx.strokeText("KRA-KOOM!!", 0, 0);
    ctx.fillStyle = "#facc15";
    ctx.fillText("KRA-KOOM!!", 0, 0);
    ctx.restore();
    return c.toDataURL("image/png");
  }
  function generateKoreanWebtoonPanel() {
    const W = 720;
    const H = 900;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#fff7ed");
    bg.addColorStop(0.5, "#fce7f3");
    bg.addColorStop(1, "#ede9fe");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    const bokeh = [
      [130, 340, 62, "rgba(251, 146, 60, 0.22)"],
      [590, 260, 82, "rgba(244, 114, 182, 0.2)"],
      [340, 620, 96, "rgba(167, 139, 250, 0.2)"],
      [120, 790, 54, "rgba(251, 191, 36, 0.2)"]
    ];
    for (const [bx, by, br, col] of bokeh) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
    drawSpeechBubble(ctx, 56, 48, 424, 170, "#ffffff", "#3f3f46", [210, 252]);
    ctx.fillStyle = "#18181b";
    ctx.font = '700 25px "Noto Sans CJK KR", "Apple SD Gothic Neo", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("\uC7A0\uAE50\uB9CC\uC694!", 268, 112);
    ctx.fillText("\uC774\uAC70 \uB5A8\uC5B4\uB728\uB9AC\uC168\uC5B4\uC694!", 268, 152);
    drawSpeechBubble(ctx, 236, 360, 434, 178, "#fffbeb", "#78350f", [520, 575]);
    ctx.fillStyle = "#18181b";
    ctx.font = '600 23px "Noto Sans CJK KR", "Apple SD Gothic Neo", sans-serif';
    ctx.fillText("\uC5B4\u2026 \uACE0\uB9C8\uC6CC\uC694!", 453, 428);
    ctx.fillText("\uD558\uB9C8\uD130\uBA74 \uD070\uC77C \uB0A0 \uBED4\uD588\uB124\uC694.", 453, 468);
    ctx.fillStyle = "#fdf2f8";
    ctx.strokeStyle = "#db2777";
    ctx.lineWidth = 3;
    ctx.fillRect(82, 656, 552, 164);
    ctx.strokeRect(82, 656, 552, 164);
    ctx.fillStyle = "#3f2e21";
    ctx.font = '600 24px "Noto Serif CJK KR", "Noto Sans CJK KR", serif';
    ctx.fillText("\uADF8\uB0A0\uC758 \uC6B0\uC5F0\uD55C \uB9CC\uB0A8\uC774", 358, 718);
    ctx.fillText("\uBAA8\uB4E0 \uAC78 \uBC14\uAFD4\uB193\uC558\uB2E4.", 358, 760);
    return c.toDataURL("image/png");
  }

  // src/demo/main.ts
  async function bootDemo() {
    const jpImg = document.getElementById("imgJpManga");
    const enImg = document.getElementById("imgEnComic");
    const krImg = document.getElementById("imgKrWebtoon");
    jpImg.src = generateJapaneseMangaPanel();
    enImg.src = generateEnglishComicPanel();
    krImg.src = generateKoreanWebtoonPanel();
    await Promise.all(
      [jpImg, enImg, krImg].map(
        (img) => new Promise((resolve) => {
          if (img.complete) resolve();
          else img.onload = () => resolve();
        })
      )
    );
    const autoStart = new URLSearchParams(window.location.search).get("autostart") === "1";
    const transport = new DirectBrowserTransport({
      provider: "demo",
      style: "zh-TW",
      enabled: autoStart
    });
    const engine = new MangaLensEngine(transport);
    window.__MANGALENS_DEMO__ = engine;
    await engine.init();
    const btnToggle = document.getElementById("btnToggleTranslate");
    const btnCompare = document.getElementById("btnCompare");
    const selStyle = document.getElementById("selStyle");
    const selOrient = document.getElementById("selOrient");
    const btnSettings = document.getElementById("btnOpenSettings");
    const btnUpload = document.getElementById("btnUpload");
    const fileUpload = document.getElementById("fileUpload");
    const customWrap = document.getElementById("customPreviewWrap");
    engine.subscribe((s) => {
      btnToggle.textContent = s.enabled ? "\u25CF \u5373\u6642\u7FFB\u8B6F\u9032\u884C\u4E2D\uFF08\u9EDE\u6B64\u95DC\u9589\uFF09" : "\u958B\u555F\u5373\u6642\u7FFB\u8B6F";
      selStyle.value = s.style;
      selOrient.value = s.orientationPref;
    });
    btnToggle.addEventListener("click", () => void engine.toggleEnabled());
    btnCompare.addEventListener("click", () => engine.toggleShowOriginal());
    btnSettings.addEventListener("click", () => engine.openSettings());
    selStyle.addEventListener("change", () => {
      void engine.updateSettings({ style: selStyle.value });
    });
    selOrient.addEventListener("change", () => {
      void engine.updateSettings(
        { orientationPref: selOrient.value },
        true
      );
    });
    btnUpload.addEventListener("click", () => fileUpload.click());
    fileUpload.addEventListener("change", () => {
      const file = fileUpload.files?.[0];
      if (!file) return;
      const url = URL.createObjectURL(file);
      customWrap.innerHTML = "";
      const img = document.createElement("img");
      img.src = url;
      img.alt = file.name;
      customWrap.setAttribute("data-mangalens-ignore", "false");
      img.onload = () => {
        engine.translateSingleImage(img, true);
      };
      customWrap.appendChild(img);
    });
  }
  void bootDemo();
})();
