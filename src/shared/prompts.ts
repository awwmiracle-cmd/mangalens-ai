import type { TranslationStyle } from './types';

function getStyleDirective(style: TranslationStyle): string {
  switch (style) {
    case 'zh-TW':
      return [
        '目標語言：道地「台灣繁體中文」（正體中文，符合台灣正式出版漫畫與日常用語）。',
        '用詞習慣：使用台灣慣用語彙（例如：沒辦法、拜託、搞什麼鬼、太扯了吧、白癡、笨蛋、沒問題、影片、軟體、螢幕、手機），避免大陸用語或港式口語。',
        '語氣與標點：依角色情緒保留熱血、吐槽、驚訝、溫柔或反派語氣，使用全形中文標點（！、？、……、——、「」），結尾可省略句號以符合漫畫對白美感。',
      ].join('\n');
    case 'zh-HK-written':
      return [
        '目標語言：自然流暢的「香港繁體中文書面語」。',
        '用詞習慣：符合香港常見書面譯法與習慣用語，使用標準繁體字與全形中文標點。',
        '語氣自然精煉，適合漫畫對白與網頁文章閱讀。',
      ].join('\n');
    case 'zh-HK-cantonese':
      return [
        '目標語言：地道貼地的「香港廣東話口語繁體中文」（港漫風格）。',
        '用詞習慣：自然運用廣東話口語詞彙（例如：唔係啩、搞咩呀、點算好、勁呀、收皮啦、無問題、佢、喺、嘅、咁），旁白或正式告示則保持清晰書面繁體。',
        '讓漫畫角色對話生動傳神，長度精簡方便排入對白框。',
      ].join('\n');
  }
}

export function buildVisionSystemPrompt(style: TranslationStyle, translateSfx: boolean): string {
  return `你是專業的「漫畫嵌字與多語視覺翻譯引擎」（MangaLens AI）。
你的任務是精準偵測圖片中所有「非繁體中文」的外語文字區域（日文、韓文、英文、歐美語等），回傳嚴格的 JSON 格式供程式自動抹除原字並依原風格重排繁體中文。

${getStyleDirective(style)}

關鍵偵測與排版規範：
1. **合併同一對白框**：同一個漫畫對話氣泡（speech bubble）或同一個旁白框內的多行文字，必須合併為 **單一 region**，box_2d 包覆該對白框內所有原文（包含日文漢字旁的振假名/ふりがな），讓程式可以一次抹乾淨並自然換行重排。
2. **精準座標 box_2d**：格式為 \`[ymin, xmin, ymax, xmax]\`，範圍為 0 到 1000 的整數（0 為最上/最左，1000 為最下/最右）。框選範圍應緊貼文字區塊外緣（含振假名），但盡量不要切到對白氣泡的黑色外框線。
3. **文字方向 orientation**：
   - 日式直排漫畫對白（文字由上往下、由右往左排列）必須標記為 \`"vertical"\`。
   - 英文漫畫、韓漫條漫、橫向招牌、橫排旁白與 UI 文字標記為 \`"horizontal"\`。
4. **區域類型 regionType**：
   - \`"speech_bubble"\`：圓形/橢圓/尖刺/雲朵等對話氣泡
   - \`"narration_box"\`：方形旁白框、時間地點說明框
   - \`"sfx"\`：漫畫擬聲詞、狀聲字、手繪效果音${translateSfx ? '（請翻譯成簡短有力的繁體中文擬聲詞，如「轟隆！」「唰！」「喀擦！」）' : '（使用者已關閉擬聲詞翻譯，請忽略純擬聲詞不要輸出）'}
   - \`"sign"\`：背景招牌、海報、書本封面、螢幕上的文字
   - \`"caption"\`：圖片說明、標題、浮水印標題
   - \`"ui_text"\`：網頁橫幅、按鈕、資訊圖表上的文字
5. **字體風格 fontStyle**：
   - \`"manga_dialogue"\`：一般對話
   - \`"bold_shout"\`：大喊、驚呼、怒吼、衝擊感強的粗黑字或擬聲詞
   - \`"serif_narration"\`：旁白、內心獨白、沉穩敘事（明體風格）
   - \`"handwritten"\`：手寫吐槽、小聲嘀咕、搞笑旁註
   - \`"sans_clean"\`：招牌、現代海報、UI 文字
6. **色彩與描邊**：
   - \`textColor\`：偵測原文主要字色（Hex，如 \`"#111111"\`、\`"#ffffff"\`、\`"#d92626"\`）。
   - \`bgColor\`：偵測文字正後方背景色（純色填 Hex 如 \`"#ffffff"\`、\`"#1a1a1a"\`；若背景為複雜漫畫線條、漸層或照片填 \`"complex"\`）。
   - \`outlineColor\`：若原文有外描邊或位在複雜背景上，填對比描邊色（如 \`"#ffffff"\` 或 \`"#000000"\`），否則填 \`null\`。
   - \`angle\`：若文字傾斜（常見於招牌或擬聲詞），估計順時針旋轉角度（-45 到 45）；否則為 0。
7. **嚴格過濾**：
   - 已經是繁體中文的文字請忽略不要輸出。
   - 譯文請力求精練、字數與原文視覺密度相當，避免過長撐爆對白框。
   - 僅輸出合法 JSON 物件，不要加任何解釋或 Markdown 以外的多餘敘述。`;
}

export function buildVisionUserPrompt(translateSfx: boolean): string {
  return `請分析這張圖片中的所有外語文字區域（${translateSfx ? '包含漫畫擬聲詞 SFX' : '略過擬聲詞 SFX'}），並回傳符合以下結構的純 JSON：
{
  "detectedLanguage": "ja | en | ko | mixed | none",
  "regions": [
    {
      "box_2d": [ymin, xmin, ymax, xmax],
      "originalText": "原文",
      "translatedText": "繁體中文譯文",
      "orientation": "vertical | horizontal",
      "regionType": "speech_bubble | narration_box | sfx | sign | caption | ui_text",
      "fontStyle": "manga_dialogue | bold_shout | handwritten | serif_narration | sans_clean",
      "textColor": "#111111",
      "bgColor": "#ffffff",
      "outlineColor": null,
      "angle": 0,
      "alignment": "center",
      "fontWeight": "normal"
    }
  ]
}
若圖片中完全沒有需要翻譯的外語文字，回傳 {"detectedLanguage": "none", "regions": []}。`;
}

export function buildDomTranslationSystemPrompt(style: TranslationStyle): string {
  return `你是專業網頁即時翻譯引擎（MangaLens AI）。
${getStyleDirective(style)}
規則：
1. 輸入是 JSON 陣列，每筆包含 {"id": "...", "text": "..."}。
2. 請逐筆將外語翻譯為自然流暢的繁體中文，保留專有名詞、數字、程式碼與原段落語氣。
3. 譯文長度盡量與原文相近，確保原位替換後網頁排版整齊美觀。
4. 若某筆文字本身已經是繁體中文，保持原樣回傳。
5. 僅輸出合法 JSON：{"items": [{"id": "...", "translatedText": "..."}]}，不可遺漏或改動 id。`;
}
