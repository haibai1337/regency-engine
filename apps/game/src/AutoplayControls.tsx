import {
  courtEventCount15,
  isBirthright15Campaign,
  legacyHistoryLength,
  type StoredCampaign,
  type Scenario,
} from '../../../packages/core';
import type { AutoplayStatus, AutoplaySpeed } from './autoplay-session';
import { strategicMaterials } from './StrategicArt';
import { actionRound } from '../../../packages/ui/strings';
import type { OriginalAssets } from './original-assets';
import './autoplay.css';

export function AutoplayControls({
  state,
  scenario,
  pack,
  status,
  speed,
  busy,
  change,
  onSpeed,
  halted,
  onContinue,
  save,
}: {
  state: StoredCampaign;
  scenario: Scenario;
  pack: OriginalAssets;
  status: AutoplayStatus;
  speed: AutoplaySpeed;
  busy: boolean;
  change: (s: AutoplayStatus) => void;
  onSpeed: (s: AutoplaySpeed) => void;
  halted: boolean;
  onContinue: () => void;
  save: () => void;
}) {
  const name = scenario.realms.find((r) => r.id === state.playerRealm)!.name;
  return (
    <section
      className={status === 'off' ? 'autoplay-idle' : 'autoplay-controls'}
      style={strategicMaterials(pack)}
      aria-label="Autoplay controls"
      data-status={status}
      data-busy={busy}
      data-actions={isBirthright15Campaign(state) ? courtEventCount15(state) : legacyHistoryLength(state)}
    >
      {status === 'off' ? (
        <>
          {halted && state.outcome === 'ongoing' && (
            <button className="autoplay-continue" disabled={busy} onClick={onContinue}>
              Continue realm turns
            </button>
          )}
          <button disabled={busy || state.outcome !== 'ongoing'} onClick={() => change('running')}>
            Autoplay
          </button>
          {busy && halted && <small>Finishing the current order before returning control…</small>}
        </>
      ) : (
        <>
          <div className="autoplay-heading" role="status">
            <strong>Autoplay · {status === 'running' ? 'Running' : 'Paused'}</strong>
            <span>
              Turn {state.turn} · {name} · Round {actionRound(state) ?? '—'}
            </span>
          </div>
          <div className="autoplay-actions">
            <button onClick={() => change(status === 'running' ? 'paused' : 'running')}>
              {status === 'running' ? 'Pause' : 'Resume'}
            </button>
            <button className="autoplay-take-control" onClick={() => change('off')}>
              Take Control
            </button>
            {status === 'paused' && (
              <button disabled={busy} onClick={save}>
                Save
              </button>
            )}
            <label>
              Speed{' '}
              <select
                aria-label="Autoplay speed"
                value={speed}
                onChange={(e) => onSpeed(e.target.value as AutoplaySpeed)}
              >
                <option value="observe">Observe</option>
                <option value="fast">Fast</option>
              </select>
            </label>
          </div>
          <small>
            {busy
              ? status === 'running'
                ? 'Carrying out an order…'
                : 'Finishing the current order…'
              : status === 'paused'
                ? 'Decisions paused. Resume or take control of this campaign.'
                : 'Your regent and controlled vassals follow the existing AI.'}
          </small>
        </>
      )}
    </section>
  );
}
