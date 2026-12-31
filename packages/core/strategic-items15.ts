/** Independently reconstructed domain relic rules. See docs/systems/MAGIC.md.
 * Only verified imported copies enter the Court projection; reviewed sheets are never edited. */
import { courtRing15,gearAllowed15, itemCapacity15, itemSlot15, isPhysical15, itemUse15 } from './personal-items15';
import type { Birthright15Campaign as State, Scenario } from './schema';
import type {
  CourtRequest15,
  DevelopmentOrder15,
  DevelopmentQuote15,
} from './court-actions-state15';
import type { StrategicItem15, ItemOpportunity15 } from './strategic-items-state15';
import {
  characterActor35,
  character35,
  casting35,
  knownRealmSpells15,
  type CharacterOverlays35,
} from './character-sheets';
import { characterDeceased15 } from './character-lifecycle15';
import { rulingRegent } from './regents';
import { randomInt } from './random';
import { PC_REALM_SPELLS } from './realm-spells';
import { goldUnits } from './quantities';

export const STRATEGIC_ITEMS15: Readonly<
  Record<number, { name: string; effect: string; worn?: true; consumable?: true }>
> = {
  104: {
    name: "Dierdrien's Ring",
    worn: true,
    effect:
      'While worn: one Forge Ley Line per season without a standard or personal opportunity. All fees and caster requirements remain.',
  },
  105: {
    name: "Faele's Ring",
    worn: true,
    effect:
      'While worn: one Realm Spell per season without a standard or personal opportunity. All fees and casting requirements remain.',
  },
  106: {
    name: "Gavelon's Staff of Prosperity",
    effect:
      'Passive: maximum province, Guild and Temple taxes in sovereign provinces, using the existing Bless income mapping. Honest Dealing takes precedence.',
  },
  107: {
    name: 'Amulet of Inspiration',
    effect:
      'Passive: +1 army morale (retained for future tactical morale; no morale check exists in strategic auto resolution).',
  },
  108: {
    name: 'Banner of Roele',
    effect:
      'Passive: human troops do not rout in tactical combat. Tactical routing remains outside M1B.',
  },
  109: {
    name: "Barazad's Tools",
    effect:
      'Passive: construction GB costs reduced by 25%; does not discount upkeep, recruitment or spell fees.',
  },
  110: {
    name: "Brenna's Favor",
    effect:
      'Passive: +25 effective bloodline for Regency collection. Personal score, growth price and stored RP are unchanged.',
  },
  111: {
    name: 'Chalice of the Dead',
    effect:
      'Passive: during a muster, the holder may raise one Skeleton for 1 GB per domain-action round in their own province (counts toward the muster limit; native zero upkeep).',
  },
  112: {
    name: 'Crown of Command',
    effect:
      'Passive: one additional domain action per season; no extra scheduler phase or Court slots.',
  },
  113: {
    name: 'State Crown of Anuire',
    effect:
      'Passive: +70 effective bloodline for Regency collection; +30 native victory score while held by a living member of the domain.',
  },
  114: {
    name: "Emperor's Crown",
    effect: 'Passive: +30 effective bloodline for Regency collection.',
  },
  115: {
    name: "Farid's Coffer of the Realm",
    effect:
      'Passive: adds 20% of positive Treasury once at seasonal Maintenance. Fractions round down to the existing 1/120 GB unit.',
  },
  116: {
    name: 'Hammer of Thunder',
    effect: 'Personal/adventure weapon; no verified domain action bonus.',
  },
  117: {
    name: 'Ring of Wizardry',
    effect:
      'Doubles personal Wizard preparation while worn. No additional realm spells.',
  },
  118: {
    name: 'Robes of the Masses',
    effect:
      'Passive: +5 on each actual Agitate check by the possessor. Fees, influence, opposition and qualifications remain.',
  },
  119: {
    name: 'Regalia of Empire',
    effect:
      'Passive: +5 Investiture and the existing priest-present ceremony price without a priest; +30 native victory score while held by a living domain member.',
  },
  120: {
    name: 'Sielshegh Gem, Large',
    effect: 'Passive: +10 effective bloodline for Regency collection; copies do not stack.',
  },
  121: {
    name: 'Sielshegh Gem, Medium',
    effect: 'Passive: +5 effective bloodline for Regency collection (qualified historical source).',
  },
  122: {
    name: 'Sword of Roele',
    effect:
      'Army +1 attack/defend/morale and personal +2 weapon effects require tactical officer participation; no strategic auto-resolution bonus is invented.',
  },
  123: {
    name: 'Scepter of Cuiraecen',
    effect:
      'Army +1 attack requires tactical officer participation. Personal charged lightning is adventure-only; live charges are unknown.',
  },
  124: {
    name: "Corgandal's Staff of Transport",
    effect:
      'Transport modifier: Source requirement 0 and 1 RP per unit, consuming one known charge. CD lists 10 uses; an unknown live charge count is never treated as available, so staff-assisted casting then stays unavailable while ordinary Transport works.',
  },
  125: {
    name: "Nappolan's Tome of War",
    effect:
      'Passive: reduces movement cost by one native treasury tenth per unit (0.1 GB), floored at zero; passability and military support remain required.',
  },
  126: {
    name: "Vaubenel's Book of Fortification",
    effect:
      'Retained source defines -25% Fortify cost; no consumer was recovered. HD applies it to existing castle construction, without stacking with Barazad’s Tools.',
  },
  127: {
    name: 'Torc of Splendor',
    effect:
      'Passive: native Charisma raised to at least 18 for lieutenant capacity, after other native attribute modifiers. Does not rewrite reviewed skills or diplomatic reaction.',
  },
  128: {
    name: "Danica's Crystal of Scrying",
    effect:
      'Passive: reveals all foreign troops to its ruler’s domain while held. Discovered identities retain location tracking. Ordinary Scry requirements, fees and distance rolls remain unchanged.',
  },
  132: {
    name: 'Tome of the Mage Lords',
    consumable: true,
    effect:
      'Use once: learn one random original arcane realm spell. One duplicate retry; a repeated duplicate still consumes the tome. Does not grant caster levels, holdings or free casting, or unlock guarded spells.',
  },
  233: {
    name: 'Gorgon?s Banner',
    effect:
      'Victory trophy: 110 native empire points. No adventure or Gorgon-kill acquisition is generated.',
  },
  236: {
    name: 'Ioun Heart',
    effect:
      'Personal attribute/level relic; +1 to native lieutenant capacity while held. Native Realm Spell uses original regent class levels, not this modifier. No invented 3.5 advancement or domain rights.',
  },
  237: {
    name: 'Ioun Fist',
    effect:
      'Personal level relic; native Realm Spell uses original regent class levels. Reviewed progression remains unchanged.',
  },
  238: {
    name: 'Tome of the Prince',
    effect: 'Passive: +5 on actual Contest checks by the possessor.',
  },
};

export function initialStrategicItems15(sc: Scenario, includePack=false): StrategicItem15[] {
  return (sc.regents ?? []).flatMap((c) =>
    c.inventoryVerified === true
      ? c.inventory.flatMap((raw, sourceIndex) => {
          const match = /^original-item-(\d+)$/.exec(raw),
            item = match ? Number(match[1]) : -1;
          return (includePack?isPhysical15(item):!!STRATEGIC_ITEMS15[item])
            ? [
                {
                  id: `item-${c.id}-${sourceIndex}`,
                  originalItemId: item,
                  originalOwnerId: c.id,
                  sourceIndex,
                  ownerId: c.id,
                  worn: null,
                  charges: itemCapacity15(item)===1&&item!==123?1:null,
                  consumed: false,
                },
              ]
            : [];
        })
      : [],
  );
}
export function initializeStrategicItems15(s: State, sc: Scenario) {
  s.courtActions15!.state.strategicItems ??= {
    version: 1,
    instances: initialStrategicItems15(sc),
    sightings: [],
    learnedSpells: [],
  };
  const p=s.courtActions15!.state.strategicItems;
  const revisions=s.characterEditor?.revisions??[];
  for(let i=p.editorRevision??0;i<revisions.length;i++) {
    const edit=revisions[i]!, prior=[...revisions.slice(0,i)].reverse().find((r)=>r.characterId===edit.characterId)?.values;
    if(edit.values?.inventoryOverride) {
      if(prior?.inventoryOverride && JSON.stringify(prior.inventory)===JSON.stringify(edit.values.inventory)) continue;
      openPack15(s,sc,edit.characterId);
      const owned=p.instances.filter(x=>x.ownerId===edit.characterId&&!x.consumed);
      p.editorBackups??=[];
      if(!p.editorBackups.some(b=>b.characterId===edit.characterId))
        p.editorBackups.push({characterId:edit.characterId,instances:structuredClone(owned)});
      const replacements:StrategicItem15[]=[];
      for(const [index,item] of edit.values.inventory.entries()){
        const originalItemId=item.originalItemId;
        if(!originalItemId||!isPhysical15(originalItemId))continue;
        // A rename or an HP change must never mint another copy or sever the WAD link.
        const existing=owned.find(x=>x.originalItemId===originalItemId&&
          (item.instanceId?x.id===item.instanceId:x.originalOwnerId===edit.characterId&&x.sourceIndex===index));
        if(existing&&replacements.some(r=>r.id===existing.id))throw Error('Duplicate physical item in editor.');
        replacements.push({
          ...(existing??{id:`editor-${i+1}-${index}`,ownerId:edit.characterId,originalOwnerId:edit.characterId,
            originalItemId,sourceIndex:index,consumed:false}),
          charges:item.charges,worn:!!item.slot,
        });
      }
      p.instances=[...p.instances.filter(x=>x.ownerId!==edit.characterId||x.consumed),...replacements];
    } else if(edit.values===null && p.editorBackups?.some((b)=>b.characterId===edit.characterId)) {
      const backup=p.editorBackups.find((b)=>b.characterId===edit.characterId)!;
      // Restore only hidden originals. Consumption, transfers and new campaign
      // finds since the override are authoritative even after an editor reset.
      p.instances=p.instances.filter(x=>x.ownerId!==edit.characterId||!x.id.startsWith('editor-')||x.originalOwnerId!==edit.characterId);
      for(const original of backup.instances)
        if(!p.instances.some(x=>x.id===original.id))p.instances.push(structuredClone(original));
      p.editorBackups=p.editorBackups.filter((b)=>b.characterId!==edit.characterId);
    }
  }
  if(revisions.length) p.editorRevision=revisions.length;
}
// Ordinary campaign orders need only the relics. Materialize a personal pack
// once, on its first operation, so empty slots cannot resurrect consumed copies.
function untrackedPack(s:State,sc:Scenario,id:string){
  const inv=s.courtActions15?.state.strategicItems;
  if(inv?.packs?.includes(id)||inv?.editorBackups?.some(b=>b.characterId===id))return [];
  return initialStrategicItems15(sc,true).filter(i=>i.originalOwnerId===id&&!STRATEGIC_ITEMS15[i.originalItemId]);
}
export function openPack15(s:State,sc:Scenario,id:string){
  const inv=s.courtActions15!.state.strategicItems!;
  if(inv.packs?.includes(id))return;
  inv.instances=[...inv.instances,...untrackedPack(s,sc,id)];
  inv.packs=[...inv.packs??[],id];
}
export function characterItems15(s: State, sc: Scenario, characterId: string) {
  return [...s.courtActions15?.state.strategicItems?.instances ?? initialStrategicItems15(sc),...untrackedPack(s,sc,characterId)].filter(
    (i) => i.ownerId === characterId && !i.consumed,
  );
}
/** Runtime-only: absent projection means historical item-free rules during semantic replay. */
export function hasStrategicItem15(
  s: Pick<State, 'courtActions15'>,
  characterId: string,
  itemId: number,
) {
  return (
    !characterDeceased15(s, characterId) &&
    !!s.courtActions15?.state.strategicItems?.instances.some(
      (i) =>
        i.ownerId === characterId &&
        !i.consumed &&
        i.originalItemId === itemId &&
        (!STRATEGIC_ITEMS15[itemId]?.worn || i.worn === true),
    )
  );
}
export function rulerHasItem15(
  s: Pick<State, 'courtActions15'> & { realms: readonly { id: string; regentId?: string }[] },
  realmId: string,
  itemId: number,
) {
  const ruler = s.realms.find((r) => r.id === realmId)?.regentId;
  return !!ruler && hasStrategicItem15(s, ruler, itemId);
}
export function itemBloodlineBonus15(s: State, characterId: string) {
  return [
    [110, 25],
    [113, 70],
    [114, 30],
    [120, 10],
    [121, 5],
  ].reduce((n, [id, value]) => n + (hasStrategicItem15(s, characterId, id!) ? value! : 0), 0);
}
export function transportItemSupport15(s: State, characterId: string) {
  const item = s.courtActions15?.state.strategicItems?.instances.find(
    (i) =>
      i.ownerId === characterId &&
      i.originalItemId === 124 &&
      hasStrategicItem15(s, characterId, 124),
  );
  return item
    ? {
        instanceId: item.id,
        sourceLevel: 0,
        rpPerUnit: 1,
        // ACTNMENU.CPP:6571 sets modLevel=15 but the destination test still uses `level`;
        // no range modifier is applied without verified effect.
        minimumRangeLevel: null,
        remainingCharges: item.charges,
        originalCDUses: 10,
        castAvailable: item.charges !== null && item.charges > 0,
      }
    : null;
}
export function itemConstructionCost15(
  s: State,
  characterId: string,
  amount: bigint,
  fortify = false,
) {
  const discount =
    hasStrategicItem15(s, characterId, 109) || (fortify && hasStrategicItem15(s, characterId, 126));
  // Never undercharge a nonrepresentable fraction of the exact monetary unit.
  return goldUnits(discount ? (amount * 3n + 3n) / 4n : amount);
}
export function itemOpportunity15(
  s: State,
  sc: Scenario,
  realmId: string,
  characterId: string,
  order: DevelopmentOrder15,
): ItemOpportunity15 | undefined {
  if (
    rulingRegent(sc, realmId, s)?.id !== characterId ||
    ('opportunity' in order && order.opportunity === 'court')
  )
    return;
  const kinds =
    order.kind === 'forge-ley'
      ? [
          [104, 'forge'],
          [112, 'action'],
        ]
      : order.kind === 'cast-realm'
        ? [
            [105, 'magic'],
            [112, 'action'],
          ]
        : [[112, 'action']];
  for (const [originalItemId, kind] of kinds) {
    const item = s.courtActions15?.state.strategicItems?.instances.find(
      (i) =>
        i.ownerId === characterId &&
        i.originalItemId === originalItemId &&
        hasStrategicItem15(s, characterId, i.originalItemId),
    );
    if (!item) continue;
    const used = s.courtActions15!.state.orders.some(
      (o) =>
        o.status !== 'released' &&
        o.quote.seasonIndex === s.turn &&
        o.quote.itemOpportunity &&
        (o.quote.itemOpportunity.instanceId === item.id ||
          (o.quote.realmId === realmId && o.quote.itemOpportunity.kind === kind)),
    );
    if (!used)
      return {
        instanceId: item.id,
        originalItemId: item.originalItemId,
        kind: kind as ItemOpportunity15['kind'],
      };
  }
}
export function modifyItemQuote15(
  s: State,
  a: { characterId: string },
  order: DevelopmentOrder15,
  q: DevelopmentQuote15,
) {
  const notes: string[] = [];
  const bonusItem =
    order.kind === 'agitate'
      ? 118
      : order.kind === 'contest' || order.kind === 'restore-holding'
        ? 238
        : order.kind === 'investiture'
          ? 119
          : null;
  if (bonusItem && hasStrategicItem15(s, a.characterId, bonusItem)) {
    for (const t of q.targets) t.intrinsicBonus = (t.intrinsicBonus ?? 0) + 5;
    notes.push(`${STRATEGIC_ITEMS15[bonusItem]!.name}: +5`);
  }
  if (['build-road', 'build-palace', 'fortify'].includes(order.kind)) {
    const before = q.gold;
    q.gold = itemConstructionCost15(s, a.characterId, q.gold, order.kind === 'fortify');
    for (const t of q.targets)
      t.gold = itemConstructionCost15(s, a.characterId, t.gold, order.kind === 'fortify');
    if (q.gold !== before) notes.push('Construction relic: −25% GB; progress unchanged');
  }
  if (q.itemOpportunity)
    notes.push(
      `${STRATEGIC_ITEMS15[q.itemOpportunity.originalItemId]!.name}: seasonal ${q.itemOpportunity.kind} allowance`,
    );
  if (
    order.kind === 'cast-realm' &&
    order.spellId === 'scry' &&
    hasStrategicItem15(s, a.characterId, 128)
  )
    notes.push(
      "Danica's Crystal: passive troop sight; ordinary Scry requirements, fees and distance rolls remain",
    );
  return { ...q, itemRulesVersion: 1 as const, itemModifiers: notes };
}
export function strategicItemCharacter15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  realmId: string,
  characterId: string,
) {
  if (!characterActor35(b, sc, s, realmId, characterId).eligible) return false;
  return !s.realms.some(
    (r) =>
      r.id !== realmId &&
      !r.eliminated &&
      r.controller !== 'passive' &&
      !r.lieutenantOf &&
      !r.incorporatedInto &&
      rulingRegent(sc, r.id, s)?.id === characterId,
  );
}
export function reduceStrategicItem15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  r: Extract<CourtRequest15, { kind: 'strategic-item' }>,
) {
  if (s.courtActions15!.state.orders.some((o) => ['reserved', 'committed'].includes(o.status)))
    throw Error('Finish or release pending orders before changing personal items');
  openPack15(s,sc,r.authorization.characterId);
  const item = s.courtActions15!.state.strategicItems!.instances.find((i) => i.id === r.instanceId);
  if (!item || item.consumed || item.ownerId !== r.authorization.characterId)
    throw Error('Only the actual item owner may use or transfer it');
  if (!strategicItemCharacter15(s, sc, b, r.authorization.realmId, item.ownerId))
    throw Error('Living authorized item owner required');
  if (r.operation.kind === 'use') {
    if (item.originalItemId !== 132) throw Error('This item has no supported strategic Use power');
    const sheet = character35(b.characters!, item.ownerId, s),
      magic = casting35(sheet);
    if (!magic.approved || !magic.classes.some((c) => c.classId === 'wizard' && c.level > 0))
      throw Error('The original realm tome requires an actual reviewed Wizard');
    const known = knownRealmSpells15(s, sheet);
    const catalogue = PC_REALM_SPELLS.filter(
      (x) => x.originalItemId! >= 192 && x.originalItemId! <= 203,
    ).sort((a, b) => a.originalItemId! - b.originalItemId!);
    let chosen = catalogue[randomInt(s, 0, catalogue.length - 1)]!;
    if (known.includes(chosen.id)) chosen = catalogue[randomInt(s, 0, catalogue.length - 1)]!;
    if (!known.includes(chosen.id))
      s.courtActions15!.state.strategicItems!.learnedSpells.push({
        characterId: item.ownerId,
        spellId: chosen.id,
        originalItemId: chosen.originalItemId!,
        instanceId: item.id,
      });
    item.consumed = true;
  } else if (r.operation.kind === 'quick') {
    const slot=r.operation.slot;
    if(slot&&(courtRing15(item.originalItemId)||!itemSlot15(item.originalItemId)&&(!itemUse15(item.originalItemId)||!item.charges)))throw Error('This item has no personal action.');
    for(const i of s.courtActions15!.state.strategicItems!.instances)if(i.ownerId===item.ownerId&&i.quick===slot)delete i.quick;
    if(slot)item.quick=slot;else delete item.quick;
  } else if (r.operation.kind === 'drop') {
    if(item.worn)throw Error('Remove equipment before discarding it.');
    item.consumed=true;delete item.quick;
  } else if (r.operation.kind === 'wear') {
    const slot=itemSlot15(item.originalItemId);
    if (!slot)
      throw Error('This relic is passive while held; no strategic activation exists');
    const hero=character35(b.characters!,item.ownerId,s).reconstruction;
    if(r.operation.worn&&(!hero||!gearAllowed15(item.originalItemId,hero.levels.map(l=>l.classId),hero.race)))
      throw Error('This class cannot equip this item.');
    if (item.worn === r.operation.worn) throw Error('Item already has this worn status');
    if (
      r.operation.worn &&
      s.courtActions15!.state.strategicItems!.instances.filter(
        (i) => i.ownerId === item.ownerId && i.worn === true && !i.consumed && itemSlot15(i.originalItemId)===slot,
      ).length >= (slot==='ring'?2:1)
    )
      throw Error(slot==='ring'?'Two worn rings is the original limit':'Remove the current '+slot+' first.');
    item.worn = r.operation.worn;
  } else {
    if (item.worn === true) throw Error('Remove a worn ring before giving it');
    if (
      r.operation.recipientId === item.ownerId ||
      !strategicItemCharacter15(s, sc, b, r.authorization.realmId, r.operation.recipientId)
    )
      throw Error('A distinct living character serving this domain is required');
    delete item.quick;
    item.ownerId = r.operation.recipientId;
    // Preserve the same instance, unknown/known charges and imported source relationship.
  }
}

/** CD trophies, counted once by type across living regent/lieutenant deployments. */
export function itemEmpirePoints15(s: State, realmId: string) {
  const owners = new Set(
    (s.characters ?? [])
      .filter((c) => c.realmId === realmId && c.regentId && !characterDeceased15(s, c.regentId))
      .map((c) => c.regentId!),
  );
  const ruler = s.realms.find((r) => r.id === realmId)?.regentId;
  if (ruler && !characterDeceased15(s, ruler)) owners.add(ruler);
  const items = new Set(
    s.courtActions15?.state.strategicItems?.instances
      .filter(
        (i) =>
          !i.consumed &&
          ((i.originalItemId >= 104 && i.originalItemId <= 128) ||
            i.originalItemId === 233 ||
            i.originalItemId === 238) &&
          owners.has(i.ownerId),
      )
      .map((i) => i.originalItemId),
  );
  return [...items].reduce(
    (n, id) =>
      n +
      (id === 233 ? 110 : id === 122 ? 60 : id === 113 || id === 119 ? 30 : id === 108 ? 20 : 10),
    0,
  );
}
export function recordCrystalSight15(s: State) {
  const p = s.courtActions15?.state.strategicItems;
  if (!p || !s.domainTurn) return;
  for (const r of s.realms.filter(
    (r) => !r.eliminated && r.controller !== 'passive' && rulerHasItem15(s, r.id, 128),
  )) {
    const known = new Set(p.sightings.filter((x) => x.realmId === r.id).map((x) => x.unitId));
    for (const a of s.armies.filter((a) => a.realmId !== r.id))
      for (const u of a.units)
        if (!known.has(u.id)) {
          p.sightings.push({
            realmId: r.id,
            unitId: u.id,
            characterId: r.regentId!,
            season: s.turn,
            round: s.domainTurn.round,
          });
          known.add(u.id);
        }
  }
}
