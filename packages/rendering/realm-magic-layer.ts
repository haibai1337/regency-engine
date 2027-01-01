import { Container, MeshGeometry, type Sprite } from 'pixi.js';
import type { Scenario } from '../core/schema';
import type { MapBorders } from './map-borders';
import { instantDurations, instantMagic, lastingMagic, realmMagicCues15,
  type MagicCue, type RealmMagicView15, type SurfaceMagic } from './realm-magic15';
import { MagicSequence, type MagicScene, type MagicFocus, type MagicArt } from './realm-magic-casts';
import { curtainGeometry, magicSurface, magicZone, wardLines, type Anchor, type MagicZone } from './realm-magic-geometry';
import { MagicMaterials } from './realm-magic-materials';
import { MagicLights } from './realm-magic-lights';
import { justice } from './realm-magic-justice';

type Patch = ReturnType<MagicMaterials['patch']>;
type Place = {
  province: Scenario['provinces'][number];
  zone: MagicZone;
  kind: SurfaceMagic;
  floor?: Patch;
  wall?: Patch;
  lines?: MapBorders['lines'];
  anchors?: Anchor[];
  commerce?: Sprite[];
};
type Moment = { cue: MagicCue; start: number; duration: number; sequence?: MagicSequence; follow?: () => void };
type Camera = { x: number; y: number; zoom: number; width: number; height: number };
const keyOf = (kind: string, id: string) => kind + ':' + id;
const duration = (cue: MagicCue) => cue.cast ? instantDurations[cue.cast.kind] : cue.phase === 'expire' ? 850 :
  cue.phase === 'dispel' ? 2020 : cue.kind === 'honest-dealing' ? 3680 :
  cue.kind === 'warding' ? 2850 : cue.kind === 'death-plague' ? 2740 : 2400;

/** Presentation clock only. The campaign supplies the entire persistent set on
 * each change. No frame polling of the journal, map rebuild or simulation RNG. */
export class RealmMagicLayer {
  private ground = new Container({ eventMode: 'none' });
  private walls = new Container({ eventMode: 'none' });
  private lights = new MagicLights();
  readonly layer = new Container({ eventMode: 'none' });
  readonly air = this.lights.air;
  readonly gleams = this.lights.gleams;
  private materials?: MagicMaterials;
  private previous?: RealmMagicView15;
  private places = new Map<string, Place>();
  private moments = new Map<string, Moment>();
  private pending: Moment[] = [];
  private stage = new Container({ eventMode: 'none' });
  private art?: MagicArt;
  private figures = new Map<string, Sprite>();
  private camera?: Camera;
  private reduced = matchMedia('(prefers-reduced-motion: reduce)');
  private frame?: number;
  private timer?: number;
  private enabled = false;

  constructor(private scenario: Scenario, private borders: MapBorders, private repaint: () => void) {
    this.layer.addChild(this.ground, this.walls);
    this.air.addChildAt(this.stage, 0);
    this.reduced.addEventListener('change', this.tick);
  }

  update(view: RealmMagicView15 | undefined, enabled: boolean, previous?: MagicScene) {
    if (this.previous === view && enabled === this.enabled) return;
    const before = this.previous;
    const live = enabled && this.enabled && before?.viewer === view?.viewer;
    this.previous = view;
    this.enabled = enabled;
    if (!view || !enabled || before?.viewer !== view.viewer) this.reset();
    if (!view || !enabled) return;
    const cues = live ? realmMagicCues15(before, view) : [];
    // Drop any earlier flourish when the effect is no longer present, including
    // automated turns that can settle several orders within one visual beat.
    for (const [key, { cue, sequence }] of this.moments) {
      if (sequence && !sequence.stillPresent(view)) {
        sequence.destroy();
        this.moments.delete(key);
        continue;
      }
      if (cue.phase !== 'cast' || !lastingMagic(cue.kind)) continue;
      if (!view.active.some(a => a.kind === cue.kind && (a.units
        ? a.units.some(id => cue.units?.includes(id)) : a.provinceId === cue.provinceId))) this.moments.delete(key);
    }
    for (const cue of cues) {
      const m: Moment = { cue, start: performance.now(), duration: this.reduced.matches ? 820 : duration(cue) };
      if (cue.cast) m.sequence = new MagicSequence(cue.cast, cue.provinceId, previous);
      this.pending.push(m);
      if (cue.kind === 'bless-army') {
        for (const unit of cue.units ?? []) this.moments.set(keyOf(cue.kind, unit), m);
      } else {
        const key = cue.cast?.influence ? cue.cast.id + ':' + cue.provinceId : cue.cast?.id ?? cue.provinceId;
        this.moments.set(keyOf(cue.kind, key), m);
      }
    }
    this.reconcile();
  }

  /** Resolve the new artwork only after the scene has been rebuilt and scaled. */
  anchor(scene: MagicScene, art: MagicArt, focus: MagicFocus) {
    if (!this.pending.length) return;
    this.art = art;
    const ids: string[] = [];
    let headroom = 0;
    let subject: Moment | undefined;
    for (const m of this.pending) {
      m.sequence?.anchor(scene, this.scenario, art);
      if (!m.cue.focus) continue;
      if (m.cue.kind === 'honest-dealing') headroom = 81;
      if (m.cue.kind === 'demagogue') headroom = Math.max(headroom, 42);
      if (m.sequence && m.cue.kind !== 'demagogue') subject = m;
      else ids.push(m.cue.provinceId);
    }
    const sequence = subject?.sequence;
    const move = sequence?.origin || ids.length ? focus(ids, this.reduced.matches, sequence, headroom) : undefined;
    if (subject) subject.follow = move?.follow;
    const now = performance.now();
    for (const m of this.pending) m.start = now + (move?.pan && m.cue.focus ? 340 : 0)
      + (this.reduced.matches ? 0 : m.cue.delay ?? 0);
    this.pending.length = 0;
  }

  transporting(stackId?: string) {
    return !!stackId && this.pending.some(({ cue: { cast } }) =>
      cast?.kind === 'transport' && cast.arriving.includes(stackId));
  }

  uses(texture: Sprite['texture']) {
    for (const m of this.moments.values()) if (m.sequence?.uses(texture)) return true;
    return false;
  }

  get foreground() {
    if (this.stage.children.length) return true;
    for (const { cue } of this.moments.values()) if (cue.kind === 'honest-dealing') return true;
    return false;
  }

  // Restore normal alpha before the map reuses any of its site sprites.
  restore() {
    for (const m of this.moments.values()) m.sequence?.restore();
  }

  private reconcile() {
    const wanted = new Set<string>(), wards = new Set<string>();
    const keep = (kind: MagicCue['kind'], provinceId: string) => {
      if (kind === 'bless-army' || instantMagic(kind)) return;
      const key = keyOf(kind, provinceId);
      wanted.add(key);
      if (kind === 'warding') wards.add(provinceId);
      if (this.places.has(key)) return;
      const province = this.scenario.provinces.find(p => p.id === provinceId);
      if (province) this.places.set(key, { province, kind, zone: magicZone(province),
        commerce: kind === 'honest-dealing' ? [] : undefined });
    };
    for (const a of this.previous?.active ?? []) keep(a.kind, a.provinceId);
    for (const { cue } of this.moments.values()) keep(cue.kind, cue.provinceId);
    const leaving = new Set([...wards].filter(id => {
      const phase = this.moments.get(keyOf('warding', id))?.cue.phase;
      return !!phase && phase !== 'cast';
    }));
    for (const [key, place] of this.places) {
      if (!wanted.has(key)) {
        place.floor?.destroy();
        place.wall?.destroy();
        this.places.delete(key);
      } else if (place.kind === 'warding') {
        if (!this.moments.has(key)) {
          place.floor?.destroy();
          place.floor = undefined;
        }
        // A surviving neighbour keeps a shared segment during a break or fade.
        const id = place.province.id;
        const lines = wardLines(this.borders.lines, id, wards, leaving);
        if (!place.lines || lines.length !== place.lines.length || lines.some((l, i) => place.lines![i] !== l)) {
          place.wall?.destroy();
          place.wall = undefined;
          place.lines = lines;
        }
      }
    }
    if (!this.places.size && !this.moments.size && !this.previous?.active.length) this.reset();
  }

  private cancel() {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    if (this.timer !== undefined) window.clearTimeout(this.timer);
    this.frame = this.timer = undefined;
  }
  private tick = () => {
    this.cancel();
    if (!this.camera || !this.enabled) return;
    this.paint(this.camera);
    this.repaint();
  };
  private schedule = () => {
    this.timer = undefined;
    this.frame = requestAnimationFrame(this.tick);
  };

  /** Refresh actual, visible stack sprites after WorldMap resolves overlap and movement. */
  position(camera: Camera, scene: MagicScene) {
    if (!this.enabled || (!this.places.size && !this.previous?.active.length && !this.moments.size)) return;
    this.camera = camera;
    this.figures.clear();
    for (const place of this.places.values()) {
      if (!place.commerce) continue;
      place.commerce.length = 0;
      for (const [s, m] of scene.markers) {
        if (m.provinceId !== place.province.id || !s.visible || !s.renderable) continue;
        const role = m.architecture?.role;
        if (m.holdingType === 'guild' || m.holdingType === 'temple' || role === 'guild-seat' ||
            role === 'river-port' || role === 'seaport' || (m.architecture?.representedIds.length ?? 0) > 1)
          place.commerce.push(s);
      }
    }
    if (this.previous?.active.some(a => a.units) || this.moments.size) {
      for (const [s, m] of scene.markers)
        if (m.stackId && s.visible) this.figures.set(m.stackId, s);
      for (const m of this.moments.values()) m.sequence?.bind(scene, this.previous);
    }
    this.paint(camera);
  }

  private paint(camera: Camera) {
    this.cancel();
    const now = performance.now();
    const { x, y, zoom, width, height } = camera;
    const still = this.reduced.matches;
    const t = still || zoom < 0.53 ? 0 : now * 0.001;
    let ended = false, finish = Infinity;
    for (const [key, m] of this.moments) {
      if (now >= m.start + m.duration) {
        m.sequence?.destroy();
        this.moments.delete(key);
        ended = true;
      } else {
        if (m.follow && now >= m.start + m.duration * 0.402) {
          if (!still) m.follow();
          m.follow = undefined;
        }
        finish = Math.min(finish, m.start + m.duration - now);
        if (m.follow) finish = Math.min(finish, m.start + m.duration * 0.402 - now);
      }
    }
    if (ended) this.reconcile();
    const beat = (m?: Moment) => m ? still ? 0.52 : Math.max(0, (now - m.start) / m.duration) : 1;
    let moving = false, casting = false;
    this.lights.begin();
    for (const m of this.moments.values()) {
      const seq = m.sequence;
      if (!seq || !this.art) continue;
      seq.restore();
      const p = still ? seq.still : beat(m);
      seq.mask(p, this.previous!);
      if (!seq.visible(camera, p)) continue;
      casting = true;
      this.materials ??= new MagicMaterials();
      seq.paint(this.materials, this.art, this.stage, this.ground, this.lights, p, zoom, this.moments.size);
    }
    for (const [key, place] of this.places) {
      const { zone: z, kind } = place;
      const moment = this.moments.get(key), phase = moment?.cue.phase ?? 'cast';
      const p = beat(moment);
      const visible = x + z.right * zoom >= -10 && x + z.left * zoom <= width + 10 &&
        y + z.bottom * zoom >= -10 && y + (z.top - (moment ? 200 : 27)) * zoom <= height;
      if (place.floor) place.floor.mesh.visible = visible;
      if (place.wall) place.wall.mesh.visible = visible;
      if (!visible) continue;
      casting ||= !!moment;
      moving = true;
      const art = this.materials ??= new MagicMaterials();
      if (kind !== 'warding' || moment) {
        if (!place.floor) {
          place.floor = art.patch(new MeshGeometry(magicSurface(place.province)), z, kind, place.province);
          this.ground.addChild(place.floor.mesh);
        }
        place.floor.update(t, zoom, p, phase);
      }
      if (kind === 'warding' && place.lines?.length) {
        if (!place.wall) {
          const { geometry, anchors } = curtainGeometry(place.lines);
          place.anchors = anchors;
          place.wall = art.patch(geometry, z, 'wall');
          this.walls.addChild(place.wall.mesh);
        }
        place.wall.update(t, zoom, p, phase);
        if (zoom >= 0.53 || moment) this.lights.curtain(art.tiles, z, place.anchors!, zoom, t, p, phase);
      }
      if (kind === 'honest-dealing') {
        if (zoom >= 0.53 || moment) justice(this.lights, art, z, place.province.center, place.commerce!,
          t, p, phase, Math.max(1, this.moments.size));
      } else if ((kind !== 'warding' || moment) && (zoom >= 0.53 || moment))
        this.lights.land(art.tiles, z, kind, zoom, t, p, phase);
    }
    for (const [id, sprite] of this.figures) {
      const army = this.previous?.armies.get(id);
      if (!army?.units.length || sprite.alpha < 0.5 || x + sprite.x * zoom < -45 || x + sprite.x * zoom > width + 45 ||
          y + sprite.y * zoom < 0 || y + sprite.y * zoom > height + sprite.height * zoom) continue;
      let moment: Moment | undefined;
      if (this.moments.size) for (const unit of army.units) {
        moment = this.moments.get(keyOf('bless-army', unit));
        if (moment) break;
      }
      if (!army.blessed.length && !moment) continue;
      moving = true;
      casting ||= !!moment;
      const art = this.materials ??= new MagicMaterials();
      const fraction = (moment?.cue.units?.filter(u => army.units.includes(u)).length ?? army.blessed.length) / army.units.length;
      this.lights.army(art.tiles, sprite, t, beat(moment), moment?.cue.phase ?? 'cast',
        sprite.renderable ? fraction : 0, Math.max(sprite.width, sprite.height));
    }
    this.lights.end();
    if (!still && casting) this.schedule();
    else if (!still && moving && zoom >= 0.53) this.timer = window.setTimeout(this.schedule, 46);
    else if (Number.isFinite(finish)) this.timer = window.setTimeout(this.schedule, finish + 1);
  }

  private reset() {
    this.cancel();
    for (const m of this.moments.values()) m.sequence?.destroy();
    this.pending.length = 0;
    this.art = undefined;
    this.moments.clear();
    this.figures.clear();
    this.camera = undefined;
    for (const place of this.places.values()) {
      place.floor?.destroy();
      place.wall?.destroy();
    }
    this.places.clear();
    this.lights.clear();
    this.materials?.destroy();
    this.materials = undefined;
  }
  destroy() {
    this.reduced.removeEventListener('change', this.tick);
    this.reset();
  }
}
