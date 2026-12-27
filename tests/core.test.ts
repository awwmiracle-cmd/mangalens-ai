import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { detectNeedsTranslation } from '../src/shared/dom-translator';
import {
  computeVerticalTiles,
  mapTileRegionToFullImage,
  mergeTiledRegions,
} from '../src/shared/image-capture';
import {
  computeBoxIoU,
  normalizeBox2d,
  parseVisionResponse,
  translateImageWithProvider,
} from '../src/shared/providers';
import { TranslationCache } from '../src/shared/cache';
import { trySnapAndEraseClosedBubble } from '../src/shared/inpainting';
import { computeRenderedBoxFromMetrics } from '../src/shared/overlay-manager';
import { layoutVerticalColumns, tokenizeVerticalText } from '../src/shared/typesetter';
import { mergeSettings } from '../src/shared/transport';
import type { HttpProxyRequest, PlatformTransport, TextRegion } from '../src/shared/types';

describe('Vision JSON parsing & bounding box normalization', () => {
  it('parses fenced JSON, normalizes 0..1 float boxes, and respects translateSfx flag', () => {
    const raw = `\`\`\`json
    {
      "detectedLanguage": "ja",
      "regions": [
        {
          "box_2d": [0.1, 0.2, 0.4, 0.5],
          "originalText": "待て！",
          "translatedText": "等等！",
          "orientation": "vertical",
          "regionType": "speech_bubble",
          "fontStyle": "bold_shout",
          "textColor": "#111",
          "bgColor": "#fff"
        },
        {
          "box_2d": [600, 100, 750, 450],
          "originalText": "ドォン！",
          "translatedText": "轟！",
          "orientation": "horizontal",
          "regionType": "sfx",
          "fontStyle": "bold_shout",
          "textColor": "#dc2626",
          "bgColor": "complex",
          "angle": -12
        }
      ]
    }
    \`\`\``;

    const withSfx = parseVisionResponse(raw, true);
    assert.equal(withSfx.regions.length, 2);
    assert.deepEqual(withSfx.regions[0].box_2d, [100, 200, 400, 500]);
    assert.equal(withSfx.regions[0].textColor, '#111111');
    assert.equal(withSfx.regions[0].bgColor, '#ffffff');
    assert.equal(withSfx.regions[1].angle, -12);

    const noSfx = parseVisionResponse(raw, false);
    assert.equal(noSfx.regions.length, 1);
    assert.equal(noSfx.regions[0].translatedText, '等等！');
  });

  it('repairs trailing commas and rejects degenerate boxes', () => {
    assert.equal(normalizeBox2d([100, 100, 102, 102]), null);
    assert.deepEqual(normalizeBox2d([400, 500, 100, 200]), [100, 200, 400, 500]);

    const messy = '{"regions": [{"box_2d": [50, 50, 300, 300], "originalText": "Hi", "translatedText": "嗨", "orientation": "horizontal", "regionType": "speech_bubble", "fontStyle": "manga_dialogue", "textColor": "#000000", "bgColor": "#ffffff",},]}';
    const parsed = parseVisionResponse(messy, true);
    assert.equal(parsed.regions.length, 1);
    assert.equal(parsed.regions[0].translatedText, '嗨');
  });
});

describe('Tall Webtoon vertical tile slicing & merging', () => {
  it('keeps standard manga pages as a single tile and slices tall webtoons with overlap', () => {
    const standard = computeVerticalTiles(820, 1140);
    assert.equal(standard.length, 1);

    const webtoon = computeVerticalTiles(800, 4600);
    assert.ok(webtoon.length >= 3);
    assert.equal(webtoon[0].yStart, 0);
    assert.equal(webtoon[webtoon.length - 1].yEnd, 4600);
    // Adjacent tiles must overlap so bubbles on seams are never cut in half
    assert.ok(webtoon[0].yEnd > webtoon[1].yStart);
  });

  it('maps tile coordinates accurately and deduplicates overlapping seam detections', () => {
    const tile = { yStart: 1000, yEnd: 2000, width: 800, height: 1000 };
    const region: TextRegion = {
      box_2d: [200, 100, 400, 500],
      originalText: '안녕',
      translatedText: '你好',
      orientation: 'horizontal',
      regionType: 'speech_bubble',
      fontStyle: 'manga_dialogue',
      textColor: '#111111',
      bgColor: '#ffffff',
    };
    const mapped = mapTileRegionToFullImage(region, tile, 4000);
    // y: 1000 + 200 = 1200 -> 1200/4000 = 300; y2: 1400/4000 = 350
    assert.deepEqual(mapped.box_2d, [300, 100, 350, 500]);

    const dup: TextRegion = { ...mapped, box_2d: [302, 102, 349, 498], translatedText: '你好呀！' };
    assert.ok(computeBoxIoU(mapped.box_2d, dup.box_2d) > 0.8);
    const merged = mergeTiledRegions([[mapped], [dup]]);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].translatedText, '你好呀！');
  });
});

describe('CJK Vertical Manga Typesetter (Kinsoku & Tate-chu-yoko)', () => {
  it('converts brackets/ellipses and groups ！？ and 2-digit numbers into Tate-chu-yoko tokens', () => {
    const tokens = tokenizeVerticalText('「第42話」真的甦醒了嗎！？');
    assert.equal(tokens[0].text, '﹁');
    const tcy42 = tokens.find((t) => t.text === '42');
    assert.ok(tcy42?.tateChuYoko);
    const tcyBang = tokens.find((t) => t.text === '！？');
    assert.ok(tcyBang?.tateChuYoko);
  });

  it('enforces Kinsoku Shori so no column starts with closing punctuation', () => {
    const tokens = tokenizeVerticalText('等等！別打開那扇門，太危險了！');
    const cols = layoutVerticalColumns(tokens, 5);
    assert.ok(cols.length >= 2);
    for (const col of cols) {
      assert.ok(
        !['，', '。', '！', '？', '、'].includes(col[0].text),
        `Column illegally started with punctuation: ${col[0].text}`
      );
    }
  });
});

describe('DOM Foreign-Language Auto-Detection', () => {
  it('detects Japanese, Korean, and English while skipping Traditional Chinese and pure symbols', () => {
    assert.equal(detectNeedsTranslation('今週のハイライト：迫力の見開きアクション'), true);
    assert.equal(detectNeedsTranslation('잠깐만요! 이거 떨어뜨리셨어요!'), true);
    assert.equal(detectNeedsTranslation('When the underwater seal beneath Tokyo Bay shatters.'), true);
    assert.equal(detectNeedsTranslation('這是一段已經是繁體中文的測試段落，不需要再翻譯。'), false);
    assert.equal(detectNeedsTranslation('2026-12-26 23:45'), false);
    assert.equal(detectNeedsTranslation('https://example.com/chapter-42'), false);
  });
});

describe('Settings migration', () => {
  it('auto-migrates deprecated gemini-2.5-flash to gemini-3.5-flash-lite while keeping custom 3.x models', () => {
    const migrated = mergeSettings({ provider: 'gemini', model: 'gemini-2.5-flash', apiKey: 'test-key' });
    assert.equal(migrated.model, 'gemini-3.5-flash-lite');
    assert.equal(migrated.apiKey, 'test-key');

    const custom = mergeSettings({ provider: 'gemini', model: 'gemini-3.8-flash' });
    assert.equal(custom.model, 'gemini-3.8-flash');
    assert.equal(custom.incognitoMode, true);
  });
});

describe('Incognito Mode privacy guarantees', () => {
  it('sends store:false and x-goog-api-key header on Gemini and retries cleanly if an endpoint rejects store', async () => {
    const calls: HttpProxyRequest[] = [];
    const mockTransport: PlatformTransport = {
      platformName: 'demo-browser',
      async loadSettings() {
        return mergeSettings();
      },
      async saveSettings(p) {
        return mergeSettings(p);
      },
      async fetchImageAsDataUrl() {
        return { ok: false };
      },
      async httpRequest(req) {
        calls.push(req);
        if (calls.length === 1) {
          return {
            ok: false,
            status: 400,
            text: '{"error":{"message":"Invalid JSON payload received. Unknown name \\"store\\""}}',
          };
        }
        return {
          ok: true,
          status: 200,
          text: JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        detectedLanguage: 'ja',
                        regions: [
                          {
                            box_2d: [100, 100, 400, 400],
                            originalText: 'テスト',
                            translatedText: '測試',
                            orientation: 'vertical',
                            regionType: 'speech_bubble',
                            fontStyle: 'manga_dialogue',
                            textColor: '#111111',
                            bgColor: '#ffffff',
                          },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        };
      },
    };

    const settings = mergeSettings({
      provider: 'gemini',
      apiKey: 'secret-key-123',
      incognitoMode: true,
    });

    const result = await translateImageWithProvider(
      { base64Data: 'AAAA', mimeType: 'image/jpeg', width: 200, height: 200 },
      settings,
      mockTransport
    );

    assert.equal(result.regions.length, 1);
    assert.equal(calls.length, 2);
    // API key stays in header, never leaked in URL query string
    assert.equal(calls[0].url.includes('secret-key-123'), false);
    assert.equal(calls[0].headers?.['x-goog-api-key'], 'secret-key-123');
    // First attempt sends store:false, second retries cleanly without store
    assert.equal(JSON.parse(calls[0].body || '{}').store, false);
    assert.equal('store' in JSON.parse(calls[1].body || '{}'), false);
  });

  it('keeps TranslationCache volatile-only in incognito mode', async () => {
    const cache = new TranslationCache();
    cache.setIncognito(true);
    assert.equal(cache.isIncognito(), true);
    await cache.set('k1', {
      regions: [],
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      elapsedMs: 10,
    });
    const hit = await cache.get('k1');
    assert.ok(hit?.fromCache);
    await cache.clear();
    assert.equal(await cache.get('k1'), null);
  });
});

describe('v1.1.0 Speed & Pixel-Locked Alignment', () => {
  it('parses ultra-compact Vision JSON schema (r/b/t/o/d/k/f/c/a) accurately', () => {
    const compact = JSON.stringify({
      r: [
        { b: [100, 200, 420, 520], t: '別開門！', o: '開けるな！', d: 'v', k: 'b', f: 'b', c: '#111111', a: 0 },
        { b: [500, 600, 620, 900], t: '轟隆！', o: 'ゴゴゴ', d: 'h', k: 's', f: 'b', c: '#dc2626', a: -10 },
      ],
    });
    const res = parseVisionResponse(compact, true);
    assert.equal(res.regions.length, 2);
    assert.equal(res.regions[0].regionType, 'speech_bubble');
    assert.equal(res.regions[0].orientation, 'vertical');
    assert.equal(res.regions[0].fontStyle, 'bold_shout');
    assert.equal(res.regions[0].translatedText, '別開門！');
    assert.equal(res.regions[1].regionType, 'sfx');
    assert.equal(res.regions[1].angle, -10);
  });

  it('snaps a shifted/undersized AI box onto the exact drawn speech bubble interior while preserving black border', () => {
    const W = 200;
    const H = 200;
    const data = new Uint8ClampedArray(W * H * 4);
    // Fill outer background with mid-gray screentone (160)
    for (let i = 0; i < W * H; i++) {
      data[i * 4] = 160;
      data[i * 4 + 1] = 160;
      data[i * 4 + 2] = 160;
      data[i * 4 + 3] = 255;
    }

    // Draw a crisp closed oval speech bubble centered at (100, 100), rx=60, ry=70 with 4px black border
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const d = Math.hypot((x - 100) / 60, (y - 100) / 70);
        const o = (y * W + x) * 4;
        if (d <= 0.93) {
          data[o] = 255; data[o + 1] = 255; data[o + 2] = 255;
        } else if (d <= 1.03) {
          data[o] = 15; data[o + 1] = 15; data[o + 2] = 15;
        }
      }
    }
    // Draw dark Japanese text glyph pixels inside the bubble (including near right edge!)
    for (let y = 75; y < 125; y++) {
      for (let x = 115; x < 135; x++) {
        const o = (y * W + x) * 4;
        data[o] = 20; data[o + 1] = 20; data[o + 2] = 20;
      }
    }

    const fakeImageData = { width: W, height: H, data } as unknown as ImageData;
    // Intentionally shifted left & undersized AI box (x: 52..118, y: 55..135) — misses right glyph & off-center!
    const snapped = trySnapAndEraseClosedBubble(
      fakeImageData,
      { x: 52, y: 55, w: 66, h: 80 },
      [255, 255, 255],
      0,
      0
    );

    assert.ok(snapped, 'Expected closed oval bubble to snap cleanly');
    const centerX = snapped!.x + snapped!.w / 2;
    const centerY = snapped!.y + snapped!.h / 2;
    // Center should snap right back onto (100, 100) within 3px!
    assert.ok(Math.abs(centerX - 100) <= 3, `Expected centerX ~100, got ${centerX}`);
    assert.ok(Math.abs(centerY - 100) <= 3, `Expected centerY ~100, got ${centerY}`);

    // Verify off-box interior ink at (125, 100) was completely erased to white
    const erasedIdx = (100 * W + 125) * 4;
    assert.equal(data[erasedIdx], 255);
    // Verify black bubble outline at (159, 100) stayed untouched dark!
    const borderIdx = (100 * W + 159) * 4;
    assert.equal(data[borderIdx], 15);
  });

  it('computes exact rendered box for object-fit: contain and cover with padding/border', () => {
    // Portrait 800x1200 manga inside a 1000x600 mobile landscape box with object-fit: contain
    const contain = computeRenderedBoxFromMetrics({
      rectLeft: 0, rectTop: 0, rectWidth: 1000, rectHeight: 600,
      borderLeft: 0, borderRight: 0, borderTop: 0, borderBottom: 0,
      paddingLeft: 0, paddingRight: 0, paddingTop: 0, paddingBottom: 0,
      naturalW: 800, naturalH: 1200,
      objectFit: 'contain', objectPosition: '50% 50%',
    });
    assert.equal(contain.drawH, 600);
    assert.equal(contain.drawW, 400);
    assert.equal(contain.offsetX, 300);
    assert.equal(contain.offsetY, 0);

    // Cover mode crops height symmetrically
    const cover = computeRenderedBoxFromMetrics({
      rectLeft: 10, rectTop: 20, rectWidth: 420, rectHeight: 420,
      borderLeft: 10, borderRight: 10, borderTop: 10, borderBottom: 10,
      paddingLeft: 0, paddingRight: 0, paddingTop: 0, paddingBottom: 0,
      naturalW: 800, naturalH: 1600,
      objectFit: 'cover', objectPosition: '50% 50%',
    });
    assert.equal(cover.contentLeft, 20);
    assert.equal(cover.contentTop, 30);
    assert.equal(cover.contentW, 400);
    assert.equal(cover.drawW, 400);
    assert.equal(cover.drawH, 800);
    assert.equal(cover.offsetY, -200);
  });
});
