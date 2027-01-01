import type { Sprite, Texture } from 'pixi.js';
import type { MagicCue } from './realm-magic15';
import type { MagicMaterials } from './realm-magic-materials';
import type { MagicLights } from './realm-magic-lights';
import { fract, variant, type MagicZone } from './realm-magic-geometry';

type Pen = CanvasRenderingContext2D;
const ice = 0xbae3ff,
  pearl = 0xfff9d4,
  gold = 0xffcf73,
  tau = Math.PI * 2;
const pulse = (t: number) => (t > 0 && t < 1 ? Math.sin(t * Math.PI) : 0);
const clamp = (t: number) => Math.max(0, Math.min(1, t));
function smooth(t: number) {
  const x = clamp(t);
  return x * x * (3 - 2 * x);
}

// Hammered bronze, cold inlays and a deep blue cabochon. The beam turns around
// the central pin. Each chain hangs from its own end of the moving beam.
function metal(c: Pen, x: number, y: number) {
  const g = c.createLinearGradient(0, 0, x, y);
  ['#53331a', '#e9b55b', '#fff7cc', '#b6782e', '#fff4ba', '#946127', '#4c3220'].forEach(
    (value, i) => g.addColorStop(i / 6, value),
  );
  return g;
}
function enamel(c: Pen, x: number, y: number, r: number) {
  const g = c.createRadialGradient(x - 0.38 * r, y - 0.5 * r, 0.04 * r, x, y, r);
  ['#ffffff', '#6ad9ff', '#204481', '#0d1925'].forEach((v, i) => g.addColorStop(i / 3, v));
  c.fillStyle = g;
  c.strokeStyle = '#ffdf86';
  c.lineWidth = r * 0.21;
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fill();
  c.stroke();
}
function arm(c: Pen) {
  c.translate(192, 48);
  c.lineCap = 'round';
  for (const sign of [-1, 1]) {
    c.save();
    c.scale(sign, 1);
    const curve = new Path2D(
      'M0 -7C58 -2 102 13 145 -8Q168 -16 171 6L165 15L160 7Q162 0 152 3Q84 29 0 7Z',
    );
    c.strokeStyle = '#563716';
    c.lineWidth = 4;
    c.stroke(curve);
    c.fillStyle = metal(c, 0, 18);
    c.fill(curve);
    c.lineWidth = 3;
    c.strokeStyle = '#fff4c2';
    c.stroke(new Path2D('M12 -5 Q112 14 150 -8 M42 12Q72 41 92 15Q94 5 82 9Q73 18 86 19'));
    c.strokeStyle = '#f6cc72';
    c.stroke(
      new Path2D(
        'M34 -3Q67 -34 93 -10Q112 2 128 -8Q115 12 86 -5Q66 -17 66 -6Q70 1 77 -3 M148 -7L158 -24L165 -10',
      ),
    );
    for (let i = 0; i < 8; i++) {
      c.fillStyle = i % 2 ? '#855320' : '#fffad1';
      c.beginPath();
      c.arc(26 + i * 15, 4 + 4 * Math.sin(i * 0.48), 2.6, 0, tau);
      c.fill();
    }
    enamel(c, 163, 9, 5.5);
    c.restore();
  }
}
function spine(c: Pen) {
  c.translate(48, 0);
  c.strokeStyle = '#56371c';
  c.lineWidth = 3;
  const stem = new Path2D(
    'M0 4L12 26L6 42L18 60L8 76L7 192Q11 213 39 226L40 237H-40L-39 226Q-17 219 -7 192L-8 76L-18 60L-6 42L-12 26Z',
  );
  c.stroke(stem);
  c.fillStyle = metal(c, 15, 2);
  c.fill(stem);
  c.fillStyle = '#ffebb3';
  c.fill(new Path2D('M-3 72L0 71L0 194L-4 206Z M-34 227H34V231H-34Z'));
  c.lineWidth = 3;
  c.strokeStyle = '#e7b76c';
  c.stroke(
    new Path2D(
      'M0 47Q-40 20 -29 56Q-20 66 -16 53 M0 47Q40 20 29 56Q20 66 16 53 M-13 185H13 M-18 198H18 M-13 72H13',
    ),
  );
  enamel(c, 0, 27, 6);
  enamel(c, 0, 59, 11);
  enamel(c, 0, 211, 8);
}
function pan(c: Pen) {
  c.lineWidth = 2;
  for (const x of [6, 43, 82, 122]) {
    const path = new Path2D(`M64 5L${x} 122`);
    c.strokeStyle = '#513619';
    c.lineWidth = 3;
    c.stroke(path);
    c.strokeStyle = '#fff8c7';
    c.lineWidth = 2;
    c.setLineDash([4, 1.65]);
    c.stroke(path);
    c.setLineDash([]);
  }
  const bowl = new Path2D('M3 119Q64 100 125 119C114 174 14 174 3 119Z');
  c.fillStyle = metal(c, 111, 12);
  c.fill(bowl);
  c.strokeStyle = '#69401a';
  c.stroke(bowl);
  c.beginPath();
  c.ellipse(64, 120, 60, 8, 0, 0, tau);
  c.fillStyle = '#815321';
  c.fill();
  c.strokeStyle = '#fff7c0';
  c.lineWidth = 3;
  c.stroke();
  c.stroke(new Path2D('M8 131Q64 150 120 131 M30 151Q64 164 98 151'));
  enamel(c, 64, 142, 7);
}
function seal(c: Pen, half: number) {
  if (half) {
    c.save();
    const edge = half < 0 ? 0 : 384;
    c.clip(new Path2D(`M192 0L175 85L202 108L168 170L216 210L191 245L208 312L182 384H${edge}V0Z`));
  }
  c.translate(192, 192);
  const blue = c.createRadialGradient(0, 0, 5, 0, 0, 182);
  blue.addColorStop(0, '#1c344cdd');
  blue.addColorStop(0.71, '#132641b3');
  blue.addColorStop(1, '#31507a00');
  c.fillStyle = blue;
  c.fillRect(-191, -191, 382, 382);
  c.strokeStyle = '#ffebae';
  for (const radius of [129, 136, 157, 164]) {
    c.lineWidth = radius === 157 ? 3.2 : 1.75;
    c.beginPath();
    c.arc(0, 0, radius, 0, tau);
    c.stroke();
  }
  for (let i = 0; i < 24; i++) {
    c.rotate(tau / 24);
    c.strokeStyle = i % 3 === 0 ? '#ffe095' : '#c3e6ff';
    c.lineWidth = 2;
    c.stroke(new Path2D('M-18 -137Q0 -174 18 -137L0 -146Z M-12 -130Q0 -116 12 -130'));
    if (i % 3 === 0) {
      c.fillStyle = '#eac27a';
      c.fill(new Path2D('M-9 -160L0 -189L9 -160L0 -148Z'));
      enamel(c, 0, -162, 4);
    }
  }
  if (half) c.restore();
}
function mark(c: Pen) {
  c.scale(0.33, 0.33);
  seal(c, 0);
  c.strokeStyle = '#fff5bc';
  c.lineWidth = 13;
  c.lineJoin = 'round';
  c.stroke(new Path2D('M-99 -51H99M0 -90V82M-38 85H38M-78 -48L-114 37H-42ZM78 -48L42 37H114Z'));
  c.fillStyle = '#fff';
  c.fill(new Path2D('M-119 37Q-78 102 -37 37Z M37 37Q78 102 119 37Z'));
}

export function justice(
  l: MagicLights,
  m: MagicMaterials,
  z: MagicZone,
  center: readonly [number, number],
  sites: Sprite[],
  time: number,
  p: number,
  phase: MagicCue['phase'],
  concurrent: number,
) {
  const [x, y] = center,
    cy = y - 63;
  const shatter = phase === 'dispel',
    cast = phase === 'cast' && p < 1;
  const ambient =
    phase === 'expire' ? 1 - p : shatter ? 1 - smooth(p * 3) : smooth((p - 0.64) / 0.29);
  const draw = (tex: Texture, x: number, y: number, w: number, h: number, a: number, angle = 0) =>
    l.draw(tex, x, y, w, h, 0xffffff, a, angle, true);
  const glow = (
    x: number,
    y: number,
    w: number,
    h: number,
    color: number,
    a: number,
    tile = 1,
    angle = 0,
  ) => l.draw(m.tiles[tile]!, x, y, w, h, color, a, angle);
  const small = m.plate('justice-mark', 128, 128, mark);
  // Only sites already visible to this viewer. No persistent connecting lines.
  for (let i = 0; i < Math.max(1, Math.min(5, sites.length)); i++) {
    const s = sites[i],
      u = s ? s.x : x,
      v = s ? s.y - s.height * s.anchor.y - 2 : y - 19;
    const slow = fract(time * 0.083 + variant(i + z.cx));
    const visit = pulse(slow * 2.7),
      appear = cast ? pulse((p - 0.53 - i * 0.024) * 3.25) : 0;
    const shine = ambient * (0.34 + 0.63 * visit) + appear;
    if (s && shine > 0.04) l.gleam(s, ice, shine * 0.23);
    glow(u, v, 31, 24, ice, shine * 0.6);
    draw(small, u, v - 6, 21, 21, shine);
    glow(u + 6, v - 10, 7, 9, pearl, shine, 0);
  }
  for (let i = 0; i < Math.min(8, z.motes.length); i++) {
    const a = z.motes[i]!,
      f = fract(a.seed + time * 0.115);
    glow(a.x, a.y - f * 6, 5, 9, i % 2 ? pearl : ice, ambient * pulse(f) * 0.73, 0);
  }
  if (!cast && !shatter) return;
  const rise = shatter ? 1 : smooth((p - 0.045) / 0.26),
    split = shatter ? smooth((p - 0.19) / 0.49) : 0;
  const presence = shatter ? 1 - smooth((p - 0.42) / 0.37) : rise * (1 - smooth((p - 0.75) / 0.24));
  const resolve = smooth((p - 0.25) / 0.29);
  const angle = shatter
    ? -0.53 * smooth((p - 0.1) / 0.4)
    : 0.247 * (1 - resolve) + 0.023 * Math.sin(24 * p) * pulse((p - 0.25) / 0.37);
  const flash = shatter ? pulse((p - 0.16) / 0.32) : pulse((p - 0.46) / 0.18);
  if (cast) {
    for (let i = -2; i <= 2; i++)
      glow(
        x + i * 15,
        cy - 26,
        11 + variant(i) * 10,
        149,
        ice,
        pulse(p * 1.41) * 0.83,
        4,
        i * 0.085 - 0.08,
      );
  }
  const targets = sites.slice(0, 5);
  for (const [i, s] of targets.entries()) {
    const u = s.x,
      v = s.y - s.height * s.anchor.y - 2,
      dx = u - x,
      dy = v - cy;
    const progress = shatter ? 1 - split : smooth((p - 0.39 - i * 0.026) / 0.24);
    const power = shatter ? presence : pulse((p - 0.37 - i * 0.021) / 0.47);
    if (!power) continue;
    const ribbon = m.plate('justice-thread', 192, 32, (c) => {
      c.lineWidth = 2;
      c.strokeStyle = '#fff5cd';
      c.shadowColor = '#88caff';
      c.shadowBlur = 5;
      c.stroke(new Path2D('M1 16Q105 2 191 16'));
    });
    const length = Math.hypot(dx, dy),
      rotation = Math.atan2(dy, dx);
    const line = (from: number, to: number) =>
      l.draw(
        ribbon,
        x + dx * (to + from) * 0.5,
        cy + dy * (to + from) * 0.5,
        length * (to - from),
        shatter ? 7 : 12,
        ice,
        power * 0.86,
        rotation,
      );
    if (shatter) {
      line(0, progress * 0.47);
      line(1 - progress * 0.47, 1);
    } else line(0, progress);
    glow(x + dx * progress, cy + dy * progress, 14, 18, pearl, power, 0);
    if (cast)
      for (let j = 0; j < 5; j++) {
        const a = variant(j + i) * tau;
        l.draw(
          m.tiles[3]!,
          u + 9 * Math.sin(a),
          v + 7 * Math.cos(a) - progress * 9,
          2,
          4,
          0x211c28,
          power * (1 - progress),
          a,
          true,
        );
      }
  }
  const size = 102 + 7 * rise;
  if (shatter) {
    for (const side of [-1, 1]) {
      const part = m.plate('cleft' + side, 384, 384, (c) => seal(c, side));
      draw(part, x + side * split * 24, cy - split * 12, size, size, presence, side * split * 0.37);
    }
  } else {
    draw(
      m.plate('court-seal', 384, 384, (c) => seal(c, 0)),
      x,
      cy,
      size,
      size,
      presence * 0.88,
      (1 - resolve) * 0.22,
    );
    const close = pulse((p - 0.58) / 0.36);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * tau,
        r = 47 + 10 * (1 - smooth((p - 0.55) / 0.27));
      glow(
        x + Math.cos(a) * r,
        cy + Math.sin(a) * r,
        17,
        5,
        gold,
        close * 0.8,
        1,
        a + Math.PI * 0.5,
      );
    }
  }
  const beam = m.plate('balance', 384, 96, arm),
    bowl = m.plate('bowl', 128, 168, pan);
  const pivot = cy - 13;
  draw(beam, x, pivot, 76, 19, presence, angle);
  draw(m.plate('pillar', 96, 248, spine), x, pivot + 14, 21, 54, presence);
  for (const side of [-1, 1]) {
    const u = x + side * Math.cos(angle) * 32,
      v = pivot + side * Math.sin(angle) * 32;
    const sway = shatter ? side * 0.52 * split : Math.sin(22 * p + side) * 0.096 * (1 - resolve);
    draw(bowl, u - 16 * Math.sin(sway), v + 17, 24, 32, presence, sway);
    glow(u, v + 24, 20, 5, pearl, (0.26 + flash * 0.57) * presence);
    glow(u - 7, v + 22, 7, 10, pearl, presence * 0.83, 0);
  }
  glow(x, pivot, 47, 37, pearl, flash * 0.82);
  glow(x, pivot, 13, 16, ice, presence, 0);
  for (let i = 0; i < Math.ceil((shatter ? 36 : 27) * Math.min(1, 2.4 / concurrent)); i++) {
    const seed = variant(i),
      f = shatter ? (p - 0.16 - seed * 0.21) / 0.62 : fract(seed + p * 1.4);
    const a = i * 2.4,
      r = shatter ? 32 + f * (18 + 24 * seed) : 34 + 19 * seed;
    const u = x + Math.sin(a) * r,
      v = cy + Math.cos(a) * r - f * (shatter ? 37 : 13);
    const light = pulse(f) * (shatter ? 1 : presence);
    glow(
      u,
      v,
      shatter ? 5 : 3,
      shatter ? 10 : 6,
      i % 2 ? ice : pearl,
      light,
      shatter ? 3 : 0,
      a + f * 7,
    );
    if (shatter && i % 2 === 0) glow(u, v, 12, 12, ice, light * 0.51);
  }
}
