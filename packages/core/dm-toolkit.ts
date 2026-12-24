import type { StoredCampaign, Scenario } from './schema';
import { realmSelectable } from './domains';
import { toolkitState, type DMToolkit, type RealmControlMode } from './dm-toolkit-state';

export function toolkitRealmProblem(
  s: StoredCampaign,
  sc: Scenario,
  realmId: string,
  mode?: RealmControlMode,
): string | null {
  const r = s.realms.find((r) => r.id === realmId),
    def = sc.realms.find((r) => r.id === realmId);
  if (
    !r ||
    !def ||
    r.eliminated ||
    r.controller === 'passive' ||
    r.lieutenantOf ||
    r.incorporatedInto ||
    ['special', 'inactive'].includes(def.domainType ?? '')
  )
    return 'This domain has no independent playable action schedule.';
  if (mode === 'player' && !realmSelectable(sc, realmId, s.selectionMode))
    return 'PLAYER requires a selectable realm in this campaign’s faction access mode. DM control remains available.';
  return null;
}
export function changedToolkit(
  s: StoredCampaign,
  sc: Scenario,
  realmId: string,
  mode?: RealmControlMode,
): DMToolkit {
  const problem = toolkitRealmProblem(s, sc, realmId, mode);
  if (problem) throw Error(problem);
  const current = toolkitState(s) ?? { version: 1 as const, controls: [] };
  return {
    ...current,
    controls: mode
      ? [...current.controls.filter((c) => c.realmId !== realmId), { realmId, mode }].sort((a, b) =>
          a.realmId.localeCompare(b.realmId),
        )
      : [...current.controls],
    focusRealm: realmId,
  };
}
