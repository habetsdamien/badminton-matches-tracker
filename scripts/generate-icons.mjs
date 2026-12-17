// Génère les icônes PNG de la PWA sans aucune dépendance npm.
// Usage : node scripts/generate-icons.mjs
//
// Design : un volant de badminton stylisé (plumes blanches, liège jaune)
// sur un fond vert dégradé. Les versions « maskable » sont plein cadre,
// les versions classiques ont des coins arrondis transparents.

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = resolve(ROOT, 'icons');

/* ---------- Encodage PNG (RGBA 8 bits, sans filtre) ---------- */

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8 bits par canal
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filtre None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ---------- Petits utilitaires couleur / géométrie ---------- */

function hexToRgb(hex) {
  const value = hex.replace('#', '');
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

function mixRgb(a, b, t) {
  const clamped = Math.max(0, Math.min(1, t));
  return [
    a[0] + (b[0] - a[0]) * clamped,
    a[1] + (b[1] - a[1]) * clamped,
    a[2] + (b[2] - a[2]) * clamped,
  ];
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function insideRoundedSquare(u, v, radius) {
  const dx = Math.abs(u - 0.5) - (0.5 - radius);
  const dy = Math.abs(v - 0.5) - (0.5 - radius);
  if (dx <= 0 || dy <= 0) return dx <= 0 && dy <= 0;
  return dx * dx + dy * dy <= radius * radius;
}

function distanceToSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / (abx * abx + aby * aby)));
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  return Math.hypot(px - cx, py - cy);
}

/* ---------- Dessin du volant ---------- */

const BG_TOP = hexToRgb('#1f8f5c');
const BG_BOTTOM = hexToRgb('#0c5235');
const FEATHER_WHITE = hexToRgb('#f7fbf7');
const FEATHER_SHADE = hexToRgb('#dcebde');
const CORK_YELLOW = hexToRgb('#f7cd5c');
const CORK_LIGHT = hexToRgb('#ffe29a');
const CORK_SHADOW = hexToRgb('#d9a93a');

const NECK_Y = 0.585;
const SKIRT_TOP = 0.245;
const SKIRT_EDGE_TOP = 0.292;
const SKIRT_HALF_TOP = 0.215;
const SKIRT_HALF_NECK = 0.058;
const CORK_CENTER_Y = 0.684;
const CORK_RADIUS = 0.086;

function backgroundAt(u, v) {
  // Dégradé vertical + léger éclat en haut à gauche.
  let color = mixRgb(BG_BOTTOM, BG_TOP, 1 - v * 0.92);
  const glow = Math.max(0, 1 - Math.hypot(u - 0.28, v - 0.2) / 0.7);
  color = mixRgb(color, hexToRgb('#36a873'), glow * 0.22);
  return color;
}

function sampleArtwork(u, v) {
  // Coordonnées centrées pour pouvoir agrandir légèrement le motif.
  const x = u;
  const y = v;
  const bg = backgroundAt(u, v);

  // 1. Liège (cercle jaune) avec léger relief.
  const corkDistance = Math.hypot(x - 0.5, y - CORK_CENTER_Y);
  if (corkDistance <= CORK_RADIUS) {
    const light = Math.max(0, 1 - Math.hypot(x - 0.47, y - 0.655) / 0.075);
    let cork = mixRgb(CORK_SHADOW, CORK_YELLOW, 0.75);
    cork = mixRgb(cork, CORK_LIGHT, light * 0.75);
    return cork;
  }

  // 2. Bandeau du col (lime) entre les plumes et le liège.
  const bandHalfWidth = 0.071;
  const bandTop = 0.557;
  const bandBottom = 0.612;
  if (y >= bandTop && y <= bandBottom && Math.abs(x - 0.5) <= bandHalfWidth) {
    const rounded = Math.min(bandBottom - y, y - bandTop, bandHalfWidth - Math.abs(x - 0.5));
    if (rounded > -0.012) {
      return mixRgb(hexToRgb('#c7ef7a'), hexToRgb('#e8ffb5'), 1 - (y - bandTop) / (bandBottom - bandTop));
    }
  }

  // 3. Jupe en plumes : profil évasé avec bord supérieur bombé.
  if (y > SKIRT_TOP - 0.02 && y < NECK_Y + 0.01) {
    const t = (y - SKIRT_TOP) / (NECK_Y - SKIRT_TOP);
    const halfWidth = SKIRT_HALF_NECK + (SKIRT_HALF_TOP - SKIRT_HALF_NECK) * (1 - t);
    const nx = (x - 0.5) / SKIRT_HALF_TOP;
    const topEdge = SKIRT_TOP + (SKIRT_EDGE_TOP - SKIRT_TOP) * Math.min(1, nx * nx);
    const insideSkirt = Math.abs(x - 0.5) <= halfWidth && y >= topEdge && y <= NECK_Y;

    if (insideSkirt) {
      // Deux fentes diagonales qui séparent trois plumes.
      const slitRadius = 0.0115;
      const slitLeft = distanceToSegment(x, y, 0.5, NECK_Y - 0.004, 0.395, SKIRT_EDGE_TOP - 0.002);
      const slitRight = distanceToSegment(x, y, 0.5, NECK_Y - 0.004, 0.605, SKIRT_EDGE_TOP - 0.002);
      if (slitLeft < slitRadius || slitRight < slitRadius) return bg;

      // Léger dégradé des plumes pour donner du volume.
      const shade = (x - 0.5) * 0.7 + (y - SKIRT_TOP) * 0.25;
      return mixRgb(FEATHER_WHITE, FEATHER_SHADE, Math.max(0, Math.min(1, 0.35 + shade)));
    }
  }

  return null;
}

function renderIcon(size, { maskable = false } = {}) {
  const samples = 4;
  const total = samples * samples;
  const rgba = Buffer.alloc(size * size * 4);
  const roundedRadius = 0.225;
  const scale = maskable ? 1.0 : 1.075;

  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let inside = 0;

      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const u = (px + (sx + 0.5) / samples) / size;
          const v = (py + (sy + 0.5) / samples) / size;

          if (!maskable && !insideRoundedSquare(u, v, roundedRadius)) continue;

          // Agrandit le motif autour du centre (hors zone de sécurité maskable).
          const au = (u - 0.5) / scale + 0.5;
          const av = (v - 0.5) / scale + 0.5;

          const artwork = sampleArtwork(au, av);
          const color = artwork || backgroundAt(au, av);
          r += color[0];
          g += color[1];
          b += color[2];
          inside += 1;
        }
      }

      const offset = (py * size + px) * 4;
      if (inside === 0) {
        rgba[offset] = 0;
        rgba[offset + 1] = 0;
        rgba[offset + 2] = 0;
        rgba[offset + 3] = 0;
      } else {
        rgba[offset] = Math.round(r / inside);
        rgba[offset + 1] = Math.round(g / inside);
        rgba[offset + 2] = Math.round(b / inside);
        rgba[offset + 3] = Math.round((inside / total) * 255);
      }
    }
  }

  return encodePng(size, size, rgba);
}

/* ---------- Génération des quatre fichiers ---------- */

mkdirSync(OUT_DIR, { recursive: true });

const outputs = [
  ['icon-192.png', 192, { maskable: false }],
  ['icon-512.png', 512, { maskable: false }],
  ['icon-maskable-192.png', 192, { maskable: true }],
  ['icon-maskable-512.png', 512, { maskable: true }],
];

for (const [filename, size, options] of outputs) {
  const png = renderIcon(size, options);
  writeFileSync(resolve(OUT_DIR, filename), png);
  console.log(`icons/${filename} — ${size}×${size}, ${png.length} octets`);
}
