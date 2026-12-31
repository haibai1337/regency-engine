import * as T from 'three';
import type { TowerState } from '../core/adventure-malentor';
import type { HarbourWorkshop } from './seaward-view';
import type { portWardrobe } from './seaward-residents';
import { Carving, type Livery } from './seaward-figures';
import { weapons } from './seaward-party';

type Wardrobe = ReturnType<typeof portWardrobe>;
type Foe = TowerState['foes'][number];
type Pose = (foe: Foe, t: number, cycle: number) => boolean;
const { sin, cos, PI } = Math;
const { smoothstep } = T.MathUtils;

// Derived silhouettes and colours of the two Seaward THINGS. The original
// sequence still supplies the clock. There are no independent combat events.
function watchman(
  root: T.Group,
  tools: HarbourWorkshop,
  wardrobe: Wardrobe,
  variant: number,
): Pose {
  const { forge } = wardrobe;
  const brass = 0xcb9b55,
    indigo = variant % 2 ? 0x42347e : 0x393e85,
    leather = 0x5d3520;
  const uniform: Livery = {
    style: 'short',
    armed: true,
    hair: 0x34251f,
    tunic: indigo,
    scarf: brass,
    skin: variant % 2 ? 0xb26f52 : 0x995d40,
    likeness: wardrobe.guard(variant),
  };
  const man = tools.person(root, 0, 0, 'crew', 0, uniform);
  const { g, trunk, head, arms, elbows, legs, knees, feet } = man;
  const sword = weapons(
    man,
    uniform,
    { weapon: 11, armor: 17, shield: false, cloak: false, relic: false },
    forge.metal,
  )!;
  g.scale.set(0.94, 1.16, 0.98);
  head.scale.x = 1.04;
  head.scale.z = 1.16;
  const mail = new Carving(forge.links);
  mail.profile(
    0,
    0,
    0,
    0xa2a4ac,
    [
      [17.71, 8.65, 5.48],
      [19.42, 8.52, 5.28],
      [20.39, 6.88, 5.13],
      [21.57, 4.91, 4.51],
      [23.68, 3.64, 3.06, -0.46],
    ],
    24,
    0.029,
  );
  mail.profile(
    0,
    0,
    0,
    0x939099,
    [
      [-10.1, 12.02, 9.68, 0, 0.57],
      [-9.2, 11.87, 9.45],
      [1.26, 9.5, 6.22],
    ],
    28,
    0.061,
  );
  mail.finish(trunk);
  const cloth = new Carving(forge.wool);
  cloth.profile(
    0,
    0,
    0,
    indigo,
    [
      [-8.23, 12.25, 9.65],
      [-6, 11.94, 9.05],
      [3, 8.41, 5.97],
      [5.3, 8.01, 5.7],
      [9.1, 9.24, 5.91],
      [14.5, 10.01, 6.43],
      [17.31, 9.91, 5.63],
    ],
    28,
    0.078,
  );
  cloth.profile(
    0,
    0,
    0,
    brass,
    [
      [-8.26, 12.39, 9.77],
      [-7.41, 12.24, 9.58],
    ],
    28,
    0.076,
  );
  // A scalloped shoulder mantle over the coif.
  cloth.panel(56, 18, (u, v) => {
    const a = 2 * PI * u,
      flute = cos(13 * a + v * 1.6),
      f = 1 + flute * 0.044;
    return [
      sin(a) * (14.8 - 7.61 * v ** 2) * f,
      12.31 + 2.6 * sin(a) ** 2 + v * (8.07 - 2.6 * sin(a) ** 2),
      cos(a) * (7.82 - v * 2.04) * f,
      v < 0.065 || v > 0.97 ? brass : indigo,
      0.82 + 0.2 * flute,
      u * 5,
      v,
    ];
  });
  cloth.finish(trunk);
  const belt = new Carving(forge.hide);
  belt.profile(
    0,
    0,
    0,
    leather,
    [
      [3, 8.84, 6.33],
      [3.3, 9, 6.41],
      [6.06, 8.72, 6.24],
      [6.38, 8.51, 6.17],
    ],
    24,
  );
  belt.oval(7, 1.78, 4.73, 2.24, 3.98, 1.93, leather, 0.15);
  belt.finish(trunk);
  const fasteners = new Carving(forge.metal);
  fasteners.oval(0, 17.42, 6.82, 1.39, 1.41, 0.42, brass);
  fasteners.oval(0, 17.42, 7.16, 0.9, 0.94, 0.26, 0x56352a);
  fasteners.oval(0, 17.42, 7.38, 0.38, 0.38, 0.17, 0xefce89);
  fasteners.oval(0, 4.65, 6.44, 2.42, 1.77, 0.4, brass);
  fasteners.oval(0, 4.65, 6.73, 1.73, 1.14, 0.19, 0x36282a);
  fasteners.oval(0, 4.65, 6.89, 0.35, 1.31, 0.22, brass);
  for (let i = -4; i <= 4; i++)
    fasteners.oval(8.87 * sin(i * 0.32), 4.63, 6.45 * cos(i * 0.32), 0.23, 0.23, 0.23, brass);
  fasteners.finish(trunk);
  for (let j = 0; j < 2; j++) {
    legs[j]!.geometry.scale(0.9, 1, 0.88);
    const arm = arms[j]!,
      side = j ? 1 : -1;
    const sleeve = new Carving(forge.links);
    sleeve.profile(
      0,
      0,
      0,
      0xbfb8b2,
      [
        [-10.15, 3.48, 3.61],
        [-7.04, 3.52, 3.67],
        [-4.82, 3.81, 4.13],
        [0, 3.97, 4.17],
        [2.46, 2.34, 2.94],
      ],
      18,
      0.06,
      -0.09 * side,
    );
    sleeve.finish(arm);
    const boot = new Carving(forge.hide);
    boot.profile(
      0,
      0,
      0,
      leather,
      [
        [-14.5, 3.09, 3.61, 0.68],
        [-11.31, 3.08, 3.73],
        [-6.3, 3.79, 4.04],
        [-3.1, 3.94, 4.27],
        [-0.8, 3.86, 3.9],
      ],
      20,
      0.046,
    );
    for (const s of [-1, 1])
      boot.panel(4, 28, (u, v) => {
        const a = v * PI * 3.94 * s;
        return [
          (3.38 + v * 0.81) * sin(a),
          -12.31 + 9.84 * v + u * 0.74,
          (3.94 + v * 0.55) * cos(a),
          0xaa7643,
          0.65 + 0.38 * sin(u * PI),
          u,
          v,
        ];
      });
    boot.finish(knees[j]!);
    const vambrace = new Carving(forge.metal);
    vambrace.profile(
      0,
      0,
      0,
      0x6d6465,
      [
        [-9.34, 2.88, 2.96],
        [-3.3, 3.74, 3.9],
        [-1.42, 3.63, 3.86],
      ],
      16,
    );
    for (const [y, r] of [
      [-9.36, 3.14],
      [-2.2, 3.99],
    ] as const)
      vambrace.profile(0, y, 0, brass, [
        [0, r, r],
        [0.65, r, r],
      ]);
    vambrace.finish(elbows[j]!);
  }
  g.traverse((o) => {
    if (o instanceof T.Mesh) o.castShadow = o.receiveShadow = true;
  });
  const contact = new T.Mesh(
    new T.PlaneGeometry(43, 39),
    new T.MeshBasicMaterial({
      map: tools.glow,
      color: 0x0d0a11,
      transparent: true,
      opacity: 0.87,
      depthWrite: false,
    }),
  );
  contact.rotation.x = -PI / 2;
  contact.raycast = () => {};
  root.add(contact);
  return (foe, t, cycle) => {
    const down = foe.action === 'dead' ? smoothstep(cycle, 0.04, 0.96) : 0;
    const stride = foe.action === 'move' ? sin(2 * PI * cycle) : 0;
    const block = foe.action === 'defend' ? sin(cycle * PI) : 0;
    const slash = foe.action === 'attack' ? sin(cycle * PI) : 0;
    const swing = slash * smoothstep(cycle, 0.21, 0.66);
    const recoil = slash - swing;
    const breath = 0.024 * sin(t * 2.83 + variant) * (1 - down);
    const hip = 31.86 - 1.95 * Math.abs(stride) - block * 3.3 - swing * 2.4 - 3 * sin(down * PI);
    // Pivot through the hips, leaving the body centred on its ground point.
    contact.position.set(0, 0.51, -3 * down);
    contact.scale.y = 1 + down * 1.63;
    g.rotation.x = (-PI / 2) * down;
    g.position.set(0, down * 7.37, hip * g.scale.y * sin((down * PI) / 2));
    trunk.position.y = hip;
    trunk.rotation.set(
      breath + 0.14 * Math.abs(stride) + swing * 0.39 + block * 0.11,
      0.12 * stride - 0.44 * recoil + 0.5 * swing,
      down * 0.075,
    );
    head.rotation.set(-trunk.rotation.x * 0.72, -trunk.rotation.y * 0.64 + breath, down * 0.32);
    man.expression(t + variant, breath * 12, foe.hp > 0);
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      const leg = legs[i]!,
        knee = knees[i]!,
        arm = arms[i]!,
        fore = elbows[i]!;
      leg.position.y = hip;
      const z = side * (9.6 * stride + 3.45 * block - 6.64 * swing + 1.52);
      const lift = foe.action === 'move' ? Math.max(0, side * cos(2 * PI * cycle)) * 3.6 : 0;
      const reach = hip - 2.53 - lift;
      const bend = Math.acos(
        T.MathUtils.clamp(
          (reach ** 2 + z ** 2 - 15.08 ** 2 - 14.42 ** 2) / (2 * 15.08 * 14.42),
          -1,
          1,
        ),
      );
      leg.rotation.set(
        -Math.atan2(z, reach) - Math.atan2(14.42 * sin(bend), 15.08 + 14.42 * cos(bend)),
        0,
        side * (0.1 + down * 0.047),
      );
      knee.rotation.x = bend;
      feet[i]!.rotation.x = -leg.rotation.x - bend;
      arm.rotation.set(
        -0.15 +
          0.27 * side * stride -
          (i ? 0.3 * slash + block * 1.1 : 1.88 * recoil + 1.36 * swing + 0.92 * block),
        i ? -block * 0.41 : 0.38 * swing + 0.33 * block,
        side * (0.16 + down * 0.71 + 0.29 * recoil),
      );
      fore.rotation.x =
        -0.37 - (i ? 0.42 * block : 0.34 + recoil * 0.55 + block * 0.58 - 0.41 * swing);
      if (!i) {
        sword.rotation.set(
          -arm.rotation.x -
            fore.rotation.x -
            trunk.rotation.x +
            1.18 -
            1.76 * recoil +
            0.97 * swing -
            1.13 * block +
            down * 0.64,
          0,
          0.18 - 1.01 * block + (foe.alternate ? 0.68 : -0.36) * slash,
        );
        if (down > 0) {
          // The wrist yields as it hits the ground. Lay the blade along the
          // paving instead of leaving it aimed upwards after the fall.
          const rest = new T.Quaternion().setFromEuler(new T.Euler(0, 0, 1.87));
          for (const joint of [g, trunk, arm, fore, man.hands[0]!])
            rest.premultiply(joint.quaternion.clone().invert());
          sword.quaternion.slerp(rest, down);
        }
      }
    }
    return true;
  };
}

// The high collar, flared points, split sleeves and long, torn train
// follow the source sprite. Movement of the lower hem lags the shoulders.
function apparition(root: T.Group, wardrobe: Wardrobe): Pose {
  const body = new T.Group();
  root.add(body);
  const velvet = new T.MeshPhongMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.87,
    side: T.DoubleSide,
    shininess: 14,
    specular: 0x493f60,
    emissive: 0x080615,
    map: wardrobe.forge.wool.map,
  });
  // Give the folds a cool grazing light, even in the recesses of the quay.
  // Keep the source opacity, tone mapping and distance fog.
  velvet.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float rim = 1.0 - clamp(abs(dot(normal,normalize(vViewPosition))),0.0,1.0);
       outgoingLight += vec3(0.054,0.102,0.18)*pow(rim,2.4);
       #include <opaque_fragment>`,
    );
  };
  const flame = new T.MeshBasicMaterial({ vertexColors: true, transparent: true });
  const black = 0x14101c,
    slate = 0x352e46,
    edge = 0x726775;
  const mantle = new Carving(velvet);
  mantle.profile(
    0,
    0,
    0,
    black,
    [
      [33, 8.94, 7.3],
      [39, 8.25, 5.67],
      [49, 10.22, 7.4],
      [54, 13.55, 7.24],
      [58, 8.91, 5.66],
      [60, 5.27, 5.09],
    ],
    28,
    0.084,
  );
  mantle.profile(
    0,
    0,
    0,
    slate,
    [
      [34, 9.42, 7.13],
      [36, 9.21, 6.81],
      [38, 8.75, 6.64],
    ],
    24,
    0.075,
  );
  for (const s of [-1, 1]) {
    mantle.profile(
      6.39 * s,
      54,
      0,
      slate,
      [
        [-5.21, 5.73, 6.42],
        [0, 9.76, 7.57],
        [3.3, 8.37, 6.66],
        [6.62, 4.14, 4.48],
        [9.87, 0.17, 0.21],
      ],
      16,
      0.052,
      s * 0.68,
    );
    mantle.panel(20, 18, (u, v) => {
      const x = 1.37 + u * 12.47,
        arch = v * 6.86 + 0.048 * x * x;
      return [
        s * x,
        48 + arch,
        7.69 - 0.017 * x * x + sin(arch * 2) * 0.45,
        v > 0.94 ? edge : slate,
        0.68 + 0.31 * cos(arch * 2),
      ];
    });
  }
  mantle.finish(body);
  const cowl = new Carving(velvet);
  cowl.profile(
    0,
    0,
    0,
    black,
    [
      [-7.74, 4.31, 4.69],
      [-3.29, 5.34, 6.23],
      [1.84, 5.68, 6.62],
      [4.12, 4.26, 5.72],
      [6.11, 1.26, 2.48, -1.47],
    ],
    24,
    0.043,
  );
  for (const s of [-1, 1]) {
    cowl.panel(10, 24, (u, v) => {
      const a = 2 * PI * u,
        r = 2.33 * (1 - v) + 0.05;
      return [
        s * (4.24 + sin(v * PI * 0.85) * 4.73) + r * sin(a),
        -1.6 + 12.61 * v,
        r * cos(a) - v * 3.1,
        slate,
        0.78 + 0.24 * cos(v * 55),
      ];
    });
    cowl.panel(6, 15, (u, v) => {
      const x = 0.16 + 4.9 * v;
      return [
        x * s,
        0.04 + v * 2.35 + u * 1.6,
        6.94 - 0.113 * x * x + sin(u * PI) * 0.33,
        slate,
        0.8 + u * 0.38,
      ];
    });
  }
  const hood = cowl.finish(body, 0, 64.7, 1.84);
  const eyes = new Carving(flame);
  for (const s of [-1, 1]) {
    eyes.oval(2.07 * s, -0.41, 6.44, 1.24, 0.44, 0.48, 0xff8c10, 1.21 * s);
    eyes.oval(1.94 * s, -0.38, 6.73, 0.67, 0.3, 0.42, 0xffed96, 1.21 * s);
  }
  eyes.finish(hood);
  const arms = [-1, 1].map((s) => {
    const sleeve = new Carving(velvet);
    sleeve.profile(
      0,
      0,
      0,
      black,
      [
        [-16.1, 4.43, 4.42],
        [-12.42, 3.54, 4.11],
        [-6.85, 4.57, 4.54],
        [1.92, 4.11, 4.21],
      ],
      20,
      0.11,
    );
    const arm = sleeve.finish(body, 12.12 * s, 54, 0);
    const cuff = new Carving(velvet);
    cuff.panel(42, 12, (u, v) => {
      const a = u * 2 * PI,
        r = (7 - v * 3.22) * (1 + sin(a * 9) * 0.1);
      return [
        r * sin(a),
        -(1 - v) * (14.29 + sin(a * 7) + 3.7 * (1 - cos(a))),
        r * cos(a),
        v < 0.064 ? edge : slate,
        0.8 + 0.17 * sin(a * 9 + v * 2),
        u * 2,
        v,
      ];
    });
    cuff.profile(
      0,
      0,
      0,
      black,
      [
        [-16.32, 1.84, 1.91],
        [-11.47, 2.41, 2.47],
        [-1.28, 3.75, 3.77],
      ],
      16,
      0.05,
    );
    cuff.oval(0, -17.61, 0, 2.43, 3.46, 1.74, slate);
    for (let i = -2; i <= 2; i++) {
      const d = (i === -2 ? 2.45 : 0) + 0.37 * i * i;
      cuff.profile(
        i * 1.32 * s,
        -19.12 + d,
        0,
        edge,
        [
          [-7.18, 0.06, 0.07, 2.85],
          [-5, 0.44, 0.46, 0.91],
          [-3.88, 0.64, 0.68, 0.38],
          [-1.75, 0.68, 0.73],
          [0, 0.73, 0.77],
        ],
        8,
        0,
        -0.17 * i * s,
      );
    }
    const fore = cuff.finish(arm, 0, -14.13, 0);
    return { arm, fore, s };
  });
  const skirts = new Carving(velvet);
  for (let i = 0; i < 14; i++) {
    skirts.panel(10, 14, (u, v) => {
      const a = ((i + u * 1.07) * PI) / 7,
        fold = 0.9 * PI * u + v * 2.84 + i * 1.63;
      const r = 14.85 - v * 6.11 + sin(fold * 2.4) * 1.13;
      const tear = 3.46 * sin(i * 7.7) + 2.12 * cos(u * PI * 3) + 8.7 * Math.abs(u - 0.49);
      return [
        r * sin(a),
        35.81 * v + (1 - v) * (2.68 + tear),
        0.84 * r * cos(a) - 5 * (1 - v) ** 2,
        i % 3 ? black : slate,
        0.83 + 0.25 * sin(fold * 2.4),
        u,
        v * 2,
      ];
    });
  }
  const train = skirts.finish(body);
  const attr = train.geometry.getAttribute('position'),
    base = attr.clone();
  train.frustumCulled = false;
  return (foe, t, cycle) => {
    const down = foe.action === 'dead' ? cycle : 0;
    if (down >= 1) return false;
    const cast = foe.action === 'attack' ? sin(cycle * PI) : 0;
    const recoil = foe.action === 'defend' ? sin(cycle * PI) : 0;
    const reach = cast * smoothstep(cycle, 0.26, 0.73);
    const glide = foe.action === 'move' ? 1 : 0;
    const wind = sin(t * 2.7);
    body.position.set(0, 4.4 + wind * 1.83 - down * 12, 0);
    body.rotation.set(
      0.081 * glide + reach * 0.18 - 0.13 * recoil,
      sin(t * 1.93) * 0.046,
      0.024 * wind,
    );
    body.scale.set(1 - 0.68 * down, 1 - 0.69 * down, 1 - 0.65 * down);
    velvet.opacity = (0.81 + 0.036 * wind) * (1 - down);
    flame.opacity = 1 - down;
    hood.rotation.set(0.17 - 0.32 * cast + down * 0.7, -0.079 * wind, 0.1 * sin(t * 1.26));
    for (const { arm, fore, s } of arms) {
      const offset = sin(t * 2.74 + s * 1.26);
      arm.rotation.set(
        -0.88 - 1.52 * cast + reach * 0.98 - 0.15 * offset,
        -s * (0.1 + 0.14 * reach),
        s * (0.41 + 0.28 * cast + recoil * 0.37 + offset * 0.087 + 0.46 * down),
      );
      fore.rotation.set(-1.29 + 0.43 * cast + 0.67 * reach + 0.19 * offset, 0.24 * s, 0.16 * s);
    }
    for (let i = 0; i < attr.count; i++) {
      const x = base.getX(i),
        y = base.getY(i),
        z = base.getZ(i),
        w = (1 - y / 36) ** 2;
      const wave = t * 3.9 + x * 0.23 + z * 0.27 + y * 0.11;
      attr.setXYZ(
        i,
        x + 2.42 * w * sin(wave),
        y + 2.4 * w * cos(wave),
        z + w * (2.3 * cos(wave) - 8 * glide),
      );
    }
    attr.needsUpdate = true;
    train.geometry.computeVertexNormals();
    return true;
  };
}

export function harbourOpponents(scene: T.Scene, tools: HarbourWorkshop, wardrobe: Wardrobe) {
  const models = new Map<number, { root: T.Group; pose: Pose }>();
  return {
    present(
      index: number,
      type: number,
      foe: Foe,
      ground: number,
      facing: number,
      t: number,
      elapsed: number,
      duration: number,
      shown: boolean,
      hd: boolean,
    ) {
      let model = models.get(index);
      if (!hd || !shown || (type === 68 && !wardrobe.ready)) {
        if (model) model.root.visible = false;
        return false;
      }
      if (!model) {
        const root = new T.Group();
        root.name = 'Seaward foe ' + foe.thing;
        const pose =
          type === 68
            ? watchman(root, tools, wardrobe, foe.thing % 2)
            : type === 136
              ? apparition(root, wardrobe)
              : undefined;
        if (!pose) return false;
        scene.add(root);
        model = { root, pose };
        models.set(index, model);
      }
      model.root.position.set(foe.x, ground, -foe.y);
      model.root.rotation.y = PI / 2 + facing;
      const at = Math.max(0, elapsed) / Math.max(1, duration);
      model.root.visible = model.pose(foe, t, foe.action === 'move' ? at % 1 : Math.min(at, 1));
      return true;
    },
    // The target stays the original THING. Compare the nearest actual surface
    // with the alpha-tested sprites and wall hit in AdventureView.
    pick(ray: T.Raycaster, wall: number) {
      let nearest: { index: number; distance: number } | undefined;
      for (const [index, { root }] of models) {
        if (!root.visible) continue;
        const hit = ray.intersectObject(root, true)[0];
        if (hit && hit.distance < (nearest?.distance ?? wall))
          nearest = { index, distance: hit.distance };
      }
      return nearest;
    },
    // AdventureView owns the scene meshes and their materials.
    dispose() {
      models.clear();
    },
  };
}
