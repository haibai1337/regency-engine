import * as T from 'three';
import { Carving } from './seaward-figures';
import { sculptFace } from './seaward-likeness';
import { armourWorkshop } from './seaward-armour';
import type { HarbourWorkshop } from './seaward-view';

type Actor = ReturnType<HarbourWorkshop['person']>;
type Role = Actor['role'] | 'watch';
type Forge = ReturnType<typeof armourWorkshop>;
const { cos, sin, PI } = Math;
const brass = 0xc39a56,
  linen = 0xd6c4a4,
  strap = 0x523020,
  dark = 0x211916;

// The local atlas has five rows of five faces. Landmarks are measured within
// the cells, in pixels. Clothes, hats and hair belong to the jointed model.
const sitters = [
  [132, 113, 88, 0x897a69, 0xb17351],
  [130, 121, 72, 0x402b23, 0xbe825f],
  [127, 118, 83, 0x783c23, 0xca8960],
  [126, 111, 81, 0x46342a, 0x965839],
  [126, 115, 74, 0x7d695b, 0xb98562],
  [132, 122, 76, 0x472e1c, 0xcf9169],
  [130, 108, 79, 0x804425, 0xb06e48],
  [128, 112, 83, 0x271c1b, 0xb1704b],
  [128, 109, 75, 0x382923, 0xb17959],
  [126, 117, 78, 0x39251d, 0xb57655],
  [130, 104, 80, 0x34221c, 0xa46c49],
  [129, 105, 82, 0x31221b, 0xa26642],
  [128, 107, 79, 0x997d54, 0xb67e59],
  [124, 105, 82, 0x211b19, 0x77412c],
  [129, 106, 82, 0x947247, 0xb37951],
  [129, 107, 76, 0x775735, 0xb76f50],
  [130, 104, 81, 0x3c2a20, 0xab6d4a],
  [128, 106, 81, 0x91816c, 0xbe7755],
  [126, 106, 78, 0x2d1f1a, 0x945739],
  [127, 102, 84, 0x75624f, 0x995937],
  [128, 107, 84, 0x877567, 0x9d6949],
  [127, 106, 81, 0x38231d, 0x8e5736],
  [128, 109, 76, 0x2b201a, 0xb17952],
  [128, 106, 80, 0x2a211e, 0x995d40],
  [125, 107, 84, 0x883b20, 0xb26f52],
] as const;
const portraits = {
  captain: 0,
  merra: 1,
  baker: 2,
  ferryman: 3,
  law: 4,
  boy: 5,
  net: 6,
  lantern: 7,
  vey: 8,
};
const beard = new Set([0, 3, 6, 11, 16, 17, 19, 23]);
function portHead(
  trunk: T.Mesh<T.BufferGeometry, T.Material>,
  role: Role,
  index: number,
  paint: T.MeshPhongMaterial,
  forge: Forge,
) {
  const [x, y, span, hair, skin] = sitters[index]!;
  const top = Math.floor(index / 5) * 250.8,
    eyes = top + y,
    bearded = beard.has(index);
  const study = sculptFace(
    trunk,
    paint,
    {
      centre: 250.8 * (index % 5) + x,
      eyes,
      span,
      chin: top + (bearded ? y + (243 - y) * 0.82 : 235),
      brow: top + 38,
      beard: bearded,
    },
    false,
    false,
    1254,
    1254,
  );
  const { head } = study;
  const coif = role === 'baker' || role === 'merra';
  const cap = role === 'captain' || role === 'law' || role === 'vey';
  const locks = new Carving(trunk.material);
  const occiput = index === 21 ? skin : hair;
  locks.profile(
    0,
    0,
    -0.97,
    occiput,
    [
      [-4.3, 1.98, 2.52, 0, 0.44],
      [-2.51, 3.15, 3.09],
      [0.61, 3.72, 3.64],
      [2.83, 3.63, 3.87],
      [4.28, 2.62, 3.3],
      [4.95, 0.73, 1.41],
    ],
    22,
    0.025,
  );
  if (index !== 21) {
    locks.panel(44, 11, (u, v) => {
      const a = 0.93 + u * (2 * PI - 1.86),
        wave = sin(a * 16 + v * 5.2) + 0.4 * cos(a * 27 - v * 2);
      const h = 4.96 - (1 - v) * ((coif ? 6.6 : 8.61) + wave * 0.52 + 0.38 * cos(index + a * 6));
      const r =
        (3.91 + 0.23 * wave) * Math.sqrt(Math.max(0.01, 1 - (Math.max(h - 1.24, 0) / 3.77) ** 2));
      return [r * sin(a), h, (r + 0.39) * cos(a) - 0.62, hair, 0.71 + 0.28 * wave];
    });
    if (!cap && !coif && role !== 'watch') {
      for (let j = 0; j < 8; j++) {
        const a = (j - 3.5) * 0.31;
        locks.profile(
          3.47 * sin(a),
          0,
          3.38 * cos(a) - 0.64,
          hair,
          [
            [1.63 + 0.36 * sin(j + index), 0.09, 0.14, 0.6, 0.58],
            [2.65, 0.98, 1.09, 0.17, 0.79],
            [3.77, 1.02, 1.27, -0.37],
            [4.57, 0.42, 0.6, -1.7],
          ],
          9,
          0.07,
          -0.18 * sin(a * 2),
        );
      }
    }
  }
  for (const s of [-1, 1]) {
    locks.profile(
      3.49 * s,
      0,
      0,
      skin,
      [
        [-1.53, 0.27, 0.38, 0, 0.66],
        [-0.41, 0.63, 0.71],
        [0.38, 0.45, 0.52],
      ],
      9,
    );
    if (coif || role === 'captain' || role === 'ferryman')
      locks.oval(3.75 * s, -1.78, 0.14, 0.21, 0.43, 0.23, brass);
  }
  if (cap) {
    const hue = role === 'captain' ? 0x1c3947 : role === 'law' ? 0x452922 : 0x5d1d24;
    locks.profile(
      0,
      0,
      -0.15,
      hue,
      [
        [1.71, 4.68, 4.97, 0, 0.53],
        [1.94, 4.93, 5.17],
        [2.82, 4.96, 5.23],
        [3.04, 5.88, 5.41, -0.54, 0.56],
        [4.48, 6.17, 5.66, -0.72],
        [5.93, 5.74, 5.11, -0.98],
        [6.68, 3.66, 3.48, -1.26],
      ],
      28,
      0.048,
      0.14,
    );
    for (const h of [1.93, 2.74])
      locks.profile(
        0.14 * h,
        h,
        0,
        brass,
        [
          [0, 5.31, 5.53],
          [0.16, 5.29, 5.52],
        ],
        24,
        0.01,
      );
    locks.oval(3.65, 2.81, 3.94, 0.92, 1.09, 0.45, brass);
    locks.oval(3.65, 2.8, 4.34, 0.56, 0.68, 0.19, role === 'captain' ? 0x4d807d : 0x6a2220);
    if (role === 'captain') {
      locks.panel(7, 21, (u, v) => {
        const plume = sin(v * PI) ** 0.6 * (1.07 + 0.31 * sin(v * 61));
        return [
          3.83 + 3.26 * v + (2 * u - 1) * plume,
          3.15 + 7.61 * v - u * plume,
          3.84 + sin(v * 2) + 0.21 * sin(u * PI),
          v > 0.72 ? 0x853428 : linen,
          0.74 + 0.26 * sin(u * PI) + 0.17 * cos(v * 74),
        ];
      });
      locks.oval(5.47, 6.93, 4.81, 0.091, 4.09, 0.14, 0xbf995c, 0.43);
    }
  } else if (coif) {
    const tint = role === 'baker' ? linen : 0x943f2b;
    locks.profile(
      0,
      0,
      -1.86,
      tint,
      [
        [-3.67, 2.35, 2.32, -1.72, 0.55],
        [-1.22, 4.16, 3.21, -1.83],
        [2.12, 4.38, 4.2, -0.65],
        [3.21, 4.1, 5.35],
        [4.68, 3.47, 4.78],
        [5.41, 1.61, 2.97],
      ],
      28,
      0.05,
    );
    locks.oval(0, -2.62, -6.11, 2.41, 2.09, 2.12, tint);
    locks.profile(
      0,
      0,
      -0.97,
      tint,
      [
        [2.32, 4.36, 5.02],
        [2.52, 4.45, 5.18],
        [3.04, 4.43, 5.09],
        [3.19, 4.23, 4.86],
      ],
      30,
      0.023,
    );
    for (let i = -12; i <= 12; i++) {
      const a = i * 0.105;
      locks.oval(
        4.5 * sin(a),
        2.72,
        5.22 * cos(a) - 0.96,
        0.098,
        0.17,
        0.09,
        role === 'baker' ? 0x9e6643 : linen,
        0.46,
      );
    }
    for (const s of [-1, 1]) {
      for (let j = 0; j < 14; j++) {
        const x = s * (3.52 + 0.21 * (j % 2)),
          k = 1 - j * 0.027;
        const z = 1.03 + j * 0.251;
        const tilt = s * (j % 2 ? -0.59 : 0.59);
        locks.oval(x, 0.19 - j * 0.49, z, 0.55 * k, 0.7 * k, 0.61 * k, hair, tilt);
        locks.oval(
          x,
          0.19 - j * 0.49,
          z + 0.51 * k,
          0.12 * k,
          0.52 * k,
          0.09 * k,
          role === 'baker' ? 0x975437 : 0x643a2c,
          tilt,
        );
      }
      locks.profile(3.55 * s, -6.47, 4.39, brass, [
        [-0.22, 0.61, 0.57],
        [0.2, 0.62, 0.67],
      ]);
      locks.oval(3.55 * s, -7.23, 4.51, 0.46, 0.69, 0.44, hair, 0.19 * s);
    }
  } else if (role === 'watch') {
    const helm = new Carving(forge.metal);
    helm.profile(
      0,
      0,
      -0.51,
      0x826550,
      [
        [1.31, 4.58, 5.1],
        [2.22, 4.61, 5.18],
        [4.43, 3.92, 4.62],
        [6.06, 2.5, 2.7],
        [6.64, 1.01, 1.07],
      ],
      24,
    );
    helm.profile(
      0,
      0,
      -0.51,
      brass,
      [
        [1.22, 4.81, 5.39],
        [1.83, 4.8, 5.37],
      ],
      24,
    );
    for (const s of [-1, 1]) helm.oval(4.12 * s, -0.23, 0.04, 0.6, 2.35, 1.77, 0x544943);
    helm.profile(
      0,
      0,
      0,
      0xbcb2a1,
      [
        [1.42, 0.42, 4.98],
        [3.7, 0.39, 4.84],
        [6.02, 0.31, 3.34],
        [6.88, 0.21, 1.49],
      ],
      10,
    );
    for (let i = -4; i <= 4; i++)
      helm.oval(
        4.83 * sin(i * 0.34),
        1.52,
        5.41 * cos(i * 0.34) - 0.52,
        0.16,
        0.16,
        0.16,
        0xf3daa1,
      );
    helm.finish(head);
  } else if (role === 'net' || role === 'ferryman' || (role === 'crew' && index % 3 === 0)) {
    locks.profile(
      0,
      0,
      -0.47,
      index % 2 ? 0x613326 : 0x364448,
      [
        [1.76, 4.51, 4.71],
        [2.25, 4.66, 4.89],
        [3.03, 4.58, 4.8],
        [3.28, 4.32, 4.39, 0, 0.47],
        [5.15, 3.68, 3.85, -0.32],
        [6.73, 1.82, 2.21, -1.34],
      ],
      22,
      0.046,
      0.12,
    );
  }
  locks.finish(head);
  head.name = 'Port face ' + index;
  return study;
}

// Keep the grip joint and all of its tools in place. The palm, curved
// fingers and thumb share the complexion of this particular sitter.
function palm(parent: T.Mesh, side: number, skin: number, fabric: T.Material) {
  const hand = new Carving(fabric);
  const crease = new T.Color(skin).multiplyScalar(0.7).getHex();
  hand.profile(
    0,
    0,
    0.11,
    skin,
    [
      [-2.84, 0.67, 1.31],
      [-2.22, 0.97, 1.68],
      [-1.28, 1.12, 1.69],
      [-0.09, 1.22, 1.37],
      [0.88, 1.28, 1.47],
    ],
    16,
  );
  for (let i = 0; i < 4; i++) {
    const length = [1.57, 2.1, 2.36, 2.08][i]!;
    const z = 0.76 * i - 1.04;
    hand.oval(-0.02 * side, -2.36, z, 0.64, 0.66, 0.44, skin);
    hand.profile(
      0,
      -2.28,
      z,
      skin,
      [
        [-length, 0.28, 0.27, 0.04, 0.85],
        [-length * 0.89, 0.41, 0.36],
        [-length * 0.57, 0.39, 0.35, 0, 0.78],
        [-length * 0.48, 0.46, 0.39],
        [-0.12, 0.51, 0.41],
        [0.29, 0.48, 0.39],
      ],
      10,
      0,
      0.35 * side,
    );
    hand.oval(-side * 0.43, -2.3, z, 0.28, 0.42, 0.28, crease);
  }
  hand.oval(-side * 0.91, -1.47, 1.47, 0.65, 1.23, 0.75, skin, side * 0.47);
  hand.oval(-side * 1.63, -2.25, 1.55, 0.49, 0.89, 0.56, skin, side * 0.72);
  return hand.finish(parent);
}

// The tableau has a fixed kneeling pose. Below the belt the fabric rests
// over the folded knees in hip space while the shoulders lean forward.
function kneelingSkirt(mesh: T.Mesh, lean: number) {
  const attr = mesh.geometry.getAttribute('position');
  const c = cos(lean),
    s = sin(lean);
  for (let i = 0; i < attr.count; i++) {
    const x = attr.getX(i),
      y = attr.getY(i),
      z = attr.getZ(i);
    if (y >= 0) continue;
    const spread = T.MathUtils.smoothstep(-y, 0, 20);
    const vertical = y * 0.53;
    const depth = z * (1 + 1.09 * spread) - 2.81 * spread;
    const weight = T.MathUtils.smoothstep(-y, 0, 9);
    attr.setXYZ(
      i,
      x * (1 + 0.29 * spread),
      T.MathUtils.lerp(y, c * vertical + s * depth, weight),
      T.MathUtils.lerp(z, c * depth - s * vertical, weight),
    );
  }
  mesh.geometry.computeVertexNormals();
}

function tailor(
  actor: Actor,
  index: number,
  paint: T.MeshPhongMaterial,
  forge: Forge,
  hidden: T.Material,
) {
  const { g, trunk, head, role, tunic, scarf, arms, elbows, legs, knees } = actor;
  const dress = role === 'merra' || role === 'baker',
    coat = ['captain', 'law', 'vey'].includes(role);
  const size = g.scale.clone(),
    original = trunk.material;
  const tint = new T.Color(tunic).lerp(new T.Color(0x392c28), 0.17).getHex();
  const cloth = new Carving(forge.wool),
    belt = new Carving(forge.hide);
  const fit = portHead(trunk, role, index, paint, forge);
  fit.head.scale.x = dress ? 1.16 : role === 'boy' ? 1.24 : 1.04;
  fit.head.scale.z = 1.19;
  // Tailored panels end at the same belt as the original apron, so items
  // attached to the wrists remain in the character's own working space.
  cloth.profile(
    0,
    0,
    0,
    tint,
    [
      [-6.6, 10.36, 6.19, 0, 0.52],
      [-5.28, 10.1, 6.17],
      [2.93, 8.35, 5.48],
      [5.82, 7.99, 5.31, 0, 0.67],
      [9.1, 8.61, 5.59],
      [14.54, 9.52, 6.07, 0.24],
      [18.1, 9.67, 5.18],
      [20.7, 6.99, 4.18],
      [21.52, 4.34, 3.54],
    ],
    24,
    0.061,
  );
  const hem = dress ? -29.22 : coat ? -16.6 : -5.84;
  if (coat || dress) {
    cloth.profile(
      0,
      0,
      0,
      tint,
      [
        [hem, 13.13, 10.38, 0, 0.69],
        [hem + 1.23, 13.09, 10.3],
        [-9.14, 10.68, 7.96],
        [-4.8, 10.23, 7.07],
        [3.58, 8.19, 5.51],
      ],
      30,
      0.104,
    );
    for (const dy of [0.98, 1.8])
      cloth.profile(
        0,
        hem + dy,
        0,
        coat ? brass : scarf,
        [
          [0, 13.31, 10.53],
          [0.34, 13.28, 10.51],
        ],
        30,
        0.103,
      );
  }
  cloth.profile(
    0,
    0,
    0,
    sitters[index]![4],
    [
      [19, 3.23, 3.01],
      [22.33, 2.54, 2.68],
      [24.92, 2.6, 2.62],
    ],
    16,
  );
  // The neckerchief and the high linen collar occupy the same space.
  if (coat || dress)
    cloth.profile(
      0,
      0,
      0,
      linen,
      [
        [18.75, 6.26, 5.99],
        [19.4, 6.23, 5.78],
        [21.57, 4.63, 4.35],
        [22.65, 3.49, 3.64],
      ],
      26,
      0.032,
    );
  if (coat) {
    const velvet = role === 'captain' ? 0x603127 : role === 'law' ? 0x3c2829 : 0x53242a;
    cloth.profile(
      0,
      0,
      0,
      velvet,
      [
        [14.93, 12.71, 6.86, 0, 0.53],
        [15.48, 12.51, 6.9],
        [18.44, 11.02, 6.4],
        [20.03, 8.78, 5.67],
        [21.91, 4.39, 4.65],
      ],
      28,
      0.037,
    );
    for (const y of [15.22, 15.87])
      cloth.profile(
        0,
        y,
        0,
        brass,
        [
          [0, 12.78, 7.14],
          [0.21, 12.69, 7.12],
        ],
        28,
        0.027,
      );
    for (const s of [-1, 1]) {
      cloth.panel(4, 12, (u, v) => [
        s * (0.39 + v * v * 6.92) + (u - 0.5) * 1.23,
        6 + 15.2 * v,
        6.08 + 1.3 * sin(PI * v) - 2.36 * v ** 4,
        velvet,
        0.58 + 0.58 * sin(PI * u),
      ]);
      for (let j = 0; j < 12; j++) {
        const d = j / 12;
        belt.oval(
          s * (0.32 + 8.41 * d),
          12.54 + 4.22 * d * d,
          7.31 - 2 * d * d,
          0.46,
          0.31,
          0.31,
          brass,
          0.27 * s,
        );
      }
    }
    belt.profile(
      0,
      12.35,
      7.13,
      brass,
      [
        [-2.13, 0.49, 0.43],
        [0, 2.08, 0.68],
        [1.68, 1.01, 0.53],
      ],
      8,
    );
    belt.oval(0, 12.22, 7.69, 1.08, 1.17, 0.37, role === 'captain' ? 0x216862 : 0x89251d);
    for (let i = 0; i < 4; i++)
      belt.oval(0, 6.75 + 1.07 * i, 6.31 + i * 0.36, 0.31, 0.33, 0.3, brass);
  } else if (dress) {
    const apron = role === 'merra' ? 0xa5825f : 0xe1c7a2;
    cloth.panel(20, 18, (u, v) => {
      const s = 2 * u - 1;
      const y = -24.27 + v * 40.8 + 1.2 * s * s + 0.28 * sin(23 * u);
      const width = 9.37 - 4.64 * v;
      const z =
        y < 3
          ? 12.21 - 6.63 * v - 2.16 * s * s
          : 6.05 + 0.98 * sin((PI * (y - 3)) / 16) - s * s * 0.55;
      const fold = cos(s * 13.4 + 1.9 * v);
      return [width * s, y, z + 0.65 * fold * (1 - v), apron, 0.81 + 0.24 * fold - 0.19 * (1 - v)];
    });
    for (const s of [-1, 1]) {
      belt.profile(
        4.66 * s,
        16.3,
        5.61,
        strap,
        [
          [0, 0.6, 0.67],
          [3.21, 0.67, 0.66, -1.34],
          [4.09, 0.67, 0.66, -3.22],
        ],
        10,
        0,
        s * 0.46,
      );
      belt.oval(4.66 * s, 16.42, 6.51, 0.45, 0.45, 0.21, brass);
    }
    for (let j = 0; j < 5; j++)
      for (const s of [-1, 1])
        belt.oval(s * 0.46, 8.39 + j * 1.52, 7.04, 0.13, 1.06, 0.21, 0x4e2c1f, s * 1.61);
  } else {
    cloth.profile(
      0,
      0,
      0,
      scarf,
      [
        [17.62, 5.91, 6.27, 0, 0.55],
        [19.2, 6.32, 6.09],
        [21.11, 5.37, 4.96],
        [22.64, 3.42, 3.66],
      ],
      19,
      0.078,
    );
    cloth.profile(
      2.4,
      0,
      6.07,
      scarf,
      [
        [10.36, 0.64, 0.37, 0.93],
        [13.2, 1.73, 0.41, 0.69],
        [17.78, 1.02, 0.52],
        [19.79, 1.82, 0.63, -0.6],
      ],
      11,
      0.09,
      -0.16,
    );
    for (const s of [-1, 1]) {
      cloth.panel(6, 12, (u, v) => [
        s * (1.67 + 5.42 * v) + (u - 0.5) * 3.49,
        5.87 + v * 13.41,
        5.79 + 1.16 * sin(v * PI) - 1.96 * v ** 4,
        strap,
        0.44 + 0.66 * sin(u * PI),
      ]);
      for (let j = 0; j < 4; j++)
        belt.oval(s * 2.88, 7.3 + 1.34 * j, 6.38 + j * 0.21, 0.22, 0.23, 0.18, brass);
    }
  }
  const beltDepth = dress ? 7.46 : 6.62;
  belt.profile(
    0,
    0,
    0,
    strap,
    [
      [2.6, 9.36, beltDepth],
      [3.17, 9.46, beltDepth + 0.12],
      [5.41, 8.73, beltDepth],
      [5.67, 8.62, beltDepth - 0.18],
    ],
    24,
  );
  for (const s of [-1, 1]) {
    belt.oval(s * 1.84, 4.22, beltDepth + 0.12, 0.26, 1.44, 0.25, brass);
    belt.oval(0, 4.22 + s * 1.19, beltDepth + 0.12, 2.13, 0.24, 0.28, brass);
  }
  belt.profile(
    7,
    0,
    4.06,
    strap,
    [
      [-2.16, 2.31, 1.42],
      [0, 2.78, 1.84],
      [4.34, 2.12, 1.26],
    ],
    12,
    0.05,
  );
  belt.profile(
    7,
    0,
    4.18,
    0x73432a,
    [
      [1.83, 2.56, 1.96],
      [4.44, 2.46, 1.78],
    ],
    12,
  );
  belt.oval(7, 2.22, 6.16, 0.36, 0.43, 0.28, brass);
  const garment = cloth.finish(trunk);
  if (dress && legs.every((leg) => !leg.visible)) kneelingSkirt(garment, trunk.rotation.x);
  const layers = [fit.head, garment, belt.finish(trunk)];
  const standardMeshes = [trunk, ...arms, ...elbows, ...actor.hands];
  for (const [j, arm] of arms.entries()) {
    const s = j === 0 ? -1 : 1;
    layers.push(palm(actor.hands[j]!, s, sitters[index]![4], original));
    const cuff = new Carving(forge.wool);
    cuff.profile(
      0,
      0,
      0,
      coat ? tint : linen,
      [
        [-11.36, 3.53, 3.59],
        [-9.24, 3.57, 3.63],
        [-8.37, 3.14, 3.27],
        [-4.14, 3.88, 4.01],
        [-1.31, 4.07, 4.29],
        [1.17, 3.64, 3.88],
        [2.63, 2.26, 2.73],
      ],
      20,
      0.051,
      -0.09 * s,
    );
    for (const y of [-10.91, -8.93])
      cuff.profile(
        -0.09 * s * y,
        y,
        0,
        coat ? brass : scarf,
        [
          [0, 3.66, 3.73],
          [0.44, 3.67, 3.76],
        ],
        18,
        0.038,
        -0.09 * s,
      );
    layers.push(cuff.finish(arm));
    const gauntlet = new Carving(forge.hide);
    gauntlet.profile(
      0,
      0,
      0,
      coat ? tint : strap,
      [
        [-9.52, 2.1, 2.34],
        [-8.1, 2.52, 2.61],
        [-5.26, 2.49, 2.68],
        [-2.86, 2.73, 2.85],
      ],
      14,
      0.031,
    );
    gauntlet.profile(
      0,
      0,
      0,
      coat ? tint : linen,
      [
        [-3.13, 2.68, 2.74],
        [-1.19, 2.77, 2.92],
        [0.91, 2.37, 2.61],
      ],
      16,
      0.04,
    );
    gauntlet.profile(0, 0, 0, coat ? brass : dark, [
      [-8.28, 2.61, 2.72],
      [-7.61, 2.59, 2.74],
    ]);
    layers.push(gauntlet.finish(elbows[j]!));
    const boot = new Carving(forge.hide);
    boot.profile(
      0,
      0,
      0,
      strap,
      [
        [-14.99, 3.06, 3.46, 0.84],
        [-12.6, 3.06, 3.32],
        [-8.1, 3.17, 3.35],
        [-5.64, 3.93, 4.16],
        [-2.6, 4.01, 4.13],
      ],
      14,
      0.032,
    );
    for (const y of [-5.64, -3.26])
      boot.profile(0, y, 0, dark, [
        [0, 4.09, 4.34],
        [0.63, 4.09, 4.36],
      ]);
    layers.push(boot.finish(knees[j]!));
  }
  const width =
    role === 'baker'
      ? 0.93
      : role === 'captain'
        ? 0.849
        : role === 'boy'
          ? 0.724
          : role === 'crew'
            ? 0.726 + 0.019 * (actor.i % 5)
            : 0.77;
  let previous: boolean | undefined;
  const standardScale = trunk.scale.x;
  return (hd: boolean, t: number) => {
    if (hd !== previous) {
      for (const mesh of standardMeshes) mesh.material = hd ? hidden : original;
      head.visible = !hd;
      for (const layer of actor.standardSkirts) layer.visible = !hd;
      g.scale.copy(size);
      if (hd) {
        g.scale.x *= width;
        g.scale.z *= 0.839;
      }
      trunk.scale.x = hd && dress ? 0.98 : standardScale;
      for (const layer of layers) {
        layer.visible = hd;
        layer.traverse((m) => {
          if (m instanceof T.Mesh) m.castShadow = m.receiveShadow = true;
        });
      }
      previous = hd;
    }
    if (!hd || !g.visible || !g.parent?.visible) return;
    fit.head.quaternion.copy(head.quaternion);
    fit.expression(t + index * 0.57, sin(t * 1.25 + index * 2.47) * 0.63, true);
  };
}

export function portWardrobe(tools: HarbourWorkshop, redraw: () => void) {
  const forge = armourWorkshop(tools);
  let live = true;
  const texture = new T.TextureLoader().load('/art/seaward/faces.png', () => {
    if (live) redraw();
  });
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  const paint = new T.MeshPhongMaterial({
    map: texture,
    vertexColors: true,
    specular: 0x282322,
    shininess: 14,
    emissiveMap: texture,
    emissive: 0x75706e,
  });
  const hidden = new T.MeshBasicMaterial({ visible: false });
  const looks = tools.residents.map((actor) => {
    const slot =
      actor.role === 'crew' ? (actor.g.userData.portFace ?? 9 + actor.i) : portraits[actor.role];
    return tailor(actor, slot, paint, forge, hidden);
  });
  return {
    forge,
    guard: (index: number) => (trunk: T.Mesh<T.BufferGeometry, T.Material>) =>
      portHead(trunk, 'watch', 23 + (index % 2), paint, forge),
    get ready() {
      return !!texture.image;
    },
    update(hd: boolean, t: number) {
      for (const show of looks) show(hd && !!texture.image, t);
    },
    dispose() {
      live = false;
      for (const show of looks) show(false, 0);
      forge.dispose();
      texture.dispose();
      paint.dispose();
      hidden.dispose();
    },
  };
}
