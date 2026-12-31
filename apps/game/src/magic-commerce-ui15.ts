import {
  casting35,
  character35,
  characterSpellAccess35,
  economicHoldingGroups15,
  guildCapacity15,
  holdingContact15,
  activeHoldingLevel15,
  realmSpellSupport15,
  sourceAccess15,
  type Birthright15Campaign as State,
  type Scenario,
  type CharacterOverlays35,
} from '../../../packages/core';

/** Warn about possible opposition without disclosing unseen armies in the province. */
export function summonConsequences15(sc: Scenario, grievanceRealmId?: string) {
  const owner = sc.realms.find((r) => r.id === grievanceRealmId);
  const grievance = owner ? `${owner.name} gains a grievance. No war is declared. ` : '';
  return `${grievance}Any non-allied troops here fight at the end of the round.`;
}

/** Read-only projection of existing aggregate Guild capacity, including saved reservations. */
export function guildEndpoints15(s: State) {
  return economicHoldingGroups15(s.holdings)
    .filter((g) => g.type === 'guild' && g.activeLevel > 0n)
    .map((g) => {
      const ids = g.records.map((r) => r.id);
      const used = s.tradeRoutes.filter(
        (r) =>
          r.contract15 &&
          !['terminated', 'destroyed'].includes(r.status ?? '') &&
          [r.guildId, r.contract15.otherGuildId].some((id) => !!id && ids.includes(id)),
      ).length;
      const reserved = (s.courtActions15?.state.orders ?? []).filter(
        (o) =>
          ['reserved', 'committed'].includes(o.status) &&
          o.quote.extension?.kind === 'trade' &&
          [o.quote.extension.fromHoldingId, o.quote.extension.toHoldingId].some((id) =>
            ids.includes(id),
          ),
      ).length;
      return {
        ...g,
        id: g.records[0]!.id,
        used,
        reserved,
        capacity: guildCapacity15(g.activeLevel),
      };
    });
}

/** Mirrors no pricing or casting rules: uses approved entitlement, casting facts and access resolver. */
export function spellAvailability15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  realm: string,
  actor: string,
  province: string,
  spellId: string,
) {
  const spell = sc.spells.find((sp) => sp.id === spellId);
  if (!spell)
    return {
      level: 0,
      reason: 'No supported realm definition; inspect the original entry in the Spellbook.',
      known: false,
      access: undefined,
    };
  const entitlement = characterSpellAccess35(b, sc, s, realm, actor, spellId);
  const facts = casting35(character35(b.characters!, actor, s));
  const level = ['sierra-monster-inventory', 'editor-override'].includes(
    entitlement.access?.basis ?? '',
  )
    ? entitlement.access!.effectiveCastingLevel
    : Math.max(
        0,
        ...facts.classes
          .filter((c) =>
            spell.holding === 'source'
              ? c.classId === 'wizard'
              : ['cleric', 'ranger', 'paladin'].includes(c.classId),
          )
          .map((c) => c.casterLevel),
      );
  let access: ReturnType<typeof sourceAccess15> | undefined;
  let reason = realmSpellSupport15(sc, spellId).reason;
  if (!reason && (!entitlement.eligible || entitlement.access?.scope !== 'realm'))
    reason = 'This character has no current realm-spell entitlement.';
  if (!reason && level < (spell.casterLevel ?? 1))
    reason = `Requires caster level ${spell.casterLevel ?? 1}.`;
  if (!reason && province) {
    if (spell.holding === 'source') {
      try {
        access = sourceAccess15(s, sc, realm, province, spell.minLevel);
      } catch (e) {
        reason = (e as Error).message;
      }
    } else if (
      !s.holdings.some(
        (h) =>
          h.realmId === realm &&
          h.provinceId === province &&
          h.type === 'temple' &&
          holdingContact15(h) &&
          activeHoldingLevel15(h) >= spell.minLevel,
      )
    )
      reason = `Requires an own uncontested Temple ${spell.minLevel} here.`;
  }
  return { level, reason, access, known: entitlement.access?.eligible === true };
}

export const realmSpellNotes15: Record<string, string> = {
  alchemy:
    'Convert each RP into one GB. The casting fee is charged once; the quantity must be positive.',
  'death-plague':
    'Permanently reduce each selected populated province by one level. Excess Law, Guild and Temple levels are also reduced.',
  demagogue:
    'Raise or lower loyalty by one grade in the selected provinces. Current loyalty limits apply.',
  'dispel-realm-magic':
    'Counter a real active realm effect here. RP matches that effect’s recorded cost; this is not a new resistance field.',
  'divine-dispel':
    'Counter a real active realm effect here using local Temple power and its recorded RP cost.',
  'legion-of-the-dead':
    'Raise one permanent Skeleton unit per wizard level above six. Skeletons cost no upkeep. You can cast in foreign provinces without declaring war.',
  'mass-destruction':
    'Destroy selected foreign military units in this province. The caster level limits the number of targets.',
  raze: 'Reduce a real castle by the selected positive number of levels. Each level has its own casting cost.',
  scry: 'Gather a paid intelligence report. Actual observations are revealed after casting.',
  stronghold:
    'Create a level-one wizard tower, or improve an owned fort here by one level, within province and fort capacity.',
  summoning:
    'Summon permanent units of different unlocked types, one per three wizard levels. Ordinary upkeep applies. You can cast in foreign provinces without declaring war.',
  transport:
    'Move units of one realm to another province holding your Source. Range, war, passage and wards are checked. Unwilling units cost double RP; a destination engagement waits until the round ends.',
  warding:
    'Prevent enemy entry and exit through the end of the next domain turn. Select adjacent additional provinces within the caster’s limit.',
  'bless-army':
    'Permanently improve selected own units’ offense by one until dispelled or lost. Existing blessings do not stack.',
  'bless-land':
    'Maximum province, Guild and Temple income at the next eligible Maintenance collection. A local Temple reduces the province RP cost to a minimum of one.',
  blight:
    'Minimum province, Guild and Temple income at the next eligible Maintenance collection. A local Temple reduces the province RP cost to a minimum of one.',
  'honest-dealing':
    'Prevent Agitate and Espionage and apply minimum Guild income through the next domain-turn boundary.',
};
