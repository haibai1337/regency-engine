import type { AdventureRunSession15, AdventureSettlement15 } from './adventure-campaign-state15';
import { visitSites } from './adventure-campaign-state15';
import { seaward } from './adventure-expeditions';
import {
  isDungeonVisit,
  savedVisitResult,
  type SavedVisitState,
  type SavedVisitWorld,
} from './adventure-saved-visit';
import { localGear15 } from './adventure-party';
import { itemCapacity15, nativeItem15, personalTome15 } from './personal-items15';
import { validateAdventureAdmission } from './adventure-admission';
import { recordCharacterExperience15 } from './character-experience15';
import { progressProjection15 } from './lieutenants15';
import type { Birthright15Campaign as State } from './schema';
import type { CharacterOverlays35 } from './character-sheets';
import { partyMembers } from './adventure-participant-state';

// SCENES/ID<n>.AVA, field 23. RULES §246 corroborates the named monsters.
export const monsterExperience15: Record<number, number> = {
  68: 35,
  571: 900,
  128: 2000,
  567: 6000,
  570: 5000,
  568: 2000,
  17: 1400,
  119: 35,
  134: 21000,
  139: 1400,
  69: 120,
  84: 175,
  91: 270,
  65: 270,
  83: 65,
  117: 35,
  15: 420,
  124: 15,
  121: 65,
  130: 32000,
  133: 270,
  138: 650,
  125: 40,
  126: 975,
  131: 975,
  132: 650,
  135: 65,
  136: 3000,
  137: 14000,
  140: 65,
  566: 5000,
  141: 650,
};
// ITEMTYPE gold values and INVNTORY sale groups, expressed in gp, never GB.
const coins: Record<number, number> = {
  228: 50,
  229: 150,
  263: 50,
  264: 150,
  265: 500,
  208: 2000,
  157: 1,
  151: 1,
  161: 1,
  162: 1,
  152: 2,
  159: 2,
  166: 2,
  160: 5,
  170: 10,
  300: 500,
  301: 2000,
};
export const settlementHistory15 = () => ({
  claims: new Set<string>(),
  purses: new Map<string, number>(),
});
export function rememberSettlement15(
  h: ReturnType<typeof settlementHistory15>,
  r: AdventureSettlement15,
) {
  for (const key of r.claims) h.claims.add(key);
  for (const a of r.shares) h.purses.set(a.id, (h.purses.get(a.id) ?? 0) + a.gp - a.banked);
}
/** Only the replay, pinned geometry and previous returned receipts supply these facts. */
export function adventureSettlement15(
  s: State,
  session: AdventureRunSession15,
  run: SavedVisitState,
  world: SavedVisitWorld,
  h: ReturnType<typeof settlementHistory15>,
): AdventureSettlement15 {
  const settlement: AdventureSettlement15 = { claims: [], shares: [], awards: [], equipment: [] };
  const { version } = session,
    site = visitSites[version],
    party = run.team!;
  const survivors = party.members.filter((m) => m.hp > 0);
  const completed = !!(savedVisitResult(run) as { completed?: boolean } | undefined)?.completed;
  const gear = party.members.flatMap((m) => m.pack.map((i) => ({ i, m })));
  for (const p of partyMembers(session.participant))
    for (const before of p.values.inventory) {
      if (!before.instanceId) continue;
      const held = gear.find((x) => x.i.instanceId === before.instanceId);
      const ownerId = held?.m.sheet.id ?? p.id;
      // The scepter allowance belongs to this visit, never rewrite its campaign charge counter.
      const remaining=before.originalItemId===123?before.charges:held?.i.charges??null;
      if (
        !held ||
        ownerId !== p.id ||
        before.charges !== remaining ||
        before.slot !== held.i.slot
      )
        settlement.equipment.push({
          id: before.instanceId,
          ownerId,
          charges: remaining,
          worn: !!held?.i.slot,
          consumed:
            !held ||
            (held.i.charges === 0 && held.i.originalItemId !== 123 &&
              itemCapacity15(held.i.originalItemId ?? 0)!==null),
        });
    }
  const voyage = version === seaward.version;
  const w = 'exploration' in world ? world.exploration : world;
  const difficulty = voyage
    ? seaward.difficulty
    : version === 4
      ? 1
      : validateAdventureAdmission(s.courtActions15!.state.adventures!.catalog).sites.find(
          (x) => x.id === site.siteId,
        )?.difficulty;
  if (!difficulty) throw Error('Missing Adventure difficulty.');
  const claim = (key: string) => {
    if (h.claims.has(key) || settlement.claims.includes(key)) return false;
    settlement.claims.push(key);
    return true;
  };
  const firstCompletion = completed && survivors.length > 0 && claim('quest-' + version);
  const sharedXP = firstCompletion ? Math.floor((10000 * difficulty) / survivors.length) : 0;
  // The voyage pays a single purse on the same claim as its objective.
  // Assign any odd coins to the earliest living members in party order.
  const purse = voyage && firstCompletion ? seaward.completionGP : 0;
  let gp = purse;
  for (const member of party.members) {
    const id = member.sheet.id,
      lethal = !voyage && !!member.lethal && !member.hp;
    let killXP = 0;
    if (member.hp)
      for (const thing of member.kills) {
        if (!claim('kill-' + version + '-' + thing)) continue;
        const xp = monsterExperience15[w.wad.things[thing]!.type];
        if (!xp) throw Error('Missing AVA kill value.');
        killXP += xp;
      }
    const share = {
      id,
      lethal,
      killXP,
      questXP: member.hp ? sharedXP : 0,
      goldXP: 0,
      gp:
        purse && member.hp
          ? Math.floor(purse / survivors.length) +
            Number(survivors.indexOf(member) < purse % survivors.length)
          : 0,
      banked: 0,
    };
    settlement.shares.push(share);
    if(member.hp)for(const reading of member.readings??[]){
      // A repeated site may contain the same tome again. Only its first return
      // can teach, and the same placement cannot also return as an unused item.
      if(reading.thing!==undefined && (voyage || !claim('loot-'+version+'-'+reading.thing)))continue;
      (settlement.study??=[]).push({id,source:reading.instanceId??'loot-'+site.scene+'-'+reading.thing,spells:reading.spells});
    }
    if (voyage || !survivors.length) continue;
    let doses = member.potions;
    for (const thing of member.items) {
      const type = w.wad.things[thing]!.type,
        item = nativeItem15[type];
      if (!item || item === 234 || item === 235) continue;
      const relic = (item >= 104 && item <= 128) || (item >= 233 && item <= 238);
      if (relic && !completed) continue;
      const sale = coins[type] ?? (item >= 11 && item <= 20 ? 5 : 0);
      if (!sale && !relic && (item < 21 || (item > 98 && !personalTome15(item) && item !== 132 && item < 239))) continue;
      // Regalia appears twice. A second site can close, but cannot mint a second relic.
      if (!claim(relic ? 'relic-' + item : 'loot-' + version + '-' + thing)) continue;
      if (sale) {
        gp += sale;
        share.gp += sale;
        continue;
      }
      let charges = party.charges[thing] ?? itemCapacity15(item);
      if (isDungeonVisit(run)) {
        if (type === 214 && doses-- <= 0) continue;
        if (type === 325) charges = member.missiles;
        if (type === 282) charges = member.amuletUses;
        if (type === 378) charges = member.wandUses;
      } else if (run.tower?.healing?.used.includes(thing)) continue;
      if (charges === 0 && item!==123) continue;
      const ownerId = member.hp
        ? id
        : (party.members[party.active]?.hp ? party.members[party.active]! : survivors[0]!).sheet.id;
      settlement.awards.push({
        ownerId,
        instanceId: 'loot-' + site.scene + '-' + thing,
        sourceIndex: thing,
        nativeType: type,
        originalItemId: item,
        charges,
        ...(member.hp && localGear15(member,thing)?.slot ? {worn:true as const} : {}),
      });
    }
  }
  for (const [i, a] of settlement.shares.entries()) {
    const m = party.members[i]!;
    if (m.hp)
      a.goldXP = Math.floor(
        (gp * (m.sheet.values.classes.some((c) => c.classId === 'rogue') ? 2 : 1)) /
          survivors.length,
      );
    // 50 gp is the smallest integral number of gp exactly convertible at 120 units / GB.
    a.banked = Math.floor(((h.purses.get(a.id) ?? 0) + a.gp) / 50) * 50;
  }
  return settlement;
}
export function applySettlement15(
  s: State,
  b: CharacterOverlays35,
  orderId: string,
  realmId: string,
  r: AdventureSettlement15,
) {
  const inv = s.courtActions15!.state.strategicItems!;
  for (const change of r.equipment) {
    const i = inv.instances.find((x) => x.id === change.id && !x.consumed);
    if (!i) throw Error('Missing campaign item on return.');
    if (i.ownerId !== change.ownerId || change.consumed) delete i.quick;
    Object.assign(i, change);
  }
  for (const a of r.awards) {
    if (inv.instances.some((x) => x.id === a.instanceId))
      throw Error('Duplicate expedition award.');
    inv.instances.push({
      id: a.instanceId,
      ownerId: a.ownerId,
      originalOwnerId: a.ownerId,
      originalItemId: a.originalItemId,
      sourceIndex: a.sourceIndex,
      charges: a.charges,
      worn: a.worn??null,
      consumed: false,
    });
  }
  let banked = 0;
  for (const [slot, a] of r.shares.entries()) {
    for (const [j, key] of (['killXP', 'goldXP', 'questXP'] as const).entries()) {
      if (a[key])
        recordCharacterExperience15(s, b, {
          orderId,
          targetIndex: slot * 3 + j,
          season: s.turn,
          round: s.domainTurn!.round,
          realmId,
          characterId: a.id,
          category: 'adventure-' + key,
          amount: a[key],
        });
    }
    if (!a.gp) continue;
    const purses = (progressProjection15(s).purses ??= []);
    let purse = purses.find((p) => p.characterId === a.id);
    if (!purse) {
      purse = { characterId: a.id, gp: 0, collected: 0 };
      purses.push(purse);
    }
    purse.gp += a.gp - a.banked;
    purse.collected += a.gp;
    if (purse.gp < 0 || purse.gp >= 50 || a.banked % 50)
      throw Error('Invalid expedition cash conversion.');
    banked += a.banked;
  }
  return banked;
}
