import { useEffect, useRef } from 'react';
import { loadStatusArt, remappedIndex } from './character-status-art';
import { assetUrl, type OriginalAssets } from './original-assets';
import type { Scenario } from '../../../packages/core/schema';
import { cardRealmIndex } from './unit-battlecard-data';

// Small HD devices at the 24 x 20 diplomatic list size. Use the actual
// realm colour. Never assign a Sierra campaign index for heraldry.
const devices: Record<string, string[]> = {
  'mieres-governor': ['   #   ', '  ##   ', ' ### # ', '#### ##', '   #   ', '#######', ' ##### '],
  'mieres-mhistecai': ['   #   ', ' # # # ', '  ###  ', '### ###', '  ###  ', ' # # # ', '   #   '],
  'mieres-eloele': ['  #### ', ' ###   ', '###   #', '###    ', '###    ', ' ###   ', '  #### '],
  'mieres-vos': ['#  #  #', '## # ##', '#######', '## # ##', '#  #  #', '   #   ', '   #   '],
  'mieres-nesirie': ['   #   ', '  ###  ', '       ', ' ##  ##', '   ##  ', ' ##  ##', '   ##  '],
  'kiergard-markgraf': [
    '   #   ',
    '#  #  #',
    '## # ##',
    ' ##### ',
    ' # # # ',
    ' ##### ',
    '       ',
  ],
  'kiergard-mournsinger': [
    '#    ##',
    ' #  ###',
    '  #  # ',
    '   #   ',
    '  # #  ',
    '##   # ',
    '##    #',
  ],
  'kiergard-slave-drivers': [
    '    ###',
    '   #  #',
    '   #  #',
    ' ##### ',
    '#  #   ',
    '#  #   ',
    '###    ',
  ],
  'kiergard-sayer': ['     ##', '   ####', '  ### #', ' ### ##', ' ## ## ', ' ####  ', '#      '],
};

export function CampaignShield15({
  pack,
  scenario,
  realmId,
}: {
  pack: OriginalAssets;
  scenario: Scenario;
  realmId: string;
}) {
  const color = scenario.realms.find((r) => r.id === realmId)?.color;
  return (
    <RealmDevice15
      pack={pack}
      realmId={realmId}
      color={color}
      index={cardRealmIndex(scenario, realmId) ?? undefined}
    />
  );
}

export function RealmDevice15({
  pack,
  realmId,
  color,
  index,
}: {
  pack: OriginalAssets;
  realmId: string;
  color?: string;
  index?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const mark = devices[realmId];
  useEffect(() => {
    if (!mark || !color || !ref.current) return;
    paintDevice(ref.current, mark, color);
  }, [mark, color]);
  return mark && color ? (
    <canvas
      ref={ref}
      width={24}
      height={20}
      className="diplomacy-native-shield"
      data-realm-id={realmId}
      aria-hidden="true"
    />
  ) : (
    <DiplomacyShield15 pack={pack} index={index} />
  );
}

function paintDevice(canvas: HTMLCanvasElement, mark: string[], color: string) {
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 24, 20);
  const enamel = ctx.createLinearGradient(2, 0, 21, 18);
  enamel.addColorStop(0, '#ffecbb');
  enamel.addColorStop(0.26, color);
  enamel.addColorStop(0.55, color);
  enamel.addColorStop(1, '#150c0b');
  for (let y = 0; y < 20; y++) {
    const x = 1 + (y < 10 ? 0 : [1, 1, 2, 2, 3, 4, 5, 6, 8, 9][y - 10]!);
    ctx.fillStyle = '#341d0f';
    ctx.fillRect(x, y, 24 - 2 * x, 1);
    if (y === 0 || y === 19) continue;
    ctx.fillStyle = y < 13 ? '#efcd79' : '#ba8745';
    ctx.fillRect(x + 1, y, 22 - 2 * x, 1);
    if (y > 1 && y < 18) {
      ctx.fillStyle = enamel;
      ctx.fillRect(x + 2, y, 20 - 2 * x, 1);
    }
  }
  for (const shadow of [1, 0]) {
    ctx.fillStyle = shadow ? '#351e19' : '#fff1bb';
    mark.forEach((row, y) =>
      [...row].forEach((value, x) => {
        if (value === '#') ctx.fillRect(5 + 2 * x, 3 + 2 * y + shadow, 2, 2);
      }),
    );
  }
}

/** Existing importer emits bounded indexed PNGs with filter zero. Read their preserved indices
 * rather than trying to infer a palette index from RGB. No new source asset or pipeline. */
export async function decodeDiplomacyShield15(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a)
    throw Error('Invalid native shield');
  let width = 0,
    height = 0;
  let palette: Uint8Array | undefined;
  const chunks: Uint8Array[] = [];
  for (let at = 8, count = 0; at + 12 <= bytes.length && count < 32; count++) {
    const size = view.getUint32(at);
    if (size > 4096 || at + size + 12 > bytes.length) throw Error('Invalid native shield chunk');
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const data = bytes.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR') {
      width = view.getUint32(at + 8);
      height = view.getUint32(at + 12);
      if (width !== 12 || height !== 10 || data[8] !== 8 || data[9] !== 3 || data[12] !== 0)
        throw Error('Unsupported native shield format');
    }
    if (type === 'PLTE') palette = data;
    if (type === 'IDAT') chunks.push(data);
    if (type === 'IEND') break;
    at += size + 12;
  }
  if (!width || palette?.length !== 768 || !chunks.length) throw Error('Incomplete native shield');
  const packed = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    packed.set(chunk, offset);
    offset += chunk.length;
  }
  const scan = new Uint8Array(
    await new Response(
      new Response(packed).body!.pipeThrough(new DecompressionStream('deflate')),
    ).arrayBuffer(),
  );
  if (scan.length !== (width + 1) * height) throw Error('Invalid native shield pixels');
  const pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    if (scan[y * (width + 1)] !== 0) throw Error('Unsupported native shield row');
    pixels.set(scan.subarray(y * (width + 1) + 1, (y + 1) * (width + 1)), y * width);
  }
  return { width, height, palette, pixels };
}
const shields = new Map<string, ReturnType<typeof decodeDiplomacyShield15>>();
export async function magicShield15(pack: OriginalAssets, scenario: Scenario, realmId: string) {
  const mark = devices[realmId],
    color = scenario.realms.find((r) => r.id === realmId)?.color;
  if (mark && color) {
    const canvas = document.createElement('canvas');
    canvas.width = 24;
    canvas.height = 20;
    paintDevice(canvas, mark, color);
    return canvas;
  }
  const index = cardRealmIndex(scenario, realmId);
  return index === null ? undefined : nativeShield(pack, index);
}

async function nativeShield(pack: OriginalAssets, index: number) {
  const url = assetUrl(pack, index < 35 ? 'UI/DCTRL_IC.PCX' : 'UI/DCTR2_IC.PCX');
  if (!url) return;
  if (!shields.has(url))
    shields.set(
      url,
      fetch(url)
        .then(async (r) => {
          if (!r.ok) throw Error('Native diplomatic shield unavailable');
          return decodeDiplomacyShield15(new Uint8Array(await r.arrayBuffer()));
        })
        .catch((e) => {
          shields.delete(url);
          throw e;
        }),
    );
  const [shield, art] = await Promise.all([shields.get(url)!, loadStatusArt()]);
  const canvas = document.createElement('canvas');
  canvas.width = 12;
  canvas.height = 10;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(12, 10);
  shield.pixels.forEach((source, p) => {
    if (!source) return;
    const color = remappedIndex(source, index % 35, art.shading);
    image.data.set([...shield.palette.subarray(color * 3, color * 3 + 3), 255], p * 4);
  });
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export function DiplomacyShield15({
  pack,
  index,
}: {
  pack: OriginalAssets;
  index: number | undefined;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let active = true;
    if (index === undefined) return;
    void nativeShield(pack, index)
      .then((shield) => {
        if (!active || !ref.current || !shield) return;
        const ctx = ref.current.getContext('2d')!;
        ctx.clearRect(0, 0, 12, 10);
        ctx.drawImage(shield, 0, 0);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pack, index]);
  return (
    <canvas
      ref={ref}
      width={12}
      height={10}
      className="diplomacy-native-shield"
      aria-hidden="true"
    />
  );
}
