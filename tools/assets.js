/* 运行时生成站点图标与分享封面（纯 Node，零依赖，不往仓库提交二进制文件） */
const zlib = require('zlib');

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngEncode(w, h, rgba) {
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  function chunk(type, data) {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const t = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
    return Buffer.concat([len, t, data, crc]);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

function newCanvas(w, h) { return { w, h, d: Buffer.alloc(w * h * 4) }; }

/* 把颜色按 alpha 叠到画布上；a 取 0..1 */
function blend(c, x, y, col, a) {
  if (x < 0 || y < 0 || x >= c.w || y >= c.h) return;
  const i = (y * c.w + x) * 4;
  const sa = Math.max(0, Math.min(1, a));
  c.d[i] = Math.round(col[0] * sa + c.d[i] * (1 - sa));
  c.d[i + 1] = Math.round(col[1] * sa + c.d[i + 1] * (1 - sa));
  c.d[i + 2] = Math.round(col[2] * sa + c.d[i + 2] * (1 - sa));
  c.d[i + 3] = Math.round(255 * sa + c.d[i + 3] * (1 - sa));
}

function fillAll(c, grad) {
  for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) {
    const col = grad(x / (c.w - 1), y / (c.h - 1));
    const i = (y * c.w + x) * 4;
    c.d[i] = col[0]; c.d[i + 1] = col[1]; c.d[i + 2] = col[2]; c.d[i + 3] = 255;
  }
}

function fillRR(c, x0, y0, x1, y1, rad, col, alpha) {
  const a = alpha == null ? 1 : alpha;
  const r = Math.max(0, Math.min(rad, (x1 - x0) / 2, (y1 - y0) / 2));
  for (let y = Math.floor(y0); y < y1; y++) {
    for (let x = Math.floor(x0); x < x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      let inside = true;
      const cx = px < x0 + r ? x0 + r : (px > x1 - r ? x1 - r : px);
      const cy = py < y0 + r ? y0 + r : (py > y1 - r ? y1 - r : py);
      if (px < x0 + r || px > x1 - r) inside = (px - cx) * (px - cx) + (py - cy) * (py - cy) <= r * r;
      if (px >= x0 + r && px <= x1 - r) inside = true;
      if (inside) blend(c, x, y, col, a);
    }
  }
}

function fillCircle(c, cx, cy, rad, col, alpha) {
  const a = alpha == null ? 1 : alpha;
  for (let y = Math.max(0, Math.floor(cy - rad)); y < Math.min(c.h, Math.ceil(cy + rad)); y++) {
    for (let x = Math.max(0, Math.floor(cx - rad)); x < Math.min(c.w, Math.ceil(cx + rad)); x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= rad * rad) blend(c, x, y, col, a);
    }
  }
}

function downscale(src, dw, dh) {
  const { w, h, d } = src;
  const out = Buffer.alloc(dw * dh * 4);
  for (let y = 0; y < dh; y++) {
    const sy0 = Math.floor(y * h / dh), sy1 = Math.max(sy0 + 1, Math.floor((y + 1) * h / dh));
    for (let x = 0; x < dw; x++) {
      const sx0 = Math.floor(x * w / dw), sx1 = Math.max(sx0 + 1, Math.floor((x + 1) * w / dw));
      let r = 0, g = 0, b = 0, aSum = 0, n = 0;
      for (let sy = sy0; sy < sy1; sy++) for (let sx = sx0; sx < sx1; sx++) {
        const i = (sy * w + sx) * 4;
        const al = d[i + 3] / 255;
        r += d[i] * al; g += d[i + 1] * al; b += d[i + 2] * al; aSum += d[i + 3]; n++;
      }
      const o = (y * dw + x) * 4;
      out[o + 3] = Math.round(aSum / n);
      if (aSum > 0) {
        out[o] = Math.round(r / (aSum / 255));
        out[o + 1] = Math.round(g / (aSum / 255));
        out[o + 2] = Math.round(b / (aSum / 255));
      }
    }
  }
  return { w: dw, h: dh, d: out };
}

/* ---------- 图标（2048 画布，坐标按 1024 设计稿 × 缩放） ---------- */
let iconMaster = null;
function getIconMaster() {
  if (iconMaster) return iconMaster;
  const S = 2048, k = S / 1024;
  const c = newCanvas(S, S);
  const gx0 = 76, gy0 = 107, gb0 = 255;   // #4c6bff
  const gx1 = 42, gy1 = 63, gb1 = 214;    // #2a3fd6
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      // 圆角矩形遮罩
      const px = x + 0.5, py = y + 0.5;
      const rad = 232 * k, x0 = 0, y0 = 0, x1 = S, y1 = S;
      const cx = px < x0 + rad ? x0 + rad : (px > x1 - rad ? x1 - rad : px);
      const cy = py < y0 + rad ? y0 + rad : (py > y1 - rad ? y1 - rad : py);
      if (px < x0 + rad || px > x1 - rad) { if ((px - cx) * (px - cx) + (py - cy) * (py - cy) > rad * rad) continue; }
      const t = (x + y) / (2 * S);
      const i = (y * S + x) * 4;
      c.d[i] = Math.round(gx0 + (gx1 - gx0) * t);
      c.d[i + 1] = Math.round(gy0 + (gy1 - gy0) * t);
      c.d[i + 2] = Math.round(gb0 + (gb1 - gb0) * t);
      c.d[i + 3] = 255;
    }
  }
  const white = [255, 255, 255];
  fillRR(c, 250 * k, 286 * k, 774 * k, 382 * k, 48 * k, white, 1);
  fillRR(c, 250 * k, 464 * k, 646 * k, 560 * k, 48 * k, white, 1);
  fillRR(c, 250 * k, 642 * k, 774 * k, 738 * k, 48 * k, white, 1);
  iconMaster = c;
  return c;
}

function iconPng(size) {
  const s = downscale(getIconMaster(), size, size);
  return pngEncode(size, size, s.d);
}

function makeIco() {
  const sizes = [48, 32, 16];
  const pngs = sizes.map(iconPng);
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
  const entries = [];
  let offset = 6 + 16 * sizes.length;
  sizes.forEach((sz, i) => {
    const e = Buffer.alloc(16);
    e[0] = sz >= 256 ? 0 : sz; e[1] = sz >= 256 ? 0 : sz; e[2] = 0; e[3] = 0;
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(pngs[i].length, 8); e.writeUInt32LE(offset, 12);
    offset += pngs[i].length;
    entries.push(e);
  });
  return Buffer.concat([header, ...entries, ...pngs]);
}

/* ---------- 分享封面 1200×630（2 倍超采样） ---------- */
let ogCache = null;
function ogPng() {
  if (ogCache) return ogCache;
  const W = 1200, H = 630, k = 2, S = k;
  const c = newCanvas(W * S, H * S);
  const c0 = [61, 90, 254], c1 = [124, 77, 255];
  for (let y = 0; y < H * S; y++) for (let x = 0; x < W * S; x++) {
    const t = (x / (W * S) + y / (H * S)) / 2;
    const i = (y * W * S + x) * 4;
    c.d[i] = Math.round(c0[0] + (c1[0] - c0[0]) * t);
    c.d[i + 1] = Math.round(c0[1] + (c1[1] - c0[1]) * t);
    c.d[i + 2] = Math.round(c0[2] + (c1[2] - c0[2]) * t);
    c.d[i + 3] = 255;
  }
  const white = [255, 255, 255];
  // 背景装饰圆
  fillCircle(c, 1120 * S, 60 * S, 220 * S, white, 0.08);
  fillCircle(c, 40 * S, 600 * S, 180 * S, white, 0.06);
  // 左上角 logo 标记（三条白杠）
  fillRR(c, 84 * S, 84 * S, 214 * S, 108 * S, 12 * S, white, 0.95);
  fillRR(c, 84 * S, 122 * S, 178 * S, 146 * S, 12 * S, white, 0.95);
  fillRR(c, 84 * S, 160 * S, 214 * S, 184 * S, 12 * S, white, 0.95);
  // 左侧大标题（用色块示意）
  fillRR(c, 84 * S, 286 * S, 600 * S, 350 * S, 30 * S, white, 0.98);
  fillRR(c, 84 * S, 378 * S, 520 * S, 420 * S, 20 * S, white, 0.8);
  fillRR(c, 84 * S, 440 * S, 430 * S, 476 * S, 18 * S, white, 0.55);
  // 按钮药丸
  fillRR(c, 84 * S, 512 * S, 320 * S, 572 * S, 30 * S, [255, 209, 102], 1);
  fillRR(c, 112 * S, 534 * S, 270 * S, 550 * S, 8 * S, [61, 90, 254], 0.9);
  // 右侧三张卡片
  const cards = [110, 274, 438];
  cards.forEach((cy, idx) => {
    const x0 = 690, x1 = 1130, y0 = cy, y1 = cy + 140;
    fillRR(c, x0 * S, y0 * S, x1 * S, y1 * S, 26 * S, white, idx === 1 ? 0.24 : 0.16);
    fillRR(c, (x0 + 36) * S, (y0 + 30) * S, (x0 + 300 - idx * 20) * S, (y0 + 52) * S, 10 * S, white, 0.92);
    fillRR(c, (x0 + 36) * S, (y0 + 66) * S, (x0 + 250 - idx * 14) * S, (y0 + 84) * S, 9 * S, white, 0.58);
    fillRR(c, (x0 + 36) * S, (y0 + 98) * S, (x0 + 160) * S, (y0 + 114) * S, 8 * S, white, 0.4);
    fillCircle(c, (x1 - 48) * S, (y0 + 42) * S, 16 * S, [255, 209, 102], 1);
  });
  const small = downscale(c, W, H);
  ogCache = pngEncode(W, H, small.d);
  return ogCache;
}

const FAVICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4c6bff"/><stop offset="1" stop-color="#2a3fd6"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="url(#g)"/><rect x="16" y="18" width="32" height="6" rx="3" fill="#fff"/><rect x="16" y="29" width="24" height="6" rx="3" fill="#fff"/><rect x="16" y="40" width="32" height="6" rx="3" fill="#fff"/></svg>';

const MANIFEST = JSON.stringify({
  name: '提示词工作台',
  short_name: '提示词台',
  description: '按工作类型找提示词，一键复制，也欢迎投稿',
  start_url: '/',
  display: 'standalone',
  background_color: '#f7f7f9',
  theme_color: '#3d5afe',
  icons: [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }
  ]
}, null, 1);

const cache = {};
function asset(name) {
  if (Object.prototype.hasOwnProperty.call(cache, name)) return cache[name] || null;
  let out = null;
  if (name === 'favicon.ico') out = { type: 'image/x-icon', buf: makeIco() };
  else if (name === 'favicon.svg') out = { type: 'image/svg+xml', buf: Buffer.from(FAVICON_SVG, 'utf8') };
  else if (name === 'icon-192.png') out = { type: 'image/png', buf: iconPng(192) };
  else if (name === 'icon-512.png') out = { type: 'image/png', buf: iconPng(512) };
  else if (name === 'apple-touch-icon.png') out = { type: 'image/png', buf: iconPng(180) };
  else if (name === 'og-cover.png') out = { type: 'image/png', buf: ogPng() };
  else if (name === 'site.webmanifest') out = { type: 'application/manifest+json; charset=utf-8', buf: Buffer.from(MANIFEST, 'utf8') };
  cache[name] = out || false;
  return out;
}

module.exports = { asset, ASSET_NAMES: ['favicon.ico', 'favicon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'og-cover.png', 'site.webmanifest'] };
