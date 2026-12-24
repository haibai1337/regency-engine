import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

type BoneRecord = { name: string; parent: string | null; head: number[]; tail: number[] };
export interface ArcherAnatomy {
  version: number;
  height: number;
  bones: BoneRecord[];
  vertices: number[][];
  uv: number[][];
  faces: number[][][];
  weights: number[][];
}
export type ArcherEquipment = 'ordinary' | 'elite';
export const ARCHER_MODEL_HEIGHT = 80;
const V = (p: number[]) => new THREE.Vector3().fromArray(p);
const Y = new THREE.Vector3(0, 1, 0);
const safeName = (s: string) => 'archer_' + s.replace(/[^a-zA-Z0-9_]/g, '_');

export async function loadArcherAnatomy(signal: AbortSignal) {
  if (import.meta.env.MODE === 'engine') throw Error('This review model is unavailable.');
  const r = await fetch('/original/enhanced/battlefield/archer-3d-v1/body.json', { signal });
  if (!r.ok) throw Error('3D archer anatomy is unavailable; original art remains available.');
  const bytes = await r.arrayBuffer();
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (v) =>
    v.toString(16).padStart(2, '0'),
  ).join('');
  if (digest !== 'bf476b0ae80691cf99bf81751343c96dfc9d8cbbfb27176bdaffde69c9587164')
    throw Error('Archer anatomy hash mismatch');
  const data = JSON.parse(new TextDecoder().decode(bytes)) as ArcherAnatomy;
  if (
    data.version !== 1 ||
    data.vertices.length !== 13380 ||
    data.bones.length !== 163 ||
    data.faces.length !== 26756
  )
    throw Error('Archer anatomy contract mismatch');
  return { data, sourceBytes: bytes.byteLength };
}

function textile(quilted: boolean) {
  const size = 256,
    pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const noise = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const thread = (x % 3 === 0 ? 6 : 0) + (y % 3 === 0 ? 5 : 0);
      const seam = Math.min((x + y) % 48, (x - y + size * 48) % 48);
      const value =
        226 + (noise - Math.floor(noise)) * 17 - thread - (quilted && seam < 2 ? 52 : 0);
      const i = (y * size + x) * 4;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
      pixels[i + 3] = 255;
    }
  const map = new THREE.DataTexture(pixels, size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;
  return map;
}

/** Editable mesh/rig authoring. Distinct from the original billboard animation system. */
export class ArcherModel {
  readonly root = new THREE.Group();
  readonly skeleton: THREE.Skeleton;
  readonly bones = new Map<string, THREE.Bone>();
  readonly materials: Record<string, THREE.MeshStandardMaterial>;
  readonly clips: THREE.AnimationClip[];
  private records = new Map<string, BoneRecord>();
  private ids = new Map<string, number>();
  private bins = new Map<string, THREE.BufferGeometry[]>();
  private bow!: THREE.SkinnedMesh;
  private arrow!: THREE.Mesh;
  private wristOrientations = new Map<string, THREE.Quaternion>();
  private curlAxes = new Map<string, THREE.Vector3>();
  private gripRest: THREE.Vector3;
  private restHeight = 1.86;

  constructor(
    readonly anatomy: ArcherAnatomy,
    readonly equipment: ArcherEquipment,
  ) {
    this.root.name = 'Birthright_Anuirean_Archer_' + equipment;
    this.root.userData = {
      provenance: 'CC0 MakeHuman anatomy; Birthright HD authored equipment and pose interpretation',
      equipment,
      nativeReference: 628,
      productionApproved: false,
    };
    anatomy.bones.forEach((r, i) => {
      this.records.set(r.name, r);
      this.ids.set(r.name, i);
      const b = new THREE.Bone();
      b.name = safeName(r.name);
      this.bones.set(r.name, b);
    });
    for (const r of anatomy.bones) {
      const b = this.bones.get(r.name)!;
      b.position.copy(V(r.head));
      if (r.parent) {
        b.position.sub(V(this.records.get(r.parent)!.head));
        this.bones.get(r.parent)!.add(b);
      } else this.root.add(b);
    }
    this.root.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(anatomy.bones.map((r) => this.bones.get(r.name)!));
    this.skeleton.calculateInverses();
    const clothMap = textile(equipment === 'elite');
    this.materials = {
      skin: new THREE.MeshStandardMaterial({
        name: 'Skin',
        color: 0xd7ab8d,
        roughness: 0.9,
        vertexColors: true,
      }),
      cloth: new THREE.MeshStandardMaterial({
        name: 'Realm_cloth',
        color: 0x5b6167,
        roughness: 0.97,
        map: clothMap,
        vertexColors: true,
      }),
      trim: new THREE.MeshStandardMaterial({
        name: 'Realm_trim',
        color: 0xc1b8a0,
        roughness: 0.95,
        vertexColors: true,
      }),
      steel: new THREE.MeshStandardMaterial({
        name: 'Steel',
        color: 0x92989d,
        metalness: 0.48,
        roughness: 0.53,
        vertexColors: true,
      }),
      darksteel: new THREE.MeshStandardMaterial({
        name: 'Iron_edges',
        color: 0x40454a,
        metalness: 0.4,
        roughness: 0.62,
        vertexColors: true,
      }),
      leather: new THREE.MeshStandardMaterial({
        name: 'Leather',
        color: 0x493025,
        roughness: 0.92,
        vertexColors: true,
      }),
      wood: new THREE.MeshStandardMaterial({
        name: 'Bow_wood',
        color: 0x795336,
        roughness: 0.77,
        vertexColors: true,
      }),
      laminate: new THREE.MeshStandardMaterial({
        name: 'Bow_laminate',
        color: 0xb49a68,
        roughness: 0.8,
        vertexColors: true,
      }),
      horn: new THREE.MeshStandardMaterial({
        name: 'Horn_nocks',
        color: 0x282521,
        roughness: 0.58,
        vertexColors: true,
      }),
      mail: new THREE.MeshStandardMaterial({
        name: 'Mail',
        color: 0x555b5f,
        metalness: 0.4,
        roughness: 0.78,
        map: textile(true),
        vertexColors: true,
      }),
      eyes: new THREE.MeshStandardMaterial({
        name: 'Eye_sclera',
        color: 0xcac1ac,
        roughness: 0.6,
        vertexColors: true,
      }),
      iris: new THREE.MeshStandardMaterial({
        name: 'Eyes_and_hair',
        color: 0x30261f,
        roughness: 0.7,
        vertexColors: true,
      }),
    };
    for (const side of ['L', 'R']) {
      const wrist = this.records.get('wrist.' + side)!;
      const direction = V(this.records.get('finger3-1.' + side)!.head)
        .sub(V(wrist.head))
        .normalize();
      const spread = V(this.records.get('finger5-1.' + side)!.head)
        .sub(V(this.records.get('finger2-1.' + side)!.head))
        .normalize();
      const inward = direction
        .clone()
        .cross(spread)
        .normalize()
        .multiplyScalar(side === 'L' ? -1 : 1);
      this.wristOrientations.set(
        side,
        new THREE.Quaternion().setFromUnitVectors(direction, new THREE.Vector3(0, -1, 0)),
      );
      for (let finger = 1; finger <= 5; finger++)
        for (let segment = 1; segment <= 3; segment++) {
          const name = `finger${finger}-${segment}.${side}`,
            r = this.records.get(name);
          if (r)
            this.curlAxes.set(name, V(r.tail).sub(V(r.head)).normalize().cross(inward).normalize());
        }
    }
    this.gripRest = V(this.records.get('wrist.L')!.head).add(
      new THREE.Vector3(-0.018, -0.075, -0.006).applyQuaternion(
        this.wristOrientations.get('L')!.clone().invert(),
      ),
    );
    this.body();
    this.outfit();
    this.helmet();
    this.arms();
    this.eyes();
    for (const [material, parts] of this.bins) {
      const geometry = mergeGeometries(parts, false);
      parts.forEach((g) => g.dispose());
      const mesh = new THREE.SkinnedMesh(geometry, this.materials[material]);
      mesh.name = 'Archer_' + material;
      mesh.frustumCulled = false;
      this.root.add(mesh);
      mesh.bind(this.skeleton, new THREE.Matrix4());
    }
    this.bins.clear();
    this.makeBow();
    this.restHeight = new THREE.Box3().setFromObject(this.root).max.y;
    this.clips = this.animations();
    this.pose(0, 'S');
  }

  private finish(g: THREE.BufferGeometry, bone: string, material: string) {
    if (g.index) {
      const flat = g.toNonIndexed();
      g.dispose();
      g = flat;
    }
    const count = g.getAttribute('position').count;
    if (!g.hasAttribute('normal')) g.computeVertexNormals();
    if (!g.hasAttribute('uv'))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    if (!g.hasAttribute('color'))
      g.setAttribute(
        'color',
        new THREE.Float32BufferAttribute(new Float32Array(count * 3).fill(1), 3),
      );
    if (!g.hasAttribute('skinIndex')) {
      const ids = new Uint16Array(count * 4),
        weights = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        ids[i * 4] = this.ids.get(bone)!;
        weights[i * 4] = 1;
      }
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(ids, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
    }
    const bin = this.bins.get(material) ?? [];
    bin.push(g);
    this.bins.set(material, bin);
  }

  private body() {
    const data = this.anatomy;
    for (const isCloth of [false, true]) {
      const positions: number[] = [],
        uv: number[] = [],
        colors: number[] = [],
        indices: number[] = [],
        skinIds: number[] = [],
        skinWeights: number[] = [];
      const vertexMap = new Map<string, number>();
      for (const face of data.faces) {
        const center = new THREE.Vector3();
        const votes = new Map<number, number>();
        for (const pair of face) {
          center.add(V(data.vertices[pair[0]!]!));
          const w = data.weights[pair[0]!]!;
          for (let j = 0; j < w.length; j += 2)
            votes.set(w[j]!, (votes.get(w[j]!) ?? 0) + w[j + 1]!);
        }
        center.multiplyScalar(1 / 3);
        const winner = [...votes].sort((a, b) => b[1] - a[1])[0]![0];
        const region = data.bones[winner]!.name;
        const sleeve =
          region.startsWith('upperarm') &&
          center.distanceTo(V(this.records.get('upperarm01.' + region.slice(-1))!.head)) < 0.12;
        const torso =
          sleeve ||
          (/^(spine|breast|pelvis|root|clavicle|neck)/.test(region) &&
            center.y > 0.91 &&
            center.y < 1.55);
        const exposed =
          center.y > 1.51 ||
          (center.y < 0.79 && center.y > 0.11) ||
          /^(upperarm|lowerarm|wrist|finger|metacarpal)/.test(region);
        if (isCloth ? !torso : !exposed || torso) continue;
        for (const pair of face) {
          const vi = pair[0]!,
            ti = pair[1]!,
            key = `${vi}/${ti}`;
          let index = vertexMap.get(key);
          if (index === undefined) {
            index = positions.length / 3;
            vertexMap.set(key, index);
            const p = V(data.vertices[vi]!);
            if (isCloth) {
              p.x *= 1.08;
              p.z = (p.z - 0.035) * 1.14 + 0.045;
            }
            positions.push(p.x, p.y, p.z);
            const u = data.uv[ti] ?? [0, 0];
            uv.push(isCloth ? p.x * 2 + 0.5 : u[0]!, isCloth ? p.y * 2 : u[1]!);
            const noise = Math.sin(vi * 3.7) * 0.018;
            let shade = 0.98 + noise;
            if (!isCloth && p.y > 1.57 && p.y < 1.65 && p.z > 0.06) shade -= 0.12;
            colors.push(shade, shade * 0.98, shade * 0.96);
            const weights = data.weights[vi]!;
            for (let n = 0; n < 4; n++) {
              skinIds.push(weights[n * 2] ?? 0);
              skinWeights.push(weights[n * 2 + 1] ?? 0);
            }
          }
          indices.push(index);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIds, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
      g.setIndex(indices);
      g.computeVertexNormals();
      this.finish(g, 'root', isCloth ? 'cloth' : 'skin');
    }
  }

  private ellipsoid(
    center: THREE.Vector3,
    radii: THREE.Vector3,
    bone: string,
    material: string,
    dome = false,
  ) {
    const g = new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, dome ? Math.PI / 2 : Math.PI);
    g.scale(radii.x, radii.y, radii.z);
    g.translate(center.x, center.y, center.z);
    this.finish(g, bone, material);
  }

  private ring(
    rows: number[][],
    bone: string,
    material: string,
    start = 0,
    length = Math.PI * 2,
    segments = 48,
  ) {
    const positions: number[] = [],
      uv: number[] = [],
      indices: number[] = [];
    rows.forEach(([y, rx, rz, z = 0], row) => {
      for (let j = 0; j <= segments; j++) {
        const angle = start + (j / segments) * length;
        positions.push(Math.sin(angle) * rx!, y!, Math.cos(angle) * rz! + z);
        uv.push((j / segments) * 2, row / (rows.length - 1));
      }
    });
    for (let i = 0; i < rows.length - 1; i++)
      for (let j = 0; j < segments; j++) {
        const a = i * (segments + 1) + j,
          b = a + segments + 1;
        if (rows[1]![0]! > rows[0]![0]!) indices.push(a, a + 1, b, b, a + 1, b + 1);
        else indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    this.finish(g, bone, material);
  }

  private tube(points: THREE.Vector3[], radius: number, bone: string, material: string) {
    const g = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(points),
      Math.max(8, points.length * 5),
      radius,
      7,
      false,
    );
    this.finish(g, bone, material);
  }

  private outfit() {
    this.ring(
      [
        [1.085, 0.175, 0.125, 0.015],
        [1.0, 0.21, 0.14, 0.015],
        [0.88, 0.235, 0.15, 0.02],
        [0.79, 0.255, 0.16, 0.02],
      ],
      'spine05',
      'cloth',
    );
    this.ring(
      [
        [0.802, 0.257, 0.163, 0.02],
        [0.822, 0.254, 0.161, 0.02],
      ],
      'spine05',
      'trim',
    );
    for (let i = 0; i < 10; i++) {
      const start = (i * Math.PI * 2) / 10 + 0.015;
      this.ring(
        [
          [0.791, 0.258, 0.165, 0.02],
          [0.738, 0.265, 0.17, 0.02],
        ],
        'spine05',
        'steel',
        start,
        (Math.PI * 2) / 10 - 0.03,
        5,
      );
    }
    this.ring(
      [
        [1.055, 0.188, 0.137, 0.015],
        [1.092, 0.184, 0.133, 0.015],
      ],
      'spine05',
      'leather',
    );
    const buckle = new THREE.BoxGeometry(0.047, 0.039, 0.008);
    buckle.translate(0, 1.073, 0.154);
    this.finish(buckle, 'spine05', 'steel');
    const inset = new THREE.BoxGeometry(0.03, 0.023, 0.009);
    inset.translate(0, 1.073, 0.159);
    this.finish(inset, 'spine05', 'leather');
    if (this.equipment === 'elite') {
      this.ring(
        [
          [1.602, 0.063, 0.069, 0.042],
          [1.565, 0.075, 0.08, 0.032],
          [1.53, 0.1, 0.1, 0.025],
          [1.48, 0.145, 0.12, 0.027],
          [1.45, 0.18, 0.13, 0.027],
        ],
        'spine01',
        'mail',
      );
    } else {
      this.ring(
        [
          [1.541, 0.067, 0.075, 0.025],
          [1.552, 0.066, 0.074, 0.025],
        ],
        'spine01',
        'trim',
      );
    }
    for (const side of ['L', 'R']) {
      const foot = V(this.records.get('foot.' + side)!.head);
      const x = foot.x;
      this.ellipsoid(
        new THREE.Vector3(x, 0.063, 0.078),
        new THREE.Vector3(0.063, 0.065, 0.15),
        'foot.' + side,
        'leather',
      );
      this.ring(
        [
          [0.055, 0.052, 0.065, 0.025],
          [0.16, 0.06, 0.072, 0.025],
          [this.equipment === 'elite' ? 0.245 : 0.19, 0.065, 0.075, 0.025],
        ],
        'foot.' + side,
        'leather',
      );
      // Shift only this ankle shaft from the centerline onto its foot.
      const shaft = this.bins.get('leather')!.at(-1)!;
      shaft.translate(x, 0, 0);
      this.ellipsoid(
        new THREE.Vector3(x, 0.018, 0.079),
        new THREE.Vector3(0.066, 0.018, 0.154),
        'foot.' + side,
        'horn',
      );
      this.tube(
        [
          new THREE.Vector3(x - 0.05, 0.12, 0.075),
          new THREE.Vector3(x, 0.13, 0.1),
          new THREE.Vector3(x + 0.05, 0.12, 0.075),
        ],
        0.008,
        'foot.' + side,
        'leather',
      );
    }
  }

  private helmet() {
    const head = V(this.records.get('head')!.head);
    const y = head.y + 0.09,
      z = head.z - 0.008;
    this.ellipsoid(
      new THREE.Vector3(0, y, z),
      new THREE.Vector3(0.096, 0.125, 0.112),
      'head',
      'steel',
      true,
    );
    this.ring(
      [
        [y - 0.012, 0.098, 0.113, z],
        [y + 0.013, 0.096, 0.112, z],
      ],
      'head',
      'darksteel',
    );
    for (let row = 0; row < 3; row++)
      this.ring(
        [
          [y - row * 0.035, 0.099 + row * 0.004, 0.114 + row * 0.005, z],
          [y - 0.047 - row * 0.035, 0.105 + row * 0.006, 0.12 + row * 0.006, z],
        ],
        'head',
        'steel',
        Math.PI * 0.42,
        Math.PI * 1.16,
        24,
      );
    if (this.equipment === 'elite') {
      const points = Array.from({ length: 21 }, (_, i) => {
        const a = (i / 20) * Math.PI;
        return new THREE.Vector3(0, y + Math.sin(a) * 0.127, z + Math.cos(a) * 0.114);
      });
      this.tube(points, 0.007, 'head', 'darksteel');
      for (const sign of [-1, 1])
        this.ellipsoid(
          new THREE.Vector3(sign * 0.082, y - 0.065, z + 0.057),
          new THREE.Vector3(0.014, 0.062, 0.035),
          'head',
          'steel',
        );
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      this.ellipsoid(
        new THREE.Vector3(Math.sin(a) * 0.098, y + 0.004, z + Math.cos(a) * 0.114),
        new THREE.Vector3(0.0035, 0.0035, 0.0035),
        'head',
        'steel',
      );
    }
  }

  private arms() {
    for (const side of ['L', 'R']) {
      const name = 'upperarm01.' + side,
        shoulder = V(this.records.get(name)!.head);
      this.ellipsoid(
        shoulder.clone().add(new THREE.Vector3(0, 0.019, 0)),
        new THREE.Vector3(0.105, 0.065, 0.1),
        'clavicle.' + side,
        'steel',
        true,
      );
      const elbow = V(this.records.get('lowerarm01.' + side)!.head),
        axis = elbow.clone().sub(shoulder).normalize();
      this.ellipsoid(
        shoulder.clone().addScaledVector(axis, 0.035),
        new THREE.Vector3(0.079, 0.067, 0.077),
        name,
        'cloth',
      );
      for (let row = 0; row < 2; row++) {
        const p = shoulder.clone().addScaledVector(axis, 0.045 + row * 0.032);
        this.ellipsoid(
          p,
          new THREE.Vector3(0.079 - row * 0.008, 0.036, 0.076 - row * 0.006),
          name,
          'steel',
          true,
        );
      }
      if (this.equipment === 'elite') {
        const wrist = V(this.records.get('wrist.' + side)!.head),
          dir = wrist.clone().sub(elbow),
          midpoint = elbow.clone().lerp(wrist, 0.58);
        const g = new THREE.CylinderGeometry(0.045, 0.037, dir.length() * 0.72, 20, 1, true);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, dir.clone().normalize()));
        g.translate(midpoint.x, midpoint.y, midpoint.z);
        this.finish(g, 'lowerarm01.' + side, 'steel');
        for (const along of [0.3, 0.83]) {
          const p = elbow.clone().lerp(wrist, along);
          const strap = new THREE.CylinderGeometry(0.047, 0.047, 0.014, 20, 1, true);
          strap.applyQuaternion(
            new THREE.Quaternion().setFromUnitVectors(Y, dir.clone().normalize()),
          );
          strap.translate(p.x, p.y, p.z);
          this.finish(strap, 'lowerarm01.' + side, 'leather');
        }
      }
    }
  }

  private eyes() {
    for (const side of ['L', 'R']) {
      const p = V(this.records.get('eye.' + side)!.head);
      this.ellipsoid(p, new THREE.Vector3(0.012, 0.012, 0.012), 'head', 'eyes');
      this.ellipsoid(
        p.clone().add(new THREE.Vector3(0, 0, 0.011)),
        new THREE.Vector3(0.0054, 0.0054, 0.0027),
        'head',
        'iris',
      );
    }
  }

  private bowPoint(t: number, draw: number) {
    const y = (t - 0.5) * (this.equipment === 'elite' ? 1.58 : 1.48);
    const r = Math.abs(t - 0.5) * 2;
    const x =
      Math.sin(r * Math.PI) * 0.065 -
      draw * r * r * 0.19 +
      (this.equipment === 'elite' ? Math.pow(r, 12) * 0.035 : 0);
    return new THREE.Vector3(x, y, 0);
  }

  private bowMesh(
    name: string,
    rest: THREE.BufferGeometry,
    drawn: THREE.BufferGeometry,
    material: string,
  ) {
    const transform = new THREE.Matrix4().makeRotationFromQuaternion(
      this.wristOrientations.get('L')!.clone().invert(),
    );
    transform.setPosition(this.gripRest);
    rest.applyMatrix4(transform);
    drawn.applyMatrix4(transform);
    rest.morphAttributes.position = [drawn.getAttribute('position').clone()];
    const n = rest.getAttribute('position').count,
      ids = new Uint16Array(n * 4),
      weights = new Float32Array(n * 4),
      colors = new Float32Array(n * 3).fill(1);
    for (let i = 0; i < n; i++) {
      ids[i * 4] = this.ids.get('wrist.L')!;
      weights[i * 4] = 1;
    }
    rest.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(ids, 4));
    rest.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
    rest.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const mesh = new THREE.SkinnedMesh(rest, this.materials[material]);
    mesh.name = name;
    mesh.frustumCulled = false;
    this.root.add(mesh);
    mesh.bind(this.skeleton, new THREE.Matrix4());
    drawn.dispose();
    return mesh;
  }

  private makeBow() {
    const limb = (draw: number) =>
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(
          Array.from({ length: 17 }, (_, i) => this.bowPoint(i / 16, draw)),
        ),
        48,
        this.equipment === 'elite' ? 0.011 : 0.009,
        8,
        false,
      );
    this.bow = this.bowMesh('Archer_bow', limb(0), limb(1), 'wood');
    if (this.equipment === 'elite') {
      const strip = (draw: number) =>
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3(
            Array.from({ length: 17 }, (_, i) =>
              this.bowPoint(i / 16, draw).add(new THREE.Vector3(0.009, 0, 0)),
            ),
          ),
          48,
          0.0035,
          5,
          false,
        );
      this.bowMesh('Archer_bow_laminate', strip(0), strip(1), 'laminate');
      for (const end of [0, 0.95]) {
        const tip = (draw: number) =>
          new THREE.TubeGeometry(
            new THREE.CatmullRomCurve3(
              Array.from({ length: 5 }, (_, i) => this.bowPoint(end + i / 80, draw)),
            ),
            6,
            0.012,
            8,
            false,
          );
        this.bowMesh(`Archer_horn_nock_${end}`, tip(0), tip(1), 'horn');
      }
    }
    const line = (draw: number) => {
      const points = [
        this.bowPoint(0, draw),
        new THREE.Vector3(-0.6 * draw, 0.09, 0),
        this.bowPoint(1, draw),
      ];
      return new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0),
        2,
        0.0012,
        4,
        false,
      );
    };
    this.bowMesh('Archer_bowstring', line(0), line(1), 'trim');
    const grip = new THREE.CylinderGeometry(0.016, 0.016, 0.13, 14);
    grip.applyQuaternion(this.wristOrientations.get('L')!.clone().invert());
    grip.translate(this.gripRest.x, this.gripRest.y, this.gripRest.z);
    const n = grip.getAttribute('position').count,
      ids = new Uint16Array(n * 4),
      weights = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      ids[i * 4] = this.ids.get('wrist.L')!;
      weights[i * 4] = 1;
    }
    grip.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(ids, 4));
    grip.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
    const gripMesh = new THREE.SkinnedMesh(
      grip,
      new THREE.MeshStandardMaterial({ color: 0x38261d, roughness: 0.9 }),
    );
    gripMesh.name = 'Archer_bow_grip';
    this.root.add(gripMesh);
    gripMesh.bind(this.skeleton, new THREE.Matrix4());
    const shaft = new THREE.CylinderGeometry(0.0022, 0.0022, 0.91, 7);
    shaft.rotateZ(-Math.PI / 2);
    shaft.translate(-0.145, 0.09, 0);
    this.arrow = new THREE.Mesh(
      shaft,
      new THREE.MeshStandardMaterial({ name: 'Arrow_wood', color: 0x9c7b4d, roughness: 0.8 }),
    );
    this.arrow.name = 'Archer_arrow';
    this.root.add(this.arrow);
    const arrowhead = new THREE.ConeGeometry(0.008, 0.035, 4);
    arrowhead.rotateZ(-Math.PI / 2);
    arrowhead.translate(0.325, 0.09, 0);
    this.arrow.add(new THREE.Mesh(arrowhead, this.materials.steel));
    // The grip is a separate rigid attachment; nocks are intentionally modest.
    this.root.updateMatrixWorld(true);
  }

  private worldOrientation(name: string, desired: THREE.Quaternion) {
    const bone = this.bones.get(name)!,
      rootQ = this.root.getWorldQuaternion(new THREE.Quaternion()),
      parentQ = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
    bone.quaternion.copy(parentQ.invert().multiply(rootQ).multiply(desired));
    bone.updateWorldMatrix(false, true);
  }

  private arm(side: string, target: THREE.Vector3, pole: THREE.Vector3) {
    const upper = this.records.get('upperarm01.' + side)!,
      lower = this.records.get('lowerarm01.' + side)!,
      wrist = this.records.get('wrist.' + side)!;
    const shoulder = this.root.worldToLocal(
      this.bones.get(upper.name)!.getWorldPosition(new THREE.Vector3()),
    );
    const upperAxis = V(lower.head).sub(V(upper.head)),
      lowerAxis = V(wrist.head).sub(V(lower.head));
    const a = upperAxis.length(),
      b = lowerAxis.length(),
      d = target.clone().sub(shoulder),
      distance = THREE.MathUtils.clamp(d.length(), 0.015, a + b - 0.001);
    d.normalize();
    const bend = pole
      .clone()
      .sub(shoulder)
      .addScaledVector(d, -pole.clone().sub(shoulder).dot(d))
      .normalize();
    const along = (a * a - b * b + distance * distance) / (2 * distance),
      height = Math.sqrt(Math.max(0, a * a - along * along));
    const elbow = shoulder.clone().addScaledVector(d, along).addScaledVector(bend, height);
    this.worldOrientation(
      upper.name,
      new THREE.Quaternion().setFromUnitVectors(
        upperAxis.normalize(),
        elbow.clone().sub(shoulder).normalize(),
      ),
    );
    this.worldOrientation(
      lower.name,
      new THREE.Quaternion().setFromUnitVectors(
        lowerAxis.normalize(),
        target.clone().sub(elbow).normalize(),
      ),
    );
    this.worldOrientation(wrist.name, this.wristOrientations.get(side)!);
  }

  pose(timeMs: number, action: 'S' | 'A') {
    for (const bone of this.bones.values()) bone.quaternion.identity();
    const phase = action === 'A' ? (timeMs % 1207) / 1207 : 0;
    const raise =
      action === 'A'
        ? THREE.MathUtils.smoothstep(phase, 0.02, 0.25) *
          (1 - THREE.MathUtils.smoothstep(phase, 0.82, 1))
        : 0;
    const draw =
      action === 'A'
        ? THREE.MathUtils.smoothstep(phase, 0.25, 0.55) *
          (1 - THREE.MathUtils.smoothstep(phase, 0.72, 0.83))
        : 0;
    this.bones.get('spine02')!.rotation.x = Math.sin(timeMs / 1100) * 0.008;
    this.bones.get('head')!.rotation.y = raise * 1.25;
    this.root.updateMatrixWorld(true);
    const left = new THREE.Vector3(0.285, 1.0, 0.13).lerp(
      new THREE.Vector3(0.72, 1.56, 0.06),
      raise,
    );
    const right = new THREE.Vector3(-0.26, 0.96, 0.14).lerp(
      new THREE.Vector3(0.4 - draw * 0.28, 1.65, 0.06),
      raise,
    );
    this.arm('L', left, new THREE.Vector3(0.45, 1.08, -0.35));
    this.arm('R', right, new THREE.Vector3(-0.4, 1.55, -0.36));
    for (const side of ['L', 'R'])
      for (let finger = 1; finger <= 5; finger++)
        for (let segment = 1; segment <= 3; segment++) {
          const bone = this.bones.get(`finger${finger}-${segment}.${side}`);
          if (bone)
            bone.quaternion.setFromAxisAngle(
              this.curlAxes.get(`finger${finger}-${segment}.${side}`)!,
              (side === 'L' ? 1.1 : 0.16 + draw * 0.9) * (finger === 1 ? 0.4 : 1),
            );
        }
    this.root.traverse((object) => {
      if (object instanceof THREE.Mesh && object.morphTargetInfluences)
        object.morphTargetInfluences[0] = draw;
    });
    this.root.updateMatrixWorld(true);
    const grip = new THREE.Vector3();
    // Calculate actual attachment position via the bone's bind inverse.
    const bone = this.bones.get('wrist.L')!,
      bind = this.skeleton.boneInverses[this.ids.get('wrist.L')!]!;
    grip.copy(this.gripRest).applyMatrix4(bind).applyMatrix4(bone.matrixWorld);
    this.root.worldToLocal(grip);
    this.arrow.position.copy(grip);
    this.arrow.scale.setScalar(action === 'A' && phase > 0.3 && phase < 0.77 ? 1 : 0.00001);
    this.skeleton.update();
  }

  private animations() {
    const clips: THREE.AnimationClip[] = [];
    for (const action of ['S', 'A'] as const) {
      const times = action === 'A' ? Array.from({ length: 18 }, (_, i) => i * 0.071) : [0, 1, 2];
      const rotations = new Map<THREE.Bone, number[]>();
      const bow: number[] = [],
        arrowP: number[] = [],
        arrowS: number[] = [];
      for (const t of times) {
        this.pose(t * 1000, action);
        for (const bone of this.bones.values()) {
          const values = rotations.get(bone) ?? [];
          values.push(...bone.quaternion.toArray());
          rotations.set(bone, values);
        }
        bow.push(this.bow.morphTargetInfluences![0]!);
        arrowP.push(...this.arrow.position.toArray());
        arrowS.push(...this.arrow.scale.toArray());
      }
      const tracks: THREE.KeyframeTrack[] = [...rotations].map(
        ([bone, values]) =>
          new THREE.QuaternionKeyframeTrack(bone.name + '.quaternion', times, values),
      );
      this.root.traverse((object) => {
        if (object instanceof THREE.Mesh && object.morphTargetInfluences)
          tracks.push(
            new THREE.NumberKeyframeTrack(object.name + '.morphTargetInfluences[0]', times, bow),
          );
      });
      tracks.push(
        new THREE.VectorKeyframeTrack(this.arrow.name + '.position', times, arrowP),
        new THREE.VectorKeyframeTrack(this.arrow.name + '.scale', times, arrowS),
      );
      clips.push(
        new THREE.AnimationClip(action === 'A' ? 'Draw_interpretation_71ms' : 'Stand', -1, tracks),
      );
    }
    return clips;
  }

  setRealmColors(cloth: string, trim: string) {
    this.materials.cloth!.color.set(cloth);
    this.materials.trim!.color.set(trim);
  }
  get nativeScale() {
    return ARCHER_MODEL_HEIGHT / this.restHeight;
  }
  info() {
    let triangles = 0,
      meshes = 0;
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        meshes++;
        triangles += (o.geometry.index?.count ?? o.geometry.getAttribute('position').count) / 3;
      }
    });
    return {
      equipment: this.equipment,
      triangles,
      meshes,
      bones: this.bones.size,
      clips: this.clips.map((c) => c.name),
      heightNative: ARCHER_MODEL_HEIGHT,
      representation: 'skinned-3d-mesh' as const,
    };
  }
  async exportGlb() {
    // Export a separate skeleton so rendering can continue during asynchronous image encoding.
    const clone = cloneSkinned(this.root);
    const mixer = new THREE.AnimationMixer(clone);
    try {
      clone.scale.setScalar(1);
      clone.position.set(0, 0, 0);
      clone.quaternion.identity();
      clone.visible = true;
      mixer.clipAction(this.clips[0]!).play();
      mixer.setTime(0);
      clone.updateMatrixWorld(true);
      const result = await new GLTFExporter().parseAsync(clone, {
        binary: true,
        animations: this.clips,
        onlyVisible: false,
      });
      if (!(result instanceof ArrayBuffer))
        throw Error('GLB export did not return a binary model.');
      return result;
    } finally {
      mixer.uncacheRoot(clone);
      clone.traverse((object) => {
        if (object instanceof THREE.SkinnedMesh) object.skeleton.dispose();
      });
    }
  }
  dispose() {
    const geometries = new Set<THREE.BufferGeometry>(),
      materials = new Set<THREE.Material>(),
      textures = new Set<THREE.Texture>();
    for (const m of Object.values(this.materials)) {
      materials.add(m);
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) textures.add(v);
    }
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        geometries.add(o.geometry);
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          materials.add(m);
          for (const v of Object.values(m)) if (v instanceof THREE.Texture) textures.add(v);
        }
      }
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
    this.skeleton.dispose();
    this.root.removeFromParent();
    this.root.clear();
  }
}
