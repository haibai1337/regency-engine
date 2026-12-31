import { personalPreparation15 } from './personal-magic15';
import { offensiveItem15,gearAllowed15, itemCapacity15, itemSlot15, itemUse15, nativeItem15, normalizeEquipment15 } from './personal-items15';
import { passages } from './seaward-world';
import { playableSites as expeditions } from './adventure-expeditions';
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
  adventureLineClear,
  sectorAt,
  climbStep,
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
  ring?: number;
  spells: ReturnType<typeof personalPreparation15>;
  kills: number[];
  lethal?: boolean;
  effects: {name:string;until:number;armor?:number;attack?:number;damage?:number}[];
  pack: Adventurer['values']['inventory'];
  gear: {attack:number;damage:number;armor:number;saves:number;resistance:number;weapon?:number};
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
export function gearStats(h:PartyMember) {
  h.pack=h.pack.map(item=>({...item}));
  const values={...h.sheet.values,inventory:h.pack};
  normalizeEquipment15(values);
  const items=h.pack.filter(i=>i.slot);
  const sum=(field:'attackBonus'|'damageBonus'|'armorBonus'|'saveBonus')=>items.reduce((n,i)=>n+i[field],0);
  const weapon=items.find(i=>i.slot==='weapon')?.originalItemId??undefined;
  const focused=h.sheet.values.feats.some(f=>f.id==='weaponFocus'&&f.target===(weapon===122||weapon===10?'longsword':weapon===7?'dagger':weapon===116||!weapon&&!h.sheet.values.stowedWeapon&&h.sheet.equipment.nativeWeapon===9?'heavy-mace':''));
  return {
    attack:sum('attackBonus')-h.sheet.equipment.modifiers.attack+Number(focused),
    damage:sum('damageBonus')-h.sheet.equipment.modifiers.damage,
    armor:h.sheet.values.armorClass===null?sum('armorBonus')-h.sheet.equipment.modifiers.armor:0,
    saves:sum('saveBonus'),weapon,
    resistance:Math.max(0,...items.map(i=>i.originalItemId&&i.originalItemId>=78&&i.originalItemId<=80?(i.originalItemId-77)*25:0)),
  };
}
export const wears=(h:PartyMember,id:number)=>h.pack.some(i=>i.originalItemId===id&&!!i.slot);
export const invulnerable=(h:PartyMember)=>h.effects.some(e=>e.name==='invulnerable');
export const resistsFire=(h:PartyMember)=>invulnerable(h)||h.fireRing||wears(h,71)||h.effects.some(e=>['resist fire','resist energy'].includes(e.name));
const effectBonus=(h:PartyMember,key:'attack'|'damage'|'armor')=>Math.max(0,...h.effects.map(e=>e[key]??0));
export const heroAttack=(h:PartyMember)=>h.sheet.attack+h.gear.attack+effectBonus(h,'attack');
export const weaponDamage = (s: State, p: Adventurer,h=activeHero(s)) => {
  const extra=h.gear.damage+effectBonus(h,'damage');
  if(h.gear.weapon===116)return randomInt(s,6,15);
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
      kills:[],effects:[],pack:sheet.values.inventory.filter(i=>i.instanceId||i.slot).map(i=>({...i})),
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
export function heroArmor(h: PartyMember, w: AdventureWorld) {
  const type = h.ring === undefined ? 0 : w.wad.things[h.ring]!.type;
  const protection=Math.max(0,...h.pack.map(i=>i.slot&&i.originalItemId&&[30,31,32,73,74,75,76].includes(i.originalItemId)?i.armorBonus:0));
  return h.sheet.armorClass+h.gear.armor+effectBonus(h,'armor')+Number(h.sheet.values.feats.some(f=>f.id==='dodge'))+
    (type >= 350 && type <= 353 ? Math.max(0,type-349-protection):0);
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
  if(c.kind==='pack'){
    const item=h.pack[c.copy], id=item?.originalItemId;
    if(!item?.instanceId||!id)return 'Unknown campaign copy.';
    if(c.operation==='wear'){
      const slot=itemSlot15(id);
      if(!slot||!gearAllowed15(id,h.sheet.values.classes.map(c=>c.classId),h.sheet.values.race))return 'Cannot equip this item.';
      if([104,105,117].includes(id))return 'Manage this ring at Court before departure.';
      if(!item.slot&&h.pack.filter(x=>x.slot===slot).length+Number(slot==='ring'&&(h.ring!==undefined||h.fireRing))>=(slot==='ring'?2:1))return 'Remove another item first.';
      h.pack=h.pack.map((i,j)=>({...i,...(j===c.copy?{slot:item.slot?null:slot}:{})}));
      h.gear=gearStats(h);
    }else{
      if(item.slot)return 'Remove equipment first.';
      if(c.operation==='give'){
        const m=c.slot===undefined?undefined:team.members[c.slot];
        if(!m?.hp||h===m)return 'Choose a different living companion.';
        const given={...item};
        delete given.quick;
        m.pack.push(given);
      }
      h.pack.splice(c.copy,1);
    }
    project(s,w);
    return;
  }
  if (c.kind === 'give' || c.kind === 'equip') {
    if (!h.items.includes(c.thing) || (!inKeep(s) && s.tower!.healing?.used.includes(c.thing)))
      return 'Item is not available.';
    const type = w.wad.things[c.thing]!.type;
    if (c.kind === 'equip') {
      if (type < 350 || type > 353) return 'Cannot equip this object.';
      if(h.ring===undefined&&h.pack.filter(i=>i.slot==='ring').length>=2)return 'Two rings already worn.';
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
  const sp=c.kind==='cast'?h.spells[c.spell]:undefined;
  const copy=c.kind==='activate'&&c.thing>=4096?h.pack[c.thing-4096]:undefined;
  const id=c.kind==='activate'?(c.thing>=4096?copy?.originalItemId:h.items.includes(c.thing)?nativeItem15[w.wad.things[c.thing]!.type]:0)??0:0;
  if(c.kind==='cast'?!sp?.remaining:!itemUse15(id)||!(copy?copy.charges:c.kind==='activate'&&team.charges[c.thing])||
    (!copy&&(inKeep(s)||s.tower?.healing?.used.includes(c.thing))))return 'No available charge.';
  if(!copy&&[26,67,68,69].includes(id))return 'Use the collected supply in the expedition inventory.';
  if(id&&!gearAllowed15(id,h.sheet.values.classes.map(k=>k.classId),h.sheet.values.race))return 'Requires a cleric.';
  const name=sp?.name??'', level=sp?.level??1;
  const buff=(m:PartyMember,name:string,seconds:number,armor=0,attack=0,damage=0)=>{
    m.effects=m.effects.filter(e=>e.name!==name);
    m.effects.push({name,until:s.tick+seconds*20,armor,attack,damage});
  };
  if(sp?.enemy||offensiveItem15(id)){
    const g=enemies(s,w).find(g=>g.thing===c.target);
    const reach=sp?['fireball','disintegrate'].includes(name)?750:1500:900;
    if(!g||distance(p,g.pos)>reach||!sight(w,s,p,g.pos))return 'No clear target.';
    const type=w.wad.things[g.thing]!.type;
    if(id===89&&![125,128,135,136,140,566].includes(type))return 'Holy water requires an undead target.';
    const resist=({130:95,134:25,137:15} as Record<number,number>)[type]??0;
    const blocked=resist&&randomInt(s,1,100)<=Math.max(0,resist-(h.sheet.values.feats.some(f=>f.id==='spellPenetration')?10:0));
    const missiles=Math.min(5,Math.ceil(level/2));
    let amount=blocked?0:!sp?id===89?roll(s,1,6):id===50?roll(s,2,6):id===123?roll(s,12,8):roll(s,6,6):
      name==='magic missile'?roll(s,missiles,4)+missiles:
      name==='scorching ray'?roll(s,4*Math.min(3,1+Math.floor(Math.max(0,level-3)/4)),6):
      name==='ice storm'?roll(s,5,6):
      roll(s,Math.min(['fireball','lightning bolt'].includes(name)?10:20,level),6);
    let saved=false;
    if(amount&&sp&&!['magic missile','ice storm','scorching ray'].includes(name)){
      const face=randomInt(s,1,20);
      saved=face===20||(face!==1&&face+Math.floor((opponents[type]?.attack??1)/2)>=sp.dc);
      if(saved)amount=Math.floor(amount/2);
    }
    deal(s,h,g,amount);
    if(blocked)s.feedback='Magic resisted.';
    if(saved)s.feedback+=' · Saved for half';
  } else {
    const m=team.members[c.target],revive=id===82||name==='resurrection';
    if(!m||!!m.hp===revive||distance(p,m.position)>100||!sight(w,s,p,m.position))return 'Choose a valid ally within reach.';
    if(revive||name.startsWith('cure')||name==='heal'||[26,68,69,88].includes(id)){
      if(m.hp===m.sheet.maximumHP)return 'Already at full health.';
      const amount=revive?1:id===26?roll(s,1,3):id===68?roll(s,2,4)+2:id===69||id===88?roll(s,3,6)+3:
        name==='heal'?m.sheet.maximumHP:roll(s,['cure light wounds','cure moderate wounds','cure serious wounds','cure critical wounds'].indexOf(name)+1,8)+Math.min(level,10);
      m.hp=Math.min(m.sheet.maximumHP,m.hp+amount);
      if(revive){delete m.lethal;animate(m,'S',s.tick);}
      s.feedback=m.sheet.name+' · '+m.hp+' HP';
    }else{
      const flight=name==='fly'||name==='levitate'||id===67||id===65;
      if(flight){
        const bodyState=inKeep(s)?s:s.tower!;
        if(bodyState.flightTicks)return 'Already flying.';
        bodyState.flightTicks=id?2400:Math.min(7200,level*600);
        bodyState.velocity=0;bodyState.vertical=0;
      }else if(name==='light'||id===93)for(const member of team.members)buff(member,'light',id?180:60*level);
      else if(id===22||id===23)for(const member of team.members)buff(member,id===22?'speed':'striding',60);
      else if(id===64)buff(m,'invulnerable',60);
      else if(id===72)buff(m,'jumping',60);
      else if(name==='detect magic'||name==='detect secret doors')buff(m,name==='detect magic'?name:'detect secrets',60*level);
      else if(name==='expeditious retreat')buff(m,'speed',10*level);
      else if(name==='protection from energy')buff(m,'resist energy',20*level);
      else if([90,95,97].includes(id))buff(m,id===90?'detect enemies':id===95?'detect magic':'detect secrets',60);
      else if(id===66)for(const member of team.members)buff(member,'resist fire',180);
      else if(id>=51&&id<=55)buff(m,'sharpness',180,0,id-50,id-50);
      else if(id>=56&&id<=62){const bonus=Math.max(0,Math.floor((id-47)/2)-m.sheet.strengthDamage);buff(m,'strength',180,0,bonus,bonus)}
      else if(id>=83&&id<=87)buff(m,'armor enhancement',180,id-82);
      else if(['resist energy','resist fire'].includes(name))buff(m,name,20*level);
      else if(name==='haste')buff(m,name,6*level,1,1);
      else buff(m,name,20*level,({shield:4,'mage armor':4,'mirror image':3,stoneskin:5,barkskin:Math.min(5,2+Math.floor(level/3)),'magical vestment':Math.max(1,Math.floor(level/4))} as Record<string,number>)[name]??2);
      s.feedback=m.sheet.name+' · '+(name||copy?.name||'Magic item')+' active';
    }
  }
  if(sp)sp.remaining--;
  else if(c.kind==='activate'){
    if(copy)h.pack[c.thing-4096]={...copy,charges:copy.charges!-1};
    else team.charges[c.thing]!--;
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
    return { feet: p.floor, ceilings: {}, height: 32, airborne: true, ticks: 72000, inputs: 8192 };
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
      (!inKeep(s) || !s.flightTicks) &&
      !(w.expedition && s.team!.trail.some((v) => v.sector === p.sector && distance(p, v) < 48))) ||
    (p.sector === CAVE.sector + 82 && !w.expedition && !w.palace && w.tower)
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
        w.wad.sectors[p.sector]!.ceiling) - 32;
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
    } else if (inKeep(s)) {
      if (follow && p.floor === ground && ahead.floor > ground + 35 && distance(p, ahead) < 105)
        h.velocity = jumpSpeed * (s.utility.stridingTicks ? 2 : 1);
      p.floor = stepGravity(h, p.floor, ground, top);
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
      p.floor = stepGravity(h, p.floor, ground, top);
    } else p.floor = ground;
    if (
      tick % 20 === 0 &&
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
      (inKeep(s) && s.utility.stridingTicks ? 1.5 : 1);
    const moved = advanceMember(s, w, h, dest, speed, armed);
    if (!moved || distance(h.position, dest) >= distance(p, dest) - 2) h.stuck++;
    else h.stuck = 0;
    if (h.stuck >= 4) h.message = 'Path blocked';
    else if (h.message === 'Path blocked') h.message = '';
  }
}
