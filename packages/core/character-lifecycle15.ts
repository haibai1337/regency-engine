/** Shared runtime availability; immutable character sheets and their inventory stay intact. */
type LifeState = {
  courtActions15?: {
    state: {
      characterProgress?: { hires: readonly { characterId: string; realmId: string; deploymentId: string; season: number }[] };
      intelligence?: {
        deaths: readonly {
          characterId: string;
          realmId?: string;
          successorId?: string;
          season?: number;
        }[];
      };
    };
  };
};
export function characterHired15(s: LifeState, realmId: string, characterId: string, season=Infinity) {
  return s.courtActions15?.state.characterProgress?.hires.some((h) =>
    h.realmId === realmId && h.characterId === characterId && h.season <= season) ?? false;
}
export function characterDeceased15(s: LifeState, id: string) {
  return s.courtActions15?.state.intelligence?.deaths.some((d) => d.characterId === id) ?? false;
}
export function characterSucceeded15(
  s: LifeState,
  realmId: string,
  characterId: string,
  season = Infinity,
) {
  return (
    s.courtActions15?.state.intelligence?.deaths.some(
      (d) =>
        d.realmId === realmId && d.successorId === characterId && (d.season ?? Infinity) <= season,
    ) ?? false
  );
}
export function rulerDeceased15(
  s: LifeState,
  realm: { id: string; regentId?: string },
  scenario: { realms: readonly { id: string; regent: { id: string } }[] },
) {
  const id = realm.regentId ?? scenario.realms.find((r) => r.id === realm.id)?.regent.id;
  return !!id && characterDeceased15(s, id);
}
