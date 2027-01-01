import { Container, Sprite, Texture } from 'pixi.js';
import { fract, variant, type Anchor, type MagicZone } from './realm-magic-geometry';
import type { MagicCue, MagicKind } from './realm-magic15';

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const pulse = (p: number) => p > 0 && p < 1 ? Math.sin(Math.PI * p) : 0;
const gold = 0xffc857, ice = 0xafe4ff;
type Phase = MagicCue['phase'];

/** One budget for the whole viewport. These sprites are never in the marker
 * or hit lists. The small gleam layer can follow the actual animation frame. */
export class MagicLights {
  readonly air = new Container({ eventMode: 'none' });
  private smoke = this.air.addChild(new Container<Sprite>({ eventMode: 'none' }));
  private sparks = this.air.addChild(new Container<Sprite>({ eventMode: 'none' }));
  readonly gleams = new Container<Sprite>({ eventMode: 'none' });
  private opaque = 0;
  private bright = 0;
  private lit = 0;

  begin() {
    this.opaque = this.bright = this.lit = 0;
  }
  end() {
    for (let i = this.opaque; i < this.smoke.children.length; i++) this.smoke.children[i]!.visible = false;
    for (let i = this.bright; i < this.sparks.children.length; i++) this.sparks.children[i]!.visible = false;
    for (let i = this.lit; i < this.gleams.children.length; i++) {
      const sprite = this.gleams.children[i]!;
      sprite.visible = false;
      sprite.texture = Texture.EMPTY;
    }
  }
  clear() {
    this.begin();
    for (const layer of [this.smoke, this.sparks, this.gleams]) for (const s of layer.removeChildren()) s.destroy();
  }
  draw(tile: Texture, x: number, y: number, w: number, h: number, tint: number,
    alpha: number, rotation = 0, dark = false) {
    if (alpha < 0.012 || this.opaque + this.bright >= 440) return;
    // Keep two stable atlas batches instead of switching blend mode for each pair of marks.
    const layer = dark ? this.smoke : this.sparks;
    let s = layer.children[dark ? this.opaque++ : this.bright++];
    if (!s) {
      s = layer.addChild(new Sprite(tile));
      s.blendMode = dark ? 'normal' : 'add';
      s.anchor.set(0.5);
    }
    s.visible = true;
    s.texture = tile;
    s.position.set(x, y);
    s.scale.set(w / tile.width, h / tile.height);
    s.tint = tint;
    s.alpha = Math.min(1, alpha);
    s.rotation = rotation;
  }

  curtain(tiles: Texture[], z: MagicZone, anchors: Anchor[], zoom: number, t: number, p: number, phase: Phase) {
    const shatter = phase === 'dispel', casting = phase === 'cast' && p < 1;
    const h = Math.min(6 + Math.min(z.rx, z.ry) * 0.43, 13 + 2 / zoom, 21);
    const scale = clamp(zoom / 0.95);
    const fade = phase === 'expire' ? 1 - p : shatter ? clamp(1.6 - p * 3) : 1;
    const step = zoom < 0.7 ? 4 : zoom < 1.15 ? 2 : 1;
    for (let i = 0; i < anchors.length; i += step) {
      const { x, y, seed } = anchors[i]!;
      const lift = casting ? clamp((p - 0.2) * 3.4) * (1 + 0.65 * pulse(p)) : 1;
      const a = fract(seed + t * (0.18 + 0.15 * seed));
      const b = fract(seed * 4 + t * 0.134);
      const rise = h * lift * (0.24 + 0.65 * a);
      const strength = scale * fade * lift;
      this.draw(tiles[1]!, x - 0.1 * rise, y - rise, 3.5 + seed * 3, 0.82 * h,
        ice, strength * 0.63 * pulse(a), -0.10);
      if (seed > 0.47 || (casting && i % 3 === 0)) {
        const on = casting ? clamp((p - 0.26 - seed * 0.15) * 7) * pulse((p - 0.22) / 0.85) : 0;
        const solid = Math.max(on, pulse((b - 0.29) / 0.48) * 0.72) * strength * 0.82;
        const size = Math.min(13, h * 0.73 + 2 / zoom) * (casting ? 1.14 : 1);
        const yy = y - h * lift * 0.49;
        this.draw(tiles[1]!, x - 1, yy, size * 1.65, size * 1.75, 0x062442, solid, 0, true);
        this.draw(tiles[5 + Math.floor(variant(i) * 5)]!, x - 1, yy, size, size, 0xe6faff, solid);
      }
      if (casting || seed < 0.26)
        this.draw(tiles[0]!, x - 2 * a, y - h * lift * a, 5, 8, 0xe2faff, strength * pulse(a));
      if (shatter) {
        for (let j = 0; j < 3; j++) {
          const r = variant(i * 3 + j);
          const f = clamp((p - 0.19 - r * 0.18) * 1.49);
          const dx = (r - 0.5) * 48 * f, dy = f * (f * 51 - 33 - seed * 24);
          this.draw(tiles[3]!, x + dx, y - h * (0.25 + 0.3 * j) + dy, 2 + r * 3, 3 + seed * 5,
            j ? ice : 0xffffff, pulse(f), f * 9 + r * 6);
        }
      }
    }
  }

  land(tiles: Texture[], z: MagicZone, kind: MagicKind, zoom: number, t: number, p: number, phase: Phase) {
    const bright = kind === 'bless-land', plague = kind === 'death-plague';
    const dark = plague || kind === 'blight';
    const cast = phase === 'cast', fade = phase === 'expire' ? 1 - p : 1;
    const dissolve = phase === 'dispel' || phase === 'counter';
    const power = cast || dissolve ? pulse(p) : 0;
    const { cx, cy, rx, ry, motes } = z;
    const span = Math.min(125, Math.max(30, ry * 1.65));
    if (bright && cast && power) {
      for (let j = -1; j <= 1; j++) {
        const lean = 0.29 + j * 0.06, height = span * (1.16 + variant(j) * 0.48);
        const x = cx + (0.47 * j + 0.07 * Math.sin(t + j)) * rx;
        const y = cy + ry * (variant(31 + j) - 0.22);
        this.draw(tiles[4]!, x - Math.sin(lean) * height / 2, y - Math.cos(lean) * height / 2,
          rx * (0.35 + variant(j) * 0.36), height, 0xffdc83, power * 0.63, -lean);
        this.draw(tiles[1]!, x, y, rx * 0.74, ry * 0.55, gold, 0.27 * power);
      }
    }
    if (plague) {
      for (let j = 0; j < Math.min(20, motes.length); j++) {
        const anchor = motes[j]!, v = anchor.seed;
        const x = anchor.x + 3 * Math.sin(t + j);
        const y = anchor.y - ry * Math.max(0, 0.86 - p * 1.2) * (0.7 + 0.3 * v);
        const a = pulse(p * 1.29);
        this.draw(tiles[10]!, x, y + ry * 0.14, rx * 0.29, ry * (0.92 + v * 0.43), 0x303a13, a, -0.11, true);
        this.draw(tiles[10]!, x, y, rx * (0.47 + v * 0.43), ry * (0.37 + v * 0.4),
          j % 3 === 0 ? 0x30351b : 0x0d1112, a * 0.89, v * 0.6 - 0.3, true);
      }
    }
    const density = Math.min(1, zoom * 0.72);
    const count = Math.min(motes.length, Math.ceil(density * (11 + power * 48)));
    for (let i = 0; i < count; i++) {
      const { x, y, seed } = motes[i]!;
      const life = fract(t * (0.19 + seed * 0.24) + seed * 29);
      const drift = Math.sin(t * 1.5 + seed * 30);
      const alpha = pulse(life) * fade * (plague || dissolve ? power : 0.72 + power * 0.28);
      const wind = dissolve ? p * p * 63 : 0;
      if (dark && i % 3 === 0) {
        const veil = plague ? pulse((p - 0.23) * 1.32) : dissolve ? 1 - p : 0.52 + 0.48 * power;
        this.draw(tiles[10]!, x + 7 * drift + wind, y - life * 6, rx * 0.78, 8 + seed * 22,
          plague ? 0x8e9c46 : 0x211329, veil * alpha * (plague ? 0.56 : 0.85), -0.11, !plague);
      }
      const dx = (dark ? 16 * life - 8 : drift * 3) + wind * (seed - 0.24);
      const dy = life * (6 + seed * 16) + wind * seed;
      const luminous = !dark || (dissolve && i % 2 === 0);
      const size = (luminous ? 5 : 1.8) * (0.7 + seed * 0.64);
      this.draw(tiles[luminous ? 0 : 3]!, x + dx, y - dy, size, size * (luminous ? 1.35 : 1.7),
        luminous ? bright ? 0xffdf71 : 0xe1f6ff : i % 3 ? 0x161317 : 0xa59c79, alpha, drift, !luminous);
    }
  }

  gleam(sprite: Sprite, tint: number, alpha: number) {
    const s = this.gleams.children[this.lit++] ?? this.gleams.addChild(new Sprite());
    s.visible = true;
    s.texture = sprite.texture;
    s.anchor.copyFrom(sprite.anchor);
    s.position.copyFrom(sprite.position);
    s.scale.copyFrom(sprite.scale);
    s.tint = tint;
    s.blendMode = 'add';
    s.alpha = alpha;
  }

  army(tiles: Texture[], sprite: Sprite, t: number, p: number, phase: Phase, fraction: number, size: number) {
    const { x, y } = sprite;
    const full = fraction === 1;
    const power = phase === 'expire' ? 0 : pulse(p), removing = phase !== 'cast';
    const fade = removing ? 1 - p : 0.85 + 0.15 * Math.sin(t * 1.9);
    const tint = removing ? 0xd8f7ff : gold;
    const offset = full ? 0 : -size * 0.34;
    if (full) {
      this.draw(tiles[1]!, x, y - 0.43 * size, size * 1.6, size * 1.88, gold, fade * 0.85);
      this.draw(tiles[2]!, x, y - 0.47 * size, size * 1.26, size * 1.65, gold, fade * 0.26);
      if (power > 0.02) this.gleam(sprite, tint, 0.76 * power);
    }
    this.draw(tiles[1]!, x + offset, y, size * (full ? 1.68 : 0.75), size * 0.52, gold, fade);
    this.draw(tiles[0]!, x + offset, y - 0.05 * size, size * (full ? 1.26 : 0.56), size * 0.45, gold, fade);
    if (power > 0 && removing) {
      const release = 1 + p * 2;
      this.draw(tiles[0]!, x + offset, y - size * 0.29, size * release, size * 0.62, tint, power);
      this.draw(tiles[1]!, x + offset, y - size * 0.4, size * release, size * release, tint, power * 0.8);
    } else if (power > 0) {
      this.draw(tiles[4]!, x + offset - size * 0.5, y - size * 2.65,
        size * (full ? 1.65 : 0.84), size * 5.86, tint, power, -0.18);
      this.draw(tiles[1]!, x + offset - size * 0.31, y - size * 1.67, size * 0.95, size * 4.3, tint, power * 0.69, -0.18);
      this.draw(tiles[1]!, x + offset, y - size * 0.31, size * 1.23, size * 1.27, tint, power);
    }
    for (let j = 0; j < 19; j++) {
      const f = variant(j + 1), a = fract(t * (0.3 + f * 0.63) + j * 0.28);
      const dx = (Math.sin(t + j) * 0.1 + f - 0.5) * (full ? 0.96 : 0.38);
      const dy = a * (full ? 1.24 : 0.52) + (removing ? p * p : 0);
      this.draw(tiles[0]!, x + offset + dx * size, y - dy * size, size * 0.16, size * 0.25,
        j % 2 ? tint : 0xfff0a2, pulse(a) * (j < 4 ? fade : power));
    }
  }
}
