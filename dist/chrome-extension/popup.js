"use strict";
(() => {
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

  // src/extension/popup.ts
  var STORAGE_KEY = "mangalens_settings";
  var popupTransport = {
    platformName: "chrome-extension",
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
      return chrome.runtime.sendMessage({ type: "ML_FETCH_IMAGE", url });
    },
    async httpRequest(payload) {
      return chrome.runtime.sendMessage({ type: "ML_HTTP_REQUEST", payload });
    }
  };
  function $(id) {
    return document.getElementById(id);
  }
  function showFeedback(text, ok) {
    const el = $("feedback");
    el.hidden = false;
    el.className = `feedback ${ok ? "ok" : "err"}`;
    el.textContent = text;
  }
  function updateProviderVisibility(provider) {
    const info = PROVIDER_DEFAULTS[provider];
    $("customUrlField").hidden = provider !== "openai-compatible";
    $("apiKeyField").hidden = provider === "demo";
    $("modelField").hidden = provider === "demo";
    const datalist = $("modelSuggestions");
    datalist.innerHTML = info.models.map((m) => `<option value="${m}"></option>`).join("");
    $("model").placeholder = info.defaultModel;
  }
  async function sendToActiveTab(message) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return null;
    try {
      return await chrome.tabs.sendMessage(tab.id, message);
    } catch {
      return null;
    }
  }
  function readFormSettings() {
    return {
      enabled: $("enabledToggle").checked,
      provider: $("provider").value,
      customBaseUrl: $("customBaseUrl").value.trim(),
      apiKey: $("apiKey").value.trim(),
      model: $("model").value.trim(),
      style: $("style").value,
      scope: $("scope").value,
      orientationPref: $("orientationPref").value,
      domDisplayMode: $("domDisplayMode").value,
      incognitoMode: $("incognitoMode").checked,
      translateSfx: $("translateSfx").checked,
      showFloatingPill: $("showFloatingPill").checked
    };
  }
  function fillForm(s) {
    $("enabledToggle").checked = s.enabled;
    $("provider").value = s.provider;
    $("customBaseUrl").value = s.customBaseUrl;
    $("apiKey").value = s.apiKey;
    $("model").value = s.model;
    $("style").value = s.style;
    $("scope").value = s.scope;
    $("orientationPref").value = s.orientationPref;
    $("domDisplayMode").value = s.domDisplayMode;
    $("incognitoMode").checked = s.incognitoMode;
    $("translateSfx").checked = s.translateSfx;
    $("showFloatingPill").checked = s.showFloatingPill;
    updateProviderVisibility(s.provider);
  }
  async function initPopup() {
    const settings = await popupTransport.loadSettings();
    fillForm(settings);
    const status = await sendToActiveTab({ type: "ML_CMD_GET_STATUS" });
    if (status?.ok && status.stats) {
      $("statImages").textContent = String(status.stats.imagesTranslated ?? 0);
      $("statRegions").textContent = String(status.stats.regionsTranslated ?? 0);
      $("statBlocks").textContent = String(status.stats.textBlocksTranslated ?? 0);
      $("statCache").textContent = String(status.stats.cacheHits ?? 0);
    }
    $("provider").addEventListener("change", () => {
      const prov = $("provider").value;
      updateProviderVisibility(prov);
      $("model").value = PROVIDER_DEFAULTS[prov].defaultModel;
    });
    $("enabledToggle").addEventListener("change", async () => {
      const saved = await popupTransport.saveSettings(readFormSettings());
      showFeedback(saved.enabled ? "\u5DF2\u958B\u555F\u5373\u6642\u7FFB\u8B6F\uFF01" : "\u5DF2\u66AB\u505C\u5373\u6642\u7FFB\u8B6F\u3002", true);
    });
    $("saveBtn").addEventListener("click", async () => {
      await popupTransport.saveSettings(readFormSettings());
      showFeedback("\u8A2D\u5B9A\u5DF2\u5132\u5B58\u4E26\u540C\u6B65\u81F3\u76EE\u524D\u5206\u9801\uFF01", true);
    });
    $("testBtn").addEventListener("click", async () => {
      const saved = await popupTransport.saveSettings(readFormSettings());
      showFeedback("\u6B63\u5728\u9023\u7DDA\u6E2C\u8A66 API\u2026", true);
      const res = await testProviderConnection(saved, popupTransport);
      showFeedback(res.message, res.ok);
    });
    $("scanNowBtn").addEventListener("click", async () => {
      const res = await sendToActiveTab({ type: "ML_CMD_SCAN_NOW" });
      if (res?.ok) {
        showFeedback("\u5DF2\u89F8\u767C\u6383\u63CF\u76EE\u524D\u756B\u9762\u5716\u7247\u8207\u5916\u8A9E\u6587\u5B57\uFF01", true);
      } else {
        showFeedback("\u6B64\u5206\u9801\u7121\u6CD5\u57F7\u884C\u7FFB\u8B6F\uFF08\u4F8B\u5982 chrome:// \u7CFB\u7D71\u9801\u9762\uFF09\u3002\u8ACB\u5207\u63DB\u5230\u4E00\u822C\u7DB2\u9801\u6216\u6F2B\u756B\u7DB2\u7AD9\u518D\u8A66\u3002", false);
      }
    });
    $("toggleOriginalBtn").addEventListener("click", async () => {
      await sendToActiveTab({ type: "ML_CMD_TOGGLE_ORIGINAL" });
    });
    $("clearCacheBtn").addEventListener("click", async () => {
      await sendToActiveTab({ type: "ML_CMD_CLEAR_CACHE" });
      showFeedback("\u5DF2\u6E05\u9664\u6B64\u5206\u9801\u5FEB\u53D6\u4E26\u6E96\u5099\u91CD\u65B0\u7FFB\u8B6F\u3002", true);
    });
  }
  void initPopup();
})();
