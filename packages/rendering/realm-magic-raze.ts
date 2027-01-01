import { Mesh, MeshGeometry, Shader, type Container, type Sprite, type Texture } from 'pixi.js';
import type { ArchitecturalSite } from './architecture';
import type { MagicCast } from './realm-magic15';
import type { MagicLights } from './realm-magic-lights';
import type { MagicMaterials } from './realm-magic-materials';
import { variant } from './realm-magic-geometry';
import { common } from './realm-magic-shaders';

const fault =
  common +
  `
void main(){
  vec2 p = uRect.xy + vUV*uRect.zw;
  vec2 g = p * vec2(1.,2.55) / uCast.y;
  vec3 n = field(g*.24);
  vec3 v = field(g*.15 + .041*(n.gb-.5));
  float r = length(g)+.22*(n.r-.5);
  float mask = (1.-ramp(.56,1.43,r))*band(beat,0.,.12,.69,.97);
  float vein = abs(v.r-.52+.17*(n.g-.5));
  float a = atan(g.y,g.x+.0001);
  float split = abs(sin(a*4.+.55*sin(a*3.)+1.9*(n.g-.5)+.74*(v.g-.5)));
  float line = min(split*.40,vein+.055);
  float wave = ramp(.0,.17,beat+.08-r*.14);
  float heat = mask*wave*(.71+.25*sin(beat*52.-r*9.)+bell((beat-.432)*39.));
  vec4 c = veil(vec3(.066,.012,.075),mask*.65);
  c += shine(vec3(1.,.049,.012),heat*(.87*bell(line*10.)+.22*n.r));
  c += shine(vec3(1.,.54,.12),1.31*heat*bell(line*48.));
  gl_FragColor = c;
}`;

// Wind shears the upper part of the mantle. A low wave of dense grit reaches
// the camera later than the initial fall, leaving the flying stone legible.
const grit =
  common +
  `
void main(){
  float t=beat, f=ramp(.45,.94,t);
  vec2 p=vUV*2.-1.;
  vec2 q=p*vec2(.45-.15*f,.23)+vec2(-.12*f,.21*f);
  vec3 n=field(q), dust=field(q*1.76+n.gb*.086);
  float d=length(vec2((p.x-.13*f)/(.59+.33*f),p.y+.18*f));
  float air=1.-ramp(.38,.93,d+.42*(n.r-.5)+.22*(dust.g-.5));
  float density=air*band(t,.47,.65,.735,.98)*uCast.y;
  float rim=ramp(.19,.89,dust.r*.55+n.g*.48-p.y*.27);
  gl_FragColor=veil(mix(vec3(.24,.17,.13),vec3(.86,.71,.52),rim),density*.89);
}`;

// A whole keep takes one draw. Each convex fragment has its own pivot, release
// and flight. The fan's last coordinate interpolates distance from broken edges.
const vertex = `
attribute vec2 aPosition;
attribute vec2 aUV;
attribute vec4 aStone;
attribute vec4 aFlight;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform float uTime;
varying vec2 vUV;
varying vec4 vRock;
void main(){
  float t=uTime, seed=aStone.w;
  float free=step(.001,aFlight.y);
  float travel=max(0.,(t-aFlight.x)/max(.01,aFlight.y))*free;
  float f=min(1.,travel);
  float bounce=sin(min(1.,max(0.,(travel-1.)*4.))*3.14159);
  float shake=smoothstep(.03,.38,t)*(1.-f);
  vec2 q=aPosition-aStone.xy;
  float lean=(sin(128.*t+seed*3.)*.03+sign(aStone.x)*.04)*shake;
  float angle=lean+(seed-.48)*f*4.6;
  float co=cos(angle), si=sin(angle);
  q=mat2(co,si,-si,co)*q;
  q.y*=1.-.44*f*f*f;
  q+=aStone.xy+vec2(aFlight.z*f,aFlight.w*f*f-4.*f*(1.-f)*(2.+seed*6.)-bounce*1.35);
  q+=vec2(sin(t*158.)*.57,cos(t*205.+seed)*.52)*shake;
  vRock=vec4(aStone.z,seed,f,1.-smoothstep(aFlight.x+aFlight.y+.048,aFlight.x+aFlight.y+.162,t));
  vUV=aUV;
  gl_Position=vec4((uProjectionMatrix*uWorldTransformMatrix*uTransformMatrix*vec3(q,1.)).xy,0.,1.);
}`;
const fragment = `
precision highp float;
varying vec2 vUV;
varying vec4 vRock;
uniform sampler2D uImage;
uniform vec4 uSize;
uniform vec4 uAtlas;
uniform float uTime;
void main(){
  vec4 ink=texture2D(uImage,uAtlas.xy+clamp(vUV,.002,.998)*uAtlas.zw);
  float edge=vRock.x, seed=vRock.y, t=uTime;
  float vein=abs(edge+.067*sin(103.*vUV.y+42.*vUV.x)+.034*sin(224.*vUV.x));
  float heat=smoothstep(.06,.19,t-.235*(1.-vUV.y)-.055*seed);
  heat*=(1.-smoothstep(.45,.69,t))*(1.-vRock.z*.8)*uSize.x;
  heat*=.86+.15*sin(t*49.+seed*7.);
  float chip=1.-smoothstep(.0,.13,edge);
  ink.rgb*=1.-.5*chip*max(heat,vRock.z)-.38*vRock.z;
  ink.rgb+=ink.a*heat*(vec3(.67,.065,.016)*exp(-4.3*vein)+vec3(1.2,.65,.14)*exp(-22.*vein));
  // The Imperial illustration includes a quay at lower left. Keep the port
  // sprite underneath and never send the waterfront into the air.
  float harbour=uSize.y*smoothstep(.53,.69,vUV.y-.28*vUV.x);
  gl_FragColor=ink*vRock.w*(1.-harbour);
}`;

type Point = [number, number];
type Impact = { x: number; y: number; hit: number; seed: number };
// Intersect the footprint with perpendicular bisectors. Shared cut lines meet
// exactly even where a large wall slab borders several small stones.
function cell([x, y]: Point, centres: Point[]) {
  let poly: Point[] = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  for (const [a, b] of centres) {
    if (x === a && y === b) continue;
    const distance = ([u, v]: Point) => (u - (x + a) / 2) * (a - x) + (v - (y + b) / 2) * (b - y);
    const next: Point[] = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]!,
        q = poly[(i + 1) % poly.length]!,
        d = distance(p),
        e = distance(q);
      if (d <= 0) next.push(p);
      if (d <= 0 !== e <= 0)
        next.push([p[0] + ((q[0] - p[0]) * d) / (d - e), p[1] + ((q[1] - p[1]) * d) / (d - e)]);
    }
    poly = next;
  }
  return poly;
}

export class Raze {
  readonly texture: Texture;
  readonly bounds;
  private x: number;
  private y: number;
  private w: number;
  private h: number;
  private foot: number;
  private harbour: boolean;
  private strength: number;
  private ground?: ReturnType<MagicMaterials['local']>;
  private cloud?: ReturnType<MagicMaterials['local']>;
  private masonry?: Mesh<MeshGeometry, Shader>;
  private impacts: Impact[] = [];

  constructor(s: Sprite, site: ArchitecturalSite, damage: NonNullable<MagicCast['damage']>) {
    this.x = s.x;
    this.y = s.y;
    this.w = s.width;
    this.h = s.height;
    this.texture = s.texture;
    this.foot = s.anchor.y;
    this.harbour = site.representedIds.length > 1;
    this.strength = damage.level === 0 ? 1 : 0.35 + (0.34 * damage.levels) / damage.previous;
    this.bounds = {
      radius: Math.max(70, this.w * 1.23),
      above: this.h * this.foot + 43,
      below: 38,
    };
  }

  private fracture() {
    const { w, h, foot, texture, strength } = this,
      full = strength === 1;
    const positions: number[] = [],
      uv: number[] = [],
      indices: number[] = [],
      stone: number[] = [],
      flight: number[] = [];
    const cols = full ? 8 : 6,
      rows = full ? 6 : 5;
    const centres: Point[] = Array.from({ length: cols * rows }, (_, i) => [
      ((i % cols) + 0.12 + 0.76 * variant(i)) / cols,
      (Math.floor(i / cols) + 0.12 + 0.76 * variant(i + 87)) / rows,
    ]);
    centres.forEach((pivot, i) => {
      const [u, v] = pivot,
        x = (u - 0.5) * w,
        y = (v - foot) * h;
      const seed = variant(i + 140),
        side = u < 0.5 ? -1 : 1;
      const outer = Math.abs(u - 0.5) > 0.36 - strength * 0.18 || v > 0.81 - strength * 0.17;
      const loose = (full || outer) && !(this.harbour && v > 0.53 + 0.28 * u);
      const release = loose
        ? 0.406 + 0.132 * variant(i + 38) + 0.042 * (1 - v)
        : 0.49 + 0.063 * seed;
      const dx = loose ? side * (0.06 + 0.55 * seed) * w * strength : 0;
      const dy = Math.max(0, -y + (0.03 + variant(i + 115) * 0.18) * h);
      const span = loose ? 0.075 + 0.05 * seed + Math.sqrt(dy / h) * 0.081 : 0;
      if (loose && v < 0.85 && i % 2 === 0)
        this.impacts.push({ x: x + dx, y: y + dy, hit: release + span, seed });
      const add = ([a, b]: Point, edge: number) => {
        positions.push((a - 0.5) * w, (b - foot) * h);
        uv.push(a, b);
        stone.push(x, y, edge, seed);
        flight.push(release, span, dx, dy);
      };
      const poly = cell(pivot, centres),
        base = positions.length / 2;
      add(pivot, 1);
      poly.forEach((p, j) => {
        add(p, 0);
        indices.push(base, base + j + 1, base + 1 + ((j + 1) % poly.length));
      });
    });
    const geometry = new MeshGeometry({
      positions: new Float32Array(positions),
      uvs: new Float32Array(uv),
      indices: new Uint32Array(indices),
    });
    geometry.addAttribute('aStone', { buffer: new Float32Array(stone), format: 'float32x4' });
    geometry.addAttribute('aFlight', { buffer: new Float32Array(flight), format: 'float32x4' });
    const { source, frame: f } = texture;
    const shader = Shader.from({
      gl: { vertex, fragment, name: 'magic-masonry' },
      resources: {
        uImage: source,
        wall: {
          uAtlas: {
            type: 'vec4<f32>',
            value: new Float32Array([
              f.x / source.width,
              f.y / source.height,
              f.width / source.width,
              f.height / source.height,
            ]),
          },
          uSize: {
            type: 'vec4<f32>',
            value: new Float32Array([strength, Number(this.harbour), 0, 0]),
          },
          uTime: { type: 'f32', value: 0 },
        },
      },
    });
    const mesh = new Mesh({ geometry, shader, eventMode: 'none' });
    mesh.position.set(this.x, this.y);
    return mesh;
  }

  paint(
    stage: Container,
    floor: Container,
    materials: MagicMaterials,
    lights: MagicLights,
    t: number,
    budget: number,
  ) {
    const { x, y, w, h, foot, strength: k } = this,
      r = Math.max(40, w * 0.83);
    if (!this.ground) {
      this.ground = materials.local(0, undefined, undefined, fault);
      floor.addChild(this.ground.mesh);
      this.masonry = stage.addChild(this.fracture());
    }
    this.ground.place(x, y, -1.55 * r, -0.63 * r, 3.1 * r, 1.26 * r, t, r);
    if (t > 0.47 && t < 0.98) {
      if (!this.cloud) {
        this.cloud = materials.local(0, undefined, undefined, grit);
        stage.addChild(this.cloud.mesh);
      }
      this.cloud.place(x, y, -1.32 * r, -31, 2.64 * r, 49, t, k * (this.harbour ? 0.66 : 1));
    }
    if (this.masonry?.shader) {
      this.masonry.visible = t < 0.954;
      this.masonry.shader.resources.wall.uniforms.uTime = t;
    }
    const dot = (
      i: number,
      dx: number,
      dy: number,
      a: number,
      b: number,
      color: number,
      opacity: number,
      angle = 0,
    ) => lights.draw(materials.tiles[i]!, x + dx, y + dy, a, b, color, opacity, angle, i >= 10);
    const pulse = (p: number) => (p > 0 && p < 1 ? Math.sin(Math.PI * p) : 0);
    const flash = pulse((t - 0.404) / 0.068);
    dot(1, 0, -h * 0.35, w * 2.7, h * 2, 0xff481a, flash * k);
    dot(0, 0, -h * 0.34, w * 1.8, h * 1.1, 0xffd692, flash);
    for (let i = 0; i < Math.ceil((28 + k * 46) * budget); i++) {
      const s = variant(i + 9),
        side = i % 2 ? -1 : 1,
        chip = i % 4 === 0;
      const f =
        (t - (chip ? 0.076 + 0.26 * s : 0.406 + 0.137 * variant(i + 111))) /
        (chip ? 0.13 : 0.12 + 0.133 * s);
      if (f <= 0 || f >= 1.35) continue;
      const d = Math.min(f, 1),
        size = chip ? 1.65 : 1.3 + (1 - s) * 3.95 * k;
      const dx =
        side * w * (0.13 + 0.21 * variant(i + 4) + d * (chip ? 0.12 : (0.17 + s * 0.64) * k));
      const dy =
        -h * foot * (0.22 + 0.55 * variant(i + 5)) * (1 - d * d) +
        8 * d * d -
        4 * d * (1 - d) * (chip ? 1.6 : (5 + s * 19) * k);
      dot(
        11,
        dx,
        dy,
        size * 1.15,
        size * (0.58 + 0.46 * variant(i + 27)),
        i % 3 ? 0xe4dbd9 : 0xb79987,
        Math.min(1, (1.35 - f) * 3.2),
        side * d * (1.9 + 6 * s),
      );
      if (!chip && i % 3 !== 0) dot(0, dx, dy - 9 * d, 2, 4, 0xff7025, pulse(f), d * 4);
    }
    for (const a of this.impacts) {
      const f = (t - a.hit) / 0.19;
      if (f <= 0 || f >= 1) continue;
      dot(
        10,
        a.x + 5 * f,
        a.y - 6 * f,
        12 + 19 * f,
        8 + 14 * f,
        0xbda280,
        0.64 * pulse(f),
        a.seed * 4,
      );
    }
    // Rolling heavier, ochre dust below the darker rising smoke.
    for (let i = 0; i < Math.ceil((14 + 27 * k) * budget); i++) {
      const s = variant(i + 42),
        side = i % 2 ? 1 : -1,
        smoke = i % 5 === 1,
        early = i % 6 === 0;
      const start = early ? 0.04 + 0.22 * s : 0.438 + 0.23 * variant(i + 13);
      const f = (t - start) / (early ? 0.34 : 0.37 + 0.08 * s);
      if (f <= 0 || f >= 1) continue;
      const radius = (early ? 14 : 17 + 20 * k) * (0.55 + 0.55 * s) * (0.56 + f * 1.4);
      const dx =
        side * w * (0.05 + 0.31 * variant(i + 17) + f * k * (smoke ? 0.18 : 0.55)) + 6 * f * f;
      const dy = smoke ? -h * (0.2 + 0.63 * f) - 19 * f : 4 + s * 5 - f * (8 + 16 * s);
      const colour = smoke ? 0x241d24 : i % 3 ? 0x947357 : 0xceae87;
      dot(
        10,
        dx,
        dy,
        radius * 1.28,
        radius * (smoke ? 1.3 : 0.85),
        colour,
        pulse(f) ** 0.8 * Math.min(1, (1 - t) * 9) * (early ? 0.44 : 0.54),
        side * (s - 0.5 + f * 0.42),
      );
    }
  }

  hide() {
    if (this.ground) this.ground.mesh.visible = false;
    if (this.cloud) this.cloud.mesh.visible = false;
    if (this.masonry) this.masonry.visible = false;
  }
  destroy() {
    this.ground?.destroy();
    this.cloud?.destroy();
    if (this.masonry) {
      const { geometry, shader } = this.masonry;
      this.masonry.destroy();
      geometry.destroy();
      shader?.destroy();
    }
  }
}
