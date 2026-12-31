import type { Scenario } from '../core/schema';
import colors from '../import-tools/strategic-colors.json';

/** Named art normally keeps its painted colours. The Wizard's cloth uses the
 * two black ramps of her original Five Peaks realm, even after a transfer. */
export function namedLiveryGroup(regentId?: string) {
  return regentId === 'anuire-regent-029' ? 15 : 0;
}

export async function loadFigurePalette() {
  const response = await fetch('/original/palettes/DEFAULT.COL');
  if (!response.ok) throw Error('Missing native figure palette');
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== 776 || new DataView(bytes).getUint32(4, true) !== 0xb123)
    throw Error('Invalid native figure palette');
  return new Uint8Array(bytes, 8);
}

export function figureColorGroup(scenario: Scenario, owner: string) {
  const index = scenario.realms.find((r) => r.id === owner)?.original?.index;
  return typeof index === 'number' && Number.isInteger(index) && index >= 0
    ? index % colors.landedRealmCount
    : 0;
}
const clamp = (n: number) => Math.max(0, Math.min(1, n));
export function liveryColor(
  palette: Uint8Array,
  group: number,
  channel: number,
  shade: number,
): [number, number, number] {
  const start = colors.groups[group]?.starts[channel] ?? colors.sourceRanges[channel]!;
  const level = Math.max(0, Math.min(colors.shades - 1, shade)),
    lo = Math.floor(level),
    fraction = level - lo;
  const a = Math.max(1, start + lo) * 3,
    b = Math.max(1, start + Math.min(colors.shades - 1, lo + 1)) * 3;
  return [0, 1, 2].map((i) =>
    Math.round(palette[a + i]! * (1 - fraction) + palette[b + i]! * fraction),
  ) as [number, number, number];
}
export function figureLiveryHex(palette: Uint8Array, group: number) {
  return (
    '#' +
    liveryColor(palette, group, 0, 20)
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
  );
}
/** A runtime color variant, never a modification of a restored master.
 * Indexed originals map exactly through their unique source-palette RGBs.
 * HD fabrics use a soft two-channel hue mask and native destination ramps.
 * Skin/metal/hair outside those cloth hues retain their original pixels. */
export function recolorFigurePixels(
  input: Uint8ClampedArray,
  width: number,
  height: number,
  palette: Uint8Array,
  group: number,
  hd: boolean,
  resource: string,
) {
  const output = new Uint8ClampedArray(input);
  if (group === 0 || !colors.groups[group] || palette.length !== 768) return output;
  const blackGown = hd && namedLiveryGroup(resource) === group;
  const exact = new Map<number, [number, number]>();
  if (!hd)
    for (const [channel, start] of colors.sourceRanges.entries())
      for (let shade = 0; shade < colors.shades; shade++) {
        const i = (start + shade) * 3;
        exact.set((palette[i]! << 16) | (palette[i + 1]! << 8) | palette[i + 2]!, [channel, shade]);
      }
  for (let p = 0; p < output.length; p += 4) {
    if (!input[p + 3]) continue;
    const r = input[p]!,
      g = input[p + 1]!,
      b = input[p + 2]!;
    if (!hd) {
      const match = exact.get((r << 16) | (g << 8) | b);
      if (match) output.set(liveryColor(palette, group, match[0], match[1]), p);
      continue;
    }
    // Rhuobhe's violet face and hands are identity colors, not fabric. These
    // normalized regions follow the approved AWNSH2 frame, not world geography.
    const x = ((p / 4) % width) / width,
      y = Math.floor(p / 4 / width) / height;
    if (
      resource === 'AWNSH2' &&
      ((x > 0.3 && x < 0.7 && y < 0.22) || (x > 0.25 && x < 0.85 && y > 0.48 && y < 0.77))
    )
      continue;
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b),
      delta = max - min;
    if (!delta || !max) continue;
    let hue = max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
    hue = (hue * 60 + 360) % 360;
    const saturation = blackGown ? clamp((delta / max - 0.04) / 0.12) : clamp((delta / max - 0.12) / 0.18);
    const blue = Math.min(clamp((hue - 195) / 15), clamp((275 - hue) / 15));
    const purple = Math.min(clamp((hue - 260) / 15), clamp((335 - hue) / 20));
    const sum = blue + purple;
    if (!sum || !saturation) continue;
    // Five Peaks shades 0–8 all resolve to the same black. Spread the dark
    // painted folds across the distinct shades, keeping pale embroidery.
    const shade = blackGown
      ? 8 + 15 * clamp((0.3 * r + 0.6 * g + 0.1 * b) / 150)
      : clamp((max - 35) / 200) * 23;
    const first = liveryColor(palette, group, 0, shade),
      second = liveryColor(palette, group, 1, shade);
    const amount = Math.min(1, sum) * saturation;
    for (let c = 0; c < 3; c++)
      output[p + c] = Math.round(
        input[p + c]! * (1 - amount) + ((first[c]! * blue + second[c]! * purple) / sum) * amount,
      );
  }
  return output;
}
