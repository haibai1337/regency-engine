import { disabledFoe15, blindPenalty15 } from './adventure-magic15';
import {scale15,timeStopped15,slowFall15,hovering15,jumpFactor15,resolveOffense15,partyHasKey15,protection15,heroAttack, heroArmor, resistsFire,type AdventureParty, createParty,copyParty,activeHero,animate,issueParty,capture,advanceParty,continueParty,hurt,weaponDamage,partyResult} from './adventure-party';
import { z } from 'zod';
import { createPersonalWorld, PERSONAL_RECOVERY, PERSONAL_REACH } from './adventure-encounter';
import {
  createAdventure,
  issueAdventure,
  stepAdventure,
  expeditionCommand, bodyHeight, jumpSpeed, stepGravity,
  adventureTarget,
  adventureLineClear,
  idleAdventureInput,
  type AdventureWorld,
  type AdventureState,
  type AdventureMotion,
} from './adventure-exploration';
import {
  qualifiedAdventureParticipantSchema,
  validateAdventureParticipant,
  type AdmissionHPPolicy,
} from './adventure-participant-state';
import { sectorRings } from '../import-tools/battlefield';
import { overlayFingerprint, sameJSONForm } from './overlay-fingerprint';
import { freezeData } from './immutable-data';
import { randomInt } from './random';

export const DUNGEON_CONTRACT = 'TUTOR-dungeon-v1';
export const DUNGEON_TICKS = 72000; // one hour of active 20 Hz simulation, pauses cost nothing
export const DUNGEON_INPUTS = 8192;
/** Additive, explicit item-use policy; older accepted inputs retain their original effects. */
export const UTILITY_CONTRACT = 'TUTOR-utility-v1';
export const STRIDING_TICKS = 60 * 20;
export const ILLUMINATION_TICKS = 180 * 20;
const hash = z.string().regex(/^[a-f0-9]{64}$/);
export function createDungeonWorld(input: Parameters<typeof createPersonalWorld>[0]) {
  const personal = createPersonalWorld(input),
    { fingerprint: _old, ...base } = personal.exploration;
  // Linedef faces are the authority, including touching rings and original holes.
  // The three known BSP-area discrepancies never supply a replacement floor.
  const geometry = {
    ...base,
    qualifiedSectors: input.wad.sectors.map((s) => s.id),
    regions: input.wad.sectors.map((s) => ({
      sector: s.id,
      rings: sectorRings(input.wad, s.id, true),
    })),
  };
  const exploration = { ...geometry, fingerprint: overlayFingerprint(geometry) } as AdventureWorld;
  if (
    input.scene.questType !== 396 ||
    input.wad.things.filter((t) => t.type === 124).length !== 2 ||
    input.wad.things[4]?.x !== 4000 ||
    input.wad.things[7]?.type !== 396 ||
    input.wad.things[11]?.type !== 199
  )
    throw Error('Unqualified Ruidewash quest, key or opponents.');
  const data = {
    exploration,
    guard: personal.guard,
    weapon: personal.weapon,
    source: personal.source,
    doors: [
      { sector: 2, lines: [13, 14], open: 118, rate: 6 },
      { sector: 6, lines: [27, 31], open: 118, rate: 12 },
      { sector: 12, lines: [49, 324], open: 158, rate: 6 },
      { sector: 25, lines: [84], open: 118, rate: 6 },
    ],
  };
  return freezeData({ ...data, fingerprint: overlayFingerprint(data) });
}
export type DungeonWorld = ReturnType<typeof createDungeonWorld>;
export const dungeonDescriptor = z.strictObject({
  version: z.literal(1),
  contract: z.literal(DUNGEON_CONTRACT),
  world: hash,
  participant: qualifiedAdventureParticipantSchema,
  hpPolicy: z.enum(['recorded-current-v1', 'hd-first-admission-maximum-v1']),
  seed: z.number().int().min(0).max(0xffffffff),
  returnAuthority: z.literal('campaign-tutorial-v1'),
});
export const dungeonCommand = z.union([
  expeditionCommand,
  z.strictObject({
    kind: z.literal('vertical'),
    direction: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
  }),
  z.strictObject({ kind: z.literal('take'), thing: z.number().int().min(0).max(37) }),
  z.strictObject({ kind: z.literal('fly') }),
  z.strictObject({ kind: z.literal('missile') }),
  z.strictObject({ kind: z.literal('fire-ring') }),
  z.strictObject({ kind: z.literal('utility-item'), contract: z.literal(UTILITY_CONTRACT),
    item: z.enum(['striding-amulet', 'illumination-wand']) }),
]);
export type DungeonCommand = z.infer<typeof dungeonCommand>;
export interface DungeonState {
  team?: AdventureParty;
  descriptor: z.infer<typeof dungeonDescriptor>;
  exploration: AdventureState;
  tick: number;
  rng: number;
  hp: number;
  defending: boolean;
  nextAttack: number;
  guards: (import('./adventure-magic15').FoeMagic15 & {
    thing: number;
    hp: number;
    maximumHP: number;
    nextAttack: number;
    afraidUntil?: number;
    action: 'stand' | 'attack' | 'expire' | 'dead';
    actionTick: number;
  })[];
  doors: Record<number, { height: number; goal: number }>;
  taken: number[];
  potions: number;
  flightTicks: number;
  vertical: number;
  velocity: number;
  crouching: boolean;
  missiles: number;
  fireRing: boolean;
  utility: { amuletUses: number; stridingTicks: number; wandUses: number; lightTicks: number };
  objective: boolean;
  phase: 'exploring' | 'ended';
  reason?: 'recovered-regalia' | 'withdrawn' | 'incapacitated' | 'budget';
  feedback: string;
  inputs: { tick: number; command: DungeonCommand }[];
}
export function createDungeon(
  w: DungeonWorld,
  snapshot: z.infer<typeof qualifiedAdventureParticipantSchema>,
  hpPolicy: AdmissionHPPolicy,
  input?: unknown,
): DungeonState {
  const p = qualifiedAdventureParticipantSchema.parse(validateAdventureParticipant(snapshot));
  const descriptor = dungeonDescriptor.parse(
    input ?? {
      version: 1,
      contract: DUNGEON_CONTRACT,
      world: w.fingerprint,
      participant: p,
      hpPolicy,
      seed: (parseInt(p.fingerprint.slice(0, 8), 16) ^ 0x52554944) >>> 0,
      returnAuthority: 'campaign-tutorial-v1',
    },
  );
  if (
    descriptor.world !== w.fingerprint ||
    !sameJSONForm(descriptor.participant, p) ||
    descriptor.hpPolicy !== hpPolicy
  )
    throw Error('Dungeon replay has different geometry, participant or admission policy.');
  const hp=p.maximumHP;
  if ((hpPolicy==='hd-first-admission-maximum-v1') !== (p.currentHP===null) || (p.currentHP??0)<0)
    throw Error('Dungeon admission does not match the recorded HP source.');
  const rng = { rng: descriptor.seed };
  const guards = [0, 4].map((thing) => {
    const hp = randomInt(rng, 1, 6);
    return { thing, hp, maximumHP: hp, nextAttack: 0, action: 'stand' as const, actionTick: 0 };
  });
  const state:DungeonState={
    descriptor,
    exploration: createAdventure(w.exploration),
    tick: 0,
    rng: rng.rng,
    hp,
    guards,
    doors: Object.fromEntries(
      w.doors.map((d) => [
        d.sector,
        {
          height: w.exploration.wad.sectors[d.sector]!.ceiling,
          goal: w.exploration.wad.sectors[d.sector]!.ceiling,
        },
      ]),
    ),
    defending: true,
    nextAttack: 0,
    taken: [],
    potions: 0,
    flightTicks: 0,
    vertical: 0,
    velocity: 0,
    crouching: false,
    missiles: 0,
    fireRing: false,
    utility: { amuletUses: 0, stridingTicks: 0, wandUses: 0, lightTicks: 0 },
    objective: false,
    phase: 'exploring',
    inputs: [],
    feedback:
      'Recover the Regalia of Empire. Face a door or switch to use it. Click nearby objects to collect them.',
  };
  state.team=createParty(p,state,w.exploration);
  return state;
}
const clone = (s: DungeonState): DungeonState => ({
  ...s,
  exploration: { ...s.exploration, position: { ...s.exploration.position } },
  ...(s.team?{team:copyParty(s.team)}:{}),
  guards: s.guards.map((g) => ({ ...g })),
  doors: Object.fromEntries(Object.entries(s.doors).map(([k, v]) => [k, { ...v }])),
  taken: [...s.taken],
  inputs: [...s.inputs],
  utility: { ...s.utility },
});
export function dungeonMotion(s: DungeonState): AdventureMotion {
  return {
    ceilings: Object.fromEntries(Object.entries(s.doors).map(([k, v]) => [k, v.height])),
    height: bodyHeight(s.crouching)*scale15(s.team),
    scale:scale15(s.team),
    feet: s.exploration.position.floor,
    airborne: s.flightTicks > 0 || s.velocity !== 0,
    ticks: DUNGEON_TICKS,
    inputs: DUNGEON_INPUTS,
    speedMultiplier: s.team&&hovering15(activeHero(s))?(s.exploration.held.run?0.5:1):
      s.team&&s.velocity&&!s.utility.stridingTicks?jumpFactor15(activeHero(s)):
      s.team&&activeHero(s).effects.some(e=>e.name==='speed')?2:s.utility.stridingTicks>0||s.team&&activeHero(s).effects.some(e=>['striding','haste'].includes(e.name))?1.5:1,
  };
}
export const DUNGEON_ITEMS: Record<number, string> = {
  199: 'Silver Key',
  214: 'Potion of Flying',
  282: 'Amulet of Striding and Springing',
  325: 'Necklace of Missiles',
  347: 'Ring of Fire Resistance',
  378: 'Wand of Illumination',
  396: 'Regalia of Empire',
  561: 'Parchment',
};
const ITEM_DETAILS: Record<number, string> = {
  199: 'Opens the silver lock automatically when you use its door.',
  214: 'Fly for 120 active seconds. Hold jump to rise or crouch to descend.',
  282: 'One use: 60 active seconds of 50% faster movement and triple unobstructed jump range. Low ceilings still limit jumps.',
  325: 'Eight charges. Face a goblin with a clear path to fire a 2d6 blast.',
  347: 'Wear to prevent lava damage. Remove to end its protection.',
  378: 'Three uses. Each illuminates the dungeon for 180 active seconds.',
  396: 'Quest objective recovered. Choose Complete adventure to record success.',
  561: 'A recovered parchment, kept with this expedition.',
};
/** Inventory is a projection of proved local pickups, never a second ownership ledger. */
export function dungeonInventory(s: DungeonState, w: DungeonWorld) {
  return Object.entries(DUNGEON_ITEMS).flatMap(([native, name]) => {
    const nativeType = Number(native), quantity = (s.team?activeHero(s).items:s.taken).filter(id => w.exploration.wad.things[id]?.type === nativeType).length;
    if (!quantity) return [];
    const remaining = nativeType === 214 ? s.potions : nativeType === 325 ? s.missiles :
      nativeType === 282 ? s.utility.amuletUses : nativeType === 378 ? s.utility.wandUses : undefined;
    const activeTicks = nativeType === 282 ? s.utility.stridingTicks : nativeType === 378 ? s.utility.lightTicks :
      nativeType === 214 ? s.flightTicks : 0;
    const use: DungeonCommand | undefined = nativeType === 214 ? { kind: 'fly' } : nativeType === 325 ? { kind: 'missile' } :
      nativeType === 347 ? { kind: 'fire-ring' } : nativeType === 282 || nativeType === 378 ? {
        kind: 'utility-item', contract: UTILITY_CONTRACT, item: nativeType === 282 ? 'striding-amulet' : 'illumination-wand',
      } : undefined;
    return [{ nativeType, name, quantity, remaining, activeTicks, worn: nativeType === 347 && s.fireRing,
      description: ITEM_DETAILS[nativeType]!, use }];
  });
}
export function dungeonNearby(s: DungeonState, w: DungeonWorld) {
  const p = s.exploration.position,
    m = dungeonMotion(s);
  return w.exploration.wad.things.filter(
    (t) =>
      DUNGEON_ITEMS[t.type] &&
      !s.taken.includes(t.id) &&
      Math.hypot(t.x - p.x, t.y - p.y) <= 100 &&
      Math.abs(
        w.exploration.wad.sectors[
          w.exploration.regions!.find(
            (r) => r.rings.filter((ring) => pointInside(t, ring)).length % 2,
          )?.sector ?? 0
        ]!.floor - p.floor,
      ) <= 70 &&
      adventureLineClear(w.exploration, s.exploration, p, t, m),
  );
}
// Same odd/even membership as the shared collision path.
import { pointInRing as pointInside } from '../import-tools/battlefield';
export function dungeonTarget(s: DungeonState, w: DungeonWorld, reach = PERSONAL_REACH) {
  const p = s.exploration.position,
    yaw = (p.yaw * Math.PI) / 1800;
  return s.guards
    .filter((g) => g.hp > 0)
    .map((g) => ({ g, t: w.exploration.wad.things[g.thing]! }))
    .filter(({ t }) => {
      const dx = t.x - p.x,
        dy = t.y - p.y,
        d = Math.hypot(dx, dy);
      return (
        d <= reach &&
        (!d || (Math.cos(yaw) * dx + Math.sin(yaw) * dy) / d >= 0.5) &&
        Math.abs(w.exploration.wad.sectors[sectorFor(w, t)]!.floor - p.floor) < 70 &&
        adventureLineClear(w.exploration, s.exploration, p, t, dungeonMotion(s))
      );
    })
    .sort((a, b) => Math.hypot(a.t.x - p.x, a.t.y - p.y) - Math.hypot(b.t.x - p.x, b.t.y - p.y))[0]
    ?.g;
}
import { sectorAt } from './adventure-exploration';
const sectorFor = (w: DungeonWorld, p: { x: number; y: number }) => {
  const id = sectorAt(w.exploration, p);
  if (id === undefined) throw Error('Original thing lies outside sector boundaries.');
  return id;
};
function finish(s: DungeonState, reason: DungeonState['reason']) {
  s.phase = 'ended';
  s.reason = reason;
  s.vertical = 0;
  s.exploration = {
    ...s.exploration,
    phase: 'ended',
    reason: 'returned',
    held: idleAdventureInput(),
  };
  s.feedback =
    reason === 'recovered-regalia'
      ? 'Regalia recovered. Exit Adventure to save the completion and remaining HP.'
      : reason === 'incapacitated'
        ? 'Incapacitated. Return saves zero HP.'
        : 'Expedition ended. Remaining HP is retained on return.';
}
export function issueDungeon(s: DungeonState, w: DungeonWorld, input: unknown) {
  const parsed = dungeonCommand.safeParse(input),
    reject = (reason: string) => ({ state: s, result: { ok: false as const, reason } });
  if (!parsed.success) return reject('Unsupported tutorial command.');
  if (s.phase !== 'exploring') return reject('The expedition has ended. Exit Adventure to return.');
  if (s.inputs.length >= DUNGEON_INPUTS)
    return reject('Tutorial command budget reached; return from the saved visit.');
  const c = parsed.data,
    n = clone(s),
    tick = s.exploration.tick;
  if(timeStopped15(s.team)&&['attack','missile','take','fly','utility-item','fire-ring'].includes(c.kind))
    return reject('Time Stop · move or open a door.');
  if(c.kind==='blood'||c.kind==='travel'||c.kind==='control'||c.kind==='order'||c.kind==='give'||c.kind==='cast'||c.kind==='equip'||c.kind==='activate'||c.kind==='pack'){
    const error=issueParty(n,w.exploration,c);
    if(error)return reject(error);
  }
  else if (c.kind === 'finish' || c.kind === 'retreat')
    finish(n, c.kind === 'finish' && s.objective ? 'recovered-regalia' : 'withdrawn');
  else if (c.kind === 'take') {
    const t = dungeonNearby(s, w).find((t) => t.id === c.thing);
    if (!t) return reject('Move within reach of that object, at its height, with a clear path.');
    n.taken.push(t.id);
    if (t.type === 214) n.potions++;
    if (t.type === 325) n.missiles = 8;
    if (t.type === 282) n.utility.amuletUses = 1;
    if (t.type === 378) n.utility.wandUses = 3;
    if (t.type === 396) n.objective = true;
    n.feedback = `Collected ${DUNGEON_ITEMS[t.type]}.${t.type === 396 ? ' You can now finish from anywhere.' : [282, 378].includes(t.type) ? ' Open Inventory to use it.' : ''}`;
  } else if (c.kind === 'utility-item') {
    if (c.item === 'striding-amulet') {
      if (!s.taken.includes(12)) return reject('Collect the Amulet of Striding and Springing first.');
      if (s.utility.stridingTicks) return reject('The amulet is already active. Its timer cannot be refreshed.');
      if (!s.utility.amuletUses) return reject('The amulet has no uses remaining.');
      n.utility.amuletUses--;
      n.utility.stridingTicks = STRIDING_TICKS;
      n.feedback = 'Amulet active for 60 seconds: 50% faster movement and triple unobstructed jump range. One use consumed.';
    } else {
      if (!s.taken.includes(10)) return reject('Collect the Wand of Illumination first.');
      if (s.utility.lightTicks) return reject('Illumination is already active. Its timer cannot be refreshed.');
      if (!s.utility.wandUses) return reject('The wand has no uses remaining.');
      n.utility.wandUses--;
      n.utility.lightTicks = ILLUMINATION_TICKS;
      n.feedback = 'Wand of Illumination active for 180 seconds. One use consumed.';
    }
  } else if (c.kind === 'fly') {
    if (!s.potions) return reject('Collect a Potion of Flying first.');
    n.potions--;
    n.flightTicks = 2400;
    n.feedback =
      'Flying for 120 seconds of active time. Hold jump to rise or crouch to descend. Saving preserves the timer.';
  } else if (c.kind === 'fire-ring') {
    if (!activeHero(s).items.includes(5)) return reject('Collect the Ring of Fire Resistance first.');
    if(!s.fireRing&&activeHero(s).pack.filter(i=>i.slot==='ring').length>=2)return reject('Two rings already worn.');
    n.fireRing = !s.fireRing;
    n.feedback = n.fireRing ? 'Ring of Fire Resistance worn.' : 'Ring removed.';
  } else if (c.kind === 'vertical') n.vertical = c.direction;
  else if (c.kind === 'crouch') {
    if (
      !c.held &&
      w.exploration.wad.sectors[s.exploration.position.sector]!.ceiling -
        s.exploration.position.floor <
        70*scale15(s.team)
    )
      return reject('Move clear of the low tunnel before standing.');
    n.crouching = c.held;
  } else if (c.kind === 'jump') {
    if (s.flightTicks) n.vertical = 1;
    else if (
      s.exploration.position.floor ===
      w.exploration.wad.sectors[s.exploration.position.sector]!.floor
    )
      // 1.5x horizontal speed and 2x airtime give the retail-help 3x nominal range.
      n.velocity = jumpSpeed * (s.utility.stridingTicks > 0 || activeHero(s).effects.some(e=>e.name==='striding') ? 2 : 1);
    else return reject('Land before jumping again.');
  } else if (c.kind === 'defend') {
    n.defending = true;
    animate(activeHero(n),'D',tick,12);
    n.feedback = 'Defending: +4 AC.';
  } else if (c.kind === 'missile') {
    const g = dungeonTarget(s, w, 900);
    if (!g) return reject('Face a living goblin within reach with a clear line of sight.');
    if (tick < s.nextAttack) return reject('Your attack is recovering.');
    if (!s.missiles) return reject('Collect the Necklace of Missiles first. No charges remain.');
    const hero = activeHero(n);
    const error = resolveOffense15(n, w.exploration, hero, 'fireball', 50, 1, 13, g.thing);
    if (error) return reject(error);
    n.missiles--;
    n.nextAttack = hero.next = tick + PERSONAL_RECOVERY;
    n.defending = false;
    animate(hero, 'F', tick, 15);
  } else if (c.kind === 'attack') {
    const g = dungeonTarget(s, w, activeHero(s).gear.weapon===116?600:PERSONAL_REACH);
    if (!g) return reject('Face a living goblin within reach with a clear line of sight.');
    if (tick < s.nextAttack) return reject('Your attack is recovering.');
    const target = n.guards.find((a) => a.thing === g.thing)!,
      p = activeHero(s).sheet;
    const roll = randomInt(n, 1, 20),
      hit = roll === 20 || (roll !== 1 && roll + heroAttack(activeHero(n))+blindPenalty15(g,tick) >= w.guard.armorClass);
    const damage = hit ? weaponDamage(n,p) : 0;
    target.hp = Math.max(0, target.hp - damage);
    n.nextAttack = tick + PERSONAL_RECOVERY;
    n.defending = false;
    if (!target.hp) {
      activeHero(n).kills.push(target.thing);
      target.action = 'expire';
      target.actionTick = tick;
    }
    n.feedback = `Goblin ${g.thing === 0 ? 'at the entrance' : 'in the far hall'}: ${hit ? `${damage} damage${target.hp ? '' : ', defeated'}` : 'miss'}.`;
  } else if (c.kind === 'use') {
    const target = adventureTarget(w.exploration, s.exploration, dungeonMotion(s));
    const door = target && w.doors.find((d) => d.lines.includes(target.line));
    if (!door) return reject('Face a door or the wall switch within 100 map units.');
    if(timeStopped15(s.team)&&door.sector===25)return reject('Time Stop prevents using switches.');
    if (door.sector === 12 && !s.taken.includes(11) && !partyHasKey15(s.team,w.exploration,199))
      return reject('Locked: a Silver Key is required. Collect the key to the left.');
    const d = n.doors[door.sector]!;
    d.goal = door.open; // HD latched-open/no-crush policy for this tutorial
    n.feedback =
      door.sector === 25
        ? 'The wall switch opens the original tagged secret door.'
        : 'Opening the door.';
  } else {
    const issued = issueAdventure(s.exploration, w.exploration, c, DUNGEON_INPUTS);
    if (!issued.result.ok) return reject(issued.result.reason);
    n.exploration = issued.state;
  }
  capture(n,w.exploration);
  n.inputs.push({ tick, command: c });
  return { state: n, result: { ok: true as const } };
}
export function stepDungeon(prior: DungeonState, w: DungeonWorld) {
  if (prior.phase === 'ended') return prior;
  const s = clone(prior),
    tick = prior.exploration.tick + 1;
  s.tick = tick;
  if (tick >= DUNGEON_TICKS || s.inputs.length >= DUNGEON_INPUTS) {
    s.exploration.tick = tick;
    finish(s, 'budget');
    return s;
  }
  for (const d of w.doors) {
    const state = s.doors[d.sector]!;
    state.height +=
      Math.sign(state.goal - state.height) * Math.min(Math.abs(state.goal - state.height), d.rate);
  }
  const sector = w.exploration.wad.sectors[s.exploration.position.sector]!,
    top = (s.doors[sector.id]?.height ?? sector.ceiling) - bodyHeight(s.crouching)*scale15(s.team);
  let feet = s.exploration.position.floor;
  if (s.flightTicks) {
    s.flightTicks--;
    const fading=activeHero(s).effects.some(e=>e.name==='fly')&&s.flightTicks<200;
    feet = Math.max(sector.floor, Math.min(top, feet + (fading?Math.min(-1,4*s.vertical,-(feet-sector.floor)/(1+s.flightTicks)):s.vertical*4)));
    s.velocity = 0;
  } else {
    feet = hovering15(activeHero(s))?Math.min(top,sector.floor+6):stepGravity(s, feet, sector.floor, top,slowFall15(activeHero(s)));
  }
  s.exploration.position.floor = feet;
  const before = s.exploration.position;
  s.exploration = stepAdventure(s.exploration, w.exploration, dungeonMotion(s));
  // Living source actors block passage; defeat removes that obstruction.
  if (
    s.guards.some(
      (g) =>
        g.hp > 0 &&
        Math.hypot(
          s.exploration.position.x - w.exploration.wad.things[g.thing]!.x,
          s.exploration.position.y - w.exploration.wad.things[g.thing]!.y,
        ) < 24,
    )
  )
  {
    s.exploration.position = before;
    s.exploration.mapped = prior.exploration.mapped;
  }
  advanceParty(s,w.exploration,prior.exploration.position);
  for (const g of s.guards) {
    if(timeStopped15(s.team)){
      if(g.nextAttack)g.nextAttack++;
      g.actionTick++;
      continue;
    }
    if(disabledFoe15(g,tick))continue;
    if (g.action === 'expire' && tick - g.actionTick >= 20) g.action = 'dead';
    if (g.action === 'attack' && tick - g.actionTick >= 13) g.action = 'stand';
    if ((g.afraidUntil ?? 0) > tick) continue;
    const t = w.exploration.wad.things[g.thing]!,
      member=s.team!.members.filter(m=>m.hp&&Math.hypot(m.position.x-t.x,m.position.y-t.y)<=PERSONAL_REACH&&
        adventureLineClear(w.exploration,{...s.exploration,position:m.position},t,m.position,{...dungeonMotion(s),feet:m.position.floor}))
        .sort((a,b)=>Math.hypot(a.position.x-t.x,a.position.y-t.y)-Math.hypot(b.position.x-t.x,b.position.y-t.y))[0]??activeHero(s),
      p = member.position;
    if (
      g.hp > 0 &&
      tick >= g.nextAttack &&
      Math.hypot(t.x - p.x, t.y - p.y) <= PERSONAL_REACH &&
      Math.abs(w.exploration.wad.sectors[sectorFor(w, t)]!.floor - p.floor) < 70 &&
      adventureLineClear(w.exploration, {...s.exploration,position:p}, t, p, {...dungeonMotion(s),feet:p.floor})
    ) {
      const roll = randomInt(s, 1, 20),
        hit =
          roll === 20 ||
          (roll !== 1 &&
            roll + w.guard.attack - blindPenalty15(g,tick) - protection15(s.team,124) >= heroArmor(member,w.exploration) + (member.defending ? 4 : 0));
      const damage = hit&&!member.effects.some(e=>e.name==='invulnerable') ? randomInt(s, 1, 6) + 1 : 0;
      if(member===activeHero(s))s.hp = Math.max(0, s.hp - damage);
      else hurt(member,damage,tick);
      g.nextAttack = tick + PERSONAL_RECOVERY;
      g.action = 'attack';
      g.actionTick = tick;
      s.feedback = hit ? `Goblin hits for ${damage}.` : 'Goblin misses.';
    }
  }
  const ground = w.exploration.wad.sectors[s.exploration.position.sector]!;
  if (
    !s.flightTicks && !timeStopped15(s.team) && !hovering15(activeHero(s)) && ground.special === 62 &&
    s.exploration.position.floor <= ground.floor + 1 &&
    !resistsFire(activeHero(s)) &&
    tick % 20 === 0
  ) {
    s.hp = Math.max(0, s.hp - 1);
    s.feedback = 'Lava burns for 1 HP. Jump, fly or wear the recovered fire-resistance ring.';
  }
  if (s.utility.stridingTicks) s.utility.stridingTicks--;
  if (s.utility.lightTicks) s.utility.lightTicks--;
  capture(s,w.exploration);
  if (!s.hp && !continueParty(s,w.exploration)) finish(s, 'incapacitated');
  return s;
}
export const dungeonReplay = z.strictObject({
  version: z.literal(1),
  descriptor: dungeonDescriptor,
  tick: z.number().int().min(0).max(DUNGEON_TICKS),
  inputs: z
    .array(
      z.strictObject({ tick: z.number().int().min(0).max(DUNGEON_TICKS), command: dungeonCommand }),
    )
    .max(DUNGEON_INPUTS),
});
export const exportDungeon = (s: DungeonState) =>
  structuredClone({
    version: 1 as const,
    descriptor: s.descriptor,
    tick: s.exploration.tick,
    inputs: s.inputs,
  });
export function replayDungeon(
  input: unknown,
  w: DungeonWorld,
  p: z.infer<typeof qualifiedAdventureParticipantSchema>,
  policy: AdmissionHPPolicy,
) {
  const r = dungeonReplay.parse(input);
  let s = createDungeon(w, p, policy, r.descriptor);
  for (const e of r.inputs) {
    if (e.tick < s.exploration.tick || e.tick > r.tick) throw Error('Invalid dungeon chronology.');
    while (s.exploration.tick < e.tick) {
      const n = stepDungeon(s, w);
      if (n === s) throw Error('Input follows dungeon exit.');
      s = n;
    }
    const issued = issueDungeon(s, w, e.command);
    if (!issued.result.ok) throw Error(issued.result.reason);
    s = issued.state;
  }
  while (s.exploration.tick < r.tick) {
    const n = stepDungeon(s, w);
    if (n === s) throw Error('Replay follows dungeon exit.');
    s = n;
  }
  return s;
}
export function dungeonResult(s: DungeonState) {
  if (s.phase !== 'ended') return;
  return {
    version: 1 as const,
    contract: DUNGEON_CONTRACT,
    world: s.descriptor.world,
    participant: s.descriptor.participant.fingerprint,
    tick: s.exploration.tick,
    reason: s.reason!,
    hp: s.team!.members[0]!.hp,
    ...(s.team!.members.length>1?{party:partyResult(s.team!)}:{}),
    completed: s.reason === 'recovered-regalia' && s.objective,
    recoveredThings: [...s.taken],
    rng: s.rng,
    returnAuthority: 'campaign-tutorial-v1' as const,
    campaignEffects: [
      ...s.team!.members.map(m=>({ kind: 'remaining-hp' as const,hp:m.hp,...(s.team!.members.length>1?{id:m.sheet.id}:{}) })),
      {
        kind: 'tutorial-completion' as const,
        completed: s.reason === 'recovered-regalia' && s.objective,
      },
    ],
    replayDigest: overlayFingerprint(exportDungeon(s)),
  };
}
export function validateDungeonResult(
  input: unknown,
  replay: unknown,
  w: DungeonWorld,
  p: z.infer<typeof qualifiedAdventureParticipantSchema>,
  policy: AdmissionHPPolicy,
) {
  const expected = dungeonResult(replayDungeon(replay, w, p, policy));
  if (!expected || !sameJSONForm(input, expected))
    throw Error('Dungeon result does not match its replay.');
  return expected;
}
