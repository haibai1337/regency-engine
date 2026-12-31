import * as T from 'three';
import type { HarbourWorkshop } from './seaward-view';
import { wind } from './seaward-light';
import { reflectPort } from './seaward-water';

const wood = 0x66371e,
  iron = 0x383c40,
  brass = 0xd99e4a,
  flax = 0xdec594,
  copper = 0x42847d;

/** Props live on the water side of the quay, in the windows or above head height. */
export function streetLife(parent: T.Group, cold: boolean, tools: HarbourWorkshop) {
  const { group, box, ball, rod, ring, put, batch, post } = tools;
  const detail = group(parent),
    fixed = group(detail);
  const shadows: { g: T.Group; x: number }[] = [];
  const smoke: T.Sprite[] = [];
  const soot = new T.SpriteMaterial({
    map: tools.glow,
    color: cold ? 0x9ca7b0 : 0xc2b09f,
    transparent: true,
    opacity: 0.17,
    depthWrite: false,
  });
  const fire = new T.MeshBasicMaterial({
    map: tools.canvasMap(64, 128, (c) => {
      const tint = c.createRadialGradient(36, 85, 5, 36, 68, 72);
      tint.addColorStop(0, '#fff8c6');
      tint.addColorStop(0.64, '#fba644');
      tint.addColorStop(1, '#a24e23');
      c.fillStyle = tint;
      c.fillRect(0, 0, 64, 128);
      for (let i = 0; i < 64; i += 8) {
        c.fillStyle = '#653a2c2d';
        c.fillRect(i, 0, 1.5, 128);
      }
      c.fillStyle = '#61291f8e';
      c.fillRect(0, 0, 64, 15);
      c.fillStyle = '#8c301d';
      c.fillRect(0, 0, 7, 128);
      c.fillRect(57, 0, 7, 128);
    }),
  });
  const pane = new T.PlaneGeometry(22.5, 47.4);
  function dress(x: number, z: number, angle: number, h: number, i: number) {
    const f = group(fixed, x, 0, z);
    f.rotation.y = angle;
    for (const side of [-1, 1]) {
      const corner = side * 69;
      box(f, corner, h - 20, 6, 3, 33, 3, iron);
      for (const y of [64, h - 27]) {
        box(f, corner, y, 7, 12, 1.6, 2, iron);
        ball(f, corner, y, 8, 1.4, 1.4, 1.4, brass);
      }
    }
    // Deep jambs and a second mullioned opening in front of the interior.
    const a = 44 * ((i % 3) - 1),
      y = 117;
    put(f, new T.Mesh(pane, fire), a, y, 6.65);
    if (cold && i % 2 === 1) {
      const warmth = put(f, new T.Sprite(tools.flame[0]!), a, y, 13);
      warmth.scale.set(62, 78, 1);
    }
    for (const s of [-1, 1]) {
      box(f, a + s * 11.7, y, 9, 2, 49, 6, wood);
      box(f, a + s * 6, y, 10, 1, 47, 1, wood);
    }
    box(f, a, y, 10, 1.8, 49, 1.5, iron);
    for (const v of [-10, 8]) box(f, a, y + v, 10, 22, 1.29, 1.5, wood);
    box(f, a, y - 24, 9, 27, 2, 10, wood);
    if ((i === 1 || i === 5 || i === 9) && (!cold || i === 5)) {
      const room = group(detail, x, 0, z);
      room.rotation.y = angle;
      const silhouette = group(room, a, y - 3, 7.44);
      ball(silhouette, 0, 1, 0, 3.8, 5, 0.31, 0x572f25);
      ball(silhouette, 0, -13, 0, 6.24, 10.4, 0.41, 0x492522);
      shadows.push({ g: silhouette, x: a });
    }
    if (i % 3 === 0) {
      const pot = group(detail, x, 0, z);
      pot.rotation.y = angle;
      pot.userData.height = h;
      for (let k = 0; k < 7; k++) smoke.push(put(pot, new T.Sprite(soot), 46, h + 93, -85));
    }
    if (i % 2 === 1) {
      box(f, -44, 17, 14, 34, 8, 11, copper);
      for (let j = 0; j < 7; j++) {
        ball(f, -57 + j * 4, 24 + Math.sin(j) * 2, 13, 4, 5, 4, 0x476037);
        if (!cold) ball(f, -57 + j * 4, 26 + Math.sin(j) * 2, 17, 2, 2, 2, j % 2 ? 0xd5482a : flax);
      }
    }
  }

  // Sew the two lines into one dynamic mesh. Top edges follow the catenary,
  // each hem has its own mass and takes the gust slightly later.
  const xyz: number[] = [],
    rgb: number[] = [],
    indices: number[] = [],
    sheets: { base: number; phase: number }[] = [];
  function linen(x: number, y: number, z: number, tint: number, i: number) {
    const base = xyz.length / 3,
      hem = 26 + ((i * 19) % 23),
      colour = new T.Color(tint);
    sheets.push({ base, phase: i * 0.7 + z });
    for (let j = 0; j <= 6; j++)
      for (let k = 0; k <= 8; k++) {
        const u = k / 8,
          v = j / 6,
          dx = (u - 0.5) * (i % 3 ? 28 : 32);
        xyz.push(x + dx, y - hem * v + dx * 0.028 * (i - 10), z + Math.sin(14 * u + i) * 1.6);
        const c = (
          j === 5 || (j === 1 && i % 2 === 0) ? new T.Color(i % 2 ? brass : 0x9c4333) : colour
        ).clone();
        rgb.push(...c.multiplyScalar(0.84 + 0.16 * Math.cos(14 * u + i) + 0.09 * v).toArray());
        if (j && k) {
          const b = base + j * 9 + k;
          indices.push(b - 10, b - 1, b, b - 10, b, b - 9);
        }
      }
  }
  const cloth = new T.BufferGeometry();
  const clothMaterial = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  const wash = put(detail, new T.Mesh(cloth, clothMaterial), 0, 0, 0);
  wash.frustumCulled = false;

  // Low coping, algae-darkened blocks, iron mooring rings and rope ends.
  for (const s of [-1, 1]) {
    const x = -320 + 236 * s;
    // Outboard lanterns light the water steps without entering the street.
    for (const z of [-750, -1163]) {
      const pole = x - s * 33;
      post(fixed, pole, 25, z, 2.1, 94, wood);
      post(fixed, pole, 72, z, 5.7, 13, 0xffcb69, 'lit');
      for (const height of [65, 79]) post(fixed, pole, height, z, 7, 2.7, copper);
      for (const dx of [-5, 5]) box(fixed, pole + dx, 72, z, 1.1, 15, 2, iron);
      ball(fixed, pole, 82, z, 5, 3.8, 5, brass);
      const light = put(fixed, new T.Sprite(tools.flame[0]!), pole, 72, z);
      light.scale.set(84, 84, 1);
    }
    for (let j = 0; j < 12; j++) {
      const z = -740 - 40 * j;
      box(fixed, x, -10, z, 9, 13, 39.6, j % 3 ? 0x55503a : 0x695a40);
      box(fixed, x, -15, z, 10, 3 + Math.sin(j * 4.2), 38, 0x344c39);
      box(fixed, x, -4, z, 10, 3.1, 39.5, 0xaba18a);
      if (j % 4 === 0) {
        ring(fixed, x - 5 * s, -9, z, 4.4, iron).rotation.y = Math.PI / 2;
        post(fixed, x - 5 * s, -5, z, 1.6, 4, brass);
      }
    }
    // Shallow steps outboard, below the walking surface.
    for (let j = 0; j < 3; j++)
      box(fixed, x - s * (6 + 9 * j), -4.3 - j * 5.2, -1072, 10, 7, 64, 0x978465, 'BRIKC101');
    for (const z of [-744, -1170]) {
      const px = s === 1 ? -99 : -540;
      for (let j = 0; j < 3; j++)
        ring(fixed, px, 22 + 1.35 * j, z, 6.6, flax).rotation.x = Math.PI / 2;
    }
  }
  for (const s of [-1, 1]) {
    const a = [-139 + s * 8, 13, -913 - s * 87],
      b = [-88, 17, -913 - s * 117];
    const dip = [-112, 6, -913 - s * 102];
    rod(fixed, a, dip, 0.76, flax);
    rod(fixed, dip, b, 0.76, flax);
    post(fixed, b[0]!, 2, b[2]!, 2, 36, iron);
  }
  // Two occupied balconies, a goods hoist and a passing oarsman. All use
  // the existing cast, including the same wrist and shoulder pivots.
  const workers = cold
    ? []
    : [
        [-717, -1277, Math.PI / 2],
        [82, -1116, -Math.PI / 2],
      ].map(([x, z, a], i) => {
        const actor = tools.person(detail, x!, z!, 'crew', i + 3);
        actor.g.userData.portFace = 21 + i;
        actor.g.rotation.y = a!;
        actor.g.position.y = 91;
        actor.g.scale.setScalar(0.9);
        actor.elbows[1]!.rotation.x = -1.24;
        actor.arms[1]!.rotation.x = -0.45;
        if (i === 0) post(actor.hands[1]!, 0, -1, 1, 2.4, 5, copper);
        else box(actor.hands[1]!, 0, -1, 4, 7, 1, 10, flax);
        return actor;
      });
  const birds = cold
    ? []
    : [0, 1, 2, 3, 4].map(() => {
        const gull = group(detail);
        ball(gull, 0, 0, 0, 1.6, 1.65, 5, flax);
        const wings = [-1, 1].map((s) => {
          const wing = group(gull);
          ball(wing, 5 * s, 0, 0, 6, 0.72, 2.4, flax);
          ball(wing, 12 * s, -1, 1, 3.8, 0.46, 1.23, iron).rotation.y = -s * 0.39;
          return wing;
        });
        return { gull, wings };
      });
  function finish() {
    batch(fixed);
    cloth.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
    cloth.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
    cloth.setIndex(indices);
    cloth.computeVertexNormals();
    reflectPort(fixed);
    reflectPort(wash);
  }

  function update(time: number, hd: boolean) {
    detail.visible = hd;
    if (!hd) return;
    const t = time * (cold ? 0.6 : 1),
      gust = wind(time);
    const verts = cloth.getAttribute('position');
    for (const { base, phase } of sheets) {
      for (let j = 1; j <= 6; j++) {
        const f = j / 6,
          wave = gust * 12 + Math.sin(3 * t + phase - f * 2.7) * 3;
        for (let k = 0; k <= 8; k++) {
          const idx = base + j * 9 + k;
          const roll = Math.sin(k * 1.6 + phase - t * 2 + f * 3);
          verts.setZ(idx, xyz[3 * idx + 2]! + f * (wave + roll * 2.6));
          verts.setY(idx, xyz[3 * idx + 1]! + f * f * (0.026 * wave * wave + 1.4 * roll));
        }
      }
    }
    verts.needsUpdate = true;
    smoke.forEach((v, i) => {
      const u = (t * 0.22 + (i % 7) / 7) % 1;
      v.position.x = 46 + u * (74 + gust * 13) + 6 * Math.sin(5 * u + i);
      v.position.z = -85 + u * 26;
      v.position.y = 93 + u * 100 + v.parent!.userData.height;
      v.scale.setScalar((42 + u * 104) * Math.sin(Math.PI * u) ** 0.43);
    });
    shadows.forEach(({ g, x }, i) => {
      const p = Math.sin(time * 0.49 + i * 1.2);
      g.visible = Math.abs(p) < 0.88;
      g.position.x = x + p * 9;
      g.rotation.z = 0.09 * Math.sin(t * 2.3);
    });
    workers.forEach(({ head, arms, trunk }, i) => {
      trunk.rotation.x = 0.1 + 0.093 * Math.sin(time * 1.9 + i);
      arms[1]!.rotation.x = -0.89 + 0.44 * Math.sin(time * 1.9 + i);
      head.rotation.y = 0.4 * Math.cos(time * 0.91 + i);
    });
    birds.forEach(({ gull, wings }, i) => {
      const a = 0.31 * t + 0.13 * i,
        r = 319 + 17 * i;
      gull.position.set(
        -320 + Math.cos(a) * r,
        178 + 11 * i + Math.sin(a * 5) * 17,
        -987 + Math.sin(a) * 301,
      );
      gull.rotation.y = -a;
      wings.forEach(
        (wing, k) =>
          (wing.rotation.z =
            (2 * k - 1) *
            (0.18 + 0.49 * Math.sin(6 * t + i) * Math.max(0, Math.sin(t * 0.84 + i)))),
      );
    });
  }
  return { dress, linen, finish, update, dispose: () => soot.dispose() };
}
