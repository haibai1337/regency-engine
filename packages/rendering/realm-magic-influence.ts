import type { Scenario } from '../core/schema';
import { roomAt } from './holding-markers';
import { terrainFootprint } from './terrain-placement';
import type { MagicScene, MagicPoint, MagicArt } from './realm-magic-casts';
import { magicZone, variant } from './realm-magic-geometry';
import type { MagicMaterials } from './realm-magic-materials';
import type { MagicLights } from './realm-magic-lights';
import { common } from './realm-magic-shaders';

type Group = MagicPoint & { room: number };
export function gatherings(p: Scenario['provinces'][number], scene: MagicScene, art: MagicArt) {
  const z = magicZone(p),
    near: MagicPoint[] = [],
    reserved: MagicPoint[] = [];
  for (const [s, m] of scene.markers) {
    if (m.provinceId !== p.id) continue;
    if (m.role !== 'site') reserved.push(s);
    else if (m.holdingType !== 'source') {
      near.push({ x: s.x, y: s.y + 6 });
      reserved.push({ x: s.x, y: s.y - s.height * s.anchor.y * 0.38 });
    }
  }
  const [cx, cy] = p.center;
  if (!near.length) near.push({ x: cx, y: cy });
  const peaks = art.terrain
    .filter(
      (a) =>
        a.kind === 'ridge' &&
        a.x + a.width > z.left &&
        a.x - a.width < z.right &&
        a.y + a.width > z.top &&
        a.y - a.width < z.bottom,
    )
    .map(terrainFootprint);
  const candidates: Group[] = [];
  for (const { x, y } of [...near, ...z.motes, { x: cx, y: cy }]) {
    let room = roomAt(p, x, y);
    if (
      room < 2 ||
      peaks.some((f) => y >= f.top - 2 && y <= f.y + 2 && Math.abs(x - f.x) < f.rx * 0.84 + room)
    )
      continue;
    // Keep every foot on dry ground, even next to an internal water mask.
    while (room >= 2) {
      let wet = false;
      for (let dx = -room; dx <= room && !wet; dx += 1)
        for (let dy = -2; dy <= 2; dy++)
          if (art.wet(x + dx, y + dy)) {
            wet = true;
            break;
          }
      if (!wet) break;
      room -= 2;
    }
    if (room >= 2) candidates.push({ x, y, room });
  }
  const distance = (a: MagicPoint, b: MagicPoint) => Math.hypot(a.x - b.x, a.y - b.y);
  const score = (a: Group) =>
    Math.min(...near.map((b) => distance(a, b))) -
    a.room * 2.9 +
    (reserved.some((b) => distance(a, b) < 29) ? 65 : 0);
  candidates.sort((a, b) => score(a) - score(b));
  const groups: Group[] = [];
  for (const g of candidates) {
    if (
      groups.length &&
      (g.room < 8 ||
        reserved.some((b) => distance(g, b) < 25) ||
        groups.some((other) => distance(g, other) < 46 || distance(g, other) > 78))
    )
      continue;
    groups.push(g);
    if (groups.length >= 2) break;
  }
  return groups;
}

export const silk =
  common +
  `
void main(){
  float gold=uCast.y, t=beat, gust=t*mix(38.,17.,gold)+uCast.z;
  vec2 q=vUV;
  float lift=ramp(.085,.38,t);
  q.y-=(1.-lift)*.34;
  float x=max(0.,q.x-.17);
  float crease=sin(14.*x-gust+q.y*2.);
  float curl=sin(24.*x-gust*1.41+q.y*5.);
  q.y+=x*(crease*.065+curl*.023*(2.-gold));
  q.x+=x*.048*curl+.028*sin(2.*gust)*(1.-gold)*(.96-q.y);
  vec4 c=texture2D(uImage,clamp(q,.001,.999));
  c.rgb*=.91+.28*crease+.11*curl;
  c.rgb+=c.a*vec3(.21,.17,.13)*pow(max(0.,crease),5.);
  float n=field(q*.53-t*.07).g;
  float fade=ramp(.75,.99,t);
  float edge=q.y+.39*n-1.42*fade;
  c.rgb+=c.a*mix(vec3(.18,.065,.01),vec3(.97,.64,.15),gold)*bell(edge*6.);
  gl_FragColor=c*lift*ramp(-.04,.04,edge)*ramp(.09,.17,t);
}`;

export function pennant(
  m: MagicMaterials,
  raise: boolean,
  owner: string,
  shield?: HTMLCanvasElement,
) {
  return m.plate('silk-' + (raise ? (shield ? owner : 'blue') : 'red'), 196, 256, (c) => {
    c.lineJoin = 'round';
    const fill = (d: string, color: string | CanvasGradient) => {
      c.fillStyle = color;
      c.fill(new Path2D(d));
    };
    fill('M32 237L30 42L24 36L34 8L44 36L37 42L38 237Z', '#412514');
    fill('M33 229L32 32L34 11L36 36L35 229Z', '#ffde81');
    fill('M27 33L34 13L35 30L30 37Z', '#fff2c0');
    const fabric = c.createLinearGradient(36, 48, 140, 151);
    const colours = raise
      ? ['#315786', '#18336b', '#183c91', '#6487b5', '#102e60']
      : ['#240e1a', '#8e1422', '#40121b', '#a32322', '#1d161a'];
    colours.forEach((v, i) => fabric.addColorStop(i / 4, v));
    const hem = raise
      ? 'M37 49L161 52L134 95L166 142L37 136Z'
      : 'M37 49L159 48L139 64L168 60L123 82L151 77L125 97L176 104L125 115L155 127L102 121L132 138L79 128L69 146L54 134L37 138Z';
    fill(hem, fabric);
    c.strokeStyle = raise ? '#eaba56' : '#441618';
    c.lineWidth = 4;
    c.stroke(new Path2D(hem));
    if (raise) {
      c.strokeStyle = '#f6dc98';
      c.lineWidth = 2;
      c.stroke(
        new Path2D(
          'M44 130V56L147 59L124 94L152 134Z M48 62L59 73L48 84L59 95L48 106L59 117L48 127',
        ),
      );
      if (shield) c.drawImage(shield, 63, 69, 60, 50);
      else fill('M93 65L101 87L118 94L101 100L93 123L85 100L67 94L85 87Z', '#fff0bc');
    } else {
      fill('M43 52L140 55L44 61Z M44 125L112 129L45 132Z', '#cd763c');
      fill('M43 64L52 69L48 155L42 173Z M78 124L89 119L77 158Z', '#781727');
    }
    for (let i = 0; i < 7; i++) {
      c.fillStyle = i % 2 ? '#744616' : '#ffe19a';
      c.fillRect(28, 38 + i * 2, 13, 2);
    }
  });
}

// Backlit hoods, mantles and raised arms. The hems disappear into the dust.
function citizen(m: MagicMaterials, raised: boolean, i: number) {
  return m.plate('citizen' + raised + i, 52, 96, (c) => {
    const cloth = c.createLinearGradient(0, 0, 45, 94);
    const colours = raised
      ? ['#ffe7a4', '#946839', '#263958', '#14244300']
      : ['#d68a52', '#431e22', '#130f17', '#100e1000'];
    colours.forEach((v, i) => cloth.addColorStop(i / 3, v));
    c.fillStyle = cloth;
    const hood = i === 0 ? 'M16 28L14 17L22 5L32 8L37 23L32 28' : 'M17 28Q10 10 23 9Q38 7 32 28';
    c.fill(new Path2D(hood + 'L42 36L48 71L41 75L35 51L42 94H6L15 51L7 73L1 65L7 35Z'));
    c.strokeStyle = raised ? '#ffde91' : '#d48245';
    c.lineWidth = 2;
    c.stroke(new Path2D(hood + 'L42 36L44 53 M17 28L7 35L3 51'));
    c.fillStyle = '#160f17a6';
    c.fill(
      new Path2D('M22 29L15 22L20 13L29 14L33 23L28 30L37 37L24 43L12 33Z M24 44L28 86L19 77Z'),
    );
    if (i === 2) {
      c.fillStyle = cloth;
      c.fill(new Path2D('M6 38L1 14L3 6L9 8L12 27L22 35Z M30 32L40 25L45 5L51 7L48 33L40 47Z'));
    }
  });
}

export function populace(
  groups: Group[],
  at: MagicPoint,
  raise: boolean,
  p: number,
  budget: number,
  m: MagicMaterials,
  l: MagicLights,
) {
  const pulse = (t: number) => (t > 0 && t < 1 ? Math.sin(Math.PI * t) : 0);
  const light = raise ? 0xffc553 : 0xff3117;
  const occupants = [0, 1, 2].map((i) => citizen(m, raise, i));
  const glow = (x: number, y: number, w: number, h: number, color: number, a: number, tile = 1) =>
    l.draw(m.tiles[tile]!, x, y, w, h, color, a);
  if (!groups.length) glow(at.x, at.y, 58, 27, light, pulse(p));
  groups.forEach(({ x, y, room }, index) => {
    const t = (p - index * 0.064) / 0.86,
      f = pulse(t);
    if (f <= 0) return;
    const width = room * 0.88,
      count = Math.ceil((index ? 6 : 10) * Math.max(0.5, budget));
    const mist = raise ? 0x524127 : 0x24151b;
    l.draw(m.tiles[10]!, x, y - 9, 59, 46, mist, f * 0.87, 0, true);
    glow(x, y - 8, 43, 43, light, f * 0.98);
    const wave = (t * (raise ? 2 : 3)) % 1;
    glow(x, y - 1, 21 + 57 * wave, 8 + 14 * wave, light, pulse(wave) * f * 0.63);
    if (index) {
      const u = Math.min(1, Math.max(0, (p - index * 0.065) * 2.1));
      for (let i = 0; i < 6; i++) {
        const s = u - i * 0.033;
        if (s > 0)
          glow(
            at.x + (x - at.x) * s,
            at.y + (y - at.y) * s - 14 * pulse(s),
            15 - i,
            7,
            light,
            pulse(s) * 0.7,
          );
      }
    }
    for (let i = 0; i < count; i++) {
      const seed = variant(i + index * 15),
        height = (13 + 10 * seed) * (index ? 0.78 : 1);
      const u = x + (i / (count - 1) - 0.5) * width * 1.68;
      const v = y + 1 - (i % 3) * 1.25;
      const opacity = Math.min(
        1,
        Math.max(0, (t - 0.09 - 0.19 * seed) * 5),
        Math.max(0, (1 - t) * 4),
      );
      const bob = (raise ? 0.57 : 1.55) * Math.sin(t * (raise ? 10 : 29) + i);
      l.draw(
        occupants[i % 3]!,
        u,
        v - height * 0.46 + bob,
        Math.min(width * 0.55, height * 0.48),
        height,
        0xffffff,
        opacity * 0.93,
        bob * 0.053,
        true,
      );
      if (raise || i % 2 === 0) {
        const lift = raise ? 14 * t + 8 * seed : 3 + 2.6 * Math.sin(32 * t + seed);
        const xx = raise ? u + (x - u) * Math.min(t, 1) * 0.92 : u;
        const yy = v - height - lift;
        const a = pulse((t - 0.12 * seed) / 0.87);
        if (!raise) l.draw(m.tiles[2]!, u, yy + 5, 1.56, 13, 0x542411, a, 0, true);
        glow(xx, yy, 12, 17, light, a);
        glow(xx, yy, raise ? 5 : 5.3, raise ? 6 : 10 + 3 * bob, raise ? 0xfff1b3 : 0xffad43, a, 0);
      }
    }
    for (let i = 0; i < 8; i++) {
      const s = variant(i * 5),
        g = (t + s) % 1;
      const u = x + (s - 0.45) * 43 + (raise ? 0 : 8 * g);
      if (raise) glow(u, y - g * 37, 4, 7, 0xffe399, f * pulse(g), 0);
      else
        l.draw(
          m.tiles[10]!,
          u,
          y - 3 - g * 14,
          28,
          21,
          0x4c3b39,
          f * pulse(g) * 0.83,
          g * 0.4,
          true,
        );
    }
  });
}
