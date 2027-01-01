import { hostileMagic15, monsterResistance, undead15, spellSave15, magicResistance15, blindPenalty15, type MagicEnemy15 } from './adventure-magic15';
export { undead15 } from './adventure-magic15';
import { personalPreparation15, readTome15, spellTarget15 } from './personal-magic15';
import { personalItems15, personalBonuses15, itemPower15, personalTome15, carriedBook15, isWarrior15, offensiveItem15,gearAllowed15, itemCapacity15, itemSlot15, itemUse15, nativeItem15, normalizeEquipment15 } from './personal-items15';
import { passages, below } from './seaward-world';
import { playableSites as expeditions, levels } from './adventure-expeditions';
import { adventureBloodLimit15, bloodWrath15, bloodName15, fearDC15, hasBlood15, savesAgainstFear15 } from './blood-abilities15';
import type { z } from 'zod';
import {
  partyMembers,
  type Adventurer,
  type qualifiedAdventureParticipantSchema,
} from './adventure-participant-state';
import type { DungeonState } from './adventure-dungeon';
import {
  jumpSpeed,
  runningJumpSpeed,
  stepGravity,
  waterSector15,
  adventureLineClear,
  sectorAt,
  climbStep,
  tryMove,
  type AdventureWorld,
  type AdventureState,
  type AdventureMotion,
} from './adventure-exploration';
import { opponents, raiseTowerDoor, swingingLine, lockType } from './adventure-malentor';
import { randomInt } from './random';
import { abilityModifier35, derivedCombat35 } from './character-rules35';
import { CAVE, PALACE_QUEST } from '../import-tools/adventure';

import { type PartyCommand, type PartyOrder as Order } from './adventure-party-command';
type Position = AdventureState['position'];
type Point = Pick<Position, 'x' | 'y'>;
type State = AdventureState<unknown> | DungeonState;

type Step = Position & { portal?: boolean; takeoff?: boolean };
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
  spells: ReturnType<typeof personalPreparation15>;
  bloodSpent?: Record<number,number>;
  kills: number[];
  lethal?: boolean;
  effects: {name:string;until:number;armor?:number;attack?:number;damage?:number;strength?:number;baseAC?:number}[];
  readings?: {thing?:number;instanceId?:string;spells:ReturnType<typeof readTome15>}[];
  pack: Adventurer['values']['inventory'];
  gear: {attack:number;damage:number;armor:number;saves:number;resistance:number;weapon?:number};
  fireRing: boolean;
  missiles: number;
  potions: number;
  amuletUses: number;
  wandUses: number;
}
export interface AdventureParty {
  located?: number;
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
export function gearStats(h:PartyMember) {
  h.pack=h.pack.map(item=>({...item}));
  const values={...h.sheet.values,inventory:h.pack};
  normalizeEquipment15(values);
  const items=h.pack.filter(i=>i.slot);
  const sum=(field:'attackBonus'|'damageBonus'|'armorBonus'|'saveBonus')=>items.reduce((n,i)=>n+i[field],0);
  const bonus=personalBonuses15(values);
  const base=h.sheet.values.abilities;
  const strength=abilityModifier35(bonus.abilities.strength)-abilityModifier35(base.strength);
  const dexterity=abilityModifier35(bonus.abilities.dexterity)-abilityModifier35(base.dexterity);
  // Replace isolated odd/even editor previews with one combined modifier.
  const projected=items.filter(i=>[33,34,39,42].includes(i.originalItemId??0));
  const preview=(key:'attackBonus'|'damageBonus'|'armorBonus')=>projected.reduce((n,i)=>n+i[key],0);
  const combat=(improved:boolean)=>derivedCombat35(values.classes.flatMap(c=>
    Array.from({length:c.level+(improved?bonus.level(c.classId):0)},()=>c)),
    improved?bonus.abilities:base,values.feats,values.race);
  const bab=combat(true).baseAttack-combat(false).baseAttack;
  const weapon=items.find(i=>i.slot==='weapon')?.originalItemId??undefined;
  const focused=h.sheet.values.feats.some(f=>f.id==='weaponFocus'&&f.target===(weapon===122||weapon===10?'longsword':weapon===7?'dagger':weapon===116||!weapon&&!h.sheet.values.stowedWeapon&&h.sheet.equipment.nativeWeapon===9?'heavy-mace':''));
  return {
    attack:sum('attackBonus')+bab+strength-preview('attackBonus')-h.sheet.equipment.modifiers.attack+Number(focused),
    damage:sum('damageBonus')+strength-preview('damageBonus')-h.sheet.equipment.modifiers.damage,
    armor:h.sheet.values.armorClass===null?sum('armorBonus')+dexterity-preview('armorBonus')-h.sheet.equipment.modifiers.armor:0,
    saves:sum('saveBonus'),weapon,
    resistance:Math.max(0,...items.map(i=>i.originalItemId&&i.originalItemId>=78&&i.originalItemId<=80?(i.originalItemId-77)*25:0)),
  };
}
function refreshGear15(h:PartyMember) {
  h.gear=gearStats(h);
  // Limit in original preparation order. Losing a bonus never refreshes a cast.
  const now=personalPreparation15({...h.sheet.values,inventory:h.pack});
  for (const sp of h.spells){
    const row=now.find(r=>r.classId===sp.classId && r.name===sp.name && r.rank===sp.rank);
    const spent=sp.prepared-sp.remaining;
    sp.remaining=Math.max(0,Math.min(sp.prepared,row?.prepared??0)-spent);
    sp.prepared=spent+sp.remaining;
    if(row){sp.dc=row.dc;sp.level=row.level;}
  }
}
export function personalSaves15(h:PartyMember) {
  const values={...h.sheet.values,inventory:h.pack};
  const bonus=personalBonuses15(values);
  return derivedCombat35(values.classes.flatMap(c=>Array.from({length:c.level+bonus.level(c.classId)},()=>c)),
    bonus.abilities,values.feats,values.race);
}
export const wears=(h:PartyMember,id:number)=>h.pack.some(i=>i.originalItemId===id&&!!i.slot);
export const invulnerable=(h:PartyMember)=>h.effects.some(e=>e.name==='invulnerable');
export const resistsFire=(h:PartyMember)=>invulnerable(h)||h.fireRing||wears(h,71)||h.effects.some(e=>['resist fire','resist energy'].includes(e.name));
export const hasEffect15=(h:PartyMember,name:string)=>h.effects.some(e=>e.name===name);
export const timeStopped15=(team?:AdventureParty)=>!!team?.members.some(m=>hasEffect15(m,'time stop'));
export const scale15=(team?:AdventureParty)=>team?.members.some(m=>hasEffect15(m,'diminution'))?0.25:
  team?.members.some(m=>hasEffect15(m,'reduce'))?0.5:1;
export const jumpFactor15=(h:PartyMember)=>hasEffect15(h,'jump')||hasEffect15(h,'striding')?3:hasEffect15(h,'jumping')?2:1;
export const slowFall15=(h:PartyMember)=>hasEffect15(h,'feather fall');
export const hovering15=(h:PartyMember)=>hasEffect15(h,'levitate');
const strengthDelta=(h:PartyMember)=>{
  if(!h.effects.some(e=>e.strength||e.name==='reduce'))return 0;
  const base=personalBonuses15({...h.sheet.values,inventory:h.pack}).abilities.strength;
  const value=Math.max(base,...h.effects.map(e=>e.name==='giant strength'?e.strength??0:0))+
    (h.effects.find(e=>e.name==='strength')?.strength??0);
  return abilityModifier35(hasEffect15(h,'reduce')?Math.floor(value/2):value)-abilityModifier35(base);
};
const effectBonus=(h:PartyMember,key:'attack'|'damage'|'armor')=>h.effects.reduce((n,e)=>n+(e[key]??0),0)+(key==='armor'?0:strengthDelta(h));
// CD WINBR type table 0x15f3a4, stride 20, flags at +9. Only playable actors.
export const warm15 = (type:number) => [65,68,69,83,84,91,117,119,121,124,130,131,132,133,134,139,568,571].includes(type);
const warded = (team?:AdventureParty) =>
  team?.members.some(m=>m.hp>0 && hasBlood15(m.sheet.values.bloodline,223));
export const protection15 = (team:AdventureParty|undefined,type:number) =>
  (undead15(type) || [130,132,134,137].includes(type)) && (warded(team)||team?.members.some(m=>hasEffect15(m,'protection from evil'))) ? 2 : 0;
export const heroAttack=(h:PartyMember)=>h.sheet.attack+h.gear.attack+effectBonus(h,'attack')+
  bloodWrath15(h.sheet.values.bloodline)-(h.effects.some(e=>e.name==='shaken')?2:0);
export const weaponDamage = (s: State, p: Adventurer,h=activeHero(s)) => {
  const wrath=bloodWrath15(p.values.bloodline);
  const extra=h.gear.damage+effectBonus(h,'damage')+wrath;
  if(h.gear.weapon===116)return Math.max(1,randomInt(s,6,15)+wrath+effectBonus(h,'damage'));
  if(h.gear.weapon)return Math.max(1,roll(s,1,h.gear.weapon===7?4:8)+p.strengthDamage+p.equipmentDamage+extra);
  if(p.values.stowedWeapon)return Math.max(1,roll(s,1,3)+p.strengthDamage+p.equipmentDamage+extra);
  const { count, sides, bonus } = p.equipment.weaponDamage;
  return Math.max(1, roll(s, count, sides) + bonus + p.strengthDamage + p.equipmentDamage+extra);
};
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
      hp: sheet.maximumHP,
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
      spells: personalPreparation15(sheet.values),
      kills:[],effects:[],pack:sheet.values.inventory.filter(i=>i.instanceId||i.slot).map(i=>({...i,...(i.originalItemId===123?{charges:1}:{})})),
      gear:{attack:0,damage:0,armor:0,saves:0,resistance:0},
      fireRing: false,
      missiles: 0,
      potions: 0,
      amuletUses: 0,
      wandUses: 0,
    };
    h.gear=gearStats(h);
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
      kills:[...h.kills],effects:[...h.effects],pack:[...h.pack],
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
  if(invulnerable(h))return;
  if(h.hp>0 && damage>=h.hp+10)h.lethal=true;
  h.hp = Math.max(0, h.hp - damage);
  h.message = damage ? '−' + damage + ' HP' : 'Blocked';
  animate(h, h.hp ? 'D' : 'X', tick, h.hp ? 9 : 72001);
}
export function heroArmor(h: PartyMember, _w: AdventureWorld) {
  return Math.max(h.sheet.armorClass,...h.effects.map(e=>e.baseAC??0))+h.gear.armor+effectBonus(h,'armor')+
    Number(h.sheet.values.feats.some(f=>f.id==='dodge'));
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
      const charges = itemCapacity15(nativeItem15[type]??0);
      if (charges) s.team.charges[id] = charges;
      addLocalGear(h,id,nativeItem15[type]??0);
      if(s.team.located===id)delete s.team.located;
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
      attack: heroAttack(h),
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
    if (s.tower!.vertical) s.tower!.vertical = 0;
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
    height:height*scale15(s.team),scale:scale15(s.team),
    feet: p.floor,
    airborne: !!s.flightTicks,
    ticks: 72000,
    inputs: 8192,
  };
}
function sight(w: AdventureWorld, s: State, p: Position, to: Point) {
  return adventureLineClear(w, { ...scene(s), position: p }, p, to, motion(s, p, 32));
}
type Enemy = MagicEnemy15;
function enemies(s: State, w: AdventureWorld): Enemy[] {
  return inKeep(s)
    ? s.guards
        .filter((g) => g.hp)
        .map((g) => ({ thing: g.thing, pos: w.wad.things[g.thing]!, actor: g, ac: 14-blindPenalty15(g,s.tick) }))
    : s
        .tower!.foes.filter((g) => g.hp && !g.hanging && g.action !== 'drop')
        .map((g) => ({
          thing: g.thing,
          pos: g,
          actor: g,
          ac: opponents[w.wad.things[g.thing]!.type]!.ac-blindPenalty15(g,s.tick),
        }));
}
function deal(s: State, h: PartyMember, g: Enemy, amount: number) {
  const a = g.actor;
  a.hp = Math.max(0, a.hp - amount);
  if(!a.hp)h.kills.push(g.thing);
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
  s.feedback = h.sheet.name + ' · ' + (h.message === 'Defeated' ? 'Enemy defeated' : h.message);
}
const bloodLevel = (h:PartyMember) => Math.max(1,h.sheet.values.classes.reduce((n,c)=>n+c.level,0));
export function foeBlood15(team:AdventureParty|undefined,type:number) {
  return team?.members[0]?.sheet.campaign?.opposition?.find(f=>f.type===type);
}
export function frightenHero15(s:AdventureState<unknown>, h:PartyMember, level:number) {
  const v=h.sheet.values;
  const resistance=magicResistance15(h);
  if (resistance && randomInt(s,1,100)<=resistance) return 'resisted Fear';
  const will=personalSaves15(h).will+spellSave15(h)+
    (hasBlood15(v.bloodline,218)?2:0)+(warded(s.team)&&!hasEffect15(h,'protection from evil')?2:0);
  if (savesAgainstFear15(s,fearDC15(level),will)) return 'saved against Fear';
  h.effects.push({name:'shaken',until:s.tick+120});
  return 'shaken · −2 attack for 6s';
}

// Probe each landing without crossing a linedef, opening a door or collecting a pickup.
// The map and keyboard paths use the same command and the same collision geometry.
function travelParty(s:State,w:AdventureWorld,to:Point) {
  const a=scene(s), team=s.team!, from=a.position;
  const revealed=team.members.some(m=>hasEffect15(m,'true seeing'));
  const split=w.expedition ? levels[w.expedition]?.sector : w.tower && !w.palace ? CAVE.sector : undefined;
  if(team.members.some(m=>m.hp&&((split!==undefined&&(m.position.sector>=split)!==(from.sector>=split))||
    (a.seaward&&below(m.position.x)!==below(from.x)))))return 'Regroup on this level first.';
  const places:Position[]=[];
  function landing(point:Point) {
    const sector=sectorAt(w,point);
    if (sector===undefined || (!revealed && !(a.mapped??[from.sector]).includes(sector)) ||
        (split!==undefined && (from.sector>=split)!==(sector>=split)) ||
        (a.seaward && below(from.x)!==below(point.x))) return;
    const ground=w.wad.sectors[sector]!;
    if (!w.qualifiedSectors.includes(sector)||a.tower?.platforms?.[sector]!==undefined||
        a.tower?.pitGoals?.[sector]!==undefined || team.members.some(m=>!m.hp&&distance(m.position,point)<28) ||
        [62,66].includes(ground.special) || (w.tower&&!w.expedition&&!w.palace&&sector===CAVE.sector+82) ||
        places.some(p=>distance(p,point)<28) || enemies(s,w).some(g=>distance(g.pos,point)<28)) return;
    const pos={...from,...point,sector,floor:a.tower?.floors[sector]??ground.floor};
    const probe={...a,position:pos,tower:a.tower&&{...a.tower,crouching:false}};
    if (!tryMove(probe,w,point,motion(s,pos),true)) return;
    if (places.length && (Math.abs(places[0]!.floor-pos.floor)>24 ||
        !sight(w,s,places[0]!,point))) return;
    return pos;
  }
  const center=landing(to);
  if (!center || distance(from,to)<32) return 'Choose clear, explored ground on this level, away from your current position.';
  places.push(center);
  const living=[activeHero(s),...team.members.filter(m=>m.hp && m!==activeHero(s))];
  for (const radius of [38,62,86]) {
    for (let i=0;i<12 && places.length<living.length;i++) {
      const angle=i*Math.PI/6;
      const pos=landing({x:to.x+radius*Math.cos(angle),y:to.y+radius*Math.sin(angle)});
      if (pos) places.push(pos);
    }
  }
  if (places.length!==living.length) return 'The party needs more clear space at the destination.';
  living.forEach((m,i)=>{
    m.position=places[i]!;
    m.velocity=0; m.crouching=false; m.route=[]; m.cursor=0; m.stuck=0;
    m.target=undefined; m.order={mode:'follow'};
  });
  team.trail=[]; team.previous={};
  a.mapped=[...new Set([...(a.mapped??[from.sector]),...places.map(p=>p.sector)])];
  a.held={forward:0,strafe:0,turn:0,pitch:0,run:false};
  if (inKeep(s)) s.vertical=0;
  else { s.tower!.vertical=0; s.tower!.crouchHeld=false; s.tower!.caveEntryArmed=false; }
}

function useBlood(s:State,w:AdventureWorld,h:PartyMember,c:Extract<PartyCommand,{kind:'blood'|'travel'}>) {
  const id=c.kind==='travel'?226:c.id, limit=adventureBloodLimit15(h.sheet.values.bloodline,id);
  const spent=h.bloodSpent?.[id]??0;
  if (!limit) return 'This blood ability is unavailable.';
  if (spent>=limit) return 'No uses left this expedition.';
  let result:string;
  if (c.kind==='travel') {
    const failure=travelParty(s,w,c.to);
    if (failure) return failure;
    result='Party teleported';
  } else if (id===217) {
    if (h.effects.some(e=>e.name==='sense evil'&&e.until>s.tick)) return 'Detection already active.';
    const seconds=20*bloodLevel(h);
    h.effects.push({name:'sense evil',until:s.tick+20*seconds});
    result='Foes marked on map for '+seconds+'s';
  } else if (id===218) {
    const target=enemies(s,w).filter(g=>{
      const type=w.wad.things[g.thing]!.type;
      return !undead15(type) && ![126,138,141].includes(type) && !foeBlood15(s.team,type)?.abilities.includes(211) && (g.actor.afraidUntil??0)<=s.tick &&
        distance(h.position,g.pos)<=240 && sight(w,s,h.position,g.pos);
    }).sort((a,b)=>distance(h.position,a.pos)-distance(h.position,b.pos)||a.thing-b.thing)[0];
    if (!target) return 'No visible foe susceptible to Fear within 240 units.';
    const type=w.wad.things[target.thing]!.type, powers=foeBlood15(s.team,type)?.abilities;
    const resist=Math.max(monsterResistance(type),powers?.includes(225)?50:0);
    const foe=opponents[type]!;
    if (resist && randomInt(s,1,100)<=resist) result=foe.name+' resisted';
    else if (savesAgainstFear15(s,fearDC15(bloodLevel(h)),Math.floor(foe.attack/2)+
      (powers?.includes(218)?2:0)+(powers?.includes(223)?2:0))) result=foe.name+' saved';
    else {
      target.actor.afraidUntil=s.tick+120;
      target.actor.action='stand';
      result=foe.name+' frightened for 6s';
    }
  } else {
    const restored=h.sheet.maximumHP-h.hp;
    if (restored<=0) return 'Already at full health.';
    h.hp=h.sheet.maximumHP;
    result='Restored '+restored+' HP';
  }
  h.bloodSpent={...h.bloodSpent,[id]:spent+1};
  h.next=s.tick+20;
  animate(h,'F',s.tick,15);
  project(s,w);
  s.feedback=bloodName15(id)+' · '+result+' · '+(limit-spent-1)+' left';
}

export function objectiveThing15(w:AdventureWorld){
  return w.expedition?expeditions[w.expedition].quest.thing:w.palace?PALACE_QUEST.thing:w.tower?44:7;
}
export function localGear15(h:PartyMember,thing:number){
  return h.pack.find(i=>!i.instanceId && i.id==='found-'+thing);
}
function addLocalGear(h:PartyMember,thing:number,id:number){
  if(!itemSlot15(id)&&!carriedBook15(id)&&id!==127)return;
  h.pack.push({id:'found-'+thing,originalItemId:id,name:personalItems15[id]!.name,
    charges:null,slot:null,attackBonus:0,damageBonus:0,armorBonus:0,saveBonus:0,casterBonus:0});
  refreshGear15(h);
}
function toggleGear(h:PartyMember,item:PartyMember['pack'][number]){
  const id=item.originalItemId!,slot=itemSlot15(id);
  if(!slot || !gearAllowed15(id,h.sheet.values.classes.map(c=>c.classId),h.sheet.values.race))return 'Cannot equip this item.';
  if([104,105,117].includes(id))return 'Manage this ring at Court before departure.';
  if(!item.slot && h.pack.filter(x=>x.slot===slot).length+Number(slot==='ring'&&h.fireRing)>=(slot==='ring'?2:1))
    return 'Remove another item first.';
  h.pack=h.pack.map(i=>i===item?{...i,slot:item.slot?null:slot}:i);
  refreshGear15(h);
}
export function partyHasKey15(team:AdventureParty|undefined,w:AdventureWorld,native:number){
  const key=nativeItem15[native];
  return team?.members.some(m=>m.pack.some(i=>i.originalItemId===key||i.originalItemId===29) ||
    m.items.some(id=>[native,291].includes(w.wad.things[id]!.type)));
}
// Only working key panels, with a qualified opening on the far side.
// A switch, a one-way barrier or an inaccessible facade (150) is not a lock.
function knock(s:State,w:AdventureWorld,h:PartyMember){
  const from=h.position,heading=from.yaw*Math.PI/1800;
  const candidates=w.wad.lines.flatMap(line=>{
    const swing=swingingLine(w,line.id);
    const panel=swing===undefined?line:w.wad.lines[swing]!;
    if(inKeep(s)?![49,324].includes(line.id):!lockType(panel.special))return [];
    const a=w.wad.vertices[line.start]!,b=w.wad.vertices[line.end]!;
    const dx=b.x-a.x,dy=b.y-a.y;
    const t=Math.max(0,Math.min(1,((from.x-a.x)*dx+(from.y-a.y)*dy)/(dx*dx+dy*dy||1)));
    const point={x:a.x+dx*t,y:a.y+dy*t},d=distance(from,point);
    const dot=((point.x-from.x)*Math.cos(heading)+(point.y-from.y)*Math.sin(heading))/(d||1);
    if(d>750 || (dot<0.7 && h===activeHero(s)) || !sight(w,s,from,point))return [];
    const sector=inKeep(s)?12:w.wad.sides[panel.back]?.sector;
    return [{sector,swing,d,order:line.id}];
  }).sort((a,b)=>a.d-b.d||a.order-b.order);
  for(const {sector,swing} of candidates){
    if(inKeep(s)){
      if(s.doors[12]!.goal===158)continue;
      s.doors[12]!.goal=158;
    }else if(swing!==undefined){
      if(s.tower!.swings?.[swing]!==undefined)continue;
      (s.tower!.swings??={})[swing]=s.tick;
    }else{
      if(sector===undefined)continue;
      const door=s.tower!.doors[sector];
      if(!door||door.goal!==door.height||door.height>w.wad.sectors[sector]!.floor)continue;
      raiseTowerDoor(w,s.tower!,sector);
    }
    s.feedback='Knock · lock opened.';
    return;
  }
  return 'Face a visible locked door within 750 units.';
}
function magicSight(s:State,w:AdventureWorld,h:PartyMember,from:Point,to:Point) {
  const sector=sectorAt(w,from);
  if(sector===undefined)return false;
  const origin=from===h.position?h.position:{...h.position,...from,sector,
    floor:scene(s).tower?.floors[sector]??w.wad.sectors[sector]!.floor};
  return sight(w,s,origin,to);
}

// The tutorial's dedicated necklace shortcut uses the same visibility, blast,
// saving throws and kill attribution as an item activated from a pack.
export function resolveOffense15(s:State,w:AdventureWorld,h:PartyMember,name:string,id:number,level:number,dc:number,target:number) {
  return hostileMagic15(s,w,h,name,id,level,dc,target,enemies(s,w),
    (from,to)=>magicSight(s,w,h,from,to),(g,amount)=>deal(s,h,g,amount),heroAttack(h));
}

export function issueParty(s: State, w: AdventureWorld, c: PartyCommand): string | undefined {
  const team = s.team;
  if (!team) return 'No admitted party.';
  // Casting from a portrait uses that hero's position, book and recovery clock.
  const h = c.kind === 'cast' && c.caster !== undefined ? team.members[c.caster] : activeHero(s);
  if (!h?.hp) return 'Choose a living adventurer.';
  const p = h.position;
  if(timeStopped15(team)&&!['control','order'].includes(c.kind))return 'Time Stop · move or open a door.';
  if(timeStopped15(team)&&c.kind==='order'&&c.order.mode==='attack')return 'Time Stop prevents attacks.';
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
  if(c.kind==='pack'){
    const item=h.pack[c.copy], id=item?.originalItemId;
    if(!item?.instanceId||!id)return 'Unknown campaign copy.';
    if(itemUse15(id)&&item.charges===0&&id!==123)return 'This copy is spent.';
    if(c.operation==='wear'){
      const failure=toggleGear(h,item);
      if(failure)return failure;
    }else{
      if(item.slot)return 'Remove equipment first.';
      if(c.operation==='give'){
        const m=c.slot===undefined?undefined:team.members[c.slot];
        if(!m?.hp||h===m)return 'Choose a different living companion.';
        const given={...item};
        delete given.quick;
        m.pack.push(given);
        refreshGear15(m);
      }
      h.pack.splice(c.copy,1);
      refreshGear15(h);
    }
    project(s,w);
    return;
  }
  if (c.kind === 'give' || c.kind === 'equip') {
    if (!h.items.includes(c.thing) || (!inKeep(s) && s.tower!.healing?.used.includes(c.thing)))
      return 'Item is not available.';
    const type = w.wad.things[c.thing]!.type;
    if (c.kind === 'equip') {
      const item=localGear15(h,c.thing);
      if(!item || team.charges[c.thing]===0 || (inKeep(s)&&type===347))return 'Cannot equip this object here.';
      const failure=toggleGear(h,item);
      if(failure)return failure;
      s.feedback=item.name+(item.slot?' removed.':' equipped.');
    } else {
      const m = team.members[c.slot];
      if (!m?.hp || m === h) return 'Choose a different living companion.';
      if (localGear15(h,c.thing)?.slot || (type === 347 && h.fireRing)) return 'Remove equipment first.';
      if(team.charges[c.thing]===0)return 'No charges left.';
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
      const local=localGear15(h,c.thing);
      if(local){
        h.pack=h.pack.filter(i=>i!==local);refreshGear15(h);
        m.pack.push(local);refreshGear15(m);
      }
      s.feedback = 'Given to ' + m.sheet.name + '.';
    }
    project(s, w);
    return;
  }
  if (h.next > s.tick) return 'Wait for recovery.';
  if (c.kind === 'blood' || c.kind === 'travel') return useBlood(s,w,h,c);
  const sp=c.kind==='cast'?h.spells[c.spell]:undefined;
  const copy=c.kind==='activate'&&c.thing>=4096?h.pack[c.thing-4096]:undefined;
  const raw=c.kind==='activate'?(c.thing>=4096?copy?.originalItemId:
    h.items.includes(c.thing)?nativeItem15[w.wad.things[c.thing]!.type]:0)??0:0;
  const id=itemPower15(raw);
  if(c.kind==='cast'){
    if(!sp?.remaining)return 'No prepared uses left.';
  }else{
    if(!itemUse15(raw)||!(copy?copy.instanceId&&copy.charges:team.charges[c.thing])||
      (!copy&&(inKeep(s)||s.tower?.healing?.used.includes(c.thing))))return 'No available charge.';
    if(!copy&&[26,67,68,69].includes(id))return 'Use the collected supply in the expedition inventory.';
    if(!gearAllowed15(id,h.sheet.values.classes.map(k=>k.classId),h.sheet.values.race))
      return 'This character does not meet the class requirement.';
  }
  const itemSpells:Record<number,string>={
    21:'feather fall',22:'speed',23:'striding',24:'turn undead',25:'water walking',38:'teleport',
    50:'fireball',63:'diminution',64:'invulnerable',65:'levitate',66:'resist fire',67:'fly',
    70:'feather fall',72:'jumping',82:'resurrection',89:'holy water',90:'detect enemies',
    91:'fireball',92:'cone of cold',93:'light',94:'lightning bolt',95:'detect magic',
    96:'flesh to stone',97:'detect secrets',98:'candle of invocation',123:'lightning bolt',
  };
  const name=sp?.name??itemSpells[id]??personalItems15[id]!.name;
  const priest=sp&&['cleric','ranger','paladin'].includes(sp.classId);
  const level=sp?Math.min(102,sp.level+(priest&&hasEffect15(h,'candle of invocation')?2:0)):id===24?6:1;
  if(c.to && name!=='teleport')return 'Only teleportation accepts a map destination.';
  const solo=(m:PartyMember,name:string,seconds:number,data:Partial<PartyMember['effects'][number]>={})=>{
    m.effects=m.effects.filter(e=>e.name!==name);
    m.effects.push({name,until:s.tick+seconds*20,...data});
  };
  const group=(effect:string,seconds:number,data:Partial<PartyMember['effects'][number]>={})=>{
    for(const member of team.members)solo(member,effect,seconds,data);
  };
  if(name==='teleport'){
    if(!c.to)return 'Choose a destination on the map.';
    const error=travelParty(s,w,c.to);
    if(error)return error;
    s.feedback='Party teleported · '+(sp?'Teleport':'Gem of Shifting');
  }else if(name==='knock'){
    const error=knock(s,w,h);
    if(error)return error;
  }else if(name==='locate object'){
    const thing=objectiveThing15(w);
    if(thing<0 || !w.wad.things[thing])return 'No physical quest object in this scene.';
    if(body(s).taken.includes(thing)||team.located===thing)return 'Objective already found.';
    team.located=thing;
    s.feedback='Objective marked on its map level.';
  }else if(personalTome15(id)&&c.kind==='activate'){
    const known=[...h.sheet.values.spellbook,...(h.readings??[]).flatMap(r=>r.spells)];
    const spells=readTome15(s,id,known);
    if(!spells.length)return 'You know every spell in this tome.';
    h.readings=[...h.readings??[],{...(copy?{instanceId:copy.instanceId}:{thing:c.thing}),spells}];
    s.feedback='Studied · '+spells.map(sp=>sp.id).join(', ')+' · prepare after return';
  }else if(sp?.enemy||offensiveItem15(id)||name==='holy word'){
    const error=resolveOffense15(s,w,h,name,id,level,sp?.dc??(id===96?16:13),c.target);
    if(error)return error;
  }else{
    const ally=spellTarget15(name)==='ally'||[26,68,69,88].includes(id);
    const m=ally?team.members[c.target]:h,revive=name==='resurrection';
    if(!m||!!m.hp===revive||distance(p,m.position)>100||!sight(w,s,p,m.position))
      return 'Choose a valid ally within reach.';
    if(revive||name.startsWith('cure')||name==='heal'||[26,68,69,88].includes(id)){
      const cleanse=name==='heal'&&m.effects.some(e=>['poison','paralysis','blindness','shaken'].includes(e.name));
      if(m.hp===m.sheet.maximumHP && !cleanse)return 'Already at full health.';
      if(cleanse)m.effects=m.effects.filter(e=>!['poison','paralysis','blindness','shaken'].includes(e.name));
      const amount=revive?1:id===26?roll(s,1,3):id===68?roll(s,2,4)+2:id===69||id===88?roll(s,3,6)+3:
        name==='heal'?m.sheet.maximumHP:name==='cure light wounds'?roll(s,1,8):
        name==='cure serious wounds'?roll(s,2,8)+1:name==='cure critical wounds'?roll(s,3,8)+3:
        roll(s,2,8)+Math.min(level,10);
      m.hp=Math.min(m.sheet.maximumHP,m.hp+amount);
      if(revive){delete m.lethal;animate(m,'S',s.tick);}
      s.feedback=m.sheet.name+' · '+m.hp+' HP';
    }else{
      if(id>=51&&id<=55)solo(h,'sharpness',180,{attack:id-50,damage:id-50});
      else if(id>=56&&id<=62)solo(h,'giant strength',180,{strength:id-37});
      else if(id>=83&&id<=87)solo(h,'armor enhancement',180,{armor:id-82});
      else switch(name){
        case 'fly':{
          const b=body(s);
          if(b.flightTicks)return 'Already flying.';
          const seconds=id?30:100*level;
          b.flightTicks=20*seconds;b.velocity=0;b.vertical=0;
          group(name,seconds);break;
        }
        case 'levitate':group(name,id?60:20*level);break;
        case 'jump':case 'feather fall':group(name,id?60:10*level);break;
        case 'jumping':case 'striding':case 'water walking':case 'diminution':group(name,60);break;
        case 'speed':group(name,60,{armor:1});break;
        case 'invulnerable':solo(h,name,60);break;
        case 'reduce':group(name,50*level);break;
        case 'light':group(name,id?180:100*level);break;
        case 'continual light':group(name,24000);break;
        case 'detect magic':case 'detect enemies':case 'detect evil':case 'find traps':
        case 'find treasure':case 'true seeing':group(name,id?60:20*level);break;
        case 'detect secrets':case 'detect secret doors':group('detect secrets',id?60:60*level);break;
        case 'infravision':group(name,1000*level);break;
        case 'candle of invocation':solo(h,name,180);break;
        case 'strength':{
          const classes=m.sheet.values.classes.map(k=>k.classId);
          const die=isWarrior15(classes)?8:classes.some(cls=>['cleric','rogue','bard'].includes(cls))?6:4;
          solo(m,name,1000*level,{strength:roll(s,1,die)});break;
        }
        case 'shillelagh':solo(h,name,20*level,{attack:1,damage:1});break;
        case 'stoneskin':solo(h,name,40*level,{baseAC:18});break;
        case 'barkskin':solo(h,name,40*level,{baseAC:14+Math.floor(level/4)});break;
        case 'magical vestment':solo(h,name,40*level,{baseAC:Math.min(20,15+Math.floor(level/3))});break;
        case 'minor globe of invulnerability':group(name,30*level);break;
        case 'globe of invulnerability':case 'protection from evil':case 'time stop':group(name,20*level);break;
        case 'spell immunity':solo(m,name,100*level);break;
        case 'resist fire':group(name,id?180:20*level);break;
        case 'expeditious retreat':solo(m,'speed',10*level);break;
        case 'resist energy':case 'protection from energy':solo(m,'resist energy',20*level);break;
        case 'haste':solo(m,name,6*level,{armor:1,attack:1});break;
        case 'shield':case 'mage armor':case 'mirror image':solo(m,name,20*level,{armor:name==='mirror image'?3:4});break;
        default:return 'No personal effect for this item.';
      }
      s.feedback=m.sheet.name+' · '+name+' active';
    }
  }
  if(sp)sp.remaining--;
  else if(c.kind==='activate'){
    if(copy){
      const spent={...copy,charges:copy.charges!-1};
      if(!spent.charges&&id!==123){
        delete spent.quick;
        spent.slot=null;
      }
      h.pack[c.thing-4096]=spent;
    }else{
      team.charges[c.thing]!--;
      const item=localGear15(h,c.thing);
      if(!team.charges[c.thing]&&item?.slot)toggleGear(h,item);
    }
  }
  h.next = s.tick + 20;
  animate(h, 'F', s.tick, 15);
  project(s, w);
}

// Probe the very same radius, sector, stair, door and headroom tests as WASD.
// Planning never fires a walkover. A one-way crossing requires a real swept step.
const usesJumpTrail = (w: AdventureWorld) =>
  (!!w.expedition && expeditions[w.expedition].version >= 12) ||
  w.expedition === 'ANSIE_TW' ||
  w.expedition === 'STORM_KW' ||
  w.expedition === 'ILIEN_MW';
const follows = (order: Order) =>
  order.mode === 'follow' || order.mode === 'regroup' || order.mode === 'guard';
function followerMotion(s: State, w: AdventureWorld, p: Position) {
  if (
    usesJumpTrail(w) &&
    (scene(s).tower!.flightTicks ||
      p.floor > (scene(s).tower!.floors[p.sector] ?? w.wad.sectors[p.sector]!.floor))
  )
    return { feet: p.floor, ceilings: {}, scale:scale15(s.team),height: 32*scale15(s.team), airborne: true, ticks: 72000, inputs: 8192 };
  return motion(s, p, 32);
}
function stride(s: State, w: AdventureWorld, from: Position, to: Point, armed = false) {
  const a = scene(s);
  const t = a.tower;
  const probe = {
    ...a,
    position: { ...from },
    tower: t ? { ...t, crouching: true, caveEntryArmed: armed } : undefined,
  };
  if (!tryMove(probe, w, to, followerMotion(s, w, from), true)) return;
  const p = probe.position;
  if (inKeep(s)) {
    if (s.guards.some((g) => g.hp && distance(w.wad.things[g.thing]!, to) < 24)) return;
  }
  if (Math.abs(p.floor - from.floor) > climbStep(w, p.sector, from.sector)) return;
  if (
    (w.wad.sectors[p.sector]!.special === 62 &&
      !body(s).flightTicks && !s.team?.members.some(hovering15) &&
      !(w.expedition && s.team!.trail.some((v) => v.sector === p.sector && distance(p, v) < 48))) ||
    (p.sector === CAVE.sector + 82 && !body(s).flightTicks && !s.team?.members.some(hovering15) && !w.expedition && !w.palace && w.tower)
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
            (!w.expedition || Math.abs(m.position.floor - from.floor) < 70) &&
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
        if (!tryMove(probe, w, target, followerMotion(s, w, from))) continue;
        if (distance(probe.position, target) > 100) {
          const gate = team.trail.findIndex(
            (v, i) => i >= h.cursor && v.portal && distance(from, v) < 65,
          );
          // Close, opposing transport lines can return a follower to the
          // wrong room. Only advance the trail on its actual landing.
          if (
            w.expedition &&
            follows(h.order) &&
            (gate < 0 ||
              !team.trail[gate + 1] ||
              distance(probe.position, team.trail[gate + 1]!) > 16)
          )
            continue;
          h.position = probe.position;
          h.velocity = 0;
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
  launchVelocity?: number,
) {
  if (!s.team) return;
  const team = s.team,
    hero = activeHero(s),
    a = scene(s),
    tick = s.tick;
  if (tick >= hero.until && distance(prior, a.position) < 0.01)
    animate(hero, body(s).crouching ? 'C' : 'S', tick);
  capture(s, w);
  for (const m of team.members) {
    if(m.effects.length)m.effects=m.effects.filter(e=>e.until>tick);
    if(m.hp&&m.hp<m.sheet.maximumHP&&tick>0&&tick%200===0&&(wears(m,45)||wears(m,77)))m.hp++;
    if (m.hp && m.hp<m.sheet.maximumHP && tick>0 && tick%1200===0 && hasBlood15(m.sheet.values.bloodline,224)) {
      m.hp++;
      m.message='Regeneration +1 HP';
    }
    if (m.hp && tick >= m.until && /^−\d+ HP$/.test(m.message)) m.message = '';
  }
  body(s).hp=hero.hp;
  if(!inKeep(s)){s.tower!.armor=heroArmor(hero,w);s.tower!.attack=heroAttack(hero)}
  if (team.members.length === 1) return;
  const leader = hero.position,
    trail = team.trail;
  const portal = distance(prior, leader) > 60 && s.team.active === previousActive;
  if (!trail.length) trail.push({ ...(previousActive === team.active ? prior : leader) });
  // Record the actual sill before a running jump, even for a vertical
  // take-off. A follower jumping a step early loses the sill's height.
  if (
    w.expedition &&
    (launchVelocity??0) >= runningJumpSpeed &&
    !portal &&
    previousActive === team.active
  ) {
    trail.push({ ...prior, takeoff: true }, { ...leader });
  }
  if (portal) {
    // At an oblique entry the leader may strafe or move another substep
    // after landing. Aim followers across the actual source edge.
    const crossing = w.expedition === 'SEAWARD' && passages.find(p => distance(p.to, leader) < 60);
    const dir = crossing ? Math.atan2(crossing.dy, crossing.dx) : (prior.yaw * Math.PI) / 1800;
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
  const foes = timeStopped15(team)?[]:enemies(s, w);
  let rank = 0;
  for (const h of team.members) {
    if (h === hero || !h.hp) continue;
    rank++;
    const p = h.position;
    if (tick >= h.until && h.action !== 'W' && h.action !== 'M')
      animate(h, h.crouching ? 'C' : 'S', tick);
    const ground = a.tower?.floors[p.sector] ?? w.wad.sectors[p.sector]!.floor;
    const o = h.order;
    const follow = follows(o);
    let nearest = h.cursor;
    // Spiral stairs and return trips overlap in plan. Never walk the trail backwards.
    const nextStop = follow
      ? trail.findIndex((v, i) => i >= nearest && (v.portal || v.takeoff))
      : -1;
    const waypoint = trail[nextStop];
    if (follow) {
      const metric = (v: Step) => Math.hypot(distance(p, v), v.floor - p.floor);
      for (let i = nearest + 1; i < trail.length && (nextStop < 0 || i <= nextStop); i++) {
        if (metric(trail[i]!) <= metric(trail[nearest]!) + 2) nearest = i;
      }
      h.cursor = nearest;
    }
    const ahead = trail[Math.min(nearest + 2, nextStop < 0 ? trail.length - 1 : nextStop)]!;
    const top =
      (a.tower?.ceilings?.[p.sector] ??
        body(s).doors[p.sector]?.height ??
        w.wad.sectors[p.sector]!.ceiling) - 32*scale15(team);
    // A one-person pedestal leaves the rest of the party at its foot.
    // Once within reach, do not replay a stale jump onto the occupied top.
    const besideStep =
      follow &&
      !waypoint &&
      w.expedition &&
      nearest >= trail.length - 2 &&
      leader.floor > ground + climbStep(w, p.sector, leader.sector) &&
      distance(p, leader) <= 68 &&
      adventureLineClear(w, { ...a, position: p }, p, leader, undefined, true);
    // Queue at the sill. Give the first jumper space to leave it.
    const queued =
      waypoint?.takeoff &&
      distance(p, waypoint) < 65 &&
      team.members.some(
        (m) =>
          m !== h &&
          m.hp &&
          (m === hero || follows(m.order)) &&
          (m === hero || m.cursor > nextStop
            ? distance(m.position, waypoint) < 60
            : distance(m.position, waypoint) < distance(p, waypoint)),
      );
    if (inKeep(s) ? s.flightTicks : a.tower?.flightTicks) {
      h.velocity = 0;
      const height = Math.min(follow ? ahead.floor : p.floor, top);
      p.floor = Math.max(ground, p.floor + Math.max(-4, Math.min(4, height - p.floor)));
    } else if(hovering15(h)||hasEffect15(h,'water walking')&&waterSector15(w.wad.sectors[p.sector]!)){
      h.velocity=0;p.floor=Math.min(top,hovering15(h)?ground+6:Math.max(p.floor,ground));
    } else if (inKeep(s)) {
      if (follow && p.floor === ground && ahead.floor > ground + 35 && distance(p, ahead) < 105)
        h.velocity = jumpSpeed * (s.utility.stridingTicks||hasEffect15(h,'striding') ? 2 : 1);
      p.floor = stepGravity(h, p.floor, ground, top,slowFall15(h));
    } else if (usesJumpTrail(w)) {
      if (follow && p.floor === ground && !h.velocity) {
        if (
          !queued &&
          waypoint?.takeoff &&
          distance(p, waypoint) <= 12 &&
          p.sector === waypoint.sector
        ) {
          h.velocity = runningJumpSpeed;
          h.cursor = nextStop + 1;
          h.route = [];
        } else if (
          !besideStep &&
          // After a running jump, the final airborne trail sample can
          // overlap the landing. Don't keep jumping beside a grounded leader.
          !(w.expedition === 'CALRI_KW' &&
            !waypoint && p.sector===leader.sector && leader.floor===ground &&
            distance(p,leader)<154 && sight(w,s,p,leader)) &&
          (!waypoint?.takeoff || distance(p, waypoint) > 90) &&
          trail
            .slice(nearest, nearest + 4)
            .some(
              (v) =>
                distance(p, v) <= 45 &&
                (v.floor > (a.tower!.floors[v.sector] ?? w.wad.sectors[v.sector]!.floor) + 8 ||
                  (w.expedition &&
                    expeditions[w.expedition].version >= 12 &&
                    ground - v.floor > climbStep(w, p.sector, v.sector))),
            )
        ) {
          h.velocity = jumpSpeed;
        }
      }
      p.floor = stepGravity(h, p.floor, ground, top,slowFall15(h));
    } else p.floor = ground;
    if (
      !timeStopped15(team)&&!body(s).flightTicks&&!hovering15(h)&&tick % 20 === 0 &&
      ((w.expedition && a.tower?.platforms?.[p.sector] !== undefined && top < ground) ||
        (w.expedition && w.wad.sectors[p.sector]!.special === 66 && p.floor === ground) ||
        (w.wad.sectors[p.sector]!.special === 62 && !resistsFire(h) && p.floor === ground) ||
        (w.tower && !w.expedition && !w.palace && p.sector === CAVE.sector + 82 && !resistsFire(h)))
    ) {
      if(!invulnerable(h))hurt(h, 1, tick);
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
    if (target && distance(p, target.pos) <= (h.gear.weapon===116?600:100) && sight(w, s, p, target.pos)) {
      p.yaw = yaw(p, target.pos);
      if (tick >= h.next) {
        const r = randomInt(s, 1, 20);
        deal(
          s,
          h,
          target,
          r === 20 || (r !== 1 && r + heroAttack(h) >= target.ac) ? weaponDamage(s, h.sheet,h) : 0,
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
    // Gaelin's 64 x 56 lift fits a compact pair of ranks. Aim for the
    // other corners while boarding, with ordinary collision and spacing.
    const boarding = w.expedition === 'MOONS_KW' && leader.sector === 362 &&
      follow && distance(p,leader) < 120 && leader.floor < 128;
    if (target) {
      goal = target.pos;
      stop = 70;
    } else if (boarding) {
      const right = leader.x >= 544, front = leader.y >= -1180;
      goal = { x: (rank === 2 ? right : !right) ? 561 : 527,
               y: (rank === 1 ? front : !front) ? -1165 : -1195 };
      stop = 3;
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
    if (
      (besideStep && !target) ||
      ((!w.expedition || !waypoint || target) && distance(p, goal) <= stop && sight(w, s, p, goal))
    ) {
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
    if (follow && !target && !boarding) {
      if (
        w.tower &&
        !w.expedition &&
        !w.palace &&
        p.sector >= CAVE.sector &&
        leader.sector < CAVE.sector &&
        !(waypoint?.portal && waypoint.sector >= CAVE.sector)
      ) {
        h.message = 'One-way passage';
        if (tick >= h.until) animate(h, 'S', tick);
        continue;
      }
      if (h.message === 'One-way passage') h.message = '';
      // A trail is traversed in the recorded direction only. Never aim across maps.
      if (waypoint?.takeoff && distance(p, waypoint) < 70) {
        goal = waypoint;
        h.route = [];
        if (queued || h.cursor > nextStop) continue;
      } else if (waypoint?.portal && w.expedition && distance(p, waypoint) < 130) {
        // Trace the last bend into a portal before aiming across the line.
        const index = nearest + (distance(p, trail[nearest]!) <= 25 ? 1 : 0);
        goal = trail[Math.min(index, nextStop)]!;
        h.route = [];
      } else if (waypoint?.portal && distance(p, waypoint) < 68) {
        goal = waypoint;
        h.route = [];
      } else if (
        (w.expedition && waypoint) ||
        distance(p, leader) > 140 ||
        !sight(w, s, p, leader)
      ) {
        goal = ahead;
      }
    }
    while (h.route.length && distance(p, h.route[0]!) < 9) h.route.shift();
    const armed = !!(goal as Step).portal;
    if (h.stuck >= 4 && !armed && tick % 32 === rank) {
      h.route = detour(s, w, h, goal);
      h.stuck = 0;
    }
    const dest = h.route[0] ?? goal;
    // The leader may already be stationary at the far bank when the
    // next runner leaves the sill. Keep the runner's own takeoff speed.
    const runningLeap = w.expedition && expeditions[w.expedition].version >= 21 && follow && p.floor>ground &&
      trail.slice(Math.max(0,h.cursor-14),h.cursor).some(v=>v.takeoff);
    const speed =
      (runningLeap || o.mode === 'regroup' || distance(p, goal) > 140 || a.held.run ? 16 : 9) *
      (hasEffect15(h,'speed')?2:hasEffect15(h,'striding')||hasEffect15(h,'haste')||inKeep(s)&&s.utility.stridingTicks?1.5:
        h.velocity?jumpFactor15(h):1);
    const moved = advanceMember(s, w, h, dest, speed, armed);
    if (!moved || distance(h.position, dest) >= distance(p, dest) - 2) h.stuck++;
    else h.stuck = 0;
    if (h.stuck >= 4) h.message = 'Path blocked';
    else if (h.message === 'Path blocked') h.message = '';
  }
}
