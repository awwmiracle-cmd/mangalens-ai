import { contrastRatio, parseHexRgb, type CleanedRegionInfo } from './inpainting';
import type {
  FontStyle,
  MangaLensSettings,
  TextOrientation,
  TextRegion,
} from './types';

// Vertical CJK presentation forms for authentic Taiwanese manga vertical typesetting
const VERTICAL_CHAR_MAP: Record<string, string> = {
  '「': '﹁',
  '」': '﹂',
  '『': '﹃',
  '』': '﹄',
  '（': '︵',
  '）': '︶',
  '(': '︵',
  ')': '︶',
  '【': '︻',
  '】': '︼',
  '《': '︽',
  '》': '︾',
  '〈': '︿',
  '〉': '﹀',
  '—': '︱',
  '─': '︱',
  '～': '︴',
  '~': '︴',
  '…': '⋮',
};

// Characters that should sit in the upper-right quadrant of a vertical cell (Traditional Chinese norm)
const VERTICAL_QUADRANT_PUNCT = new Set(['，', '。', '、']);

// Kinsoku Shori: characters prohibited from starting a new line/column
const NO_LINE_START = new Set([
  '，', '。', '、', '！', '？', '!', '?', '：', '；', '」', '』', '）', ')', '】', '》', '〉', '…', '—', '～',
  '﹂', '﹄', '︶', '︼', '︾', '﹀', '⋮', '︱', '︴', '！？', '！！', '？？', '!?', '!!', '??',
]);

// Characters prohibited from ending a line/column orphaned
const NO_LINE_END = new Set(['「', '『', '（', '(', '【', '《', '〈', '﹁', '﹃', '︵', '︻', '︽', '︿']);

export interface VerticalToken {
  text: string;
  /** Render short paired punctuation/digits horizontally in a single vertical cell (縱中橫) */
  tateChuYoko: boolean;
  /** Place in upper-right quadrant (comma/period in vertical TC) */
  quadrantPunct: boolean;
  /** Rotate 90deg clockwise (ASCII Latin segments in vertical flow) */
  rotate90: boolean;
}

/**
 * Tokenizes Traditional Chinese text into vertical manga typesetting cells,
 * applying Unicode vertical punctuation conversion and Tate-chu-yoko (縱中橫) for `！？`, `！！`, `23`, etc.
 */
export function tokenizeVerticalText(rawText: string): VerticalToken[] {
  // Normalize double-dot ellipsis & clean whitespace
  const text = rawText.replace(/\.\.\./g, '…').replace(/\r\n/g, '\n').trim();
  const chars = Array.from(text);
  const tokens: VerticalToken[] = [];

  let i = 0;
  while (i < chars.length) {
    const ch = chars[i];
    const next = chars[i + 1];

    if (ch === '\n') {
      tokens.push({ text: '\n', tateChuYoko: false, quadrantPunct: false, rotate90: false });
      i++;
      continue;
    }

    // Merge "……" as two clean vertical dots tokens (⋮)
    if (ch === '…') {
      tokens.push({ text: '⋮', tateChuYoko: false, quadrantPunct: false, rotate90: false });
      i++;
      continue;
    }

    // Tate-chu-yoko for iconic manga exclamation combos: ！？, ！！, ？？, ?!, !!
    if (
      (ch === '！' || ch === '？' || ch === '!' || ch === '?') &&
      (next === '！' || next === '？' || next === '!' || next === '?')
    ) {
      const pair =
        (ch === '!' ? '！' : ch === '?' ? '？' : ch) +
        (next === '!' ? '！' : next === '?' ? '？' : next);
      tokens.push({ text: pair, tateChuYoko: true, quadrantPunct: false, rotate90: false });
      i += 2;
      continue;
    }

    // Tate-chu-yoko for 2-digit numbers (e.g. "42", "09")
    if (/[0-9]/.test(ch) && next && /[0-9]/.test(next) && !/[0-9]/.test(chars[i + 2] ?? '')) {
      tokens.push({ text: ch + next, tateChuYoko: true, quadrantPunct: false, rotate90: false });
      i += 2;
      continue;
    }

    // Ignore redundant spaces between CJK characters in vertical mode
    if (ch === ' ') {
      i++;
      continue;
    }

    const mapped = VERTICAL_CHAR_MAP[ch] ?? ch;
    const isAsciiWord = /^[A-Za-z0-9\-:]$/.test(mapped);
    tokens.push({
      text: mapped,
      tateChuYoko: false,
      quadrantPunct: VERTICAL_QUADRANT_PUNCT.has(mapped),
      rotate90: isAsciiWord,
    });
    i++;
  }

  return tokens;
}

/**
 * Splits vertical tokens into balanced right-to-left columns while enforcing CJK Kinsoku Shori rules.
 */
export function layoutVerticalColumns(
  tokens: VerticalToken[],
  maxTokensPerCol: number
): VerticalToken[][] {
  const limit = Math.max(2, maxTokensPerCol);
  const paragraphs: VerticalToken[][] = [[]];

  for (const tok of tokens) {
    if (tok.text === '\n') {
      if (paragraphs[paragraphs.length - 1].length > 0) paragraphs.push([]);
    } else {
      paragraphs[paragraphs.length - 1].push(tok);
    }
  }

  const columns: VerticalToken[][] = [];

  for (const para of paragraphs) {
    if (para.length === 0) continue;

    // Balance column targets so the final column doesn't have 1 awkward dangling character
    const numCols = Math.max(1, Math.ceil(para.length / limit));
    const balancedTarget = Math.min(limit, Math.ceil(para.length / numCols));

    let current: VerticalToken[] = [];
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
        // Kinsoku: don't break if next token cannot start a new column (pull it in if within limit+1)
        if (NO_LINE_START.has(nextTok.text) && current.length <= limit) {
          continue;
        }
        // Kinsoku: don't leave opening bracket dangling at the bottom of a column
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

/**
 * Wraps Traditional Chinese / mixed text into balanced horizontal lines with Kinsoku Shori.
 */
export function layoutHorizontalLines(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  maxWidth: number
): string[] {
  const paragraphs = rawText.replace(/\r\n/g, '\n').split('\n');
  const allLines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;

    // Split into CJK characters & Latin words so English words don't break mid-word
    const units = trimmed.match(/[A-Za-z0-9'’-]+|\s+|./gu) ?? [trimmed];
    const totalWidth = ctx.measureText(trimmed).width;
    const estLines = Math.max(1, Math.ceil(totalWidth / Math.max(12, maxWidth)));
    // Balanced target width produces attractive diamond/oval speech-bubble silhouettes!
    const targetWidth =
      estLines > 1 ? Math.min(maxWidth, (totalWidth / estLines) * 1.14) : maxWidth;

    let currentLine = '';
    for (let i = 0; i < units.length; i++) {
      const unit = units[i];
      if (!currentLine && /^\s+$/.test(unit)) continue;

      const candidate = currentLine + unit;
      const candWidth = ctx.measureText(candidate).width;

      if (candWidth <= targetWidth || !currentLine) {
        currentLine = candidate;
      } else if (NO_LINE_START.has(unit.trim()) && candWidth <= maxWidth * 1.08) {
        // Kinsoku: keep closing punctuation attached to the current line
        currentLine = candidate;
      } else {
        // If current line ends with an opening bracket, move it to next line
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

export function resolveFontFamily(fontStyle: FontStyle): string {
  switch (fontStyle) {
    case 'serif_narration':
      return '"Noto Serif CJK TC", "Noto Serif TC", "Songti TC", "PMingLiU", "Times New Roman", serif';
    case 'handwritten':
      return '"BiauKai", "DFKai-SB", "Kaiti TC", "Noto Serif CJK TC", "PingFang TC", cursive, serif';
    case 'bold_shout':
      return '"Noto Sans CJK TC", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", "Heiti TC", sans-serif';
    case 'sans_clean':
      return '"Noto Sans CJK TC", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
    case 'manga_dialogue':
    default:
      return '"Noto Sans CJK TC", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", "Heiti TC", sans-serif';
  }
}

export function resolveFontWeight(region: TextRegion): number {
  if (region.fontWeight === 'black' || region.fontStyle === 'bold_shout' || region.regionType === 'sfx') {
    return 900;
  }
  if (region.fontWeight === 'bold') return 700;
  return region.fontStyle === 'serif_narration' ? 600 : 500;
}

export function resolveOrientation(
  region: TextRegion,
  settings: MangaLensSettings
): TextOrientation {
  if (settings.orientationPref === 'horizontal') return 'horizontal';
  if (settings.orientationPref === 'vertical') {
    if (region.regionType === 'speech_bubble' || region.regionType === 'narration_box') {
      return 'vertical';
    }
  }
  return region.orientation;
}

function resolveColors(
  region: TextRegion,
  cleaned: CleanedRegionInfo
): { fillStyle: string; strokeStyle: string | null; strokeWidthRatio: number } {
  let textRgb = parseHexRgb(region.textColor) ?? [17, 17, 17];
  let fillStyle = region.textColor;

  // Ensure high legibility against the actual cleaned background
  const ratio = contrastRatio(textRgb, cleaned.bgRgb);
  if (!cleaned.isComplex && ratio < 3.4) {
    // Flip to high-contrast ink if AI textColor clashed with actual background
    if (cleaned.bgLuminance > 0.45) {
      fillStyle = '#111114';
      textRgb = [17, 17, 20];
    } else {
      fillStyle = '#fafafa';
      textRgb = [250, 250, 250];
    }
  }

  let strokeStyle: string | null = region.outlineColor ?? null;
  let strokeWidthRatio = 0.16;

  if (region.regionType === 'sfx') {
    strokeStyle = strokeStyle ?? (cleaned.bgLuminance > 0.45 ? '#ffffff' : '#111111');
    strokeWidthRatio = 0.22;
  } else if (cleaned.isComplex && !strokeStyle) {
    // Over artwork without solid bubble, add clean contrast halo for effortless reading
    const textLum = (0.2126 * textRgb[0] + 0.7152 * textRgb[1] + 0.0722 * textRgb[2]) / 255;
    strokeStyle = textLum > 0.5 ? 'rgba(12, 12, 18, 0.92)' : 'rgba(255, 255, 255, 0.94)';
    strokeWidthRatio = 0.18;
  }

  return { fillStyle, strokeStyle, strokeWidthRatio };
}

/**
 * Renders professionally typeset Traditional Chinese into a cleaned image region,
 * automatically solving optimal font size, vertical/horizontal flow, Kinsoku line-breaks,
 * Tate-chu-yoko punctuation, oval bubble balance, contrast strokes, and rotation.
 */
export function renderTypesetRegion(
  ctx: CanvasRenderingContext2D,
  region: TextRegion,
  cleaned: CleanedRegionInfo,
  settings: MangaLensSettings
): void {
  const { rect } = cleaned;
  const text = region.translatedText.trim();
  if (!text) return;

  const orientation = resolveOrientation(region, settings);
  const fontFamily = resolveFontFamily(region.fontStyle);
  const fontWeight = resolveFontWeight(region);
  const { fillStyle, strokeStyle, strokeWidthRatio } = resolveColors(region, cleaned);

  // Inner safe area padding: inscribed oval margins for speech bubbles so glyphs never touch curved outlines!
  const padXRatio =
    region.regionType === 'speech_bubble'
      ? 0.155
      : region.regionType === 'narration_box'
        ? 0.085
        : 0.03;
  const padYRatio =
    region.regionType === 'speech_bubble'
      ? 0.145
      : region.regionType === 'narration_box'
        ? 0.085
        : 0.04;

  const innerW = Math.max(16, rect.w * (1 - padXRatio * 2));
  const innerH = Math.max(16, rect.h * (1 - padYRatio * 2));
  const centerX = rect.x + rect.w / 2;
  const centerY = rect.y + rect.h / 2;

  ctx.save();
  ctx.translate(centerX, centerY);
  if (region.angle && Math.abs(region.angle) > 0.5) {
    ctx.rotate((region.angle * Math.PI) / 180);
  }

  if (orientation === 'vertical') {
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
      isShout: region.fontStyle === 'bold_shout' || region.regionType === 'sfx',
      preferSingleLine: false,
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
      alignment: region.alignment ?? 'center',
      isShout: region.fontStyle === 'bold_shout' || region.regionType === 'sfx',
      preferSingleLine: region.regionType === 'sfx' && Array.from(text).length <= 8,
    });
  }

  ctx.restore();
}

interface DrawTextParams {
  text: string;
  innerW: number;
  innerH: number;
  fontFamily: string;
  fontWeight: number;
  fillStyle: string;
  strokeStyle: string | null;
  strokeWidthRatio: number;
  fontScale: number;
  alignment?: 'center' | 'start' | 'end';
  isShout: boolean;
  preferSingleLine: boolean;
}

function drawVerticalTextBlock(ctx: CanvasRenderingContext2D, p: DrawTextParams): void {
  const tokens = tokenizeVerticalText(p.text);
  if (tokens.length === 0) return;

  const minFont = Math.max(11, Math.min(p.innerW, p.innerH) * 0.08);
  const maxFont = Math.min(
    Math.max(minFont + 4, Math.min(p.innerW * 0.42, p.innerH * 0.28)),
    p.isShout ? 46 : 36
  );

  const charStepRatio = 1.08;
  const colStepRatio = 1.28;

  // Binary search for the largest font size whose vertical columns fit cleanly inside (innerW, innerH)
  let lo = minFont;
  let hi = maxFont;
  let bestSize = minFont;
  let bestCols: VerticalToken[][] = [tokens];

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

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.fillStyle = p.fillStyle;
  if (p.strokeStyle) {
    ctx.strokeStyle = p.strokeStyle;
    ctx.lineWidth = Math.max(2, finalSize * p.strokeWidthRatio);
  }

  // Right-to-left column order (traditional Japanese/Taiwanese vertical manga reading order!)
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

function drawHorizontalTextBlock(ctx: CanvasRenderingContext2D, p: DrawTextParams): void {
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
    const totalH = lines.length * mid * lineHeightRatio;

    if (maxLineW <= p.innerW && totalH <= p.innerH) {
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
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.fillStyle = p.fillStyle;
  if (p.strokeStyle) {
    ctx.strokeStyle = p.strokeStyle;
    ctx.lineWidth = Math.max(2.5, finalSize * p.strokeWidthRatio);
  }

  let anchorX = 0;
  if (p.alignment === 'start') {
    ctx.textAlign = 'left';
    anchorX = -p.innerW / 2;
  } else if (p.alignment === 'end') {
    ctx.textAlign = 'right';
    anchorX = p.innerW / 2;
  } else {
    ctx.textAlign = 'center';
    anchorX = 0;
  }

  const startY = -totalH / 2 + lineH / 2;
  for (let i = 0; i < bestLines.length; i++) {
    const line = bestLines[i];
    const y = startY + i * lineH;
    // Gently condense width if user fontScale nudged a line slightly wider than innerW
    const maxW = p.innerW * 1.02;
    if (p.strokeStyle) ctx.strokeText(line, anchorX, y, maxW);
    ctx.fillText(line, anchorX, y, maxW);
  }
}
