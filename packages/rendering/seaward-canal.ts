/** The same canal on either shore. Local axes are east, height and south.
 * Bridge crowns and landings share the walkable steps from harbourPlan. */
import * as T from 'three';
import { bridgeHeight, canalBridges, quay } from '../core/seaward-world';
import { hasBrakeKey, lampLit, type SeawardState } from '../core/seaward';
import type { HarbourWorkshop } from './seaward-view';
import { reflectPort } from './seaward-water';
import { streetLife } from './seaward-street';

const pi = Math.PI,
  brass = 0xd99e4a,
  iron = 0x383c40,
  oak = 0xa26936,
  wood = 0x66371e,
  pitch = 0x291e1b,
  flax = 0xdec594,
  stone = 0xe7d2af,
  red = 0xa02c23,
  copper = 0x42847d;

export function canalDistrict(parent: T.Group, cold: boolean, tools: HarbourWorkshop) {
  const { group, box, ball, post, piece, put, rod, ring, sign, lamp, gate, batch, flame, dinghy } =
    tools;
  const fixed = group(parent),
    light = cold ? 0x92d6e5 : 0xffc368,
    trim = cold ? 0x8eabb7 : stone;
  const arch = new T.TorusGeometry(1, 0.135, 6, 16, pi);
  const life = streetLife(parent, cold, tools);
  const still = group(parent);
  // A row of merchant houses. The low loggias have round-headed windows
  // while the warehouse gables rise in steps above the hoists.
  function house(x: number, z: number, angle: number, i: number) {
    const f = group(fixed, x, 0, z);
    f.rotation.y = angle;
    const h = 184 + ((i * 39) % 100),
      tall = i % 2 === 0;
    life.dress(x, z, angle, h, i);
    const wall = (
      cold ? [0x7197a1, 0xacc7c2, 0x7d91b9, 0xc0ad9b] : [0xbe6250, 0xffd690, 0xd78c5c, 0x88b4a9]
    )[i % 4]!;
    box(f, 0, h / 2 - 12, -70, 158, h + 24, 139, wall, 'BRIKC102');
    box(f, 0, 10, 2, 160, 20, 7, trim, 'BRIKC101');
    for (const y of [83, h - 4]) box(f, 0, y, 1, 163, 6, 14, trim);
    for (const s of [-1, 1]) {
      box(f, s * 74, h / 2, 1, 8, h, 7, trim, 'BRIKC101');
      box(f, s * 39, h + 28, -63, 106, 10, 157, cold ? iron : 0x9b4431, 'CVWOD201').rotation.z =
        -s * 0.68;
    }
    if (tall) {
      for (let j = 0; j < 5; j++) {
        box(f, 0, h + 7 + 15 * j, 0, 153 - 30 * j, 16, 16, wall, 'BRIKC102');
        box(f, 0, h + 14 + 15 * j, 0, 156 - 30 * j, 3, 19, trim);
      }
      box(f, 0, h + 26, 10, 23, 37, 5, pitch);
      box(f, 0, h + 46, 24, 6, 6, 56, wood);
      rod(f, [0, h + 46, 50], [0, h + 14, 50], 0.7, pitch);
      ring(f, 0, h + 11, 50, 3, brass);
    } else {
      box(f, 0, h + 12, -14, 152, 23, 35, trim, 'BRIKC101');
      for (const s of [-1, 0, 1]) ring(f, s * 42, h + 11, 5, 8, brass);
    }
    box(f, 46, h + 49, -85, 20, 85, 23, wall, 'BRIKC101');
    box(f, 46, h + 91, -85, 25, 6, 28, iron);
    const shutters = i % 3 ? copper : red;
    for (let j = 0; j < 3; j++) {
      const a = (j - 1) * 44;
      for (let row = 0; row < (h > 225 ? 3 : 2); row++) {
        const y = 41 + row * 76;
        const glow = (row + j + i) % 4 === 0 ? 0x302722 : light;
        box(f, a, y, 2, 28, 55, 5, pitch);
        box(f, a, y, 5, 22, 47, 3, glow, 'lit');
        if (!tall || !row) {
          ball(f, a, y + 23, 4, 11, 11, 2, glow, 'lit');
          piece(f, arch, a, y + 23, 6, 13, 13, 13, trim);
          for (const d of [-1, 1]) post(f, a + d * 13, y - 3, 6, 2, 54, trim);
        } else {
          for (const d of [-1, 1]) box(f, a + 18 * d, y, 5, 7, 50, 3, shutters);
        }
        box(f, a, y + 3, 7, 2, 55, 2, pitch);
        box(f, a, y + 7, 7, 23, 2, 2, pitch);
        box(f, a, y - 29, 6, 33, 5, 13, trim);
      }
    }
    if (!tall) {
      box(f, 0, 88, 11, 144, 6, 27, trim);
      for (let j = -7; j <= 7; j++) post(f, j * 9, 102, 22, 1.3, 25, iron);
      box(f, 0, 115, 22, 135, 3, 4, iron);
      for (const d of [-1, 1]) rod(f, [d * 60, 68, 4], [d * 60, 84, 22], 3, wood);
    }
  }
  for (const [i, y] of [4, 5, 7, 8].entries()) house(-731, -y * quay, pi / 2, i);
  for (const [i, y] of [4, 6, 7, 8].entries()) house(96, -y * quay, -pi / 2, i + 3);
  for (let i = 0; i < 10; i++) house(-922 + 160 * i, -1650, 0, i + 5);
  for (let y = 5; y <= 7; y++) house(-1053, -y * quay, pi / 2, y + 2);

  const tower = group(fixed, -494, 0, -1570);
  box(tower, 0, 148, 0, 94, 334, 94, 0xccc1ab, 'BRIKC101');
  for (const y of [231, 309, 393]) box(tower, 0, y, 0, 110, 14, 110, trim);
  for (let j = 0; j < 4; j++) {
    const face = group(tower);
    face.rotation.y = (j * pi) / 2;
    ring(face, 0, 269, 48, 25, brass);
    ball(face, 0, 269, 47, 23, 23, 2, iron);
    for (let k = 0; k < 12; k++)
      ball(
        face,
        20 * Math.cos((k * pi) / 6),
        269 + 20 * Math.sin((k * pi) / 6),
        50,
        1.5,
        1.5,
        1,
        light,
        'lit',
      );
    rod(face, [0, 269, 51], [0, 286, 51], 1.2, brass);
    rod(face, [0, 269, 51], [cold ? -11 : 11, 269, 51], 1.5, brass);
    for (const x of [-43, 0, 43]) post(face, x, 351, 43, 5, 84, trim);
  }
  ball(tower, 0, 401, 0, 56, 68, 56, copper);
  post(tower, 0, 467, 0, 12, 22, brass);
  piece(tower, new T.ConeGeometry(19, 63, 12), 0, 506, 0, 1, 1, 1, copper);
  ball(tower, 0, 537, 0, 5, 5, 5, brass);
  post(tower, 0, 352, 0, 21, 49, brass);
  post(tower, 0, 330, 0, 32, 8, brass);

  // The colonnade is open through to the bakehouse.
  const arcade = group(fixed, -800, 0, -960);
  arcade.rotation.y = pi / 2;
  box(arcade, 0, 159, 0, 162, 54, 160, trim, 'BRIKC101');
  for (const s of [-1, 1]) {
    for (const x of [-72, 72]) {
      post(arcade, x, 55, 69 * s, 8, 110, trim);
      for (const h of [6, 102]) box(arcade, x, h, 69 * s, 21, 13, 21, stone);
    }
    piece(arcade, arch, 0, 94, 74 * s, 73, 43, 55, stone);
    box(arcade, 0, 185, 76 * s, 163, 8, 18, copper);
  }
  sign(arcade, 0, 157, 81, 'BAKERS’ COURT', 0, 136);
  for (const d of [-1, 1]) {
    lamp(fixed, -883, -960 + 66 * d, cold);
    box(fixed, -960, 55, -960 + d * 249, 160, 161, 19, trim, 'BRIKC101');
  }
  const stand = group(fixed, -1043, 0, -960);
  stand.rotation.y = pi / 2;
  for (let k = -5; k <= 5; k++) {
    const c = k % 2 ? flax : cold ? iron : red;
    box(stand, 12 * k, 82, 39, 12, 3, 88, c).rotation.x = 0.22;
    ball(stand, 12 * k, 71, 81, 6.1, 7, 1.8, c);
  }
  for (const d of [-1, 1]) post(stand, d * 65, 37, 79, 2, 79, wood);
  box(stand, 0, 13, 56, 117, 26, 25, wood);
  box(stand, 0, 27, 56, 121, 3, 31, oak);
  for (let j = 0; j < 12; j++) {
    const x = ((j % 6) - 2.5) * 18,
      z = 49 + Math.floor(j / 6) * 13;
    if (cold) {
      if (j === 8) {
        for (const d of [-1, 1])
          ball(stand, x + 2 * d, 29, z, 3.2, 1, 5, stone).rotation.y = d * 0.43;
        ball(stand, x, 30, z, 0.5, 0.5, 1.2, pitch);
      } else ball(stand, x, 28.5, z, 6, 1.5, 5, stone);
    } else {
      const loaf = group(stand, x, 31, z);
      loaf.rotation.y = Math.sin(j * 4.4) * 0.26;
      loaf.scale.setScalar(0.91 + 0.085 * Math.cos(j * 2.7));
      ball(loaf, 0, 0, 0, 8, 4, 5, j % 3 ? 0xc67c34 : 0xb5662a);
      for (const n of [-1, 0, 1]) {
        const slash = ball(loaf, 3.3 * n, 3.63 - 0.38 * n * n, 0, 0.49, 0.42, 2.52, flax);
        slash.rotation.y = 0.41;
        slash.rotation.z = -n * 0.19;
      }
    }
  }

  // Keep the original signs in Standard. The shoulder camera crests the
  // steps just below the crossbar, so give the HD lintels more clearance.
  const uprights = group(parent, 0, -12.5),
    lintels = group(parent);
  // Both spans have three stepped slabs with the same clear width.
  for (const y of canalBridges) {
    const z = -y * quay,
      colour = y === 4 ? red : trim;
    for (let x = -3; x <= -1; x++) {
      const centre = x * quay,
        h = bridgeHeight(x);
      box(fixed, centre, h - 6.5, z, quay, 12, quay, trim, 'BRIKC101');
      for (const d of [-1, 1]) {
        const edge = z + 77 * d;
        const landing = x === -2 && y === 8 && d === 1;
        if (!landing) {
          box(fixed, centre, h + 33, edge, quay, 5, 7, colour, 'rail');
          box(fixed, centre, h + 6, edge, quay, 8, 7, colour, 'rail');
          for (let k = -4; k <= 4; k++)
            post(fixed, centre + 17 * k, h + 19, edge, 2, 26, colour, 'rail');
        }
        for (const s of [-1, 1]) {
          const end = centre + s * 76;
          box(fixed, end, h + 14, edge, 9, 47, 10, colour);
          ball(fixed, end, h + 39, edge, 5, 5, 5, brass);
        }
        if (x !== -2) {
          box(fixed, centre, h - 27, edge, 160, 40, 9, trim, 'BRIKC101');
          box(fixed, centre, 0, edge, 161, 5, 12, colour);
        }
      }
    }
    for (const d of [-1, 1]) {
      const face = group(fixed, -320, 0, z + 78 * d);
      piece(face, arch, 0, -25, 0, 88, 50, 45, trim);
      const x = -320 + d * 239;
      for (const s of [-1, 1]) {
        const zz = z + s * 78;
        post(uprights, x, 62.5, zz, 5, 125, colour);
        ball(lintels, x, 113, zz, 7, 7, 7, brass);
      }
      box(lintels, x, 110, z, 7, 6, 168, colour);
      sign(lintels, x + 5 * d, 99, z, y === 4 ? 'RED BRIDGE' : 'NORTH BRIDGE', (pi * d) / 2);
    }
  }
  for (const assembly of [uprights, lintels]) {
    batch(assembly);
    reflectPort(assembly);
  }
  const entrance = gate(fixed, 0, -355, 149);
  sign(entrance, 0, 115, 10, 'LANTERN CANAL', 0, 151);
  sign(entrance, 0, 115, -10, 'COBBLERS’ WHARF', pi, 151);
  const road = gate(fixed, 157, -800, 142, -pi / 2);
  sign(road, 0, 118, 11, 'OFFICES', 0);
  sign(road, 0, 118, -11, 'LANTERN CANAL', pi);
  if (cold) {
    const corner = gate(fixed, 800, -1440, 146, pi / 2);
    for (const d of [-1, 1]) sign(corner, 0, 118, 11 * d, 'SOUTH  ·  OFFICES', d > 0 ? 0 : pi, 146);
    const turn = gate(fixed, 111, -1440, 146, pi / 2);
    sign(turn, 0, 118, 11, 'LANTERN CANAL', 0, 141);
    sign(turn, 0, 118, -11, 'OFFICES', pi, 125);
  } else {
    // The ferryman still sets a second place.
    const tea = group(fixed, 60, 0, -649);
    post(tea, 0, 13, 0, 13, 26, wood);
    for (const y of [4, 23]) post(tea, 0, y, 0, 13.4, 2, iron);
    post(tea, 0, 27, 0, 15, 2, oak);
    for (const x of [-7, 7]) {
      post(tea, x, 31, 0, 3.6, 6, stone);
      post(tea, x, 34.1, 0, 3, 0.2, pitch);
      ring(tea, x + 4, 31, 0, 2, stone);
    }
    // A bronze telescope at the end of the promenade.
    const scope = group(fixed, 362, 0, -1488);
    for (const s of [-1, 1]) rod(scope, [s * 14, 0, 6], [0, 49, 0], 2.5, wood);
    rod(scope, [0, 0, -13], [0, 49, 0], 2.5, wood);
    rod(scope, [14, 50, -8], [-14, 54, 8], 4, brass);
    rod(scope, [-8, 53, 4], [-28, 56, 16], 5.5, brass);
    rod(scope, [-28, 56, 16], [-29, 56, 16.5], 4, iron);
  }
  for (const x of [-540, -99]) {
    for (const z of [-744, -1170]) {
      post(fixed, x, 19, z, 6, 91, stone);
      for (let j = 0; j < 5; j++) post(fixed, x, 60 - j * 17, z, 6.2, 9, x === -540 ? copper : red);
      ball(fixed, x, 68, z, 6, 6, 6, brass);
    }
  }
  // Sails and pennants on a slack catenary between the eaves.
  for (const z of [-807, -1104]) {
    const line = (i: number) => [
      -711 + 40 * i,
      172 + 0.56 * (i - 10) ** 2,
      z + 10 * Math.sin(i * 0.27),
    ];
    for (let i = 0; i < 20; i++) {
      rod(fixed, line(i), line(i + 1), 0.85, pitch);
      const [x, y, w] = line(i + 0.5) as [number, number, number];
      const c = [flax, copper, red, stone, oak][(i + Number(z === -807)) % 5]!;
      if (i % 4 !== 0) {
        life.linen(x, y, w, c, i);
        const flag = group(still, x, y, w);
        flag.rotation.x = 0.1 + 0.19 * Math.sin(i);
        flag.rotation.z = 0.023 * (i - 10);
        box(flag, 0, -17, 0, 29, 34, 1, c);
        box(flag, 0, -31, 0, 29, 2, 1, i % 2 ? brass : wood);
      }
    }
  }
  batch(still);
  life.finish();
  lamp(fixed, -670, -572, cold);
  lamp(fixed, 65, -729, cold);
  lamp(fixed, -669, -1349, cold);
  lamp(fixed, 43, -1496, cold);
  const moored = dinghy(fixed, -139, -913, 184, 47);
  moored.position.y = -14;
  moored.rotation.y = 1.48;
  rod(moored, [80, 22, 0], [95, 54, 0], 3, iron);
  for (let j = 0; j < 4; j++) box(moored, 93 - j * 2, 53 - j * 4, 0, 14, 2, 2, brass);
  rod(moored, [-47, 25, 11], [19, 4, 50], 1.6, oak);
  box(moored, 19, 4, 50, 17, 3, 7, wood).rotation.y = -0.52;
  // The lens is amber in both harbours.
  const beacon = group(fixed, -584, 0, -968);
  post(beacon, 0, 30, 0, 6, 65, iron);
  post(beacon, 0, 71, 0, 11, 26, 0x345057);
  for (const y of [8, 50, 57, 85]) post(beacon, 0, y, 0, 14, 4, brass);
  for (const d of [-1, 1]) for (const s of [-1, 1]) post(beacon, d * 9, 70, s * 9, 1.3, 25, brass);
  piece(beacon, new T.ConeGeometry(16, 18, 8), 0, 95, 0, 1, 1, 1, copper);
  ring(beacon, 0, 107, 0, 4, brass);
  const lens = group(parent, -584, 71, -968);
  post(lens, 0, 0, 0, 11.4, 23, 0xffd671, 'lit');
  put(lens, new T.Sprite(flame[0]!), 0, 0, 0).scale.set(155, 155, 1);

  // Paint broken bands of reflected windows onto the moving water. The
  // two banks and the beacon share a single transparent surface.
  const gleam = tools.canvasMap(512, 512, (c) => {
    for (const side of [0, 1]) {
      const x = side * 512,
        dx = side ? -1 : 1;
      for (const row of [56, 107, 158, 242, 306, 397, 445]) {
        const colour = !side && row === 242 ? '#ffc25e' : cold ? '#7ed9f8' : '#ffb457';
        c.fillStyle = colour;
        for (let i = 0; i < 72; i++) {
          const d = (i * 17) % 147,
            spread = Math.sin(i * 15 + row) * 14 + Math.cos(i * 0.41) * 9;
          c.globalAlpha = (1 - d / 150) * (0.1 + 0.19 * (i % 3) * 0.5);
          c.fillRect(x + dx * d, row + spread, dx * (1.4 + (i % 3)), 4 + (i % 14));
        }
      }
    }
  });
  const shimmer = put(
    parent,
    new T.Mesh(
      new T.PlaneGeometry(474, 474),
      new T.MeshBasicMaterial({
        map: gleam,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    ),
    -320,
    -16.5,
    -960,
  );
  shimmer.rotation.x = -pi / 2;
  const skiff = dinghy(parent, -247, cold ? -1126 : -968, 144, 61);
  reflectPort(skiff);
  rod(skiff, [-54, 26, -18], [44, 23, 11], 1.5, wood);
  const basket = group(parent);
  post(basket, 0, 0, 0, 14, 13, oak);
  for (let k = 0; k < 7; k++) post(basket, 0, k * 2 - 6, 0, 14.4, 1.1, k % 2 ? flax : wood);
  for (let j = 0; j < 18; j++)
    post(basket, 14 * Math.cos((j * pi) / 9), 0, 14 * Math.sin((j * pi) / 9), 0.61, 14, oak);
  piece(basket, arch, 0, 6, 0, 14, 19, 11, wood);
  ball(basket, 0, 6, 0, 13, 2, 13, stone);
  if (cold) {
    ring(basket, -6, 9, 3, 3, iron).rotation.x = pi / 2;
    rod(basket, [-4, 9, 3], [9, 9, 3], 0.93, iron);
    for (const x of [6, 9]) box(basket, x, 9, 5, 1.5, 1.5, 4, iron);
  } else post(basket, 1, 8, 4, 4, 0.9, brass);
  batch(basket);
  const rope = post(parent, 0, 0, 0, 1, 1, flax);
  if (cold) {
    post(fixed, -354, 77, -1209, 4, 99, pitch);
    rod(fixed, [-354, 124, -1209], [-320, 124, -1168], 3, wood);
    rod(fixed, [-354, 91, -1209], [-329, 124, -1178], 2, oak);
    ring(fixed, -320, 116, -1168, 7, brass);
  }
  batch(fixed);
  reflectPort(fixed);
  // The unladen boat turns short of the hoist line and the moored oar.
  const tender = cold ? undefined : dinghy(parent, -332, -838, 84, 34);
  const oarsman = tender && tools.person(tender, -7, 0, 'crew', 4);
  const oars: T.Group[] = [];
  if (tender && oarsman) {
    oarsman.g.userData.portFace = 21;
    oarsman.g.rotation.y = -pi / 2;
    oarsman.g.position.y = 2;
    oarsman.g.scale.setScalar(0.78);
    for (const [j, d] of [-1, 1].entries()) {
      oarsman.legs[j]!.rotation.x = -1.52;
      oarsman.knees[j]!.rotation.x = 1.38;
      oarsman.arms[j]!.rotation.x = -0.8;
      oarsman.elbows[j]!.rotation.x = -0.65;
      const pivot = group(tender, -16, 23, d * 17);
      rod(pivot, [0, 8, -d * 10], [0, -25, d * 30], 1.1, oak);
      box(pivot, 0, -23, d * 28, 5, 1.3, 14, wood).rotation.x = 0.69 * d;
      oars.push(pivot);
    }
    post(tender, 32, 32, 0, 1.4, 25, pitch);
    post(tender, 32, 47, 0, 3.2, 8, 0xffcb64, 'lit');
    put(tender, new T.Sprite(flame[0]!), 32, 47, 0).scale.set(67, 67, 1);
    reflectPort(tender);
  }
  const ease = (v: number) => T.MathUtils.smoothstep(v, 0, 1);
  let lastShot: string | undefined,
    wasLit = false,
    wasRaised = false,
    rowing = false,
    hauling = false;
  const end = new T.Vector3(),
    start = new T.Vector3(),
    up = new T.Vector3(0, 1, 0);
  return {
    dispose: life.dispose,
    update(
      h: SeawardState,
      time: number,
      shot: string | undefined,
      dt: number,
      hd: boolean,
      wake: T.Vector4,
    ) {
      life.update(time, hd);
      lintels.position.y = hd ? 34 : 0;
      uprights.scale.y = 1 + lintels.position.y / 125;
      still.visible = !hd;
      shimmer.visible = !hd;
      if (tender) {
        tender.visible = hd;
        const a = time * 0.31;
        tender.position.set(
          -332 + 118 * Math.cos(a),
          -20 + Math.sin(time * 1.8),
          -838 + 58 * Math.sin(a),
        );
        tender.rotation.set(
          0.05 * Math.sin(2.4 * time),
          Math.atan2(-58 * Math.cos(a), -118 * Math.sin(a)),
          0.03 * Math.sin(time * 1.6),
          'YXZ',
        );
        const pull = Math.sin(time * 3.1);
        oarsman!.trunk.rotation.x = 0.11 + 0.16 * pull;
        oars.forEach((v, j) => {
          const d = 2 * j - 1;
          v.rotation.y = d * pull * 0.38;
          v.rotation.x = d * (0.09 + 0.18 * Math.cos(time * 3.1));
          oarsman!.arms[j]!.rotation.x = -0.87 + 0.28 * pull;
        });
        wake.set(
          tender.position.x,
          tender.position.z,
          -Math.cos(tender.rotation.y),
          Math.sin(tender.rotation.y),
        );
      } else wake.set(0, 0, 0, 0);
      const lit = lampLit(h),
        key = hasBrakeKey(h);
      if (shot !== lastShot) {
        rowing = shot === 'pilot' && !wasLit;
        hauling = shot === 'skiff' && !wasRaised;
        lastShot = shot;
      }
      wasLit = lit;
      wasRaised = key;
      lens.visible = lit;
      shimmer.position.z = -960 + 2.7 * Math.sin(time * 1.72);
      shimmer.material.opacity = 0.62 + 0.13 * Math.cos(time * 2.4);
      const crossed = lit ? (rowing ? ease(dt / 2.5) : 1) : 0;
      const raised = cold && key ? (hauling ? ease(dt / 1.82) : 1) : 0;
      skiff.position.x = cold ? -320 : -247 - 220 * crossed;
      skiff.position.y = -14 + 1.15 * Math.sin(time * 1.35);
      skiff.rotation.x = 0.027 * Math.sin(time * 1.94);
      basket.position.set(skiff.position.x, skiff.position.y + 29, cold ? -1138 : -968);
      if (cold) {
        basket.position.z -= 30 * raised;
        basket.position.y += (83 - basket.position.y) * raised;
        end.set(-320, 116, -1168);
        start.copy(basket.position).y += 25;
      } else {
        end.set(-584, 40, -968);
        start.set(skiff.position.x - 71, skiff.position.y + 32, -968);
      }
      rope.position.lerpVectors(start, end, 0.5);
      rope.scale.y = start.distanceTo(end);
      rope.quaternion.setFromUnitVectors(up, end.sub(start).normalize());
    },
  };
}
