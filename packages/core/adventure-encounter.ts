import { z } from 'zod';
import {
  createAdventureWorld,
  createAdventure,
  issueAdventure,
  stepAdventure,
  idleAdventureInput,
  adventureCommand,
  adventureDescriptor,
  adventureLineClear,
  OBSERVER,
  type AdventureState,
} from './adventure-exploration';
import {
  adventureParticipantSchema,
  validateAdventureParticipant,
  type AdventureParticipant,
  REVIEW_AVATAR_SHA,
} from './adventure-participant-state';
import { randomInt } from './random';
import { freezeData } from './immutable-data';
import { overlayFingerprint, sameJSONForm } from './overlay-fingerprint';
import type { decodeAdventureAvatar, decodeGoblinHelp } from '../import-tools/adventure-personal';

export const PERSONAL_CONTRACT = 'TUTOR-guard-v2';
export const QUALIFIED_PERSONAL_CONTRACT = 'TUTOR-guard-v3';
export const GOBLIN_AVATAR_SHA = 'bf125f5b25d3e1dedef2086712e47af0d56a4aae78825f9805e3868249b0ef29';
export const GOBLIN_HELP_SHA = '9757f81a666a222bd4e20c85e78c0fdb229859f9a15bcc25936f4e4e57885077';
// HD review cadence/range. Neither is certified retail animation/readiness timing.
export const PERSONAL_RECOVERY = 60; // 3 seconds at the existing 20 Hz clock
export const PERSONAL_REACH = 100;
type Personal = {
  character: ReturnType<typeof decodeAdventureAvatar>;
  enemy: ReturnType<typeof decodeAdventureAvatar>;
  help: ReturnType<typeof decodeGoblinHelp>;
};
export function createPersonalWorld(
  input: Parameters<typeof createAdventureWorld>[0] & { personal?: Personal },
) {
  const entrance = createAdventureWorld(input),
    p = input.personal,
    pack = input.pack;
  // Six original floor sectors under the room's beams: floor 0 / ceiling 112.
  // v1 retains its conservative seven-sector observer contract unchanged.
  for (const id of [68, 69, 70, 71, 72, 73]) {
    const sector = entrance.wad.sectors[id]!;
    if (sector.floor !== 0 || sector.ceiling !== 112 || sector.special !== 0)
      throw Error('Unqualified guard-room beam clearance');
  }
  const { fingerprint: _entranceFingerprint, ...geometry } = entrance;
  const space = {
    ...geometry,
    qualifiedSectors: [...entrance.qualifiedSectors, 68, 69, 70, 71, 72, 73],
  };
  const exploration = freezeData({
    ...space,
    fingerprint: overlayFingerprint(JSON.parse(JSON.stringify(space))),
  });
  if (
    !p ||
    pack.resources['SCENES/ID1028.AVA']?.sha256 !== REVIEW_AVATAR_SHA ||
    pack.resources['SCENES/ID124.AVA']?.sha256 !== GOBLIN_AVATAR_SHA ||
    pack.resources['RULES.TXT']?.sha256 !== GOBLIN_HELP_SHA ||
    p.character.weapon !== 9 ||
    p.character.armorType !== 10 ||
    p.character.armorClass !== 0 ||
    p.character.damage.some(d => d.count !== 0 || d.sides !== 0 || d.bonus !== 0) ||
    p.enemy.type !== 124 ||
    p.enemy.thac0 !== 19 ||
    p.enemy.armorType !== 12 ||
    p.enemy.identity.hitPoints !== 0 ||
    !sameJSONForm(p.enemy.hitDice, { count: 1, sides: 6, bonus: 0 }) ||
    p.help.armorClass !== 6 ||
    p.help.thac0 !== 19 ||
    p.help.attacks !== 1
  )
    throw Error('Unqualified original personal encounter inputs');
  const thing = exploration.wad.things[0]!;
  if (thing.type !== 124 || thing.x !== -480 || thing.y !== 48)
    throw Error('Original guard identity changed');
  const data = {
    exploration,
    guard: {
      id: 'TUTOR/THINGS/0',
      x: thing.x,
      y: thing.y,
      radius: 12,
      armorClass: 20 - p.help.armorClass,
      attack: 20 - p.help.thac0,
      damage: p.help.damage,
      hpDice: p.enemy.hitDice,
    },
    // Independently transcribed scalar weapon facts, qualified modified-source evidence.
    weapon: { id: 9, name: 'Footman’s mace', count: 1, sides: 6, bonus: 1 },
    source: [REVIEW_AVATAR_SHA, GOBLIN_AVATAR_SHA, GOBLIN_HELP_SHA],
  };
  return freezeData({ ...data, fingerprint: overlayFingerprint(data) });
}
export type PersonalWorld = ReturnType<typeof createPersonalWorld>;
const hash = z.string().regex(/^[a-f0-9]{64}$/);
export const personalDescriptor = z.strictObject({
  version: z.union([z.literal(2), z.literal(3)]),
  contract: z.enum([PERSONAL_CONTRACT, QUALIFIED_PERSONAL_CONTRACT]),
  world: hash,
  exploration: adventureDescriptor,
  participant: adventureParticipantSchema,
  hpStart: z.enum(['campaign-current', 'review-maximum']),
  seed: z.number().int().min(0).max(0xffffffff),
  returnAuthority: z.literal('none'),
}).superRefine((d, ctx) => {
  const qualified = d.participant.version === 3;
  if (d.participant.avatarHash !== REVIEW_AVATAR_SHA ||
      (d.participant.version === 3 && d.participant.companions))
    ctx.addIssue({ code: 'custom', message: 'The isolated encounter requires its original solo participant.' });
  if (d.version !== (qualified ? 3 : 2) || d.contract !== (qualified ? QUALIFIED_PERSONAL_CONTRACT : PERSONAL_CONTRACT))
    ctx.addIssue({ code: 'custom', message: 'Personal contract and participant version disagree' });
});
export const personalCommand = z.union([
  adventureCommand,
  z.strictObject({ kind: z.literal('attack') }),
  z.strictObject({ kind: z.literal('defend') }),
  z.strictObject({ kind: z.literal('retreat') }),
]);
export type PersonalCommand = z.infer<typeof personalCommand>;
type Reason = 'guard-defeated' | 'incapacitated' | 'retreated' | 'returned' | 'review-limit';
export interface PersonalState {
  descriptor: z.infer<typeof personalDescriptor>;
  exploration: AdventureState;
  rng: number;
  hp: number;
  guardHP: number;
  guardMaximumHP: number;
  engaged: boolean;
  defending: boolean;
  nextAttack: number;
  nextGuardAttack: number;
  guardAction: 'stand' | 'attack' | 'expire' | 'dead';
  guardActionTick: number;
  lastPlayerAttack: number;
  phase: 'exploring' | 'ended';
  reason?: Reason;
  feedback: string;
  inputs: { tick: number; command: PersonalCommand }[];
  events: {
    tick: number;
    actor: 'character' | 'guard';
    roll: number;
    hit: boolean;
    damage: number;
  }[];
}
export function createPersonalEncounter(
  world: PersonalWorld,
  snapshot: AdventureParticipant,
  hpStart: 'campaign-current' | 'review-maximum',
  input?: unknown,
): PersonalState {
  const participant = validateAdventureParticipant(snapshot),
    exploration = createAdventure(world.exploration),
    descriptor = personalDescriptor.parse(
      input ?? {
        version: participant.version === 3 ? 3 : 2,
        contract: participant.version === 3 ? QUALIFIED_PERSONAL_CONTRACT : PERSONAL_CONTRACT,
        world: world.fingerprint,
        exploration: exploration.descriptor,
        participant,
        hpStart,
        seed: (parseInt(participant.fingerprint.slice(0, 8), 16) ^ 0x52554944) >>> 0,
        returnAuthority: 'none',
      },
    );
  if (
    descriptor.world !== world.fingerprint ||
    !sameJSONForm(descriptor.participant, participant) ||
    descriptor.hpStart !== hpStart ||
    !sameJSONForm(descriptor.exploration, exploration.descriptor)
  )
    throw Error('Personal replay belongs to different geometry or participant snapshot');
  const hp = hpStart === 'campaign-current' ? participant.currentHP : participant.maximumHP;
  if (hp === null || hp <= 0)
    throw Error(
      'Campaign current HP is unknown or incapacitated. A fresh review requires explicit maximum-HP selection.',
    );
  const rng = { rng: descriptor.seed },
    guardHP = randomInt(rng, 1, world.guard.hpDice.sides);
  return {
    descriptor,
    exploration,
    rng: rng.rng,
    hp,
    guardHP,
    guardMaximumHP: guardHP,
    engaged: false,
    defending: true,
    nextAttack: 0,
    nextGuardAttack: 0,
    guardAction: 'stand',
    guardActionTick: 0,
    lastPlayerAttack: -1,
    phase: 'exploring',
    feedback: 'Follow the original corridor. Personal combat is enabled only for the first guard.',
    inputs: [],
    events: [],
  };
}
const clone = (s: PersonalState): PersonalState => ({
  ...s,
  inputs: [...s.inputs],
  events: [...s.events],
});
function finish(s: PersonalState, reason: Reason) {
  s.phase = 'ended';
  s.reason = reason;
  s.exploration = {
    ...s.exploration,
    held: idleAdventureInput(),
    phase: 'ended',
    reason: 'returned',
  };
  s.feedback =
    reason === 'guard-defeated'
      ? 'Guard defeated in this review. No XP, treasure or campaign changes are applied.'
      : reason === 'incapacitated'
        ? 'Incapacitated in this review. The campaign character is unchanged.'
        : reason === 'retreated'
          ? 'Encounter review ended by retreat. No campaign or dungeon relocation is applied.'
          : 'Encounter review finished.';
}
export function personalCanStrike(s: PersonalState, w: PersonalWorld, face = true) {
  const p = s.exploration.position,
    dx = w.guard.x - p.x,
    dy = w.guard.y - p.y,
    length = Math.hypot(dx, dy),
    yaw = (p.yaw * Math.PI) / 1800;
  return (
    s.engaged &&
    s.guardHP > 0 &&
    length <= PERSONAL_REACH &&
    (!face || length === 0 || (Math.cos(yaw) * dx + Math.sin(yaw) * dy) / length >= 0.5) &&
    adventureLineClear(w.exploration, s.exploration, p, w.guard)
  );
}
function strike(s: PersonalState, w: PersonalWorld, actor: 'character' | 'guard') {
  const hero = s.descriptor.participant,
    roll = randomInt(s, 1, 20),
    attack = actor === 'character' ? hero.attack : w.guard.attack,
    ac = actor === 'character' ? w.guard.armorClass : hero.armorClass + (s.defending ? 4 : 0),
    hit = roll === 20 || (roll !== 1 && roll + attack >= ac);
  const damage = hit
    ? Math.max(
        1,
        randomInt(s, 1, 6) +
          (actor === 'character'
            ? w.weapon.bonus + hero.strengthDamage + hero.equipmentDamage
            : w.guard.damage.bonus),
      )
    : 0;
  const tick = s.exploration.tick;
  s.events.push({ tick, actor, roll, hit, damage });
  if (s.events.length > 256) s.events.shift();
  if (actor === 'character') {
    s.guardHP = Math.max(0, s.guardHP - damage);
    s.lastPlayerAttack = tick;
    s.nextAttack = tick + PERSONAL_RECOVERY;
    s.defending = false;
    if (!s.guardHP) {
      s.guardAction = 'expire';
      s.guardActionTick = tick;
      finish(s, 'guard-defeated');
    }
  } else {
    s.hp = Math.max(0, s.hp - damage);
    s.nextGuardAttack = tick + PERSONAL_RECOVERY;
    s.guardAction = 'attack';
    s.guardActionTick = tick;
    if (!s.hp) finish(s, 'incapacitated');
  }
  if (s.phase !== 'ended')
    s.feedback = `${actor === 'character' ? hero.name : 'Goblin guard'}: d20 ${roll}${hit ? `, ${damage} damage` : ', miss'}.`;
}
export function issuePersonal(s: PersonalState, w: PersonalWorld, input: unknown) {
  const parsed = personalCommand.safeParse(input),
    reject = (reason: string) => ({ state: s, result: { ok: false as const, reason } });
  if (!parsed.success)
    return reject(
      'Unsupported personal command; spells, items and campaign returns are unavailable.',
    );
  if (s.phase !== 'exploring') return reject('Encounter review is finished. Restart or return.');
  if (s.inputs.length >= 2048) return reject('Personal command budget reached.');
  const c = parsed.data,
    n = clone(s);
  if (c.kind === 'attack') {
    if (!personalCanStrike(s, w))
      return reject('Approach and face the guard with a clear path (100 map units).');
    if (s.exploration.tick < s.nextAttack) return reject('Your basic attack is recovering.');
    strike(n, w, 'character');
  } else if (c.kind === 'defend') {
    n.defending = true;
    n.feedback = 'Defending: +4 review AC; no automatic attacks.';
  } else if (c.kind === 'retreat' || c.kind === 'finish')
    finish(n, c.kind === 'retreat' ? 'retreated' : 'returned');
  else {
    const issued = issueAdventure(s.exploration, w.exploration, c);
    if (!issued.result.ok) return reject(issued.result.reason);
    n.exploration = issued.state;
  }
  n.inputs.push({ tick: s.exploration.tick, command: c });
  return { state: n, result: { ok: true as const } };
}
export function stepPersonal(prior: PersonalState, w: PersonalWorld) {
  if (prior.phase === 'ended') return prior;
  const s = clone(prior),
    before = prior.exploration,
    next = stepAdventure(before, w.exploration);
  s.exploration = next;
  if (next.reason === 'combat-inputs-unqualified') {
    s.engaged = true;
    s.exploration = { ...next, phase: 'exploring', reason: undefined };
    s.feedback =
      'First guard encounter. Approach and face him, then attack, defend or retreat.';
  } else if (next.phase === 'ended') {
    finish(s, 'review-limit');
    return s;
  }
  if (
    s.guardHP > 0 &&
    Math.hypot(next.position.x - w.guard.x, next.position.y - w.guard.y) <
      OBSERVER.radius + w.guard.radius
  )
    s.exploration = { ...s.exploration, position: before.position };
  if (s.guardHP > 0 && personalCanStrike(s, w, false) && s.exploration.tick >= s.nextGuardAttack)
    strike(s, w, 'guard');
  if (s.guardAction === 'attack' && s.exploration.tick - s.guardActionTick >= 13)
    s.guardAction = 'stand';
  return s;
}
export const personalReplay = z.strictObject({
  version: z.union([z.literal(2), z.literal(3)]),
  descriptor: personalDescriptor,
  tick: z.number().int().min(0).max(12000),
  inputs: z
    .array(
      z.strictObject({
        tick: z.number().int().min(0).max(12000),
        command: personalCommand,
      }),
    )
    .max(2048),
}).superRefine((r, ctx) => {
  if (r.version !== r.descriptor.version)
    ctx.addIssue({ code: 'custom', message: 'Personal replay envelope and descriptor version disagree' });
});
export const exportPersonal = (s: PersonalState) =>
  structuredClone({
    version: s.descriptor.version,
    descriptor: s.descriptor,
    tick: s.exploration.tick,
    inputs: s.inputs,
  });
export function replayPersonal(
  input: unknown,
  w: PersonalWorld,
  participant: AdventureParticipant,
) {
  const r = personalReplay.parse(input);
  let s = createPersonalEncounter(w, participant, r.descriptor.hpStart, r.descriptor);
  for (const e of r.inputs) {
    if (e.tick < s.exploration.tick || e.tick > r.tick) throw Error('Invalid personal chronology');
    while (s.exploration.tick < e.tick) {
      const next = stepPersonal(s, w);
      if (next === s) throw Error('Input follows completed encounter');
      s = next;
    }
    const issued = issuePersonal(s, w, e.command);
    if (!issued.result.ok) throw Error(issued.result.reason);
    s = issued.state;
  }
  while (s.exploration.tick < r.tick) {
    const next = stepPersonal(s, w);
    if (next === s) throw Error('Replay exceeds completed encounter');
    s = next;
  }
  return s;
}
export function personalResult(s: PersonalState) {
  if (s.phase !== 'ended') return;
  return {
    version: s.descriptor.version,
    contract: s.descriptor.contract,
    world: s.descriptor.world,
    participant: s.descriptor.participant.fingerprint,
    tick: s.exploration.tick,
    reason: s.reason!,
    position: { ...s.exploration.position },
    rng: s.rng,
    character: {
      id: s.descriptor.participant.id,
      hp: s.hp,
      initialHP:
        s.descriptor.hpStart === 'campaign-current'
          ? s.descriptor.participant.currentHP
          : s.descriptor.participant.maximumHP,
    },
    guard: { id: 'TUTOR/THINGS/0', hp: s.guardHP, initialHP: s.guardMaximumHP },
    returnAuthority: 'none' as const,
    campaignEffects: [],
    replayDigest: overlayFingerprint(exportPersonal(s)),
  };
}
export function validatePersonalResult(
  input: unknown,
  replay: unknown,
  w: PersonalWorld,
  participant: AdventureParticipant,
) {
  const expected = personalResult(replayPersonal(replay, w, participant));
  if (!expected || !sameJSONForm(input, expected))
    throw Error('Personal result does not match its source-bound replay');
  return expected;
}
