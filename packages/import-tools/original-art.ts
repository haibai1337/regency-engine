import { deflateSync } from 'node:zlib';
import { BinaryReader } from './binary.ts';

/** Sierra COL: two little-endian header words, then full 8-bit RGB triples. */
export function decodePalette(bytes: Uint8Array) {
  const r = new BinaryReader(bytes);
  if (bytes.length !== 776 || r.u32(0) !== 776 || r.u32(4) !== 0xb123)
    throw new Error('Unsupported COL palette');
  return bytes.slice(8);
}
function crc32(bytes: Uint8Array) {
  let c = 0xffffffff;
  for (const b of bytes) {
    c ^= b;
    for (let bit = 0; bit < 8; bit++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}
/** Original indexed pixels, top to bottom. No resampling or palette quantization. */
export function indexedPng(
  width: number,
  height: number,
  pixels: Uint8Array,
  palette: Uint8Array,
  transparent = false,
) {
  if (
    width < 1 ||
    height < 1 ||
    width * height !== pixels.length ||
    pixels.length > 32_000_000 ||
    palette.length !== 768
  )
    throw new Error('Invalid PNG image bounds');
  const chunk = (name: string, bytes: Uint8Array) => {
    const type = Buffer.from(name),
      payload = Buffer.concat([type, bytes]),
      result = Buffer.alloc(bytes.length + 12);
    result.writeUInt32BE(bytes.length, 0);
    payload.copy(result, 4);
    result.writeUInt32BE(crc32(payload), bytes.length + 8);
    return result;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 3;
  const scan = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++)
    scan.set(pixels.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('PLTE', palette),
    ...(transparent ? [chunk('tRNS', new Uint8Array([0]))] : []),
    chunk('IDAT', deflateSync(scan)),
    chunk('IEND', new Uint8Array()),
  ]);
}

export { decodeFlc } from './flc.ts';

export function inspectWave(bytes: Uint8Array) {
  const r = new BinaryReader(bytes),
    text = (p: number, n: number) => new TextDecoder().decode(r.slice(p, n));
  if (text(0, 4) !== 'RIFF' || text(8, 4) !== 'WAVE' || r.u32(4) + 8 > bytes.length)
    throw new Error('Invalid RIFF WAVE');
  let format = 0,
    channels = 0,
    rate = 0,
    bits = 0,
    dataBytes = 0;
  const end = r.u32(4) + 8;
  for (let at = 12; at + 8 <= end;) {
    const id = text(at, 4),
      n = r.u32(at + 4);
    if (at + 8 + n > end) throw new Error('WAV chunk exceeds RIFF bounds');
    r.range(at + 8, n);
    if (id === 'fmt ') {
      if (n < 16) throw new Error('Short WAV format');
      format = r.u16(at + 8);
      channels = r.u16(at + 10);
      rate = r.u32(at + 12);
      bits = r.u16(at + 22);
    }
    if (id === 'data') {
      dataBytes = n;
      break;
    }
    at += 8 + n + (n & 1);
  }
  if (!format || !channels || !rate || !bits || !dataBytes) throw new Error('Incomplete WAV');
  return {
    format,
    channels,
    rate,
    bits,
    dataBytes,
    duration: format === 1 ? dataBytes / ((rate * channels * bits) / 8) : null,
  };
}
