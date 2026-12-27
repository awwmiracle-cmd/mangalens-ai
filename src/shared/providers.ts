import {
  buildDomTranslationSystemPrompt,
  buildVisionSystemPrompt,
  buildVisionUserPrompt,
} from './prompts';
import {
  PROVIDER_DEFAULTS,
  type DomTextItem,
  type DomTranslationItem,
  type FontStyle,
  type ImageTranslationPayload,
  type MangaLensSettings,
  type PlatformTransport,
  type RegionType,
  type TextOrientation,
  type TextRegion,
  type TranslationStyle,
  type VisionTranslationResult,
} from './types';

const VALID_REGION_TYPES = new Set<RegionType>([
  'speech_bubble',
  'narration_box',
  'sfx',
  'sign',
  'caption',
  'ui_text',
]);

const VALID_FONT_STYLES = new Set<FontStyle>([
  'manga_dialogue',
  'bold_shout',
  'handwritten',
  'serif_narration',
  'sans_clean',
]);

const GEMINI_VISION_SCHEMA = {
  type: 'OBJECT',
  properties: {
    r: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          b: {
            type: 'ARRAY',
            items: { type: 'INTEGER' },
          },
          t: { type: 'STRING' },
          o: { type: 'STRING' },
          d: { type: 'STRING', enum: ['v', 'h'] },
          k: { type: 'STRING', enum: ['b', 'n', 's', 'g'] },
          f: { type: 'STRING', enum: ['d', 'b', 'r', 'h'] },
          c: { type: 'STRING' },
          a: { type: 'NUMBER' },
        },
        propertyOrdering: ['b', 't', 'o', 'd', 'k', 'f', 'c', 'a'],
        required: ['b', 't', 'd', 'k'],
      },
    },
  },
  required: ['r'],
};

const GEMINI_DOM_SCHEMA = {
  type: 'OBJECT',
  properties: {
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          translatedText: { type: 'STRING' },
        },
        required: ['id', 'translatedText'],
      },
    },
  },
  required: ['items'],
};

function sanitizeHexColor(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim().toLowerCase();
  if (trimmed === 'complex') return 'complex';
  if (/^#[0-9a-f]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-f]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) return fenceMatch[1].trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start !== -1 && end !== -1 && end > start) {
    return trimmed.slice(start, end + 1);
  }
  return trimmed;
}

function safeJsonParse(raw: string): any {
  const cleaned = extractJsonText(raw);
  try {
    return JSON.parse(cleaned);
  } catch {
    const noTrailingCommas = cleaned.replace(/,\s*([}\]])/g, '$1');
    try {
      return JSON.parse(noTrailingCommas);
    } catch {
      const arrIdx = Math.max(noTrailingCommas.indexOf('"regions"'), noTrailingCommas.indexOf('"r"'));
      if (arrIdx !== -1) {
        const lastCompleteObj = noTrailingCommas.lastIndexOf('}');
        if (lastCompleteObj > arrIdx) {
          const repaired = noTrailingCommas.slice(0, lastCompleteObj + 1) + ']}';
          try {
            return JSON.parse(repaired);
          } catch {
            // ignore
          }
        }
      }
      throw new Error(`AI 回傳格式無法解析為 JSON：${cleaned.slice(0, 140)}...`);
    }
  }
}

export function normalizeBox2d(rawBox: unknown): [number, number, number, number] | null {
  if (!Array.isArray(rawBox) || rawBox.length !== 4) return null;
  const nums = rawBox.map((v) => Number(v));
  if (nums.some((n) => !Number.isFinite(n))) return null;

  const maxVal = Math.max(...nums);
  const scale = maxVal <= 1.05 ? 1000 : 1;
  let [ymin, xmin, ymax, xmax] = nums.map((n) => Math.round(clamp(n * scale, 0, 1000)));

  if (ymin > ymax) [ymin, ymax] = [ymax, ymin];
  if (xmin > xmax) [xmin, xmax] = [xmax, xmin];

  if (ymax - ymin < 8 || xmax - xmin < 8) return null;
  return [ymin, xmin, ymax, xmax];
}

export function computeBoxIoU(
  a: [number, number, number, number],
  b: [number, number, number, number]
): number {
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

const COMPACT_KIND_MAP: Record<string, RegionType> = {
  b: 'speech_bubble',
  n: 'narration_box',
  s: 'sfx',
  g: 'sign',
};

const COMPACT_FONT_MAP: Record<string, FontStyle> = {
  d: 'manga_dialogue',
  b: 'bold_shout',
  r: 'serif_narration',
  h: 'handwritten',
};

export function parseVisionResponse(rawText: string, translateSfx: boolean): {
  detectedLanguage?: string;
  regions: TextRegion[];
} {
  const parsed = safeJsonParse(rawText);
  const rawRegions = Array.isArray(parsed?.r)
    ? parsed.r
    : Array.isArray(parsed?.regions)
      ? parsed.regions
      : [];
  const normalized: TextRegion[] = [];

  for (const item of rawRegions) {
    if (!item || typeof item !== 'object') continue;
    const box = normalizeBox2d(item.b ?? item.box_2d ?? item.bbox ?? item.box);
    if (!box) continue;

    const translatedText = String(item.t ?? item.translatedText ?? item.translated_text ?? '').trim();
    const originalText = String(item.o ?? item.originalText ?? item.original_text ?? '').trim();
    if (!translatedText) continue;

    const rawKind = item.k ?? item.regionType;
    const regionType: RegionType =
      COMPACT_KIND_MAP[rawKind] ??
      (VALID_REGION_TYPES.has(rawKind) ? rawKind : 'speech_bubble');
    if (!translateSfx && regionType === 'sfx') continue;

    const rawFont = item.f ?? item.fontStyle;
    const fontStyle: FontStyle =
      COMPACT_FONT_MAP[rawFont] ??
      (VALID_FONT_STYLES.has(rawFont)
        ? rawFont
        : regionType === 'narration_box'
          ? 'serif_narration'
          : regionType === 'sfx'
            ? 'bold_shout'
            : 'manga_dialogue');

    const rawDir = item.d ?? item.orientation;
    const orientation: TextOrientation =
      rawDir === 'v' || rawDir === 'vertical'
        ? 'vertical'
        : rawDir === 'h' || rawDir === 'horizontal'
          ? 'horizontal'
          : box[2] - box[0] > (box[3] - box[1]) * 1.35
            ? 'vertical'
            : 'horizontal';

    const textColor = sanitizeHexColor(item.c ?? item.textColor, '#111111');
    const bgColor = sanitizeHexColor(
      item.bgColor,
      regionType === 'sfx' || regionType === 'sign' ? 'complex' : '#ffffff'
    );
    const outlineColor =
      item.outlineColor && typeof item.outlineColor === 'string'
        ? sanitizeHexColor(item.outlineColor, '#ffffff')
        : null;

    const rawAngle = item.a ?? item.angle;
    const angle = Number.isFinite(Number(rawAngle))
      ? clamp(Number(rawAngle), -45, 45)
      : 0;

    const alignment =
      item.alignment === 'start' || item.alignment === 'end' || item.alignment === 'center'
        ? item.alignment
        : 'center';

    const fontWeight =
      item.fontWeight === 'bold' || item.fontWeight === 'black' || item.fontWeight === 'normal'
        ? item.fontWeight
        : fontStyle === 'bold_shout'
          ? 'black'
          : 'normal';

    const duplicate = normalized.some(
      (existing) =>
        computeBoxIoU(existing.box_2d, box) > 0.65 &&
        existing.translatedText === translatedText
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
      fontWeight,
    });
  }

  return {
    detectedLanguage: typeof parsed?.detectedLanguage === 'string' ? parsed.detectedLanguage : undefined,
    regions: normalized,
  };
}

// ============================================================================
// Built-in Offline Demo Dataset (so users can experience full inpainting,
// vertical/horizontal typesetting, SFX, and style switching before adding API Key)
// ============================================================================

interface DemoPresetEntry {
  detectedLanguage: string;
  regions: Record<TranslationStyle, TextRegion[]>;
}

const DEMO_PRESETS: Record<string, DemoPresetEntry> = {
  'jp-manga-shonen': {
    detectedLanguage: 'ja',
    regions: {
      'zh-TW': [
        {
          box_2d: [38, 706, 265, 955],
          originalText: '待て！その扉を開けるな！',
          translatedText: '等等！別打開那扇門！',
          orientation: 'vertical',
          regionType: 'speech_bubble',
          fontStyle: 'bold_shout',
          textColor: '#111111',
          bgColor: '#ffffff',
          outlineColor: null,
          fontWeight: 'black',
          alignment: 'center',
        },
        {
          box_2d: [58, 360, 290, 560],
          originalText: 'もう遅い…封印はとっくに解かれている。',
          translatedText: '太遲了……封印早就已經解開了。',
          orientation: 'vertical',
          regionType: 'speech_bubble',
          fontStyle: 'manga_dialogue',
          textColor: '#111111',
          bgColor: '#ffffff',
          outlineColor: null,
          fontWeight: 'normal',
          alignment: 'center',
        },
        {
          box_2d: [42, 48, 305, 198],
          originalText: '午前二時、東京湾の地下施設。すべてはここから始まった。',
          translatedText: '凌晨兩點，東京灣地下設施。一切都是從這裡開始的。',
          orientation: 'vertical',
          regionType: 'narration_box',
          fontStyle: 'serif_narration',
          textColor: '#18181b',
          bgColor: '#f6f3e8',
          outlineColor: null,
          fontWeight: 'normal',
          alignment: 'center',
        },
        {
          box_2d: [432, 548, 544, 962],
          originalText: 'ゴゴゴゴ！！',
          translatedText: '轟隆隆隆！！',
          orientation: 'horizontal',
          regionType: 'sfx',
          fontStyle: 'bold_shout',
          textColor: '#dc2626',
          bgColor: 'complex',
          outlineColor: '#ffffff',
          angle: -8,
          fontWeight: 'black',
          alignment: 'center',
        },
        {
          box_2d: [648, 692, 922, 938],
          originalText: 'まさか…本当に目覚めたのか！？',
          translatedText: '難道說……它真的甦醒了嗎！？',
          orientation: 'vertical',
          regionType: 'speech_bubble',
          fontStyle: 'bold_shout',
          textColor: '#111111',
          bgColor: '#ffffff',
          outlineColor: null,
          fontWeight: 'bold',
          alignment: 'center',
        },
        {
          box_2d: [652, 72, 916, 326],
          originalText: '逃げるな！今ここで決着をつけるぞ！',
          translatedText: '不准逃！就在這裡做個了斷吧！',
          orientation: 'vertical',
          regionType: 'speech_bubble',
          fontStyle: 'bold_shout',
          textColor: '#ffffff',
          bgColor: '#141418',
          outlineColor: null,
          fontWeight: 'black',
          alignment: 'center',
        },
      ],
      'zh-HK-written': [
        {
          box_2d: [38, 706, 265, 955],
          originalText: '待て！その扉を開けるな！',
          translatedText: '慢着！切勿打開那道門！',
          orientation: 'vertical',
          regionType: 'speech_bubble',
          fontStyle: 'bold_shout',
          textColor: '#111111',
          bgColor: '#ffffff',
          outlineColor: null,
          fontWeight: 'black',
          alignment: 'center',
        },
        {
          box_2d: [58, 360, 290, 560],
          originalText: 'もう遅い…封印はとっくに解かれている。',
          translatedText: '已經太遲了……封印早就解開。',
          orientation: 'vertical',
          regionType: 'speech_bubble',
          fontStyle: 'manga_dialogue',
          textColor: '#111111',
          bgColor: '#ffffff',
          outlineColor: null,
          fontWeight: 'normal',
          alignment: 'center',
        },
        {
          box_2d: [42, 48, 305, 198],
          originalText: '午前二時、東京湾の地下施設。すべてはここから始まった。',
          translatedText: '凌晨兩時，東京灣地下設施。一切皆由此開始。',
          orientation: 'vertical',
          regionType: 'narration_box',
          fontStyle: 'serif_narration',
          textColor: '#18181b',
          bgColor: '#f6f3e8',
          outlineColor: null,
          fontWeight: 'normal',
          alignment: 'center',
        },
        {
          box_2d: [432, 548, 544, 962],
          originalText: 'ゴゴゴゴ！！',
          translatedText: '轟隆隆隆！！',
          orientation: 'horizontal',
          regionType: 'sfx',
          fontStyle: 'bold_shout',
          textColor: '#dc2626',
          bgColor: 'complex',
          outlineColor: '#ffffff',
          angle: -8,
          fontWeight: 'black',
          alignment: 'center',
        },
        {
          box_2d: [648, 692, 922, 938],
          originalText: 'まさか…本当に目覚めたのか！？',
          translatedText: '難道……它真的甦醒了嗎！？',
          orientation: 'vertical',
          regionType: 'speech_bubble',
          fontStyle: 'bold_shout',
          textColor: '#111111',
          bgColor: '#ffffff',
          outlineColor: null,
          fontWeight: 'bold',
          alignment: 'center',
        },
        {
          box_2d: [652, 72, 916, 326],
          originalText: '逃げるな！今ここで決着をつけるぞ！',
          translatedText: '不要逃跑！現在就在這裏作個了斷！',
          orientation: 'vertical',
          regionType: 'speech_bubble',
          fontStyle: 'bold_shout',
          textColor: '#ffffff',
          bgColor: '#141418',
          outlineColor: null,
          fontWeight: 'black',
          alignment: 'center',
        },
      ],
      'zh-HK-cantonese': [
        {
          box_2d: [38, 706, 265, 955],
          originalText: '待て！その扉を開けるな！',
          translatedText: '咪住！千祈唔好開嗰度門呀！',
          orientation: 'vertical',
          regionType: 'speech_bubble',
          fontStyle: 'bold_shout',
          textColor: '#111111',
          bgColor: '#ffffff',
          outlineColor: null,
          fontWeight: 'black',
          alignment: 'center',
        },
        {
          box_2d: [58, 360, 290, 560],
          originalText: 'もう遅い…封印はとっくに解かれている。',
          translatedText: '太遲喇……個封印一早就解開咗。',
          orientation: 'vertical',
          regionType: 'speech_bubble',
          fontStyle: 'manga_dialogue',
          textColor: '#111111',
          bgColor: '#ffffff',
          outlineColor: null,
          fontWeight: 'normal',
          alignment: 'center',
        },
        {
          box_2d: [42, 48, 305, 198],
          originalText: '午前二時、東京湾の地下施設。すべてはここから始まった。',
          translatedText: '凌晨兩點，東京灣地下設施。所有嘢都係由呢度開始。',
          orientation: 'vertical',
          regionType: 'narration_box',
          fontStyle: 'serif_narration',
          textColor: '#18181b',
          bgColor: '#f6f3e8',
          outlineColor: null,
          fontWeight: 'normal',
          alignment: 'center',
        },
        {
          box_2d: [432, 548, 544, 962],
          originalText: 'ゴゴゴゴ！！',
          translatedText: '轟隆隆隆！！',
          orientation: 'horizontal',
          regionType: 'sfx',
          fontStyle: 'bold_shout',
          textColor: '#dc2626',
          bgColor: 'complex',
          outlineColor: '#ffffff',
          angle: -8,
          fontWeight: 'black',
          alignment: 'center',
        },
        {
          box_2d: [648, 692, 922, 938],
          originalText: 'まさか…本当に目覚めたのか！？',
          translatedText: '唔係啩……佢真係醒咗！？',
          orientation: 'vertical',
          regionType: 'speech_bubble',
          fontStyle: 'bold_shout',
          textColor: '#111111',
          bgColor: '#ffffff',
          outlineColor: null,
          fontWeight: 'bold',
          alignment: 'center',
        },
        {
          box_2d: [652, 72, 916, 326],
          originalText: '逃げるな！今ここで決着をつけるぞ！',
          translatedText: '唔好走！今日就喺呢度分勝負！',
          orientation: 'vertical',
          regionType: 'speech_bubble',
          fontStyle: 'bold_shout',
          textColor: '#ffffff',
          bgColor: '#141418',
          outlineColor: null,
          fontWeight: 'black',
          alignment: 'center',
        },
      ],
    },
  },
  'en-comic-cyber': {
    detectedLanguage: 'en',
    regions: {
      'zh-TW': [
        {
          box_2d: [48, 52, 165, 488],
          originalText: 'SECTOR 9 — NEO-KYOTO ROOFTOP, 23:45',
          translatedText: '第九區 — 新京都屋頂，23:45',
          orientation: 'horizontal',
          regionType: 'narration_box',
          fontStyle: 'sans_clean',
          textColor: '#fef08a',
          bgColor: '#1e1b4b',
          outlineColor: null,
          fontWeight: 'bold',
          alignment: 'center',
        },
        {
          box_2d: [210, 515, 425, 932],
          originalText: 'YOU REALLY THOUGHT YOU COULD OUTRUN THE SIGNAL?',
          translatedText: '你真的以為自己甩得掉訊號追蹤嗎？',
          orientation: 'horizontal',
          regionType: 'speech_bubble',
          fontStyle: 'bold_shout',
          textColor: '#111827',
          bgColor: '#ffffff',
          outlineColor: null,
          fontWeight: 'bold',
          alignment: 'center',
        },
        {
          box_2d: [585, 65, 795, 470],
          originalText: "I'm not running. I'm redirecting the grid straight to your tower!",
          translatedText: '我才不是在逃跑。我正把整個電網直接導向你們的高塔！',
          orientation: 'horizontal',
          regionType: 'speech_bubble',
          fontStyle: 'manga_dialogue',
          textColor: '#111827',
          bgColor: '#ffffff',
          outlineColor: null,
          fontWeight: 'normal',
          alignment: 'center',
        },
        {
          box_2d: [762, 540, 912, 935],
          originalText: 'KRA-KOOM!!',
          translatedText: '轟喀——！！',
          orientation: 'horizontal',
          regionType: 'sfx',
          fontStyle: 'bold_shout',
          textColor: '#facc15',
          bgColor: 'complex',
          outlineColor: '#111827',
          angle: 6,
          fontWeight: 'black',
          alignment: 'center',
        },
      ],
      'zh-HK-written': [
        {
          box_2d: [48, 52, 165, 488],
          originalText: 'SECTOR 9 — NEO-KYOTO ROOFTOP, 23:45',
          translatedText: '第九區 — 新京都天台，23:45',
          orientation: 'horizontal',
          regionType: 'narration_box',
          fontStyle: 'sans_clean',
          textColor: '#fef08a',
          bgColor: '#1e1b4b',
          outlineColor: null,
          fontWeight: 'bold',
          alignment: 'center',
        },
        {
          box_2d: [210, 515, 425, 932],
          originalText: 'YOU REALLY THOUGHT YOU COULD OUTRUN THE SIGNAL?',
          translatedText: '你真的以為可以擺脫訊號追蹤嗎？',
          orientation: 'horizontal',
          regionType: 'speech_bubble',
          fontStyle: 'bold_shout',
          textColor: '#111827',
          bgColor: '#ffffff',
          outlineColor: null,
          fontWeight: 'bold',
          alignment: 'center',
        },
        {
          box_2d: [585, 65, 795, 470],
          originalText: "I'm not running. I'm redirecting the grid straight to your tower!",
          translatedText: '我並非在逃走，而是把電網直接導向你們的高塔！',
          orientation: 'horizontal',
          regionType: 'speech_bubble',
          fontStyle: 'manga_dialogue',
          textColor: '#111827',
          bgColor: '#ffffff',
          outlineColor: null,
          fontWeight: 'normal',
          alignment: 'center',
        },
        {
          box_2d: [762, 540, 912, 935],
          originalText: 'KRA-KOOM!!',
          translatedText: '轟隆巨響！！',
          orientation: 'horizontal',
          regionType: 'sfx',
          fontStyle: 'bold_shout',
          textColor: '#facc15',
          bgColor: 'complex',
          outlineColor: '#111827',
          angle: 6,
          fontWeight: 'black',
          alignment: 'center',
        },
      ],
      'zh-HK-cantonese': [
        {
          box_2d: [48, 52, 165, 488],
          originalText: 'SECTOR 9 — NEO-KYOTO ROOFTOP, 23:45',
          translatedText: '第九區 — 新京都天台，23:45',
          orientation: 'horizontal',
          regionType: 'narration_box',
          fontStyle: 'sans_clean',
          textColor: '#fef08a',
          bgColor: '#1e1b4b',
          outlineColor: null,
          fontWeight: 'bold',
          alignment: 'center',
        },
        {
          box_2d: [210, 515, 425, 932],
          originalText: 'YOU REALLY THOUGHT YOU COULD OUTRUN THE SIGNAL?',
          translatedText: '你真係以為自己走得甩訊號追蹤？',
          orientation: 'horizontal',
          regionType: 'speech_bubble',
          fontStyle: 'bold_shout',
          textColor: '#111827',
          bgColor: '#ffffff',
          outlineColor: null,
          fontWeight: 'bold',
          alignment: 'center',
        },
        {
          box_2d: [585, 65, 795, 470],
          originalText: "I'm not running. I'm redirecting the grid straight to your tower!",
          translatedText: '我邊係走佬呀！我將成個電網直接駁去你哋座塔度！',
          orientation: 'horizontal',
          regionType: 'speech_bubble',
          fontStyle: 'manga_dialogue',
          textColor: '#111827',
          bgColor: '#ffffff',
          outlineColor: null,
          fontWeight: 'normal',
          alignment: 'center',
        },
        {
          box_2d: [762, 540, 912, 935],
          originalText: 'KRA-KOOM!!',
          translatedText: '轟隆！！',
          orientation: 'horizontal',
          regionType: 'sfx',
          fontStyle: 'bold_shout',
          textColor: '#facc15',
          bgColor: 'complex',
          outlineColor: '#111827',
          angle: 6,
          fontWeight: 'black',
          alignment: 'center',
        },
      ],
    },
  },
  'kr-webtoon-cafe': {
    detectedLanguage: 'ko',
    regions: {
      'zh-TW': [
        {
          box_2d: [65, 92, 232, 655],
          originalText: '잠깐만요! 이거 떨어뜨리셨어요!',
          translatedText: '等一下！你掉東西了！',
          orientation: 'horizontal',
          regionType: 'speech_bubble',
          fontStyle: 'manga_dialogue',
          textColor: '#18181b',
          bgColor: '#ffffff',
          outlineColor: null,
          fontWeight: 'bold',
          alignment: 'center',
        },
        {
          box_2d: [412, 342, 588, 915],
          originalText: '어… 고마워요! 하마터면 큰일 날 뻔했네요.',
          translatedText: '啊……謝謝你！差點就出大事了呢。',
          orientation: 'horizontal',
          regionType: 'speech_bubble',
          fontStyle: 'manga_dialogue',
          textColor: '#18181b',
          bgColor: '#fffbeb',
          outlineColor: null,
          fontWeight: 'normal',
          alignment: 'center',
        },
        {
          box_2d: [740, 128, 905, 868],
          originalText: '그날의 우연한 만남이 모든 걸 바꿔놓았다.',
          translatedText: '那天偶然的相遇，從此改變了一切。',
          orientation: 'horizontal',
          regionType: 'narration_box',
          fontStyle: 'serif_narration',
          textColor: '#3f2e21',
          bgColor: '#fdf2f8',
          outlineColor: null,
          fontWeight: 'normal',
          alignment: 'center',
        },
      ],
      'zh-HK-written': [
        {
          box_2d: [65, 92, 232, 655],
          originalText: '잠깐만요! 이거 떨어뜨리셨어요!',
          translatedText: '請等一下！你遺落了東西！',
          orientation: 'horizontal',
          regionType: 'speech_bubble',
          fontStyle: 'manga_dialogue',
          textColor: '#18181b',
          bgColor: '#ffffff',
          outlineColor: null,
          fontWeight: 'bold',
          alignment: 'center',
        },
        {
          box_2d: [412, 342, 588, 915],
          originalText: '어… 고마워요! 하마터면 큰일 날 뻔했네요.',
          translatedText: '啊……多謝你！差點就釀成大事了。',
          orientation: 'horizontal',
          regionType: 'speech_bubble',
          fontStyle: 'manga_dialogue',
          textColor: '#18181b',
          bgColor: '#fffbeb',
          outlineColor: null,
          fontWeight: 'normal',
          alignment: 'center',
        },
        {
          box_2d: [740, 128, 905, 868],
          originalText: '그날의 우연한 만남이 모든 걸 바꿔놓았다.',
          translatedText: '那天偶然的邂逅，徹底改變了一切。',
          orientation: 'horizontal',
          regionType: 'narration_box',
          fontStyle: 'serif_narration',
          textColor: '#3f2e21',
          bgColor: '#fdf2f8',
          outlineColor: null,
          fontWeight: 'normal',
          alignment: 'center',
        },
      ],
      'zh-HK-cantonese': [
        {
          box_2d: [65, 92, 232, 655],
          originalText: '잠깐만요! 이거 떨어뜨리셨어요!',
          translatedText: '等陣先！你跌咗嘢呀！',
          orientation: 'horizontal',
          regionType: 'speech_bubble',
          fontStyle: 'manga_dialogue',
          textColor: '#18181b',
          bgColor: '#ffffff',
          outlineColor: null,
          fontWeight: 'bold',
          alignment: 'center',
        },
        {
          box_2d: [412, 342, 588, 915],
          originalText: '어… 고마워요! 하마터면 큰일 날 뻔했네요.',
          translatedText: '嘩……唔該晒你呀！爭啲大鑊添。',
          orientation: 'horizontal',
          regionType: 'speech_bubble',
          fontStyle: 'manga_dialogue',
          textColor: '#18181b',
          bgColor: '#fffbeb',
          outlineColor: null,
          fontWeight: 'normal',
          alignment: 'center',
        },
        {
          box_2d: [740, 128, 905, 868],
          originalText: '그날의 우연한 만남이 모든 걸 바꿔놓았다.',
          translatedText: '嗰日一次無心嘅撞見，從此改變晒所有嘢。',
          orientation: 'horizontal',
          regionType: 'narration_box',
          fontStyle: 'serif_narration',
          textColor: '#3f2e21',
          bgColor: '#fdf2f8',
          outlineColor: null,
          fontWeight: 'normal',
          alignment: 'center',
        },
      ],
    },
  },
};

const DEMO_DOM_MAP: Record<string, Record<TranslationStyle, string>> = {
  'New Chapter Released: The Midnight Gate (Episode 42)': {
    'zh-TW': '最新話公開：《午夜之門》第 42 話',
    'zh-HK-written': '最新一話發布：《午夜之門》第 42 話',
    'zh-HK-cantonese': '最新一話出咗喇：《午夜之門》第 42 話',
  },
  'When the underwater seal beneath Tokyo Bay shatters at 2:00 AM, Captain Ren must decide whether to lock down the vault or face what sleeps inside.': {
    'zh-TW': '當東京灣海底的封印在凌晨兩點碎裂，蓮隊長必須決定要封鎖整個密室，還是正面迎戰沉睡在其中的存在。',
    'zh-HK-written': '當東京灣海底的封印於凌晨二時崩裂，蓮隊長必須抉擇是封鎖密室，還是正面面對沉睡其中的未知存在。',
    'zh-HK-cantonese': '東京灣海底個封印喺凌晨兩點爆開，蓮隊長要決定即刻封死個密室，定係硬撼入面隻沉睡緊嘅怪物。',
  },
  '今週のハイライト：迫力の見開きアクションと、縦書きセリフの緊迫感をお楽しみください！': {
    'zh-TW': '本週看點：請盡情欣賞充滿魄力的跨頁動作場面，以及直排對白帶來的緊繃臨場感！',
    'zh-HK-written': '本週焦點：請細味氣勢磅礴的跨頁動作場面，以及直排對白所帶來的緊張氣氛！',
    'zh-HK-cantonese': '今期必睇：超有氣勢嘅跨頁動作場面，加埋直排對白嘅緊張感，真係超正！',
  },
  'Reader Tip: Tap any translated manga panel to peek at the original Japanese, English, or Korean artwork anytime.': {
    'zh-TW': '閱讀小技巧：隨時點擊任何翻譯後的漫畫圖片，即可瞬間對照原本的日文、英文或韓文原圖。',
    'zh-HK-written': '閱讀貼士：隨時點擊任何已翻譯的漫畫圖片，即可即時對照原版日文、英文或韓文畫面。',
    'zh-HK-cantonese': '睇漫貼士：隨時撳一撳翻譯咗嘅漫畫圖，就可以即刻睇返日文、英文或者韓文原圖對照！',
  },
};

async function runDemoVision(
  payload: ImageTranslationPayload,
  settings: MangaLensSettings
): Promise<VisionTranslationResult> {
  const started = performance.now();
  // Brief realistic delay so progress indicators are visible
  await new Promise((r) => setTimeout(r, 380));

  const preset = payload.demoId ? DEMO_PRESETS[payload.demoId] : undefined;
  if (!preset) {
    throw new Error(
      '目前為「體驗模式」，僅支援內建示範漫畫。請在設定切換為 Gemini / OpenAI 並填入 API Key，即可即時識別任何真實圖片！'
    );
  }

  let regions = preset.regions[settings.style] ?? preset.regions['zh-TW'];
  if (!settings.translateSfx) {
    regions = regions.filter((r) => r.regionType !== 'sfx');
  }

  return {
    detectedLanguage: preset.detectedLanguage,
    regions: regions.map((r) => ({ ...r, box_2d: [...r.box_2d] as [number, number, number, number] })),
    provider: 'demo',
    model: 'mangalens-demo-v1',
    elapsedMs: Math.round(performance.now() - started),
  };
}

async function runDemoDom(
  items: DomTextItem[],
  style: TranslationStyle
): Promise<DomTranslationItem[]> {
  await new Promise((r) => setTimeout(r, 220));
  return items.map((item) => {
    const exact = DEMO_DOM_MAP[item.text.trim()];
    if (exact) {
      return { id: item.id, translatedText: exact[style] ?? exact['zh-TW'] };
    }
    return {
      id: item.id,
      translatedText: `[體驗模式] ${item.text}`,
    };
  });
}

// ============================================================================
// Live Cloud Multimodal Vision + DOM Translators
// ============================================================================

function getGeminiThinkingConfig(model: string): Record<string, unknown> | undefined {
  const m = model.toLowerCase();
  if (m.includes('flash-lite') || m.includes('helium')) {
    return { thinkingLevel: 'MINIMAL' };
  }
  if (m.includes('gemini-3') || m.includes('gemini-4')) {
    // 3.6/3.8 Flash reject MINIMAL and default to slow MEDIUM; LOW cuts latency ~2.5x while keeping crisp box_2d
    return { thinkingLevel: 'LOW' };
  }
  return undefined;
}

async function postWithIncognitoFallback(
  transport: PlatformTransport,
  url: string,
  headers: Record<string, string>,
  body: Record<string, unknown>,
  incognitoMode: boolean,
  timeoutMs: number
) {
  let payload: Record<string, unknown> = incognitoMode ? { ...body, store: false } : { ...body };
  let resp = await transport.httpRequest({
    url,
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    timeoutMs,
  });

  // Gracefully retry if an older/custom endpoint rejects optional `store`, `thinkingConfig`, or `propertyOrdering`
  if (!resp.ok && resp.status === 400) {
    const errText = resp.text || resp.error || '';
    let changed = false;
    const nextPayload: Record<string, unknown> = { ...payload };

    if ('store' in nextPayload && /\bstore\b/i.test(errText)) {
      delete nextPayload.store;
      changed = true;
    }
    if (
      nextPayload.generationConfig &&
      typeof nextPayload.generationConfig === 'object' &&
      /thinking|propertyOrdering/i.test(errText)
    ) {
      const gc = { ...(nextPayload.generationConfig as Record<string, unknown>) };
      if ('thinkingConfig' in gc) {
        delete gc.thinkingConfig;
        changed = true;
      }
      if ('responseSchema' in gc && /propertyOrdering/i.test(errText)) {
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
        method: 'POST',
        headers,
        body: JSON.stringify(nextPayload),
        timeoutMs,
      });
    }
  }
  return resp;
}

async function callGeminiVision(
  payload: ImageTranslationPayload,
  settings: MangaLensSettings,
  transport: PlatformTransport
): Promise<VisionTranslationResult> {
  const started = performance.now();
  const model = settings.model.trim() || PROVIDER_DEFAULTS.gemini.defaultModel;
  const apiKey = settings.apiKey.trim();
  if (!apiKey) {
    throw new Error('請先在 MangaLens 設定中填入 Google Gemini API Key。');
  }

  const url = `${PROVIDER_DEFAULTS.gemini.baseUrl}/models/${encodeURIComponent(model)}:generateContent`;
  const thinkingConfig = getGeminiThinkingConfig(model);
  const generationConfig: Record<string, unknown> = {
    responseMimeType: 'application/json',
    responseSchema: GEMINI_VISION_SCHEMA,
  };
  if (thinkingConfig) {
    generationConfig.thinkingConfig = thinkingConfig;
  }

  const body = {
    systemInstruction: {
      parts: [{ text: buildVisionSystemPrompt(settings.style, settings.translateSfx) }],
    },
    contents: [
      {
        role: 'user',
        parts: [
          { text: buildVisionUserPrompt(settings.translateSfx) },
          {
            inlineData: {
              mimeType: payload.mimeType,
              data: payload.base64Data,
            },
          },
        ],
      },
    ],
    generationConfig,
  };

  const resp = await postWithIncognitoFallback(
    transport,
    url,
    {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body,
    settings.incognitoMode,
    45000
  );

  if (!resp.ok) {
    let detail = resp.error || resp.text.slice(0, 220);
    try {
      const errJson = JSON.parse(resp.text);
      detail = errJson?.error?.message || detail;
    } catch {
      // keep raw text
    }
    throw new Error(`Gemini API 錯誤 (${resp.status})：${detail}`);
  }

  const data = JSON.parse(resp.text);
  const rawContent: string =
    data?.candidates?.[0]?.content?.parts
      ?.map((p: any) => p?.text ?? '')
      .join('') ?? '';

  if (!rawContent) {
    const reason = data?.candidates?.[0]?.finishReason || 'EMPTY_RESPONSE';
    throw new Error(`Gemini 未回傳翻譯內容 (${reason})`);
  }

  const parsed = parseVisionResponse(rawContent, settings.translateSfx);
  return {
    detectedLanguage: parsed.detectedLanguage,
    regions: parsed.regions,
    provider: 'gemini',
    model,
    elapsedMs: Math.round(performance.now() - started),
  };
}

async function callOpenAiCompatibleVision(
  payload: ImageTranslationPayload,
  settings: MangaLensSettings,
  transport: PlatformTransport
): Promise<VisionTranslationResult> {
  const started = performance.now();
  const isCustom = settings.provider === 'openai-compatible';
  const baseUrl = (
    isCustom ? settings.customBaseUrl : PROVIDER_DEFAULTS.openai.baseUrl
  )
    .trim()
    .replace(/\/+$/, '');
  const model =
    settings.model.trim() ||
    (isCustom ? PROVIDER_DEFAULTS['openai-compatible'].defaultModel : PROVIDER_DEFAULTS.openai.defaultModel);
  const apiKey = settings.apiKey.trim();

  if (!baseUrl) {
    throw new Error('請先設定 OpenAI 相容端點的 Base URL。');
  }
  if (!apiKey && !isCustom) {
    throw new Error('請先在 MangaLens 設定中填入 OpenAI API Key。');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const body = {
    model,
    temperature: 0.15,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: buildVisionSystemPrompt(settings.style, settings.translateSfx),
      },
      {
        role: 'user',
        content: [
          { type: 'text', text: buildVisionUserPrompt(settings.translateSfx) },
          {
            type: 'image_url',
            image_url: {
              url: `data:${payload.mimeType};base64,${payload.base64Data}`,
              detail: 'high',
            },
          },
        ],
      },
    ],
  };

  const resp = await postWithIncognitoFallback(
    transport,
    `${baseUrl}/chat/completions`,
    headers,
    body,
    settings.incognitoMode && !isCustom,
    50000
  );

  if (!resp.ok) {
    let detail = resp.error || resp.text.slice(0, 220);
    try {
      const errJson = JSON.parse(resp.text);
      detail = errJson?.error?.message || detail;
    } catch {
      // keep raw
    }
    throw new Error(`API 錯誤 (${resp.status})：${detail}`);
  }

  const data = JSON.parse(resp.text);
  const rawContent: string = data?.choices?.[0]?.message?.content ?? '';
  if (!rawContent) {
    throw new Error('模型未回傳有效的 JSON 翻譯結果。');
  }

  const parsed = parseVisionResponse(rawContent, settings.translateSfx);
  return {
    detectedLanguage: parsed.detectedLanguage,
    regions: parsed.regions,
    provider: settings.provider,
    model,
    elapsedMs: Math.round(performance.now() - started),
  };
}

export async function translateImageWithProvider(
  payload: ImageTranslationPayload,
  settings: MangaLensSettings,
  transport: PlatformTransport
): Promise<VisionTranslationResult> {
  if (settings.provider === 'demo') {
    return runDemoVision(payload, settings);
  }
  if (settings.provider === 'gemini') {
    return callGeminiVision(payload, settings, transport);
  }
  return callOpenAiCompatibleVision(payload, settings, transport);
}

export async function translateDomBatchWithProvider(
  items: DomTextItem[],
  settings: MangaLensSettings,
  transport: PlatformTransport
): Promise<DomTranslationItem[]> {
  if (items.length === 0) return [];
  if (settings.provider === 'demo') {
    return runDemoDom(items, settings.style);
  }

  const systemPrompt = buildDomTranslationSystemPrompt(settings.style);
  const userContent = JSON.stringify(items);

  if (settings.provider === 'gemini') {
    const model = settings.model.trim() || PROVIDER_DEFAULTS.gemini.defaultModel;
    const apiKey = settings.apiKey.trim();
    if (!apiKey) throw new Error('請先設定 Gemini API Key。');

    const url = `${PROVIDER_DEFAULTS.gemini.baseUrl}/models/${encodeURIComponent(model)}:generateContent`;
    const resp = await postWithIncognitoFallback(
      transport,
      url,
      {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userContent }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: GEMINI_DOM_SCHEMA,
        },
      },
      settings.incognitoMode,
      30000
    );

    if (!resp.ok) {
      throw new Error(`Gemini 文字翻譯錯誤 (${resp.status})：${resp.text.slice(0, 180)}`);
    }
    const data = JSON.parse(resp.text);
    const raw = data?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text ?? '').join('') ?? '';
    const parsed = safeJsonParse(raw);
    return Array.isArray(parsed?.items) ? parsed.items : [];
  }

  // OpenAI / OpenAI-compatible
  const isCustom = settings.provider === 'openai-compatible';
  const baseUrl = (isCustom ? settings.customBaseUrl : PROVIDER_DEFAULTS.openai.baseUrl)
    .trim()
    .replace(/\/+$/, '');
  const model =
    settings.model.trim() ||
    (isCustom ? PROVIDER_DEFAULTS['openai-compatible'].defaultModel : PROVIDER_DEFAULTS.openai.defaultModel);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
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
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
    },
    settings.incognitoMode && !isCustom,
    30000
  );

  if (!resp.ok) {
    throw new Error(`文字翻譯錯誤 (${resp.status})：${resp.text.slice(0, 180)}`);
  }
  const data = JSON.parse(resp.text);
  const raw = data?.choices?.[0]?.message?.content ?? '';
  const parsed = safeJsonParse(raw);
  return Array.isArray(parsed?.items) ? parsed.items : [];
}

export async function testProviderConnection(
  settings: MangaLensSettings,
  transport: PlatformTransport
): Promise<{ ok: boolean; message: string }> {
  try {
    const result = await translateDomBatchWithProvider(
      [{ id: 'ping', text: 'Hello, MangaLens is ready!' }],
      settings,
      transport
    );
    const sample = result[0]?.translatedText || '連線成功';
    return { ok: true, message: `連線成功！測試譯文：「${sample}」` };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}
