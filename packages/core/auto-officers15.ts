import type { Army, StoredCampaign } from './schema';
import type { MilitaryVersion15 } from './court-actions-state15';
import { character35, derivedSheet35, type CharacterOverlays35 } from './character-sheets';
import { randomInt } from './random';

export type AutoOfficer15 = {
  characterId: string;
  ruler: boolean;
  protected: boolean;
  withTroops: boolean;
  defeated: boolean;
  outcome?: 'duel' | 'blocked-retreat' | 'severe' | 'light' | 'escaped' | 'safe' | 'teleport';
  teleported?: boolean;
  injury?: { hp: number; loss: number };
};

/** Scratch data for one accepted encounter. The Court rederives it on replay. */
export function autoBattle15(version: MilitaryVersion15, overlays?: CharacterOverlays35) {
  if (version < 5) return;
  return { version, overlays, officers: new Map<string, AutoOfficer15>(), sizes: new Map<string, number>() };
}
export type AutoBattle15 = NonNullable<ReturnType<typeof autoBattle15>>;

/** Report actual losses, including encirclement. An evacuated officer still lives. */
export function autoLoss15(auto: AutoBattle15, armies: readonly Army[]) {
  let opening = 0, remaining = 0;
  for (const army of armies) {
    opening += auto.sizes.get(army.id)!;
    remaining += army.units.length;
    for (const id of army.characterIds ?? []) {
      const { outcome } = auto.officers.get(id)!;
      if (outcome !== 'duel' && outcome !== 'blocked-retreat') remaining++;
    }
  }
  return Math.round(100 * (opening - remaining) / opening);
}

/** Same effective class and racial HD, HP override and injury owner as field combat. */
export function officerHealth15(state: StoredCampaign, overlays: CharacterOverlays35, id: string) {
  const sheet = character35(overlays.characters!, id, state);
  const stats = derivedSheet35(sheet);
  const maximum = stats?.hp ?? sheet.editorValues?.maximumHP ?? derivedSheet35(character35(overlays.characters!, id))?.hp;
  if (!maximum) throw Error('Missing Auto officer hit points.');
  // Clearing an HP field must not restore a known injury.
  const current = sheet.editorValues?.currentHP ?? state.characterEditor?.revisions.slice().reverse()
    .find(r => r.characterId === id && r.values?.currentHP != null)?.values?.currentHP ?? maximum;
  return { level: stats?.level ?? 0, maximum, current };
}

export function officerSurvival15(
  roll: number, { level, maximum, current }: ReturnType<typeof officerHealth15>,
  withTroops: boolean, held: boolean,
) {
  const penalty = current * 4 < maximum ? 4 : current * 2 < maximum ? 2 : 0;
  const total = roll + level + (withTroops ? 2 : -4) + (held ? 2 : 0) - penalty;
  if (roll === 20) return 'safe';
  if (roll === 1 || total <= 4) return 'duel';
  if (total < 10) return 'severe';
  if (total < 15) return 'light';
  return total < 20 ? 'escaped' : 'safe';
}

/** Called once per formation, after the last duel and the actual route search.
 * A failed escape overrides a nonlethal result, never a personal death. */
export function settleAutoFormation15(
  state: StoredCampaign, auto: AutoBattle15, army: Army, route: 'held' | 'retreat' | 'teleport' | 'blocked',
) {
  for (const id of army.characterIds ?? []) {
    const officer = auto.officers.get(id)!;
    if (officer.outcome) continue;
    if (officer.defeated && !officer.protected) {
      const health = officerHealth15(state, auto.overlays!, officer.characterId);
      officer.outcome = officerSurvival15(randomInt(state, 1, 20), health, officer.withTroops, route === 'held');
      if (officer.outcome === 'duel') continue;
      if (route !== 'blocked' && (officer.outcome === 'severe' || officer.outcome === 'light')) {
        const damage = Math.ceil(health.maximum / (officer.outcome === 'severe' ? 2 : 4));
        const loss = Math.min(damage, Math.max(0, health.current - 1));
        if (loss) officer.injury = { hp: health.current - loss, loss };
      }
    } else if (officer.defeated) officer.outcome = 'escaped';
    if (route === 'blocked') officer.outcome = 'blocked-retreat';
    else if (route === 'teleport') {
      officer.teleported = true;
      if (officer.outcome !== 'severe' && officer.outcome !== 'light') officer.outcome = 'teleport';
    }
    else if (route === 'retreat') officer.outcome ??= 'safe';
  }
}
