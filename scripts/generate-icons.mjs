import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// CRC32 table for valid PNG chunk checksums
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Signed distance to a rounded box centered at (0,0) with half-size (bx, by) and corner radius r
function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

// Signed distance to a triangle
function sdTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const e0x = bx - ax, e0y = by - ay;
  const e1x = cx - bx, e1y = cy - by;
  const e2x = ax - cx, e2y = ay - cy;
  const v0x = px - ax, v0y = py - ay;
  const v1x = px - bx, v1y = py - by;
  const v2x = px - cx, v2y = py - cy;

  const t0 = clamp((v0x * e0x + v0y * e0y) / (e0x * e0x + e0y * e0y), 0, 1);
  const t1 = clamp((v1x * e1x + v1y * e1y) / (e1x * e1x + e1y * e1y), 0, 1);
  const t2 = clamp((v2x * e2x + v2y * e2y) / (e2x * e2x + e2y * e2y), 0, 1);

  const pq0x = v0x - e0x * t0, pq0y = v0y - e0y * t0;
  const pq1x = v1x - e1x * t1, pq1y = v1y - e1y * t1;
  const pq2x = v2x - e2x * t2, pq2y = v2y - e2y * t2;

  const s = Math.sign(e0x * e2y - e0y * e2x);
  const d0 = pq0x * pq0x + pq0y * pq0y;
  const d1 = pq1x * pq1x + pq1y * pq1y;
  const d2 = pq2x * pq2x + pq2y * pq2y;

  const c0 = s * (v0x * e0y - v0y * e0x);
  const c1 = s * (v1x * e1y - v1y * e1x);
  const c2 = s * (v2x * e2y - v2y * e2x);

  const minD = Math.min(d0, d1, d2);
  const minC = Math.min(c0, c1, c2);
  return -Math.sqrt(minD) * Math.sign(minC);
}

// Render MangaLens brand icon: vibrant indigo-violet rounded squircle with a crisp manga speech bubble + lens sparkle
function renderIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const aa = 1.6 / size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Normalized coords in [-1, 1]
      const nx = ((x + 0.5) / size) * 2 - 1;
      const ny = ((y + 0.5) / size) * 2 - 1;

      // Outer app tile rounded square
      const dTile = sdRoundedBox(nx, ny, 0.92, 0.92, 0.36);
      const tileAlpha = 1 - smoothstep(-aa, aa, dTile);

      if (tileAlpha <= 0.001) {
        continue;
      }

      // Rich indigo -> cyan-violet diagonal gradient background
      const g = clamp((nx + ny + 2) * 0.25, 0, 1);
      let r = 24 + g * 58;    // deep navy-indigo to vivid indigo
      let gr = 28 + g * 88;
      let b = 88 + g * 155;

      // Subtle glowing aura top-right
      const glowDist = Math.hypot(nx - 0.38, ny + 0.38);
      const glow = Math.exp(-glowDist * glowDist * 3.2) * 0.45;
      r = clamp(r + glow * 85, 0, 255);
      gr = clamp(gr + glow * 165, 0, 255);
      b = clamp(b + glow * 255, 0, 255);

      // Manga speech bubble body (slightly offset upper-left) + tail (lower-left)
      const bx = (nx + 0.02) / 0.62;
      const by = (ny + 0.12) / 0.48;
      const dBubbleEllipse = (Math.hypot(bx, by) - 1) * 0.52;
      const dTail = sdTriangle(nx, ny, -0.34, 0.26, -0.02, 0.32, -0.52, 0.64);
      const dBubble = Math.min(dBubbleEllipse, dTail);

      // Crisp white speech bubble fill
      const bubbleMask = 1 - smoothstep(-aa, aa, dBubble);
      if (bubbleMask > 0) {
        r = r * (1 - bubbleMask) + 252 * bubbleMask;
        gr = gr * (1 - bubbleMask) + 253 * bubbleMask;
        b = b * (1 - bubbleMask) + 255 * bubbleMask;
      }

      // Vertical manga text strokes inside the bubble (stylized 3-column calligraphy glyph motif)
      const col1 = sdRoundedBox(nx - 0.18, ny + 0.12, 0.045, 0.24, 0.03);
      const col2 = sdRoundedBox(nx - 0.01, ny + 0.15, 0.045, 0.21, 0.03);
      const col3 = sdRoundedBox(nx + 0.16, ny + 0.09, 0.045, 0.16, 0.03);
      const dGlyph = Math.min(col1, col2, col3);
      const glyphMask = (1 - smoothstep(-aa, aa, dGlyph)) * bubbleMask;
      if (glyphMask > 0) {
        r = r * (1 - glyphMask) + 32 * glyphMask;
        gr = gr * (1 - glyphMask) + 42 * glyphMask;
        b = b * (1 - glyphMask) + 98 * glyphMask;
      }

      // AI sparkle diamond badge in bottom-right corner
      const sx = nx - 0.48;
      const sy = ny - 0.44;
      const dStar = (Math.pow(Math.abs(sx), 0.65) + Math.pow(Math.abs(sy), 0.65) - Math.pow(0.27, 0.65)) * 0.45;
      const starMask = 1 - smoothstep(-aa, aa, dStar);
      if (starMask > 0) {
        r = r * (1 - starMask) + 56 * starMask;
        gr = gr * (1 - starMask) + 228 * starMask;
        b = b * (1 - starMask) + 255 * starMask;
      }

      const idx = (y * size + x) * 4;
      buf[idx] = Math.round(clamp(r, 0, 255));
      buf[idx + 1] = Math.round(clamp(gr, 0, 255));
      buf[idx + 2] = Math.round(clamp(b, 0, 255));
      buf[idx + 3] = Math.round(clamp(tileAlpha * 255, 0, 255));
    }
  }

  return encodePNG(size, size, buf);
}

export function generateAllIcons(targetDir) {
  fs.mkdirSync(targetDir, { recursive: true });
  for (const size of [16, 32, 48, 128]) {
    const png = renderIcon(size);
    fs.writeFileSync(path.join(targetDir, `icon${size}.png`), png);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = process.argv[2] || path.resolve('dist/chrome-extension/icons');
  generateAllIcons(out);
  console.log(`Generated PNG icons in ${out}`);
}
