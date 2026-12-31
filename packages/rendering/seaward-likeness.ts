import * as T from 'three';
import { Carving, type Livery } from './seaward-figures';

// Landmarks in the approved 256 × 400 runtime portraits. Only the matching
// dedicated painting can supply these UVs. Shared and edited portraits use
// the normal face rig with a sampled palette.
const paintings: Record<
  string,
  {
    centre: number;
    eyes: number;
    chin: number;
    span: number;
    brow: number;
    armor: number;
    chest: [number, number, number];
  }
> = {
  'anuire-regent-001': {
    centre: 132,
    eyes: 89,
    chin: 147,
    span: 44,
    brow: 42,
    armor: 10,
    chest: [201, 385, 74],
  },
  'anuire-regent-002': {
    centre: 128,
    eyes: 84,
    chin: 142,
    span: 43,
    brow: 34,
    armor: 2,
    chest: [183, 360, 78],
  },
  'anuire-regent-099': {
    centre: 131,
    eyes: 95,
    chin: 151,
    span: 45,
    brow: 37,
    armor: 6,
    chest: [185, 355, 82],
  },
  'anuire-regent-116': {
    centre: 129,
    eyes: 76,
    chin: 135,
    span: 46,
    brow: 34,
    armor: 14,
    chest: [232, 363, 69],
  },
};

const { sin, cos, abs, PI } = Math;
const relief = (x: number, y: number) => Math.exp(-x * x - y * y);

export function portraitStudy(id: string, image: HTMLImageElement) {
  const marks = paintings[id];
  if (
    !marks ||
    image.dataset.portraitKind !== 'dedicated' ||
    !image.src.endsWith('/runtime/' + id + '.png') ||
    image.naturalWidth !== 256 ||
    image.naturalHeight !== 400
  )
    return;
  const texture = new T.Texture(image);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  const facePaint = new T.MeshPhongMaterial({
    map: texture,
    vertexColors: true,
    specular: 0x282322,
    shininess: 14,
    emissiveMap: texture,
    emissive: 0x74706b,
  });
  const enamel = new T.MeshPhongMaterial({
    map: texture,
    vertexColors: true,
    specular: marks.armor === 14 ? 0x2a2119 : 0x81878d,
    shininess: 31,
    bumpMap: texture,
    bumpScale: 0.11,
  });
  return {
    armor: marks.armor,
    chest: marks.chest,
    enamel,
    dispose() {
      facePaint.dispose();
      enamel.dispose();
      texture.dispose();
    },
    likeness(body: Livery, metal: T.Material): NonNullable<Livery['likeness']> {
      return (trunk) => {
        const crown = body.style === 'crown',
          elf = body.style === 'elf',
          silver = body.style === 'silver';
        const sculpt = sculptFace(trunk, facePaint, marks, crown, elf);
        const { head } = sculpt;
        const hair = new Carving(trunk.material);
        const locks = crown ? 0x5c5144 : body.hair;
        const long = silver || elf || crown;
        const cap = new T.Color(locks).multiplyScalar(0.52).getHex();
        hair.profile(
          0,
          0,
          -0.72,
          cap,
          [
            [-4.2, 2.01, 2.36, -0.49],
            [-2.4, 3.17, 3.46, -0.42],
            [0.2, 3.7, 3.88, -0.4],
            [2.2, 3.8, 3.93, -0.23],
            [3.66, 3.29, 3.85],
            [4.71, 2.21, 2.64],
            [5.01, 0.44, 0.48],
          ],
          24,
          0.036,
        );
        // Strands fan out of a parting and curve behind the ear. Offset
        // successive tips so the silhouette breaks up even from behind.
        hair.panel(68, 18, (u, v) => {
          const a = 0.96 + (PI * 2 - 1.92) * u;
          const edge = abs(u - 0.5) * 2;
          const wave = sin(a * 23 + v * 4.3 + sin(a * 5)) + 0.55 * sin(a * 37 - v * 3.1);
          const drop = (long ? (elf ? 10.3 : 12.45) : 8.15) - edge ** 3 * (silver ? 1.64 : 2.65);
          const y = 5.1 - (1 - v) * (drop + wave * 0.52 + 0.49 * sin(a * 6.2));
          const r = Math.sqrt(Math.max(0.004, 1 - Math.max(0, y - 1.22) ** 2 / 15.23));
          const w = (4.11 + 0.24 * wave + (silver ? 0.36 : 0) + 0.32 * sin(a * 8 + y * 0.74)) * r;
          const bend = Math.max(0, -y) * 0.27;
          return [
            w * sin(a),
            y,
            (w + 0.47) * cos(a) - 0.58 - bend,
            locks,
            (0.74 + 0.26 * wave + 0.17 * sin(a * 8 + y * 0.42)) * (0.66 + 0.53 * v),
          ];
        });
        const trim = new Carving(metal);
        for (const s of [-1, 1]) {
          hair.profile(
            3.54 * s,
            0,
            -0.12,
            body.skin,
            [
              [-1.76, 0.34, 0.35, 0, 0.55],
              [-0.78, 0.63, 0.71, 0.05, 0.78],
              [0.18, 0.59, 0.53],
              [elf ? 2.17 : 0.66, 0.08, 0.13, elf ? -0.28 : 0],
            ],
            8,
            0,
            s * (elf ? 0.75 : 0.16),
          );
          if (silver || elf) trim.oval(3.78 * s, -1.92, 0.3, 0.19, 0.56, 0.22, 0xb89047);
          if (elf) {
            for (let k = 0; k < 11; k++)
              hair.oval(
                s * (3.46 + 0.22 * (k % 2)),
                0.12 - k * 0.83,
                1.81 - 0.105 * k,
                0.45,
                0.8,
                0.51,
                k === 8 ? 0x9d8b63 : locks,
                s * 0.28,
              );
          }
          if (!elf) {
            for (let j = 0; j < 4; j++) {
              const end = (silver ? -5.98 : crown ? -5.18 : -2.57) + 0.62 * sin(j * 4 + s);
              hair.profile(
                s * (3.46 + 0.29 * j),
                0,
                1.98 - j * 0.91,
                locks,
                [
                  [end, 0.07, 0.09, -1.47, 0.67],
                  [end + 1.79, 0.42, 0.62, -0.96, 0.62],
                  [-0.74, 0.52, 0.94, 0.01, 0.87],
                  [1.01, 0.65, 0.86, 0, 1.14],
                  [2.67, 0.32, 0.76, 0.36, 0.91],
                  [3.19, 0.06, 0.21, 0.51, 0.68],
                ],
                8,
                0.037,
                -s * (0.092 + j * 0.032),
              );
            }
          }
          if (silver || !long) {
            for (let j = 0; j < 6; j++) {
              hair.panel(4, 9, (u, v) => {
                const a = (1 - v) * 1.48;
                const x = s * (0.18 + 3.53 * sin(a) + 0.19 * sin(j * 2.7)) + (u - 0.5) * 1.09;
                return [
                  x,
                  0.44 + 4.38 * cos(a) - 0.21 * j + 0.17 * sin(5 * v + j),
                  3.86 - 2.95 * (1 - v) ** 3 - 0.13 * j - 1.57 * v ** 4,
                  locks,
                  0.61 + 0.44 * sin(u * PI) + 0.18 * cos(j * 2),
                ];
              });
            }
          }
        }
        if (elf || crown) {
          const tint = elf ? 0xb7afbd : 0xb88637;
          trim.profile(
            0,
            0,
            0,
            tint,
            [
              [1.65, 4.36, 4.2, 0, 0.44],
              [1.84, 4.46, 4.32],
              [2.22, 4.42, 4.28],
              [2.32, 4.4, 4.24, 0, 0.61],
            ],
            32,
          );
          for (let j = -3; j <= 3; j++) {
            const a = j * 0.45,
              x = 4.37 * sin(a),
              z = 4.25 * cos(a);
            trim.profile(
              x,
              2,
              z,
              tint,
              [
                [-0.91, 0.045, 0.08],
                [0.06, 0.54, 0.28],
                [j === 0 ? 2.94 : 1.46, 0.05, 0.09],
              ],
              6,
              0,
              sin(a) * 0.16,
            );
            trim.oval(x, 2, z + 0.24, 0.29, 0.51, 0.17, elf ? 0x78285a : 0xbb7a2d);
          }
        }
        hair.finish(head);
        trim.finish(head);
        return sculpt;
      };
    },
  };
}

export function sculptFace(
  trunk: T.Mesh<T.BufferGeometry, T.Material>,
  facePaint: T.MeshPhongMaterial,
  marks: {
    centre: number;
    eyes: number;
    chin: number;
    span: number;
    brow: number;
    beard?: boolean;
  },
  crown = false,
  elf = false,
  width = 256,
  height = 400,
) {
  // Sagittal section of the skull. Horizontal sections taper into the
  // jaw and the temples. The facial planes continue round to the ears.
  const rows = [
    [marks.beard ? -5.08 : crown ? -6.65 : -4.3, marks.beard ? 1.38 : 0.82, 0.83, crown ? 3 : 2.26],
    [-4.02, marks.beard ? 2.64 : crown ? 2.45 : 1.75, 2.1, marks.beard ? 1.92 : 1.58],
    [-3.34, marks.beard ? 2.91 : elf ? 2.71 : 2.42, 2.76, marks.beard ? 1.27 : 1.01],
    [-2.49, 3.05, 3.22, 0.58],
    [-1.42, 3.42, 3.68, 0.21],
    [-0.75, 3.58, 3.83, 0.09],
    [0, 3.54, 3.74, 0.01],
    [0.69, 3.68, 3.93, 0],
    [1.73, 3.77, 3.98, -0.16],
    [2.75, 3.46, 3.82, -0.37],
    [3.88, 2.64, 3.03, -0.48],
    [4.57, 1.13, 1.59, -0.57],
  ] as const;
  const face = new Carving(facePaint);
  const lids: { k: number; u: number; v: number; weight: number; iris: number }[] = [];
  face.panel(width === 256 ? 42 : 32, width === 256 ? 56 : 44, (u, v) => {
    const p = v * (rows.length - 1);
    const j = Math.min(rows.length - 2, Math.floor(p));
    const sample = (n: 0 | 1 | 2 | 3) => T.MathUtils.lerp(rows[j]![n], rows[j + 1]![n], p - j);
    const y = sample(0),
      a = (u - 0.5) * PI,
      x = sample(1) * sin(a);
    const side = abs(x);
    const socket = relief((side - 1.42) / 0.88, y / 0.53);
    const z =
      sample(3) +
      sample(2) * cos(a) ** 0.78 -
      0.34 * socket +
      0.21 * relief((side - 1.38) / 1.13, (y - 0.57) / 0.32) +
      0.26 * relief((side - 1.89) / 0.97, (y + 1.04) / 0.5) +
      0.88 * relief(x / 0.42, (y + 0.66) / 1.16) +
      0.91 * relief(x / 0.57, (y + 1.6) / 0.45) +
      0.33 * relief((side - 0.42) / 0.35, (y + 1.81) / 0.22) +
      0.24 * relief(x / 1.26, (y + 2.55) / 0.35);
    const px = marks.centre + (marks.span * x) / 3.6;
    const py =
      marks.eyes -
      y * (y < 0 ? (marks.chin - marks.eyes) / 4.21 : (marks.eyes - marks.brow) / 3.48);
    const s = px / width,
      t = 1 - py / height;
    const weight = relief((side - 1.41) / 0.87, y / 0.42);
    if (weight > 0.004) lids.push({ k: face.count, u: s, v: t, weight, iris: socket });
    return [x, y, z, 0xffffff, (0.9 + 0.44 * cos(a)) * (1 - 0.26 * socket), s, t];
  });
  const head = face.finish(trunk, 0, 26.83, 0);
  const uv = head.geometry.getAttribute('uv');
  return {
    head,
    expression(t: number, look: number, alive: boolean) {
      const blink = alive
        ? 1 - T.MathUtils.smoothstep(abs(((t + marks.chin * 0.23) % 4.13) - 0.11), 0.018, 0.102)
        : 1;
      for (const d of lids) {
        uv.setXY(
          d.k,
          d.u - ((marks.span * 0.035) / width) * d.iris * look,
          d.v + (((marks.chin - marks.eyes) * 0.15) / height) * d.weight * blink,
        );
      }
      uv.needsUpdate = true;
    },
  };
}
