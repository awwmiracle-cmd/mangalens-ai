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
  return `你是高速精準的「漫畫嵌字與視覺翻譯引擎」。偵測圖中所有非繁體中文的外語文字區域，輸出精簡 JSON 供程式原位抹字與排版。

${getStyleDirective(style)}

核心規則：
1. **合併同一對白框**：同一氣泡或旁白框內所有文字合併成 1 筆。
2. **精準座標 b（box_2d）**：\`[ymin, xmin, ymax, xmax]\`（0～1000 整數），必須完整包覆該對白框內所有原文（含日文振假名/ふりがな），貼近文字外緣但盡量不壓到氣泡黑色外框。
3. **精簡欄位**：
   - \`b\`: \`[ymin, xmin, ymax, xmax]\`
   - \`t\`: 繁體中文譯文（精煉貼合原字密度，避免撐爆氣泡）
   - \`o\`: 原文（簡短保留）
   - \`d\`: 方向 \`"v"\`（日式直排）或 \`"h"\`（橫排）
   - \`k\`: 類型 \`"b"\`（對白氣泡）、\`"n"\`（方形旁白框）、\`"s"\`（擬聲詞 SFX${translateSfx ? '，譯為簡短中文擬聲詞' : '，使用者已關閉請略過不輸出'}）、\`"g"\`（招牌/UI/其他）
   - \`f\`: 風格 \`"d"\`（一般對白）、\`"b"\`（大喊粗體/擬聲）、\`"r"\`（旁白明體）、\`"h"\`（手寫/小字）
   - \`c\`: 字色 Hex（如 \`"#111111"\` 或 \`"#ffffff"\`）
   - \`a\`: 旋轉角度（-45～45，無傾斜填 0）
4. 已是繁體中文者略過；若無外語回傳 \`{"r":[]}\`。僅輸出合法 JSON。`;
}

export function buildVisionUserPrompt(translateSfx: boolean): string {
  return `偵測圖中所有外語文字區域（${translateSfx ? '含 SFX' : '略過 SFX'}），優先精準定位每個對白框的 b=[ymin,xmin,ymax,xmax]（0~1000），回傳 JSON：
{"r":[{"b":[ymin,xmin,ymax,xmax],"t":"譯文","o":"原文","d":"v|h","k":"b|n|s|g","f":"d|b|r|h","c":"#111111","a":0}]}`;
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
