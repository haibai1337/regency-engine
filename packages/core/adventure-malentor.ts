import { frozenLookup } from './immutable-data';
import { playableSites as expeditions, lockType } from './adventure-expeditions';
export { lockType };
import { blindPenalty15, disabledFoe15, wardStops15, magicResistance15, spellSave15 } from './adventure-magic15';
import { type PartyMember, personalSaves15, scale15, timeStopped15, partyHasKey15, hovering15, foeBlood15, frightenHero15, protection15, resistsFire, invulnerable, activeHero, weaponDamage, heroAttack, heroArmor, hurt, continueParty } from './adventure-party';
import { FEAR_USES, fearImmune15 } from './blood-abilities15';
/** Shared normal-site campaign actions. Only journaled inputs cross the save boundary. */
import type { AdventureWorld, AdventureState } from './adventure-exploration';
import type { AdventureParticipant } from './adventure-participant-state';
import { PALACE_DOORS, PALACE_QUEST, CAVE, CAVE_BARS, TOWER_DOORS, TOWER_LIFTS } from '../import-tools/adventure';
import { randomInt } from './random';
import { useHarbour } from './seaward';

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
export const expeditionItems = (w: AdventureWorld):Readonly<Record<number,string>> => w.expedition ? expeditions[w.expedition].inventory : w.palace ? PALACE_ITEMS : TOWER_ITEMS;
// Original AVA values with descending AC/THAC0 converted to the HD convention.
// The Gorgon and the Manslayer have explicit full HP. Other actors roll their HD.
export const opponents: Record<number, { name: string; ac: number; attack: number; dice: number; sides?: number; bonus: number; damage: [number, number, number][] }> = {
  68: {name:'Guard',ac:20,attack:0,dice:1,sides:10,bonus:0,damage:[[1,8,0]]},
  571: {name:'Nhoun the Elf',ac:18,attack:7,dice:0,bonus:40,damage:[[2,4,3],[2,4,3],[2,4,3]]},
  128: {name:'Wraith',ac:16,attack:5,dice:5,bonus:3,damage:[[1,6,0]]},
  567: {name:'Kast-Ekctral',ac:18,attack:7,dice:0,bonus:45,damage:[[1,8,0],[2,6,0]]},
  570: {name:'Spawn of the Chimera',ac:21,attack:11,dice:0,bonus:60,damage:[[2,6,0],[2,6,0],[2,6,0]]},
  568: {name:'Baubb the Toymaker',ac:16,attack:5,dice:0,bonus:35,damage:[[1,4,0]]},
  17: {name:'Otyugh',ac:17,attack:7,dice:8,bonus:0,damage:[[1,8,0],[1,8,0],[1,8,0]]},
  119: {name:'Elf Guard',ac:14,attack:1,dice:1,sides:10,bonus:0,damage:[[1,6,1]]},
  134: {name:'The Manslayer',ac:28,attack:22,dice:0,bonus:88,damage:[[2,4,0],[2,4,0]]},
  139: {name:'Wyvern',ac:17,attack:7,dice:7,bonus:7,damage:[[2,8,0],[2,8,0]]},
  69: {name:'Lieutenant',ac:20,attack:2,dice:2,sides:10,bonus:2,damage:[[1,6,2]]},
  84: {name:'Royal Guard',ac:20,attack:3,dice:3,sides:10,bonus:3,damage:[[1,10,0]]},
  91: {name:'Warrior', ac:20, attack:2, dice:5, sides:10, bonus:0, damage:[[1,8,0]]},
  65: {name:'Chief', ac:16, attack:5, dice:5, sides:10, bonus:5, damage:[[2,4,2]]},
  83: {name:'Rogue', ac:20, attack:1, dice:3, sides:6, bonus:0, damage:[[1,6,0]]},
  117: {name:'Dwarf Guard', ac:20, attack:1, dice:1, sides:10, bonus:2, damage:[[1,8,2]]},
  15: {name:'Gargoyle', ac:15, attack:5, dice:4, bonus:4, damage:[[1,3,0],[1,6,0]]},
  124: {name:'Goblin Guard', ac:20, attack:1, dice:1, sides:6, bonus:0, damage:[[1,6,0]]},
  121: {name:'Gnoll', ac:16, attack:3, dice:3, bonus:0, damage:[[1,4,1]]},
  130: {name:'The Gorgon', ac:30, attack:28, dice:0, bonus:170, damage:[[2,6,10],[2,6,10],[2,6,10]]},
  133: {name:'Ogre', ac:15, attack:5, dice:4, bonus:1, damage:[[1,10,6]]},
  138: {name:'Giant Spider', ac:16, attack:5, dice:4, bonus:4, damage:[[2,4,0]]},
  125: {name:'Goblin Zombie',ac:12,attack:1,dice:2,bonus:-1,damage:[[1,6,0]]},
  126: {name:'Ankheg',ac:18,attack:7,dice:8,bonus:0,damage:[[3,6,0]]},
  131: {name:'Harpy',ac:13,attack:7,dice:7,bonus:0,damage:[[1,6,1],[1,6,1]]},
  132: {name:'Hell Hound',ac:16,attack:5,dice:5,bonus:0,damage:[[1,10,0]]},
  135: {name:'Skeleton',ac:13,attack:1,dice:1,bonus:0,damage:[[1,6,0]]},
  136: {name:'Spectre',ac:18,attack:7,dice:7,bonus:3,damage:[[1,8,0]]},
  137: {name:'Spider King',ac:22,attack:13,dice:0,bonus:81,damage:[[1,10,3],[1,10,3],[1,10,3]]},
  140: {name:'Zombie',ac:12,attack:1,dice:2,bonus:0,damage:[[1,8,0]]},
  566: {name:'Spectre',ac:22,attack:9,dice:0,bonus:52,damage:[[1,8,0],[2,6,0]]},
  141: {name:'Ceiling Spider', ac:16, attack:5, dice:4, bonus:4, damage:[[1,8,0]]},
};
export const towerName = (type: number) => opponents[type]?.name;
type Player = { attack: number; armor: number; damage: number; hp: number };
export interface TowerState extends Player {
  platforms?: Record<number,number>;
  pitGoals?: Record<number,number>;
  ceilings?: Record<number,number>;
  swings?: Record<number,number>;
  defending: boolean;
  crouching: boolean;
  crouchHeld: boolean;
  velocity: number;
  flightTicks?: number;
  vertical?: -1|0|1;
  foes: (import('./adventure-magic15').FoeMagic15 & {
    thing: number;
    x: number;
    y: number;
    hp: number;
    max: number;
    next: number;
    afraidUntil?: number;
    fearUsed?: number;
    fearReady?: number;
    hanging: boolean;
    target?:number;
    facing?: number;
    alternate?: boolean;
    action: 'stand' | 'move' | 'drop' | 'attack' | 'defend' | 'dead';
    since: number;
  })[];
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
    ...(w.expedition && w.expedition !== 'BLACK_PW' ? {platforms:{}} : {}),
    ...(w.expedition ? {swings:{}} : {}),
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
      (w.expedition ? expeditions[w.expedition].doors : w.palace ? PALACE_DOORS : TOWER_DOORS).map((id) => {
        const height = w.wad.sectors[id]!.ceiling;
        return [id, { height, goal: height }];
      }),
    ),
    foes: w.wad.things.filter(t => opponents[t.type]).map(({id:thing, type, flags, x, y}) => {
      if (flags !== 5 && flags !== 7 && !(w.expedition==='ILIEN_MW' && flags===1 && type===69)
        && !(w.expedition==='AEREL_MW' && (type===84 && [6,13,15].includes(flags) || type===140 && flags===6))
        && !(w.expedition==='RHOUB_KW' && type===119 && flags===6)
        && !(w.expedition==='SHADC_MW' && type===138 && flags===6)
        && !(w.expedition==='CALRI_KW' && type===132 && flags===6)
        && !(w.expedition==='SPIDFELL' && type===141 && flags===1))
        throw Error('Unqualified expedition actor.');
      const actor = opponents[type]!;
      const max = roll(s, actor.dice, actor.sides ?? 8) + actor.bonus;
      return { thing, x, y, ...(w.expedition || w.palace ? {facing: w.wad.things[thing]!.angle * Math.PI / 180} : {}), max, hp: max, next: 0, hanging: type === 141, action: 'stand', since: 0 };
    }),
  };
}
export function copyTower(t: TowerState): TowerState {
  return {
    ...t,
    ...(t.pitGoals ? {pitGoals:{...t.pitGoals}} : {}),
    ...(t.ceilings ? {ceilings:{...t.ceilings}} : {}),
    ...(t.platforms ? {platforms:{...t.platforms}} : {}),
    ...(t.swings ? {swings:{...t.swings}} : {}),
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
  s.tower?.foes.find((g) => g.hp && !g.hanging && g.action !== 'drop' && inReach(w, s, g, s.team&&activeHero(s).gear.weapon===116?600:100, clear));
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
  const site=w.expedition && expeditions[w.expedition];
  s.feedback = site && 'rescue' in site && id===site.quest.thing
    ? name+' rescued. Return alive to complete the expedition.'
    : id === (w.expedition ? expeditions[w.expedition].quest.thing : w.palace ? PALACE_QUEST.thing : 44)
    ? name + ' recovered. Return alive to complete the expedition.'
    : name + ' collected.';
}
// Each four-line leaf has one active face and an opposing blocking face.
export function leafSector(wad:AdventureWorld['wad'],id:number){
  const line=wad.lines[id]!;
  // Some doors have their surrounding room on the front side.
  return wad.sides[[2755,2761,2770,2863,2868,2893,2913,2925,2931,2939,2947,3205,3218,3235,3242,3273,3283,3291].includes(id) ? line.back : line.front]!.sector;
}
function leafFaces(w:AdventureWorld){
  const faces=new Map<number,number>();
  if(w.expedition) for(const n of expeditions[w.expedition].swings){
    const leaf=leafSector(w.wad,n);
    for(const l of w.wad.lines) if(w.wad.sides[l.front]!.sector===leaf || w.wad.sides[l.back]?.sector===leaf) faces.set(l.id,n);
  }
  return faces;
}
export function swingingLine(w:AdventureWorld,id:number) {
  return w.expedition ? (frozenLookup(w,leafFaces)??leafFaces(w)).get(id) : undefined;
}
// Tagged floors and their qualified endpoints. A descending lift must
// carry its riders back up, while the raised bridges wait until clear.
const platforms: Partial<Record<NonNullable<AdventureWorld['expedition']>,Record<number, number>>> = {
  ENDIE_MW:{287:0,334:128,355:128},
  BARRO_MW:{190:-184},
  SHADC_MW:{177:0,178:0,179:0},
  ROURV_MW:{272:60,358:128,368:128},
  CALRI_KW:{552:0,560:0,568:0,574:0,582:0,678:0},
  MOONS_KW:{362:128,424:0},
  HAES_KW:{60:0,603:0},
  BINDI_MW: {646:0,647:0,653:0,655:0,657:0,694:128},
  ANSIE_TW: {412:-272,413:-272,415:-32},
  CAERL_KW: {323:0},
  ILIEN_MW: {454:-256,567:216},
  STORM_KW: {457:30,485:65},
  BRAEM_MW:{376:-56,428:288,430:128,432:128},
  AEREL_MW:{293:0,475:-256,477:-256,478:-256,479:-256,480:-256,481:-256,482:-256,522:0,546:0,547:0,548:0,549:0,550:0},
  FALCOMW:{170:384,183:384,184:384,194:384,197:392,201:432,224:512,225:492,226:472,227:452,228:432,229:412,472:384,473:575},
  RHOUB_KW:{573:256,736:0,737:0,755:-386},
};
export function crusherCeilings(w:AdventureWorld) {
  return w.expedition==='BORD_KG' ? [260,358] : w.expedition==='BRAEM_MW' ? [253] : w.expedition==='RHOUB_KW' ? [761] : [];
}
const crusherFloors = (w:AdventureWorld) => w.expedition==='BARRO_MW' ? [232,233,234,235] :
  w.expedition==='SHADG_TW' ? [376] : w.expedition==='BRAEM_MW' ? [98,378] : w.expedition==='MOONS_KW' ? [399] : [];
export function movingSectors(w:AdventureWorld){
  return w.expedition ? [...Object.keys(platforms[w.expedition]??{}).map(Number), ...crusherFloors(w)] : [];
}
// These maps pair rising and falling pit controls, or raise a narrow
// stop next to a hinged leaf. Targets are relative to the current floor.
export function triggerPit(w:AdventureWorld, t:TowerState, special:number, tag:number) {
  const shaft=w.expedition==='BORD_KG' && tag===700;
  if (!shaft && !(w.expedition==='SHADG_TW' && tag===93) &&
      !(w.expedition==='ENDIE_MW' && tag===1) && w.expedition!=='SHADC_MW') return false;
  const up=special===41 || special===42;
  for(const sec of w.wad.sectors) if(sec.tag===tag){
    const floor=t.floors[sec.id]??sec.floor;
    if(t.pitGoals?.[sec.id]!==undefined) continue;
    const goal=up ? Math.min(floor+128,sec.ceiling-30) : Math.max(floor-128,sec.floor-(shaft?0:128));
    (t.pitGoals??={})[sec.id]=goal;
  }
  return true;
}
export function useTower(
  w: AdventureWorld,
  s: Visit,
  lineId: number | undefined,
  clear: Clear,
  attackOnly = false,
): string | undefined {
  const t = s.tower!;
  const stopped=timeStopped15(s.team);
  const foe = !stopped && meleeTarget(w, s, clear);
  if (foe) {
    if (s.tick < t.next) return 'Your weapon is recovering.';
    const original=w.wad.things[foe.thing]!.type;
    const type=original===141 ? 138 : original;
    const damage = hits(s, s.team ? heroAttack(activeHero(s)) : t.attack, opponents[type]!.ac-blindPenalty15(foe,s.tick))
      ? s.team?weaponDamage(s,activeHero(s).sheet):Math.max(1, randomInt(s, 1, 6) + t.damage)
      : 0;
    foe.hp = Math.max(0, foe.hp - damage);
    if(!foe.hp&&s.team)activeHero(s).kills.push(foe.thing);
    t.defending = false;
    t.next = s.tick + 20;
    if (!foe.hp) {
      foe.action = 'dead';
      foe.since = s.tick;
    } else if ((!damage || w.palace || w.expedition) && foe.action !== 'attack') {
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
  if(stopped){
    const l=lineId===undefined?undefined:w.wad.lines[lineId];
    if(!l||s.seaward||!(swingingLine(w,l.id)!==undefined||lockType(l.special)||[1,118].includes(l.special)))
      return 'Time Stop · only doors can be used.';
  }
  if(s.seaward)return useHarbour(w,s,clear);
  // Keep the original contextual command deterministic for recorded routes.
  // New pickups journal an explicit 'take' command, including the selected ID.
  if (!stopped && !w.expedition && !w.palace) for (const id of [44, 201, 51, 208])
    if (!t.taken.includes(id) && inReach(w, s, w.wad.things[id]!, 100, clear)) {
      collectTowerItem(w, s, id);
      return;
    }
  const line = lineId === undefined ? undefined : w.wad.lines[lineId];
  if (w.expedition) {
    if (!line) return 'Face a nearby door, item or foe.';
    const swing = swingingLine(w,line.id);
    const panel = swing === undefined ? line : w.wad.lines[swing]!;
    if (panel.special === 52) return 'The grounds end here.';
    if (panel.special === 152) return 'This gate opens from a wall switch.';
    if (panel.special === 150) return 'This door is sealed.';
    if ((panel.special===40 || panel.special===42) && triggerPit(w,t,panel.special,panel.tag)) {
      s.feedback=panel.special===42?'The stone platform rises.':'The platform descends.';
      return;
    }
    if (panel.special===151) return 'This gate opens from a floor trigger.';
    if([13,14,40].includes(panel.special) && t.platforms) {
      for(const sec of w.wad.sectors) if(sec.tag===panel.tag)t.platforms[sec.id]=s.tick;
      s.feedback=panel.special!==14?'The lift descends.':'The stone platform rises.';
      return;
    }
    if (panel.special === 29 || panel.special === 30) {
      // Aerele's two untagged panels border the same gate. Never
      // broadcast a zero tag to all untagged doors.
      const linked = w.wad.sectors.filter(sec=>t.doors[sec.id] && (panel.tag!==0
        ? sec.tag===panel.tag
        : (w.expedition==='AEREL_MW' || w.expedition==='ROURV_MW') && w.wad.sides[panel.back]?.sector===sec.id));
      if (!linked.length) return 'This switch has no matching door.';
      for (const sec of linked) raiseTowerDoor(w,t,sec.id);
      s.feedback = 'The switch opens a passage.';
      return;
    }
    const key=lockType(panel.special);
    if (key && !partyHasKey15(s.team,w,key) && !t.taken.some(id=>
      w.wad.things[id]!.type===key || (key!==302&&w.wad.things[id]!.type===205))) return 'Requires the '+(expeditionItems(w)[key]??'matching magical gem')+'.';
    if (swing!==undefined) {
      t.swings![swing] ??= s.tick;
      s.feedback='The door swings open.';
      return;
    }
    const sector=w.wad.sides[panel.back]?.sector;
    if (sector===undefined || !t.doors[sector] || !(key || [1,118].includes(panel.special))) return 'Face a nearby door, item or foe.';
    raiseTowerDoor(w,t,sector);
    s.feedback='The door rises.';
    return;
  }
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
    if (line.special === 63 && !partyHasKey15(s.team,w,202)) return 'Blue lock. Try the opposite archway just to the east.';
    if (line.special === 69 && !t.taken.includes(243) && !partyHasKey15(s.team,w,320)) return 'Requires the Stone Key from the west wing.';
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
  if (key && !t.taken.includes(key) && !partyHasKey15(s.team,w,w.wad.things[key]!.type)) return 'Requires the ' + TOWER_ITEMS[w.wad.things[key]!.type] + '.';
  const d = t.doors[sector]!;
  if (d.height !== d.goal) return 'The door is moving.';
  if (d.height > w.wad.sectors[sector]!.floor) return 'The way is already open.';
  raiseTowerDoor(w, t, sector);
  s.feedback = 'The door rises.';
}
export function raiseTowerDoor(w: AdventureWorld, t: TowerState, sector: number) {
  // Three item recesses have only 40 units of headroom on both sides.
  // Leave their full height when raised. A crouched character needs 32.
  const recess = w.expedition==='MOONS_KW' && sector===365 ||
    w.expedition==='BORD_KG' && sector===253 || w.expedition==='SHADC_MW' && sector===183;
  t.doors[sector]!.goal =
    Math.max(
      ...w.wad.lines.flatMap((l) => {
        const a = w.wad.sides[l.front]!.sector,
          b = w.wad.sides[l.back]?.sector;
        return b === undefined || (a !== sector && b !== sector)
          ? []
          : [w.wad.sectors[a === sector ? b : a]!.ceiling];
      }),
    ) - (recess ? 0 : 10);
}
function fastDoors(w:AdventureWorld){
  return new Set(w.wad.lines.filter(l=>l.special===118).map(l=>w.wad.sides[l.back]?.sector));
}

// CD §246 gives hell hound flame, the gaze and the two wizard levels.
// Attack selection, spell ranks for monster powers and intervals are HD.
function monsterCast(s:Visit,g:TowerState['foes'][number],type:number,other?:PartyMember){
  if(!s.team || ![130,132,134].includes(type) || (g.spellReady??0)>s.tick || blindPenalty15(g,s.tick))return false;
  const h=other??activeHero(s);
  const rank=type===130?6:type===134?4:3;
  const name=type===130?'Petrifying gaze':type===134?'Ice storm':'Flames';
  g.spellReady=s.tick+240;
  g.next=s.tick+60;g.since=s.tick;g.action='attack';
  const resistance=magicResistance15(h);
  const blocked=invulnerable(h) || (rank===3&&resistsFire(h)) || wardStops15(h,rank) ||
    (resistance>0&&randomInt(s,1,100)<=resistance);
  const prefix=h.sheet.name+' · '+name;
  if(blocked){s.feedback=prefix+' blocked';return true;}
  const saves=personalSaves15(h);
  const face=randomInt(s,1,20);
  const saved=face===20 || (face!==1&&face+(rank===6?saves.fortitude:saves.reflex)+spellSave15(h)>=10+rank+(rank===6?2:0));
  const amount=rank===6?(saved?0:h.hp):rank===3?5:roll(s,3,10);
  const damage=saved?Math.floor(amount/2):amount;
  hurt(h,damage,s.tick);
  if(!other)s.tower!.hp=h.hp;
  s.feedback=prefix+(saved?' · saved':'')+' · '+damage+' damage';
  return true;
}

export function advanceTower(w: AdventureWorld, s: Visit, clear: Clear,
  canMove: (w: AdventureWorld, s: Visit, foe: TowerState['foes'][number], to: {x:number;y:number}) => boolean) {
  const t = s.tower!;
  const fast=w.expedition && (frozenLookup(w,fastDoors)??fastDoors(w));
  for (const id of w.expedition ? expeditions[w.expedition].doors : w.palace ? PALACE_DOORS : TOWER_DOORS) {
    const d = t.doors[id]!;
    const speed = w.expedition ? (fast?.has(id) ? 20 : 6) : w.palace ? 6 : id === 313 || id === 175 ? 20 : CAVE_BARS.includes(id) ? 12 : 6;
    d.height += Math.sign(d.goal - d.height) * Math.min(speed, Math.abs(d.goal - d.height));
  }
  if(timeStopped15(s.team)){
    for(const g of t.foes){
      g.since++;
      if(g.next)g.next++;
      for(const field of ['afraidUntil','stunnedUntil','blindUntil','confusedUntil','spellReady','fearReady'] as const)
        if((g[field]??0)>=s.tick) g[field]!++;
    }
    if(t.liftStart!==null)t.liftStart++;
    if(t.platforms)for(const id of Object.keys(t.platforms))t.platforms[+id]!++;
    return;
  }
  if(t.pitGoals) for(const [key,goal] of Object.entries(t.pitGoals)){
    const id=Number(key), prev=t.floors[id]??w.wad.sectors[id]!.floor;
    const next=prev+Math.sign(goal-prev)*Math.min(10,Math.abs(goal-prev));
    t.floors[id]=next;
    if(s.position.sector===id && s.position.floor===prev && !t.velocity)s.position.floor=next;
    if(next===goal)delete t.pitGoals[id];
  }
  if (t.platforms) for (const id of [...movingSectors(w),...crusherCeilings(w)]) {
    const start=t.platforms[id];
    if(start===undefined)continue;
    const base=w.wad.sectors[id]!.floor, prev=t.floors[id]??base;
    // Repeatable pressure traps. Source units per step, wait and gap are
    // from DOORS.C. Damage uses the same HD interval as sector hazards.
    const overhead=crusherCeilings(w).includes(id);
    if(overhead || crusherFloors(w).includes(id)){
      const top=w.wad.sectors[id]!.ceiling;
      const travel=top-base-30, ticks=Math.ceil(travel/4);
      const time=s.tick-start;
      const oneShot=w.expedition==='BARRO_MW';
      const amount=oneShot ? Math.min(travel,4*time) : Math.max(0,Math.min(travel,4*time,4*(2*ticks+50-time)));
      if(overhead)(t.ceilings??={})[id]=top-amount;
      else {
        const height=base+amount;
        if(s.position.sector===id && s.position.floor===prev)s.position.floor=height;
        t.floors[id]=height;
      }
      if(!(s.team&&invulnerable(activeHero(s)))&&s.position.sector===id && top-base-amount<(t.crouching?32:70)*scale15(s.team) && s.tick%20===0){
        t.hp=Math.max(0,t.hp-1);
        s.feedback='Crushing stone. Move out of the trap.';
        if(!t.hp && !continueParty(s,w))return defeatTower(s);
      }
      if(time>=(oneShot?ticks:2*ticks+50))delete t.platforms[id];
      continue;
    }
    // Keep an occupied crossing up for a separated member. The approach
    // triggers on either bank can recall the platform after it has lowered.
    const occupied=s.position.sector===id || s.team?.members.some(m=>m.hp&&m.position.sector===id);
    const target=platforms[w.expedition!]![id]!;
    const reversePit=w.expedition==='BINDI_MW' && id===694 || w.expedition==='BRAEM_MW' && id>=428 || w.expedition==='FALCOMW' && id===472;
    // The narrow Haes lift also serves as a crossing. Leave time for the
    // rear of the column to clear it after a fight at the southern edge.
    const dwell = w.expedition==='HAES_KW' && id===60 && s.team && s.team.members.length>1 ? 230 : w.expedition==='MOONS_KW' && id===362 ? 8 : 90;
    // At Gaelin's narrow lift, allow a group to board before ascending.
    const boarding=w.expedition==='MOONS_KW' && id===362 && (s.team?.members.length??0)>1 ? 32 : 0;
    if(s.tick-start<boarding && prev===base)continue;
    // Barrow Mound has three dead-end alcoves. Their only triggers are
    // outside. Don't seal the only exit on someone collecting the White Key.
    const alcove=w.expedition==='SHADC_MW' ? ({177:180,178:182,179:181} as Record<number,number>)[id] : undefined;
    if (alcove!==undefined && prev===target &&
        (occupied || s.position.sector===alcove || s.team?.members.some(m=>m.hp && m.position.sector===alcove))) continue;
    const returning=!reversePit && s.tick-start>boarding+Math.abs(target-base)/2+dwell && (target<=base || !occupied);
    const delta=(returning?base:target)-prev;
    const next=prev+Math.sign(delta)*Math.min(reversePit?10:2,Math.abs(delta));
    t.floors[id]=next;
    if(s.position.sector===id && s.position.floor===prev && !t.velocity)s.position.floor=next;
    if(returning&&next===base)delete t.platforms[id];
  }
  const ground=w.wad.sectors[s.position.sector]!;
  if (w.expedition && !t.flightTicks && !(s.team&&(invulnerable(activeHero(s))||hovering15(activeHero(s)))) && [62,66].includes(ground.special) && !(ground.special===62&&s.team&&resistsFire(activeHero(s))) && s.position.floor===(t.floors[ground.id]??ground.floor) && s.tick%20===0) {
    t.hp=Math.max(0,t.hp-1);
    s.feedback=(ground.special===66?'Acid':'Lava')+' burns you. Move to solid ground.';
    if(!t.hp && !continueParty(s,w))return defeatTower(s);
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
  if (!w.expedition && t.floors[226] !== undefined) t.floors[226] = Math.max(-128, t.floors[226] - 8);
  if (!w.expedition && !w.palace && s.position.sector === CAVE.sector + 82 && !t.flightTicks && !(s.team&&(resistsFire(activeHero(s))||hovering15(activeHero(s)))) && s.position.floor === 35 && s.tick % 20 === 0) {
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
    if(disabledFoe15(g,s.tick)){
      const step=Math.floor(s.tick/20),heading=step*2.4+g.thing;
      const to={x:g.x+1.5*Math.cos(heading),y:g.y+1.5*Math.sin(heading)};
      if(((g.stunnedUntil??0)>s.tick || (step+g.thing)%2) && canMove(w,s,g,to) &&
        !s.team?.members.some(m=>m.hp&&Math.hypot(m.position.x-to.x,m.position.y-to.y)<24)){
        g.x=to.x;g.y=to.y;g.facing=heading;g.action='move';
      }else g.action='stand';
      g.next=0;
      continue;
    }
    const target=s.team && s.team.members.length>1 ? s.team.members
      .filter(m=>m.hp&&Math.hypot(m.position.x-g.x,m.position.y-g.y)<=240&&clear(w,{...s,position:m.position},m.position,g))
      .sort((a,b)=>Math.hypot(a.position.x-g.x,a.position.y-g.y)-Math.hypot(b.position.x-g.x,b.position.y-g.y))[0]:undefined;
    if(s.team&&s.team.members.length>1)g.target=target?s.team.members.indexOf(target):undefined;
    const view=target?{...s,position:target.position}:s;
    const other=target && target!==activeHero(s)?target:undefined;
    const blood=foeBlood15(s.team,type);
    if (blood?.abilities.includes(224) && g.hp<g.max && s.tick%1200===0) g.hp++;
    if ((g.afraidUntil ?? 0) > s.tick) {
      const dx = g.x - view.position.x, dy = g.y - view.position.y;
      const range = Math.hypot(dx,dy);
      const to = { x:g.x+2*dx/(range||1), y:g.y+2*dy/(range||1) };
      if (range && range < 240 && canMove(w,view,g,to) &&
          !s.team?.members.some(m=>m.hp && Math.hypot(m.position.x-to.x,m.position.y-to.y)<24)) {
        g.x=to.x; g.y=to.y; g.facing=Math.atan2(dy,dx); g.action='move';
      } else g.action='stand';
      continue;
    }
    if (g.action === 'stand' || g.action === 'move') {
      const dx = view.position.x - g.x, dy = view.position.y - g.y, distance = Math.hypot(dx, dy);
      if ((w.palace || w.expedition) && distance <= 240 && clear(w, view, view.position, g)) g.facing = Math.atan2(dy, dx);
      if (g.hanging && distance < 100 && clear(w, view, view.position, g)) {
        g.hanging = false;
        g.action = 'drop';
        g.since = s.tick;
        continue;
      }
      // HD direct pursuit, with a clear line of sight and space for the mace swing.
      if (!blindPenalty15(g,s.tick) && distance > 72 && distance <= 240 && clear(w, view, view.position, g)) {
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
    if (blood?.abilities.includes(218) && (g.fearUsed??0)<FEAR_USES && (g.fearReady??0)<=s.tick) {
      const victim=other??activeHero(s);
      if (!fearImmune15(victim.sheet.values.bloodline) && !victim.effects.some(e=>e.name==='shaken')) {
        g.fearUsed=(g.fearUsed??0)+1;
        g.fearReady=s.tick+120; g.next=s.tick+20;
        g.action='attack'; g.since=s.tick;
        s.feedback=victim.sheet.name+' · '+frightenHero15(s,victim,blood.level);
        continue;
      }
    }
    if(monsterCast(s,g,type,other)){
      if(!t.hp && !continueParty(s,w))return defeatTower(s);
      continue;
    }
    let damage = 0;
    const armor = other?heroArmor(other,w)+(other.defending?4:0):t.armor + (t.defending ? 4 : 0);
    const actor = opponents[type === 141 ? 138 : type]!;
    for (const [count, sides, bonus] of actor.damage)
      if (hits(s, actor.attack + (blood?.abilities.includes(212)?3:0) - protection15(s.team,type) - blindPenalty15(g,s.tick), armor))
        damage += roll(s, count, sides) + bonus + (blood?.abilities.includes(212)?3:0);
    if (w.palace || w.expedition) g.alternate = !g.alternate;
    g.action = 'attack';
    g.since = s.tick;
    g.next = s.tick + 60;
    if(s.team&&(other??activeHero(s)).effects.some(e=>e.name==='invulnerable'))damage=0;
    if(other)hurt(other,damage,s.tick);
    else if(s.team&&damage>=t.hp+10){activeHero(s).lethal=true;t.hp=0;}
    else t.hp = Math.max(0, t.hp - damage);
    s.feedback = towerName(type===141?138:type) + (damage ? ' hits for ' + damage + '.' : ' misses.');
    if (!t.hp && !continueParty(s,w)) return defeatTower(s);
  }
}
function defeatTower(s: Visit) {
  s.phase = 'ended';
  s.reason = 'defeated';
  s.held = { forward: 0, turn: 0, strafe: 0, pitch: 0, run: false };
  s.feedback = 'Defeated. Return to the campaign with zero HP.';
}
