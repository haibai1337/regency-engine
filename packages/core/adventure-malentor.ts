import { activeHero, weaponDamage, heroArmor, hurt, continueParty } from './adventure-party';
/** Shared normal-site campaign actions. Only journaled inputs cross the save boundary. */
import type { AdventureWorld, AdventureState } from './adventure-exploration';
import type { AdventureParticipant } from './adventure-participant-state';
import { PALACE_DOORS, PALACE_QUEST, CAVE, CAVE_BARS, TOWER_DOORS, TOWER_LIFTS } from '../import-tools/adventure';
import { randomInt } from './random';

// Native inventory types in normal expeditions. Ownership and
// locks always use individual WAD thing IDs, even for identical copies.
export const TOWER_ITEMS: Readonly<Record<number, string>> = {
  151: 'Bowl',
  152: 'Bucket',
  154: 'Candle',
  157: 'Cup',
  159: 'Flagon',
  160: 'Helmet',
  162: 'Plate',
  164: 'Potion of Fire Resistance',
  170: 'Sword',
  200: 'Tiny Key',
  202: 'Blue Key',
  208: 'Treasure Chest',
  211: 'Potion of Extra Healing',
  213: 'Potion of Healing',
  228: 'Gold Coins',
  229: 'Gold Coins',
  263: 'Gold Coins',
  264: 'Gold Coins',
  265: 'Gold Coins',
  286: 'Balm of Healing',
  287: 'Tome of Mystic Mages',
  290: 'Tome of Sorcerer Lore',
  293: 'Cloak of Protection',
  296: 'Tome of Mage Lords',
  319: 'Bone Key',
  322: 'Libram Ineffable Damnation',
  325: 'Necklace of Missiles',
  329: 'Oil of Sharpness',
  330: 'Oil of Sharpness',
  335: 'Potion of Stone Giant Strength',
  338: 'Potion of Cloud Giant Strength',
  340: 'Potion of Titan Strength',
  344: 'Potion of Invulnerability',
  345: 'Potion of Levitation',
  351: 'Ring of Protection',
  353: 'Ring of Protection',
  356: 'Ring of Resistance',
  359: 'Ring of Nightvision',
  362: 'Rod of Resurrection',
  363: 'Scroll of Armor Enhancement',
  368: 'Staff of Curing',
  377: 'Wand of Frost',
  393: 'Hammer of Thunder',
  405: 'Candle of Invocation',
};
export const PALACE_ITEMS: Readonly<Record<number, string>> = {
  ...Object.fromEntries([151,152,159,160,162,170,211,213,286,368].map(id=>[id,TOWER_ITEMS[id]!])),
  161: 'Knife',
  166: 'Spear',
  288: 'Book of Exalted Deeds',
  320: 'Stone Key',
  350: 'Ring of Protection',
  352: 'Ring of Protection',
  375: 'Wand of Fire',
  390: PALACE_QUEST.name,
};
export const expeditionItems = (w: AdventureWorld) => w.palace ? PALACE_ITEMS : TOWER_ITEMS;
// Original AVA values with descending AC/THAC0 converted to the HD convention.
// The Gorgon's full HP is explicitly recorded. Other actors roll their HD.
export const opponents: Record<number, { name: string; ac: number; attack: number; dice: number; sides?: number; bonus: number; damage: [number, number, number][] }> = {
  65: {name:'Chief', ac:16, attack:5, dice:5, sides:10, bonus:5, damage:[[2,4,2]]},
  83: {name:'Rogue', ac:20, attack:1, dice:3, sides:6, bonus:0, damage:[[1,6,0]]},
  117: {name:'Dwarf Guard', ac:20, attack:1, dice:1, sides:10, bonus:2, damage:[[1,8,2]]},
  15: {name:'Gargoyle', ac:15, attack:5, dice:4, bonus:4, damage:[[1,3,0],[1,6,0]]},
  121: {name:'Gnoll', ac:16, attack:3, dice:3, bonus:0, damage:[[1,4,1]]},
  130: {name:'The Gorgon', ac:30, attack:28, dice:0, bonus:170, damage:[[2,6,10],[2,6,10],[2,6,10]]},
  133: {name:'Ogre', ac:15, attack:5, dice:4, bonus:1, damage:[[1,10,6]]},
  138: {name:'Giant Spider', ac:16, attack:5, dice:4, bonus:4, damage:[[2,4,0]]},
  141: {name:'Ceiling Spider', ac:16, attack:5, dice:4, bonus:4, damage:[[1,8,0]]},
};
export const towerName = (type: number) => opponents[type]?.name;
type Player = { attack: number; armor: number; damage: number; hp: number };
export interface TowerState extends Player {
  defending: boolean;
  crouching: boolean;
  crouchHeld: boolean;
  velocity: number;
  foes: {
    thing: number;
    x: number;
    y: number;
    hp: number;
    max: number;
    next: number;
    hanging: boolean;
    target?:number;
    facing?: number;
    alternate?: boolean;
    action: 'stand' | 'move' | 'drop' | 'attack' | 'defend' | 'dead';
    since: number;
  }[];
  taken: number[];
  healing?: {maximum:number; used:number[]};
  next: number;
  doors: Record<number, { height: number; goal: number }>;
  floors: Record<number, number>;
  liftStart: number | null;
  caveEntryArmed: boolean;
}
type Visit = AdventureState<unknown>;
type Clear = (
  w: AdventureWorld,
  s: Visit,
  from: Visit['position'],
  to: { x: number; y: number },
) => boolean;
const roll = (s: { rng: number }, count: number, sides: number) => {
  let total = 0;
  for (let i = 0; i < count; i++) total += randomInt(s, 1, sides);
  return total;
};
export function startTower(
  w: AdventureWorld,
  s: Visit,
  p: AdventureParticipant,
  hp: number,
): TowerState {
  return {
    attack: p.attack,
    armor: p.armorClass,
    defending: false,
    crouching: false,
    crouchHeld: false,
    velocity: 0,
    damage: 1 + p.strengthDamage + p.equipmentDamage,
    hp,
    next: 0,
    taken: [],
    ...(w.palace || p.version===3 ? {healing:{maximum:p.maximumHP,used:[]}} : {}),
    liftStart: null,
    caveEntryArmed: false,
    floors: {},
    doors: Object.fromEntries(
      (w.palace ? PALACE_DOORS : TOWER_DOORS).map((id) => {
        const height = w.wad.sectors[id]!.ceiling;
        return [id, { height, goal: height }];
      }),
    ),
    foes: w.wad.things.filter(t => opponents[t.type]).map(({id:thing, type, flags, x, y}) => {
      if (flags !== 5 && flags !== 7)
        throw Error('Unqualified expedition actor.');
      const actor = opponents[type]!;
      const max = roll(s, actor.dice, actor.sides ?? 8) + actor.bonus;
      return { thing, x, y, ...(w.palace ? {facing: w.wad.things[thing]!.angle * Math.PI / 180} : {}), max, hp: max, next: 0, hanging: type === 141, action: 'stand', since: 0 };
    }),
  };
}
export function copyTower(t: TowerState): TowerState {
  return {
    ...t,
    taken: [...t.taken],
    ...(t.healing ? {healing:{maximum:t.healing.maximum,used:[...t.healing.used]}} : {}),
    floors: { ...t.floors },
    foes: t.foes.map((g) => ({ ...g })),
    doors: Object.fromEntries(Object.entries(t.doors).map(([k, v]) => [k, { ...v }])),
  };
}
function inReach(
  w: AdventureWorld,
  s: Visit,
  t: { x:number; y:number },
  reach: number,
  clear: Clear,
  facing = true,
) {
  const p = s.position,
    a = (p.yaw * Math.PI) / 1800;
  const dx = t.x - p.x,
    dy = t.y - p.y,
    d = Math.hypot(dx, dy);
  if (d > reach || (facing && d > 20 && dx * Math.cos(a) + dy * Math.sin(a) < d * 0.68))
    return false;
  return clear(w, s, p, t);
}
function hits(s: Visit, attack: number, ac: number) {
  const d20 = randomInt(s, 1, 20);
  return d20 === 20 || (d20 !== 1 && d20 + attack >= ac);
}
export const meleeTarget = (w: AdventureWorld, s: Visit, clear: Clear) =>
  s.tower?.foes.find((g) => g.hp && !g.hanging && g.action !== 'drop' && inReach(w, s, g, 100, clear));
export function towerInventory(w: AdventureWorld, tower: TowerState) {
  const counts = new Map<number, number>();
  for (const id of tower.taken) {
    if (tower.healing?.used.includes(id)) continue;
    const type = w.wad.things[id]!.type;
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  return Array.from(counts, ([nativeType, quantity]) => ({ nativeType, quantity, name: expeditionItems(w)[nativeType]! }));
}
// Use the retail descriptions' bounds. In particular extra healing caps at 21.
export function healAtPalace(w: AdventureWorld, s: Visit, type: 211 | 213 | 286) {
  const t = s.tower!, healing = t.healing;
  if (!healing || t.hp <= 0) return 'Cannot use healing here.';
  const id = (s.team?activeHero(s).items:t.taken).find(id => w.wad.things[id]!.type === type && !healing.used.includes(id));
  if (id === undefined) return 'No remaining doses.';
  const maximum=s.team?activeHero(s).sheet.maximumHP:healing.maximum;
  if (t.hp >= maximum) return 'Already at full health.';
  const amount = type === 286 ? roll(s,1,3) : type === 213 ? roll(s,2,4)+2 : roll(s,3,6)+3;
  const gained = Math.min(amount, maximum-t.hp);
  t.hp += gained;
  healing.used.push(id);
  s.feedback = PALACE_ITEMS[type] + ' restores ' + gained + ' HP.';
}
export function collectTowerItem(w: AdventureWorld, s: Visit, id: number) {
  s.tower!.taken.push(id);
  const name = expeditionItems(w)[w.wad.things[id]!.type]!;
  s.feedback = id === (w.palace ? PALACE_QUEST.thing : 44)
    ? name + ' recovered. Return alive to complete the expedition.'
    : name + ' collected.';
}
export function useTower(
  w: AdventureWorld,
  s: Visit,
  lineId: number | undefined,
  clear: Clear,
  attackOnly = false,
): string | undefined {
  const t = s.tower!;
  const foe = meleeTarget(w, s, clear);
  if (foe) {
    if (s.tick < t.next) return 'Your weapon is recovering.';
    const type = w.wad.things[foe.thing]!.type;
    const damage = hits(s, t.attack, opponents[type]!.ac)
      ? s.team?weaponDamage(s,activeHero(s).sheet):Math.max(1, randomInt(s, 1, 6) + t.damage)
      : 0;
    foe.hp = Math.max(0, foe.hp - damage);
    t.defending = false;
    t.next = s.tick + 20;
    if (!foe.hp) {
      foe.action = 'dead';
      foe.since = s.tick;
    } else if ((!damage || w.palace) && foe.action !== 'attack') {
      foe.action = 'defend';
      foe.since = s.tick;
    }
    s.feedback =
      towerName(type) +
      (damage ? ' takes ' + damage + ' damage.' : ' evades your strike.') +
      (foe.hp ? ' ' + foe.hp + '/' + foe.max + ' HP.' : ' Defeated.');
    return;
  }
  if (attackOnly) return 'Face a living opponent within reach.';
  // Keep the original contextual command deterministic for recorded routes.
  // New pickups journal an explicit 'take' command, including the selected ID.
  if (!w.palace) for (const id of [44, 201, 51, 208])
    if (!t.taken.includes(id) && inReach(w, s, w.wad.things[id]!, 100, clear)) {
      collectTowerItem(w, s, id);
      return;
    }
  const line = lineId === undefined ? undefined : w.wad.lines[lineId];
  if (w.palace && line) {
    if (line.special === 150) return 'This door is sealed. There is no room beyond.';
    if (line.special === 52) return 'The palace grounds end here.';
    if (line.special === 29) {
      const linked = w.wad.sectors.filter(sec => sec.tag === line.tag && t.doors[sec.id]);
      if (!linked.length) return 'This switch has no matching door.';
      for (const sec of linked) raiseTowerDoor(w, t, sec.id);
      s.feedback = line.tag === 102 ? 'The blue door opens in the western gallery.' :
        linked.length > 1 ? 'The linked doors rise.' : 'A door rises nearby.';
      return;
    }
    const sector = w.wad.sides[line.back]?.sector;
    if (sector === undefined || !t.doors[sector] || ![1,63,69].includes(line.special))
      return 'Face a nearby door, item or foe.';
    const door = t.doors[sector]!;
    if (door.goal > w.wad.sectors[sector]!.floor) return 'The way is already open.';
    if (line.special === 63) return 'Blue lock. Try the opposite archway just to the east.';
    if (line.special === 69 && !t.taken.includes(243)) return 'Requires the Stone Key from the west wing.';
    raiseTowerDoor(w, t, sector);
    s.feedback = line.special === 69 ? 'The Stone Key unlocks the vault.' : 'The door rises.';
    return;
  }
  if (line?.id === 212 && s.position.sector === 62) {
    t.caveEntryArmed = true;
    s.feedback = 'Walk forward to enter the caves. Step back to stay in the tower.';
    return;
  }
  if (line?.special === 152) return 'This gate opens from a wall switch.';
  if (line?.special === 13 && line.tag === 500) {
    if (t.liftStart !== null) return 'The lift is already moving.';
    t.liftStart = s.tick;
    s.feedback = 'The stone steps descend. Follow them to the low eastern passage.';
    return;
  }
  if (line?.special === 29) {
    const linked = w.wad.sectors.filter(sec => sec.tag === line.tag && t.doors[sec.id] &&
      (sec.id >= CAVE.sector) === (line.id >= CAVE.line));
    if (!linked.length) return 'This switch has no matching door.';
    for (const sec of linked) raiseTowerDoor(w, t, sec.id);
    s.feedback = line.tag === 501 ? 'The stone enclosure rises. The Hammer is within reach.' : 'The gate rises.';
    return;
  }
  const sector = line && w.wad.sides[line.back]?.sector;
  if (
    !line ||
    sector === undefined ||
    !t.doors[sector] ||
    ![1, 61, 63, 68, 118].includes(line.special)
  )
    return 'Face a nearby item, foe, door or switch to interact.';
  const key = ({ 61: 208, 63: 51, 68: 201 } as Record<number, number>)[line.special];
  if (key && !t.taken.includes(key)) return 'Requires the ' + TOWER_ITEMS[w.wad.things[key]!.type] + '.';
  const d = t.doors[sector]!;
  if (d.height !== d.goal) return 'The door is moving.';
  if (d.height > w.wad.sectors[sector]!.floor) return 'The way is already open.';
  raiseTowerDoor(w, t, sector);
  s.feedback = 'The door rises.';
}
export function raiseTowerDoor(w: AdventureWorld, t: TowerState, sector: number) {
  t.doors[sector]!.goal =
    Math.max(
      ...w.wad.lines.flatMap((l) => {
        const a = w.wad.sides[l.front]!.sector,
          b = w.wad.sides[l.back]?.sector;
        return b === undefined || (a !== sector && b !== sector)
          ? []
          : [w.wad.sectors[a === sector ? b : a]!.ceiling];
      }),
    ) - 10;
}
export function advanceTower(w: AdventureWorld, s: Visit, clear: Clear,
  canMove: (w: AdventureWorld, s: Visit, foe: TowerState['foes'][number], to: {x:number;y:number}) => boolean) {
  const t = s.tower!;
  for (const id of w.palace ? PALACE_DOORS : TOWER_DOORS) {
    const d = t.doors[id]!;
    const speed = w.palace ? 6 : id === 313 || id === 175 ? 20 : CAVE_BARS.includes(id) ? 12 : 6;
    d.height += Math.sign(d.goal - d.height) * Math.min(speed, Math.abs(d.goal - d.height));
  }
  if (t.liftStart !== null) {
    const ground = t.floors[s.position.sector] ?? w.wad.sectors[s.position.sector]!.floor;
    const elapsed = s.tick - t.liftStart;
    // Original lowest adjacent floor per tag-500 sector. Give the player time to cross.
    const bottom = [0, 16, 32, 48, 64, 80, 0];
    TOWER_LIFTS.forEach((id, i) => {
      t.floors[id] = Math.max(bottom[i]!, 80 - 2 * Math.min(elapsed, 240 - elapsed));
    });
    if (s.position.floor === ground && !t.velocity)
      s.position.floor = t.floors[s.position.sector] ?? s.position.floor;
    if (elapsed >= 240) {
      t.liftStart = null;
      for (const id of TOWER_LIFTS) delete t.floors[id];
    }
  }
  if (t.floors[226] !== undefined) t.floors[226] = Math.max(-128, t.floors[226] - 8);
  if (!w.palace && s.position.sector === CAVE.sector + 82 && s.position.floor === 35 && s.tick % 20 === 0) {
    t.hp = Math.max(0, t.hp - 1);
    s.feedback = 'Lava burns you. Move to solid ground.';
    if (!t.hp && !continueParty(s,w)) return defeatTower(s);
  }
  for (const g of t.foes) {
    if (!g.hp) continue;
    const elapsed = s.tick - g.since;
    if (g.action === 'drop' && elapsed < 8) continue;
    if (g.action === 'drop' || (g.action === 'attack' && elapsed >= 15) ||
        (g.action === 'defend' && elapsed >= 8)) g.action = 'stand';
    const type = w.wad.things[g.thing]!.type;
    const target=s.team && s.team.members.length>1 ? s.team.members
      .filter(m=>m.hp&&Math.hypot(m.position.x-g.x,m.position.y-g.y)<=240&&clear(w,{...s,position:m.position},m.position,g))
      .sort((a,b)=>Math.hypot(a.position.x-g.x,a.position.y-g.y)-Math.hypot(b.position.x-g.x,b.position.y-g.y))[0]:undefined;
    if(s.team&&s.team.members.length>1)g.target=target?s.team.members.indexOf(target):undefined;
    const view=target?{...s,position:target.position}:s;
    const other=target && target!==activeHero(s)?target:undefined;
    if (g.action === 'stand' || g.action === 'move') {
      const dx = view.position.x - g.x, dy = view.position.y - g.y, distance = Math.hypot(dx, dy);
      if (w.palace && distance <= 240 && clear(w, view, view.position, g)) g.facing = Math.atan2(dy, dx);
      if (g.hanging && distance < 100 && clear(w, view, view.position, g)) {
        g.hanging = false;
        g.action = 'drop';
        g.since = s.tick;
        continue;
      }
      // HD direct pursuit, with a clear line of sight and space for the mace swing.
      if (distance > 72 && distance <= 240 && clear(w, view, view.position, g)) {
        const to = { x: g.x + 2 * dx / distance, y: g.y + 2 * dy / distance };
        if (canMove(w, view, g, to) && !s.team?.members.some(m=>m.hp&&Math.hypot(m.position.x-to.x,m.position.y-to.y)<24)) {
          if (g.action !== 'move') g.since = s.tick;
          g.x = to.x; g.y = to.y;
          g.action = 'move';
        } else g.action = 'stand';
      } else g.action = 'stand';
    }
    if (g.hanging || !inReach(w, view, g, 96, clear, false)) {
      g.next = 0;
      continue;
    }
    if (!g.next) {
      g.next = s.tick + 18;
      continue;
    }
    if (s.tick < g.next) continue;
    let damage = 0;
    const armor = other?heroArmor(other,w)+(other.defending?4:0):t.armor + (t.defending ? 4 : 0);
    const actor = opponents[type === 141 ? 138 : type]!;
    for (const [count, sides, bonus] of actor.damage)
      if (hits(s, actor.attack, armor)) damage += roll(s, count, sides) + bonus;
    if (w.palace) g.alternate = !g.alternate;
    g.action = 'attack';
    g.since = s.tick;
    g.next = s.tick + 60;
    if(other)hurt(other,damage,s.tick);
    else t.hp = Math.max(0, t.hp - damage);
    s.feedback = towerName(type) + (damage ? ' hits for ' + damage + '.' : ' misses.');
    if (!t.hp && !continueParty(s,w)) return defeatTower(s);
  }
}
function defeatTower(s: Visit) {
  s.phase = 'ended';
  s.reason = 'defeated';
  s.held = { forward: 0, turn: 0, strafe: 0, pitch: 0, run: false };
  s.feedback = 'Defeated. Return to the campaign with zero HP.';
}
