import {
  characterEdit,
  recruitCandidateProblem15,
  rulingRegent,
  type Birthright15Campaign as State,
  type Scenario,
  type CharacterOverlays35,
} from '../../../packages/core';
import type { OriginalAssets } from './original-assets';
import { CharacterPortrait } from './CharacterPortrait';
import { SierraChoiceList15 } from './SierraChoiceList15';

export function RecruitLieutenant15({
  state: s,
  scenario: sc,
  overlays: b,
  pack,
  realmId,
  characterId,
  onChange,
  onOpen,
}: {
  state: State;
  scenario: Scenario;
  overlays: CharacterOverlays35;
  pack: OriginalAssets;
  realmId: string;
  characterId: string;
  onChange: (id: string) => void;
  onOpen: () => void;
}) {
  const roster = s.courtActions15!.state.characterProgress?.rosters.find(
    (r) => r.realmId === realmId && r.season === s.turn,
  );
  const candidate = sc.regents?.find((c) => c.id === characterId);
  return (
    <section aria-label="Recruit Lieutenant">
      <p>
        Recruit a named lieutenant for a one-time fee equal to their highest original class level in
        GB. Uses one standard and the acting ruler's personal opportunity. Personal bodyguards
        accompany the officer; lieutenants require no recurring wages.
      </p>
      {!roster ? (
        <button onClick={onOpen}>View this season's candidates</button>
      ) : (
        <>
          <SierraChoiceList15 label="Available lieutenants" value={characterId} onChange={onChange}
            choices={roster.characterIds.map((id) => {
                const c = sc.regents!.find((c) => c.id === id)!;
                const reason = recruitCandidateProblem15(s, sc, b, realmId, id);
                return { id, label: characterEdit(s, id)?.name ?? c.name, detail: `${c.classes?.map((c) => `${c.type} ${c.level}`).join(' / ')} · ${Math.max(...(c.classes ?? []).map((c) => c.level))} GB`, reason };
              })} />
          {!roster.characterIds.length && (
            <p>
              No eligible applicants this season. Offers are retained when this window is reopened.
            </p>
          )}
        </>
      )}
      {candidate && (
        <div className="br15-person">
          <CharacterPortrait pack={pack} state={s} character={candidate} className="br15-portrait" />
          <p>
            {characterEdit(s, candidate.id)?.name ?? candidate.name} · {Math.max(...candidate.classes!.map((c) => c.level))} GB hiring fee.
            Serves {rulingRegent(sc, realmId, s)?.name}; uses their own skills, bloodline and known
            spells.
          </p>
        </div>
      )}
    </section>
  );
}
