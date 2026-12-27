export type ProviderId = 'gemini' | 'openai' | 'openai-compatible' | 'demo';

export type TranslationStyle = 'zh-TW' | 'zh-HK-written' | 'zh-HK-cantonese';

export type TranslateScope = 'both' | 'images' | 'text';

export type DomDisplayMode = 'replace' | 'bilingual';

export type OrientationPreference = 'auto' | 'vertical' | 'horizontal';

export type TextOrientation = 'vertical' | 'horizontal';

export type RegionType =
  | 'speech_bubble'
  | 'narration_box'
  | 'sfx'
  | 'sign'
  | 'caption'
  | 'ui_text';

export type FontStyle =
  | 'manga_dialogue'
  | 'bold_shout'
  | 'handwritten'
  | 'serif_narration'
  | 'sans_clean';

export interface TextRegion {
  /** Normalized bounding box [ymin, xmin, ymax, xmax] on a 0..1000 integer scale */
  box_2d: [number, number, number, number];
  originalText: string;
  translatedText: string;
  sourceLang?: string;
  orientation: TextOrientation;
  regionType: RegionType;
  fontStyle: FontStyle;
  textColor: string;
  bgColor: string;
  outlineColor?: string | null;
  angle?: number;
  alignment?: 'center' | 'start' | 'end';
  fontWeight?: 'normal' | 'bold' | 'black';
}

export interface VisionTranslationResult {
  regions: TextRegion[];
  detectedLanguage?: string;
  provider: ProviderId;
  model: string;
  elapsedMs: number;
  fromCache?: boolean;
}

export interface DomTextItem {
  id: string;
  text: string;
}

export interface DomTranslationItem {
  id: string;
  translatedText: string;
}

export interface MangaLensSettings {
  enabled: boolean;
  provider: ProviderId;
  apiKey: string;
  model: string;
  customBaseUrl: string;
  style: TranslationStyle;
  scope: TranslateScope;
  domDisplayMode: DomDisplayMode;
  orientationPref: OrientationPreference;
  translateSfx: boolean;
  autoScanScroll: boolean;
  showFloatingPill: boolean;
  minImageSize: number;
  maxConcurrency: number;
  showOriginalOnHover: boolean;
  fontScale: number;
  incognitoMode: boolean;
}

export const PROVIDER_DEFAULTS: Record<
  ProviderId,
  { label: string; defaultModel: string; baseUrl: string; models: string[] }
> = {
  gemini: {
    label: 'Google Gemini（推薦・漫畫最準）',
    defaultModel: 'gemini-3.5-flash-lite',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    models: ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash'],
  },
  openai: {
    label: 'OpenAI Vision',
    defaultModel: 'gpt-4o-mini',
    baseUrl: 'https://api.openai.com/v1',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
  },
  'openai-compatible': {
    label: '自訂 OpenAI 相容端點（OpenRouter / 本地）',
    defaultModel: 'google/gemini-3.5-flash-lite',
    baseUrl: 'https://openrouter.ai/api/v1',
    models: [],
  },
  demo: {
    label: '內建體驗模式（免 API Key・示範頁用）',
    defaultModel: 'mangalens-demo-v1',
    baseUrl: '',
    models: ['mangalens-demo-v1'],
  },
};

export const STYLE_LABELS: Record<TranslationStyle, string> = {
  'zh-TW': '台灣繁體中文（漫畫用語）',
  'zh-HK-written': '香港繁體書面語',
  'zh-HK-cantonese': '香港廣東話口語',
};

export const DEFAULT_SETTINGS: MangaLensSettings = {
  enabled: false,
  provider: 'gemini',
  apiKey: '',
  model: PROVIDER_DEFAULTS.gemini.defaultModel,
  customBaseUrl: PROVIDER_DEFAULTS['openai-compatible'].baseUrl,
  style: 'zh-TW',
  scope: 'both',
  domDisplayMode: 'replace',
  orientationPref: 'auto',
  translateSfx: true,
  autoScanScroll: true,
  showFloatingPill: true,
  minImageSize: 150,
  maxConcurrency: 2,
  showOriginalOnHover: true,
  fontScale: 1.0,
  incognitoMode: true,
};

export interface FetchImagePayload {
  url: string;
}

export interface FetchImageResponse {
  ok: boolean;
  dataUrl?: string;
  mimeType?: string;
  error?: string;
}

export interface HttpProxyRequest {
  url: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}

export interface HttpProxyResponse {
  ok: boolean;
  status: number;
  text: string;
  error?: string;
}

export interface PlatformTransport {
  readonly platformName: 'chrome-extension' | 'userscript' | 'demo-browser';
  loadSettings(): Promise<MangaLensSettings>;
  saveSettings(partial: Partial<MangaLensSettings>): Promise<MangaLensSettings>;
  fetchImageAsDataUrl(url: string): Promise<FetchImageResponse>;
  httpRequest(req: HttpProxyRequest): Promise<HttpProxyResponse>;
  onSettingsChanged?(cb: (settings: MangaLensSettings) => void): () => void;
}

export interface EngineStats {
  imagesTranslated: number;
  regionsTranslated: number;
  textBlocksTranslated: number;
  inFlight: number;
  cacheHits: number;
  lastError: string | null;
}

export interface ImageTranslationPayload {
  base64Data: string;
  mimeType: string;
  width: number;
  height: number;
  demoId?: string;
}
