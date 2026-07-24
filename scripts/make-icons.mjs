/**
 * Dependency-free icon generator. Draws a simple, original "media gallery" mark
 * (a rounded panel with a 2x2 grid of tiles over a warm gradient) at the four
 * Chrome-required sizes and encodes them as PNG using node's built-in zlib.
 *
 * The artwork is generated procedurally so no third-party image assets are used.
 */
import zlib from "node:zlib";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(root, "public/icons");

const SIZES = [16, 32, 48, 128];

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.writeUInt8(8, 8); // bit depth
  ihdr.writeUInt8(6, 9); // color type RGBA
  // compression, filter, interlace = 0
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function lerp(a, b, t) {
  return Math.round(a + (b - a) * t);
}

function draw(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const R = size * 0.18; // corner radius of background
  const set = (x, y, r, g, b, a = 255) => {
    const i = (y * size + x) * 4;
    // simple alpha-over onto existing pixel
    const ea = rgba[i + 3] / 255;
    const na = a / 255;
    const oa = na + ea * (1 - na);
    if (oa === 0) return;
    rgba[i] = Math.round((r * na + rgba[i] * ea * (1 - na)) / oa);
    rgba[i + 1] = Math.round((g * na + rgba[i + 1] * ea * (1 - na)) / oa);
    rgba[i + 2] = Math.round((b * na + rgba[i + 2] * ea * (1 - na)) / oa);
    rgba[i + 3] = Math.round(oa * 255);
  };

  const inRounded = (x, y, x0, y0, x1, y1, rad) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    const cx = Math.min(Math.max(x, x0 + rad), x1 - rad);
    const cy = Math.min(Math.max(y, y0 + rad), y1 - rad);
    const dx = x - cx;
    const dy = y - cy;
    return dx * dx + dy * dy <= rad * rad;
  };

  // Background: warm vertical gradient (orange -> deep coral).
  for (let y = 0; y < size; y++) {
    const t = y / (size - 1);
    const r = lerp(255, 215, t);
    const g = lerp(120, 58, t);
    const b = lerp(50, 40, t);
    for (let x = 0; x < size; x++) {
      if (inRounded(x, y, 0, 0, size - 1, size - 1, R)) set(x, y, r, g, b, 255);
    }
  }

  // Gallery tiles: 2x2 rounded white squares with slight transparency.
  const pad = size * 0.22;
  const gap = size * 0.08;
  const cell = (size - pad * 2 - gap) / 2;
  const tileRad = Math.max(1, cell * 0.16);
  const tints = [
    [255, 255, 255],
    [255, 240, 225],
    [255, 235, 220],
    [255, 255, 255],
  ];
  let idx = 0;
  for (let ty = 0; ty < 2; ty++) {
    for (let tx = 0; tx < 2; tx++) {
      const x0 = pad + tx * (cell + gap);
      const y0 = pad + ty * (cell + gap);
      const [tr, tg, tb] = tints[idx++];
      for (let y = Math.floor(y0); y < Math.ceil(y0 + cell); y++) {
        for (let x = Math.floor(x0); x < Math.ceil(x0 + cell); x++) {
          if (inRounded(x, y, x0, y0, x0 + cell, y0 + cell, tileRad)) {
            set(x, y, tr, tg, tb, 235);
          }
        }
      }
    }
  }
  return encodePng(size, size, rgba);
}

await mkdir(outDir, { recursive: true });
for (const size of SIZES) {
  const png = draw(size);
  await writeFile(resolve(outDir, `icon-${size}.png`), png);
}
console.log(`generated ${SIZES.length} icons → public/icons/`);
