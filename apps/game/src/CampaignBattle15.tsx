import { lazy, Suspense, useState } from 'react';
import { playerAuthorization15 } from '../../../packages/core';
import type { SierraProps15 } from './SierraCampaign15';
import { realmName15 } from './sierra-navigation15';
import { strategicMaterials } from './StrategicArt';
import './battlefield-command.css';
import { Modal } from './Modal';
import './campaign-battle.css';
import { approvedBattleCards } from '../../../packages/import-tools/battlecard-release';

const unitArtKey = 'birthright-hd.battlecard-encounter';
export type CampaignUnitArt = 'original' | 'cards';
export type CampaignBattlefieldProps = SierraProps15 & {
  onReturn: () => void;
  unitArt: CampaignUnitArt;
  selectUnitArt: (material: CampaignUnitArt) => void;
};
const CampaignBattlefield = lazy(() =>
  import('./CampaignBattlefield15').catch(() => ({ default: FailedBattlefield })),
);
function FailedBattlefield(p: CampaignBattlefieldProps) {
  const o = p.state.courtActions15!.state.military!.tactical!.pending!;
  return (
    <Modal title="Battlefield unavailable" onClose={p.onReturn}>
      <p>The battlefield module could not load. Your campaign battle is still pending.</p>
      <button
        disabled={p.busy}
        onClick={() =>
          void p.issue({
            type: 'Court15',
            request: {
              kind: 'battle-auto',
              authorization: playerAuthorization15(p.state, p.scenario),
              engagementId: o.engagementId,
              fingerprint: o.fingerprint,
            },
          })
        }
      >
        Auto-resolve battle
      </button>
      <button onClick={p.onReturn}>Return to battle decision</button>
    </Modal>
  );
}

export function CampaignBattlePolicy15(p: SierraProps15) {
  const [loading, setLoading] = useState(false),
    [error, setError] = useState('');
  const policy = p.state.courtActions15?.state.military?.tactical;
  const enabled = policy?.enabled ?? false;
  return (
    <section aria-label="Battle resolution preference">
      <label>
        <input
          type="checkbox"
          checked={enabled}
          disabled={p.busy || loading}
          onChange={async (e) => {
            const next = e.target.checked;
            setLoading(true);
            setError('');
            try {
              const cards = next
                ? await (
                    await import('../../../packages/rendering/battlefield-art')
                  ).loadBattlefieldCards(new AbortController().signal)
                : undefined;
              const accepted = await p.issue({
                type: 'Court15',
                request: {
                  kind: 'battle-policy',
                  battleVersion: 8,
                  authorization: playerAuthorization15(p.state, p.scenario),
                  enabled: next,
                  ...(cards ? { cards } : {}),
                },
              });
              if (!accepted) setError('The battle preference could not be changed.');
            } catch (e) {
              setError(String(e));
            } finally {
              setLoading(false);
            }
          }}
        />{' '}
        Offer supported tactical battles
      </label>
      {loading && <small role="status">Updating battle preference…</small>}
      <small>
        {enabled && policy?.battleVersion !== 8
          ? 'This save uses the older plains battles. Turn offers off and back on to use terrain and commanders.'
          : 'Command eligible battles or let the armies fight automatically.'}
      </small>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
export function CampaignBattleDecision15(p: SierraProps15) {
  const [open, setOpen] = useState(false);
  const offer = p.state.courtActions15!.state.military!.tactical!.pending!;
  // This decision is keyed by the opening fingerprint. Remember only the
  // pending battle in this tab, independently of campaign saves and map art.
  const [unitArt, setUnitArt] = useState<CampaignUnitArt>(() => {
    try {
      if (approvedBattleCards && sessionStorage.getItem(unitArtKey) === offer.fingerprint) return 'cards';
    } catch { /* Storage is optional. */ }
    return 'original';
  });
  const selectUnitArt = (material: CampaignUnitArt) => {
    setUnitArt(material);
    try {
      if (material === 'cards') sessionStorage.setItem(unitArtKey, offer.fingerprint);
      else sessionStorage.removeItem(unitArtKey);
    } catch { /* The decision still retains the choice across re-entry. */ }
  };
  const request = {
    authorization: playerAuthorization15(p.state, p.scenario),
    engagementId: offer.engagementId,
    fingerprint: offer.fingerprint,
  };
  const auto = () => p.issue({ type: 'Court15', request: { kind: 'battle-auto', ...request } });
  if (open)
    return (
      <Suspense
        fallback={
          <Modal title="Preparing battlefield" onClose={() => setOpen(false)}>
            <p>Campaign paused.</p>
            <button disabled={p.busy} onClick={() => void auto()}>
              Auto-resolve battle
            </button>
          </Modal>
        }
      >
        <CampaignBattlefield key={offer.fingerprint} {...p} onReturn={() => setOpen(false)}
          unitArt={unitArt} selectUnitArt={selectUnitArt} />
      </Suspense>
    );
  const engagement = p.state.courtActions15!.state.military!.engagements!.find(
    (e) => e.id === offer.engagementId,
  )!;
  const field = offer.encounter.version === 8 ? offer.encounter : undefined;
  const opening = field?.attachments?.filter((a) => a.character.hpAuthority === 'reviewed-opening');
  const started = offer.replay.tick > 0 || offer.replay.inputs.length > 0;
  return (
    <Modal title="Battle awaits your decision" className="campaign-battle-offer bf-offer"
      style={strategicMaterials(p.pack)} onClose={() => {}}>
      <p className="bf-province">
        {p.scenario.provinces.find((x) => x.id === engagement.provinceId)?.name} · Campaign paused
      </p>
      {field ? <>
        <p>
          {field.scene} · {field.defenderSide === 'home' ? 'Defending' : 'Attacking'}
          {field.fortLevel > 0 && ` · Fort level ${field.fortLevel}`}
        </p>
        {!!field.fortLevel && <p>Fort level retains its strategic effects and grants no extra combat bonus.</p>}
        <div className="bf-offer-sides">{(['home', 'away'] as const).map((side) => {
          const troops = field.units.filter((u) => u.side === side);
          const realms = [...new Set(troops.map((u) => realmName15(p.scenario, u.realmId)))];
          return (
            <p key={side} className={side}>
              <strong>{side === 'home' ? 'Your side' : 'Opposition'} · {troops.length} units</strong>
              <br />{realms.join(' · ')}
              <br />{troops.filter((u) => u.disposition === 'reserve').length} in reserve
            </p>
          );
        })}</div>
        <p>{started
          ? `Saved at ${(offer.replay.tick / 20).toFixed(1)} s. Resume with the saved orders and deployment.`
          : 'The field opens paused. Arrange your units and prepare spells before the first order.'}</p>
        {!!opening?.length && <p>
          Accepting the battle result will set these officers’ health for the first time.
          {' '}{opening.map(({ character }) => `${character.name} (${character.currentHP} HP)`).join(' · ')}.
          Auto-resolution leaves those HP unset.
        </p>}
      </> : <p>
        {offer.encounter.units.length} units. Original BATLP0 plains field. Tactical losses apply
        when you commit the result.
      </p>}
      <button disabled={p.busy} onClick={() => setOpen(true)}>
        {started
          ? 'Resume tactical battle'
          : 'Fight tactical battle'}
      </button>{' '}
      <button disabled={p.busy} onClick={() => void auto()}>
        Auto-resolve battle
      </button>{' '}
      <button disabled={p.busy} onClick={p.save}>
        Save campaign
      </button>
      <p>
        Auto-resolution uses the campaign encounter before tactical losses. Choosing it discards
        uncommitted tactical progress.
        {field && ' Checkpoints and battle results update the manual campaign save.'}
      </p>
    </Modal>
  );
}
