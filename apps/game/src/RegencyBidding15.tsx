import { useRef, useState } from 'react';
import {
  actionThreshold15, bidTurn15, contributionValue15, formatGold, formatRegency, goldFromGB, goldUnits,
  GOLD_UNITS_PER_GB, openingInfluence15, playerAuthorization15, playerControls, regencyPoints,
  regencyResources15, responseAuthorization15, rulingRegent, type CourtProjection15,
} from '../../../packages/core';
import { actionChance, actionPercent, usePercentageOdds } from './action-chance';
import { CampaignShield15 } from './DiplomacyShield15';
import { SierraActionFrame } from './SierraActionFrame';
import type { ActionProps15 } from './SierraOrderWorkflow15';
import { assetName15, characterName15, orderName15, provinceName15, realmName15 } from './sierra-navigation15';
import './regency-bidding15.css';

type Order = CourtProjection15['orders'][number];

function BidAmount({ unit, value, set, max, disabled }: {
  unit: 'RP' | 'GB'; value: bigint; set: (n: bigint) => void; max: bigint; disabled: boolean;
}) {
  return <div className="regency-amount">
    <strong>Add {unit}</strong>
    <button aria-label={`Decrease ${unit}`} disabled={disabled || !value} onClick={() => set(value - 1n)}>−</button>
    <input type="number" step={1} min={0} max={String(max)} value={String(value)} disabled={disabled}
      aria-label={`Additional ${unit}`} onFocus={e => e.currentTarget.select()}
      onChange={e => { if (/^\d*$/.test(e.target.value)) set(BigInt(e.target.value)); }} />
    <button aria-label={`Increase ${unit}`} disabled={disabled || value >= max} onClick={() => set(value + 1n)}>+</button>
  </div>;
}

/** Keyed by decision, so an amount entered in one domain never follows control to another. */
export function RegencyBidding15(props: ActionProps15 & { pending: Order; actingRealm: string }) {
  const { state: s, scenario: sc, pending: o, actingRealm: id, pack, busy } = props;
  const { order, quote, authorization: actor, contributions } = o;
  const t = quote.targets[o.index]!;
  const counter = o.bidding!.stage === 'counter';
  const self = contributions.find(c => c.realmId === id);
  const agitate = order.kind === 'agitate';
  const [rp, setRP] = useState(0n);
  const [gb, setGB] = useState(0n);
  const [side, setSide] = useState<'support' | 'oppose'>(counter ? 'support' : self?.side ?? 'oppose');
  const submitting = useRef(false);
  const percent = usePercentageOdds();
  const signer = counter ? actor : responseAuthorization15(s, sc, props.overlays, o,
    playerAuthorization15(s, sc, undefined, id));
  const canSpendRP = signer.characterId === rulingRegent(sc, id, s)?.id;
  const funds = regencyResources15(s, id);
  const maxRP = funds.availableForNewObligations;
  const maxGB = funds.goldAvailable / GOLD_UNITS_PER_GB;
  const initial = actionThreshold15(order, quote, t);
  const current = actionThreshold15(order, quote, t, contributions);
  const projected = actionThreshold15(order, quote, t, contributions, side === 'support' ? rp + gb : -rp - gb);
  const opening = openingInfluence15(order, quote, t);
  const opponents = contributions.filter(c => c.realmId !== actor.realmId && contributionValue15(c));
  const opposition = opponents.reduce((n, c) => n + (c.side === 'oppose' ? contributionValue15(c) : 0n), 0n);
  const total = (realm: string) => {
    const c = contributions.find(row => row.realmId === realm);
    const points = (c?.bid ?? 0n) + (realm === actor.realmId ? opening.rp : 0n);
    const gold = (c?.goldBid ?? 0n) + (realm === actor.realmId ? opening.gold : 0n);
    return `${points} RP${agitate ? ' · ' + formatGold(goldUnits(gold)) : ''}${c?.levels ? ' · ' + c.levels + ' holding level' + (c.levels === 1 ? '' : 's') : ''}`;
  };
  const submit = async (pass: boolean) => {
    if (busy || submitting.current) return;
    submitting.current = true;
    props.onError('');
    try {
      const ok = await props.issue({ type: 'Court15', request: {
        kind: 'respond', orderId: o.id, ...bidTurn15(o), authorization: signer, side, holdingIds: [],
        bid: regencyPoints(pass ? 0n : rp), ...(agitate && !pass && gb ? { goldBid: goldFromGB(gb) } : {}),
      } });
      if (ok && playerControls(s, sc, actor.realmId)) props.onConfirmed(o.id);
      if (!ok) props.onError('Bid could not be committed. Check available funds and try again.');
    } finally { submitting.current = false; }
  };
  const target = order.kind === 'diplomacy' ? realmName15(sc, order.targetRealmId)
    : order.kind === 'assassinate' ? assetName15(s, sc, order.unitId)
    : t.holdingId ? assetName15(s, sc, t.holdingId)
    : provinceName15(sc, t.provinceId);
  const change = actionPercent(projected) - actionPercent(current);
  const over = rp > maxRP || gb > maxGB;
  return <SierraActionFrame pack={pack} title={orderName15(order.kind)} error={props.errorMessage}
    onClose={props.onClose}
    buttons={[
      { label: 'Cancel', disabled: true, title: 'The order is committed. Costs are paid even if the roll fails.' },
      { label: counter ? 'Increase Bid' : 'Submit Bid', disabled: busy || !(rp || gb) || over,
        onClick: () => void submit(false) },
      { label: counter ? 'Roll Anyway' : 'Pass', disabled: busy, onClick: () => void submit(true) },
    ]}
    resources={<div className="regency-heading" role="status">
      <strong>{counter ? 'Success modified by opponent' : 'The acting regent raised the bid'}</strong>
      <span>Roll pending · Exchange {o.bidding!.round + 1}</span>
    </div>}
    summary={<div className="regency-offer">
      <div className="regency-balance">
        <b>{realmName15(sc, id)} · {counter ? 'Your bid' : 'Committed'} {total(id)}</b>
        <span>Available · {formatRegency(maxRP)}{agitate && ` · ${formatGold(funds.goldAvailable)}`}</span>
      </div>
      {!counter && order.kind !== 'diplomacy' && (!self || !contributionValue15(self)) &&
        <label>Response <select value={side} onChange={e => setSide(e.target.value as typeof side)}>
          <option value="oppose">Oppose</option><option value="support">Support</option>
        </select></label>}
      <div className="regency-steps">
        <BidAmount unit="RP" value={rp} set={setRP} max={maxRP} disabled={busy || !canSpendRP} />
        {agitate && <BidAmount unit="GB" value={gb} set={setGB} max={maxGB} disabled={busy} />}
      </div>
      <div className="regency-advice" aria-live="polite">
        {over ? 'Insufficient available funds.' : !canSpendRP ? 'Lieutenants cannot raise with RP.'
          : rp || gb ? `${side === 'support' ? 'Support' : 'Oppose'} · ${change > 0 ? '+' : ''}${change} percentage points`
          : counter ? 'Raise to invite another response, or roll at the current chance.' : 'Add to your bid or pass without further cost.'}
      </div>
    </div>}>
    <section className="regency-bids" aria-label="Regency bidding">
      <h3>{quote.targets.length > 1 && `${o.index + 1} of ${quote.targets.length} · `}{target}
        {order.kind === 'create-holding' && ` · ${order.holdingType[0]!.toUpperCase() + order.holdingType.slice(1)} holding`}
        {agitate && ` · ${order.targets[o.index]!.direction} loyalty`}
        {order.kind === 'assassinate-character' && ` · ${characterName15(sc, order.characterId)}`}
        {(order.kind === 'trade-route' || order.kind === 'forge-ley') && ` → ${assetName15(s, sc, order.toHoldingId)}`}
      </h3>
      <div className="regency-party">
        <CampaignShield15 pack={pack} scenario={sc} realmId={actor.realmId} />
        <span><b>{realmName15(sc, actor.realmId)}</b> · {characterName15(sc, actor.characterId)}</span>
        <strong>{total(actor.realmId)}</strong>
      </div>
      <div className="regency-odds" aria-live="polite">
        {([['Initial', initial], ['Current', current], ['Projected', projected]] as const).map(([label, dc]) =>
          <div key={label}>{label}<strong>{actionChance(dc, true)}</strong>
            {!percent && <small>{actionChance(dc, false)}</small>}
          </div>)}
      </div>
      <p>{order.kind === 'diplomacy' ? `Negotiated DC ${t.dc} including opening RP` :
        `DC ${BigInt(t.dc) + opening.gold / GOLD_UNITS_PER_GB} · Personal +${t.personalBonus} · Fixed bonus +${t.intrinsicBonus ?? 0}`}
        {' · '}Opening {String(opening.rp)} RP{agitate && ` · ${formatGold(goldUnits(opening.gold))}`}</p>
      <h4>Regents · Total opposition −{String(opposition)} to the roll</h4>
      {opponents.map(c => <div key={c.realmId} className={`regency-party ${c.side}`}>
        <CampaignShield15 pack={pack} scenario={sc} realmId={c.realmId} />
        <span><b>{realmName15(sc, c.realmId)}</b> · {characterName15(sc, c.characterId)}</span>
        <strong>{c.side === 'oppose' ? 'Oppose' : 'Support'} · {total(c.realmId)}</strong>
      </div>)}
      {order.kind === 'diplomacy' && <p>Only the success roll changes. Terms and consent are fixed.</p>}
      {(order.kind === 'assassinate' || order.kind === 'assassinate-character') &&
        <p>These odds are for locating the target. A separate roll decides the strike.</p>}
    </section>
  </SierraActionFrame>;
}
