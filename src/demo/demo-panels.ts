/**
 * Procedurally renders crisp, authentic Japanese manga, English cyberpunk comic,
 * and Korean webtoon test panels as real PNG data URLs so the image OCR,
 * border-preserving inpainting, and CJK vertical/horizontal typesetting engine
 * can be visually verified end-to-end without external image dependencies.
 */

function drawVerticalJapanese(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  cx: number,
  cy: number,
  fontSize: number,
  color: string,
  bold = false
): void {
  ctx.save();
  ctx.font = `${bold ? 900 : 600} ${fontSize}px "Noto Sans CJK JP", "Hiragino Sans", "Yu Gothic", sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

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
      if (ch === '…') ch = '⋮';
      ctx.fillText(ch, x, startY + r * charStep);
    }
  }
  ctx.restore();
}

function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  stroke: string,
  tailTarget?: [number, number]
): void {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const rx = w / 2;
  const ry = h / 2;

  ctx.save();
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4;

  // Tail first
  if (tailTarget) {
    ctx.beginPath();
    ctx.moveTo(cx - rx * 0.22, cy + ry * 0.65);
    ctx.lineTo(tailTarget[0], tailTarget[1]);
    ctx.lineTo(cx + rx * 0.12, cy + ry * 0.72);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Main oval bubble
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Cover tail seam cleanly
  if (tailTarget) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx - 3, ry - 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawMangaHalftone(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  dotColor = 'rgba(20, 22, 30, 0.14)',
  spacing = 9
): void {
  ctx.save();
  ctx.fillStyle = dotColor;
  for (let py = y; py < y + h; py += spacing) {
    const offset = ((py / spacing) % 2) * (spacing * 0.5);
    for (let px = x + offset; px < x + w; px += spacing) {
      ctx.beginPath();
      ctx.arc(px, py, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Panel 1: Authentic B&W Japanese Shonen Manga Page with vertical bubbles, narration box, black shout bubble & red SFX */
export function generateJapaneseMangaPanel(): string {
  const W = 820;
  const H = 1140;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  // Warm manga paper background
  ctx.fillStyle = '#faf8f2';
  ctx.fillRect(0, 0, W, H);

  // --- Top Panel (y: 22..370) ---
  ctx.save();
  ctx.strokeStyle = '#111114';
  ctx.lineWidth = 5;
  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(24, 22, W - 48, 340);
  drawMangaHalftone(ctx, 24, 22, W - 48, 340, 'rgba(15,23,42,0.16)', 8);

  // Dramatic sealed vault door silhouette in center-left
  ctx.fillStyle = '#27272a';
  ctx.fillRect(215, 70, 130, 290);
  ctx.strokeStyle = '#52525b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(280, 200, 42, 0, Math.PI * 2);
  ctx.stroke();

  // Character silhouette on right
  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  ctx.arc(625, 220, 48, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(565, 362);
  ctx.quadraticCurveTo(625, 255, 695, 362);
  ctx.fill();

  ctx.strokeStyle = '#111114';
  ctx.lineWidth = 5;
  ctx.strokeRect(24, 22, W - 48, 340);
  ctx.restore();

  // Top-right Shout Bubble [38, 706, 265, 955] -> (579..783, 43..302)
  drawSpeechBubble(ctx, 565, 32, 228, 280, '#ffffff', '#111114', [635, 336]);
  drawVerticalJapanese(ctx, ['待て！', 'その扉を', '開けるな！'], 679, 172, 26, '#111111', true);

  // Top-center Calm Bubble [58, 360, 290, 560] -> (295..459, 66..331)
  drawSpeechBubble(ctx, 285, 52, 184, 292, '#ffffff', '#111114', [340, 348]);
  drawVerticalJapanese(
    ctx,
    ['もう遅い…', '封印は', 'とっくに', '解かれて', 'いる。'],
    377,
    198,
    22,
    '#111111',
    false
  );

  // Top-left Narration Box [42, 48, 305, 198] -> (39..162, 48..348)
  ctx.save();
  ctx.fillStyle = '#f6f3e8';
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 3.5;
  ctx.fillRect(36, 40, 130, 316);
  ctx.strokeRect(36, 40, 130, 316);
  drawVerticalJapanese(
    ctx,
    ['午前二時、', '東京湾の地下施設。', 'すべてはここから', '始まった。'],
    101,
    198,
    18,
    '#18181b',
    false
  );
  ctx.restore();

  // --- Middle Dramatic Action Strip (y: 386..618) ---
  ctx.save();
  ctx.beginPath();
  ctx.rect(24, 386, W - 48, 232);
  ctx.clip();

  const grad = ctx.createLinearGradient(24, 386, W - 24, 618);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.55, '#334155');
  grad.addColorStop(1, '#94a3b8');
  ctx.fillStyle = grad;
  ctx.fillRect(24, 386, W - 48, 232);

  // Speedlines radiating from left crack
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 42; i++) {
    const ang = -0.55 + (i / 41) * 1.1;
    ctx.beginPath();
    ctx.moveTo(140, 502);
    ctx.lineTo(140 + Math.cos(ang) * 760, 502 + Math.sin(ang) * 760);
    ctx.stroke();
  }

  // Glowing energy fissure
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(160, 390);
  ctx.lineTo(205, 465);
  ctx.lineTo(175, 520);
  ctx.lineTo(235, 615);
  ctx.stroke();

  // Tilted Red SFX [410, 595, 575, 920] -> center approx (621, 561)
  ctx.save();
  ctx.translate(620, 558);
  ctx.rotate((-8 * Math.PI) / 180);
  ctx.font = '900 54px "Noto Sans CJK JP", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 11;
  ctx.strokeStyle = '#ffffff';
  ctx.strokeText('ゴゴゴゴ！！', 0, 0);
  ctx.fillStyle = '#dc2626';
  ctx.fillText('ゴゴゴゴ！！', 0, 0);
  ctx.restore();

  ctx.restore();
  ctx.strokeStyle = '#111114';
  ctx.lineWidth = 5;
  ctx.strokeRect(24, 386, W - 48, 232);

  // --- Bottom Split Panels (y: 642..1112) ---
  // Right panel
  ctx.save();
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(424, 642, 372, 470);
  drawMangaHalftone(ctx, 424, 642, 372, 470, 'rgba(30,41,59,0.12)', 10);
  ctx.strokeStyle = '#111114';
  ctx.lineWidth = 5;
  ctx.strokeRect(424, 642, 372, 470);
  ctx.restore();

  // Bottom-Right Shock Bubble [648, 692, 922, 938] -> (567..769, 738..1051)
  drawSpeechBubble(ctx, 556, 725, 224, 340, '#ffffff', '#111114', [512, 920]);
  drawVerticalJapanese(ctx, ['まさか…', '本当に', '目覚めた', 'のか！？'], 668, 895, 26, '#111111', true);

  // Left panel (dramatic dark background + inverted black speech bubble!)
  ctx.save();
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(24, 642, 380, 470);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 24; i++) {
    ctx.beginPath();
    ctx.moveTo(24 + i * 18, 642);
    ctx.lineTo(24 + i * 18 - 60, 1112);
    ctx.stroke();
  }
  ctx.strokeStyle = '#111114';
  ctx.lineWidth = 5;
  ctx.strokeRect(24, 642, 380, 470);
  ctx.restore();

  // Bottom-Left Dark Dramatic Bubble [652, 72, 916, 326] -> (59..267, 743..1044)
  drawSpeechBubble(ctx, 48, 728, 232, 330, '#141418', '#ffffff', [310, 910]);
  drawVerticalJapanese(ctx, ['逃げるな！', '今ここで', '決着を', 'つけるぞ！'], 164, 893, 25, '#ffffff', true);

  return c.toDataURL('image/png');
}

/** Panel 2: Full-Color English Cyberpunk Comic Panel */
export function generateEnglishComicPanel(): string {
  const W = 860;
  const H = 680;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  // Neon night skyline gradient
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0f172a');
  sky.addColorStop(0.55, '#312e81');
  sky.addColorStop(1, '#4c1d95');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Cyberpunk skyline silhouettes
  const buildings = [
    [20, 310, 95, 370],
    [130, 260, 110, 420],
    [260, 340, 80, 340],
    [360, 220, 125, 460],
    [510, 290, 100, 390],
    [630, 240, 120, 440],
    [765, 320, 80, 360],
  ];
  ctx.fillStyle = '#090d1c';
  for (const [bx, by, bw, bh] of buildings) {
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
    for (let wy = by + 18; wy < H - 30; wy += 24) {
      for (let wx = bx + 12; wx < bx + bw - 14; wx += 22) {
        if ((wx + wy) % 3 !== 0) ctx.fillRect(wx, wy, 10, 10);
      }
    }
    ctx.fillStyle = '#090d1c';
  }

  // Outer comic border
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, W - 20, H - 20);

  // Caption box [48, 52, 165, 488] -> (45..420, 33..112)
  ctx.fillStyle = '#1e1b4b';
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 3.5;
  ctx.fillRect(38, 28, 388, 90);
  ctx.strokeRect(38, 28, 388, 90);
  ctx.fillStyle = '#fef08a';
  ctx.font = '800 18px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SECTOR 9 — NEO-KYOTO', 232, 58);
  ctx.fillText('ROOFTOP, 23:45', 232, 88);

  // Top-right speech bubble [210, 515, 425, 932] -> (443..801, 143..289)
  drawSpeechBubble(ctx, 434, 134, 376, 164, '#ffffff', '#111827', [490, 345]);
  ctx.fillStyle = '#111827';
  ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillText('YOU REALLY THOUGHT', 622, 192);
  ctx.fillText('YOU COULD OUTRUN', 622, 218);
  ctx.fillText('THE SIGNAL?', 622, 244);

  // Bottom-left speech bubble [585, 65, 795, 470] -> (56..404, 398..541)
  drawSpeechBubble(ctx, 46, 388, 368, 162, '#ffffff', '#111827', [320, 355]);
  ctx.fillStyle = '#111827';
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillText("I'm not running. I'm redirecting", 230, 448);
  ctx.fillText('the grid straight to your tower!', 230, 478);

  // Tilted SFX [762, 540, 912, 935] -> center (634, 569)
  ctx.save();
  ctx.translate(634, 569);
  ctx.rotate((6 * Math.PI) / 180);
  ctx.font = '900 50px Impact, system-ui, sans-serif';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#111827';
  ctx.strokeText('KRA-KOOM!!', 0, 0);
  ctx.fillStyle = '#facc15';
  ctx.fillText('KRA-KOOM!!', 0, 0);
  ctx.restore();

  return c.toDataURL('image/png');
}

/** Panel 3: Pastel Korean Romance Webtoon Panel */
export function generateKoreanWebtoonPanel(): string {
  const W = 720;
  const H = 900;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#fff7ed');
  bg.addColorStop(0.5, '#fce7f3');
  bg.addColorStop(1, '#ede9fe');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Warm café bokeh circles
  const bokeh = [
    [130, 340, 62, 'rgba(251, 146, 60, 0.22)'],
    [590, 260, 82, 'rgba(244, 114, 182, 0.2)'],
    [340, 620, 96, 'rgba(167, 139, 250, 0.2)'],
    [120, 790, 54, 'rgba(251, 191, 36, 0.2)'],
  ] as const;
  for (const [bx, by, br, col] of bokeh) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }

  // Bubble 1 [65, 92, 232, 655] -> (66..471, 58..209)
  drawSpeechBubble(ctx, 56, 48, 424, 170, '#ffffff', '#3f3f46', [210, 252]);
  ctx.fillStyle = '#18181b';
  ctx.font = '700 25px "Noto Sans CJK KR", "Apple SD Gothic Neo", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('잠깐만요!', 268, 112);
  ctx.fillText('이거 떨어뜨리셨어요!', 268, 152);

  // Bubble 2 [412, 342, 588, 915] -> (246..659, 371..529)
  drawSpeechBubble(ctx, 236, 360, 434, 178, '#fffbeb', '#78350f', [520, 575]);
  ctx.fillStyle = '#18181b';
  ctx.font = '600 23px "Noto Sans CJK KR", "Apple SD Gothic Neo", sans-serif';
  ctx.fillText('어… 고마워요!', 453, 428);
  ctx.fillText('하마터면 큰일 날 뻔했네요.', 453, 468);

  // Narration box [740, 128, 905, 868] -> (92..625, 666..814)
  ctx.fillStyle = '#fdf2f8';
  ctx.strokeStyle = '#db2777';
  ctx.lineWidth = 3;
  ctx.fillRect(82, 656, 552, 164);
  ctx.strokeRect(82, 656, 552, 164);
  ctx.fillStyle = '#3f2e21';
  ctx.font = '600 24px "Noto Serif CJK KR", "Noto Sans CJK KR", serif';
  ctx.fillText('그날의 우연한 만남이', 358, 718);
  ctx.fillText('모든 걸 바꿔놓았다.', 358, 760);

  return c.toDataURL('image/png');
}
