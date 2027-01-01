import { useMemo } from 'react';
import {
  STACK_CAPACITY, marchDefenders, militaryActionQuote15, pendingBattleForArmy15, pendingEngagements15, playerAuthorization15,
  playerControls, stackCharacters, stackSize, strategicStacks, tacticalParticipants15,
  type Army, type Birthright15Campaign as State, type CourtProjection15, type Scenario,
} from '../../../packages/core';
import { campaignBattleOffer15 } from '../../../packages/core/tactical-campaign15';
import { Modal } from './Modal';
import { strategicMaterials } from './StrategicArt';
import type { SierraProps15 } from './SierraCampaign15';
import { characterName15, provinceName15, realmName15 } from './sierra-navigation15';

type Report = NonNullable<CourtProjection15['military']>['reports'][number];

const officerOutcomes: Record<string, string> = {
  duel: 'Killed in a duel.',
  'blocked-retreat': 'Killed during a blocked retreat.',
  severe: 'Severely wounded.',
  light: 'Lightly wounded.',
  escaped: 'Escaped.',
  safe: 'Withdrew safely.',
  teleport: 'Escaped by teleportation.',
};

export function officerReport15(sc: Scenario, { code, data }: Report['entries'][number]) {
  if (data.characterId && typeof data.outcome === 'string' && officerOutcomes[data.outcome]) {
    const name = characterName15(sc, String(data.characterId));
    const injury = data.hpLost ? ` Lost ${data.hpLost} HP, ${data.remainingHP} HP remaining.` : '';
    const teleport = data.teleport && data.outcome !== 'teleport' ? ' Escaped by teleportation.' : '';
    const location = data.destination ? ` Reached ${provinceName15(sc, String(data.destination))}.`
      : code === 'officer.survived' ? ` Remained in ${provinceName15(sc, String(data.province))}.` : '';
    return `${name} — ${officerOutcomes[data.outcome]}${injury}${teleport}${location}`;
  }
  if (code === 'army.retreated' && data.teleport)
    return `The Gorgon escaped by teleporting to ${provinceName15(sc, String(data.destination))}.`;
  if (!data.characterId) return;
  const name = characterName15(sc, String(data.characterId));
  if (code === 'army.retreated')
    return `${name} escaped to ${provinceName15(sc, String(data.destination))}.`;
  if (code === 'officer.fallen')
    return data.characterId === 'anuire-regent-033'
      ? 'The Gorgon vanished from the battlefield.'
      : `${name} fell at ${provinceName15(sc, String(data.province))}.`;
}

export function playerBattleReports15(s: State, sc: Scenario) {
  return (s.courtActions15?.state.military?.reports ?? []).filter(r =>
    r.kind === 'encounter' &&
    (r.battle ? [...r.battle.attackers, ...r.battle.defenders] : [r.realmId])
      .some(id => playerControls(s, sc, id)) &&
    r.entries.some(e => e.code === 'battle.won' || e.code === 'battle.lost'));
}

export function BattleReport15({ state: s, scenario: sc, report: r }: {
  state: State; scenario: Scenario; report: Report;
}) {
  const result = r.entries.find(e => e.code === 'battle.won' || e.code === 'battle.lost');
  if (!result) return null;
  const attacking = (r.battle?.attackers ?? [r.realmId]).some(id => playerControls(s, sc, id));
  const victory = (result.code === 'battle.won') === attacking;
  const reason = r.entries.find(e => e.code === 'battle.auto-only')?.data.reason;
  const method = r.battle?.method ?? s.courtActions15?.state.military?.tactical?.receipts
    .find(receipt => receipt.engagementId + '-resolved' === r.id)?.method;
  const names = (ids: string[]) => ids.map(id => realmName15(sc, id)).join(', ');
  const { attack, defense, attackerLoss, defenderLoss } = result.data;
  return (
    <article className="br15-order-result">
      <strong>{victory ? 'Victory' : 'Defeat'} at {provinceName15(sc, r.to!)} · {method === 'tactical' ? 'Tactical battle' : 'Auto-resolved'}</strong>
      {reason && <p>{reason}</p>}
      <p>{names(r.battle?.attackers ?? [r.realmId])} attacked {r.battle ? names(r.battle.defenders) : 'the defenders'}.
        {' '}Strength {attack} vs {defense}. {result.code === 'battle.won' ? 'The attackers won.' : 'The defenders held.'}</p>
      <p>Attacker losses {attackerLoss}% · Defender losses {defenderLoss}%</p>
      {r.entries.map(({ code, data }, i) => {
        const officer = officerReport15(sc, { code, data });
        if (officer) return <p key={i}>{officer}</p>;
        const realm = data.realmId ? realmName15(sc, String(data.realmId)) : 'An army';
        if (code === 'army.retreated') return <p key={i}>{realm} retreated to {provinceName15(sc, String(data.destination))}.</p>;
        if (code === 'army.trapped') return <p key={i}>{realm} had no retreat route and lost the army.</p>;
        if (code === 'province.occupied') return <p key={i}>Military occupation established.</p>;
        if (code === 'province.liberated') return <p key={i}>Province liberated.</p>;
        return null;
      })}
    </article>
  );
}

export function localArmies15(s: State, army: Army) {
  return strategicStacks(s).filter(a => a.id !== army.id && a.realmId === army.realmId &&
    a.provinceId === army.provinceId);
}

export function mergeProblem15(s: State, sc: Scenario, army: Army, other: Army) {
  const total = stackSize(army) + stackSize(other);
  if (total > STACK_CAPACITY)
    return `${total} members including characters. An army can hold ${STACK_CAPACITY}.`;
  try {
    militaryActionQuote15(s, sc, army.realmId, { kind: 'join', armyId: army.id, otherArmyId: other.id });
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

export function armyName15(s: State, sc: Scenario, army: Army) {
  const people = stackCharacters(s, army).map(c => characterName15(sc, c.regentId ?? c.id));
  const troops = new Map<string, number>();
  for (const u of army.units) troops.set(u.type, (troops.get(u.type) ?? 0) + 1);
  return [...people, ...[...troops].map(([id, n]) => `${n} × ${sc.units.find(u => u.id === id)?.name ?? id}`)].join(', ');
}

export function ArmyMeeting15({ props, army, close, joined }: {
  props: SierraProps15; army: Army; close: () => void; joined: (id: string) => void;
}) {
  const { state: s, scenario: sc } = props;
  const province = provinceName15(sc, army.provinceId);
  const others = localArmies15(s, army);
  const engagement = pendingBattleForArmy15(s, sc, army);
  const policy = s.courtActions15!.state.military?.tactical;
  const offer = useMemo(() => engagement && policy?.enabled
    ? campaignBattleOffer15(s, sc, engagement, props.overlays) : undefined,
    [s, sc, engagement, policy?.enabled, props.overlays]);
  const field = offer?.encounter;
  const merge = async (target: Army) => {
    const ok = await props.issue({ type: 'Court15', request: {
      kind: 'military', authorization: playerAuthorization15(s, sc, undefined, army.realmId),
      action: { kind: 'join', armyId: target.id, otherArmyId: army.id },
    } });
    if (ok) joined(target.id);
  };
  return (
    <Modal title={engagement ? `Battle pending at ${province}` : `Merge armies at ${province}`}
      className="sierra-hold" style={strategicMaterials(props.pack)} onClose={close}>
      {engagement && <>
        <p>Battle follows the last domain’s action in round {engagement.round}.</p>
        {field ? <p>You can command this battle. Your side has {field.units.filter(u => u.side === 'home').length} units
          against {field.units.filter(u => u.side === 'away').length}. Separate armies with troops fight together.
          Extra troops start in reserve.</p>
          : <p>Auto-resolution expected. {offer?.reason ?? 'Tactical battles are switched off.'}</p>}
        <p>{field && [army, ...others].some(a => !a.units.length)
          ? 'Merge an officer with troops to give them a bodyguard on this field.'
          : 'Forces can change before the round ends.'}</p>
      </>}
      <p><strong>Selected army · {stackSize(army)}/{STACK_CAPACITY}</strong><br />{armyName15(s, sc, army)}</p>
      {others.map(other => {
        const reason = mergeProblem15(s, sc, other, army);
        return <div key={other.id} className="br15-order-result">
          <strong>Local army · {stackSize(other)}/{STACK_CAPACITY}</strong>
          <p>{armyName15(s, sc, other)}</p>
          {reason ? <p>Cannot merge. {reason}</p> :
            <button disabled={props.busy} onClick={() => void merge(other)}>
              Merge armies · {stackSize(army) + stackSize(other)}/{STACK_CAPACITY}
            </button>}
        </div>;
      })}
      <button disabled={props.busy} onClick={close}>{others.length ? 'Keep separate' : 'Continue'}</button>
    </Modal>
  );
}

// Several armies of one attacker may arrive for the same battle.
export function pendingBattleNotices15(s: State, sc?: Scenario) {
  const pending = pendingEngagements15(s).filter(e => {
    if (!sc) return true;
    if (playerControls(s, sc, e.realmId)) return true;
    const { attackers, defenders } = tacticalParticipants15(s, sc, e);
    if ([...attackers, ...defenders].some(a => playerControls(s, sc, a.realmId))) return true;
    if (s.courtActions15?.state.militaryRules15?.version !== 2) return false;
    const province = s.provinces.find(p => p.id === e.provinceId);
    return !!province && marchDefenders(s, sc, e.realmId, province, e.armyId, e.origin, true)
      .some(a => playerControls(s, sc, a.realmId));
  });
  return pending.filter((e, i) => pending.findIndex(other =>
    other.provinceId === e.provinceId && other.realmId === e.realmId) === i);
}
