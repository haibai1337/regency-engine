import { useEffect, useRef } from 'react';
import { loadStatusArt, remappedIndex } from './character-status-art';
import { assetUrl, type OriginalAssets } from './original-assets';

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
    void Promise.all([shields.get(url)!, loadStatusArt()])
      .then(([shield, art]) => {
        if (!active || !ref.current) return;
        const ctx = ref.current.getContext('2d')!;
        const image = ctx.createImageData(12, 10);
        shield.pixels.forEach((source, p) => {
          if (!source) return;
          const color = remappedIndex(source, index % 35, art.shading);
          image.data.set([...shield.palette.subarray(color * 3, color * 3 + 3), 255], p * 4);
        });
        ctx.putImageData(image, 0, 0);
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
