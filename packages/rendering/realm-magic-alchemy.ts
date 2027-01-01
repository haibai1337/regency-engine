import type { MagicPoint } from './realm-magic-casts';
import { variant } from './realm-magic-geometry';
import type { MagicMaterials } from './realm-magic-materials';
import type { MagicLights } from './realm-magic-lights';
import { common } from './realm-magic-shaders';

export const alchemyFragment =
  common +
  `
vec2 turn(vec2 p,float a) {float c=cos(a), s=sin(a); return mat2(c,s,-s,c)*p;}
float hoop(vec2 p,float a,float tilt,float r) {
  vec2 q=turn(p,a);
  float d=length(q*vec2(1.,tilt))-r;
  return (.72*bell(d*1.52)+.23*bell(d*.39))*(.64+.35*cos(q.x*.24+beat*10.));
}
vec3 metal(vec3 n,float f,float heat) {
  vec3 r=reflect(vec3(0.,0.,-1.),n);
  float sky=r.y+.12*sin(6.*r.x+beat*8.)+.16*f;
  float shine1=bell((sky+.4)*4.)+.56*bell((sky-.63)*7.);
  float light=dot(n,normalize(vec3(-.48,-.64,.57)));
  vec3 body=mix(vec3(.19,.035,.43),vec3(.69,.17,.032),ramp(.16,.57,heat));
  body=mix(body,vec3(1.,.51,.055),ramp(.5,.91,heat));
  vec3 skycol=mix(vec3(.34,.52,1.),vec3(1.,.82,.33),heat);
  vec3 c=body*(.25+.76*ramp(-.25,.84,light)+.37*f);
  c*=1.-.63*bell((sky-.18)*4.);
  c+=skycol*heat*(.06+.21*bell((sky-.25)*21.));
  c+=skycol*(shine1*.79+.75*pow(1.-n.z,2.));
  c+=vec3(1.,.96,.79)*(1.55*pow(max(0.,light),48.)+.64*bell((sky+.51)*20.));
  return c;
}
void main() {
  vec2 p=uRect.xy+vUV*uRect.zw;
  float t=beat, heat=ramp(.23,.529,t);
  vec2 q=p+vec2(0.,68.+4.*sin(7.*t));
  float d=length(q);
  vec3 n=field(q*.012+vec2(t*.3,-t*.47));
  float power=band(t,0.,.16,.52,.78);
  vec3 tint=mix(vec3(.37,.13,.98),vec3(1.,.49,.044),heat);
  vec4 c=veil(vec3(.035,.014,.1),power*.77*bell(d/36.));
  c+=shine(tint,(.17+n.r*.52)*power*bell(d/32.));
  c+=shine(tint,bell(length(p*vec2(1.,3.3))/36.)*band(t,.04,.32,.78,.99)*.73);
  float ring=band(t,.025,.18,.39,.61);
  if(ring>0.){
    float arcs=hoop(q,t*4.,2.8,43.)+hoop(q,1.8-3.*t,1.8,37.);
    c+=shine(vec3(.94,.68,.39),arcs*ring);
  }
  float radius=(19.+uCast.y*1.35)*band(t,.012,.22,.555,.724);
  float wobble=sin(beat*27.+q.x*.28)+sin(beat*20.+q.y*.38);
  float limit=radius+(.24+.63*heat)*(wobble+2.7*(n.b-.5));
  if(radius>.01 && d<limit+1.) {
    vec2 uv=q/max(1.,limit);
    vec3 normal=normalize(vec3(uv,sqrt(max(.002,1.-dot(uv,uv))))+vec3(n.rg-.5,0.)*(.06+.33*heat));
    vec3 colour=metal(normal,n.g,heat);
    c=mix(c,vec4(colour,1.),1.-ramp(limit-.38,limit+.45,d));
  }
  if(ring>0. && turn(q,3.8*t-.41).y>0.)
    c+=shine(vec3(1.,.89,.57),hoop(q,3.8*t-.41,2.7,40.)*ring);
  // Three rivulets narrow at the neck and break into beads before the strike.
  if(t>.505 && t<.84 && p.y<1. && q.y>0.){
    for(int j=-1;j<=1;j++){
      float side=float(j);
      float a=clamp(q.y/67.,0.,1.);
      float flow=t-.021*abs(side)-.164*a;
      float w=band(flow,.51,.565,.618,.68)*ramp(0.,.11,a)*(2.2+1.4*sin(a*22.-t*56.)+.76*n.g+4.*bell(a*5.));
      float u=p.x-side*(7.+a*19.)-(2.1+side)*sin(7.*a-t*21.)*(1.-a);
      if(w>.03){
        vec3 col=metal(normalize(vec3(u/w,.22*n.b-.16,.52)),n.g,1.);
        c=mix(c,vec4(col,1.),1.-ramp(w*.51,w+.35,abs(u)));
        c+=shine(amber,.39*bell(u/(w*1.7)));
      }
    }
  }
  c+=shine(vec3(1.,.77,.27),bell((t-.534)*42.)*(bell(d/45.)+.91*bell(q.y/2.5)*bell(p.x/51.)));
  // Feather the long reflection before it reaches the limits of the local quad.
  vec2 edge = min(vUV,1.-vUV)*uRect.zw;
  gl_FragColor=c*ramp(0.,15.,min(edge.x,edge.y));
}`;

function bullion(c: CanvasRenderingContext2D, reverse: boolean, bar: boolean) {
  const gradient = c.createLinearGradient(9, 8, 66, 92);
  ['#ac5509', '#fff7ad', '#ffc340', '#93500f', '#ffca3c', '#71310b'].forEach((v, i) =>
    gradient.addColorStop(i / 5, v),
  );
  c.lineWidth = 3;
  c.lineJoin = 'round';
  if (bar) {
    for (const [path, paint] of [
      ['M5 57L11 39L90 10L119 30L123 55L40 88Z', '#6e3108'],
      ['M39 59L119 30L123 55L40 87Z', gradient],
      ['M11 39L90 10L119 30L39 59Z', '#ffe788'],
      ['M18 40L89 14L110 28L40 54Z', gradient],
      ['M55 32L70 25L82 31L65 38Z', '#b17018'],
    ] as const) {
      c.fillStyle = paint;
      c.fill(new Path2D(path));
    }
    return;
  }
  c.translate(48, 48);
  c.beginPath();
  for (let i = 0; i < 42; i++) {
    const a = (2 * Math.PI * i) / 42,
      r = 43 + 2 * variant(i);
    c.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  c.closePath();
  c.fillStyle = gradient;
  c.fill();
  c.strokeStyle = '#7c3d0c';
  c.stroke();
  c.beginPath();
  c.arc(0, 0, 29, 0, Math.PI * 2);
  c.stroke();
  for (let i = 0; i < 23; i++) {
    c.rotate((Math.PI * 2) / 23);
    c.fillStyle = i % 3 ? '#ffeb92' : '#8c4d15';
    c.fillRect(-2, -39, 4, 6);
  }
  const stamp = new Path2D(
    reverse
      ? 'M-19 -5L-6 -4L-7 -21L7 -21L6 -4L19 -5V6L6 4L8 21H-8L-6 4L-19 6Z'
      : 'M0 -25Q-12 -9 -3 4Q-16 -20 -21 -3Q-23 4 -14 10Q-16 -3 -5 7L-10 15L-3 13L0 22L4 13L10 15L5 7Q16 -3 14 10Q23 4 21 -3Q16 -20 3 4Q12 -9 0 -25Z',
  );
  c.stroke(stamp);
  c.fillStyle = '#ffed9c';
  c.fill(stamp);
}

const glyphs = [
  'M8 41L32 8L56 41Z M14 29H50 M32 41V59',
  'M18 6Q32 26 46 6 M32 14A15 15 0 1 1 31.9 14 M32 44V60 M21 52H43',
  'M7 16L32 55L57 16Z M7 42L32 5L57 42Z M32 25A5 5 0 1 1 31.9 25',
  'M11 28L32 5L53 28Z M32 28V58 M19 45H45',
];

export function cascade(
  at: MagicPoint,
  t: number,
  tier: number,
  budget: number,
  m: MagicMaterials,
  l: MagicLights,
) {
  const { x, y } = at,
    sy = y - 68 - 4 * Math.sin(t * 7),
    tau = 2 * Math.PI;
  const bell = (a: number) => (a <= 0 || a >= 1 ? 0 : Math.sin(Math.PI * a));
  const gold = 0xffbd36,
    white = 0xfff8b5;
  if (t < 0.58) {
    for (let i = 0; i < 8; i++) {
      const a = (i * tau) / 8 + t * 1.4,
        u = x + 47 * Math.cos(a),
        v = sy + 45 * Math.sin(a);
      const mark = m.plate('sigil' + (i % 4), 64, 64, (c) => {
        c.strokeStyle = '#fff';
        c.lineCap = 'round';
        c.lineWidth = 4;
        c.stroke(new Path2D(glyphs[i % 4]!));
      });
      l.draw(mark, u, v, 10, 10, 0xffdb94, bell(t / 0.58) * 0.89, a + Math.PI / 2);
    }
    for (let i = 0; i < Math.ceil(39 * budget); i++) {
      const seed = variant(i),
        f = (seed + t * 2.7) % 1,
        a = i * 2.4 + t * 4 + f;
      const r = 51 * (1 - f) + 8,
        u = x + r * Math.cos(a),
        v = sy + r * Math.sin(a);
      l.draw(
        m.tiles[0]!,
        u,
        v,
        4,
        8,
        i % 2 ? 0x92beff : 0x9d73ff,
        bell(f) * bell(t / 0.58),
        a + 1.57,
      );
    }
  }
  const obverse = m.plate('lily', 96, 96, (c) => bullion(c, false, false));
  const reverse = m.plate('cross', 96, 96, (c) => bullion(c, true, false));
  const rim = m.plate('coin-edge', 16, 96, (c) => {
    const side = c.createLinearGradient(0, 0, 0, 96);
    ['#61300c', '#ffda7c', '#99601c', '#f3ac36', '#6b3006'].forEach((v, i) =>
      side.addColorStop(i / 4, v),
    );
    c.fillStyle = side;
    c.fillRect(1, 3, 14, 90);
    c.fillStyle = '#42231088';
    for (let i = 5; i < 93; i += 4) c.fillRect(1, i, 14, 1.3);
  });
  const bar = m.plate('ingot', 128, 96, (c) => bullion(c, false, true));
  for (let i = 0; i < 9; i++) {
    const seed = variant(i + 8),
      f = (t - 0.24 - 0.11 * seed) / 0.225;
    if (f < 0 || f > 1) continue;
    const a = i * 2.42 + f * 0.79,
      r = 18 + 16 * bell(f),
      u = x + r * Math.cos(a),
      v = sy + r * Math.sin(a);
    const d = (4 + 5 * seed) * Math.sqrt(bell(f));
    l.draw(m.tiles[2]!, u, v, d * 1.51, d * 1.28, 0xab5105, 1, 0, true);
    l.draw(m.tiles[2]!, u - 0.11 * d, v - 0.14 * d, d * 1.06, d * 0.94, gold, 1);
    l.draw(m.tiles[0]!, u - 0.15 * d, v - 0.2 * d, d * 0.7, d * 0.5, white, 1);
  }
  const count = 3 + Math.ceil((5 + tier * 3) * budget);
  for (let i = 0; i < count; i++) {
    const seed = variant(i + 5),
      isBar = i < 3,
      column = (i % 3) - 1;
    const f = (t - 0.542 - (i / count) * 0.152) / (0.123 + 0.045 * seed);
    if (f <= 0) continue;
    const g = Math.min(1, f),
      bounce = bell((f - 1) * 3),
      fade = Math.min(1, Math.max(0, (0.95 + 0.046 * seed - t) * 10));
    const melt = 1 - fade,
      alpha = fade * Math.min(1, f * 3.1);
    const u = x + column * (7 + g * 19) + (seed - 0.5) * g * 21 + 18 * melt * melt;
    const v =
      sy + (y - sy + (isBar ? 2 : variant(i + 22) * 16 - 5)) * g * g - 5 * bounce - melt * 13;
    const size = isBar ? 18 : 7.4 + seed * 3.1;
    const flip = Math.cos(12 * g + i * 3.1 + bounce * 1.4),
      edge = Math.abs(flip);
    const angle = (seed - 0.5) * (isBar ? 1 - g * 0.86 : 1.36);
    if (isBar) l.draw(bar, u, v, size, size * 0.75, 0xffffff, alpha, angle, true);
    else {
      if (edge < 0.16) l.draw(rim, u, v, 1.5, size, 0xffffff, alpha, angle, true);
      else {
        l.draw(obverse, u + 1, v + 0.52, size * edge + 1.8, size, 0x85451d, alpha, angle, true);
        l.draw(flip < 0 ? reverse : obverse, u, v, size * edge, size, 0xffffff, alpha, angle, true);
      }
    }
    l.draw(
      m.tiles[0]!,
      u + flip * size * 0.34,
      v - size * 0.19,
      size * 0.77,
      size * 0.44,
      white,
      alpha * (1 - edge * 0.75),
      angle,
    );
    const spark = bell((f - 1) * 3.2);
    l.draw(m.tiles[0]!, u + 5 * seed, v - spark * (5 + 9 * seed), 4, 9, white, spark);
    l.draw(m.tiles[1]!, u, v, 20, 10, gold, 0.4 * alpha);
    l.draw(m.tiles[1]!, u + 12 * melt, v - 6 * melt, 49, 3, white, bell(melt) * 0.9, -0.47);
  }
}
