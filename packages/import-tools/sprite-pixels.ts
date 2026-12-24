/** Factual Sierra sprite layout, shared by the Status panel and 3D presentation. */
export function spriteMarker(width: number, height: number, pixels: Uint8Array) {
  const marker = Array.from({ length: height }, (_, row) => row).find(
    (row) => pixels[row * width]! >= 247,
  );
  const index = marker === undefined ? null : pixels[marker * width]!;
  const scale = index === null ? 5 : [1, 2, 3, 10, 20, 3, 6, 12, 24][index - 247]!;
  return { marker, scale };
}

/** View codes describe eight octants with three mirrored lateral views, not five equal angles. */
export function spriteView(cameraBearing: number, facing: number) {
  const turn = (((cameraBearing - facing) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const octant = Math.floor(turn / (Math.PI / 4) + 0.5) % 8;
  return {
    code: ['0', '3', '5', '7', '9', '7', '5', '3'][octant]!,
    mirror: octant > 0 && octant < 4,
  };
}

export function indexedRgba(
  pixels: Uint8Array,
  width: number,
  height: number,
  palette: Uint8Array,
  transpose: boolean,
  transparent: boolean,
  marker?: number,
) {
  if (palette.length !== 768 || pixels.length !== width * height)
    throw Error('Invalid indexed image');
  const w = transpose ? height : width,
    h = transpose ? width : height;
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let index = pixels[transpose ? x * width + y : y * width + x]!;
      if (transpose && y === 0 && x === marker && index >= 247)
        index = pixels[Math.min(x + 1, w - 1) * width]!;
      const p = (y * w + x) * 4;
      rgba[p] = palette[index * 3]!;
      rgba[p + 1] = palette[index * 3 + 1]!;
      rgba[p + 2] = palette[index * 3 + 2]!;
      rgba[p + 3] = transparent && index === 0 ? 0 : 255;
    }
  return { width: w, height: h, rgba };
}
