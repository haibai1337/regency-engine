import type { Army, StoredCampaign } from './schema';

type StackState = Pick<StoredCampaign, 'armies' | 'characters'>;
export const STACK_CAPACITY = 15;
export const stackSize = (army: Army) => army.units.length + (army.characterIds?.length ?? 0);
export function stackCharacters(state: StackState, army: Army) {
  return (army.characterIds ?? []).flatMap(
    (id) => state.characters?.find((c) => c.id === id) ?? [],
  );
}
/** New campaign only. Join local deployments without moving them or changing imported units.
 * The regent goes first so an alternate ruler gets the same priority in a crowded stack. */
export function groupStartingOfficers(state: StackState, rulers: ReadonlySet<string>) {
  const members = new Set(state.armies.flatMap(a => a.characterIds ?? []));
  const officers = (state.characters ?? []).filter(c => c.regentId && !members.has(c.id))
    .sort((a, b) => Number(rulers.has(b.regentId!)) - Number(rulers.has(a.regentId!)));
  for (const officer of officers) {
    const local = (a: Army) => a.realmId === officer.realmId && a.provinceId === officer.provinceId;
    let army = state.armies.find(a => local(a) && stackSize(a) < STACK_CAPACITY);
    if (!army) {
      // A single unattached character already acts as an independent stack.
      const solo = strategicStacks(state).find(a => a.characterIds?.includes(officer.id));
      if (!solo || !officers.some(c => c !== officer && !members.has(c.id) &&
        c.realmId === officer.realmId && c.provinceId === officer.provinceId)) continue;
      army = solo;
      state.armies.push(army);
    } else {
      (army.characterIds ??= []).push(officer.id);
    }
    members.add(officer.id);
  }
}

/** Unattached deployments already are one-member stacks. Reading them never migrates a save. */
export function strategicStacks(state: StackState): Army[] {
  const attached = new Set(state.armies.flatMap((a) => a.characterIds ?? []));
  const ids = new Set(state.armies.map((a) => a.id));
  return [
    ...state.armies,
    ...(state.characters ?? [])
      .filter((c) => !attached.has(c.id))
      .map((c) => {
        const base = `character-stack-${c.id.slice(0, 75)}`;
        let id = base,
          collision = 0;
        while (ids.has(id)) id = `${base}-solo-${++collision}`;
        ids.add(id);
        return {
          id,
          realmId: c.realmId,
          provinceId: c.provinceId,
          units: [],
          characterIds: [c.id],
          moved: false,
        };
      }),
  ];
}
export function strategicArmy(state: StackState, id: string) {
  return state.armies.find((a) => a.id === id) ?? strategicStacks(state).find((a) => a.id === id);
}
export function materializeStack(state: StackState, id: string): Army {
  const existing = state.armies.find((a) => a.id === id);
  if (existing) return existing;
  const stack = strategicArmy(state, id);
  if (!stack) throw Error('Choose an existing strategic stack.');
  state.armies.push(stack);
  return stack;
}
export function detachStackCharacter(state: StackState, id: string) {
  for (const a of state.armies) {
    if (!a.characterIds?.includes(id)) continue;
    a.characterIds = a.characterIds.filter((member) => member !== id);
    if (!a.characterIds.length) delete a.characterIds;
  }
  state.armies = state.armies.filter((a) => stackSize(a));
}
/** Keep actual deployments aligned after marches/retreats; never alter personal sheets. */
export function syncStackCharacters(state: StackState) {
  for (const army of state.armies) {
    if (!army.characterIds) continue;
    army.characterIds = army.characterIds.filter((id) =>
      state.characters?.some((c) => c.id === id && c.realmId === army.realmId),
    );
    if (!army.characterIds.length) delete army.characterIds;
    for (const c of stackCharacters(state, army)) c.provinceId = army.provinceId;
  }
  state.armies = state.armies.filter((a) => stackSize(a) > 0);
}
