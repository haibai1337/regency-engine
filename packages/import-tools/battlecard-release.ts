import decisions from './art-selections.json' with { type: 'json' };
import hashes from './battlefield-roster-hashes.json' with { type: 'json' };

// The review tools can select later candidates. A new pack pin alone must never
// promote one to the campaign or replace the strategic illustrations.
const release = decisions.battlefieldRosterCards;
export const approvedBattleCards =
  release.status === 'approved' &&
  release.scope === 'initial-release' &&
  release.automaticAdoption === false &&
  release.contentSha256 === hashes.cards
    ? release
    : undefined;
