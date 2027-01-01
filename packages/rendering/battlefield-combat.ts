import type { Camera } from 'three';
import {
  COMBAT_PROFILES,
  combatFigureCount,
  type CombatEncounter,
  type CombatState,
  type CombatUnit,
} from '../core/tactical-combat';
import { TICK_MS, unitPosition } from '../core/tactical-movement';
import { tacticalLayout, type TacticalSceneId } from '../core/tactical-terrain';
import type { BattlefieldArt } from './battlefield-art';
import { rosterPitch, rosterStagger, type RosterSprites } from './battlefield-roster';
import type { SceneFigure } from './scene-presentation';

// Presentation only. Combat has already resolved the attack at the event tick.
export const COMBAT_FLIGHT_TICKS = 6;

/** Positions, reserves and prepared spells change during deployment. The mounted
 * atlases depend on formation capacity, livery, and officer identity instead. */
export function sameFieldRoster(a: CombatEncounter, b: CombatEncounter) {
  if (a.version !== 8 || b.version !== 8 || a.scene !== b.scene) return false;
  const identity = (e: typeof a) => JSON.stringify([
    e.units.map(u => [u.id, u.profile, u.realmId, u.side]),
    e.attachments?.map(o => [o.unit, o.character.id, o.character.avatarId]),
  ]);
  return identity(a) === identity(b);
}

type Reaction = { tick: number; impact: number; facing?: number; damage?: number };

type Slot = SceneFigure & {
  dx: number;
  dy: number;
  death?: { x: number; y: number; facing: number; tick: number };
};

/** Scene resources have already passed the loader's content digest check.
 * Bind those digests to the same layout as the headless navigation table. */
export function verifyCombatScene(
  art: Pick<BattlefieldArt, 'pack' | 'scene'>,
  encounter: { scene: TacticalSceneId; navigation: string },
) {
  const { scene, navigation } = encounter;
  const layout = tacticalLayout(scene);
  if (
    art.pack.sceneId !== scene ||
    art.scene.wad.toUpperCase() !== scene + '.WAD' ||
    art.pack.resources[`WADS/${scene}.WAD`]?.sha256 !== layout.wad ||
    art.pack.resources[`SCENES/${scene}.SCN`]?.sha256 !== layout.scn ||
    navigation !== layout.navigation
  ) throw Error('Tactical encounter and loaded battlefield do not match.');
  return layout;
}

/** Roster battles. Reserve and pre-damaged units have the same stable slot numbers as
 * their full formation. Only tactical casualty events leave bodies on the field. */
function formation(unit: CombatUnit) {
  const { rows, columns, label } = COMBAT_PROFILES[unit.strategicIcon]!;
  const pitch = rosterPitch(unit.strategicIcon);
  return Array.from({ length: rows * columns }, (_, n): Slot => ({
    id: `${unit.id}/figure-${n}`,
    group: unit.id,
    label,
    source: `native:${unit.nativeType} · icon ${unit.strategicIcon}`,
    ...unitPosition(unit),
    dx: ((n % columns) - (columns - 1) / 2) * pitch,
    dy: (((rows - 1) / 2 - Math.floor(n / columns)) * 100 + rosterStagger(unit.strategicIcon, n)) *
      (unit.side === 'home' ? 1 : -1),
    nativeType: unit.nativeType,
    kind: unit.strategicIcon,
    phase: n * 31,
    facing: unit.facing,
    ground: 0,
  }));
}

export class CombatFormations {
  private ranks = new Map<string, Slot[]>();
  private officers = new Map<string, Slot>();
  private casts = new Map<string, number>();
  private eventsRead = 0;
  private reactions = new Map<string, Reaction[]>();
  readonly capacity: number;

  // Sample the paused state through the same formation logic as the first draw.
  // Include all angles for the camera, plus any transition within an action.
  openingActions(state: CombatState, camera: Camera, owners: ReadonlyMap<string, number>) {
    const actions = new Set<string>();
    this.render(state, state, 0, 0, camera, {
      showCombat(icon, _owner, _figure, _camera, action, _elapsed, _center, defense) {
        actions.add(icon + action);
        if (defense) actions.add(icon + 'D');
        if (action === 'A') actions.add(icon + 'S');
        if (action === 'X') actions.add(icon + 'Z');
        return undefined;
      },
    }, owners);
    return actions;
  }

  constructor(
    state: CombatState,
    private floorAt?: (x: number, y: number) => number,
  ) {
    let capacity = 0;
    for (const unit of state.units) {
      const slots = formation(unit);
      if (this.floorAt) {
        for (const f of slots) {
          f.x += f.dx;
          f.y += f.dy;
          f.ground = this.floorAt(f.x, f.y);
        }
      }
      this.ranks.set(unit.id, slots);
      capacity += slots.length;
      if (unit.commander) {
        const { character } = unit.commander;
        const { rows, columns } = COMBAT_PROFILES[unit.strategicIcon]!;
        // Prefer the open flank. On wide ranks use the space ahead of
        // the files so the captain stays in the same half-cell as the guard.
        const side = unit.side === 'home' ? 1 : -1;
        const pitch = rosterPitch(unit.strategicIcon);
        const flank = columns === 1 ? pitch * 0.55 : (columns - 1) * pitch / 2 + 88;
        const dx = (flank <= 335 ? flank : columns % 2 ? 50 : 0) * side;
        const dy = (flank <= 335 ? 0 : rows * 50 + 22) * side;
        this.officers.set(unit.id, {
          ...slots[0]!, id: unit.id + '/' + character.id, label: character.name,
          source: 'AVA ' + character.avatarId, nativeType: undefined, kind: 0, dx, dy,
          x: NaN, y: NaN,
        });
        capacity++;
      }
    }
    this.capacity = capacity;
  }

  render(
    state: CombatState,
    previous: CombatState,
    alpha: number,
    endMs: number,
    camera: Camera,
    sprites: Pick<RosterSprites, 'showCombat'> & Partial<Pick<RosterSprites, 'showOfficer'>>,
    owners: ReadonlyMap<string, number>,
  ) {
    // Consume every newly observed event, including multiple ticks per frame
    // and the full history on replay restore. An interrupted edge can disappear
    // from a unit snapshot, so use the position captured at the actual loss.
    while (this.eventsRead < state.events.length) {
      const event = state.events[this.eventsRead++]!;
      const { actor, tick, fromFigures, toFigures, x, y, facing, target, strike } = event;
      if (event.kind === 'attack' && strike?.method === 'magic') this.casts.set(actor, tick);
      // An arrow's secondary loss is recorded on the casualty itself.
      const recipient = event.kind === 'casualty' && strike?.collateral
        ? actor
        : event.kind === 'attack' ? target : undefined;
      if (recipient && strike) {
        const { method, from, to } = strike;
        const flight = method === 'shoot' || method === 'magic';
        const reactions = this.reactions.get(recipient) ?? [];
        reactions.push({
          tick,
          impact: tick + (flight ? COMBAT_FLIGHT_TICKS : 0),
          facing: from.x === to.x && from.y === to.y
            ? undefined
            : Math.atan2(from.x - to.x, from.y - to.y),
          damage: event.damage,
        });
        this.reactions.set(recipient, reactions);
      }
      if (
        event.kind !== 'casualty' ||
        fromFigures === undefined ||
        toFigures === undefined ||
        x === undefined ||
        y === undefined ||
        facing === undefined
      )
        continue;
      const slots = this.ranks.get(actor)!;
      // Only the matching hit delays a fall. Surrender/cleanup on the same tick
      // and older snapshots without strike metadata remain immediate.
      const hit = this.reactions.get(actor)?.at(-1);
      let impact = tick;
      if (hit && hit.tick === tick && hit.damage && hit.damage === event.damage) {
        impact = hit.impact;
        hit.damage = undefined;
      }
      for (let n = toFigures; n < fromFigures; n++) {
        const f = slots[n]!;
        f.death = { x: x + f.dx, y: y + f.dy, facing, tick: impact };
      }
      const officer = this.officers.get(actor);
      if (officer && toFigures === 0)
        officer.death = { x: x + officer.dx, y: y + officer.dy, facing, tick: impact };
    }
    const time = state.tick + alpha + endMs / TICK_MS;
    for (const unit of state.units) {
      const slots = this.ranks.get(unit.id)!;
      const prior = previous.units.find((p) => p.id === unit.id)!;
      const b = unitPosition(unit);
      const a = prior.disposition === 'reserve' ? b : unitPosition(prior);
      const visible = unit.disposition === 'field' ? combatFigureCount(unit) : 0;
      const owner = owners.get(unit.id)!;
      const center = { x: a.x + (b.x - a.x) * alpha, y: a.y + (b.y - a.y) * alpha };
      // Keep later projectiles in flight while an earlier strike is visible.
      // End-of-battle time completes the last reaction even after simulation stops.
      let reaction: Reaction | undefined;
      const reactions = this.reactions.get(unit.id);
      if (reactions) {
        for (const r of reactions) {
          if (r.impact <= time && (!reaction || r.impact >= reaction.impact)) reaction = r;
        }
        if (reaction && reactions.length > 1)
          this.reactions.set(unit.id, reactions.filter((r) => r === reaction || r.impact > time));
      }
      const incoming = reaction && {
        elapsed: (time - reaction.impact) * TICK_MS,
        facing: reaction.facing ?? unit.facing,
      };
      const f = this.officers.get(unit.id);
      const leader = unit.commander;
      if (f && leader && (visible || f.death)) {
        const loss = f.death;
        const fallen = loss && time >= loss.tick;
        // A surviving regent escapes the field. Reserve withdrawals and
        // leadership changes never leave a corpse or a stale independent actor.
        if (!fallen || leader.hp === 0) {
          const x = loss?.x ?? center.x + f.dx;
          const y = loss?.y ?? center.y + f.dy;
          if (this.floorAt && (x !== f.x || y !== f.y)) f.ground = this.floorAt(x, y);
          f.x = x;
          f.y = y;
          const action = fallen ? 'X' : loss ? 'S' : unit.edge ? 'M' :
            unit.attackUntil > time ? this.casts.get(unit.id) === unit.attackStarted ? 'F' : 'A' :
              incoming && incoming.elapsed < 500 ? 'D' : 'S';
          f.facing = loss?.facing ?? (action === 'D' ? incoming!.facing : unit.facing);
          const elapsed = fallen ? (time - loss.tick) * TICK_MS :
            action === 'F' || action === 'A' ? (time - unit.attackStarted) * TICK_MS :
            action === 'D' ? incoming!.elapsed : time * TICK_MS;
          sprites.showOfficer?.(leader.character.id, f, camera, action, elapsed);
        }
      }
      for (const [n, f] of slots.entries()) {
        const death = f.death;
        if (!death && n >= visible) continue;
        const x = death?.x ?? center.x + f.dx;
        const y = death?.y ?? center.y + f.dy;
        if (this.floorAt && (x !== f.x || y !== f.y))
          f.ground = this.floorAt(x, y);
        f.x = x;
        f.y = y;
        f.facing = death?.facing ?? unit.facing;
        const action = death
          ? time >= death.tick ? 'X' : 'S'
          : unit.edge ? 'M' : unit.attackUntil > time ? 'A' : 'S';
        const elapsed = death
          ? Math.max(0, time - death.tick) * TICK_MS
          : action === 'A'
            ? (time - unit.attackStarted) * TICK_MS
            : time * TICK_MS + f.phase;
        // During exchanges, keep the lead and most of the rank striking.
        // The moving formation always keeps its stride.
        const defend = !death && action !== 'M' && (action !== 'A' || n % 3 === 1);
        sprites.showCombat(unit.strategicIcon, owner, f, camera, action, elapsed,
          death ? { x: death.x - f.dx, y: death.y - f.dy } : center, defend ? incoming : undefined);
      }
    }
  }
}
