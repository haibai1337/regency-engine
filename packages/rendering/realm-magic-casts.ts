import type { Container, Sprite, Texture } from 'pixi.js';
import type { Scenario } from '../core/schema';
import type { ArchitecturalSite } from './architecture';
import type { MagicCast, MagicCompany, RealmMagicView15 } from './realm-magic15';
import type { MagicMaterials } from './realm-magic-materials';
import type { MagicLights } from './realm-magic-lights';
import { variant, fract } from './realm-magic-geometry';
import { Raze } from './realm-magic-raze';
import { alchemyFragment, cascade } from './realm-magic-alchemy';
import { gatherings, pennant, populace, silk } from './realm-magic-influence';
import type { TerrainAnchor } from './terrain-placement';

export type MagicPoint = { x: number; y: number };
export type MagicScene = {
  markers: ReadonlyMap<
    Sprite,
    {
      provinceId: string;
      stackId?: string;
      role: string;
      figureId?: string;
      architecture?: ArchitecturalSite;
      holdingType?: string;
    }
  >;
  ground: ReadonlyMap<Sprite, Container>;
};
export type MagicArt = {
  overview?: Sprite;
  terrain: TerrainAnchor[];
  wet(x: number, y: number): boolean;
  shield?(realmId: string): Promise<HTMLCanvasElement | undefined>;
  figure(type: string): { name: string; texture?: Texture } | undefined;
  steps(name: string): Promise<Texture | undefined>;
};
export type MagicFocus = (
  ids: string[],
  instant: boolean,
  sequence?: MagicSequence,
  headroom?: number,
) => { pan: boolean; follow?: () => void } | undefined;
type Camera = MagicPoint & { zoom: number; width: number; height: number };
type Part = ReturnType<MagicMaterials['local']>;
type Previous = MagicPoint & { texture?: Texture; width: number; height: number };
const clamp = (x: number) => Math.min(1, Math.max(0, x));
function ease(x: number) {
  const v = clamp(x);
  return v * v * (3 - 2 * v);
}
const pulse = (x: number) => (x <= 0 || x >= 1 ? 0 : Math.sin(x * Math.PI));
const windowed = (x: number, a: number, b: number, c: number, d: number) =>
  ease((x - a) / (b - a)) * ease((d - x) / (d - c));
const tau = Math.PI * 2;
const jade = 0x65efbd,
  ivory = 0xf0ffcf,
  amber = 0xffb03e,
  moon = 0xb9e8ff;
const bounds = {
  legion: { radius: 79, above: 74, below: 42 },
  summoning: { radius: 73, above: 89, below: 34 },
  'mass-destruction': { radius: 82, above: 138, below: 36 },
  transport: { radius: 57, above: 70, below: 38 },
  scry: { radius: 91, above: 86, below: 37 },
  stronghold: { radius: 63, above: 88, below: 36 },
  raze: { radius: 76, above: 82, below: 42 },
  alchemy: { radius: 72, above: 127, below: 26 },
  demagogue: { radius: 84, above: 101, below: 50 },
};
const modes = {
  legion: 0,
  summoning: 1,
  'mass-destruction': 2,
  transport: 3,
  scry: 4,
  stronghold: 5,
};

/** A single receipt on RealmMagicLayer's clock. Borrow artwork from the map,
 * never retain a deleted Sprite or register proxies as playable deployments. */
export class MagicSequence {
  origin?: MagicPoint;
  destination?: MagicPoint;
  bounds: typeof bounds.legion;
  readonly still: number;
  private old = new Map<string, Previous>();
  private targets = new Map<string, Sprite>();
  private glints = new Set<Sprite>();
  private site?: Sprite;
  private raze?: Raze;
  private crowds: ReturnType<typeof gatherings> = [];
  private shield?: HTMLCanvasElement;
  private counter?: Container;
  private ground?: MagicScene['ground'];
  private masks = new Map<Container, number>();
  private steps = new Map<string, Texture>();
  private parts = new Map<string, Part>();
  private ended = false;
  private sourceVisible = false;
  private endVisible = false;
  private budget = 1;
  private stage!: Container;
  private art!: MagicArt;
  private materials!: MagicMaterials;
  private lights!: MagicLights;

  constructor(
    readonly cast: MagicCast,
    private provinceId: string,
    previous?: MagicScene,
  ) {
    this.bounds = bounds[cast.kind];
    this.still =
      cast.kind === 'raze'
        ? 0.48
        : cast.kind === 'mass-destruction'
          ? 0.357
          : cast.kind === 'transport'
            ? 0.754
            : 0.61;
    if (previous && cast.damage) {
      for (const [s, m] of previous.markers) {
        const site = m.architecture;
        if (
          m.provinceId !== provinceId ||
          site?.id !== cast.damage.id ||
          !site.representedIds.includes(cast.damage.id)
        )
          continue;
        this.raze = new Raze(s, site, cast.damage);
        this.origin = { x: s.x, y: s.y };
        this.bounds = this.raze.bounds;
        break;
      }
    }
    if (!previous || (cast.kind !== 'mass-destruction' && cast.kind !== 'transport')) return;
    for (const [s, m] of previous.markers) {
      if (
        !m.stackId ||
        m.provinceId !== provinceId ||
        !cast.companies.some((u) => u.stackId === m.stackId)
      )
        continue;
      // Officers and overlapping companies supply a contact point only. The
      // foreground portrait must never stand in for a casualty or a passenger.
      const copy = m.role === 'army' && s.renderable && cast.departing.includes(m.stackId);
      this.old.set(m.stackId, {
        x: s.x,
        y: s.y,
        width: s.width,
        height: s.height,
        texture: copy ? s.texture : undefined,
      });
    }
  }

  uses(texture: Texture) {
    if (this.raze?.texture === texture) return true;
    for (const mark of this.old.values()) if (mark.texture === texture) return true;
    return false;
  }

  /** A later order can move the formation, remove the site or take it out
   * of sight before the reveal ends. Never hide its replacement. */
  stillPresent(view: RealmMagicView15) {
    const c = this.cast;
    if (c.damage) return (view.forts.get(c.damage.id)?.level ?? 0) === c.damage.level;
    if (c.influence) {
      const current = view.loyalty.get(this.provinceId);
      return current?.loyalty === c.influence.loyalty && current.owner === c.influence.owner;
    }
    if (c.fort) return view.forts.get(c.fort.id)?.level === c.fort.level;
    if (c.kind === 'mass-destruction' || c.kind === 'scry') return true;
    return c.companies.every((company) => {
      const current = view.companies.get(company.id);
      return (
        current?.provinceId === (c.destination ?? this.provinceId) &&
        (c.destination ? c.arriving.includes(current.stackId) : current.stackId === company.stackId)
      );
    });
  }

  anchor(scene: MagicScene, sc: Scenario, art: MagicArt) {
    this.bind(scene);
    const { cast } = this;
    if (cast.damage) return;
    const point = (id: string) => {
      const centre = sc.provinces.find((p) => p.id === id)?.center;
      return centre && { x: centre[0], y: centre[1] };
    };
    if (cast.influence) {
      const province = sc.provinces.find((p) => p.id === this.provinceId);
      if (!province) return;
      this.crowds = gatherings(province, scene, art);
      this.origin = this.crowds[0] ?? point(this.provinceId);
      if (cast.influence.direction === 'raise' && art.shield)
        void art
          .shield(cast.influence.owner)
          .then((shield) => {
            if (!this.ended) this.shield = shield;
          })
          .catch(() => {
            /* Keep plain ceremonial silk if the device is unavailable. */
          });
    } else if (cast.fort) {
      if (!this.site) return;
      this.origin = { x: this.site.x, y: this.site.y };
      this.bounds = {
        radius: Math.max(54, this.site.width),
        above: this.site.height + 26,
        below: 37,
      };
    } else if (cast.kind === 'mass-destruction' || cast.kind === 'transport') {
      this.origin = this.old.values().next().value;
      if (cast.destination) {
        const s = this.targets.values().next().value;
        if (s) this.destination = { x: s.x, y: s.y };
      }
    } else if (cast.kind === 'scry' || cast.kind === 'alchemy')
      this.origin = point(this.provinceId);
    else {
      const s = this.targets.values().next().value;
      if (!s) return;
      this.origin = { x: s.x, y: s.y };
      for (const type of new Set(cast.companies.map((u) => u.type))) {
        const source = art.figure(type);
        if (source)
          void art.steps(source.name).then((sheet) => {
            if (!this.ended && sheet) this.steps.set(type, sheet);
          });
      }
    }
  }

  bind(scene: MagicScene, view?: RealmMagicView15) {
    this.ground = scene.ground;
    this.targets.clear();
    this.glints.clear();
    this.site = undefined;
    this.counter = undefined;
    const c = this.cast;
    for (const [s, m] of scene.markers) {
      if (c.fort && m.architecture?.representedIds.includes(c.fort.id)) this.site = s;
      if (
        c.damage &&
        m.architecture?.id === c.damage.id &&
        m.architecture.representedIds.length === 1
      )
        this.site = s;
      if (!m.stackId) continue;
      if (c.kind === 'scry') {
        const army = view?.armies.get(m.stackId);
        if (!army) continue;
        const officer = c.officers?.find(
          (o) => o.provinceId === m.provinceId && army.officers.includes(o.id),
        );
        const company = c.companies.some(
          (u) => u.provinceId === m.provinceId && army.units.includes(u.id),
        );
        if (!officer && !company) continue;
        // A visible foreground portrait can belong to a different officer.
        if (
          s.renderable &&
          (m.role === 'army' ||
            c.officers?.some((o) => o.id === m.figureId && o.provinceId === m.provinceId))
        )
          this.glints.add(s);
        else this.targets.set(m.stackId, s);
      } else if (
        m.provinceId === (c.destination ?? this.provinceId) &&
        (c.arriving.includes(m.stackId) ||
          (!c.destination && c.companies.some((u) => u.stackId === m.stackId)))
      ) {
        this.targets.set(m.stackId, s);
      }
    }
    if (c.arriving.length) {
      const label = ':' + (c.destination ?? this.provinceId);
      this.counter = this.targets
        .values()
        .next()
        .value?.parent?.children.find(
          (s) => s.label?.startsWith('army-') && s.label.endsWith(label),
        );
    }
  }

  mask(p: number, view: RealmMagicView15) {
    const { cast } = this;
    const fade = (s: Container | undefined, opacity: number) => {
      if (!s || s.destroyed || opacity >= 1) return;
      this.masks.set(s, s.alpha);
      s.alpha *= opacity;
    };
    if (cast.fort && this.site && view.forts.get(cast.fort.id)?.level === cast.fort.level)
      fade(this.site, ease((p - 0.79) / 0.09));
    if (cast.damage && this.raze && this.site && this.stillPresent(view))
      fade(this.site, ease((p - 0.44) / 0.09));
    for (const id of cast.arriving) {
      const army = view.armies.get(id),
        s = this.targets.get(id);
      if (
        !s ||
        !army ||
        army.officers.length ||
        !army.units.every((u) => cast.companies.some((c) => c.id === u))
      )
        continue;
      const opacity = ease((p - (cast.destination ? 0.8 : 0.714)) / 0.129);
      fade(s, opacity);
      fade(this.ground?.get(s), opacity);
      if (
        this.counter &&
        !this.masks.has(this.counter) &&
        ![...view.armies].some(
          ([key, a]) =>
            a.provinceId === army.provinceId && a.units.length && !cast.arriving.includes(key),
        )
      ) {
        fade(this.counter, opacity);
      }
    }
  }

  restore() {
    for (const [s, alpha] of this.masks) if (!s.destroyed) s.alpha = alpha;
    this.masks.clear();
  }

  visible(camera: Camera, p: number) {
    this.raze?.hide();
    for (const part of this.parts.values()) part.mesh.visible = false;
    const { radius, above, below } = this.bounds;
    const inFrame = (a: MagicPoint) => {
      const { x, y, zoom, width, height } = camera;
      return (
        x + (a.x + radius) * zoom > 0 &&
        x + (a.x - radius) * zoom < width &&
        y + (a.y + below) * zoom > 0 &&
        y + (a.y - above) * zoom < height
      );
    };
    this.sourceVisible = !!this.origin && inFrame(this.origin);
    this.endVisible = !!this.destination && inFrame(this.destination);
    if (this.sourceVisible || this.endVisible) return true;
    if (this.cast.kind === 'scry' && p < 0.87) {
      for (const s of this.glints) if (s.visible) return true;
      for (const s of this.targets.values()) if (s.visible) return true;
    }
    return false;
  }

  destroy() {
    this.restore();
    this.ended = true;
    this.raze?.destroy();
    for (const part of this.parts.values()) part.destroy();
    this.parts.clear();
    this.steps.clear();
  }

  private part(id: string, mode: number, image?: Texture, fragment?: string) {
    let patch = this.parts.get(id);
    if (patch && image && patch.texture !== image) {
      patch.destroy();
      patch = undefined;
    }
    if (!patch) {
      patch = this.materials.local(mode, image, image ? undefined : this.art.overview, fragment);
      this.stage.addChild(patch.mesh);
      this.parts.set(id, patch);
    }
    return patch;
  }

  private air(at: MagicPoint, t: number, a = 0, b = 0, c = 0, index = 0) {
    const { radius: r, above, below } = this.bounds;
    if (!(this.cast.kind in modes)) return;
    this.part('air' + index, modes[this.cast.kind as keyof typeof modes]).place(
      at.x,
      at.y,
      -r,
      -above,
      2 * r,
      above + below,
      t,
      a,
      b,
      c,
    );
  }

  private dot(
    tile: number,
    x: number,
    y: number,
    w: number,
    h: number,
    color: number,
    alpha: number,
    angle = 0,
    dark = false,
  ) {
    this.lights.draw(this.materials.tiles[tile]!, x, y, w, h, color, alpha, angle, dark);
  }

  private count(n: number) {
    return Math.ceil(n * this.budget);
  }

  paint(
    materials: MagicMaterials,
    art: MagicArt,
    stage: Container,
    floor: Container,
    lights: MagicLights,
    p: number,
    zoom: number,
    concurrent: number,
  ) {
    this.materials = materials;
    this.art = art;
    this.stage = stage;
    this.lights = lights;
    this.budget = Math.max(0.22, Math.min(1, zoom * 0.84, 2.2 / concurrent));
    const at = this.origin;
    if (!at) return;
    switch (this.cast.kind) {
      case 'raze':
        this.raze?.paint(stage, floor, materials, lights, p, this.budget);
        break;
      case 'alchemy': {
        const tier = this.cast.goldTier ?? 1;
        this.part('metal', 0, undefined, alchemyFragment).place(
          at.x,
          at.y,
          -72,
          -127,
          144,
          153,
          p,
          tier,
        );
        cascade(at, p, tier, this.budget, materials, lights);
        break;
      }
      case 'demagogue': {
        const { direction, owner } = this.cast.influence!;
        const raise = direction === 'raise';
        const flag = pennant(materials, raise, owner, this.shield);
        // A very small island may have no dry, level crowd footprint. Keep
        // the airborne banner, without placing any feet on unsuitable ground.
        for (const [i, group] of (this.crowds.length ? this.crowds : [at]).entries()) {
          const t = clamp((p - i * 0.064) / 0.86),
            size = i ? 0.74 : 1;
          if (!t || t === 1) continue;
          this.part('flag' + i, 0, flag, silk).place(
            group.x,
            group.y,
            -9 * size,
            -64 * size,
            49 * size,
            64 * size,
            t,
            +raise,
            i,
          );
        }
        populace(this.crowds, at, raise, p, this.budget, materials, lights);
        break;
      }
      case 'legion':
        this.legion(at, p);
        break;
      case 'summoning':
        this.gate(at, p);
        break;
      case 'mass-destruction':
        this.storm(at, p);
        break;
      case 'transport':
        this.transport(at, p);
        break;
      case 'scry':
        this.scry(at, p);
        break;
      case 'stronghold':
        this.stronghold(at, p);
        break;
    }
  }

  private warrior(
    u: MagicCompany,
    i: number,
    x: number,
    y: number,
    height: number,
    rise: number,
    stride: number,
    opacity: number,
    cold: boolean,
    side: number,
  ) {
    const sheet = this.steps.get(u.type);
    const moving = sheet && !sheet.destroyed;
    const texture = moving ? sheet : this.art.figure(u.type)?.texture;
    if (!texture || opacity < 0.01) return;
    const column = moving ? Math.floor(stride * 4) % 4 : -1;
    const row = Math.abs(side) > 0.27 ? 1 : 0;
    const width = height * (moving ? 1 : texture.width / texture.height);
    this.part('rank' + i, 0, texture).place(
      x,
      y,
      -width / 2,
      -height * rise,
      width,
      height,
      stride * 0.08,
      rise,
      opacity,
      (cold ? 2 : 1) * (side > 0 ? -1 : 1),
      column,
      row,
    );
  }

  private legion(at: MagicPoint, t: number) {
    const { x, y } = at;
    const units = this.cast.companies,
      count = Math.min(10, units.length);
    const power = windowed(t, 0, 0.19, 0.72, 1),
      split = windowed(t, 0.16, 0.34, 0.68, 0.94);
    this.air(at, t, units.length);
    // Wide graves, drawn rear rank first. The last strides fold the ranks
    // into the actual stack. Joined companies never dim the existing figure.
    const cols = Math.min(5, Math.ceil(count / 2) + (count < 4 ? 1 : 0));
    const converge = ease((t - 0.665) / 0.192);
    for (let i = 0; i < count; i++) {
      const seed = variant(i + 16),
        row = Math.floor(i / cols);
      const n = Math.min(cols, count - row * cols);
      const side = (i % cols) - (n - 1) * 0.5;
      const dx = side * Math.min(31, 86 / Math.max(1, n - 1)) + (row ? 4 : -2);
      const dy = (count > cols ? row * 17 - 11 : 0) + 4 * (seed - 0.5) - Math.abs(dx) * 0.08;
      const open = ease((t - 0.15 - 0.08 * seed) / 0.17);
      const rise = ease((t - 0.356 - 0.09 * seed - 0.032 * row) / 0.236);
      const step = ease((t - 0.51 - 0.055 * seed) / 0.31);
      const xx = x + dx * (1 - converge),
        yy = y + dy * (1 - converge) + step * 5 * (1 - converge);
      const size = (row ? 35 : 31) + seed * 4;
      this.dot(10, x + dx, y + dy, 36, 9, 0x030907, open * split, seed * 0.39 - 0.19, true);
      this.dot(1, x + dx, y + dy, 37, 8, jade, open * split * 0.91);
      this.dot(
        4,
        x + dx - 2,
        y + dy - 15,
        12 + seed * 9,
        39,
        jade,
        split * (1 - rise * 0.8) * 0.69,
        -0.12,
      );
      this.warrior(
        units[i]!,
        i,
        xx,
        yy,
        size,
        rise,
        step * 2.35,
        ease(rise * 8) * (1 - ease((t - 0.7) / 0.132)),
        true,
        -side,
      );
      // A blade breaks ground just before the helmet.
      const blade = windowed(t - 0.08 * seed, 0.292, 0.38, 0.433, 0.53);
      if (blade) {
        const h = 14 * blade;
        this.dot(3, x + dx - 6, y + dy - h * 0.5, 2.1, h, 0xa9d6be, blade, -0.21);
        this.dot(0, x + dx - 6 - h * 0.1, y + dy - h, 5, 7, ivory, blade);
      }
    }
    for (let i = 0; i < this.count(23); i++) {
      const seed = variant(i + 17),
        angle = i * 2.4 + t * (1.9 + seed * 1.6);
      const dx = (18 + seed * 40) * Math.cos(angle),
        dy = 14 * Math.sin(angle);
      const h = 7 + 13 * variant(59 + i);
      const xx = x + dx,
        yy = y + dy + 9 * seed - 9 * pulse(t);
      this.dot(
        10,
        xx,
        yy,
        27 + h,
        h,
        i % 3 ? 0x102223 : 0x8db5a8,
        power * (0.28 + seed * 0.41),
        0.22 * Math.sin(angle),
        true,
      );
      this.dot(10, xx, yy - 2, 29, h * 0.85, 0x95d4b8, power * 0.17 * seed);
    }
    for (let i = 0; i < this.count(17); i++) {
      const seed = variant(21 + i),
        a = i * 2.4 + t * (3 + seed * 4);
      const f = fract(t * 1.83 + seed),
        light = pulse(f) * power * (i < 5 ? 1 : 0.72 * split);
      const xx = x + (16 + seed * 44) * Math.cos(a),
        yy = y + 12 * Math.sin(a) - f * (14 + seed * 31);
      this.dot(1, xx, yy, 14, 18, jade, light);
      this.dot(0, xx, yy, 4, 7, ivory, light);
      for (let j = 1; j <= 3; j++)
        this.dot(1, xx + j * Math.sin(a) * 1.6, yy + j * 2, 4, 7, jade, light * (1 - j * 0.21));
    }
    this.debris(at, t, 0.14, 49, 33, false);
  }

  private debris(
    at: MagicPoint,
    t: number,
    start: number,
    width: number,
    height: number,
    hot: boolean,
  ) {
    for (let i = 0; i < this.count(hot ? 43 : 54); i++) {
      const r = variant(i + 75),
        seed = variant(i + 391);
      const f = clamp((t - start - 0.12 * seed) / (0.23 + r * 0.31));
      const lift = hot ? 0 : 6 * ease(t / 0.18) * (1 - f);
      const x = at.x + (r - 0.5) * width * (hot ? 2 * f : 1.53 + f);
      const y = at.y + 8 * Math.cos(i) - lift - height * (0.27 + 0.85 * seed) * 4 * f * (1 - f);
      const size = 1 + 2 * variant(7 + i);
      const bright = hot && i % 3 !== 0;
      this.dot(
        bright ? 0 : 3,
        x,
        y,
        size,
        bright ? size * (2 + 3 * f) : size * 1.27,
        bright ? 0xffac37 : 0x241815,
        pulse(f) + 0.14 * lift,
        r * 4 + f * 7,
        !bright,
      );
    }
  }

  private gate(at: MagicPoint, t: number) {
    const { x, y } = at;
    const units = this.cast.companies,
      lit = windowed(t, 0.02, 0.22, 0.71, 0.91);
    this.air(at, t);
    for (let i = 0; i < 9; i++) {
      const a = (i * tau) / 9 + 0.15,
        dx = Math.cos(a),
        dy = Math.sin(a);
      this.dot(
        5 + (i % 5),
        x + dx * 31,
        y + dy * 12,
        9,
        7,
        amber,
        lit * ease(t * 7 - variant(i)),
        0.31 * dx,
      );
    }
    for (let i = 0; i < units.length; i++) {
      const u = units[i]!,
        cold = u.type === 'pc-unit-26',
        rider = u.type === 'pc-unit-22';
      const size = rider ? 44 : u.type === 'pc-unit-23' ? 39 : cold ? 33 : 25;
      const delay = (i * 0.285) / Math.max(1, units.length - 1);
      const f = ease((t - 0.277 - delay) / (rider ? 0.189 : 0.246));
      const body = windowed(t - delay, 0.235, 0.334, 0.68 - delay * 0.29, 0.83 - delay * 0.54);
      const side = units.length === 1 ? 0.48 : (i % 2 ? 1 : -1) * (i < 2 ? 1 : 0.35);
      const dx = side * f * (rider ? 41 : 33),
        yy = y - 9 + f * (rider ? 17 : 15);
      const xx = x + dx * (1 - ease((t - 0.738) / 0.12));
      const light = cold ? jade : amber;
      this.dot(
        1,
        xx,
        yy - size * 0.4,
        size * 1.25,
        size * 1.19,
        light,
        body * (cold ? 0.79 : 0.32),
      );
      this.warrior(
        u,
        i,
        xx,
        yy,
        size * (0.58 + 0.42 * f),
        1.07,
        f * (rider ? 3.4 : 2.2),
        body * (0.57 + 0.43 * f),
        cold,
        side,
      );
      for (let j = 0; j < (rider ? 9 : 3); j++) {
        const d = variant(j + i * 7);
        this.dot(
          10,
          xx - dx * d * 0.47,
          yy - 2 * d,
          17,
          5 + d * 8,
          0xb88052,
          body * f * 0.44,
          d * 0.3,
          true,
        );
      }
    }
    for (let i = 0; i < this.count(71); i++) {
      const seed = variant(i + 8),
        f = fract(seed + t * (1.35 + variant(i))),
        edge = i % 3 !== 0 && t > 0.29;
      const a = i * 2.4 + f * 4,
        out = ease((t - 0.75) / 0.22);
      const r = 51 * (1 - f) + out * 57;
      const dx = edge
        ? (i % 2 ? -1 : 1) * (Math.sin(f * Math.PI) * 18 + seed * 9 + out * 32)
        : Math.cos(a) * r;
      const dy = edge ? -f * 80 : Math.sin(a) * r * 0.36 - 6;
      this.dot(
        0,
        x + dx,
        y + dy,
        2 + seed * 2,
        4 + seed * 5,
        i % 2 ? 0xffdf8f : 0xff6a18,
        pulse(f) * windowed(t, 0, 0.2, 0.77, 1),
        edge ? 0.27 * Math.sin(a) : a,
      );
    }
    for (let j = 0; j < this.count(13); j++) {
      const f = ease((t - 0.74) / 0.26),
        side = variant(j) - 0.5;
      this.dot(
        10,
        x + side * (45 + f * 76),
        y - 6 * variant(j + 2),
        34,
        11,
        0x96684e,
        0.78 * pulse(f),
        side * 0.37,
        true,
      );
    }
  }

  private storm(at: MagicPoint, t: number) {
    const units = this.cast.companies;
    const n = Math.min(7, units.length);
    const count = new Set(units.map((u) => u.stackId)).size;
    // Keep an entirely removed visible army until its own first impact.
    const shown = new Set<string>();
    for (let i = 0; i < n; i++) {
      const unit = units[i]!,
        mark = this.old.get(unit.stackId);
      if (!mark) continue;
      const f = t - (i * 0.137) / Math.max(1, n - 1);
      const side = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2);
      // Stagger the edge hits around a survivor's feet. The character is never a target.
      const dx = side * (n > 4 ? 9 : 15) + (mark.texture ? 0 : i % 2 ? 5 : -5);
      const x = mark.x + dx,
        y = mark.y + Math.abs(side) * 1.6;
      if (mark.texture && !shown.has(unit.stackId)) {
        shown.add(unit.stackId);
        const w = mark.width,
          h = mark.height;
        this.part('lost' + i, 4, mark.texture).place(
          mark.x,
          mark.y,
          -w / 2,
          -h,
          w,
          h,
          t,
          f / 0.32,
          1 - ease((f - 0.31) / 0.036),
        );
      }
      if (unit.blessed) this.dot(1, x, y, 26, 10, 0xffcb55, 1 - ease((f - 0.31) / 0.036));
      this.air({ x, y }, f, i, variant(i), dx + 12 * (variant(i + 19) - 0.5), i);
      const hit = windowed(f, 0.313, 0.348, 0.417, 0.64);
      this.dot(0, x, y - 6, 31, 43, 0xffcb70, hit * 0.67);
      this.dot(1, x, y - 4, 61, 29, 0xff5711, hit * 0.72);
      this.debris({ x, y }, f, 0.318, 40, 52, true);
      for (let j = 0; j < this.count(11); j++) {
        const seed = variant(j + 33 * i),
          a = clamp((f - 0.365 - 0.135 * seed) / 0.36);
        const k = variant(54 + j);
        const xx = x + (seed - 0.5) * (10 + 35 * a) + 11 * a;
        const yy = y - 8 - a * (24 + k * 27);
        const d = 15 + 19 * a + seed * 16;
        this.dot(
          10,
          xx,
          yy,
          d,
          d * 0.88,
          j % 2 ? 0x12141a : 0x352629,
          pulse(a) * 0.76,
          seed * 6 + a * 0.5,
          true,
        );
        this.dot(10, xx, yy + 6, d * 0.82, d * 0.74, 0xff6816, pulse(a) * hit * 0.53, seed * 6);
      }
    }
    for (let j = 0; j < this.count(21); j++) {
      const k = variant(19 + j);
      const x = at.x + (k - 0.5) * (90 + 3 * count) + 5 * Math.sin(t * 7 + j);
      const y = at.y - 109 + 14 * (variant(j) - 0.5) + t * 7;
      this.dot(
        10,
        x,
        y,
        42 + k * 23,
        22 + k * 17,
        j % 3 ? 0x111726 : 0x394252,
        windowed(t, 0.01, 0.198, 0.32, 0.55) * 0.76,
        k * 6 + t,
        true,
      );
    }
  }

  private transport(at: MagicPoint, t: number) {
    const end = this.destination;
    const { cast } = this;
    const first = cast.companies[0]!;
    const fold = (point: MagicPoint, f: number, arrival: boolean) => {
      const { x, y } = point;
      const direction = arrival ? -1 : 1;
      const light = windowed(f, 0, 0.24, 0.787, 1);
      const size = windowed(f, -0.09, 0.28, 0.59, 0.91);
      const reveal = 1.36 - 1.72 * ease((f - 0.28) / 0.52);
      const receiver = arrival ? this.targets.values().next().value : undefined;
      const s = receiver ?? this.old.get(first.stackId);
      this.air(point, f, direction, 0, 0, arrival ? 1 : 0);
      const image = s?.texture ?? this.art.figure(first.type)?.texture;
      const opacity = arrival ? 1 - ease((t - 0.805) / 0.117) : s?.texture ? 1 : ease(f * 4) * 0.68;
      if (image && opacity && reveal > -0.3) {
        const h = s?.texture ? s.height : 25,
          w = s?.texture ? s.width : (h * image.width) / image.height;
        const dx =
          arrival && receiver && !receiver.renderable
            ? -15 * (1 - ease((t - 0.805) / 0.12))
            : arrival || s?.texture
              ? 0
              : -14;
        this.part(arrival ? 'arrive' : 'depart', 2, image).place(
          x + dx,
          y,
          -w * 0.5,
          -h,
          w,
          h,
          f,
          reveal,
          opacity,
        );
      }
      if (!light) return;
      if (first.blessed) this.dot(1, x, y, 27, 9, 0xffcb55, clamp(reveal) * opacity);
      for (let i = 0; i < this.count(71); i++) {
        const seed = variant(i + 8),
          a = i * 2.4 + direction * f * (5 + seed * 3);
        const life = fract(seed + f * 1.52);
        const scatter = i % 2 ? clamp((f - 0.215 - seed * 0.34) * 2.8) : 1;
        const r = (14 + 18 * variant(i)) * size;
        const xx = (1 - scatter) * (seed - 0.5) * 14 + scatter * r * Math.cos(a);
        const yy =
          -14 + scatter * (r * 0.69 * Math.sin(a) - 7 * life) + (1 - scatter) * (seed - 0.5) * 19;
        this.dot(
          i % 3 ? 0 : 3,
          x + xx,
          y + yy,
          1.3 + seed * 2,
          2 + seed * 5,
          i % 3 ? 0xd1eaff : 0x9489ff,
          light * pulse(life),
          a,
        );
      }
    };
    if (this.sourceVisible && t < 0.466) fold(at, t / 0.466, false);
    if (end && this.endVisible && t > 0.534) fold(end, (1 - t) / 0.466, true);
    if (end && this.endVisible && this.sourceVisible && t > 0.35 && t < 0.649) {
      const phase = (t - 0.35) / 0.299;
      for (let i = 0; i < this.count(32); i++) {
        const f = clamp(phase * 1.5 - 0.48 * variant(i));
        const x = at.x + (end.x - at.x) * f,
          y = at.y + (end.y - at.y) * f - 14;
        this.dot(1, x, y - (18 + 6 * Math.cos(i)) * pulse(f), 15, 8, moon, pulse(f) * 0.38);
      }
    }
  }

  private scry(at: MagicPoint, t: number) {
    if (this.sourceVisible) {
      this.air(at, t);
      for (let i = 0; i < this.count(27); i++) {
        const seed = variant(i),
          f = fract(t * 0.72 + seed);
        const a = i * 2.4 + t * 2.5;
        this.dot(
          0,
          at.x + Math.cos(a) * (23 + seed * 9),
          at.y - 15 - 47 * f,
          3,
          6,
          moon,
          pulse(t) * pulse(f) * 0.8,
        );
      }
    }
    const a = windowed(t, 0.42, 0.55, 0.68, 0.86);
    if (!a) return;
    for (const s of this.glints) {
      if (!s.visible) continue;
      if (s.renderable) this.lights.gleam(s, moon, a * 0.85);
      this.dot(1, s.x, s.y - s.height * 0.52, 42, 46, moon, a * 0.84);
      this.dot(0, s.x, s.y - s.height, 10, 15, 0xeafaff, a);
    }
    // A company discovery is not evidence that the officer heading the
    // stack was also discovered. Give only the base a glint in that case.
    for (const s of this.targets.values())
      if (s.visible && !this.glints.has(s)) {
        this.dot(1, s.x - 10, s.y - 1, 24, 10, moon, a);
        this.dot(0, s.x - 10, s.y - 1, 12, 12, moon, a);
      }
  }

  private stronghold(at: MagicPoint, t: number) {
    const s = this.site;
    if (!s) return;
    const { x, y } = at,
      w = s.width,
      h = s.height,
      radius = w * 0.59;
    const tower = this.cast.fort!.newTower;
    const rise = ease((t - 0.18) / 0.57),
      lit = windowed(t, 0.015, 0.19, 0.61, 0.89);
    const top = h * s.anchor.y;
    this.air(at, t, radius, top);
    this.part('house', 3, s.texture).place(
      x,
      y,
      -s.anchor.x * w,
      -top,
      w,
      h,
      t,
      rise * 1.19 - 0.08,
      1 - ease((t - 0.79) / 0.09),
      tower ? 1 : 0,
    );
    for (let i = 0; i < 10; i++) {
      const a = (i * tau) / 10 + 0.23;
      this.dot(
        5 + (i % 5),
        x + radius * Math.cos(a),
        y + radius * 0.42 * Math.sin(a),
        8,
        10,
        moon,
        lit * ease(t * 7 - variant(i)),
        0.19 * Math.sin(a),
      );
    }
    for (let i = 0; i < this.count(51); i++) {
      const seed = variant(i),
        a = i * 2.4 + t * 2.4;
      const f = clamp((t - 0.055 - seed * 0.44) / 0.28);
      const r = radius * (1.15 - 0.61 * ease(f));
      const xx = x + r * Math.cos(a),
        yy = y + r * 0.36 * Math.sin(a) - top * rise * ease(f) - pulse(f) * 11;
      const d = 2.3 + variant(i + 17) * 4;
      if (i % 2)
        this.dot(
          10,
          x + r * Math.cos(a),
          y - 6 * seed + r * 0.26 * Math.sin(a),
          24,
          14,
          0xb99864,
          lit * 0.34,
          seed * 6,
          true,
        );
      this.dot(11, xx, yy, d * 1.24, d, 0xeee2cf, pulse(f), 0.23 * Math.sin(a + f * 3), true);
      this.dot(1, xx, yy + 1, d * 2, d * 1.4, amber, pulse(f) * 0.34);
    }
    const flash = pulse((t - 0.686) / 0.17);
    this.dot(0, x, y - top * 0.94, 47, 45, moon, flash);
    this.dot(1, x, y - top * 0.94, 10, 69, moon, flash * 0.68);
  }
}
