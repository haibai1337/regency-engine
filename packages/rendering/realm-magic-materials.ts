import { CanvasSource, Mesh, MeshGeometry, Rectangle, Shader, Texture, type Sprite } from 'pixi.js';
import { localFragment, figureFragment, localVertex } from './realm-magic-shaders';
import { provinceRings } from '../core/geometry';
import type { Scenario } from '../core/schema';
import type { MagicCue, SurfaceMagic } from './realm-magic15';
import { variant, type MagicZone } from './realm-magic-geometry';

// One repeating field for the whole map. Coarse billows, fine turbulence and
// smooth variations are independent channels, sampled in world coordinates.
function cloudField() {
  const size = 256, canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!, data = ctx.createImageData(size, size);
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const value = new Float32Array(size * size);
  for (let cells = 4; cells <= 128; cells *= 2) {
    const grid = Float32Array.from({ length: cells * cells }, (_, i) => variant(i + cells * 64) - 0.5);
    const step = size / cells;
    for (let y = 0; y < size; y++) {
      const row = Math.floor(y / step), ty = smooth(y / step - row);
      const a = row * cells, b = ((row + 1) % cells) * cells;
      for (let x = 0; x < size; x++) {
        const col = Math.floor(x / step), next = (col + 1) % cells, tx = smooth(x / step - col);
        const lo = grid[a + col]! * (1 - tx) + grid[a + next]! * tx;
        const hi = grid[b + col]! * (1 - tx) + grid[b + next]! * tx;
        const f = lo * (1 - ty) + hi * ty, i = y * size + x;
        value[i] = value[i]! + f * (4 / cells) ** 0.72;
        if (cells === 8) data.data[i * 4 + 2] = 128 + value[i]! * 152;
        if (cells === 16) data.data[i * 4] = 128 + value[i]! * 161;
        if (cells === 32) value[i] = f;
        if (cells === 128) {
          data.data[i * 4] = data.data[i * 4]! + value[i]! * 38;
          data.data[i * 4 + 1] = 128 + value[i]! * 168;
          data.data[i * 4 + 3] = 255;
        }
      }
    }
  }
  ctx.putImageData(data, 0, 0);
  return new CanvasSource({ resource: canvas, addressMode: 'repeat' });
}

// The pen strokes are small original marks, independent of recovered fonts.
const glyphs = [
  'M0 -21 L0 21 M-10 -4 L0 -15 L10 -4 L0 8 Z M-7 12 L0 18 L7 12',
  'M-10 -18 L0 -7 L10 -18 M0 -7 L0 19 M-10 4 L0 -7 L10 4 M-5 14 L5 14',
  'M-8 20 L-8 -19 L9 -7 L-8 4 M-8 1 L9 18 M8 -15 L8 -20',
  'M0 -22 L0 22 M-10 -12 L10 9 L0 18 L-10 9 L10 -12 M-3 -17 L3 -17',
  'M-9 -20 L-9 13 L9 -13 L9 20 M-9 -12 L9 12 M-3 19 L-9 13 M9 -13 L3 -19',
];
function atlas(mist: CanvasSource) {
  const c = document.createElement('canvas');
  c.width = 64 * (7 + glyphs.length);
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  for (const [i, stops] of [
    [1, 0.86, 0.32, 0.08, 0], [1, 0.42, 0.12, 0.035, 0], [1, 1, 0.97, 0.2, 0],
  ].entries()) {
    const x = i * 64 + 32, glow = ctx.createRadialGradient(x, 32, 0, x, 32, 31);
    stops.forEach((v, j) => glow.addColorStop([0, 0.09, 0.24, 0.58, 1][j]!, `rgba(255,255,255,${v})`));
    ctx.fillStyle = glow;
    ctx.fillRect(x - 32, 0, 64, 64);
    if (!i) {
      ctx.fillStyle = '#fff';
      ctx.fill(new Path2D('M32 6L33 30L49 32L33 34L32 58L31 34L15 32L31 30Z'));
    }
  }
  ctx.fillStyle = '#fff';
  ctx.fill(new Path2D('M202 5L242 32L230 59L215 41Z'));
  // A fan of feathered, tapering shafts, bright at the foot.
  for (let i = 0; i < 61; i++) {
    const k = i / 60, x = 288 + 30 * (2 * k - 1);
    const grad = ctx.createLinearGradient(0, 0, 0, 64);
    const light = Math.sin(k * Math.PI) ** 2 * (0.18 + 0.5 * variant(i));
    for (const [t, alpha] of [[0, 0], [0.6, light], [0.88, light], [1, 0]] as const)
      grad.addColorStop(t, `rgba(255,255,255,${alpha})`);
    ctx.strokeStyle = grad;
    ctx.beginPath();
    ctx.moveTo(288 + (x - 288) * 0.46, 1);
    ctx.lineTo(x, 63);
    ctx.stroke();
  }
  glyphs.forEach((d, i) => {
    ctx.save();
    ctx.translate(352 + i * 64, 32);
    ctx.shadowColor = '#96e4ff';
    ctx.shadowBlur = 7;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3.4;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke(new Path2D(d));
    ctx.restore();
  });
  // A soft broken silhouette for airborne vapour, from the same field as the ground.
  const billow = ctx.createImageData(64, 64);
  const field = (mist.resource as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, 64, 64).data;
  for (let i = 0; i < 4096; i++) {
    const r = Math.hypot((i % 64) - 32, Math.floor(i / 64) - 32) / 31;
    const height = (field[i * 4]! + field[i * 4 + 1]!) / 340;
    billow.data.fill(255, i * 4, i * 4 + 3);
    billow.data[i * 4 + 3] = 255 * Math.max(0, 1 - r * r) ** 2 * height;
  }
  ctx.putImageData(billow, c.width - 128, 0);
  // Dressed stone, with three lit planes and the same grain as the mist.
  ctx.save();
  ctx.translate(c.width-64,0);
  for (const [path, colour] of [
    ['M3 19L24 6L61 13L41 28Z','#ded9c8'],
    ['M3 19L41 28L40 58L5 49Z','#857866'],
    ['M41 28L61 13L59 42L40 58Z','#473f39'],
  ] as const) {
    ctx.fillStyle = colour;
    ctx.fill(new Path2D(path));
  }
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = '#21190f';
  for (let i=0;i<4096;i++) {
    ctx.globalAlpha = field[i*4+1]! / 850;
    ctx.fillRect(i%64,Math.floor(i/64),1,1);
  }
  ctx.restore();
  const source = new CanvasSource({ resource: c });
  return Array.from({ length: 7 + glyphs.length }, (_, i) =>
    new Texture({ source, frame: new Rectangle(i * 64, 0, 64, 64) }));
}

// The native raster coast and rounded map ink can be several units apart.
// Feather only the interior. The triangles still provide the exact hard clip.
function edgeFalloff(z: MagicZone, province: Scenario['provinces'][number]) {
  const c = document.createElement('canvas');
  const density = Math.min(1.5, 256 / Math.max(z.rx, z.ry));
  c.width = Math.ceil(2 * z.rx * density);
  c.height = Math.ceil(2 * z.ry * density);
  const ctx = c.getContext('2d')!;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.scale(c.width / (2 * z.rx), c.height / (2 * z.ry));
  ctx.translate(-z.left, -z.top);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.lineJoin = 'round';
  for (const ring of provinceRings(province)) {
    ctx.beginPath();
    for (const [x, y] of ring) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.globalAlpha = 0.29;
    for (let i = 1; i <= 7; i++) {
      ctx.lineWidth = i * Math.min(3.2, Math.min(z.rx,z.ry) * 0.09);
      ctx.stroke();
    }
  }
  return new CanvasSource({ resource: c });
}

const uniforms = `
uniform vec4 uFrame; // seconds, zoom, normalized beat, phase
uniform vec4 uZone;  // centre and half extents
uniform float uKind;
varying vec2 vWorld;
varying vec2 vUv;
#define time uFrame.x
#define zoom uFrame.y
#define beat uFrame.z
#define mode uFrame.w
float ramp(float a, float b, float v) { return smoothstep(a,b,v); }
float peak(float t) { return ramp(0.0,0.34,t)*(1.0-ramp(0.54,1.0,t)); }
`;
const vertex = `
attribute vec2 aPosition;
attribute vec2 aUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
${uniforms}
void main() {
  vWorld = aPosition;
  vUv = aUV;
  vec2 pos = aPosition;
  if(uKind == 5.0 && aUV.y > 0.0) {
    float wave = 0.05*sin(pos.x*0.16 + time*1.1) + 0.035*sin(pos.y*0.37 - time);
    float h = clamp(13.0 + 2.0/zoom, 12.0, 21.0);
    h = min(h, 6.0 + min(uZone.z,uZone.w)*0.43);
    if(mode == 0.0) h *= ramp(0.18,0.49,beat) * (1.0 + 0.68*peak(beat));
    if(mode == 1.0) h *= 1.0 + 0.32*peak(beat);
    if(mode == 2.0) h *= 1.0 - 0.55*beat;
    pos += vec2(-0.115,-1.0)*h*(1.0+wave);
  }
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(pos,1.0)).xy,0.0,1.0);
}`;

const fragment = `precision highp float;
uniform sampler2D uMist;
uniform sampler2D uRim;
${uniforms}
float bell(float x) { return exp(-x*x); }
vec3 cloud(vec2 xy) { return texture2D(uMist, xy).rgb; }
vec4 paint(vec3 colour, float a) { return vec4(colour*a, a); }
vec4 gleam(vec3 colour, float a) { return vec4(colour*a, a*0.42); }

// Folded gauze with a silver hem. The light pools at the foot of the wall.
// Arc length controls the filaments, so zooming never changes their phase.
vec4 curtain() {
  float h = vUv.y, s = vUv.x;
  float build = mode == 0.0 ? ramp(0.16,0.38,beat) : 1.0;
  float flash = mode == 2.0 ? 0.0 : peak(beat);
  float surge = 0.91+0.09*sin(time*1.4+vWorld.x*0.12+vWorld.y*0.06);
  float fade = mode == 2.0 ? 1.0-beat : 1.0;
  if(h < 0.0) {
    float f = abs(h+2.0);
    float wet = bell(f*2.35) + 0.48*bell(f*8.0);
    if(mode == 1.0) fade = 1.0-ramp(0.22,0.67,beat);
    return gleam(vec3(0.31,0.58,0.87),wet*build*fade*surge*(0.24+0.22*flash));
  }
  vec2 tex = vec2(s*0.036, h*0.21-time*0.08);
  vec3 mist = cloud(tex);
  float fold = cloud(vec2(s*0.016,h*0.08-time*0.045) + 0.018*mist.gb).r;
  float thread = ramp(0.38,0.92,fold) * ramp(0.15,0.93,mist.r);
  float cap = 0.78+0.13*mist.r+0.075*fold;
  float film = 1.0-ramp(cap-0.18,cap+0.06,h);
  float glow = 0.24+0.34*fold+thread*0.6;
  vec4 col = paint(mix(vec3(0.04,0.20,0.37),vec3(0.37,0.78,0.96),fold),0.55*film);
  col += gleam(vec3(0.27,0.56,0.91),film*glow*(0.65+0.22*flash));
  float hem = bell((h-cap)*(10.0+9.0*zoom));
  col += gleam(vec3(0.66,0.88,1.0),hem*0.84 + 0.62*bell((h-0.05)*12.0));
  // Discontinuous, travelling silver discharge below the lip.
  float wire = cap-0.23 + (mist.g-0.5)*0.31 + (mist.b-0.5)*0.14;
  float arc = bell((h-wire)*26.0)*ramp(0.62,0.94,sin(s*0.094-time*3.0));
  col += gleam(vec3(0.84,0.97,1.0),arc*(0.12+flash));
  if(mode == 1.0) {
    vec3 split = cloud(vec2(s*0.028,h*0.22 + beat*0.12));
    float crack = abs(split.r-0.5+(split.g-0.5)*0.2);
    col += gleam(vec3(0.83,0.95,1.0),flash*bell(crack*24.0));
    fade *= ramp(beat-0.08,beat+0.10,0.19+crack+split.b*0.22);
  }
  return col * (build*fade*surge*(0.56+0.36*flash));
}
void main() {
  if(uKind == 5.0) { gl_FragColor = curtain(); return; }
  vec2 p = (vWorld - uZone.xy) / uZone.zw;
  vec2 q = vWorld * 0.0065;
  vec3 n = cloud(q + vec2(-time*0.013,time*0.006));
  vec3 haze = cloud(q * vec2(0.93,2.7) + vec2(-time*0.028,time*0.009) + n.br*0.095);
  float dist = length(p) + 0.15*(n.r-0.5) + 0.043*(haze.g-0.5);
  float wave = dist - (beat*2.65-0.12);
  float spread = 1.0-ramp(-0.21,0.2,wave);
  float burst = peak(beat);
  float impact = bell(wave*6.0)*burst;
  float live = mode == 0.0 ? spread : mode == 2.0 ? 1.0-beat : 1.0-spread;
  float veils = smoothstep(0.26,0.80,haze.r+0.28*(n.b-0.5));
  vec4 col = vec4(0.0);
  if(uKind == 0.0 && mode == 0.0) {
    float rush = dist - 4.65*beat;
    float current = (bell(rush*7.0) + 0.44*bell((rush+0.18)*13.0))*ramp(0.0,0.13,beat);
    col = gleam(vec3(0.47,0.77,1.0),0.82*current + (0.10+0.29*veils)*burst*spread);
  }
  if(uKind == 1.0) {
    float shaft = cloud(vec2(q.x + q.y*0.34 + 0.025*n.r + time*0.012, q.y*0.09)).r;
    float gold = ramp(0.35,0.83,shaft)*0.65 + 0.49*veils;
    col = paint(vec3(0.98,0.66,0.16),0.10) + gleam(vec3(1.0,0.78,0.27),gold*0.23);
    if(mode == 0.0)
      col += gleam(vec3(1.0,0.83,0.42),0.26*impact+burst*(0.07+0.23*gold));
    col *= live;
  }
  if(uKind == 2.0) {
    float rot = ramp(0.22,0.74,n.r+(haze.g-0.5)*0.26);
    vec3 dust = mix(vec3(0.27,0.285,0.18),vec3(0.27,0.17,0.12),rot);
    dust = mix(dust, vec3(0.105,0.079,0.125),veils);
    float gloom = 0.26+0.17*rot+0.18*veils;
    if(mode == 0.0) {
      float front = wave + 0.44*(n.b-0.5) + 0.24*(haze.r-0.5);
      live = 1.0-ramp(-0.18,0.09,front);
      dust *= 1.0 - 0.64*burst;
      gloom += burst*0.16;
      dust += vec3(0.18,0.035,0.22)*(bell((front+0.14)*14.0)+burst*veils*veils);
    }
    col = paint(dust,gloom*live);
  }
  if(uKind == 3.0) {
    float rain = cloud(q*vec2(3.1,0.36)-vec2(time*0.02,beat*1.25)).r;
    float fall = ramp(0.12,0.43,beat-0.13*p.y+0.14*(rain-0.5));
    float fumes = veils*ramp(0.35,0.60,beat)+0.38*rain;
    col = paint(mix(vec3(0.022,0.025,0.012),vec3(0.39,0.46,0.13),fumes),fall*(0.62+0.29*burst));
    col *= 1.0-ramp(0.57,1.0,beat);
  }
  if(uKind == 6.0) {
    float glint=bell((sin(3.*p.x+2.6*p.y+.71*time)+.27*n.b)*8.);
    float passing=bell((dist-2.95*(beat-.46))*6.5)*peak((beat-.44)*1.78);
    vec3 pearl=mix(vec3(.44,.67,.91),vec3(.97,.79,.43),haze.g);
    col=gleam(pearl,(.024+.10*glint*veils)*live+(mode==0. ? .43*passing : 0.));
  }
  if(mode == 1.0 || mode == 3.0) {
    float pulse = 0.75*impact + bell((beat-0.25)*8.0)*(0.16+0.44*veils);
    if(mode == 1.0) col += gleam(vec3(0.81,0.92,1.0),pulse);
    else if(uKind == 2.0) col += gleam(vec3(1.0,0.78,0.31),pulse);
    else col += paint(vec3(0.12,0.065,0.14),pulse);
  }
  float rim = texture2D(uRim,p*0.5+0.5).a;
  gl_FragColor = col * mix(0.18,1.0,rim);
}`;

const materialIds = { warding: 0, 'bless-land': 1, blight: 2, 'death-plague': 3, dispel: 4, wall: 5, 'honest-dealing': 6 };
const phaseIds = { cast: 0, dispel: 1, expire: 2, counter: 3 };

export class MagicMaterials {
  private mist = cloudField();
  readonly tiles = atlas(this.mist);
  private quad?: MeshGeometry;
  private plates = new Map<string, Texture>();

  /** Small pieces of painted metal and cloth, shared across visible casts. */
  plate(id: string, width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
    let texture = this.plates.get(id);
    if (!texture) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      draw(canvas.getContext('2d')!);
      texture = new Texture({ source: new CanvasSource({ resource: canvas }) });
      this.plates.set(id, texture);
    }
    return texture;
  }

  /** One shared unit quad. Bounds and atlas coordinates change through uniforms and
   * transforms. Both the terrain overview and the source figures are borrowed. */
  local(kind: number, image?: Texture, overview?: Sprite, fragment = image ? figureFragment : localFragment) {
    const rect = new Float32Array(4), uv = new Float32Array(4), controls = new Float32Array(4);
    const texture = image ?? overview?.texture ?? Texture.WHITE;
    const frame = texture.frame, src = texture.source;
    const u = frame.x / src.width, v = frame.y / src.height;
    const du = frame.width / src.width, dv = frame.height / src.height;
    const shader = Shader.from({
      gl: { vertex: localVertex, fragment, name: image ? 'magic-figure' : 'magic-air' },
      resources: { uMist: this.mist, uImage: src, local: {
        uMode: { type: 'f32', value: kind }, uRect: { type: 'vec4<f32>', value: rect },
        uAtlas: { type: 'vec4<f32>', value: uv }, uCast: { type: 'vec4<f32>', value: controls },
      } },
    });
    const geometry = this.quad ??= new MeshGeometry({
      positions: new Float32Array([0,0, 1,0, 1,1, 0,1]), indices: new Uint32Array([0,1,2, 0,2,3]),
    });
    const mesh = new Mesh({ geometry, shader, eventMode: 'none' });
    return {
      mesh, texture,
      place(x: number, y: number, left: number, top: number, w: number, h: number,
        p: number, a = 0, b = 0, c = 0, column = -1, row = 0) {
        mesh.visible = true;
        mesh.position.set(x + left, y + top);
        mesh.scale.set(w, h);
        rect[0] = left; rect[1] = top; rect[2] = w; rect[3] = h;
        controls[0] = p; controls[1] = a; controls[2] = b; controls[3] = c;
        if (overview) {
          uv[2] = du / overview.width; uv[3] = dv / overview.height;
          uv[0] = u + (x - overview.x) * uv[2]; uv[1] = v + (y - overview.y) * uv[3];
        } else {
          uv[2] = column < 0 ? du : du / 4; uv[3] = column < 0 ? dv : dv / 5;
          uv[0] = u + Math.max(0, column) * uv[2]; uv[1] = v + row * uv[3];
        }
      },
      destroy() { mesh.destroy(); shader.destroy(); },
    };
  }

  patch(geometry: MeshGeometry, zone: MagicZone, kind: SurfaceMagic | 'wall',
    province?: Scenario['provinces'][number]) {
    const frame = new Float32Array(4);
    const rim = province ? edgeFalloff(zone, province) : undefined;
    const shader = Shader.from({
      gl: { vertex, fragment, name: 'realm-magic' },
      resources: {
        uMist: this.mist,
        uRim: rim ?? Texture.WHITE.source,
        magic: {
          uZone: { type: 'vec4<f32>', value: new Float32Array([zone.cx, zone.cy, zone.rx, zone.ry]) },
          uKind: { type: 'f32', value: materialIds[kind] },
          uFrame: { type: 'vec4<f32>', value: frame },
        },
      },
    });
    const mesh = new Mesh({ geometry, shader, eventMode: 'none' });
    return {
      mesh,
      update(t: number, zoom: number, beat: number, phase: MagicCue['phase']) {
        frame[0] = t;
        frame[1] = zoom;
        frame[2] = beat;
        frame[3] = phaseIds[phase];
      },
      destroy() {
        mesh.destroy();
        geometry.destroy();
        shader.destroy();
        rim?.destroy();
      },
    };
  }
  destroy() {
    this.quad?.destroy();
    for (const plate of this.plates.values()) plate.destroy(true);
    this.plates.clear();
    this.mist.destroy();
    const source = this.tiles[0]!.source;
    this.tiles.forEach(t => t.destroy());
    source.destroy();
  }
}
