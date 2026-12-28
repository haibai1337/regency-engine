import { useState } from 'react';
import {
  diplomaticReaction,
  diplomaticTargetAvailable,
  diplomacyTerms,
  mayInvade,
  relation,
  RULESETS,
  rulingRegent,
  type Command,
  type TreatyKind,
} from '../../../packages/core';
import { FealtyCouncil } from './FealtyCouncil';
import { CharacterPortrait } from './CharacterPortrait';
import {
  domainName,
  LegacyPick,
  LegacyTabs,
  NoOrder,
  provinceName,
  Quantity,
  RealmChoice,
  useBid,
  useDraft,
  type LegacyPanelProps,
} from './LegacyPanel';

const agreements: Record<TreatyKind, string> = {
  war: 'Declare war',
  pact: 'Permissive alliance',
  alliance: 'Full alliance',
  peace: 'Peace settlement',
  vassal: 'Request oath of fealty',
};

export function DiplomacyCouncil(props: LegacyPanelProps) {
  const { action, state, scenario, pack } = props;
  const [mode, setMode] = useState<'treaty' | 'break' | 'fealty'>('treaty');
  const [choice, setChoice] = useState('');
  const war = action === 'war';
  const fealty = action === 'fealty' || (!war && mode === 'fealty');
  const domains = scenario.realms.filter((r) => {
    const domain = state.realms.find((item) => item.id === r.id);
    if (
      !domain ||
      domain.eliminated ||
      domain.controller === 'passive' ||
      r.id === state.playerRealm
    )
      return false;
    if (war) return true;
    if (mode === 'break')
      return ['vassal', 'pact', 'alliance'].includes(
        relation(state, state.playerRealm, r.id)?.kind ?? '',
      );
    return diplomaticTargetAvailable(state, state.playerRealm, r.id);
  });
  const target = domains.find((r) => r.id === choice) ?? domains[0];
  const treaty = target && relation(state, state.playerRealm, target.id);
  const regent = target && rulingRegent(scenario, target.id, state);
  return (
    <div className="legacy-panel">
      {action === 'diplomacy' && (
        <LegacyTabs
          tabs={[
            ['treaty', 'Propose'],
            ['break', 'Renounce'],
            ['fealty', 'Fealty'],
          ]}
          value={mode}
          onChange={setMode}
        />
      )}
      {fealty ? (
        <FealtyCouncil {...props} />
      ) : target ? (
        <>
          <RealmChoice
            pack={pack}
            scenario={scenario}
            label="Foreign domain"
            value={target.id}
            onChange={setChoice}
            items={domains.map((r) => ({
              id: r.id,
              name: r.name + ' · ' + (relation(state, state.playerRealm, r.id)?.kind ?? 'neutral'),
            }))}
          />
          <div className="legacy-line legacy-band">
            <CharacterPortrait
              className="legacy-portrait"
              pack={pack}
              state={state}
              character={regent}
            />
            <div>
              <strong>{target.name}</strong> · {regent?.name}
              <p>
                {treaty?.kind ?? 'Neutral'} · Their reaction{' '}
                {diplomaticReaction(state, target.id, state.playerRealm)}% · Yours{' '}
                {diplomaticReaction(state, state.playerRealm, target.id)}%
              </p>
              {treaty?.vassal && <p>Vassal · {domainName(scenario, treaty.vassal)}</p>}
            </div>
          </div>
          {war || mode === 'break' ? (
            <WarOrBreak {...props} target={target.id} />
          ) : (
            <Proposal key={target.id} {...props} target={target.id} />
          )}
        </>
      ) : (
        <NoOrder
          onDraft={props.onDraft}
          reason={
            mode === 'break'
              ? 'No active alliance or oath to renounce.'
              : 'No foreign domains available.'
          }
        />
      )}
    </div>
  );
}

function WarOrBreak({
  state,
  scenario,
  target,
  action,
  onDraft,
}: LegacyPanelProps & { target: string }) {
  const war = action === 'war';
  const expires = RULESETS[state.ruleset].warExpires;
  const last =
    state.realms.find((r) => r.id === state.playerRealm)?.actions === 1 ||
    state.domainTurn?.round === 3;
  useDraft(
    onDraft,
    war ? { type: 'ProposeTreaty', kind: 'war', target } : { type: 'BreakTreaty', target },
    (war ? 'Declare war on ' : 'Renounce agreement with ') + domainName(scenario, target),
  );
  return war ? (
    <>
      <p>
        {mayInvade(state, state.playerRealm, target)
          ? 'You already have permission to invade.'
          : 'This declaration permits your armies to invade.'}
      </p>
      <p className={expires && last ? 'legacy-reason' : ''}>
        {expires
          ? 'Classic declarations expire at season’s end. Declare before the last round and your last action.'
          : 'Enhanced declarations persist across seasons.'}
      </p>
    </>
  ) : (
    <p>
      Renouncing the agreement ends reciprocal tribute and any fealty pledge. Their reaction falls
      by up to 25 points.
    </p>
  );
}

function Proposal({ state, scenario, target, onDraft }: LegacyPanelProps & { target: string }) {
  const actor = state.playerRealm;
  const treaty = relation(state, actor, target);
  const choices = (['pact', 'alliance', 'vassal', 'peace'] as const).filter(
    (k) => k !== treaty?.kind,
  );
  const [kind, setKind] = useState<TreatyKind>(choices[0]!);
  const bid = useBid(state, scenario, { type: 'ProposeTreaty', kind, target });
  const [view, setView] = useState<'money' | 'assets'>('money');
  const [give, setGive] = useState(0),
    [ask, setAsk] = useState(0);
  const [pay, setPay] = useState(0),
    [receive, setReceive] = useState(0);
  const [offerProvince, setOfferProvince] = useState(''),
    [demandProvince, setDemandProvince] = useState('');
  const [offerHolding, setOfferHolding] = useState(''),
    [demandHolding, setDemandHolding] = useState('');
  const provinces = (owner: string) =>
    state.provinces
      .filter((p) => p.owner === owner && !p.occupiedBy && !p.contested)
      .map((p) => ({ id: p.id, name: provinceName(scenario, p.id) }));
  const holdings = (owner: string) =>
    state.holdings
      .filter((h) => h.realmId === owner && !h.destroyed && !h.contested)
      .map((h) => ({
        id: h.id,
        name: provinceName(scenario, h.provinceId) + ' · ' + h.type + ' ' + h.level,
      }));
  const cmd: Extract<Command, { type: 'ProposeTreaty' }> = {
    type: 'ProposeTreaty',
    target,
    kind,
    regencyBid: bid.value,
    offerGold: give,
    demandGold: ask,
    ...(pay ? { offerTribute: pay } : {}),
    ...(receive ? { demandTribute: receive } : {}),
    ...(offerProvince ? { offerProvince } : {}),
    ...(demandProvince ? { demandProvince } : {}),
    ...(offerHolding ? { offerHolding } : {}),
    ...(demandHolding ? { demandHolding } : {}),
  };
  const terms = diplomacyTerms(state, scenario, actor, cmd);
  const realm = state.realms.find((r) => r.id === actor)!;
  const audience =
    treaty?.lastProposalTurn === state.turn
      ? 'Already heard this season'
      : state.unrestrictedDiplomacy
        ? 'Open audience'
        : terms.ambassador < 10 || !realm.court || realm.behavior === 'monsters'
          ? 'Audience refused'
          : 'Audience open';
  const due = (owner: string, province: string, holding: string, gold: number, tribute: number) =>
    [
      gold ? gold + ' GB' : '',
      tribute ? tribute + ' GB/season' : '',
      provinces(owner).find((p) => p.id === province)?.name,
      holdings(owner).find((h) => h.id === holding)?.name,
    ]
      .filter(Boolean)
      .join(', ');
  const offered = due(actor, offerProvince, offerHolding, give, pay);
  const requested = due(target, demandProvince, demandHolding, ask, receive);
  const notes = [
    offered && 'Offer ' + offered,
    requested && 'Request ' + requested,
    kind === 'vassal' &&
      scenario.realms.find((r) => r.id === target)?.domainType === 'holding' &&
      'Regent joins you with holdings',
  ]
    .filter(Boolean)
    .join(' · ');
  useDraft(
    onDraft,
    cmd,
    agreements[kind] + ' · ' + domainName(scenario, target),
    notes ? 'If accepted · ' + notes : undefined,
  );
  const asset = (
    label: string,
    value: string,
    set: (id: string) => void,
    list: { id: string; name: string }[],
  ) => (
    <LegacyPick
      label={label}
      value={value}
      onChange={set}
      items={[{ id: '', name: 'None' }, ...list]}
    />
  );
  return (
    <>
      <div className="legacy-line">
        <LegacyPick
          label="Proposal"
          aria="Diplomatic proposal"
          value={kind}
          onChange={(id) => setKind(id as TreatyKind)}
          items={choices.map((id) => ({ id, name: agreements[id] }))}
        />
        <Quantity label="RP bid" aria="Diplomatic RP bid" {...bid} />
      </div>
      <p>
        <strong>{audience}</strong> · Modified {terms.reaction}%
        {!state.unrestrictedDiplomacy && ' / ' + terms.minimum + '% needed'}
      </p>
      <LegacyTabs
        tabs={[
          ['money', 'Gold & tribute'],
          ['assets', 'Land & holdings'],
        ]}
        value={view}
        onChange={setView}
      />
      {view === 'money' ? (
        <div className="legacy-pair legacy-terms">
          <Quantity
            label="Offer GB"
            aria="Gold offered on acceptance"
            value={give}
            onChange={(n) => {
              setGive(n);
              if (n) setAsk(0);
            }}
          />
          <Quantity
            label="Request GB"
            aria="Gold demanded"
            value={ask}
            onChange={(n) => {
              setAsk(n);
              if (n) setGive(0);
            }}
          />
          <Quantity
            label="Pay GB/season"
            aria="Seasonal GB tribute offered"
            value={pay}
            onChange={setPay}
          />
          <Quantity
            label="Get GB/season"
            aria="Seasonal GB tribute demanded"
            value={receive}
            onChange={setReceive}
          />
        </div>
      ) : (
        <div className="legacy-list">
          {asset('Offer province', offerProvince, setOfferProvince, provinces(actor))}
          {asset('Request province', demandProvince, setDemandProvince, provinces(target))}
          {asset('Offer holding', offerHolding, setOfferHolding, holdings(actor))}
          {asset('Request holding', demandHolding, setDemandHolding, holdings(target))}
        </div>
      )}
    </>
  );
}
