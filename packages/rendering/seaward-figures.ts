/** Seaward townsfolk. A joined, vertex-coloured mesh per articulated part.
 * Profiles are in map units, Y up. A neutral figure faces local +Z. */
import * as T from 'three';

type Row = [height: number, width: number, depth: number, shift?: number, shade?: number];
type Role =
  'captain' | 'merra' | 'ferryman' | 'baker' | 'law' | 'net' | 'boy' | 'lantern' | 'vey' | 'crew';
const gold = 0xc79549,
  leather = 0x5a3221,
  dark = 0x281b1a,
  linen = 0xedd7b1;
const tau = Math.PI * 2;
const colours = [0xcb8b67, 0xb87a54, 0x985e44, 0xd7a079, 0x945439, 0xb86b48];
const haircuts = [0x402419, 0x827467, 0x261918, 0x753820, 0xa56834, 0x55453d, 0x211c19];

export type Livery = {
  tunic: number;
  scarf: number;
  hair: number;
  skin: number;
  style: 'silver' | 'elf' | 'crown' | 'braid' | 'short' | 'beard';
  armed?: boolean;
  likeness?: (trunk: T.Mesh<T.BufferGeometry, T.Material>) => {
    head: T.Mesh;
    expression: (t: number, look: number, alive: boolean) => void;
  };
};

export class Carving {
  private xyz: number[] = [];
  private rgb: number[] = [];
  private uv: number[] = [];
  private index: number[] = [];
  constructor(private material: T.Material) {}
  get count() {
    return this.xyz.length / 3;
  }
  // Open surfaces share the joint's buffers with its closed profiles. The
  // painter can set UVs per vertex, independent of the sculpted relief.
  panel(
    columns: number,
    rows: number,
    surface: (u: number, v: number) => [number, number, number, number, number, number?, number?],
  ) {
    const base = this.count;
    const colour = new T.Color();
    for (let j = 0; j <= rows; ++j) {
      for (let i = 0; i <= columns; ++i) {
        const [x, y, z, tint, value, u, v] = surface(i / columns, j / rows);
        this.xyz.push(x, y, z);
        this.uv.push(u ?? (x + 0.58 * z) / 14, v ?? (y + 0.5 * z) / 16);
        colour.setHex(tint).multiplyScalar(value);
        this.rgb.push(colour.r, colour.g, colour.b);
        if (!i || !j) continue;
        const k = base + j * (columns + 1) + i,
          a = k - columns - 2;
        this.index.push(a, a + 1, k, a, k, k - 1);
      }
    }
  }
  // Circumferences share vertices. Fold strength is strongest at the hem.
  profile(
    x: number,
    y: number,
    z: number,
    shade: number,
    rows: Row[],
    steps = 12,
    folds = 0,
    tilt = 0,
  ) {
    const base = this.xyz.length / 3,
      colour = new T.Color(shade);
    for (const [j, [height, width, depth, shift = 0, tone = 1]] of rows.entries()) {
      for (let i = 0; i < steps; i++) {
        const a = (tau * i) / steps,
          wave = folds * Math.sin(7 * a + j * 0.19) * (1 - (0.55 * j) / rows.length);
        const f = 1 + wave;
        this.xyz.push(
          x + Math.sin(a) * width * f + tilt * height,
          y + height,
          z + Math.cos(a) * depth * f + shift,
        );
        const u = this.xyz.length - 3;
        this.uv.push(
          (this.xyz[u]! + 0.58 * this.xyz[u + 2]!) / 14,
          (height + y + 0.5 * this.xyz[u + 2]!) / 16,
        );
        const light =
          tone * (0.94 + 0.08 * Math.cos(a) + wave * 1.65 + 0.026 * Math.sin(i * 31 + j * 19));
        this.rgb.push(colour.r * light, colour.g * light, colour.b * light);
        if (!j) continue;
        const v = base + steps * (j - 1),
          k = v + i,
          n = v + ((i + 1) % steps);
        this.index.push(k, n, n + steps, k, n + steps, k + steps);
      }
    }
    const last = base + (rows.length - 1) * steps;
    for (let i = 1; i < steps - 1; i++)
      this.index.push(base, base + i + 1, base + i, last, last + i, last + i + 1);
  }
  oval(x: number, y: number, z: number, w: number, h: number, d: number, tint: number, tilt = 0) {
    this.profile(
      x,
      y,
      z,
      tint,
      [
        [-h, w * 0.22, d * 0.22, 0, 0.68],
        [-h * 0.59, w * 0.82, d * 0.82, 0, 0.85],
        [0, w, d],
        [h * 0.62, w * 0.8, d * 0.8],
        [h, w * 0.16, d * 0.16],
      ],
      8,
      0,
      tilt,
    );
  }
  finish(parent: T.Object3D, x = 0, y = 0, z = 0) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    geometry.setIndex(this.index);
    geometry.computeVertexNormals();
    const part = new T.Mesh(geometry, this.material);
    part.position.set(x, y, z);
    parent.add(part);
    return part;
  }
}

export function harbourCast() {
  // Match thread density across cuffs and coats by sampling in map units.
  const loom = new Uint8Array(96 * 96 * 4);
  for (let i = 0; i < 96 * 96; i++) {
    const stitch =
      ((i & 1) === ((i / 96) & 1) ? 0 : 16) + Math.floor(10 + 10 * Math.sin(i * i * 1.715));
    loom.set([255 - stitch, 255 - stitch, 255 - stitch, 255], i * 4);
  }
  const weave = new T.DataTexture(loom, 96, 96);
  weave.wrapS = weave.wrapT = T.RepeatWrapping;
  weave.magFilter = T.LinearFilter;
  weave.minFilter = T.LinearMipmapLinearFilter;
  weave.generateMipmaps = true;
  weave.needsUpdate = true;
  const fabric = new T.MeshLambertMaterial({ vertexColors: true, map: weave });
  const part = () => new Carving(fabric);
  function face(role: Role, i: number, skin: number, hair: number, sash: number, uniform?: Livery) {
    const f = part(),
      woman =
        role === 'merra' ||
        role === 'baker' ||
        uniform?.style === 'silver' ||
        uniform?.style === 'braid',
      young = role === 'boy';
    const eyes: { start: number; iris: number; end: number }[] = [];
    const width = woman ? 3.72 : young ? 3.94 : 3.88 + (i % 3) * 0.14;
    const cheek = new T.Color(skin).lerp(new T.Color(0x9e3b2b), 0.22).getHex();
    // Brow, eye sockets, cheek bones and tapered jaw.
    f.profile(
      0,
      0,
      0,
      skin,
      [
        [-5.25, 1.44, 1.8, 1.65, 0.78],
        [-4.48, woman ? 2.16 : 2.69, 3.04, 1.15, 0.85],
        [-3.34, width * 0.8, 3.74, 0.65],
        [-1.6, width * 0.94, 4.03, 0.31],
        [0, width, 4.08, 0],
        [1, width, 4.18, -0.02],
        [2.65, width * 0.96, 4, -0.14],
        [4, width * 0.78, 3.46, -0.4],
        [5, width * 0.44, 2, -0.5],
      ],
      20,
    );
    const beard = uniform
      ? uniform.style === 'crown' || uniform.style === 'beard'
      : !woman && !young && role !== 'law' && role !== 'vey' && (role === 'captain' || i % 3 === 0);
    for (const d of [-1, 1]) {
      f.oval(d * width, -0.8, -0.25, 0.68, 1.28, 0.72, cheek);
      f.oval(d * 1.57, -0.48, 3.68, 1.04, 0.58, 0.35, cheek);
      const start = f.count;
      f.oval(d * 1.6, -0.27, 3.82, 0.88, 0.36, 0.25, 0x39211b);
      f.oval(d * 1.6, -0.29, 3.94, 0.76, 0.225, 0.17, 0xe9ceae);
      const iris = f.count;
      f.oval(d * 1.48, -0.3, 4.09, 0.255, 0.28, 0.13, i % 2 ? 0x34251b : 0x21403c);
      f.oval(d * 1.48 - 0.05, -0.2, 4.21, 0.074, 0.074, 0.06, 0xffeee0);
      eyes.push({ start, iris, end: f.count });
      f.profile(
        d * 1.56,
        0,
        3.84,
        hair,
        [
          [0.38, 0.95, 0.18, 0],
          [0.64, 1.07, 0.23],
          [0.82, 0.67, 0.16],
        ],
        8,
        0,
        d * 0.16,
      );
      f.oval(d * 0.42, -1.91, 4.45, 0.36, 0.25, 0.32, cheek);
      f.oval(d * 0.4, -2.04, 4.57, 0.16, 0.065, 0.16, 0x6a3827);
      if (woman || role === 'captain') f.oval(d * width, -2.2, 0.04, 0.22, 0.46, 0.22, gold);
      f.oval(d * (width - 0.32), 1.3, -0.25, 0.62, 2.64, 2.05, hair);
      if (beard || (!uniform && !woman && !young && i % 3 === 2)) {
        f.oval(d * 0.95, -2.49, 4.23, 1.13, 0.49, 0.5, hair, -d * 0.9);
        if (beard) {
          f.oval(d * 2.39, -3.65, 2.18, 1.13, 2.24, 1.79, hair, d * 0.38);
          for (let j = 0; j < 4; j++)
            f.oval(
              d * (0.38 + 0.51 * j),
              -4.81 + 0.28 * j,
              4.27 - 0.18 * j,
              0.44,
              1.11,
              0.39,
              hair,
              0.18 * d,
            );
        }
      }
    }
    f.profile(
      0,
      0,
      4,
      skin,
      [
        [-2.08, 0.4, 0.47, 0.55, 0.72],
        [-1.69, 0.55, 0.71, 0.67],
        [-1.1, 0.39, 0.61, 0.43],
        [0.84, 0.3, 0.28, 0],
      ],
      10,
    );
    f.oval(0, -2.93, 4.28, 1.09, 0.19, 0.15, 0x663428);
    f.oval(0, -3.14, 4.24, 0.94, 0.18, 0.16, woman ? 0xb65a47 : cheek);
    if (beard)
      f.profile(
        0,
        0,
        1.42,
        hair,
        [
          [-6.3 - (i % 3), 1.21, 1.5, 1.12],
          [-5, 2.58, 2.54, 0.8],
          [-3.4, 3.22, 2.52, 0.38],
        ],
        16,
        0.055,
      );
    f.oval(0, 1, -1.72, width + 0.29, 4.86, 3.65, hair);
    if (!woman)
      for (let j = -2; j <= 2; j++)
        f.oval(j * 1.4, 3.6 - 0.23 * Math.abs(j), 1.49, 1.41, 1.56, 2.03, hair, 0.68);
    if (uniform) {
      const long = uniform.style === 'silver' || uniform.style === 'braid';
      for (let j = -4; j <= 4; j++) {
        const x = j * 1.05,
          offset = Math.abs(j);
        f.oval(x, 4.14 - offset * 0.26, 1.3, 1.25, 1.69, 2.77, hair, -j * 0.12);
        if (long || uniform.style === 'elf') {
          const length = long ? 6.6 : 4.18;
          f.oval(
            x,
            -1.7,
            -3.65 + offset * 0.53,
            1.28,
            length + Math.sin(j) * 0.7,
            1.96,
            hair,
            Math.sin(j) * 0.12,
          );
        }
      }
      if (uniform.style === 'braid') {
        for (let j = 0; j < 10; j++)
          f.oval(
            0.49 * (j % 2),
            -4 - j * 1.33,
            -5.7,
            1.64 - j * 0.056,
            1.49,
            1.21,
            j === 8 ? gold : hair,
          );
      }
      if (uniform.style === 'elf') {
        for (const d of [-1, 1]) f.oval(4 * d, 0.51, -1, 1.03, 2.62, 0.82, skin, 0.39 * d);
      }
      if (uniform.style === 'crown' || uniform.style === 'elf') {
        const band = uniform.style === 'crown' ? gold : 0x9393bf;
        f.profile(
          0,
          0,
          0,
          band,
          [
            [1.54, 4.88, 4.67],
            [2.25, 5.04, 4.9],
            [2.83, 4.94, 4.69],
          ],
          20,
        );
        for (let j = 0; j < 8; j++) {
          const a = (j * tau) / 8;
          f.oval(
            Math.sin(a) * 4.91,
            3.04,
            Math.cos(a) * 4.71,
            0.56,
            j % 2 ? 1.32 : 2.33,
            0.68,
            band,
          );
        }
        f.oval(0, 2.53, 4.97, 0.68, 1.05, 0.34, 0x405e8e);
      }
    } else if (woman) {
      // A tied linen kerchief, a centre part and two bound braids.
      f.profile(
        0,
        0,
        -0.8,
        linen,
        [
          [1.4, 4.22, 4.65, -0.1, 0.7],
          [2.5, 4.81, 5.19],
          [4.9, 4.07, 4.15, -0.34],
          [6.06, 2.61, 2.93, -0.9],
          [6.33, 1.2, 1.85, -1.1],
        ],
        20,
        0.022,
      );
      for (const d of [-1, 1]) {
        f.oval(d * 2.72, 1.58, 2, 1.22, 1.21, 0.97, hair, -d * 0.61);
        f.oval(d * 3.89, -1.82, -2.1, 1.22, 5, 2, linen, -d * 0.07);
        for (let j = 0; j < 7; j++)
          f.oval(
            d * (3.46 + 0.33 * (j % 2)),
            -1 - j * 1.15,
            1.72 + j * 0.38,
            0.87,
            1.08,
            0.91,
            hair,
          );
        f.oval(d * 3.53, -9, 4, 0.85, 0.66, 0.9, gold);
      }
    } else if (role === 'captain' || role === 'vey' || role === 'law' || i % 4 === 2) {
      const hat = role === 'captain' ? 0x233d47 : role === 'vey' ? 0x651e26 : sash;
      f.profile(
        0,
        0,
        0,
        hat,
        [
          [1.7, 4.62, 5.05, 0, 0.54],
          [2.4, 4.92, 5.31],
          [3, 4.64, 5.1],
          [4.2, 6.17, 5.48],
          [6.54, 5.14, 4.55, -0.56],
          [7.25, 2.85, 3.2, -1.25],
        ],
        20,
        0.022,
        0.18,
      );
      f.profile(0.4, 0, 0, gold, [
        [2.04, 4.88, 5.32],
        [2.29, 4.97, 5.39],
      ]);
      f.oval(3.43, 3.5, 4.21, 0.78, 0.79, 0.42, gold);
      if (role === 'captain') {
        f.oval(5.2, 6.5, 3.4, 0.84, 3.93, 0.36, linen, 0.66);
        f.oval(5.2, 6.5, 3.77, 0.11, 3.87, 0.11, gold, 0.66);
        f.oval(6.77, 8.8, 3.4, 0.51, 1.32, 0.42, 0x923826, 0.66);
      }
    } else if (i % 4 === 1 || role === 'net') {
      f.oval(0, -1.2, -3.71, 4.2, 5.5, 2.4, hair);
      f.profile(0, 0, 0, sash, [
        [1.33, 4.44, 4.56],
        [2.6, 4.52, 4.84],
      ]);
    }
    return { f, eyes };
  }

  return function citizen(
    parent: T.Object3D,
    x: number,
    z: number,
    role: Role,
    i = 0,
    uniform?: Livery,
  ) {
    const woman = role === 'merra' || role === 'baker',
      atSea = role === 'crew',
      coat = role === 'captain' || role === 'vey' || role === 'law';
    const tunic = uniform
      ? uniform.tunic
      : atSea
        ? [0x28646d, 0x803e2c, 0x63434d, 0x566751, 0xa56339, 0x334450, 0x996c49][i % 7]!
        : {
            captain: 0x234454,
            merra: 0x366257,
            baker: 0x783135,
            ferryman: 0x3f6171,
            law: 0x5a2833,
            boy: 0x62584d,
            lantern: 0x315066,
            net: 0x795137,
            vey: 0x591e30,
          }[role];
    const scarf = uniform
      ? uniform.scarf
      : atSea
        ? [0xa02c23, 0xba8447, 0x435f68, 0x817255, 0xd1bb93][i % 5]!
        : woman
          ? role === 'baker'
            ? linen
            : 0xb45c32
          : role === 'ferryman'
            ? 0x852925
            : role === 'vey'
              ? 0xc2904f
              : role === 'law'
                ? linen
                : role === 'captain'
                  ? 0x983023
                  : 0xaa8241;
    const skin = uniform?.skin ?? colours[i % colours.length]!,
      hair = uniform?.hair ?? (role === 'captain' ? 0x998473 : haircuts[i % haircuts.length]!);
    const g = new T.Group();
    g.position.set(x, 0, z);
    parent.add(g);
    const standardSkirts: T.Mesh[] = [];
    const c = part(),
      slim = woman ? 0.87 : 1;
    c.profile(
      0,
      0,
      0,
      tunic,
      [
        [-6, 10, 6.03, 0, 0.67],
        [-4, 9.78, 5.95],
        [3.3, 7.44, 4.9],
        [5.3, 7.3, 4.75, 0, 0.64],
        [6, 7.36, 5.08],
        [10, 8.35, 5.03],
        [14, 9.18, 5.6, 0.24],
        [17.84, 9.68, 5.12],
        [19.4, 8.92, 4.62],
        [21.4, 4.8, 3.41],
      ],
      22,
      0.038,
    );
    c.profile(
      0,
      0,
      0,
      leather,
      [
        [3.2, 8.31, 5.34],
        [4.1, 8.05, 5.51],
        [6.07, 7.89, 5.25],
        [6.53, 7.5, 5.03],
      ],
      18,
    );
    if (!uniform) {
      c.oval(0, 4.85, 5.4, 1.88, 1.29, 0.34, gold);
      c.oval(0, 4.85, 5.66, 1.2, 0.73, 0.11, dark);
      c.oval(6.7, 2.88, 4.1, 2.55, 3.48, 1.59, leather);
      c.oval(6.7, 4.53, 5.07, 2.67, 1.48, 0.99, 0x80502c);
      c.oval(6.7, 3.75, 6.04, 0.43, 0.45, 0.22, gold);
    }
    if (woman || coat) {
      const d = part(),
        hem = woman ? -29 : -18;
      d.profile(
        0,
        0,
        0,
        tunic,
        [
          [hem, 13.2, 10.38],
          [hem + 2, 13.52, 10.48],
          [-10, 10.66, 7.7],
          [-2, 9.49, 6.3],
          [3.4, 8, 5.15],
        ],
        28,
        0.086,
      );
      d.profile(
        0,
        0,
        0,
        woman ? 0xab673a : gold,
        [
          [hem + 1, 13.73, 10.8],
          [hem + 1.79, 13.68, 10.76],
        ],
        28,
        0.084,
      );
      if (woman) {
        d.profile(
          0,
          0,
          7,
          0xc0a37c,
          [
            [-23, 8.93, 3, 1.79],
            [-22, 9, 3.1, 1.46],
            [-9, 7.76, 2.3, -0.42],
            [3.37, 5.3, 1.3, -2.54],
          ],
          24,
          0.085,
        );
        c.profile(
          0,
          0,
          4.9,
          0xc4a577,
          [
            [6.22, 4.89, 1.38, -0.94],
            [13.74, 4.35, 1.88, 0],
            [16.51, 4.72, 1.44],
          ],
          14,
          0.015,
        );
        for (const s of [-1, 1]) c.oval(s * 4.86, 17.33, 4.29, 0.85, 3.68, 0.74, leather, s * 0.53);
      }
      if (coat) {
        for (const x of [-0.42, 0.42])
          d.profile(
            x,
            0,
            0,
            leather,
            [
              [hem + 0.8, 0.32, 0.53, 10.7],
              [-10, 0.28, 0.46, 7.85],
              [-2, 0.29, 0.45, 6.45],
              [3, 0.28, 0.34, 5.36],
            ],
            8,
          );
      }
      standardSkirts.push(d.finish(g, 0, 32, 0));
    }
    for (let j = 0; j < 4; j++)
      c.oval(woman ? -4 : 0, 8.1 + j * 2.44, woman ? 5.7 : 5.72, 0.44, 0.47, 0.4, gold);
    c.profile(0, 0, 0, skin, [
      [19, 3.27, 3.1],
      [24.25, 2.84, 2.75],
    ]);
    if (!uniform) {
      c.profile(
        0,
        0,
        0,
        scarf,
        [
          [17.8, 5.15, 5.63, 0, 0.51],
          [18.54, 6.21, 6.12],
          [20.7, 5.46, 4.72],
          [22.08, 4.34, 4.22],
        ],
        18,
        0.067,
      );
      c.oval(2.93, 19.1, 5.43, 1.5, 1.3, 1.08, scarf);
      c.oval(4.16, 16.3, 5.8, 1.02, 3.17, 0.54, scarf, -0.38);
    }
    if (coat) {
      // Piped front seam, worked edge of the shoulder cape and clasps.
      for (let j = 0; j < 6; j++)
        c.oval(0, 7.23 + j * 1.34, 5.3 + j * 0.15, 0.36, 0.33, 0.32, gold);
      for (const d of [-1, 1]) {
        c.oval(d * 1.15, 10.29, 5.44, 0.14, 4.5, 0.28, leather);
        for (let j = 0; j < 7; j++) {
          c.oval(d * (j + 4.4), 15, 5.93 - j * 0.41, 0.61, 0.26, 0.41, gold);
        }
      }
      c.profile(
        0,
        0,
        0,
        role === 'vey' ? dark : 0x4c3430,
        [
          [14.8, 12.25, 6.09, 0, 0.53],
          [16, 12.42, 6.24],
          [19.49, 10.7, 5.97],
          [21.74, 5.35, 4.57],
        ],
        24,
        0.04,
      );
      for (let j = -5; j <= 5; j++)
        c.oval(j, 14 + j * j * 0.156, 6.47 - Math.abs(j) * 0.12, 0.54, 0.42, 0.33, gold);
      c.oval(0, 13, 6.62, 1.43, 1.68, 0.54, gold);
      c.oval(0, 13, 7.09, 0.92, 1.11, 0.26, role === 'vey' ? 0xbc2232 : 0x28797c);
    }
    const trunk = c.finish(g, 0, 32, 0);
    trunk.scale.x = slim;
    function standardHead() {
      const { f, eyes } = face(role, i, skin, hair, scarf, uniform);
      const head = f.finish(trunk, 0, 27.53, 0);
      const vertices = head.geometry.getAttribute('position');
      const rest = eyes.map(({ start, end }) => vertices.array.slice(start * 3, end * 3));
      let animated = false;
      function expression(t: number, look: number, hd: boolean) {
        if (!hd && !animated) return;
        animated = hd;
        const phase = (t + i * 0.93 + role.length * 0.38) % (3.67 + 0.29 * (i % 4));
        const open = hd ? T.MathUtils.smoothstep(Math.abs(phase - 0.104), 0.016, 0.098) : 1;
        const side = hd ? T.MathUtils.clamp(look, -1, 1) * 0.21 : 0;
        eyes.forEach(({ start, end, iris }, n) => {
          const data = rest[n]!;
          for (let k = start; k < end; k++) {
            const q = 3 * (k - start);
            vertices.setXYZ(
              k,
              data[q]! + (k >= iris ? side : 0),
              -0.29 + (data[q + 1]! + 0.29) * open,
              data[q + 2]! - (1 - open) * (k >= iris ? 0.37 : 0.04),
            );
          }
        });
        vertices.needsUpdate = true;
      }
      head.scale.x = 1 / slim;
      head.scale.y = uniform ? 0.88 : 1.04;
      if (uniform) head.position.y = 26.65;
      return { head, expression };
    }
    const { head, expression } = uniform?.likeness?.(trunk) ?? standardHead();
    const elbows: T.Mesh[] = [],
      knees: T.Mesh[] = [],
      hands: T.Mesh[] = [];
    const arms = [-1, 1].map((s) => {
      const upper = part(),
        fore = part(),
        hand = part();
      upper.profile(
        0,
        0,
        0,
        tunic,
        [
          [-11.46, 2.74, 2.69],
          [-9.73, 3.14, 3.21],
          [-8.37, 2.87, 2.96],
          [-3.14, 3.57, 3.88],
          [0.12, 3.45, 3.46],
          [2.39, 1.56, 2.19],
        ],
        12,
        0.061,
        -s * 0.09,
      );
      upper.profile(
        0,
        0,
        0,
        uniform ? leather : coat ? gold : linen,
        [
          [-10.9, 3.4, 3.28],
          [-9.74, 3.42, 3.35],
        ],
        12,
        0,
        -s * 0.09,
      );
      const arm = upper.finish(trunk, s * 9.38, 17.2, 0);
      fore.profile(
        0,
        0,
        0,
        uniform ? tunic : coat ? tunic : woman ? linen : skin,
        [
          [-9.73, 1.59, 1.73],
          [-6.8, 2.09, 1.97],
          [-2, 2.63, 2.53],
          [0.83, 2.18, 2.25],
        ],
        12,
        0.02,
      );
      fore.profile(0, 0, 0, leather, [
        [-9.58, 1.99, 2.08],
        [-7.6, 2.34, 2.37],
      ]);
      if (coat)
        fore.profile(0, 0, 0, gold, [
          [-8.39, 2.43, 2.42],
          [-7.99, 2.46, 2.49],
        ]);
      const elbow = fore.finish(arm, s, -10.86, 0);
      elbows.push(elbow);
      const glove = uniform?.armed ? 0x4c352a : skin;
      hand.oval(0, -1.48, 0.23, 1.43, 2.29, 1.74, glove);
      if (uniform?.armed && s === -1) {
        for (let j = 0; j < 4; j++) {
          hand.oval(0.26, -2.16, -1.03 + j * 0.89, 1.03, 1.68, 0.64, glove, 0.29);
          hand.oval(1.43, -3.23, -1.03 + j * 0.89, 1.28, 0.71, 0.62, glove);
        }
        hand.oval(1.71, -1.18, 1.38, 0.96, 1.49, 0.86, glove, -0.29);
      } else {
        for (let j = 0; j < 4; j++)
          hand.oval(-s * 0.37, -3.25, 0.81 * j - 1, 0.72, 1.64, 0.52, glove, s * 0.36);
        hand.oval(-s * 1.03, -1.9, 1.49, 0.79, 1.47, 0.76, glove, s * 0.24);
      }
      hands.push(hand.finish(elbow, 0, -9.41, 0));
      elbow.rotation.x = -0.59;
      arm.rotation.z = s * 0.077;
      return arm;
    });
    const feet: T.Mesh[] = [];
    const legs = [-1, 1].map((s) => {
      const thigh = part(),
        shin = part();
      thigh.profile(
        0,
        0,
        0,
        0x443335,
        [
          [-15.98, 2.82, 2.99],
          [-13.55, 3.31, 3.4],
          [-6.2, 4.07, 4.64],
          [1, 4.17, 4.41],
        ],
        12,
        0.042,
      );
      const leg = thigh.finish(g, s * 4.23, 32, 0);
      shin.profile(
        0,
        0,
        0,
        leather,
        [
          [-15.73, 2.82, 3.08, 0.8],
          [-12.49, 2.8, 3.04],
          [-9.52, 2.58, 2.82],
          [-4, 3.28, 3.62],
          [-2.91, 3.64, 3.73],
          [0.4, 3, 3.2],
        ],
        12,
        0.035,
      );
      shin.profile(0, 0, 0, 0x76472f, [
        [-5.21, 3.69, 3.89],
        [-3, 3.74, 3.91],
      ]);
      const foot = uniform ? part() : shin,
        offset = uniform ? 14.42 : 0;
      foot.oval(0, offset - 14.42, 2.62, 3.14, 2.62, 5.92, leather);
      foot.oval(0, offset - 16.03, 2.59, 3.31, 0.86, 6.18, dark);
      const knee = shin.finish(leg, 0, -15.08, 0);
      knees.push(knee);
      if (uniform) feet.push(foot.finish(knee, 0, -14.42, 0));
      return leg;
    });
    if (role === 'boy') g.scale.setScalar(0.79);
    if (atSea && i) g.scale.set(0.9 + ((i * 3) % 5) * 0.045, 0.92 + ((i * 5) % 7) * 0.026, 1);
    return {
      g,
      trunk,
      head,
      arms,
      elbows,
      hands,
      legs,
      knees,
      feet,
      expression,
      role,
      i,
      tunic,
      scarf,
      standardSkirts,
    };
  };
}
