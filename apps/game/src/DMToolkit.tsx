import { useState } from 'react';
import {
  isBirthright15Campaign,
  playerControls,
  toolkitControl,
  toolkitRealmProblem,
  toolkitState,
  type StoredCampaign,
  type Scenario,
  type RealmControlMode,
} from '../../../packages/core';
import { Modal } from './Modal';
import type { OriginalAssets } from './original-assets';
import { strategicMaterials } from './StrategicArt';

export function DMToolkit({
  state,
  scenario,
  pack,
  busy,
  change,
  onClose,
}: {
  state: StoredCampaign;
  scenario: Scenario;
  pack: OriginalAssets;
  busy: boolean;
  change: (realmId: string, mode?: RealmControlMode) => Promise<boolean>;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState('');
  const frozen = isBirthright15Campaign(state)
    ? !!state.courtActions15?.state.orders.some((o) =>
        ['reserved', 'committed'].includes(o.status),
      ) || !!state.courtActions15?.state.maintenance?.boundaries.some((m) => m.stage !== 'closed')
    : !!state.pendingDomainAction || state.seasonFlow?.phase === 'maintenance';
  return (
    <Modal
      title="Dungeon Master Toolkit"
      wide
      className="dm-toolkit"
      style={strategicMaterials(pack)}
      onClose={onClose}
    >
      <p>
        Assign each independent domain to PLAYER, DM CONTROL or COMPUTER. View a realm to focus its
        lands; human orders use that realm’s own action slot.
      </p>
      <p>
        <strong>Developer option · DM CONTROL</strong> allows unlimited supported actions and action resources. Hold Action ends its
        slot. Ownership, character abilities, geography, battles and seasonal upkeep retain their
        existing rules.
      </p>
      <p>
        The campaign’s victory and defeat remain tied to your founding domain. Autoplay runs all
        controlled realms through the existing AI.
      </p>
      {frozen && (
        <p role="status">Finish the current order or Maintenance before changing control.</p>
      )}
      <label>
        Find realm <input value={filter} onChange={(e) => setFilter(e.target.value)} />
      </label>
      <div className="dm-realm-list" role="table" aria-label="Realm control assignments">
        {scenario.realms
          .filter(
            (r) =>
              !toolkitRealmProblem(state, scenario, r.id) &&
              r.name.toLowerCase().includes(filter.toLowerCase()),
          )
          .map((r) => {
            const control =
              toolkitControl(state, r.id) ??
              (playerControls(state, scenario, r.id) ? 'player' : 'computer');
            return (
              <div role="row" key={r.id} className="dm-realm-row">
                <strong role="cell">
                  {r.name}
                  {r.id === state.playerRealm ? ' · Your domain' : ''}
                </strong>
                {(['player', 'dm', 'computer'] as const).map((mode) => (
                  <button
                    key={mode}
                    aria-label={`${r.name}: ${mode === 'dm' ? 'DM CONTROL' : mode.toUpperCase()}`}
                    aria-pressed={control === mode}
                    disabled={busy || frozen || !!toolkitRealmProblem(state, scenario, r.id, mode)}
                    title={toolkitRealmProblem(state, scenario, r.id, mode) ?? undefined}
                    onClick={() => void change(r.id, mode)}
                  >
                    {mode === 'dm' ? 'DM CONTROL' : mode.toUpperCase()}
                  </button>
                ))}
                <button
                  disabled={busy || frozen}
                  aria-pressed={toolkitState(state)?.focusRealm === r.id}
                  onClick={() => void change(r.id)}
                >
                  View {r.name}
                </button>
              </div>
            );
          })}
      </div>
      <button onClick={onClose}>Return to Council</button>
    </Modal>
  );
}
