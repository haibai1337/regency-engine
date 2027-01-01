import type { AdventureWorld, AdventureState } from './adventure-exploration';
import type { DungeonState } from './adventure-dungeon';
import type { PartyMember } from './adventure-party';
import { opponents } from './adventure-malentor';
import { hasBlood15 } from './blood-abilities15';
import { randomInt } from './random';

type State = AdventureState<unknown> | DungeonState;
type Point = { x: number; y: number };
export type FoeMagic15 = {
  blindUntil?: number;
  stunnedUntil?: number;
  confusedUntil?: number;
  petrified?: boolean;
  hitUntil?: number;
  hue?: number;
  spellReady?: number;
};
export type MagicEnemy15 = {
  thing: number;
  pos: Point;
  actor: DungeonState['guards'][number] | NonNullable<AdventureState['tower']>['foes'][number];
  ac: number;
};
export const undead15 = (type: number) => [125, 128, 135, 136, 140, 566, 567].includes(type);
export const evil15 = (type: number) => undead15(type) || [130, 132, 134, 137].includes(type);
export const monsterResistance = (type: number) =>
  (({ 130: 95, 134: 25, 137: 15 }) as Record<number, number>)[type] ?? 0;
export const blindPenalty15 = (g: FoeMagic15, tick: number) => ((g.blindUntil ?? 0) > tick ? 4 : 0);
export const disabledFoe15 = (g: FoeMagic15, tick: number) =>
  Math.max(g.confusedUntil ?? 0, g.stunnedUntil ?? 0) > tick;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const fire = [
  'fireball',
  'improved fireball',
  'delayed blast fireball',
  'meteor swarm',
  'fire storm',
  'flame strike',
  'scorching ray',
];
const negated = [
  'blindness',
  'confusion',
  'stone undead',
  'flesh to stone',
  'death spell',
  'disintegrate',
];
const noSave = [
  'holy water',
  'magic missile',
  'turn undead',
  'shocking grasp',
  'ice storm',
  'fire storm',
  'scorching ray',
  'spiritual hammer',
  'holy word',
  'power word stun',
  'power word blind',
  'power word kill',
];

function range(name: string, level: number) {
  switch (name) {
    case 'shocking grasp':
      return 100;
    case 'turn undead':
      return 150;
    case 'holy word':
      return 450;
    case 'blindness':
      return 1050;
    case 'fireball':
    case 'disintegrate':
    case 'stone undead':
    case 'confusion':
      return 750;
    case 'ice storm':
      return 150 * level;
    case 'power word stun':
    case 'power word blind':
    case 'power word kill':
      return 750 * level;
    case 'spiritual hammer':
    case 'flame strike':
      return 500;
    case 'fire storm':
      return 1000;
    case 'cone of cold':
    case 'death spell':
    case 'flesh to stone':
      return 1500 * level;
    case 'chain lightning':
      return 3000 * level;
    default:
      return 1500;
  }
}
const radius: Record<string, number> = {
  fireball: 150,
  'improved fireball': 225,
  'delayed blast fireball': 225,
  'fire storm': 250,
  'power word blind': 150,
  confusion: 150,
  'stone undead': 150,
  sunburst: 180,
};
// All paths use the same live collision and actor list as a weapon strike.
// Resolve secondary hits in stable distance / placement order, once per actor.
export function hostileMagic15(
  s: State,
  w: AdventureWorld,
  h: PartyMember,
  name: string,
  id: number,
  level: number,
  dc: number,
  target: number,
  foes: MagicEnemy15[],
  visible: (from: Point, to: Point) => boolean,
  hit: (g: MagicEnemy15, amount: number) => void,
  attack: number,
) {
  const origin = h.position;
  const typeOf = (g: MagicEnemy15) => w.wad.things[g.thing]!.type;
  const ordered = (p: Point, list: MagicEnemy15[]) =>
    list.slice().sort((a, b) => distance(p, a.pos) - distance(p, b.pos) || a.thing - b.thing);
  const reach = id ? (id === 24 ? 150 : id === 123 ? 1500 : 900) : range(name, level);
  const primary = foes.find((g) => g.thing === target);
  const eligible = (g: MagicEnemy15) => distance(origin, g.pos) <= reach && visible(origin, g.pos);
  let targets: MagicEnemy15[];
  if (name === 'holy word') {
    targets = ordered(
      origin,
      foes.filter((g) => evil15(typeOf(g)) && eligible(g)),
    );
    if (!targets.length) return 'No evil creatures within 450 units in sight.';
  } else {
    if (!primary || !eligible(primary)) return 'Choose a visible foe within ' + reach + ' units.';
    if (['turn undead', 'stone undead', 'holy water'].includes(name) && !undead15(typeOf(primary)))
      return 'Choose an undead target.';
    if (name === 'power word kill' && primary.actor.hp > 60)
      return 'Power Word Kill requires 60 HP or less.';
    if (name === 'power word blind' && primary.actor.hp > 100)
      return 'Power Word Blind requires 100 HP or less.';
    if (name === 'confusion' && undead15(typeOf(primary)))
      return 'The undead are immune to confusion.';
    targets = [primary];
    if (name === 'chain lightning') {
      while (targets.length < level) {
        const p = targets.at(-1)!.pos;
        const next = ordered(
          p,
          foes.filter(
            (g) => !targets.includes(g) && distance(p, g.pos) <= 450 && visible(p, g.pos),
          ),
        )[0];
        if (!next) break;
        targets.push(next);
      }
    } else if (radius[name]) {
      targets.push(
        ...ordered(
          primary.pos,
          foes.filter(
            (g) =>
              g !== primary &&
              (name !== 'stone undead' || undead15(typeOf(g))) &&
              distance(primary.pos, g.pos) <= radius[name]! &&
              visible(primary.pos, g.pos),
          ),
        ),
      );
    } else if (name === 'meteor swarm' || name === 'cone of cold') {
      const length = distance(origin, primary.pos) || 1;
      const dx = (primary.pos.x - origin.x) / length,
        dy = (primary.pos.y - origin.y) / length;
      targets.push(
        ...ordered(
          origin,
          foes.filter((g) => {
            const x = g.pos.x - origin.x,
              y = g.pos.y - origin.y,
              d = x * dx + y * dy;
            return (
              g !== primary &&
              d > 0 &&
              d <= length + 20 &&
              Math.abs(x * dy - y * dx) <= (name === 'meteor swarm' ? 72 : d * 0.45) &&
              eligible(g)
            );
          }),
        ),
      );
    }
  }
  const dice = (count: number, sides: number) => {
    let n = 0;
    for (let i = 0; i < count; i++) n += randomInt(s, 1, sides);
    return n;
  };
  let total = 0,
    saves = 0,
    blocked = 0,
    affected = 0,
    budget = 100;
  const penetration = !id && h.sheet.values.feats.some((f) => f.id === 'spellPenetration') ? 10 : 0;
  for (const [i, g] of targets.entries()) {
    const type = typeOf(g),
      a = g.actor;
    if (name === 'power word blind') {
      if (a.hp > budget) continue;
      budget -= a.hp;
    }
    const blood = s.team?.members[0]?.sheet.campaign?.opposition?.find(
      (f) => f.type === type,
    )?.abilities;
    const resist = Math.max(monsterResistance(type), blood?.includes(225) ? 50 : 0) - penetration;
    if (
      (fire.includes(name) && type === 132) ||
      (name === 'confusion' && undead15(type)) ||
      (name !== 'holy water' && resist > 0 && randomInt(s, 1, 100) <= resist)
    ) {
      blocked++;
      continue;
    }
    if (name === 'shocking grasp') {
      const face = dice(1, 20);
      if (face === 1 || (face !== 20 && face + attack < g.ac)) {
        s.feedback = 'Shocking Grasp missed.';
        return;
      }
    }
    let saved = false;
    if (!noSave.includes(name)) {
      const face = dice(1, 20);
      saved =
        face === 20 ||
        (face !== 1 &&
          face + Math.floor((opponents[type]?.attack ?? 1) / 2) + (blood?.includes(223) ? 2 : 0) >=
            dc);
      if (saved) {
        saves++;
        if (negated.includes(name)) continue;
      }
    }
    let amount = 0;
    switch (name) {
      case 'blindness':
      case 'power word blind':
        a.blindUntil = s.tick + 2000;
        break;
      case 'power word stun':
        a.stunnedUntil = s.tick + 20 * randomInt(s, 40, 160);
        a.action = 'stand';
        break;
      case 'confusion':
        a.confusedUntil = s.tick + 400 * level;
        a.action = 'stand';
        break;
      case 'stone undead':
      case 'flesh to stone':
        a.petrified = true;
        amount = a.hp;
        break;
      case 'power word kill':
      case 'death spell':
      case 'disintegrate':
        amount = a.hp;
        break;
      case 'magic missile': {
        const missiles = Math.min(5, Math.ceil(level / 2));
        amount = dice(missiles, 4) + missiles;
        break;
      }
      case 'shocking grasp':
        amount = dice(1, 8) + level;
        break;
      case "morelf's poison arrow":
        amount = dice(2, 4) + dice(Math.max(0, level - 2), 4);
        break;
      case 'fireball':
        amount = dice(id === 50 ? 2 : id === 91 ? 6 : Math.min(10, level), 6);
        break;
      case 'lightning bolt':
        amount = id === 123 ? dice(12, 8) : dice(id === 94 ? 6 : Math.min(10, level), 6);
        break;
      case 'cone of cold':
        amount = id === 92 ? dice(6, 6) : dice(level, 4) + level * 2;
        break;
      case 'chain lightning':
        amount = dice(level - i, 6);
        break;
      case 'ice storm':
        amount = dice(3, 10);
        break;
      case 'meteor swarm':
        amount = dice(10, 4);
        break;
      case 'flame strike':
        amount = dice(6, 8);
        break;
      case 'fire storm':
        amount = dice(level, 8);
        break;
      case 'holy water':
        amount = [128, 140].includes(type) ? dice(2, 4) : dice(1, 6);
        break;
      case 'turn undead':
        amount = dice(level, 4);
        break;
      case 'spiritual hammer':
        amount = dice(1, 6) + Math.floor(level / 2);
        break;
      case 'holy word':
        amount = undead15(type) || a.hp <= level ? a.hp : dice(5, 8);
        break;
      case 'scorching ray':
        amount = dice(4 * Math.min(3, 1 + Math.floor(Math.max(0, level - 3) / 4)), 6);
        break;
      case 'improved fireball':
      case 'delayed blast fireball':
      case 'sunburst':
        amount = dice(level, 6);
        break;
      default:
        throw Error('Unknown hostile magic: ' + name);
    }
    if (saved) amount = Math.floor(amount / 2);
    if (amount) {
      a.hitUntil = s.tick + 6;
      a.hue = fire.includes(name)
        ? 0xff8653
        : ['cone of cold', 'ice storm'].includes(name)
          ? 0x74d9ff
          : 0xbdb0ff;
      total += Math.min(a.hp, amount);
      hit(g, amount);
    }
    affected++;
  }
  s.feedback =
    h.sheet.name +
    ' · ' +
    name +
    ' · ' +
    affected +
    ' affected · ' +
    total +
    ' damage' +
    (blocked ? ' · ' + blocked + ' immune/resisted' : '') +
    (saves ? ' · ' + saves + ' saved' : '');
}

export function wardStops15(h: PartyMember, rank: number) {
  return h.effects.some(
    (e) =>
      (rank <= 3 && e.name === 'minor globe of invulnerability') ||
      (rank <= 4 && e.name === 'globe of invulnerability'),
  );
}
export function spellSave15(h: PartyMember) {
  return (
    h.gear.saves +
    (h.effects.some((e) => e.name === 'spell immunity') ? 5 : 0) +
    (h.effects.some((e) => e.name === 'protection from evil') ? 2 : 0)
  );
}
export function magicResistance15(h: PartyMember) {
  return Math.min(100, h.gear.resistance + (hasBlood15(h.sheet.values.bloodline, 225) ? 50 : 0));
}
