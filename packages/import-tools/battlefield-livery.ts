/** Presentation metadata only. The Anuire realm index comes from the campaign record.
 * NOVA_B has 35 normal remap groups including slot 0. Higher rows are effects. */
export const battlefieldRealms: readonly { index: number; name: string }[] = [
  'Aerenwe',
  'Alamie',
  'Anuire',
  'Avanil',
  'Baruk-Azhik',
  'Boeruine',
  'Brosengae',
  'Cariele',
  'Chimaeron',
  'Coeranys',
  'Dhoesone',
  'Diemed',
  'Elinie',
  'Endier',
  'Five Peaks',
  'Ghoere',
  "Gorgon's Crown",
  'Ilien',
  'Markazor',
  'Medoere',
  'Mhoried',
  'Mieres',
  'Chaos',
  'Mur-Kilad',
  'Osoerde',
  'Rhuobhe',
  'Roesone',
  'Sielwode',
  'Spiderfell',
  'Taeghas',
  'Talinie',
  'Thurazor',
  'Tuarhievel',
  'Tuornen',
].map((name, i) => ({ index: i + 1, name }));

export function battlefieldRealm(realmId: string): number | undefined {
  const index = Number(/^anuire-realm-(\d{2})$/.exec(realmId)?.[1]);
  return index > 0 && index <= battlefieldRealms.length ? index : undefined;
}

// The selected Harpy, Skeleton, Spider, Hellhound and Wyvern clips contain no
// owner pixels. Preserve their materials and identify the formation instead.
export function battlefieldHasCloth(icon: number) {
  return Number.isInteger(icon) && icon >= 1 && icon <= 24;
}

/** HD legibility policy. Include profiles with <5% eligible pixels across
 * their selected clips, some of which have no owner color in certain poses. */
export function battlefieldNeedsMarker(icon: number) {
  return !battlefieldHasCloth(icon) || [4, 12, 13, 18, 20, 21, 22, 23, 24].includes(icon);
}

const primary = 56,
  secondary = 80,
  stop = 104;

/** One byte per pixel, in the same order as the upright, marker-free source.
 * Zero protects the original material. Other values preserve both band and shade. */
export function battlefieldMask(indices: Uint8Array, icon: number): Uint8Array {
  const mask = new Uint8Array(indices.length);
  if (!battlefieldHasCloth(icon)) return mask;
  for (let i = 0; i < indices.length; i++) {
    const source = indices[i]!;
    if (source >= primary && source < stop) mask[i] = source;
  }
  return mask;
}

/** HD interpretation for neutral artwork. Middle grey selects step 15 of each
 * real ramp. Preserve deep shadows below the palette foot and painted glints
 * above the top step, interpolating between stops to avoid posterization. */
function paintedRamp(rgb: Uint8Array, band: number) {
  const lut = new Uint8Array(256 * 3);
  for (let luma = 0; luma < 256; luma++) {
    const step =
      luma <= 118
        ? Math.max(0, ((luma - 20) * 15) / 98)
        : Math.min(23, 15 + ((luma - 118) * 8) / 92);
    const low = Math.floor(step);
    const high = Math.min(23, low + 1);
    for (let c = 0; c < 3; c++) {
      const a = rgb[(band + low) * 3 + c]!;
      const b = rgb[(band + high) * 3 + c]!;
      const tone = a + (b - a) * (step - low);
      const shadow = Math.min(1, luma / 20);
      const highlight = Math.max(0, luma - 210) / 90;
      lut[luma * 3 + c] = Math.round(tone * shadow + (255 - tone) * highlight);
    }
  }
  return lut;
}

/** The caller hash-checks GRAPHICS/NOVA_B.COL and NOVA_B.SHD. Do not use the
 * BattleCard DEFAULT tables or an FLC's embedded RGB values as the owner palette.
 * Only the full-bright actor lookup is reconstructed here. */
export function makeBattlefieldLivery(palette: Uint8Array, shading: Uint8Array, realm: number) {
  const colors = palette.length === 776 ? palette.subarray(8) : palette;
  if (
    colors.length !== 768 ||
    shading.length !== 320256 ||
    !Number.isInteger(realm) ||
    realm < 0 ||
    realm >= 35
  )
    throw Error('Invalid battlefield livery inputs');
  const offset = (67 + 32 * realm) * 256;
  const rgb = new Uint8Array(stop * 3);
  for (let i = primary; i < stop; i++) {
    const index = shading[offset + i]!;
    const band = i < secondary ? primary : secondary;
    if (!index || index !== shading[offset + band]! + i - band)
      throw Error('Invalid battlefield owner ramp');
    rgb.set(colors.subarray(index * 3, index * 3 + 3), i * 3);
  }
  const cloth = paintedRamp(rgb, primary);
  const trim = paintedRamp(rgb, secondary);
  const swatch = (ramp: Uint8Array) =>
    '#' +
    Array.from(ramp.subarray(118 * 3, 119 * 3), (c) => c.toString(16).padStart(2, '0')).join('');
  return {
    cloth: swatch(cloth),
    trim: swatch(trim),
    /** In-place conversion on a private copy. Never mutate the source atlas. */
    apply(rgba: Uint8Array, mask: Uint8Array) {
      if (rgba.length !== mask.length * 4) throw Error('Mismatched battlefield mask');
      for (let i = 0; i < mask.length; i++) {
        const index = mask[i]!;
        if (!index || !rgba[i * 4 + 3]) continue;
        if (index < primary || index >= stop) throw Error('Invalid battlefield mask');
        for (let c = 0; c < 3; c++) rgba[i * 4 + c] = rgb[index * 3 + c]!;
      }
    },
    /** RGBA mask: red and green are independent cloth and trim coverages.
     * Unmasked materials, transparent margins and silhouette alpha stay intact. */
    applyCandidate(rgba: Uint8Array, mask: Uint8Array) {
      if (rgba.length !== mask.length || rgba.length % 4) throw Error('Mismatched painted mask');
      for (let i = 0; i < mask.length; i += 4) {
        const a = mask[i]!,
          b = mask[i + 1]!,
          total = a + b;
        if (!total || !rgba[i + 3]) continue;
        const luma = (54 * rgba[i]! + 183 * rgba[i + 1]! + 19 * rgba[i + 2]! + 128) >> 8;
        const weight = Math.max(255, total);
        for (let c = 0; c < 3; c++) {
          const tone = cloth[luma * 3 + c]! * a + trim[luma * 3 + c]! * b;
          rgba[i + c] = Math.round((tone + rgba[i + c]! * (weight - total)) / weight);
        }
      }
    },
  };
}
