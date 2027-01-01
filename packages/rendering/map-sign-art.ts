import { Texture } from 'pixi.js';
import type { Scenario } from '../core/schema';
import { insideProvince } from '../core/geometry';

type Point = [number, number];
export interface MapSign {
  kind: 'war' | 'rebellion' | 'occupation';
  anchors: Point[];
  province?: Scenario['provinces'][number];
}

// Keep the fist near the source centre and the pennant to its right.
// The other positions let both coexist with a garrison or a palace.
const nearby: Point[] = [
  [0.85, -0.5],
  [-0.85, -0.5],
  [0.8, 0.6],
  [-0.8, 0.6],
  [0, -1.05],
  [0, 0.85],
  [1.25, 0],
  [-1.25, 0],
  [1, -1],
  [-1, -1],
  [1, 1],
  [-1, 1],
];
export function placeMapSign(
  { kind, anchors, province }: MapSign,
  zoom: number,
  cost: (x: number, y: number, size: number) => number,
) {
  const extent = kind === 'war' ? 56 : kind === 'rebellion' ? 45 : 40;
  const full = extent * Math.max(0.39, Math.min(1.1, zoom));
  let best: { x: number; y: number; size: number } | undefined;
  let score = Infinity;
  for (const size of [full, full * 0.78]) {
    let points = anchors;
    if (province) {
      const [cx, cy] = province.center;
      points = nearby.map(([dx, dy]): Point => [cx + (dx * size) / zoom, cy + (dy * size) / zoom]);
      if (kind === 'rebellion') points.unshift(province.center);
      else points.push(province.center);
    }
    for (const [x, y] of points) {
      const penalty = cost(x, y, size);
      if (penalty >= score || (province && !insideProvince(x, y, province))) continue;
      best = { x, y, size };
      score = penalty;
      if (!score) return best;
    }
  }
  return best;
}

// BIRTHV10 selector 20, decoded by the existing FONT.RES importer.
// The PNG retains the first-column advance marks. Glyph columns run down the sheet.
export const mapSymbolSheet = '/original/images/FONT/MAGIC40.PCX.png';
export const glyphRows = { rebellion: 264, war: 309 } as const;
type Glyph = keyof typeof glyphRows;

function surface(side: number, scale = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  return ctx;
}

function texture(ctx: CanvasRenderingContext2D) {
  const result = Texture.from(ctx.canvas, true);
  result.source.autoGenerateMipmaps = true;
  return result;
}

export async function loadMapSymbols() {
  const image = new Image();
  image.src = mapSymbolSheet;
  await image.decode();
  if (image.naturalWidth !== 46 || image.naturalHeight !== 400)
    throw Error('Unexpected MAGIC40 sheet dimensions');
  return image;
}

export function mapSymbol(sheet: HTMLImageElement, kind: Glyph, relief: boolean) {
  const glyph = surface(45);
  glyph.setTransform(0, 1, 1, 0, 0, 0);
  glyph.drawImage(sheet, 1, glyphRows[kind], 45, 45, 0, 0, 45, 45);
  const buffer = glyph.getImageData(0, 0, 45, 45);
  const ink = buffer.data;
  // DEFAULT.COL maps ink 16 and 31 to grey 95 and 231. Zero is paper.
  // Keep the original cuts in the fist and both crossing blades.
  const mask = Uint8Array.from({ length: 45 * 45 }, (_, i) => ink[i * 4]!);
  for (let i = 0; i < mask.length; i++) {
    const tone = mask[i]!;
    if (!tone) {
      ink[i * 4 + 3] = 0;
      continue;
    }
    const bright = tone > 160;
    if (!relief) {
      // Sierra RED (125), with translucent secondary ink over the map.
      ink.set([211, 47, 47, bright ? 255 : 152], i * 4);
      continue;
    }
    const x = i % 45,
      y = Math.floor(i / 45);
    const guard = y + Math.abs(x - 22);
    const gilt = kind === 'war' && ((guard >= 38 && guard <= 43) || guard >= 55);
    const light = !mask[i - 45] || (x > 0 && !mask[i - 1]);
    const shade = !mask[i + 45] || !mask[i + 1];
    const red =
      kind === 'war' ? (bright ? [255, 135, 85] : [213, 21, 21]) : [236 - y * 1.6, 42 - y / 2, 29];
    const rgb = gilt ? [238, 169, 65] : red;
    const bevel = light ? 42 : shade ? -48 : 0;
    for (let c = 0; c < 3; c++) ink[i * 4 + c] = rgb[c]! + bevel;
  }
  glyph.putImageData(buffer, 0, 0);

  // A dark rim separates the native silhouettes from red frontiers and rock.
  const ctx = surface(53, 3);
  const outline = surface(45);
  outline.drawImage(glyph.canvas, 0, 0);
  outline.globalCompositeOperation = 'source-in';
  outline.fillStyle = '#250e09';
  outline.fillRect(0, 0, 45, 45);
  ctx.shadowColor = '#1c1009';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 3;
  ctx.drawImage(outline.canvas, 4, 4);
  ctx.shadowColor = 'transparent';
  const rim = relief ? 1.5 : 1;
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    ctx.drawImage(outline.canvas, 4 + rim * Math.cos(angle), 4 + rim * Math.sin(angle));
  }
  ctx.drawImage(glyph.canvas, 4, 4);
  return texture(ctx);
}

/** HD occupation pennant. The ground colour belongs to the occupying realm. */
export function occupationPennant(color: string) {
  const ctx = surface(48, 3);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const dark = '#251408';
  const stroke = (path: Path2D, width: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke(path);
  };
  const pole = new Path2D('M8 44V8');
  stroke(pole, 5, dark);
  stroke(pole, 2.5, '#a26726');
  stroke(new Path2D('M7.5 43V7'), 1, '#ffdc87');
  const tip = new Path2D('M8 2L11 7L8 10L5 7Z');
  stroke(tip, 2, dark);
  ctx.fillStyle = '#ffe49a';
  ctx.fill(tip);
  ctx.fillStyle = '#b7782e';
  ctx.fill(new Path2D('M8 2L11 7L8 10Z'));
  const silk = new Path2D('M10 10C23 2 29 18 45 10L37 22L45 31C30 38 24 22 10 31Z');
  stroke(silk, 5, dark);
  stroke(silk, 2.6, '#f8cb68');
  ctx.fillStyle = color;
  ctx.fill(silk);
  const folds = ctx.createLinearGradient(10, 0, 44, 3);
  for (const [at, shade] of [
    [0, '#170c06bb'],
    [0.09, '#ffdea333'],
    [0.2, '#fff3cf66'],
    [0.34, '#37130410'],
    [0.56, '#1a0804ab'],
    [0.72, '#16070144'],
    [0.9, '#ffeabc45'],
    [1, '#34160499'],
  ] as const)
    folds.addColorStop(at, shade);
  ctx.fillStyle = folds;
  ctx.fill(silk);
  stroke(new Path2D('M11 11Q18 7 26 12M32 32Q39 34 44 31'), 1, '#fff1aa');
  const badge = new Path2D('M20 12L22 17L26 19L22 20L20 25L18 20L14 18L18 17Z');
  stroke(badge, 1.8, '#552508');
  ctx.fillStyle = '#ffdf84';
  ctx.fill(badge);
  return texture(ctx);
}
