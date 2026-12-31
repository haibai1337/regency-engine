import * as T from 'three';
import { Carving, type Livery } from './seaward-figures';
import type { HarbourWorkshop } from './seaward-view';
import type { portraitStudy } from './seaward-likeness';
import type { kit } from './seaward-party';

type Actor = ReturnType<HarbourWorkshop['person']>;
type Study = ReturnType<typeof portraitStudy>;
type Gear = ReturnType<typeof kit>;
const { cos, sin, abs, PI } = Math;

// A shared, mottled finish for the whole party. This is relief and specular
// wear in local space, so light rakes across the object when a joint turns.
export function armourWorkshop(tools: HarbourWorkshop) {
  const patina = tools.canvasMap(192, 192, (c) => {
    c.fillStyle = '#dedbd6';
    c.fillRect(0, 0, 192, 192);
    for (let i = 0; i < 3300; i++) {
      const x = (i * 127) % 193,
        y = (i * i * 73 + i * 19) % 197;
      const r = 0.46 + (i % 19) * 0.18;
      c.beginPath();
      c.ellipse(x, y, r * 1.6, r, cos(i), 0, 2 * PI);
      c.fillStyle = i % 4 ? '#473c3015' : '#ffffff65';
      c.fill();
    }
    for (let i = 0; i < 225; i++) {
      const x = (i * 53) % 193,
        y = (i * 67) % 197;
      c.lineWidth = 0.48 + (i % 3) * 0.22;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + 2 + 13 * sin(i), y + 9 * cos(i * 7.3));
      c.strokeStyle = i % 2 ? '#ffffff90' : '#18120d5a';
      c.stroke();
    }
  });
  const mail = tools.canvasMap(128, 128, (c) => {
    c.fillStyle = '#171719';
    c.fillRect(0, 0, 128, 128);
    for (let j = -1; j < 17; j++)
      for (let i = -1; i < 9; i++) {
        const x = i * 16 + (j & 1) * 8,
          y = j * 8;
        c.lineWidth = 2.7;
        c.beginPath();
        c.ellipse(x, y, 7, 5.1, 0.42, 0, 2 * PI);
        c.strokeStyle = '#888681';
        c.stroke();
        c.beginPath();
        c.ellipse(x, y, 7, 5.1, 0.42, 3.54, 5.65);
        c.strokeStyle = '#e2e0d9';
        c.stroke();
      }
  });
  for (const map of [mail, patina]) {
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.anisotropy = 4;
  }
  mail.repeat.set(3.55, 3.8);
  const metal = new T.MeshPhongMaterial({
    vertexColors: true,
    map: patina,
    bumpMap: patina,
    bumpScale: 0.19,
    specularMap: patina,
    specular: 0xc2c5cc,
    shininess: 26,
  });
  const hide = new T.MeshPhongMaterial({
    vertexColors: true,
    map: patina,
    bumpMap: patina,
    bumpScale: 0.28,
    specular: 0x493227,
    shininess: 15,
  });
  const links = new T.MeshPhongMaterial({
    map: mail,
    color: 0xb8b8b2,
    specularMap: mail,
    specular: 0x989899,
    shininess: 14,
    bumpMap: mail,
    bumpScale: 0.14,
  });
  const wool = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, map: patina });
  return {
    metal,
    hide,
    wool,
    links,
    dispose() {
      [metal, hide, wool, links, mail, patina].forEach((m) => m.dispose());
    },
  };
}
type Forge = ReturnType<typeof armourWorkshop>;

function mantle(actor: Actor, body: Livery, gear: Gear, forge: Forge) {
  const cloth = new Carving(forge.wool);
  const knight = body.style === 'crown',
    elf = body.style === 'elf',
    robe = body.style === 'braid';
  const l = gear.cloak ? 23 : knight ? 18 : elf ? 11 : robe ? 14 : 15;
  const border = elf ? 0x998fa9 : knight ? 0xbb914e : 0xb2a080;
  // Cut on the bias. The top rests across the shoulder blades. The cloth
  // opens out into heavier, darker folds toward the hem.
  const point = (
    u: number,
    v: number,
    tint: number,
    offset: number,
  ): [number, number, number, number, number] => {
    const f = 1 - v,
      s = 1 - 2 * u;
    const a = PI * (5.2 * s + 0.19 * f + 0.28 * sin(s * 4.4) * f);
    const fold = cos(a) + 0.4 * sin(2 * a + 0.76);
    const x = s * (8.92 + 2.6 * f + 2.35 * f * f) + 0.72 * sin(4 * v) + f * 1.3;
    const y =
      19.84 - f * (l + 19.84) - s * s * (1.9 + f * 2.9) + 1.07 * fold * f * f + 1.47 * s * f;
    const z = -6.66 - f * (3.28 + 4.4 * f) + s * s * (2.21 - f) - fold * (0.68 + 0.96 * f) - offset;
    return [x, y, z, tint, (0.77 + 0.3 * fold + 0.14 * sin(a * 0.44)) * (0.73 + v * 0.52)];
  };
  cloth.panel(40, 12, (u, v) => point(u, v, body.tunic, 0));
  for (const start of [0.026, 0.076])
    cloth.panel(40, 1, (u, v) => point(u, start + v * (start < 0.05 ? 0.022 : 0.01), border, 0.18));
  for (const start of [0.022, 0.955])
    cloth.panel(1, 12, (u, v) => point(start + u * 0.019, v, border, 0.19));
  // Mount the strap on the folds and swing everything from the shoulders.
  cloth.panel(4, 38, (u, v) =>
    point(
      0.082 + v * 0.733 + 0.078 * u,
      0.54 + v * 0.42 - u * 0.027,
      u === 0 || u === 1 ? 0x996c40 : 0x432819,
      0.28,
    ),
  );
  const cape = cloth.finish(actor.trunk, 0, 19, -6.7);
  cape.geometry.translate(0, -19, 6.7);
  // Weather collar and the leather baldric across it. Each end disappears
  // under the corresponding pauldron or the belt.
  const yoke = new Carving(forge.hide);
  for (let j = 0; j < (knight ? 3 : 2); j++) {
    yoke.panel(22, 4, (u, v) => {
      const s = 1 - 2 * u,
        f = 1 - v;
      return [
        s * (9.6 - j * 1.85 + 1.6 * f),
        18 + j * 1.96 - 3.1 * f + 2.1 * s * s,
        -8.24 - j * 0.3 + 2.73 * s * s + 1.22 * v * v,
        knight ? 0x322827 : 0x583f30,
        0.64 + 0.43 * v,
      ];
    });
  }
  yoke.finish(actor.trunk);
  return cape;
}

export function outfit(actor: Actor, body: Livery, gear: Gear, forge: Forge, painting?: Study) {
  const { armor } = gear,
    { metal, hide, links } = forge;
  const elf = body.style === 'elf',
    knight = body.style === 'crown',
    robe = body.style === 'braid';
  const heavy = [5, 6, 7, 10].includes(armor),
    leather = armor === 14;
  const trim = elf ? 0xc0b5ac : knight ? 0xb68542 : 0xaea086;
  const steel = leather ? 0x834f33 : elf ? 0x898491 : knight ? 0x585963 : 0x949399;
  const shadow = leather ? 0x311f18 : 0x302d2e;
  const band = new Carving(metal),
    belt = new Carving(hide);
  belt.profile(
    0,
    0,
    0,
    0x5d3925,
    [
      [2.71, 9.21, 5.91],
      [3.18, 9.28, 6.13],
      [5.74, 8.71, 5.85],
      [6.06, 8.52, 5.69],
    ],
    24,
  );
  for (const s of [-1, 1]) {
    band.profile(
      s * 1.92,
      0,
      6.19,
      trim,
      [
        [2.98, 0.26, 0.26],
        [5.81, 0.27, 0.26],
      ],
      6,
    );
    band.profile(
      0,
      0,
      6.14,
      trim,
      [
        [4.41 + s * 1.32 - 0.18, 2.1, 0.36],
        [4.41 + s * 1.32 + 0.18, 2.1, 0.36],
      ],
      6,
    );
    for (let j = 0; j < 4; j++)
      band.oval((3.36 + j * 1.19) * s, 4.41, 5.69 - 0.24 * j * j, 0.24, 0.25, 0.29, trim);
  }
  band.oval(0, 4.42, 6.25, 1.24, 0.86, 0.44, elf ? 0x245137 : 0x664029);
  belt.profile(
    7.43,
    0,
    3.66,
    0x503120,
    [
      [-1.28, 2.3, 1.37],
      [0, 2.66, 1.46],
      [4.36, 2.35, 1.22],
    ],
    10,
  );
  belt.profile(
    7.43,
    0,
    3.66,
    0x75472e,
    [
      [2.19, 2.59, 1.59],
      [4.42, 2.49, 1.38],
    ],
    10,
  );
  band.oval(7.4, 2.49, 5.16, 0.43, 0.43, 0.24, trim);
  belt.finish(actor.trunk);
  if (armor) {
    // All plate types share the waist and shoulder anchors. The front is
    // convex, with a forged central ridge and a rolled, overhanging edge.
    const shell = new Carving(leather ? hide : metal);
    shell.profile(
      0,
      0,
      0,
      steel,
      [
        [5.66, 8.49, 5.64, 0, 0.57],
        [6.15, 8.61, 5.78],
        [10, 9, 5.9],
        [14.2, 10.06, 6.49, 0.16],
        [17.71, 10.23, 5.8],
        [19.63, 9.01, 5.16],
        [21.21, 4.68, 3.85],
      ],
      24,
    );
    const painted = painting?.armor === armor ? painting : undefined;
    const front = new Carving(painted?.enamel ?? (leather ? hide : metal));
    const [top, bottom, half] = painted?.chest ?? [0, 0, 0];
    front.panel(32, 18, (u, v) => {
      const angle = (u - 0.5) * 2.52,
        s = sin(angle);
      const girth = 8.34 + 2.2 * sin(v * 2.15) - v ** 6 * 1.96;
      const center = 1 - abs(s);
      const x = girth * s;
      const y = 6.01 + 13.99 * v - (1 - v) * 0.73 * center + v ** 4 * (1.09 * s * s - 0.46);
      const z =
        cos(angle) * (5.94 + 1.39 * sin(PI * v) - 1.21 * v ** 5 + 0.82 * center ** 6) + 0.24;
      const light = (0.72 + 0.59 * cos(angle)) * (0.89 + 0.22 * sin(v * PI));
      return [
        x,
        y,
        z,
        painted ? 0xffffff : steel,
        light,
        painted ? (128 + s * half) / 256 : undefined,
        painted ? 1 - (bottom + (top - bottom) * v) / 400 : undefined,
      ];
    });
    front.finish(actor.trunk);
    for (let i = 0; i < (heavy ? 3 : 1); i++) {
      const w = 9.83 + i * 0.47,
        d = 6.55 + i * 0.39;
      shell.profile(
        0,
        0.57 - i * 2.12,
        0,
        steel,
        [
          [0, w, d, 0, 0.52],
          [0.33, w + 0.19, d + 0.05, 0, 1.6],
          [0.72, w, d],
          [2.46, w - 0.67, d - 0.47, 0, 0.58],
        ],
        20,
      );
    }
    shell.finish(actor.trunk);
    if (robe && leather) {
      const skirt = new Carving(forge.wool);
      skirt.profile(
        0,
        0,
        0,
        body.tunic,
        [
          [-22, 13.43, 10.9, 0, 0.72],
          [-20, 13.06, 10.68],
          [-8, 10.72, 8.25],
          [3, 8.86, 6.16],
        ],
        32,
        0.101,
      );
      for (const y of [-21.2, -19.93])
        skirt.profile(
          0,
          y,
          0,
          trim,
          [
            [0, 13.44, 11.02],
            [0.32, 13.45, 11.03],
          ],
          32,
          0.106,
        );
      skirt.finish(actor.g, 0, 32).name = 'overgown';
    }
    actor.arms.forEach((v, i) => {
      const side = i * 2 - 1;
      if (heavy || armor === 17 || armor === 12) v.material = links;
      const plates = new Carving(leather ? hide : metal);
      for (let j = 0; j < (heavy ? 3 : leather ? 1 : 2); j++) {
        const w = (knight ? 5.36 : leather ? 3.93 : elf ? 4.36 : 4.93) - 0.37 * j;
        const h = j === 0 ? (heavy ? 4 : 2.86) : 1.54;
        // Segmented, peaked pauldrons. The lower lames sit further out
        // on the sleeve and narrow towards the elbow.
        const ox = side * 0.62 * j,
          oy = -j * 2.85;
        plates.profile(
          ox,
          oy,
          0,
          steel,
          [
            [-2.46, w, w * 1.02, 0, 0.43],
            [-2.2, w + 0.19, w * 1.04, 0, 1.48],
            [-1.6, w, w],
            [0, w * 0.95, w * 0.95],
            [h * 0.59, w * 0.77, w * 0.8],
            [h, w * 0.34, w * 0.38, 0, 1.52],
          ],
          12,
          0.026,
          -side * 0.28,
        );
        plates.profile(
          ox,
          oy,
          0,
          trim,
          [
            [-2.17, w + 0.26, w * 1.06],
            [-1.83, w + 0.29, w * 1.08],
          ],
          12,
          0,
          -side * 0.28,
        );
        for (let k = -2; k <= 2; k++) {
          const a = k * 0.62;
          plates.oval(ox + 0.27 * side + sin(a) * w, oy - 1.11, cos(a) * w, 0.21, 0.23, 0.22, trim);
        }
      }
      plates.finish(v);
      const cuff = new Carving(heavy ? metal : hide);
      cuff.profile(
        0,
        0,
        0,
        heavy ? steel : 0x674331,
        [
          [-9.35, 2.2, 2.14],
          [-7.84, 2.6, 2.67],
          [-3.13, 2.99, 2.97],
          [-1.33, 3, 2.92],
        ],
        12,
        0.048,
      );
      for (const y of [-8.42, -3.39]) {
        const r = y < -6 ? 2.54 : 3.02;
        cuff.profile(0, y, 0, shadow, [
          [0, r, r],
          [0.95, r + 0.16, r + 0.1],
        ]);
        cuff.oval(side * (r - 0.24), y + 0.51, 1.21, 0.4, 0.43, 0.33, trim);
      }
      cuff.finish(actor.elbows[i]!);
      // Separate cuisses, knee cops and toe plates stay on their own joints.
      if (heavy) {
        const thigh = new Carving(metal);
        thigh.profile(
          0,
          0,
          0,
          steel,
          [
            [-13.84, 3.37, 3.6, 0, 0.6],
            [-13.51, 3.58, 3.82, 0, 1.57],
            [-10.2, 3.92, 4.23],
            [-7.66, 4.21, 4.76],
            [-6.12, 4.24, 4.86, 0, 0.64],
          ],
          14,
          0.019,
        );
        thigh.profile(0, 0, 0, 0x483025, [
          [-10.39, 4.02, 4.52],
          [-9.21, 4.22, 4.67],
        ]);
        thigh.oval(2.1 * side, -9.76, 3.94, 0.49, 0.46, 0.31, trim);
        thigh.finish(actor.legs[i]!);
      }
      const boot = new Carving(heavy ? metal : hide);
      for (let j = 0; j < 3; j++) {
        const z = 1.6 + j * 2.15,
          w = 3.12 - j * 0.14;
        boot.profile(
          0,
          0,
          z,
          heavy ? steel : 0x583625,
          [
            [-1.42, w, 2.84, 0, 0.52],
            [-0.4, w + 0.16, 2.99],
            [1.84 - j * 0.25, w * 0.91, 2.1],
            [2.97 - 0.44 * j, w * 0.67, 1.67, -0.65, 1.4],
          ],
          12,
        );
      }
      boot.finish(actor.feet[i]!);
      const greave = new Carving(heavy ? metal : hide);
      greave.profile(
        0,
        0,
        0,
        heavy ? steel : 0x523021,
        [
          [-13.47, 2.94, 3.16, 0.37, 0.61],
          [-12.68, 3.12, 3.31],
          [-9.64, 3, 3.02],
          [-4.8, 3.82, 4.12],
          [-2.33, 3.91, 4.03, 0, 0.76],
        ],
        12,
        0.045,
      );
      greave.profile(0, 0, 0, shadow, [
        [-4.8, 3.94, 4.24],
        [-3.94, 3.97, 4.27],
      ]);
      if (heavy) {
        greave.profile(
          0,
          0,
          0,
          steel,
          [
            [-3.1, 3.8, 4.2],
            [-0.5, 3.6, 4],
            [1.63, 3.31, 3.6],
          ],
          12,
        );
        greave.profile(
          0,
          0,
          3.43,
          steel,
          [
            [-3.61, 0.87, 0.46],
            [-1.21, 3.18, 1.7],
            [0.48, 3.12, 1.62],
            [1.71, 1.94, 1.04],
          ],
          8,
        );
        for (const s of [-1, 1]) greave.oval(s * 2.52, -0.41, 4.28, 0.29, 0.3, 0.28, trim);
      }
      greave.finish(actor.knees[i]!);
    });
  }
  band.profile(
    0,
    0,
    0,
    armor && !leather ? shadow : body.tunic,
    [
      [18.52, 6.95, 5.73],
      [20.33, 5.67, 4.73],
      [21.97, 4, 3.68],
      [22.47, 3.9, 3.66],
    ],
    24,
  );
  band.profile(
    0,
    0,
    0,
    trim,
    [
      [21.93, 4.16, 3.79],
      [22.27, 4.09, 3.79],
    ],
    20,
  );
  band.finish(actor.trunk);
  return mantle(actor, body, gear, forge);
}
