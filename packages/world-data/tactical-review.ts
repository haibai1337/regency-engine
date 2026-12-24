import characters from './anuire-characters15.json';
import { NAVIGATION_FINGERPRINT } from '../core/tactical-movement';
import { COMBAT_PROFILES, type CombatEncounter } from '../core/tactical-combat';
import { tacticalLayout, type TacticalSceneId } from '../core/tactical-terrain';
import type { TacticalCharacter } from '../core/tactical-character-state';
import { availableBattleSpells } from '../core/tactical-magic';

/** Authored isolated placement/loadout, not a recovered battle or campaign roster. */
export function combatReviewEncounter(seed = 1997): Extract<CombatEncounter, { version: 1 }> {
  const rogr = characters.records.find((r) => r.id === 'anuire-regent-035')!;
  if (!rogr?.reconstruction) throw Error('Reviewed Rogr character sheet is missing');
  const level = rogr.reconstruction.levels.filter((l) => l.classId === 'wizard').length;
  if (
    rogr.completion !== 'complete' ||
    level !== 3 ||
    !rogr.reconstruction.spellbook.some((s) => s.spell === 'magic missile')
  )
    throw Error('Reviewed Rogr caster inputs changed; requalify the fixture.');
  return {
    version: 1,
    id: 'review:BATLP0-combat',
    navigation: NAVIGATION_FINGERPRINT,
    seed,
    units: [1, 3, 11, 13].map((cell, i) => ({
      id: `combat-${i < 2 ? 'home' : 'away'}-${(i % 2) + 1}`,
      sourceUnitId: `review:archers:${i}`,
      profile: 3,
      side: i < 2 ? 'home' : 'away',
      cell,
      strength: 15,
      caster: i === 0 ? { id: 'anuire-regent-035', wizardLevel: 3, prepared: [137] } : undefined,
    })),
  };
}

/** Six field units and one infantry reserve per side, authored for qualification.
 * Cell and sourceUnitId remain isolated identities, never campaign records. */
export function mixedCombatReviewEncounter(seed = 1997): Extract<CombatEncounter, { version: 2 }> {
  const caster = combatReviewEncounter(seed).units[0]!.caster;
  return {
    version: 2,
    id: 'review:BATLP0-mixed-combat',
    navigation: NAVIGATION_FINGERPRINT,
    seed,
    units: (['home', 'away'] as const).flatMap((side) =>
      ([1, 3, 9, 1] as const).map((profile, i) => ({
        id: `mixed-${side}-${i + 1}`,
        sourceUnitId: `review:${side}:icon-${profile}:${i}`,
        profile,
        side,
        cell: (side === 'home' ? 0 : 10) + [0, 2, 4, 1][i]!,
        strength: 15,
        disposition: i === 3 ? ('reserve' as const) : ('field' as const),
        caster: side === 'home' && i === 1 ? caster : undefined,
      })),
    ),
  };
}

export type RosterBattle = Extract<CombatEncounter, { version: 4 }>;
export type TerrainBattle = Extract<CombatEncounter, { version: 5 }>;
export type CharacterBattle = Extract<CombatEncounter, { version: 6 }>;
export type AdvancedBattle = Extract<CombatEncounter, { version: 7 }>;
export type FieldBattle = TerrainBattle | CharacterBattle | AdvancedBattle;
export type ReviewAttachment = CharacterBattle['attachments'][number];
export type RosterSlot = { profile: number; strength: number; reserve: boolean; cell?: number };
export type ReviewArmies = Record<'home' | 'away', (RosterSlot | null)[]>;

/** US STRDAT 2111–2126, grouped by battlefield family. */
export const tacticalSceneNames: Record<TacticalSceneId, string> = {
  BATLW0: 'Open Field',
  BATLW1: 'Partial Woods',
  BATLW2: 'River Banks',
  BATLW3: 'Heavily Wooded',
  BATLM0: 'Open Field',
  BATLM1: 'Rugged Hills',
  BATLM2: 'River Banks',
  BATLM3: 'Mountainous',
  BATLP0: 'Open Plains',
  BATLP1: 'Obstructions',
  BATLP2: 'River Banks',
  BATLP3: 'Swampy Ground',
  BATLS0: 'Open Field',
  BATLS1: 'Deep Waters',
  BATLS2: 'Open Swamp',
  BATLS3: 'Swampy Forest',
};

export function reviewSlotCell(side: 'home' | 'away', slot: number) {
  return (side === 'home' ? 0 : 10) + [2, 0, 4, 1][slot]!;
}

/** Authored review examples. Only the core profile determines stats and eligibility. */
export function reviewArmies(home = [5, 16, 8, 18], away = [22, 23, 19, 26]): ReviewArmies {
  const slots = (profiles: number[]) =>
    Array.from({ length: 4 }, (_, i) => {
      const profile = profiles[i];
      return profile
        ? { profile, strength: COMBAT_PROFILES[profile]!.healthy, reserve: i === 3 }
        : null;
    });
  return { home: slots(home), away: slots(away) };
}

/** Opposing slots share a lane. A single pair faces off in the centre.
 * The slot ID remains fixed when earlier slots are empty or held back. */
export function rosterCombatReviewEncounter(armies = reviewArmies(), seed = 1997): RosterBattle {
  return {
    version: 4,
    id: 'review:BATLP0-roster',
    navigation: NAVIGATION_FINGERPRINT,
    seed,
    defenderSide: 'away',
    units: (['home', 'away'] as const).flatMap((side) =>
      armies[side].flatMap((slot, i) =>
        slot
          ? [
              {
                id: `roster-${side}-${i + 1}`,
                sourceUnitId: `review:${side}:icon-${slot.profile}:${i}`,
                profile: slot.profile,
                side,
                cell: reviewSlotCell(side, i),
                strength: slot.strength,
                disposition: slot.reserve ? ('reserve' as const) : ('field' as const),
              },
            ]
          : [],
      ),
    ),
  };
}

/** Terrain uses the same authored slots and identities. Versions 5 onward accept custom
 * back-row placement. The core validates all field and reserve cells. */
export function terrainCombatReviewEncounter(
  scene: TacticalSceneId,
  armies = reviewArmies(),
  seed = 1997,
): TerrainBattle {
  const roster = rosterCombatReviewEncounter(armies, seed);
  return {
    ...roster,
    version: 5,
    id: `review:${scene}-terrain`,
    scene,
    navigation: tacticalLayout(scene).navigation,
    units: roster.units.map((unit) => ({
      ...unit,
      cell: armies[unit.side][Number(unit.id.at(-1)) - 1]?.cell ?? unit.cell,
    })),
  };
}

/** Authored pairings of real reference sheets. Availability and counts come
 * from the same resolver used to validate an edited v6 preparation. */
export function reviewCommanders(battle: TerrainBattle, people: readonly TacticalCharacter[]) {
  const caster = people.find(p => p.id === 'anuire-regent-035' && availableBattleSpells(p).length)
    ?? people.find(p => availableBattleSpells(p).length);
  const opponent = people.find(p => p.id === 'anuire-regent-001' && p.id !== caster?.id)
    ?? people.find(p => p.id !== caster?.id);
  if (!caster || !opponent) throw Error('A qualified caster and an opposing commander are required.');
  return [caster, opponent].map((character, i): ReviewAttachment => ({
    unit: battle.units.find(u => u.side === (i === 0 ? 'home' : 'away') && u.disposition !== 'reserve')!.id,
    character,
    prepared: availableBattleSpells(character),
  }));
}

export function characterCombatReviewEncounter(
  battle: TerrainBattle, attachments: ReviewAttachment[],
): CharacterBattle {
  return {
    ...battle,
    version: 6,
    id: `review:${battle.scene}-characters`,
    attachments,
  };
}

export function advancedCombatReviewEncounter(
  battle: TerrainBattle, attachments?: ReviewAttachment[],
): AdvancedBattle {
  return {
    ...battle,
    version: 7,
    id: `review:${battle.scene}-ai`,
    ...(attachments?.length ? { attachments } : {}),
  };
}

/** An isolated exhibition. The two archer companies share icon 3, not an
 * identity. Every other profile appears once and all use full strength. */
export function mountainBattleReview(people: TacticalCharacter[]): AdvancedBattle {
  const scene = 'BATLM3';
  const profiles = {
    home: [8, 3, 5, 16, 17, 1, 2, 4, 6, 7, 9, 11, 15, 18, 19],
    away: [22, 21, 26, 3, 29, 10, 12, 13, 14, 20, 23, 24, 25, 27, 28],
  };
  const units = (['home', 'away'] as const).flatMap((side) =>
    profiles[side].map((profile, i) => {
      const id = side + '-' + String(i + 1).padStart(2, '0');
      return {
        id, side, profile, sourceUnitId: 'review:mountains:' + id,
        cell: (side === 'home' ? 0 : 10) + i % 5,
        strength: COMBAT_PROFILES[profile]!.healthy,
        disposition: i < 5 ? 'field' as const : 'reserve' as const,
      };
    }),
  );
  const officer = (unit: string, id: string) => {
    const character = people.find((c) => c.id === id && c.role === 'lieutenant' && c.origin === 'reference');
    if (!character) throw Error('Missing lieutenant for the mountain battle: ' + id);
    const prepared = availableBattleSpells(character);
    if (!prepared.length) throw Error('No battle spells for ' + character.name);
    return { unit, character, prepared };
  };
  return {
    version: 7, id: 'review:BATLM3-mountain-battle', scene,
    navigation: tacticalLayout(scene).navigation, seed: 1997, defenderSide: 'away',
    units,
    attachments: [
      officer('home-02', 'anuire-regent-028'),
      officer('away-04', 'anuire-regent-032'),
      officer('home-12', 'anuire-regent-004'),
      officer('away-09', 'anuire-regent-062'),
    ],
  };
}

export function reviewArmiesFromEncounter(encounter: RosterBattle | FieldBattle): ReviewArmies {
  const armies = reviewArmies([], []);
  for (const unit of encounter.units) {
    armies[unit.side][Number(unit.id.at(-1)) - 1] = {
      profile: unit.profile,
      strength: unit.strength,
      reserve: unit.disposition === 'reserve',
      ...(encounter.version !== 4 ? { cell: unit.cell } : {}),
    };
  }
  return armies;
}
