/** Hand-built harbour dressing, in the Adventure camera's X / height / -Y.
 * Only core owns travel, reach and the weight-bearing surface. */
import * as T from 'three';
import type { AdventureState } from '../core/adventure-exploration';
import { canalDistrict } from './seaward-canal';
import { harbourLight } from './seaward-light';
import { harbourParty } from './seaward-party';
import { portWardrobe } from './seaward-residents';
import { harbourOpponents } from './seaward-opponents';
import { portraitLens } from './seaward-lens';
import { reflectPort, waterline } from './seaward-water';
import { harbourCast } from './seaward-figures';
import { harbourGuide, stations, stationIds, visibleStation, type Station } from '../core/seaward';
import { arrival, below, deep, harbourPlan, quay as u } from '../core/seaward-world';

type Parent = T.Object3D;
const pi = Math.PI;
const wood = 0x66371e,
  oak = 0xa26936,
  pitch = 0x291e1b,
  brass = 0xd99e4a,
  iron = 0x383c40,
  flax = 0xdec594;
export type HarbourWorkshop = ReturnType<typeof workshopTools>;
function workshopTools(texture?: (id: string) => T.DataTexture) {
  const blocks = new T.BoxGeometry(),
    barrel = new T.CylinderGeometry(1, 1, 1, 12),
    oval = new T.SphereGeometry(1, 12, 8);
  const mats = new Map<string, T.Material>();
  // Worn longitudinal grain for the new joinery. The texture is built once
  // per stage. Surface variation has no relation to the campaign random stream.
  const grain = canvasMap(256, 512, (c) => {
    c.fillStyle = '#efe6d6';
    c.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 740; i++) {
      const n = (i * 127) % 257;
      const a = i % 4 === 0 ? -12 : i % 2 ? 7 : 4;
      c.beginPath();
      c.moveTo(n, 0);
      for (let y = 2; y <= 512; y += 4) {
        const knot = Math.exp(-(((y - 298) / 58) ** 2) - ((n - 142) / 22) ** 2);
        c.lineTo(
          n +
            1.4 * Math.sin(y * 0.048 + n * 0.11) +
            a * Math.sin(y * 0.018 + 0.37 * n) +
            Math.sign(n - 142) * 13 * knot,
          y,
        );
      }
      c.lineWidth = 0.48 + (i % 9) * 0.148;
      c.strokeStyle = i % 5 === 1 ? '#ffffff49' : i % 7 === 1 ? '#260d004e' : '#42220516';
      c.stroke();
    }
    for (let j = 0; j < 4; j++) {
      c.beginPath();
      c.ellipse(142, 299, 2 + 2 * j, 5 + j * 8, 0, 0, 2 * pi);
      c.strokeStyle = '#37190368';
      c.stroke();
    }
    for (let i = 0; i < 3400; i++) {
      c.fillStyle = i % 3 ? '#3a1c022b' : '#ffffff41';
      c.fillRect((i * 73) % 257, (i * 61) % 509, 0.93, 2 + (i % 13));
    }
    const shade = c.createLinearGradient(0, 0, 256, 0);
    shade.addColorStop(0, '#1f0b0056');
    shade.addColorStop(0.09, '#80370500');
    shade.addColorStop(0.93, '#80370500');
    shade.addColorStop(1, '#1f0b0050');
    c.fillStyle = shade;
    c.fillRect(0, 0, 256, 512);
  });
  const timber = new Set([
    wood,
    oak,
    pitch,
    0x985e33,
    0x80502d,
    0x75412a,
    0x542a1b,
    0x522d23,
    0x76452c,
  ]);
  function paint(color: number, fabric?: string) {
    const key = color + '/' + fabric;
    if (!mats.has(key)) {
      const metallic = color === brass || color === iron;
      const map =
        fabric && fabric !== 'lit' && fabric !== 'rail' && texture
          ? texture('TEXTURES/' + fabric + '.PCX')
          : timber.has(color)
            ? grain
            : null;
      mats.set(
        key,
        fabric === 'lit'
          ? new T.MeshBasicMaterial({ color })
          : metallic
            ? new T.MeshPhongMaterial({
                color,
                shininess: 25,
                specular: color === brass ? 0x8e7048 : 0x4f565f,
              })
            : new T.MeshLambertMaterial({ color, map }),
      );
    }
    const material = mats.get(key)!;
    material.userData.fabric = fabric;
    return material;
  }
  function put<P extends Parent>(parent: Parent, part: P, x: number, y: number, z: number) {
    part.position.set(x, y, z);
    parent.add(part);
    return part;
  }
  const group = (p: Parent, x = 0, y = 0, z = 0) => put(p, new T.Group(), x, y, z);
  function piece(
    p: Parent,
    g: T.BufferGeometry,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
    f?: string,
  ) {
    const m = put(p, new T.Mesh(g, paint(c, f)), x, y, z);
    m.scale.set(w, h, d);
    return m;
  }
  const box = (
    p: Parent,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
    f?: string,
  ) => piece(p, blocks, x, y, z, w, h, d, c, f);
  const ball = (
    p: Parent,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
    f?: string,
  ) => piece(p, oval, x, y, z, w, h, d, c, f);
  const post = (
    p: Parent,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    c: number,
    f?: string,
  ) => piece(p, barrel, x, y, z, r, h, r, c, f);
  function rod(p: Parent, a: number[], b: number[], r: number, c: number) {
    const A = new T.Vector3().fromArray(a),
      B = new T.Vector3().fromArray(b);
    const m = post(p, (A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2, r, A.distanceTo(B), c);
    m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), B.sub(A).normalize());
    return m;
  }
  const hoop = new T.TorusGeometry(1, 0.085, 6, 24);
  function ring(p: Parent, x: number, y: number, z: number, r: number, c: number) {
    return piece(p, hoop, x, y, z, r, r, r, c);
  }
  // Batch immobile timbers, shingles and windows once per port.
  function batch(p: T.Group) {
    const sets = new Map<string, T.Mesh[]>();
    p.updateWorldMatrix(true, true);
    const inv = p.matrixWorld.clone().invert();
    p.traverse((o) => {
      if (!(o instanceof T.Mesh) || o instanceof T.InstancedMesh) return;
      const key = o.geometry.uuid + o.material.uuid;
      if (!sets.has(key)) sets.set(key, []);
      sets.get(key)!.push(o);
    });
    for (const a of sets.values()) {
      if (a.length < 3) continue;
      const mesh = new T.InstancedMesh(a[0]!.geometry, a[0]!.material, a.length);
      a.forEach((v, i) => {
        mesh.setMatrixAt(i, inv.clone().multiply(v.matrixWorld));
        v.removeFromParent();
      });
      p.add(mesh);
    }
    // Instancing removes the leaves. Empty construction groups must not
    // cost a matrix multiply and traversal on every camera pass.
    function prune(node: T.Object3D) {
      for (let i = node.children.length - 1; i >= 0; i--) {
        const child = node.children[i]!;
        if (child instanceof T.Group) {
          prune(child);
          if (!child.children.length) node.remove(child);
        }
      }
    }
    prune(p);
  }
  function canvasMap(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
    const can = document.createElement('canvas');
    can.width = w;
    can.height = h;
    draw(can.getContext('2d')!);
    const t = new T.CanvasTexture(can);
    t.colorSpace = T.SRGBColorSpace;
    return t;
  }
  const glow = canvasMap(128, 128, (c) => {
    const f = c.createRadialGradient(64, 64, 1, 64, 64, 64);
    f.addColorStop(0, '#fff');
    f.addColorStop(0.17, '#ffffffa1');
    f.addColorStop(0.5, '#ffffff25');
    f.addColorStop(1, '#ffffff00');
    c.fillStyle = f;
    c.fillRect(0, 0, 128, 128);
  });
  const flame = [0xffa029, 0x6ad4ee].map(
    (color) =>
      new T.SpriteMaterial({
        map: glow,
        blending: T.AdditiveBlending,
        transparent: true,
        color,
        depthWrite: false,
      }),
  );
  function sign(
    p: Parent,
    x: number,
    y: number,
    z: number,
    label: string,
    angle: number,
    width = 128,
  ) {
    const t = canvasMap(768, 128, (c) => {
      c.fillStyle = '#321e14';
      c.fillRect(0, 0, 768, 128);
      c.strokeStyle = '#c69249';
      c.lineWidth = 5;
      c.strokeRect(5, 5, 758, 118);
      c.fillStyle = '#ffde9a';
      c.textAlign = 'center';
      c.font = 'bold 59px Georgia';
      c.fillText(label, 384, 84, 718);
    });
    const m = put(
      p,
      new T.Mesh(new T.PlaneGeometry(width, width / 6), new T.MeshBasicMaterial({ map: t })),
      x,
      y,
      z,
    );
    m.rotation.y = angle;
  }
  function gate(p: Parent, x: number, z: number, width: number, angle = 0) {
    const g = group(p, x, 0, z);
    g.rotation.y = angle;
    for (const i of [-1, 1]) {
      box(g, i * width * 0.5, 66, 0, 13, 142, 14, 0xffffff, 'BEAM02');
      rod(g, [i * width * 0.5, 85, 0], [i * (width * 0.5 - 40), 128, 0], 5, wood);
      box(g, i * width * 0.5, 11, 0, 18, 22, 18, iron);
    }
    box(g, 0, 133, 0, width + 42, 13, 16, 0xffddaa, 'BEAM01');
    return g;
  }
  function lamp(p: Parent, x: number, z: number, lower: boolean) {
    const g = group(p, x, 0, z);
    post(g, 0, 39, 0, 4, 91, wood);
    post(g, 0, 79, 0, 6, 4, brass);
    post(g, 0, 91, 0, 6, 15, lower ? 0xa9f4ff : 0xffd871, 'lit');
    post(g, 0, 100, 0, 8, 4, iron);
    for (const i of [-1, 1]) box(g, 6 * i, 91, 0, 1, 16, 3, iron);
    const s = put(g, new T.Sprite(flame[+lower]!), 0, 91, 0);
    s.scale.set(104, 104, 1);
  }
  function boot(p: Parent, x: number, y: number, z: number, c = wood) {
    const g = group(p, x, y, z);
    const leather = c === wood ? 0x9b5431 : c;
    // Raised heel, stitched welt, layered toe and worn leather folds.
    box(g, 0, 0.8, -1, 7.6, 1.6, 6, pitch);
    ball(g, 0, 1.7, 3.8, 4.7, 1.1, 9.3, pitch);
    ball(g, 0, 2.4, 4, 4.54, 0.9, 9, leather);
    ball(g, 0, 4.2, 3.8, 4.3, 2.4, 8.7, c);
    ball(g, 0, 5.9, 1, 4, 3.65, 5.9, c);
    for (let i = 0; i < 6; i++)
      post(g, 0, 7 + i * 2, 0, 3.75 + i * 0.15, 2.2, i === 1 ? leather : c);
    for (const h of [6.9, 9, 17.1])
      post(g, 0, h, 0, 4.3 + (h > 12 ? 0.56 : 0), 0.7, leather).rotation.z = 0.09 * Math.sin(h);
    post(g, 0, 18.3, 0, 5.08, 3.4, leather);
    post(g, 0, 20, 0, 5.3, 0.52, c);
    post(g, 0, 20.31, 0, 4.32, 0.16, 0x211515);
    for (const d of [-1, 1]) {
      rod(g, [d * 1.6, 8.4, 3.7], [d * 1.6, 16.9, 4.3], 0.48, leather);
      for (let i = 0; i < 4; i++) {
        const h = 9 + 1.85 * i,
          w = 3.97 + i * 0.17;
        ball(g, d * 1.6, h, w, 0.42, 0.42, 0.45, brass);
        rod(g, [d * 1.6, h, w + 0.28], [-d * 1.6, h + 1.8, w + 0.51], 0.17, flax);
      }
    }
    for (let i = 0; i < 18; i++) {
      const t = (pi * i) / 9;
      ball(g, 4.17 * Math.sin(t), 2.87, 4 + 8.22 * Math.cos(t), 0.2, 0.18, 0.28, flax);
    }
    batch(g);
    return g;
  }
  const cast = harbourCast();
  const residents: ReturnType<typeof cast>[] = [];
  function person(...args: Parameters<typeof cast>) {
    const actor = cast(...args);
    if (!args[5]) residents.push(actor);
    return actor;
  }
  function dinghy(p: Parent, x: number, z: number, length: number, width: number) {
    const g = group(p, x, 0, z);
    // Clinker planking follows flared ribs, sweeping up at stem and stern.
    const vertices: number[] = [],
      colors: number[] = [];
    const planks = [wood, 0x794025, 0x9b5b32, 0x6a371f, 0x24414b, oak].map((c) => new T.Color(c));
    const point = (i: number, j: number, d: number) => {
      const t = i / 8;
      return [
        length * 0.5 * t * (0.85 + 0.025 * j),
        3.8 * j + t ** 4 * 10,
        width * d * 0.5 * (1 - t ** 4 * 0.99) * (0.24 + 0.76 * Math.sqrt(j / 6)),
      ];
    };
    for (const d of [-1, 1]) {
      for (let i = -8; i < 8; i++) {
        for (let j = 0; j < 6; j++) {
          const a = point(i, j, d),
            b = point(i + 1, j, d),
            c = point(i + 1, j + 1, d),
            e = point(i, j + 1, d);
          for (const pt of [a, b, c, a, c, e]) {
            vertices.push(...pt);
            const rgb = planks[j]!;
            colors.push(rgb.r, rgb.g, rgb.b);
          }
        }
        rod(g, point(i, 6, d), point(i + 1, 6, d), 1.85, brass);
        if (i % 2 === 0) rod(g, point(i, 2, d), point(i, 6, d), 1.94, pitch);
      }
    }
    const skin = new T.BufferGeometry();
    skin.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    skin.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    skin.computeVertexNormals();
    g.add(new T.Mesh(skin, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })));
    box(g, 0, 4, 0, length * 0.77, 8, width * 0.23, pitch);
    for (let i = -3; i <= 3; i++)
      box(g, i * length * 0.111, 13, 0, length * 0.108, 3, width * (0.72 - 0.018 * i * i), wood);
    for (let i = -2; i <= 2; i++)
      box(g, i * length * 0.158, 20, 0, width * 0.115, 3, width * (0.91 - 0.041 * i * i), oak);
    batch(g);
    return g;
  }
  return {
    grain,
    blocks,
    paint,
    put,
    group,
    piece,
    box,
    ball,
    post,
    rod,
    ring,
    batch,
    canvasMap,
    flame,
    glow,
    sign,
    gate,
    lamp,
    boot,
    person,
    residents,
    dinghy,
  };
}
// The hull follows the deck polygon used by the party. Lines are made fast
// to the pier, so only slack rigging, lanterns and cloth move at anchor.
function landfall(parent: Parent, tools: ReturnType<typeof workshopTools>) {
  const { group, box, rod, ring, ball, post, batch, put, flame, canvasMap } = tools;
  const g = group(parent),
    { port, starboard, deck, lip, half, y } = arrival;
  const sides = [-1, 1],
    wine = 0x8e3023,
    blue = 0x254652,
    cord = 0xb88b57;
  const rig = (a: number[], b: number[], thick = 1.15, c = cord) => rod(g, a, b, thick, c);
  const woodwork = (a: number[], b: number[], r: number, c: number) => {
    const start = new T.Vector3().fromArray(a),
      end = new T.Vector3().fromArray(b);
    const m = box(
      g,
      (a[0]! + b[0]!) / 2,
      (a[1]! + b[1]!) / 2,
      (a[2]! + b[2]!) / 2,
      r,
      r,
      start.distanceTo(end) + 1,
      c,
    );
    m.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), end.sub(start).normalize());
  };
  // Curved strakes, knees and painted bulwarks. Leave a break on starboard.
  const stations = [
    [-80, 78],
    [80, 100],
    [y - half, 100],
    [y + half, 100],
    [240, 100],
    [345, 69],
    [400, 28],
  ] as const;
  const centre = (port + starboard) / 2;
  for (const d of sides) {
    for (let i = 1; i < stations.length; i++) {
      const [a, wa] = stations[i - 1]!,
        [b, wb] = stations[i]!;
      const ax = centre + wa * d,
        bx = centre + wb * d;
      const cut = d === 1 && i === 3;
      for (let j = 0; j < (cut ? 5 : 10); j++) {
        const h = -20 + 8 * j,
          taper = Math.max(0, 4 - j) ** 1.45 * 1.52;
        woodwork(
          [ax - d * taper, h, -a],
          [bx - d * taper, h, -b],
          7.85,
          j === 8 ? blue : j === 6 ? wine : j % 3 === 0 ? 0x75412a : wood,
        );
      }
      if (cut) continue;
      for (const h of [26, 44, 55])
        woodwork([ax, h, -a], [bx, h, -b], h === 55 ? 6 : 2.1, h === 55 ? oak : brass);
      for (let j = a; j < b; j += 28) {
        const x = ax + ((bx - ax) * (j - a)) / (b - a);
        box(g, x - d * 4, 37, -j, 5, 39, 6, 0x542a1b);
        post(g, x - d * 5, 51, -j, 3.8, 4, brass);
      }
    }
  }
  for (const [z, width] of [
    [80, 160],
    [-400, 56],
  ] as const) {
    box(g, centre, 16, z, width, 73, 9, wood);
    for (const h of [34, 48, 54]) box(g, centre, h, z, width + 8, 3, 12, h === 54 ? oak : brass);
  }
  for (let i = 0; i < 16; i++) {
    const x = starboard + 5 + 10 * i;
    box(g, x, 7, -y, 9.7, 3, half * 2, i % 3 === 1 ? 0x985e33 : 0x80502d);
    for (const d of sides) ball(g, x, 8.75, -y + d * 39, 0.98, 0.44, 0.98, iron);
  }
  for (const d of sides) {
    const z = -y + half * d;
    box(g, -160, 4, z, 161, 13, 4, wood);
    for (let n = 0; n < 5; n++) {
      const x = starboard + 40 * n;
      post(g, x, 23, z, 3.1, 44, wood);
      for (const h of [39, 44]) post(g, x, h, z, 3.72, 2.4, brass);
      if (n === 4) break;
      for (const h of [24, 41]) {
        rig([x, h, z], [x + 20, h - 4, z], 1.2);
        rig([x + 20, h - 4, z], [x + 40, h, z], 1.2);
      }
    }
    rig([starboard, 45, z + d * 20], [lip + 26, 24, z + d * 25], 2.42);
    // Stout coaming posts with brass lanterns and wire cages.
    for (const x of [starboard, lip + 2]) {
      const f = group(g, x, 0, z + d * 6);
      box(f, 0, 29, 0, 11, 54, 11, wood);
      for (const h of [19, 42, 52]) box(f, 0, h, 0, 12.5, 2.4, 12.5, brass);
      post(f, 0, 66, 0, 6.6, 18, 0xffcb69, 'lit');
      for (const k of sides) for (const l of sides) post(f, k * 4.8, 66, l * 4.8, 0.72, 20, iron);
      for (const h of [56, 76]) post(f, 0, h, 0, 8.8, 2.8, pitch);
      for (let j = 0; j < 4; j++) post(f, 0, 78 + j * 1.5, 0, 8 - j * 1.8, 1.8, brass);
      ball(f, 0, 84, 0, 2, 2, 2, brass);
      put(f, new T.Sprite(flame[0]!), 0, 65, 0).scale.set(90, 90, 1);
    }
  }
  function cask(x: number, z: number, r: number) {
    const b = group(g, x, deck, z);
    for (let j = 0; j < 9; j++)
      post(
        b,
        0,
        j * r * 0.26 + r * 0.13,
        0,
        r * (1 - 0.008 * (4 - j) ** 2),
        r * 0.27,
        j === 8 ? oak : wood,
      );
    for (const j of [1, 3, 6, 8])
      post(b, 0, r * 0.26 * j, 0, r * (1.053 - 0.008 * (4.5 - j) ** 2), r * 0.15, iron);
    for (let j = 0; j < 12; j++) {
      const t = (j * pi) / 6;
      for (const s of [-1, 1])
        rod(
          b,
          [r * Math.sin(t), 1.18 * r, r * Math.cos(t)],
          [0.88 * r * Math.sin(t), 1.18 * r + 1.1 * r * s, 0.88 * r * Math.cos(t)],
          0.46,
          pitch,
        );
    }
    post(b, r * 0.31, r * 2.39, 0, r * 0.13, 1.32, pitch);
  }
  cask(-282, -98, 16);
  cask(-257, -87, 12);
  cask(-411, -209, 20);
  cask(-398, -41, 18);
  for (const [x, z] of [
    [-273, -95],
    [-399, -257],
  ] as const) {
    for (let i = 0; i < 6; i++)
      ring(
        g,
        x + (i % 2),
        z === -95 ? 55 + i * 1.32 : 26 + i * 1.32,
        z,
        9 + i * 0.42,
        cord,
      ).rotation.x = pi / 2;
  }
  for (let i = 0; i < 13; i++) box(g, -429, 37, 69 - i * 7, 12, 30, 6, i % 2 ? oak : wood);
  const flags: T.Mesh<T.PlaneGeometry>[] = [];
  const pennant = canvasMap(256, 96, (c) => {
    c.fillStyle = '#9e3122';
    c.fillRect(0, 0, 256, 96);
    c.fillStyle = '#f9c975';
    c.fillRect(0, 5, 256, 5);
    c.fillRect(0, 86, 256, 5);
    c.translate(54, 48);
    for (let i = 0; i < 8; i++) {
      c.rotate(pi / 4);
      c.beginPath();
      c.moveTo(0, -32);
      c.lineTo(7, 0);
      c.lineTo(-7, 0);
      c.fill();
    }
  });
  const silk = new T.MeshLambertMaterial({ map: pennant, side: T.DoubleSide });
  for (const d of sides) {
    const x = centre,
      z = -y + d * 115,
      height = d === 1 ? 254 : 316;
    post(g, x, height * 0.5 + 14, z, 9, height, wood);
    for (const h of [29, 38, 77, height - 6, height + 12]) post(g, x, h, z, 10.7, 4, brass);
    rig([x, height + 1, z], [x + 110, height * 0.77, z], 3.7, wood);
    rig([x, height + 5, z], [x - 110, height * 0.77, z], 3.7, wood);
    const flag = put(
      parent,
      new T.Mesh(new T.PlaneGeometry(101, 35, 18, 4), silk),
      x + 51,
      height - 9,
      z,
    );
    flags.push(flag);
    for (const k of sides) {
      for (const edge of [58, 156])
        rig([x, height - 25, z], [x + k * 95, 49, -y + d * edge], 1.72, pitch);
      for (let i = 1; i <= 16; i++) {
        const a = i / 18;
        rig(
          [x + k * 95 * a, height - 25 - (height - 74) * a, z - d * 57 * a],
          [x + k * 95 * a, height - 25 - (height - 74) * a, z + d * 41 * a],
          0.73,
        );
      }
    }
    rig([x, height, z], [centre + 74, 52, -y + d * 52], 1.9);
    rig([x, height, z], [centre - 73, 52, -y + d * 49], 1.9);
    // Furled canvas lashed to the spar.
    for (let j = 0; j < 13; j++) {
      const off = (j - 6) * 15.9;
      const h = height * 0.64;
      ball(g, x + off, h, z, 15.2, 9 + Math.cos(j) * 2, 9.4, j % 3 ? 0xd4b68b : flax);
      post(g, x + off - 5, h, z, 10.4, 2.11, cord).rotation.z = pi / 2;
    }
  }
  rig([centre, 256, -45], [centre, 318, -275], 1.3);
  rig([centre, 313, -275], [centre, 55, -402], 1.8);
  rig([centre, 55, -395], [centre, 84, -505], 5, wood);
  // A windlass, a belaying rack, carved bollards and belayed lines.
  for (const d of sides) {
    const x = -338 + d * 28;
    post(g, x, 43, -349, 4, 41, wood);
    for (let j = 0; j < 4; j++) post(g, x, 56 + j * 1.71, -349, 6, 1.51, cord);
  }
  rig([-379, 50, -349], [-297, 50, -349], 6.3, oak);
  for (let j = 0; j < 13; j++) ring(g, -351 + 2 * j, 50, -349, 7.3, cord).rotation.y = pi / 2;
  batch(g);
  reflectPort(g);
  return (time: number) => {
    for (const flag of flags) {
      const p = flag.geometry.attributes.position!;
      for (let j = 0; j < p.count; j++) {
        const u = (p.getX(j) + 50.5) / 101;
        p.setZ(j, u * 10 * Math.sin(10 * u + time * 3.1 + flag.position.z));
      }
      p.needsUpdate = true;
    }
  };
}
export function seawardHD() {
  try {
    return localStorage.getItem('seaward-quality') !== 'Standard';
  } catch {
    return true;
  }
}

export function buildHarbour(
  scene: T.Scene,
  texture: (id: string) => T.DataTexture,
  renderer: T.WebGLRenderer,
  terrain: T.Group,
  redraw: () => void,
) {
  const tools = workshopTools(texture);
  const {
    blocks,
    paint,
    put,
    group,
    piece,
    box,
    ball,
    post,
    rod,
    ring,
    batch,
    canvasMap,
    flame,
    glow,
    sign,
    gate,
    lamp,
    boot,
    person,
    dinghy,
  } = tools;
  const hall = [group(scene), group(scene, deep)];
  const winds = landfall(hall[0]!, tools);
  const canals = hall.map((root, i) => canalDistrict(root, !!i, tools));
  const halo = new T.HemisphereLight(0xffedcd, 0x695846, 1.8);
  // A soft key follows the actor during a reading.
  const keyLight = put(scene, new T.PointLight(0xffe6bc, 0, 162, 1), 0, 0, 0);
  const sun = put(scene, new T.DirectionalLight(0xffce81, 2), -220, 380, 100);
  scene.add(halo);
  const waterMaps: T.DataTexture[] = [],
    lanterns: T.Group[] = [];
  const hulls: T.Group[] = [];
  const surfaces: T.Mesh[] = [];
  const locals: { id: Station; actor: ReturnType<typeof person>; angle: number }[] = [];
  const shade = new T.MeshBasicMaterial({
    map: glow,
    color: 0x160d08,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
  });
  const footprint = new T.PlaneGeometry(61, 40);
  function grounding(parent: T.Object3D, y = 0.7) {
    const patch = put(parent, new T.Mesh(footprint, shade), 0, y, 0);
    patch.rotation.x = -pi / 2;
    return patch;
  }
  const rain = new T.BufferGeometry();
  const flecks = Array.from({ length: 1100 }, (_, i) => [
    ((i * 317) % 3400) - 200,
    (i * 331) % 360,
    -((i * 131) % 1800),
  ]);
  rain.setAttribute('position', new T.Float32BufferAttribute(flecks.flat(), 3));
  const ash = new T.Points(
    rain,
    new T.PointsMaterial({
      color: 0xc2dcdf,
      size: 2.1,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    }),
  );
  hall[1]!.add(ash);
  // A short shower along the west embankment, away from the work lights.
  const drizzle = new T.BufferGeometry();
  const drops = new T.Float32BufferAttribute(new Float32Array(180 * 6), 3);
  drizzle.setAttribute('position', drops);
  const shower = new T.LineSegments(
    drizzle,
    new T.LineBasicMaterial({
      color: 0xb1ccdd,
      transparent: true,
      opacity: 0.21,
      depthWrite: false,
    }),
  );
  shower.frustumCulled = false;
  hall[1]!.add(shower);
  for (const lower of [false, true]) {
    const root = hall[+lower]!,
      fixed = group(root);
    const water = texture('TEXTURES/F_WATR01.PCX').clone();
    water.repeat.set(28, 24);
    water.needsUpdate = true;
    waterMaps.push(water);
    const ripples = put(
      root,
      new T.Mesh(
        new T.PlaneGeometry(5600, 4300),
        new T.MeshBasicMaterial({ color: lower ? 0x2a647a : 0x7293a3, map: water }),
      ),
      1360,
      waterline,
      -800,
    );
    surfaces.push(ripples);
    ripples.rotation.x = -pi / 2;
    const tiles = harbourPlan(lower),
      known = new Set(tiles.map((t) => t.x + 32 * t.y));
    for (const { x, y, tile } of tiles) {
      if (
        tile === 'crossing' ||
        tile === 'span' ||
        tile === 'apron' ||
        tile === 'deck' ||
        tile === 'plank'
      )
        continue;
      const a = x * u,
        b = -y * u;
      if (tile === 'office' || tile === 'watch') {
        box(fixed, a, 144, b, 162, 20, 162, lower ? iron : wood);
        if ((x + y) % 3 === 0) box(fixed, a + 49, 190, b - 45, 24, 84, 24, 0xffffff, 'BRIKC101');
        for (const i of [-1, 1]) {
          box(fixed, a + i * 76, 65, b - 76, 8, 130, 8, wood);
          box(fixed, a + i * 76, 124, b, 8, 10, 160, oak);
        }
      }
      for (const [dx, dy] of [
        [0, 1],
        [1, 0],
        [0, -1],
        [-1, 0],
      ] as const) {
        if (known.has(x + dx + 32 * (y + dy))) continue;
        const rim = group(fixed, a + dx * 79, 0, b - dy * 79);
        rim.rotation.y = (dx * pi) / 2;
        box(rim, 0, -17, 0, 160, 32, 8, 0xfce0b5, 'BEAM03');
        post(rim, -74, 1, 0, 6, 74, pitch);
        post(rim, -74, 28, 0, 7, 6, oak);
        if (tile === 'pier' || tile === 'stone') {
          if (
            !(x === 0 && y === 1) &&
            !(lower && y === 2 && dy === -1) &&
            (x + 2 * y + dx + dy) % 3 === 0
          )
            lamp(fixed, a + dx * 71 + dy * 54, b - dy * 71 + dx * 54, lower);
          if (!(y === 1 && dy === -1) && !(y === 5 && Math.abs(x - 12) <= 2))
            box(rim, 0, 21, 0, 160, 4, 4, oak);
        }
      }
    }
    // Terraced tenements, cross-braced storehouses and a night skyline.
    function house(x: number, z: number, h: number, angle = 0) {
      const f = group(fixed, x, 0, z);
      f.rotation.y = angle;
      box(f, 0, h / 2 - 14, -62, 142, h + 26, 122, lower ? 0x90b6c4 : 0xd9ac7e, 'BRIKC102');
      for (const side of [-1, 1]) {
        box(f, side * 38, h + 19, -60, 94, 12, 146, 0xa48070, 'CVWOD201').rotation.z = -side * 0.51;
        box(f, side * 67, h / 2, 1, 8, h, 6, pitch);
        rod(f, [side * 66, h - 57, 4], [side * 10, h - 6, 4], 3, wood);
        for (let top = h - 33; top > 28; top -= 62) {
          box(f, side * 36, top, 3, 26, 35, 3, wood);
          box(f, side * 36, top, 5, 19, 28, 2, lower ? 0x53859a : 0xe9a455, 'lit');
          box(f, side * 36, top, 7, 2, 30, 2, pitch);
          box(f, side * 36, top, 7, 22, 2, 2, pitch);
        }
      }
      box(f, 0, h - 2, 0, 158, 9, 12, pitch);
      box(f, 36, h + 45, -84, 18, 67, 23, iron);
    }
    for (let i = lower ? 0 : 2; i < 26; i++) {
      house(i * 152 - 320, -1910, 143 + ((i * 57) % 185));
      house(i * 152 - 320, 215, 100 + ((i * 91) % 160), pi);
    }
    for (let i = 0; i < 9; i++) house(-1300 + i * 151, 450, 125 + ((i * 93) % 186), pi);
    for (let i = 1; i < 5; i++) house(i * 150, -258, 126 + (((i + 3) * 49) % 60));
    for (let i = -2; i < 12; i++) house(-1290, -i * 152, 155 + ((i * 67) % 108), pi / 2);
    for (let i = 0; i < 3; i++) {
      const ship = dinghy(root, 380 + 940 * i, lower ? -430 - i * 98 : 66, 420, 122);
      if (lower) {
        ship.rotation.x = pi;
        ship.position.y = 210;
        hulls.push(ship);
      } else {
        ship.position.y = -16;
        post(ship, 0, 126, 0, 5, 238, wood);
        box(ship, 0, 184, 0, 174, 6, 6, pitch);
        rod(ship, [0, 234, 0], [187, 22, 0], 2, flax);
        rod(ship, [0, 234, 0], [-187, 22, 0], 2, flax);
        for (let j = 0; j < 7; j++)
          box(
            ship,
            0,
            182 - j * 17,
            Math.sin(j * 0.5) * 16,
            153 + j * 3,
            19,
            5,
            0xe6bb83,
            'CLOTH01',
          );
      }
      reflectPort(ship);
    }
    if (lower)
      for (const [x, z] of [
        [1260, -1160],
        [2360, -700],
        [900, -310],
      ] as const) {
        const ship = dinghy(root, x, z, 378, 108);
        reflectPort(ship);
        ship.position.y = 205;
        ship.rotation.x = pi;
        hulls.push(ship);
      }
    const welcome = gate(fixed, 162, -160, 154, -pi / 2);
    sign(welcome, 0, 119, 10, 'COBBLERS’ WHARF', 0, 151);
    lamp(fixed, 147, -100, lower);
    lamp(fixed, 147, -220, lower);
    for (let i = 0; i < 6; i++) {
      box(fixed, 320, -4, -228 - i * 4, 185, 10, 3, oak);
      box(fixed, 320, 91, -232 + i * 7, 180, 4, 8, i % 2 ? 0xa94e2e : flax).rotation.x = 0.24;
    }
    for (const x of [234, 402]) post(fixed, x, 45, -227, 4, 92, wood);
    for (let i = 0; i <= 22; i++) {
      const x = 238 + i * 7;
      rod(fixed, [x, 87, -227], [x + 14, 38 + Math.sin(i * 0.27) * 6, -224], 0.55, flax);
      if (i % 2 === 0) rod(fixed, [238, 85 - i * 2, -227], [400, 84 - i * 2, -224], 0.6, flax);
    }
    for (let i = 0; i < 28; i++) post(fixed, 720, 66, -560 - 17 * i, 2, 132, iron);
    for (const y of [10, 62, 110]) box(fixed, 720, y, -798, 5, 4, 472, brass);
    sign(fixed, 569, 89, -561, 'AVANIL', 0, 116);
    sign(fixed, 846, 89, -561, 'GUILD PAY', 0, 116);
    sign(fixed, 1033, 78, -800, 'DRAIN   ·   CROUCH', -pi / 2);
    if (!lower) {
      sign(fixed, 1035, 96, -480, 'GUILD WATCH', -pi / 2);
      gate(fixed, 1600, -1050, 143);
      sign(fixed, 1600, 116, -1050, 'CUSTOMS', 0);
      sign(fixed, 1510, 93, -1115, 'WATCH HOUSE', pi / 2);
    } else {
      sign(fixed, 807, 96, -1064, 'OFFICES', pi);
      sign(fixed, 2400, 97, -887, 'CHAIN BRAKE', 0);
      sign(fixed, 2880, 77, -887, 'LOW PASSAGE', 0);
    }
    // Keep station props out of the reflection batches.
    const evidence = group(root);
    for (const id of stationIds) {
      const t = stations[id];
      if (lower !== below(t.x)) continue;
      const x = t.x - (lower ? deep : 0),
        z = -t.y;
      if (
        id === 'captain' ||
        id === 'ferryman' ||
        id === 'baker' ||
        id === 'merra' ||
        id === 'boy' ||
        id === 'net' ||
        id === 'law' ||
        id === 'lantern'
      ) {
        const actor = person(
          root,
          x,
          z,
          id,
          { captain: 0, ferryman: 6, baker: 3, merra: 0, law: 1, lantern: 3, net: 4, boy: 2 }[id],
        );
        const angle = {
          captain: -0.7,
          ferryman: -0.91,
          baker: 1.37,
          merra: -0.76,
          law: 1.55,
          lantern: -pi * 0.5,
          net: -1.84,
          boy: -0.35,
        }[id];
        actor.g.rotation.y = angle;
        if (id === 'captain') actor.g.position.y = arrival.deck;
        grounding(actor.g);
        locals.push({ actor, angle, id });
        if (id === 'merra') {
          // The net continues into her left hand, with the shuttle in the right.
          actor.arms.forEach((v, j) => {
            v.rotation.y = j ? -0.52 : 0.54;
            v.rotation.x = -0.48;
          });
          actor.elbows.forEach((v) => (v.rotation.x = -1.24));
          rod(actor.hands[1]!, [0, -4, 0], [1, 4, 0], 0.48, flax);
          const stitch = group(actor.hands[0]!, 0, -2, 0);
          for (let k = 0; k < 6; k++) {
            rod(stitch, [0, k, 0], [8, k, 0], 0.1, flax);
            rod(stitch, [1.5 * k, 0, 0], [1.5 * k, 5, 0], 0.1, flax);
          }
        }
        if (id === 'ferryman') {
          actor.elbows[0]!.rotation.x = -1.53;
          actor.arms[0]!.rotation.y = 0.73;
          actor.arms[0]!.rotation.x = -0.34;
          const taper = group(actor.hands[0]!, 0, -2, 0);
          rod(taper, [0, 0, -1], [0, 0, 6], 0.55, flax);
          ball(taper, 0, 0, 7.5, 0.87, 0.94, 2.1, 0xffdb82, 'lit');
          put(taper, new T.Sprite(flame[0]!), 0, 0, 7).scale.set(28, 28, 1);
        }
        if (id === 'baker') {
          actor.elbows[0]!.rotation.x = -1.5;
          ball(actor.hands[0]!, 1, -1.7, 3.28, 5.2, 3.64, 2.8, 0xc67c34);
          actor.elbows[1]!.rotation.x = -1.18;
          box(actor.hands[1]!, 0, -5, 0, 1.3, 9, 0.5, iron);
        }
        if (id === 'law' || id === 'boy') {
          actor.elbows.forEach((v) => (v.rotation.x = -1.46));
          box(actor.hands[0]!, 4, 0, 0, 11, 2, 14, id === 'law' ? flax : iron);
        }
        if (id === 'lantern') {
          const hand = actor.hands[0]!;
          actor.elbows[0]!.rotation.x = -1.72;
          ring(hand, 0, -4, 0, 3, brass);
          post(hand, 0, -11, 0, 3, 9, 0x8be4ec, 'lit');
          for (const y of [-6, -16]) post(hand, 0, y, 0, 4, 1.5, iron);
          put(hand, new T.Sprite(flame[1]!), 0, -11, 0).scale.set(51, 51, 1);
        }
      } else if (
        [
          'tablet',
          'death',
          'work',
          'carbon',
          'fees',
          'tally',
          'oath',
          'master',
          'return',
          'loaf',
          'roll',
          'watch',
          'echo',
          'warning',
        ].includes(id)
      ) {
        box(evidence, x, 17, z, 42, 34, 27, 0xdac095, 'CVWOD101');
        const page = group(evidence, x, 39, z);
        page.rotation.x = -1.05;
        box(page, 0, 0, 0, 27, 21, 1, id === 'tablet' ? brass : flax);
        for (let i = 0; i < 5; i++) box(page, 0, 7 - i * 2.7, 0.7, 18 - (i % 3), 1, 0.3, wood);
        ball(page, 7, -7, 1, 2.4, 2.4, 1, id === 'work' ? 0x2c7543 : 0x9e241c);
      }
    }
    const arch = gate(fixed, 1600, -1360, 135);
    sign(arch, 0, 120, 11, 'THE EBB GATE', 0);
    sign(arch, 0, 120, -11, 'SEAWARD', pi);
    const customs = group(root, 1600, 109, -1356);
    piece(customs, new T.CylinderGeometry(10, 21, 29, 18), 0, -13, 0, 1, 1, 1, brass);
    post(customs, 0, -28, 0, 23, 4, brass);
    ball(customs, 0, -32, 0, 5, 6, 5, iron);
    lanterns.push(customs);
    const frame = gate(fixed, lower ? 2160 : 1680, -640, 112, lower ? pi / 2 : -pi / 2);
    sign(frame, 0, 116, 10, lower ? 'TO CRANE' : 'CHAIN FERRY', 0);
    batch(evidence);
    batch(fixed);
    reflectPort(fixed);
    reflectPort(customs);
  }

  const [upper, lower] = [hall[0]!, hall[1]!];
  const gates = hall.map((p, i) => {
    const mouth = box(p, 1600, 55, -1360, 132, 110, 4, 0x684d27, 'DOOR01_C');
    const ferry = box(p, i ? 2160 : 1680, 55, -640, 4, 110, 112, 0xa17643, 'ROTIRN02');
    return { mouth, ferry };
  });
  // The narrow customs landing is outside the party grid. Only freight
  // and the staged crew leave by this sill. The party uses the bell gate.
  const sill = group(lower, 1600, -6, -1160);
  box(sill, 0, 0, 0, 121, 10, 250, wood);
  gate(sill, 0, -15, 109);
  post(sill, 0, 108, -15, 21, 30, brass);
  for (const d of [-1, 1]) box(sill, 57 * d, 8, 0, 4, 7, 249, brass);
  batch(sill);
  const rig = group(upper, 1920, 0, -800);
  post(upper, 1920, 76, -800, 13, 215, wood);
  box(rig, 0, 180, 0, 520, 12, 10, oak);
  for (const d of [-1, 1]) {
    rod(rig, [0, 130, 0], [d * 190, 179, 0], 4, wood);
    for (const k of [-1, 1]) rod(rig, [d * 225, 179, 0], [d * 225, 98, k * 68], 2, flax);
  }
  function gangway(p: Parent, shade: boolean) {
    const deck = group(p);
    for (let i = 0; i < 32; i++)
      box(deck, i * 15.25 - 236, 0, 0, 15, 4, 160, shade ? 0x182b40 : oak);
    for (const d of [-1, 1]) box(deck, 0, 3, d * 77, 491, 3, 5, shade ? 0x71d2e7 : brass, 'lit');
    batch(deck);
    return deck;
  }
  gangway(rig, false).position.y = 102;
  batch(rig);
  const projection = gangway(lower, true),
    reflection = gangway(upper, true);
  function wheel(p: Parent, x: number, z: number) {
    const f = group(p, x, 46, z);
    ring(f, 0, 0, 0, 23, brass);
    for (let i = 0; i < 4; i++) box(f, 0, 0, 0, 4, 62, 4, oak).rotation.z = (i * pi) / 4;
    ball(f, 0, 0, 0, 6, 6, 6, brass);
    post(p, x, 22, z - 4, 6, 53, pitch);
    return f;
  }
  const capstan = wheel(upper, 1654, -800);
  capstan.rotation.y = -pi / 2;
  wheel(lower, 2400, -1494);
  const pin = post(upper, 1296, 29, -1334, 6, 48, brass);
  const chalk = ring(upper, 1450, 1, -1170, 55, 0xd4b985);
  chalk.rotation.x = -pi / 2;
  for (let i = 0; i < 3; i++) box(upper, 1450, 1, -1170, 126, 1, 2, flax).rotation.y = (i * pi) / 4;
  const cord = group(upper, 480, 0, -96);
  post(cord, 0, 65, 0, 0.61, 58, flax);
  for (const d of [-1, 1]) rod(cord, [0, 37, 0], [0, 30, d * 4.9], 0.52, flax);
  for (let i = 0; i < 3; i++) post(cord, 0, 37 + i * 0.87, 0, 1.33, 0.79, oak);
  const shoe = boot(cord, 0, 12, 0);
  shoe.rotation.y = 1.65;
  const darkBoot = boot(lower, 480, 0, -100, 0x142435);
  const gap = group(upper, 480, 0, -96);
  box(gap, 0, 1, 0, 54, 1.3, 25, 0x13202b, 'lit');
  for (const k of [-1, 1]) box(gap, k * 32, 1, 0, 8, 2, 30, oak);
  const step = group(gap);
  step.rotation.y = 1.65;
  ball(step, 0, 2, 0, 7, 1, 13, 0x05080c);
  post(step, 0, 5, 0, 4, 7, 0x16252d);
  ball(step, 0, 3, 0, 4.1, 1.8, 7.59, 0x8db2bd);
  for (let i = 0; i < 5; i++)
    ball(
      step,
      2.93 - i * 1.52,
      2.9,
      8.5 - 0.61 * i,
      1.02 - 0.09 * i,
      1.27 - i * 0.11,
      1.97 - i * 0.2,
      0xa9d2d4,
    );
  const prints = Array.from({ length: 5 }, (_, i) => {
    const pair = group(lower, 0, 4, -750 - i * 24);
    for (let j = 0; j < 12; j++)
      ball(pair, 1700 + j * 38, 0, j % 2 ? 5 : -5, 8, 1, 3.8, 0x9be2e2, 'lit');
    batch(pair);
    return pair;
  });
  const grille = group(lower, 2400, 0, -560);
  for (let i = -14; i <= 14; i++) post(grille, i * 16, 60, 0, 2, 120, iron);
  for (const y of [8, 54, 104]) box(grille, 0, y, 0, 474, 4, 5, brass);
  batch(grille);
  const gallery = group(lower, 2400, 0, -420);
  box(gallery, 0, 138, 0, 492, 11, 58, wood);
  for (const d of [-1, 1]) {
    box(gallery, d * 222, 79, 0, 17, 166, 19, oak);
    rod(gallery, [d * 222, 85, 0], [d * 158, 134, 0], 6, oak);
  }
  box(gallery, 0, 173, -28, 488, 5, 5, wood);
  for (let i = -10; i <= 10; i++) post(gallery, i * 21, 157, -28, 2, 35, oak);
  batch(gallery);
  const vey = person(lower, 2400, -430, 'vey', 2);
  vey.g.position.y = 144;
  vey.g.rotation.y = pi;
  box(vey.hands[1]!, 0, -1, 8, 1, 2.4, 16, 0xc0e5e9);
  const beam = group(lower, 2400, 0, -460);
  post(beam, 0, 115, 0, 7, 236, iron);
  box(beam, 0, 221, 0, 358, 9, 10, brass);
  const pans = [-1, 1].map((d) => {
    const f = group(lower, 2400 + d * 160, 0, -460);
    post(f, 0, 3, 0, 76, 6, iron);
    post(f, 0, 7, 0, 76, 2, brass);
    // Vertical stays clear the sailors. Above their heads the lines
    // converge at the eye that takes the travelling hook.
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const x = 65 * sx,
          z = 39 * sz;
        rod(f, [x, 7, z], [x, 99, z], 1.3, brass);
        rod(f, [x, 99, z], [0, 139, 0], 1.35, flax);
        ball(f, x, 99, z, 2.4, 2.8, 2.4, brass);
        ring(f, x, 10, z, 3.8, iron);
      }
    const edging = ring(f, 0, 8, 0, 72, iron);
    edging.rotation.x = pi / 2;
    edging.scale.set(74, 74, 14);
    for (let i = 0; i < 20; i++)
      ball(
        f,
        71 * Math.sin((i * pi) / 10),
        9,
        71 * Math.cos((i * pi) / 10),
        1.25,
        1.08,
        1.25,
        brass,
      );
    batch(f);
    grounding(f, 8.8).scale.set(3.1, 3.1, 1);
    ring(f, 0, 144, 0, 9, brass);
    return f;
  });
  const hook = group(lower, 2400, 0, -460);
  post(hook, 0, 186, 0, 2, 74, brass);
  ring(hook, 0, 155, 0, 12, 0xffdb70);
  const halyard = post(beam, 10, 114, 0, 2, 216, flax);
  const loose = group(beam, -14, 220, 0);
  post(loose, 0, -41, 0, 2, 82, flax);
  for (let i = 0; i < 7; i++) rod(loose, [0, -80, 0], [i - 3, -89 - i, i % 3], 0.65, flax);
  const boat = dinghy(pans[0]!, 0, 0, 166, 89);
  boat.position.y = 8;
  const chest = group(pans[1]!, 0, 9, 0);
  box(chest, 0, 22, 0, 87, 44, 55, 0xf8c277, 'CVWOD101');
  for (const d of [-1, 1]) {
    box(chest, d * 29, 23, 0, 6, 47, 58, iron);
    for (const j of [6, 21, 30, 39])
      for (const side of [-1, 1]) ball(chest, d * 29, j, side * 29, 1.2, 1.2, 0.9, brass);
    for (const j of [-22, 0, 22]) ball(chest, d * 29, 47, j, 1.32, 0.93, 1.32, brass);
    for (const j of [4, 41])
      for (const side of [-1, 1]) box(chest, d * 40, j, side * 26, 8, 6, 6, brass);
    ring(chest, d * 45, 22, 0, 6, iron).rotation.y = pi / 2;
  }
  box(chest, 0, 44.4, 0, 36, 0.94, 24, brass);
  box(chest, 0, 45, 0, 32, 0.92, 20, wood);
  for (const d of [-1, 1]) {
    ball(chest, d * 6, 46, 0, 5.6, 1.2, 5.6, d > 0 ? 0x336d53 : 0xa52b26);
    for (let k = 0; k < 4; k++)
      box(chest, d * 6, 47.26, 0, 7.92, 0.36, 0.91, brass).rotation.y = (k * pi) / 4;
  }
  box(chest, 0, 33, 0, 90, 3, 57, brass);
  box(chest, 0, 28, -30, 10, 13, 6, brass);
  for (let i = 0; i < 16; i++)
    ring(chest, 0, 3 + i * 3, -32, 3.4, iron).rotation.y = (i % 2) * 0.94;
  batch(chest);
  const slip = group(chest, 0, 35, -27);
  box(slip, 0, 0, -11, 28, 1, 26, flax);
  const ink = new T.MeshBasicMaterial({ color: 0x432611, transparent: true });
  for (let i = 0; i < 6; i++)
    piece(slip, blocks, 0, 1, -3 - i * 3, 20 - i, 0.4, 1, pitch).material = ink;
  const tow = post(lower, 2400, 31, -461, 2, 420, flax);
  tow.rotation.z = pi / 2;
  const people = Array.from({ length: 12 }, (_, i) => {
    const a = person(lower, 0, 0, 'crew', i);
    a.g.rotation.y = pi;
    grounding(a.g);
    return a;
  });
  const seals = [-1, 1].map((d) => {
    const stamp = group(people[0]!.trunk, d * 3.6, 12, 5.55);
    stamp.rotation.y = d * 0.29;
    ball(stamp, 0, 0, 0, 2.29, 2.44, 0.58, d === 1 ? 0x419870 : 0xb5362a, 'lit');
    ring(stamp, 0, 0, 0.49, 1.88, brass);
    for (let j = 0; j < 4; j++)
      box(stamp, 0, 0, 0.67, 0.29, 2.95, 0.16, 0xffcf6a, 'lit').rotation.z = (j * pi) / 4;
    return stamp;
  });
  // Pair the controls with their actual interaction points. Each can be
  // read from the pans or from the rail, in the same terms as the journal.
  const controls = group(lower);
  for (const id of ['boat', 'freight'] as const) {
    const s = stations[id];
    const f = group(controls, s.x - deep, 0, -s.y);
    box(f, 0, 13, 0, 11, 26, 10, wood);
    for (const y of [5, 23]) box(f, 0, y, 0, 13, 3, 12, iron);
    ring(f, 0, 34, 0, 10, brass);
    for (const d of [-1, 1])
      sign(f, 0, 15, d * 6, id === 'boat' ? 'BOAT' : 'CHEST', d === 1 ? 0 : pi, 43);
  }
  const pawl = group(controls, stations.bolt.x - deep, 0, -stations.bolt.y);
  const scope = group(controls, stations.check.x - deep, 0, -stations.check.y);
  for (const f of [pawl, scope]) {
    const red = f === pawl;
    post(f, 0, 3, 0, 18, 6, iron);
    post(f, 0, 8, 0, 15, 4, brass);
    post(f, 0, 23, 0, 10, 29, red ? 0x9a3024 : 0x22526a);
    for (const h of [13, 34, 38]) post(f, 0, h, 0, 11.8, 2.4, brass);
    box(f, 0, 23, 0, 69, 13, 24, wood);
    for (const d of [-1, 1]) {
      sign(f, 0, 23, d * 12.35, red ? 'FINAL LIFT' : 'CHECK LOAD', d === 1 ? 0 : pi, 66);
      box(f, 12 * d, 36, 0, 4, 16, 16, iron);
      ball(f, 12 * d, 40, 0, 2.8, 2.8, 2.8, brass);
    }
  }
  const lever = group(lower, pawl.position.x, 40, pawl.position.z);
  post(lever, 0, 16, 0, 2.85, 33, iron);
  post(lever, 0, 24, 0, 4, 11, 0xdf301c, 'lit');
  ball(lever, 0, 32, 0, 8, 8, 8, 0xdc2c16, 'lit');
  for (const h of [17, 26, 38]) post(lever, 0, h, 0, 5.51, 1.8, brass);
  rod(pawl, [0, 40, -9], [0, 40, 9], 6, brass);
  for (const d of [-1, 1]) rod(scope, [d * 11, 36, 0], [d * 21, 60, 0], 1.85, brass);
  for (const r of [16.4, 20]) ring(scope, 0, 61, 0, r, brass);
  for (let i = 0; i < 24; i++) {
    const a = (pi * i) / 12;
    rod(
      scope,
      [Math.cos(a) * 20, 61 + Math.sin(a) * 20, 0],
      [Math.cos(a) * (i % 6 ? 16 : 9), 61 + Math.sin(a) * (i % 6 ? 16 : 9), 0],
      0.78,
      flax,
    );
  }
  const rim = ring(scope, 0, 61, 0, 18.3, brass);
  rim.material = paint(0xffcc66, 'lit');
  const selected = group(lower);
  ring(selected, 0, 34, 0, 11.4, brass).material = paint(0xffcb61, 'lit');
  post(selected, 0, 47, 0, 2, 17, brass);
  post(selected, 0, 57, 0, 4, 5, iron);
  batch(controls);
  const inkMark = new T.MeshBasicMaterial({ color: 0xffe399 });
  const icons = stationIds.map((id) => {
    const t = stations[id],
      g = group(scene, t.x, 75, -t.y);
    box(g, 0, 0, 0, 8, 8, 2, 0xf9ca60, 'lit').rotation.z = pi / 4;
    box(g, 0, 0, 1.5, 4, 4, 1, 0x573419, 'lit').rotation.z = pi / 4;
    const halo = ring(g, 0, 0, 0, 11, brass);
    halo.material = inkMark;
    return { id, g, halo };
  });
  const skies = [false, true].map((cold) =>
    canvasMap(32, 512, (c) => {
      const tint = c.createLinearGradient(0, 0, 0, 512);
      tint.addColorStop(0, cold ? '#081522' : '#44384c');
      tint.addColorStop(0.33, cold ? '#1f3648' : '#9e6462');
      tint.addColorStop(0.5, cold ? '#335064' : '#be8060');
      c.fillStyle = tint;
      c.fillRect(0, 0, 32, 512);
    }),
  );
  const coldFog = new T.FogExp2(0x335064, 0.00165),
    warmFog = new T.FogExp2(0xbe8060, 0.00115);
  const cutTime: Partial<Record<Station, number>> = {
    captain: 4200,
    ferryman: 4400,
    baker: 3900,
    pilot: 4900,
    skiff: 4200,
    terrace: 4300,
    flour: 2700,
    merra: 5100,
    tom: 4300,
    boat: 2400,
    freight: 2400,
    check: 2600,
    boot: 3000,
    crane: 2100,
    chest: 3300,
    gate: 5800,
    bell: 2000,
    bolt: 4900,
  };
  const lighting = harbourLight(
    renderer,
    scene,
    hall,
    terrain,
    sun,
    halo,
    keyLight,
    tools,
    surfaces,
  );
  const wardrobe = portWardrobe(tools, redraw);
  const party = harbourParty(scene, tools, wardrobe.forge);
  const opponents = harbourOpponents(scene, tools, wardrobe);
  const lens = portraitLens(renderer);
  let focusDistance = 0;
  scene.updateMatrixWorld(true);
  scene.matrixWorldAutoUpdate = false;
  let time = 0,
    cold = false;
  let shot: string | undefined,
    started = 0;
  return {
    deck: projection,
    lighting,
    party,
    opponents,
    get time() {
      return time;
    },
    render(camera: T.PerspectiveCamera) {
      wardrobe.update(lighting.hd, time);
      lighting.before(camera, cold, time, !!shot);
      lens.render(scene, camera, focusDistance);
    },
    show(id?: string) {
      shot = id;
      started = performance.now();
    },
    get active() {
      return !!shot && performance.now() - started < (cutTime[shot as Station] ?? 0);
    },
    update(s: AdventureState<unknown>, camera: T.PerspectiveCamera, delta: number) {
      const h = s.seaward!;
      focusDistance = 0;
      if (camera.zoom !== 1) {
        camera.zoom = 1;
        camera.updateProjectionMatrix();
      }
      cold = below(s.position.x);
      time += Math.min(delta, 250) * 0.001;
      const t = time,
        dt = Math.min(performance.now() - started, cutTime[shot as Station] ?? 0) * 0.001;
      upper.visible = !cold;
      if (!cold) winds(t);
      canals[+cold]!.update(h, t, shot, dt, lighting.hd, lighting.wake);
      lower.visible = cold;
      scene.fog = cold ? coldFog : warmFog;
      scene.background = skies[+cold]!;
      halo.color.setHex(cold ? 0xabcff9 : 0xffe6c6);
      sun.color.setHex(cold ? 0x7dbdf6 : 0xffc180);
      waterMaps[+cold]!.offset.set(0.015 * t, 0.04 * Math.sin(t * 0.7));
      for (const [i, g] of gates.entries()) {
        g.mouth.visible = !h.bell;
        g.ferry.visible = !h.shortcut;
        lanterns[i]!.rotation.z = shot === 'bell' ? Math.sin(dt * 8) * Math.exp(-dt) * 0.72 : 0;
      }
      if (cold) {
        shower.visible =
          lighting.hd &&
          Math.abs(s.position.x - deep + 624) < 320 &&
          Math.abs(s.position.y - 960) < 332 &&
          !shot;
        if (shower.visible) {
          for (let i = 0; i < 180; i++) {
            const x = -711 + ((i * 79) % 290),
              y = 241 - ((i * 73 + 460 * t) % 252),
              z = -736 - ((i * 83) % 445);
            drops.setXYZ(i * 2, x, y, z);
            drops.setXYZ(i * 2 + 1, x + 1.6, y - 11, z + 0.7);
          }
          drops.needsUpdate = true;
        }
        hulls.forEach((g, i) => {
          g.rotation.z = Math.sin(t * 0.7 + i) * 0.075;
          g.position.y = 215 + Math.sin(t + i) * 12;
        });
        const xyz = rain.getAttribute('position');
        flecks.forEach(([x, y, z], i) =>
          xyz.setXYZ(i, x! + 13 * Math.sin(i + t), 360 - ((y! + t * (27 + (i % 13))) % 360), z!),
        );
        xyz.needsUpdate = true;
      }
      for (const { id, actor: a, angle } of locals) {
        if (!a.g.parent!.visible) continue;
        const speaking = shot === id,
          gesture = speaking ? Math.sin(dt * 2.7) : 0;
        const sewing = id === 'merra' && !speaking;
        a.head.rotation.x = sewing ? 0.52 + 0.12 * Math.sin(t * 3.1) : 0.07 * gesture;
        a.head.rotation.y = sewing
          ? -0.14
          : speaking
            ? 0.06 * Math.sin(dt * 1.9)
            : 0.19 * Math.sin(t * 0.9 + angle);
        a.trunk.rotation.x = (sewing ? 0.15 : 0.025) + 0.016 * Math.sin(t * 2.43 + angle);
        a.g.rotation.y = angle + (speaking ? 0.06 * gesture : 0);
        const weight = lighting.hd ? Math.sin(t * 1.52 + angle) * 0.83 : 0;
        const attention =
          Math.atan2(
            s.position.x - a.g.position.x - (cold ? deep : 0),
            -s.position.y - a.g.position.z,
          ) - angle;
        const gaze = sewing ? -0.49 : speaking ? 0.18 * gesture : Math.sin(attention);
        a.head.rotation.z = 0;
        if (lighting.hd) {
          a.head.rotation.y += 0.21 * gaze;
          if (!speaking) a.head.rotation.z = 0.026 * weight;
        }
        a.expression(t, gaze, lighting.hd);
        a.trunk.position.x = weight;
        a.trunk.rotation.z = -0.035 * weight;
        a.hands.forEach(
          (v, j) => (v.rotation.z = lighting.hd ? (j ? -1 : 1) * (0.13 + 0.06 * gesture) : 0),
        );
        if (id === 'captain') {
          a.arms[1]!.rotation.x = speaking ? -0.54 + 0.17 * gesture : -0.1;
          a.elbows[1]!.rotation.x = speaking ? -1.07 + 0.24 * gesture : -0.8;
          a.arms[0]!.rotation.z = -0.34;
          a.elbows[0]!.rotation.x = -1.43;
          a.arms[0]!.rotation.y = 1.09;
        }
        if (id === 'ferryman') {
          a.arms[1]!.rotation.y = -0.72;
          a.arms[1]!.rotation.x = -0.35;
          a.elbows[1]!.rotation.x = speaking ? -1.66 + 0.14 * gesture : -1.74;
        }
        if (id === 'baker') a.arms[0]!.rotation.x = speaking ? -0.34 - 0.23 * gesture : -0.08;
        if (id === 'merra') {
          a.elbows[1]!.rotation.x = sewing
            ? -1.19 - 0.26 * Math.sin(t * 3.1)
            : -0.77 + 0.24 * gesture;
          a.arms[1]!.rotation.y = sewing ? -0.61 + 0.37 * Math.sin(t * 3.1) : -0.3;
        }
      }
      const focus = harbourGuide(h, s.position).focus;
      for (const { g, id, halo: target } of icons) {
        const d = Math.hypot(s.position.x - g.position.x, s.position.y + g.position.z);
        g.visible = visibleStation(h, id) && d < 350 && d > 15 && !shot;
        if (!g.visible) continue;
        target.visible = focus.includes(id);
        g.position.y =
          (id === 'captain' ? arrival.deck : id === 'skiff' ? 32 : id === 'check' ? 12 : 0) +
          (target.visible ? 86 : 78) +
          Math.sin(t * 2) * 2;
        g.quaternion.copy(camera.quaternion);
        g.scale.setScalar(Math.max(0.45, d / 202));
      }
      const theta = h.arm === 2 ? -pi / 4 : h.arm === 1 ? 0 : pi / 2;
      rig.rotation.y = theta;
      capstan.rotation.z = theta;
      pin.visible = !h.pin;
      for (const deck of [projection, reflection]) {
        deck.rotation.y = theta;
        deck.position.set(1920, h.arm === 1 && deck === projection ? 0 : -12, -800);
        deck.scale.x = h.arm === 2 ? 1.82 : 1;
      }
      prints.forEach(
        (p, i) => (p.visible = h.crossed && h.arm === 1 && i <= (s.team?.members.length ?? 1)),
      );
      const b = shot === 'boot' ? Math.min(1, dt / 1.6) : 1;
      cord.position.y = 41 * (h.lowered ? 1 - b : b);
      shoe.rotation.z = 0.16 * Math.sin(t * 2.7);
      step.visible = h.lowered && b > 0.6;
      step.position.x = 21 * (1 - b);
      step.position.z = -5;
      darkBoot.visible = h.lowered;
      const escape = h.freed && shot === 'gate';
      grille.position.y = h.freed ? 124 * (escape ? Math.min(1, dt * 1.6) : 1) : 0;
      vey.g.visible = !!h.question;
      vey.arms[1]!.rotation.x = escape ? -1 + Math.cos(Math.max(0, dt - 3.1) * 6) * 0.8 : 0;
      loose.visible = h.freed && (!escape || dt > 3.1);
      loose.rotation.z = 0.13 * Math.sin(t * 3);
      halyard.rotation.z = h.freed ? 0.04 * Math.sin(t * 4) : 0;
      hook.position.x = h.hook === 'boat' ? 2240 : h.hook === 'chest' ? 2560 : 2400;
      lever.rotation.z = h.result ? 1.1 : -0.32;
      rim.visible = h.freed && !h.result;
      selected.visible = !!h.hook && !h.result;
      const chosen = stations[h.hook === 'boat' ? 'boat' : 'freight'];
      selected.position.set(chosen.x - deep, 0, -chosen.y);
      hook.visible = !h.result;
      slip.visible = shot === 'chest';
      slip.scale.z = Math.min(1, dt * 1.5);
      ink.opacity = Math.max(0, Math.min(1, 2.4 - dt));
      const lift = h.result ? (shot === 'bolt' ? Math.min(1, dt / 3.5) : 1) : 0;
      pans.forEach((p, i) => {
        const high = h.result === 'boat' ? i === 0 : i === 1;
        p.position.y = lift * (high ? 275 : -123);
        p.visible = lift < 1;
      });
      tow.visible = !h.freed;
      const pull = 0.5 + 0.5 * Math.sin(2 * pi * t * 1.5);
      people.forEach((a, i) => {
        const run = escape && i === 0 && dt < 3.6;
        if (!h.freed || run || (escape && dt < 2.1)) {
          const stride =
            Math.min(1, dt / 1.35) * 175 - Math.min(1, Math.max(0, dt - 1.35) / 0.45) * 93;
          a.g.position.set(
            run ? 2400 : 2213 + i * 34,
            run && dt > 1.35 ? -5 : 0,
            run ? -480 - stride : -457,
          );
          a.trunk.rotation.x = run
            ? dt > 1.35
              ? -0.78
              : 0.2
            : 0.28 + 0.32 * pull + Math.sin(i * 1.6) * 0.08;
          a.arms.forEach((v, j) => {
            v.rotation.x = run ? (j ? -1 : 1) * Math.sin(t * 10) * 0.67 : -0.98 - 0.4 * pull;
            a.elbows[j]!.rotation.x = run ? -1.11 : -0.37 - 0.52 * pull;
          });
        } else {
          const walk =
            h.result === 'shadow'
              ? Math.min(1, Math.max(0, (shot === 'bolt' ? dt : 6) - 0.12 * i) / 3.2)
              : 0;
          const talk = i === 0 && !h.result;
          a.g.position.set(
            talk ? 2265 : 2180 + (i % 6) * 24 - 690 * walk,
            talk ? 8 : h.result === 'shadow' ? 6 : 23 + pans[0]!.position.y,
            talk ? -520 : -474 + Math.floor(i / 6) * 28 - 635 * walk,
          );
          a.g.rotation.y = walk
            ? -0.8
            : shot === 'check' || shot === 'boat' || shot === 'freight'
              ? 0.19 * Math.sin(i)
              : pi;
          a.trunk.rotation.x = talk ? 0.08 : 0.2;
          a.head.rotation.y = talk ? 0.27 : Math.sin(t + i * 4) * 0.21;
          a.head.rotation.x = 0.06 * Math.sin(t * 1.9 + i);
          a.arms.forEach((v, j) => {
            v.rotation.x = talk ? -0.38 - 0.19 * Math.sin(t * 2 + j) : -0.16;
            a.elbows[j]!.rotation.x = talk ? -1.12 : -0.54;
          });
        }
        // The rejected boat stays below. Its crew step ashore beside the empty berth.
        if (h.result === 'chest' && lift > 0) {
          const land = Math.min(1, lift * 3);
          a.g.position.set(
            2180 + (i % 6) * 24,
            23 * (1 - land),
            -474 + Math.floor(i / 6) * 28 - 75 * land,
          );
        }
        a.g.visible =
          h.result === 'chest' ||
          lift < 1 ||
          (h.result === 'shadow' && shot === 'bolt' && dt < 4.8);
        a.legs.forEach((v, j) => {
          const stride = Math.sin(t * 10 + j * pi + i);
          v.rotation.x =
            run || h.result === 'shadow' ? 0.61 * stride : !h.freed ? (j ? 0.35 : -0.28) : 0;
          a.knees[j]!.rotation.x =
            run || h.result === 'shadow' ? Math.max(0, stride) * 0.65 : !h.freed ? 0.17 : 0;
        });
      });
      seals.forEach((m) => {
        m.visible = h.freed && (!escape || dt > 1.35);
        m.position.z = lighting.hd && wardrobe.ready ? 7.38 : 5.55;
      });
      keyLight.intensity = 0;
      if (!shot) return;
      keyLight.color.setHex(cold ? 0xbedfff : 0xffe8cb);

      const look = (x: number, y: number, z: number, tx: number, ty: number, tz: number) => {
        const o = cold ? deep : 0;
        camera.position.set(x + o, y, z);
        const portrait =
          lighting.hd && ['captain', 'ferryman', 'baker', 'merra', 'tom'].includes(shot!);
        if (portrait) {
          const dx = tx - x,
            dz = tz - z,
            range = Math.hypot(dx, dz);
          const turn = 4.4 / range;
          camera.lookAt(tx + o - dz * turn, ty + 6, tz + dx * turn);
          camera.zoom = 1.48 + 0.08 * T.MathUtils.smoothstep(dt, 0, 1.4);
          camera.updateProjectionMatrix();
          focusDistance = range;
        } else camera.lookAt(tx + o, ty, tz);
        camera.updateMatrixWorld();
        keyLight.intensity = cold ? 109 : 55;
        keyLight.position.set(tx + o + 0.55 * (x - tx) - 15, ty + 35, tz + 0.55 * (z - tz) + 5);
      };
      if (shot === 'captain') look(-315, arrival.deck + 65, -175, -285, arrival.deck + 49, -223);
      if (shot === 'ferryman') look(-1, 60, -647, 46, 46, -682);
      if (shot === 'baker') look(-946, 60, -958, -1010, 46, -974);
      if (shot === 'pilot') look(-702, 126, -855, -462, 41, -975);
      if (shot === 'skiff') look(-269, 134, -1255, -320, 60, -1164);
      if (shot === 'flour') look(-936, 66, -960, -987, 29, -960);
      if (shot === 'terrace') look(-1, 307, -1514, -330, 80, -853);
      if (shot === 'merra') look(267, 61, -167, 304, 47, -210);
      if (shot === 'tom') look(2246, 70, -578, 2265, 55, -520);
      if (shot === 'boat' || shot === 'freight' || shot === 'check')
        look(2400, 152, -114, 2400, 76, -446);
      if (shot === 'boot') look(517, 53 + cord.position.y, -120, 479, 14 + cord.position.y, -96);
      if (shot === 'crane') look(1690, 269, -1000, 1920, 42, -800);
      if (shot === 'bell') look(1560, 66, -1250, 1600, 90, -1360);
      if (shot === 'gate' && h.freed)
        dt < 3.1 ? look(2350, 66, -723, 2400, 49, -553) : look(2290, 158, -606, 2400, 178, -438);
      if (shot === 'chest') look(2580, 94, -558, 2560, 47, -489);
      if (shot === 'bolt' && h.result) {
        if (h.result === 'shadow' && dt > 1.2) look(1990, 190, -1300, 1870, 35, -830);
        else look(2230, 155, -815, 2380, 79, -454);
      }
    },
    dispose() {
      lens.dispose();
      party.dispose();
      opponents.dispose();
      wardrobe.dispose();
      lighting.dispose();
      canals.forEach((c) => c.dispose());
      skies.forEach((t) => t.dispose());
      rain.dispose();
      drizzle.dispose();
      shower.material.dispose();
      ash.material.dispose();
      tools.grain.dispose();
      glow.dispose();
      flame.forEach((m) => m.dispose());
    },
  };
}

/** A small tableau in the returned letter. No live visit or campaign writes. */
export function workshop(canvas: HTMLCanvasElement, home: boolean) {
  const tools = workshopTools();
  const { box, ball, post, ring, rod, group, person, boot, put, flame, glow, grain, canvasMap } =
    tools;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(36, 3, 1, 700);
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  renderer.setSize(1050, 350, false);
  const backdrop = canvasMap(32, 512, (c) => {
    const gradient = c.createLinearGradient(0, 0, 0, 512);
    gradient.addColorStop(0, home ? '#382418' : '#1c2438');
    gradient.addColorStop(0.71, home ? '#59351d' : '#925962');
    gradient.addColorStop(1, home ? '#392015' : '#d18b65');
    c.fillStyle = gradient;
    c.fillRect(0, 0, 32, 512);
  });
  scene.background = backdrop;
  // A low contact shadow keeps hands, boots and the folded skirt on the boards.
  const shade = new T.MeshBasicMaterial({
    map: glow,
    transparent: true,
    color: 0x1d0d09,
    opacity: 0.91,
    depthWrite: false,
  });
  const patch = new T.PlaneGeometry(1, 1);
  function shadow(x: number, z: number, w: number, h: number) {
    const a = put(scene, new T.Mesh(patch, shade), x, 0.32, z);
    a.rotation.x = -pi / 2;
    a.scale.set(w, h, 1);
  }
  scene.add(new T.HemisphereLight(0xffdfbe, 0x754929, 1.35));
  put(scene, new T.DirectionalLight(0xffce88, 2.4), -110, 95, 85);
  put(scene, new T.DirectionalLight(0x71a1ce, 1.7), 150, 60, -110);
  const merra = person(scene, 5, 14, 'merra');
  merra.trunk.rotation.x = 0.4;
  merra.legs.forEach((l) => (l.visible = false));
  // Fold her skirt onto the boards, above the kneeling legs.
  merra.standardSkirts.push(ball(merra.g, 0, 20, -3, 15, 7, 17, 0x37534f));
  for (const d of [-1, 1]) {
    ball(merra.g, d * 5, 19, -19, 4, 3.8, 7, pitch);
    merra.standardSkirts.push(ball(merra.g, d * 6, 20, 6, 6, 5, 8, 0x37534f));
  }
  for (let i = home ? -14 : 0; i < (home ? 46 : 32); i++)
    box(scene, i * 10 - 155, -3, -34, 9.7, 6, 171, i % 2 ? wood : 0x76452c);
  for (let i = 0; i < 5; i++) {
    post(scene, 130 - i * 17, 4, -35, 7, 9, oak);
    box(scene, 130 - i * 17, 10, -35, 14, 4, 14, pitch);
  }
  if (home) {
    for (let i = -10; i < 45; i++)
      box(scene, i * 10 - 165, 45, -49, 9.8, 94, 5, i % 3 ? wood : oak);
    box(scene, 0, 84, -44, 510, 8, 7, pitch);
    for (const x of [-157, -88, 136, 188]) {
      box(scene, x, 45, -43, 8, 92, 9, pitch);
      rod(scene, [x, 55, -42], [x - 24, 84, -42], 3, wood);
      rod(scene, [x, 55, -42], [x + 24, 84, -42], 3, wood);
    }
    for (const x of [-132, -109]) {
      const r = x === -132 ? 18 : 12;
      post(scene, x, r, -21, r * 0.79, r * 2, wood);
      for (const h of [0.4, 1.51, 1.87]) post(scene, x, r * h, -21, r * 0.82, 1.75, iron);
      for (let j = 0; j < 4; j++) ring(scene, x, 2 * r + j, -21, r * 0.59, oak).rotation.x = pi / 2;
    }
    shadow(-33, 23, 76, 45);
    shadow(-8, 37, 88, 49);
    for (const x of [-39, 88]) {
      box(scene, x, 45, -45, 72, 92, 6, pitch);
      for (let j = 0; j < 7; j++) box(scene, x - 30 + j * 10, 44, -41, 9.7, 84, 5, 0x522d23);
      for (const y of [16, 66]) box(scene, x, y, -37, 67, 5, 3, iron);
      ball(scene, x + 26, 37, -34, 3, 3, 3, brass);
    }
    box(scene, 88, 49, -36, 23, 27, 2, flax);
    for (let i = 0; i < 5; i++) box(scene, 88, 56 - 3 * i, -34, 16 - i, 1, 1, pitch);
    ball(scene, 92, 40, -34, 3, 3, 1, 0x9a1f12);
    for (const x of [3, 44]) box(scene, x, 44, -45, 9, 97, 9, pitch);
    box(scene, 23, 51, -42, 33, 40, 4, 0xffbd63, 'lit');
    box(scene, 23, 51, -36, 3, 40, 3, pitch);
    box(scene, 23, 51, -36, 34, 3, 3, pitch);
    box(scene, -38, 9, -15, 82, 18, 43, oak);
    const tom = person(scene, -35, -5, 'crew');
    tom.g.position.set(-35, -11, 6);
    tom.trunk.rotation.x = 0.2;
    for (const [i, d] of [-1, 1].entries()) {
      tom.legs[i]!.rotation.x = -1.36;
      tom.knees[i]!.rotation.x = 1.28;
      tom.legs[i]!.rotation.y = d * 0.16;
    }
    boot(scene, -42, 0, 24);
    merra.g.position.set(-10, -16, 36);
    merra.g.rotation.y = -1.99;
    merra.trunk.rotation.x = 0.74;
    merra.arms.forEach((a, j) => {
      a.rotation.x = -0.78;
      a.rotation.y = j ? -0.28 : 0.28;
      merra.elbows[j]!.rotation.x = -0.6;
    });
    camera.position.set(13, 62, 178);
    camera.lookAt(12, 31, -3);
  } else {
    merra.g.rotation.y = 0.32;
    merra.g.position.set(6, -16, 31);
    merra.trunk.rotation.x = 0.93;
    merra.head.rotation.x = -0.41;
    merra.arms.forEach((a, j) => {
      a.rotation.x = -0.99;
      a.rotation.z = j ? 0.18 : -0.18;
      merra.elbows[j]!.rotation.x = -0.54;
    });
    shadow(6, 27, 73, 71);
    for (let i = -2; i <= 2; i++) {
      const x = i * 62 - 26;
      post(scene, x, -20, 49, 6, 131, pitch);
      for (const h of [2, 31, 42]) post(scene, x, h, 49, 6.45, 3, iron);
      for (let k = 0; k < 4; k++) ring(scene, x, 31 + 1.6 * k, 49, 6.59, oak).rotation.x = pi / 2;
      if (i !== 0 && i !== 2) {
        rod(scene, [x, 33, 49], [x + 31, 22, 49], 1.22, oak);
        rod(scene, [x + 31, 22, 49], [x + 62, 33, 49], 1.22, oak);
      }
    }
    for (const x of [-145, -88, -19, 53, 115, 146]) {
      post(scene, x, -44, -73, 6, 90, pitch);
      rod(scene, [x, -41, -73], [x + 28, -2, -73], 4, wood);
    }
    // Facing the same water from beyond the quay. A distant row of roofs
    // and isolated hearths breaks the horizon behind the figure.
    scene.fog = new T.Fog(0x905e63, 283, 607);
    for (let i = -6; i <= 6; i++) {
      const x = i * 65 - 85,
        h = 64 + 32 * Math.sin(i * 31.7),
        z = -212 + Math.cos(i) * 20;
      box(scene, x, h / 2 - 70, z, 63, h + 4, 70, 0x243546);
      for (let j = 0; j < 4; j++) box(scene, x, h - 66 + 4 * j, z, 50 - 12 * j, 5, 70, 0x243546);
      for (const d of [-1, 1]) {
        box(scene, x + d * 16, h - 64, z, 41, 5, 77, 0x241e2a).rotation.z = -d * 0.56;
        for (let j = 0; j < 2; j++)
          box(
            scene,
            x + d * 14,
            h - 86 - j * 22,
            z + 36,
            6,
            9,
            2,
            (i + j + d) % 3 ? 0x142536 : 0xffae5f,
            'lit',
          );
      }
    }
    const ladder = group(scene, 15, 0, 54);
    for (const d of [-1, 1]) {
      rod(ladder, [d * 13, 1, -17], [d * 13, 1, 0], 1.7, flax);
      post(ladder, d * 13, -25, 0, 1.6, 53, flax);
      post(ladder, d * 13, 1, -17, 2, 6, iron);
      boot(ladder, d * 6, -63, 3);
    }
    for (let i = 1; i <= 4; i++) box(ladder, 0, -12 * i, 0, 30, 3, 3, oak);
    box(scene, 0, -73, 0, 2900, 4, 2800, 0x1a465a);
    for (let i = 0; i < 48; i++)
      box(scene, Math.sin(i * 67) * 173, -70, i * 5 - 80, 8 + (i % 17), 1, 1.8, 0x648896);
    post(scene, -87, 12, 12, 1.6, 25, iron);
    post(scene, -87, 26, 12, 5.2, 12, 0xffc871, 'lit');
    for (const y of [20, 32]) post(scene, -87, y, 12, 7, 2, iron);
    camera.position.set(88, 22, 248);
    camera.lookAt(5, -9, 39);
  }
  const light = put(
    scene,
    new T.Sprite(flame[0]!),
    home ? 22 : -87,
    home ? 51 : 26,
    home ? -32 : 12,
  );
  light.scale.set(112, 112, 1);
  const hd = seawardHD();
  const wardrobe = portWardrobe(tools, () => {
    wardrobe.update(hd, 0);
    renderer.render(scene, camera);
  });
  wardrobe.update(hd, 0);
  renderer.render(scene, camera);
  return () => {
    wardrobe.dispose();
    scene.traverse((m) => {
      if (m instanceof T.Mesh) {
        if (m instanceof T.InstancedMesh) m.dispose();
        if (
          m.material instanceof T.MeshLambertMaterial &&
          m.material.map &&
          m.material.vertexColors
        )
          m.material.map.dispose();
        m.geometry.dispose();
        m.material.dispose();
      }
    });
    backdrop.dispose();
    grain.dispose();
    glow.dispose();
    flame.forEach((m) => m.dispose());
    renderer.dispose();
  };
}
