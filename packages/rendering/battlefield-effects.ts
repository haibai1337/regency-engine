import * as THREE from 'three';
import type { CombatEvent, CombatState } from '../core/tactical-combat';
import { tacticalMagicProfile } from '../core/tactical-magic';
import { TICK_MS } from '../core/tactical-movement';
import { spriteView } from '../import-tools/sprite-pixels';
import type { SpriteSequence, SceneImage } from './battlefield-art';
import { COMBAT_FLIGHT_TICKS } from './battlefield-combat';
import { billboardBatch } from './scene-presentation';

type Point = { x: number; y: number };
type Flight = NonNullable<CombatEvent['strike']>;
type Cue = { tick: number; strike: Flight; impact: boolean };
type Escape = { tick: number; start: Point; stem: string; direction: number };
type Clip = { first: number; length: number; ms: number };

export function effectStem(magic: number) {
  if ([151, 159, 94, 254, 255].includes(magic)) return 'Q_LIT1';
  if (magic === 145) return 'Q_PLS3';
  if (tacticalMagicProfile(magic)?.element === 'fire') return 'Q_FRB1';
  return 'Q_PLS2';
}

// The effect follows the result. It cannot change a target, card or hit.
// Interpolate two terrain samples and a parabolic arc in world space.
export function flightPoint(
  { from, to, method }: Flight,
  progress: number,
  ground: (x: number, y: number) => number,
) {
  const t = Math.max(0, Math.min(progress, 1));
  const x = from.x + (to.x - from.x) * t,
    y = from.y + (to.y - from.y) * t;
  const height = ground(from.x, from.y) * (1 - t) + ground(to.x, to.y) * t + 68 - 26 * t;
  const lift =
    method === 'shoot' ? Math.min(190, Math.hypot(to.x - from.x, to.y - from.y) * 0.19) : 40;
  return { x, y, h: Math.max(height + 4 * lift * t * (1 - t), ground(x, y) + 20) };
}

export class BattlefieldEffects {
  readonly group = new THREE.Group();
  private prior?: CombatEvent;
  private read = 0;
  private cues: Cue[] = [];
  private escapes: Escape[] = [];
  private stats = { active: 0, volleys: 0, spells: 0, impacts: 0, melee: 0, horses: 0 };
  private atlas?: ReturnType<typeof billboardBatch>;
  private clips = new Map<string, Clip>();
  private sparks = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
    640,
  );
  private scratch = new THREE.Object3D();
  private vector = new THREE.Vector3();
  private color = new THREE.Color();
  private up = new THREE.Vector3(0, 1, 0);
  constructor(sequences: Map<string, SpriteSequence>, maxTexture: number) {
    const images: SceneImage[] = [];
    for (const [id, sequence] of sequences) {
      const key = id.split('/')[1]!.split('.')[0]!;
      this.clips.set(key, {
        first: images.length,
        length: sequence.frames.length,
        ms: sequence.frameMs,
      });
      for (const image of sequence.frames) {
        const horse = key.startsWith('A_HRS');
        images.push({
          ...image,
          pivot: image.pivot || image.width / 2,
          baseline: horse ? image.height : image.height / 2,
          scale: horse
            ? image.scale
            : key.startsWith('ARROWS')
              ? 3
              : Math.max(3, image.scale * 0.72),
        });
      }
    }
    if (images.length) {
      try {
        this.atlas = billboardBatch(images, 128, maxTexture, true);
        this.atlas.mesh.count = 0;
        this.group.add(this.atlas.mesh);
      } catch (error) {
        if (!(error instanceof Error && error.message.includes('exceeds GPU texture limit')))
          throw error;
        // A smaller device can still display the world-space trails and impacts.
        this.clips.clear();
      }
    }
    this.sparks.count = 0;
    this.sparks.frustumCulled = false;
    this.sparks.renderOrder = 10;
    this.group.add(this.sparks);
  }
  info() {
    return { ...this.stats, originalClips: this.clips.size };
  }
  collectPixels(buffers: Set<ArrayBufferLike>) {
    for (const frame of this.atlas?.sheet.frames ?? []) buffers.add(frame.image.rgba.buffer);
  }
  clear() {
    this.read = 0;
    this.prior = undefined;
    this.cues = [];
    this.escapes = [];
    this.stats = { active: 0, volleys: 0, spells: 0, impacts: 0, melee: 0, horses: 0 };
    this.sparks.count = 0;
    if (this.atlas) this.atlas.mesh.count = 0;
  }
  private observe(state: CombatState) {
    const events = state.events;
    if (this.read && events[this.read - 1] !== this.prior) this.clear();
    for (; this.read < events.length; this.read++) {
      const e = events[this.read]!;
      this.prior = e;
      if (e.strike && (e.kind === 'attack' || (e.kind === 'casualty' && e.strike.collateral))) {
        if (!e.strike.collateral) {
          if (e.strike.method === 'shoot') this.stats.volleys++;
          else if (e.strike.method === 'magic') this.stats.spells++;
          else this.stats.melee++;
        }
        const impact = (e.damage ?? 0) > 0 || (e.strike.method === 'magic' && !e.strike.resisted);
        if (impact) this.stats.impacts++;
        this.cues.push({ tick: e.tick, strike: e.strike, impact });
      }
      if (
        e.kind !== 'casualty' ||
        !e.damage ||
        e.fromFigures === e.toFigures ||
        e.x === undefined ||
        e.y === undefined
      )
        continue;
      const unit = state.units.find((u) => u.id === e.actor);
      if (!unit || ![8, 9, 14, 17].includes(unit.strategicIcon)) continue;
      // Only animate actual mounted casualties. Field surrender/cleanup
      // produces no synthetic rider losses or new military participants.
      const last = this.cues.at(-1);
      if (
        !last ||
        last.tick !== e.tick ||
        !last.impact ||
        last.strike.to.x !== e.x ||
        last.strike.to.y !== e.y
      )
        continue;
      const flight = last.strike.method === 'shoot' || last.strike.method === 'magic';
      this.escapes.push({
        tick: e.tick + (flight ? COMBAT_FLIGHT_TICKS : 0) + 8,
        start: { x: e.x, y: e.y },
        stem: unit.strategicIcon === 9 || unit.strategicIcon === 14 ? 'A_HRS2' : 'A_HRS4',
        direction: e.x < 0 ? -1 : 1,
      });
      this.stats.horses++;
    }
  }
  private sprite(
    key: string,
    p: Point,
    height: number,
    camera: THREE.Camera,
    elapsed: number,
    mirror = false,
  ) {
    const clip = this.clips.get(key),
      atlas = this.atlas;
    if (!clip || !atlas || atlas.mesh.count >= 128) return;
    const frame = Math.floor((elapsed * TICK_MS) / clip.ms);
    const horse = key.startsWith('A_HRS');
    const index = horse && frame > 0 ? 1 + ((frame - 1) % (clip.length - 1)) : frame % clip.length;
    atlas.set(
      atlas.mesh.count++,
      clip.first + index,
      { id: key, label: key, source: key, ...p, facing: 0, phase: 0, kind: 0, ground: height },
      camera,
      height,
      mirror,
    );
  }
  private spark(
    x: number,
    y: number,
    h: number,
    dx: number,
    dy: number,
    dz: number,
    width: number,
    color: number,
    intensity: number,
  ) {
    const i = this.sparks.count;
    if (i >= 640 || width <= 0 || intensity <= 0) return;
    const o = this.scratch;
    o.position.set(x, h, -y);
    this.vector.set(dx, dz, -dy);
    o.scale.set(width, Math.max(width, this.vector.length()), width);
    o.quaternion.setFromUnitVectors(this.up, this.vector.normalize());
    o.updateMatrix();
    this.sparks.setMatrixAt(i, o.matrix);
    this.sparks.setColorAt(i, this.color.setHex(color).multiplyScalar(intensity));
    this.sparks.count++;
  }
  render(
    state: CombatState,
    alpha: number,
    endMs: number,
    camera: THREE.Camera,
    ground: (x: number, y: number) => number,
  ) {
    this.observe(state);
    this.sparks.count = 0;
    if (this.atlas) this.atlas.mesh.count = 0;
    const now = state.tick + alpha + endMs / TICK_MS;
    this.stats.active = 0;
    if (this.cues.length) this.cues = this.cues.filter((c) => now - c.tick < 34);
    for (const { tick, strike, impact } of this.cues) {
      const age = now - tick;
      const { to, from, method, magic } = strike;
      const magicAttack = method === 'magic',
        ranged = method === 'shoot' || magicAttack;
      const contact = age - (ranged ? COMBAT_FLIGHT_TICKS : 0);
      const stem = magicAttack ? effectStem(magic!) : 'ARROWS';
      const spell = tacticalMagicProfile(magic ?? 0);
      const color =
        spell?.element === 'fire'
          ? 0xff661e
          : spell?.element === 'cold'
            ? 0x9feaff
            : magic === 145
              ? 0x8feb68
              : magicAttack
                ? 0x92a6ff
                : 0xffc16a;
      if (contact < 0) {
        if (strike.collateral) continue;
        this.stats.active++;
        const t = age / COMBAT_FLIGHT_TICKS;
        const p = flightPoint(strike, t, ground);
        const facing = Math.atan2(to.x - from.x, to.y - from.y);
        const view = spriteView(
          Math.atan2(camera.position.x - p.x, -camera.position.z - p.y),
          facing,
        );
        const code = stem === 'Q_PLS3' ? '0' : view.code;
        this.sprite(stem + 'S' + code, p, p.h, camera, age, view.mirror);
        const count = magicAttack ? 8 : 3;
        for (let i = 0; i < count; i++) {
          const at = t - (magicAttack ? i * 0.038 : 0);
          if (at < 0) break;
          const q = flightPoint(strike, at, ground);
          const prev = flightPoint(strike, at - 0.028, ground);
          const lane = magicAttack ? 0 : (i - 1) * 60;
          const fade = 1 - i / (count + 1);
          this.spark(
            q.x + lane * Math.cos(facing),
            q.y - lane * Math.sin(facing),
            q.h,
            q.x - prev.x,
            q.y - prev.y,
            q.h - prev.h,
            magicAttack ? 18 * fade : 4,
            magicAttack && i === 0 ? 0xfffdef : color,
            magicAttack ? fade : 0.66,
          );
        }
        continue;
      }
      const elapsed = contact * TICK_MS;
      const clip = this.clips.get(stem + 'X0');
      const burst = magicAttack && impact && clip && elapsed < clip.ms * clip.length;
      const pulse = contact / (impact ? 10 : 4);
      if (!burst && pulse >= 1) continue;
      this.stats.active++;
      const x = ranged ? to.x : (from.x + to.x) / 2;
      const y = ranged ? to.y : (from.y + to.y) / 2;
      const floor = ground(x, y);
      if (burst) this.sprite(stem + 'X0', { x, y }, floor + 65, camera, contact);
      if (pulse >= 1) continue;
      const count = impact ? (magicAttack ? 16 : method === 'charge' ? 13 : 8) : 3;
      for (let i = 0; i < count; i++) {
        const angle = i * 2.39996323 + tick;
        const r = (impact ? 110 : 52) * pulse * (0.6 + (i % 4) * 0.15);
        const cos = Math.cos(angle),
          sin = Math.sin(angle);
        const h = floor + (impact ? 42 : 9) + pulse * (120 + (i % 3) * 26) - 160 * pulse * pulse;
        if (h <= floor) continue;
        this.spark(
          x + r * cos,
          y + r * sin,
          h,
          cos * 11,
          sin * 11,
          14 - 24 * pulse,
          impact ? 5 : 3,
          impact ? color : 0xb69c79,
          (impact ? 1.8 : 0.55) * (1 - pulse),
        );
      }
    }
    if (this.escapes.length) this.escapes = this.escapes.filter((e) => now - e.tick < 70);
    for (const e of this.escapes) {
      const age = now - e.tick;
      if (age < 0) continue;
      const x = e.start.x + e.direction * age * 32;
      if (Math.abs(x) > 2080) continue;
      const y = e.start.y + Math.sin(age * 0.08) * 58;
      this.sprite(
        e.stem + 'M5',
        { x, y },
        ground(x, y),
        camera,
        age,
        Math.sin(
          Math.atan2(camera.position.x - x, -camera.position.z - y) - (e.direction * Math.PI) / 2,
        ) > 0,
      );
      this.stats.active++;
    }
    if (this.sparks.count) {
      this.sparks.instanceMatrix.needsUpdate = true;
      this.sparks.instanceColor!.needsUpdate = true;
    }
    if (this.atlas?.mesh.count) {
      this.atlas.mesh.instanceMatrix.needsUpdate = true;
      this.atlas.rect.needsUpdate = true;
    }
  }
}
