import type { z } from 'zod';
import {
  partyMembers,
  type Adventurer,
  type qualifiedAdventureParticipantSchema,
} from './adventure-participant-state';
import type { DungeonState } from './adventure-dungeon';
import {
  jumpSpeed,
  stepGravity,
  adventureLineClear,
  sectorAt,
  tryMove,
  type AdventureWorld,
  type AdventureState,
  type AdventureMotion,
} from './adventure-exploration';
import { opponents } from './adventure-malentor';
import { randomInt } from './random';
import { CAVE } from '../import-tools/adventure';

import { type PartyCommand, type PartyOrder as Order } from './adventure-party-command';
type Position = AdventureState['position'];
type Point = Pick<Position, 'x' | 'y'>;
type State = AdventureState<unknown> | DungeonState;

type Step = Position & { portal?: boolean };
export interface PartyMember {
  sheet: Adventurer;
  position: Position;
  hp: number;
  next: number;
  defending: boolean;
  crouching: boolean;
  velocity: number;
  order: Order;
  cursor: number;
  route: Step[];
  stuck: number;
  message: string;
  target?: number;
  action: 'S' | 'W' | 'M' | 'D' | 'A' | 'F' | 'X' | 'C';
  since: number;
  until: number;
  items: number[];
  ring?: number;
  spells: { name: string; level: number; remaining: number; enemy: boolean }[];
  fireRing: boolean;
  missiles: number;
  potions: number;
  amuletUses: number;
  wandUses: number;
}
export interface AdventureParty {
  active: number;
  members: PartyMember[];
  charges: Record<number, number>;
  trail: Step[];
  previous: Record<number, { trail: Step[]; cursors: number[] }>;
}
export const activeHero = (s: State) => s.team!.members[s.team!.active]!;
const inKeep = (s: State): s is DungeonState => 'exploration' in s;
const scene = (s: State) => (inKeep(s) ? s.exploration : s);
const body = (s: State) => (inKeep(s) ? s : s.tower!);
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const angle = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x);
const yaw = (a: Point, b: Point) => (Math.round((angle(a, b) * 1800) / Math.PI) + 3600) % 3600;
const roll = (s: State, n: number, d: number) => {
  let r = 0;
  while (n-- > 0) r += randomInt(s, 1, d);
  return r;
};
export const weaponDamage = (s: State, p: Adventurer) => {
  const { count, sides, bonus } = p.equipment.weaponDamage;
  return Math.max(1, roll(s, count, sides) + bonus + p.strengthDamage + p.equipmentDamage);
};
function spells(p: Adventurer) {
  const v = p.values;
  return v.preparedSpells.flatMap((sp) => {
    const name = sp.id.toLowerCase().replace(/[-_]/g, ' ');
    const level =
      v.classes.find((c) => c.classId === sp.classId)?.level ??
      (sp.classId === 'innate' ? v.innateCasterLevel : 0);
    if (
      !level ||
      ![
        'magic missile',
        'cure light wounds',
        'cure serious wounds',
        'cure critical wounds',
        'heal',
        'resurrection',
      ].includes(name)
    )
      return [];
    if (
      ![...v.spellbook, ...v.knownSpells].some(
        (k) => k.id === sp.id && k.classId === sp.classId && k.level === sp.level,
      )
    )
      return [];
    return [{ name, level, remaining: sp.count, enemy: name === 'magic missile' }];
  });
}
export function createParty(
  p: z.infer<typeof qualifiedAdventureParticipantSchema>,
  s: State,
  w: AdventureWorld,
): AdventureParty {
  const members: PartyMember[] = [];
  for (const sheet of partyMembers(p)) {
    const pos = scene(s).position;
    const h: PartyMember = {
      sheet,
      position: { ...pos },
      hp: sheet.currentHP ?? sheet.maximumHP,
      next: 0,
      defending: inKeep(s),
      crouching: false,
      velocity: 0,
      order: { mode: 'follow' },
      cursor: 0,
      route: [],
      stuck: 0,
      message: '',
      action: 'S',
      since: 0,
      until: 0,
      items: [],
      spells: spells(sheet),
      fireRing: false,
      missiles: 0,
      potions: 0,
      amuletUses: 0,
      wandUses: 0,
    };
    if (members.length) {
      let placed = false;
      for (const radius of [38, 62, 86]) {
        for (const offset of [2.4, -2.4, Math.PI, 1.57, -1.57, 0, 0.8, -0.8]) {
          const a = (pos.yaw * Math.PI) / 1800 + offset;
          const to = { x: pos.x + radius * Math.cos(a), y: pos.y + radius * Math.sin(a) };
          if (members.some((m) => distance(m.position, to) < 28) || !sight(w, s, pos, to)) continue;
          const end = walkSegment(s, w, pos, to);
          if (end) {
            h.position = end;
            placed = true;
            break;
          }
        }
        if (placed) break;
      }
      if (!placed) throw Error('No safe starting space for ' + sheet.name);
    }
    members.push(h);
  }
  return { members, active: 0, charges: {}, trail: [], previous: {} };
}
export function copyParty(t: AdventureParty): AdventureParty {
  return {
    ...t,
    trail: [...t.trail],
    charges: { ...t.charges },
    members: t.members.map((h) => ({
      ...h,
      position: { ...h.position },
      route: [...h.route],
      items: [...h.items],
      spells: h.spells.map((sp) => ({ ...sp })),
    })),
  };
}
export function animate(h: PartyMember, action: PartyMember['action'], tick: number, duration = 0) {
  if (h.action !== action || duration) h.since = tick;
  h.action = action;
  h.until = tick + duration;
}
function swing(h: PartyMember, tick: number) {
  animate(h, 'A', tick, 13);
}
export function hurt(h: PartyMember, damage: number, tick: number) {
  h.hp = Math.max(0, h.hp - damage);
  h.message = damage ? '−' + damage + ' HP' : 'Blocked';
  animate(h, h.hp ? 'D' : 'X', tick, h.hp ? 9 : 72001);
}
export function heroArmor(h: PartyMember, w: AdventureWorld) {
  const type = h.ring === undefined ? 0 : w.wad.things[h.ring]!.type;
  return h.sheet.armorClass + (type >= 350 && type <= 353 ? type - 349 : 0);
}
// These fields are the existing movement/combat engine's view of the controlled body.
// Only semantic commands and the admitted sheets cross the replay boundary.
export function capture(s: State, w: AdventureWorld) {
  if (!s.team) return;
  const h = activeHero(s),
    b = body(s),
    pos = scene(s).position;
  const moved = distance(pos, h.position);
  if (b.hp < h.hp) hurt(h, h.hp - b.hp, s.tick);
  Object.assign(h, {
    hp: b.hp,
    position: { ...pos },
    defending: b.defending,
    velocity: b.velocity,
    crouching: b.crouching,
  });
  const next = inKeep(s) ? s.nextAttack : s.tower!.next;
  if (next > h.next && h.hp) swing(h, s.tick);
  h.next = next;
  if (inKeep(s))
    Object.assign(h, {
      fireRing: s.fireRing,
      potions: s.potions,
      missiles: s.missiles,
      amuletUses: s.utility.amuletUses,
      wandUses: s.utility.wandUses,
    });
  for (const id of b.taken)
    if (!s.team.members.some((m) => m.items.includes(id))) {
      h.items.push(id);
      const type = w.wad.things[id]!.type;
      const charges = ({ 368: 3, 362: 2, 375: 3, 377: 3, 325: 8 } as Record<number, number>)[type];
      if (charges) s.team.charges[id] = charges;
    }
  if (moved > 0 && s.tick >= h.until)
    animate(h, h.crouching ? 'C' : scene(s).held.run ? 'M' : 'W', s.tick);
}
export function project(s: State, w: AdventureWorld) {
  const h = activeHero(s);
  scene(s).position = { ...h.position };
  Object.assign(body(s), {
    hp: h.hp,
    velocity: h.velocity,
    defending: h.defending,
    crouching: h.crouching,
  });
  if (inKeep(s)) {
    Object.assign(s, {
      nextAttack: h.next,
      potions: h.potions,
      missiles: h.missiles,
      fireRing: h.fireRing,
    });
    Object.assign(s.utility, { amuletUses: h.amuletUses, wandUses: h.wandUses });
  } else
    Object.assign(s.tower!, {
      next: h.next,
      attack: h.sheet.attack,
      armor: heroArmor(h, w),
      damage:
        h.sheet.strengthDamage + h.sheet.equipmentDamage + h.sheet.equipment.weaponDamage.bonus,
    });
}
function control(s: State, w: AdventureWorld, index: number) {
  const team = s.team!;
  // A brief visit to a stationed companion must not erase the proven way
  // through a transport. Archived paths are immutable until reactivated.
  team.previous = {
    ...team.previous,
    [team.active]: { trail: team.trail, cursors: team.members.map((m) => m.cursor) },
  };
  team.active = index;
  const previous = team.previous[index];
  team.trail = previous ? [...previous.trail] : [];
  delete team.previous[index];
  team.members.forEach((h, i) => {
    h.cursor = previous?.cursors[i] ?? 0;
    h.route = [];
    h.stuck = 0;
    if (h.message === 'Path blocked') h.message = '';
  });
  scene(s).held = { forward: 0, strafe: 0, turn: 0, pitch: 0, run: false };
  if (inKeep(s)) s.vertical = 0;
  else {
    s.tower!.crouchHeld = false;
    s.tower!.caveEntryArmed = false;
  }
  project(s, w);
  s.feedback = activeHero(s).sheet.name + ' takes the lead.';
}
export function continueParty(s: State, w: AdventureWorld) {
  if (!s.team || body(s).hp > 0) return body(s).hp > 0;
  capture(s, w);
  const next = s.team.members.findIndex((h) => h.hp > 0);
  if (next < 0) return false;
  control(s, w, next);
  return true;
}
export function partyResult(t: AdventureParty) {
  return t.members.map((h) => ({
    id: h.sheet.id,
    participant: h.sheet.fingerprint,
    hp: h.hp,
    maximumHP: h.sheet.maximumHP,
  }));
}
function motion(s: State, p: Position, height = 70): AdventureMotion | undefined {
  if (!inKeep(s)) return;
  return {
    ceilings: Object.fromEntries(Object.entries(s.doors).map(([k, v]) => [k, v.height])),
    height,
    feet: p.floor,
    airborne: !!s.flightTicks,
    ticks: 72000,
    inputs: 8192,
  };
}
function sight(w: AdventureWorld, s: State, p: Position, to: Point) {
  return adventureLineClear(w, { ...scene(s), position: p }, p, to, motion(s, p, 32));
}
type Enemy = {
  thing: number;
  pos: Point;
  actor: DungeonState['guards'][number] | NonNullable<AdventureState['tower']>['foes'][number];
  ac: number;
};
function enemies(s: State, w: AdventureWorld): Enemy[] {
  return inKeep(s)
    ? s.guards
        .filter((g) => g.hp)
        .map((g) => ({ thing: g.thing, pos: w.wad.things[g.thing]!, actor: g, ac: 14 }))
    : s
        .tower!.foes.filter((g) => g.hp && !g.hanging && g.action !== 'drop')
        .map((g) => ({
          thing: g.thing,
          pos: g,
          actor: g,
          ac: opponents[w.wad.things[g.thing]!.type]!.ac,
        }));
}
function deal(s: State, h: PartyMember, g: Enemy, amount: number) {
  const a = g.actor;
  a.hp = Math.max(0, a.hp - amount);
  if ('actionTick' in a) {
    if (!a.hp) {
      a.action = 'expire';
      a.actionTick = s.tick;
    }
  } else if (!a.hp || a.action !== 'attack') {
    a.action = a.hp ? 'defend' : 'dead';
    a.since = s.tick;
  }
  h.message = amount ? (a.hp ? 'Hit ' + amount : 'Defeated') : 'Miss';
  s.feedback = h.sheet.name + ' · ' + h.message;
}
export function issueParty(s: State, w: AdventureWorld, c: PartyCommand): string | undefined {
  const team = s.team;
  if (!team) return 'No admitted party.';
  // Casting from a portrait uses that hero's position, book and recovery clock.
  const h = c.kind === 'cast' && c.caster !== undefined ? team.members[c.caster] : activeHero(s);
  if (!h?.hp) return 'Choose a living adventurer.';
  const p = h.position;
  if (c.kind === 'control') {
    if (!team.members[c.slot]?.hp) return 'Select a living party member.';
    if (team.active !== c.slot) control(s, w, c.slot);
    return;
  }
  if (c.kind === 'order') {
    const o = c.order;
    if (
      new Set(c.slots).size !== c.slots.length ||
      c.slots.some((i) => i === team.active || !team.members[i]?.hp)
    )
      return 'Select living companions.';
    if (o.mode === 'move') {
      const id = sectorAt(w, o.to);
      if (
        id === undefined ||
        !w.qualifiedSectors.includes(id) ||
        distance(p, o.to) > 1800 ||
        !sight(w, s, p, o.to)
      )
        return 'Choose a visible walkable floor.';
    }
    if (
      o.mode === 'attack' &&
      !enemies(s, w).some(
        (g) => g.thing === o.target && distance(p, g.pos) < 1000 && sight(w, s, p, g.pos),
      )
    )
      return 'Choose a visible enemy.';
    // Signal a confirmed attack without spending the leader's strike or restarting a swing/cast.
    if (o.mode === 'attack' && h.action !== 'A' && h.action !== 'F') swing(h, s.tick);
    for (const i of c.slots) {
      const m = team.members[i]!;
      m.order = o;
      m.route = [];
      m.stuck = 0;
      m.target = o.mode === 'attack' ? o.target : undefined;
      m.message = '';
      m.defending = o.mode === 'guard' || o.mode === 'hold' || o.mode === 'stay';
      if (m.defending) animate(m, 'D', s.tick, 10);
    }
    s.feedback = 'Order · ' + o.mode + ' (' + c.slots.length + ')';
    return;
  }
  if (c.kind === 'give' || c.kind === 'equip') {
    if (!h.items.includes(c.thing) || (!inKeep(s) && s.tower!.healing?.used.includes(c.thing)))
      return 'Item is not available.';
    const type = w.wad.things[c.thing]!.type;
    if (c.kind === 'equip') {
      if (type < 350 || type > 353) return 'Cannot equip this object.';
      h.ring = h.ring === c.thing ? undefined : c.thing;
      s.feedback = h.ring === undefined ? 'Ring removed.' : 'Protection ring equipped.';
    } else {
      const m = team.members[c.slot];
      if (!m?.hp || m === h) return 'Choose a different living companion.';
      if (h.ring === c.thing || (type === 347 && h.fireRing)) return 'Remove the ring first.';
      if (inKeep(s)) {
        if (type === 214) {
          if (!h.potions) return 'No doses left.';
          h.potions--;
          m.potions++;
        }
        if (type === 325) {
          m.missiles = h.missiles;
          h.missiles = 0;
        }
        if (type === 282) {
          m.amuletUses = h.amuletUses;
          h.amuletUses = 0;
        }
        if (type === 378) {
          m.wandUses = h.wandUses;
          h.wandUses = 0;
        }
      }
      h.items.splice(h.items.indexOf(c.thing), 1);
      m.items.push(c.thing);
      s.feedback = 'Given to ' + m.sheet.name + '.';
    }
    project(s, w);
    return;
  }
  if (h.next > s.tick) return 'Wait for recovery.';
  const sp = c.kind === 'cast' ? h.spells[c.spell] : undefined;
  const type =
    c.kind === 'activate' && h.items.includes(c.thing) && team.charges[c.thing]
      ? w.wad.things[c.thing]!.type
      : 0;
  if (c.kind === 'cast' ? !sp?.remaining : ![362, 368, 375, 377, 325].includes(type) || inKeep(s))
    return 'No available charge.';
  if (type === 362 && !h.sheet.values.classes.some((k) => k.classId === 'cleric'))
    return 'Requires a cleric.';
  if (sp?.enemy || [375, 377, 325].includes(type)) {
    const g = enemies(s, w).find((g) => g.thing === c.target);
    if (!g || distance(p, g.pos) > 900 || !sight(w, s, p, g.pos)) return 'No clear target.';
    const n = sp ? Math.ceil(sp.level / 2) : 0;
    deal(s, h, g, sp ? roll(s, n, 4) + n : type === 325 ? roll(s, 2, 6) : roll(s, 6, 6));
  } else {
    const m = team.members[c.target],
      revive = type === 362 || sp?.name === 'resurrection';
    if (
      !m ||
      !!m.hp === revive ||
      m.hp === m.sheet.maximumHP ||
      distance(p, m.position) > 100 ||
      !sight(w, s, p, m.position)
    )
      return 'Choose a valid ally within reach.';
    const amount = revive
      ? 1
      : type === 368
        ? roll(s, 3, 6) + 3
        : sp?.name === 'cure light wounds'
          ? roll(s, 1, 8)
          : sp?.name === 'cure serious wounds'
            ? roll(s, 2, 8) + 1
            : sp?.name === 'cure critical wounds'
              ? roll(s, 3, 8) + 3
              : m.sheet.maximumHP;
    m.hp = Math.min(m.sheet.maximumHP, m.hp + amount);
    if (revive) animate(m, 'S', s.tick);
    s.feedback = m.sheet.name + ' · ' + m.hp + ' HP';
  }
  if (sp) sp.remaining--;
  else if (c.kind === 'activate') team.charges[c.thing]!--;
  h.next = s.tick + 20;
  animate(h, 'F', s.tick, 15);
  project(s, w);
}

// Probe the very same radius, sector, stair, door and headroom tests as WASD.
// Planning never fires a walkover. A one-way crossing requires a real swept step.
function stride(s: State, w: AdventureWorld, from: Position, to: Point, armed = false) {
  const a = scene(s);
  const t = a.tower;
  const probe = {
    ...a,
    position: { ...from },
    tower: t ? { ...t, crouching: true, caveEntryArmed: armed } : undefined,
  };
  if (!tryMove(probe, w, to, motion(s, from, 32), true)) return;
  const p = probe.position;
  if (inKeep(s)) {
    if (s.guards.some((g) => g.hp && distance(w.wad.things[g.thing]!, to) < 24)) return;
  }
  if (Math.abs(p.floor - from.floor) > 35) return;
  if (
    (w.wad.sectors[p.sector]!.special === 62 && (!inKeep(s) || !s.flightTicks)) ||
    (p.sector === CAVE.sector + 82 && !w.palace && w.tower)
  )
    return;
  return p;
}
function walkSegment(s: State, w: AdventureWorld, from: Position, to: Point, armed = false) {
  let p = from;
  const n = Math.ceil(distance(from, to) / 6);
  for (let i = 1; i <= n; i++) {
    const next = stride(
      s,
      w,
      p,
      { x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n },
      armed,
    );
    if (!next) return;
    p = next;
  }
  return p;
}
// Short bounded detour around corners or an occupied waypoint. Longer journeys
// retain the leader's accepted trail, including the entry side of a portal.
function detour(s: State, w: AdventureWorld, h: PartyMember, to: Point) {
  type Node = { p: Position; cost: number; score: number; parent?: Node };
  const open: Node[] = [{ p: h.position, cost: 0, score: 0 }];
  const seen = new Set<string>();
  for (let n = 0; open.length && n < 110; n++) {
    let best = 0;
    for (let i = 1; i < open.length; i++) if (open[i]!.score < open[best]!.score) best = i;
    const node = open.splice(best, 1)[0]!;
    if (
      distance(node.p, to) < 20 ||
      (node.parent && distance(node.p, to) < 260 && walkSegment(s, w, node.p, to))
    ) {
      const path: Position[] = [];
      for (let m: Node | undefined = node; m?.parent; m = m.parent) path.unshift(m.p);
      return path;
    }
    for (const [x, y] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ] as const) {
      const dest = { x: node.p.x + x * 20, y: node.p.y + y * 20 };
      const key = dest.x + ',' + dest.y;
      if (seen.has(key)) continue;
      const p = walkSegment(s, w, node.p, dest);
      if (!p) continue;
      seen.add(key);
      const cost = node.cost + Math.hypot(x, y) * 20;
      open.push({ p, cost, score: cost + distance(p, to), parent: node });
    }
  }
  return [];
}
function advanceMember(
  s: State,
  w: AdventureWorld,
  h: PartyMember,
  to: Point,
  speed: number,
  armed = false,
) {
  const team = s.team!;
  let moved = false;
  for (
    let remaining = Math.min(speed, distance(h.position, to));
    remaining > 0.01;
    remaining -= 5
  ) {
    const from = h.position,
      dir = angle(from, to),
      d = Math.min(5, remaining);
    let ok = false;
    for (const turn of [0, 0.45, -0.45, 0.95, -0.95, 1.45, -1.45]) {
      const target = { x: from.x + d * Math.cos(dir + turn), y: from.y + d * Math.sin(dir + turn) };
      if (
        team.members.some(
          (m) =>
            m !== h &&
            m.hp &&
            distance(m.position, target) < 27 &&
            distance(m.position, target) <= distance(m.position, from),
        )
      )
        continue;
      const p = stride(s, w, from, target, armed);
      if (!p) continue;
      const a = scene(s);
      // An accepted crossing can activate a source transport or floor trigger.
      // Followers must not toggle the same paired hall door shut behind the leader.
      if (a.tower && !w.palace) {
        const probe = {
          ...a,
          position: from,
          tower: { ...a.tower, crouching: true, caveEntryArmed: armed },
          door: { ...a.door },
        };
        if (!tryMove(probe, w, target)) continue;
        if (distance(probe.position, target) > 100) {
          h.position = probe.position;
          const gate = team.trail.findIndex(
            (v, i) => i >= h.cursor && v.portal && distance(from, v) < 65,
          );
          if (gate >= 0) h.cursor = Math.min(team.trail.length - 1, gate + 1);
          h.route = [];
          h.stuck = 0;
          return true;
        }
      }
      p.yaw = yaw(from, target);
      h.position = p;
      const top = body(s).doors[p.sector]?.height ?? w.wad.sectors[p.sector]!.ceiling;
      h.crouching = top - p.floor < 70;
      moved = ok = true;
      break;
    }
    if (!ok) break;
  }
  if (moved && s.tick >= h.until) animate(h, h.crouching ? 'C' : speed > 10 ? 'M' : 'W', s.tick);
  return moved;
}
export function advanceParty(
  s: State,
  w: AdventureWorld,
  prior: Position,
  previousActive = s.team?.active,
) {
  if (!s.team) return;
  const team = s.team,
    hero = activeHero(s),
    a = scene(s),
    tick = s.tick;
  if (tick >= hero.until && distance(prior, a.position) < 0.01)
    animate(hero, body(s).crouching ? 'C' : 'S', tick);
  capture(s, w);
  if (team.members.length === 1) return;
  const leader = hero.position,
    trail = team.trail;
  const portal = distance(prior, leader) > 60 && s.team.active === previousActive;
  if (!trail.length) trail.push({ ...(previousActive === team.active ? prior : leader) });
  if (portal) {
    const dir = (prior.yaw * Math.PI) / 1800;
    trail.push({
      ...prior,
      portal: true,
      x: prior.x + 28 * Math.cos(dir),
      y: prior.y + 28 * Math.sin(dir),
    });
  }
  if (portal || distance(trail.at(-1)!, leader) > 18) trail.push({ ...leader });
  while (trail.length > 640) {
    trail.shift();
    for (const m of team.members) m.cursor = Math.max(0, m.cursor - 1);
  }
  const foes = enemies(s, w);
  let rank = 0;
  for (const h of team.members) {
    if (h === hero || !h.hp) continue;
    rank++;
    const p = h.position;
    if (tick >= h.until && h.action !== 'W' && h.action !== 'M')
      animate(h, h.crouching ? 'C' : 'S', tick);
    const ground = a.tower?.floors[p.sector] ?? w.wad.sectors[p.sector]!.floor;
    const o = h.order;
    const follow = o.mode === 'follow' || o.mode === 'regroup' || o.mode === 'guard';
    let nearest = h.cursor;
    // Spiral stairs and return trips overlap in plan. Never walk the trail backwards.
    if (follow) {
      const metric = (v: Step) => Math.hypot(distance(p, v), v.floor - p.floor);
      for (let i = nearest + 1; i < trail.length && !trail[i - 1]!.portal; i++) {
        if (metric(trail[i]!) <= metric(trail[nearest]!) + 2) nearest = i;
      }
      h.cursor = nearest;
    }
    const ahead = trail[Math.min(nearest + 2, trail.length - 1)]!;
    const top = (body(s).doors[p.sector]?.height ?? w.wad.sectors[p.sector]!.ceiling) - 32;
    if (inKeep(s) && s.flightTicks) {
      h.velocity = 0;
      const height = Math.min(follow ? ahead.floor : p.floor, top);
      p.floor = Math.max(ground, p.floor + Math.max(-4, Math.min(4, height - p.floor)));
    } else if (inKeep(s)) {
      if (follow && p.floor === ground && ahead.floor > ground + 35 && distance(p, ahead) < 105)
        h.velocity = jumpSpeed * (s.utility.stridingTicks ? 2 : 1);
      p.floor = stepGravity(h, p.floor, ground, top);
    } else p.floor = ground;
    if (
      tick % 20 === 0 &&
      ((w.wad.sectors[p.sector]!.special === 62 && !h.fireRing && p.floor === ground) ||
        (w.tower && !w.palace && p.sector === CAVE.sector + 82))
    ) {
      hurt(h, 1, tick);
      if (!h.hp) continue;
    }
    let goal: Point = leader,
      stop = 42 + (rank - 1) * 33;
    // Keep an open wedge where space permits. Fold into file at tight corners.
    const facing = (leader.yaw * Math.PI) / 1800,
      back = rank === 3 ? 94 : 51,
      lateral = rank === 3 ? 0 : rank === 1 ? 45 : -45;
    const formation = {
      x: leader.x - back * Math.cos(facing) - lateral * Math.sin(facing),
      y: leader.y - back * Math.sin(facing) + lateral * Math.cos(facing),
    };
    const target = foes
      .filter(
        (g) =>
          g.actor.hp &&
          (o.mode === 'attack'
            ? g.thing === o.target
            : (o.mode === 'follow' || o.mode === 'hold' || o.mode === 'guard') &&
              distance(p, g.pos) <= (o.mode === 'guard' ? 150 : 100) &&
              sight(w, s, p, g.pos)),
      )
      .sort((x, y) => distance(p, x.pos) - distance(p, y.pos))[0];
    h.target = target?.thing;
    if (o.mode === 'attack' && !target) {
      h.order = { mode: 'hold' };
      h.defending = true;
      continue;
    }
    if (target && distance(p, target.pos) <= 100 && sight(w, s, p, target.pos)) {
      p.yaw = yaw(p, target.pos);
      if (tick >= h.next) {
        const r = randomInt(s, 1, 20);
        deal(
          s,
          h,
          target,
          r === 20 || (r !== 1 && r + h.sheet.attack >= target.ac) ? weaponDamage(s, h.sheet) : 0,
        );
        h.next = tick + (inKeep(s) ? 60 : 20);
        swing(h, tick);
      }
      continue;
    }
    if (o.mode === 'stay' || o.mode === 'hold') {
      if (tick >= h.until) animate(h, h.crouching ? 'C' : 'S', tick);
      continue;
    }
    if (target) {
      goal = target.pos;
      stop = 70;
    } else if (o.mode === 'move') {
      goal = o.to;
      // All recipients may share one click. Stop beside an arrived ally.
      stop = team.members.some((m) => m !== h && m.hp && distance(m.position, o.to) < 15) ? 39 : 10;
    } else if (
      follow &&
      distance(p, leader) < 154 &&
      sight(w, s, p, leader) &&
      stride(s, w, leader, formation) &&
      sight(w, s, leader, formation)
    ) {
      goal = formation;
      stop = 12;
    }
    if (distance(p, goal) <= stop && sight(w, s, p, goal)) {
      if (tick >= h.until) animate(h, h.crouching ? 'C' : 'S', tick);
      if (o.mode === 'move') {
        h.order = { mode: 'hold' };
        h.defending = true;
      }
      if (h.message === 'Path blocked') h.message = '';
      if (o.mode === 'regroup') h.order = { mode: 'follow' };
      if (distance(p, leader) < 28)
        advanceMember(s, w, h, { x: p.x + (p.x - leader.x || 1), y: p.y + p.y - leader.y }, 6);
      h.route = [];
      h.stuck = 0;
      continue;
    }
    if (follow && !target) {
      if (w.tower && !w.palace && p.sector >= CAVE.sector && leader.sector < CAVE.sector) {
        h.message = 'One-way passage';
        if (tick >= h.until) animate(h, 'S', tick);
        continue;
      }
      if (h.message === 'One-way passage') h.message = '';
      // A trail is traversed in the recorded direction only. Never aim across maps.
      const gate = trail.findIndex((v, i) => i >= nearest && v.portal);
      if (gate >= 0 && distance(p, trail[gate]!) < 68) {
        goal = trail[gate]!;
        h.route = [];
      } else if (distance(p, leader) > 140 || !sight(w, s, p, leader))
        goal = trail[Math.min(nearest + 2, gate < 0 ? trail.length - 1 : gate)]!;
    }
    while (h.route.length && distance(p, h.route[0]!) < 9) h.route.shift();
    const armed = !!(goal as Step).portal;
    if (h.stuck >= 4 && !armed && tick % 32 === rank) {
      h.route = detour(s, w, h, goal);
      h.stuck = 0;
    }
    const dest = h.route[0] ?? goal;
    const speed =
      (o.mode === 'regroup' || distance(p, goal) > 140 || a.held.run ? 16 : 9) *
      (inKeep(s) && s.utility.stridingTicks ? 1.5 : 1);
    const moved = advanceMember(s, w, h, dest, speed, armed);
    if (!moved || distance(h.position, dest) >= distance(p, dest) - 2) h.stuck++;
    else h.stuck = 0;
    if (h.stuck >= 4) h.message = 'Path blocked';
    else if (h.message === 'Path blocked') h.message = '';
  }
}
