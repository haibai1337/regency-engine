import { actionChance, checkResult, usePercentageOdds } from './action-chance';
import { characterActor35 } from '../../../packages/core';
import { useMapPick15 } from './SierraOrderWorkflow15';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  characterEdit,
  actionOpportunitySummary15,
  courtEventCount15,
  diplomaticReaction,
  diplomaticImprovementProblem15,
  fealtyTo,
  formatGold,
  formatRegency,
  orderSpend15,
  goldFromLegacyGB,
  goldUnits,
  gorgonDiplomacyBlocked15,
  playerAuthorization15,
  playerCommandRealm15,
  playerControls,
  spotted15,
  regencyResources15,
  relation,
  rulingRegent,
  sameData,
  type CourtRequest15,
  type DevelopmentQuote15,
} from '../../../packages/core';
import type { SierraProps15 } from './SierraCampaign15';
import { SierraActionFrame, type SierraActionControl } from './SierraActionFrame';
import { CampaignShield15 } from './DiplomacyShield15';
import {
  DiplomacyAssetPicker15,
  DiplomacyIdentity15,
  DiplomacyNegotiation15,
  type DiplomacyAssetSelection15,
} from './DiplomacyNegotiation15';
import {
  chanceChange15,
  consideration15,
  diplomaticCounterpartyProblem15,
  diplomacyRelationClass15,
  diplomacyDraftReview15,
  diplomacyForecast15,
  diplomacyOrder15,
  diplomacySummary15,
  diplomaticResponse15,
  diplomaticRevisionChanges15,
  emptyDiplomacyDraft15,
  type DiplomaticProposal15,
  type DiplomaticProgress15,
  type DiplomacyDraft15,
} from './diplomacy-ui15';
import { Modal } from './Modal';
import { strategicMaterials } from './StrategicArt';
import { CharacterStatus } from './CharacterStatus';
import { characterStatusModel } from './character-status-data';
import { assetUrl } from './original-assets';
import { characterName15, realmName15 } from './sierra-navigation15';
import type { PlayerWorkResult15 } from './player-worker15';
import './diplomacy15.css';

type Phase = 'realms' | 'terms' | 'assets' | 'review' | 'result';
type Props = SierraProps15 & {
  onConfirmed: (id: string) => void;
  onError: (message: string) => void;
  onClose?: () => void;
  errorMessage?: string;
};
type Quoted = {
  state: Props['state'];
  signature: string;
  authorization: ReturnType<typeof playerAuthorization15>;
  order: DiplomaticProposal15;
  quote: NonNullable<PlayerWorkResult15['quote']>;
};

/** Original Petitions / Demands / Offers arrangement also serves incoming and saved results. */
export function DiplomacySummary15({
  props,
  order,
  quote,
  proposer,
  incoming = false,
  revision,
}: {
  props: Pick<Props, 'state' | 'scenario' | 'pack'>;
  order: DiplomaticProposal15;
  quote: DevelopmentQuote15;
  proposer: string;
  incoming?: boolean;
  revision?: DiplomaticProgress15['diplomaticImprovement'];
}) {
  const summary = diplomacySummary15(props.state, props.scenario, proposer, order, quote);
  const viewer = playerCommandRealm15(props.state, props.scenario);
  const original = revision?.status === 'revised'
    ? diplomacySummary15(props.state, props.scenario, proposer, revision.originalOrder, revision.originalQuote)
    : undefined;
  return (
    <div className="diplomacy-agreement-summary" aria-label="Proposed agreement">
      <p className="diplomacy-parties">
        {summary.from} → {summary.to}
      </p>
      {(
        [
          ['Petitions', summary.petitions, original?.petitions],
          [incoming ? 'Their demands · you give' : 'Demands · you receive', summary.demands, original?.demands],
          [incoming ? 'Their offers · you receive' : 'Offers · you give', summary.offers, original?.offers],
        ] as const
      ).map(([label, terms, previous]) => (
        <section key={label} aria-label={label}>
          <h3>{label}</h3>
          {terms.length ? (
            terms.map((term) => (
              <p key={term} className="diplomacy-summary-term"
                data-revised={previous && !previous.includes(term) ? true : undefined}>
                <img alt="" src={assetUrl(props.pack, 'UI/DCHECK2.PCX')} />
                {term}
              </p>
            ))
          ) : (
            <p className="diplomacy-muted">None selected</p>
          )}
        </section>
      ))}
      {quote.diplomatic?.assets
        ?.filter((a) => a.includeArmies)
        .map((asset) => {
          const troops = (asset.armies ?? []).flatMap(army => {
            const units = army.units.filter(unit => spotted15(props.state, viewer, unit.id));
            const value = units.reduce((sum, u) =>
              sum + goldFromLegacyGB(props.scenario.units.find(p => p.id === u.type)!.cost), 0n);
            return units.length ? [{ id: army.id, units, value }] : [];
          });
          return (
            <details key={asset.id}>
              <summary>
                Stationed troops included: {troops.reduce((n, a) => n + a.units.length, 0)} identified
              </summary>
              {troops.map((army) => (
                <p key={army.id}>
                  {realmName15(props.scenario, asset.from)}:{' '}
                  {army.units.map((u) =>
                    `${props.scenario.units.find((p) => p.id === u.type)?.name ?? 'Unit'} (${u.strength}%)`,
                  ).join(', ')} · muster value {formatGold(goldUnits(army.value))}
                </p>
              ))}
              <p>
                All troops of the selling ruler stationed here transfer, including any unseen units.
                They retain their movement and paid support. The recipient pays future upkeep.
              </p>
            </details>
          );
        })}
      {order.offerTribute === undefined && order.demandTribute === undefined && (
        <p className="diplomacy-muted">Existing tribute obligations are retained.</p>
      )}
    </div>
  );
}
function DiplomacyCosts15({ quote }: { quote: DevelopmentQuote15 }) {
  const attempt = goldUnits(quote.targets.reduce((n, t) => n + t.gold, 0n));
  return (
    <dl className="diplomacy-costs">
      <dt>Attempt fee</dt>
      <dd>
        {formatGold(attempt)} · {formatRegency(quote.rp)}
      </dd>
      <dt>GB reserved in total</dt>
      <dd>{formatGold(quote.gold)}</dd>
      <dt>Opportunities</dt>
      <dd>
        {quote.standard ? '1 domain' : '0 domain'} · {quote.personal ? '1 personal' : '0 personal'}{' '}
        · {quote.courtSlots.length} Court
      </dd>
    </dl>
  );
}

export function Diplomacy15Panel(props: Props) {
  const percent = usePercentageOdds();
  const { state: s, scenario: sc, overlays: b, pack, busy, issue, onError } = props;
  const actingRealm = props.actingRealm ?? playerCommandRealm15(s, sc);
  const ruler = rulingRegent(sc, actingRealm, s)!;
  const [actorId, setActor] = useState(props.delegatedActor ?? ruler.id);
  const [draft, setDraft] = useState(emptyDiplomacyDraft15);
  const [phase, setPhase] = useState<Phase>('realms');
  const [picker, setPicker] = useState<DiplomacyAssetSelection15>({
    kind: 'province',
    direction: 'offer',
  });
  const [quoted, setQuoted] = useState<Quoted>();
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [responseBid, setResponseBid] = useState('0');
  const [notice, setNotice] = useState<string>();
  const [renounce, setRenounce] = useState(false);
  const [renounced, setRenounced] = useState<string>();
  const [inspection, setInspection] = useState<string>();
  const [search, setSearch] = useState('');
  const [realmPage, setRealmPage] = useState(0);
  const [showUnavailable, setShowUnavailable] = useState(false);
  const [watchedId, setWatchedId] = useState<string>();
  const gate = useRef(0),
    submitting = useRef(false);
  const signature = `${actingRealm}|${actorId}|${JSON.stringify(draft)}`;
  const current = useRef({ state: s, signature });
  current.current = { state: s, signature };
  const allOrders = s.courtActions15!.state.orders;
  const active = allOrders.find((o) => o.status === 'reserved' || o.status === 'committed');
  const pending = active?.order.kind === 'diplomacy' ? (active as DiplomaticProgress15) : undefined;
  const history = allOrders.filter(
    (o): o is DiplomaticProgress15 =>
      o.order.kind === 'diplomacy' &&
      (playerControls(s, sc, o.authorization.realmId) ||
        playerControls(s, sc, o.order.targetRealmId)) &&
      ['completed', 'released'].includes(o.status),
  );
  const watched = allOrders.find((o) => o.id === watchedId && o.order.kind === 'diplomacy') as
    DiplomaticProgress15 | undefined;
  const responseRealm =
    pending?.status === 'committed'
      ? pending.quote.targets[pending.index]?.responders[pending.responseIndex]
      : undefined;
  const incoming = !!pending && !!responseRealm && playerControls(s, sc, responseRealm);
  const ownProposal = !!pending && playerControls(s, sc, pending.authorization.realmId);
  const responseConsent =
    !!pending &&
    (!!pending.order.assets?.length || pending.diplomaticImprovement?.status === 'revised');
  const improveProblem = pending
    ? diplomaticImprovementProblem15(s, sc, pending)
    : 'No incoming proposal.';
  const unchangedImprovement =
    !!pending?.diplomaticImprovement &&
    sameData(pending.order, pending.diplomaticImprovement.originalOrder);
  const targetId = pending
    ? incoming
      ? pending.authorization.realmId
      : pending.order.targetRealmId
    : phase === 'result' && watched
      ? watched.authorization.realmId === actingRealm
        ? watched.order.targetRealmId
        : watched.authorization.realmId
      : draft.targetRealmId;
  const funds = regencyResources15(s, actingRealm);
  const actors = b.characters!.records.filter(
    (c) => characterActor35(b, sc, s, actingRealm, c.id).eligible,
  );
  const authorization = useMemo(
    () => playerAuthorization15(s, sc, actorId, actingRealm),
    [s, sc, actorId, actingRealm],
  );
  const opportunities = useMemo(
    () => actionOpportunitySummary15(s, sc, b, actingRealm, actorId),
    [s, sc, b, actingRealm, actorId],
  );
  const live = useMemo(
    () =>
      !active && phase === 'terms'
        ? diplomacyDraftReview15(s, sc, b, actingRealm, actorId, draft)
        : null,
    [s, sc, b, active, phase, actingRealm, actorId, draft],
  );
  const editing = !active && (phase === 'terms' || phase === 'assets');
  const forecast = useMemo(
    () => editing ? diplomacyForecast15(s, sc, b, authorization, draft) : null,
    [s, sc, b, authorization, editing, draft],
  );
  const bidEffect = actorId === ruler.id && draft.bid !== '0'
    ? forecast?.compare({ bid: '0' }, true)
    : null;
  const reviewCurrent = quoted?.state === s && quoted.signature === signature;
  const agreement = targetId ? relation(s, actingRealm, targetId) : undefined;
  const counterpartRuler = targetId ? rulingRegent(sc, targetId, s) : undefined;
  const deployedRuler =
    counterpartRuler && s.characters?.find((c) => c.regentId === counterpartRuler.id);
  const status = inspection
    ? characterStatusModel(sc, s, actingRealm, { deploymentId: inspection }, b)
    : null;
  useEffect(() => {
    props.onUnitInspectionChange?.(!!status);
    return () => props.onUnitInspectionChange?.(false);
  }, [!!status, props.onUnitInspectionChange]);
  useEffect(
    () => () => {
      gate.current++;
    },
    [],
  );
  useEffect(() => {
    gate.current++;
    setQuoted(undefined);
    setQuoteBusy(false);
    if (phase === 'review') setPhase('terms');
  }, [s, signature]);
  useEffect(() => {
    setActor(props.delegatedActor ?? ruler.id);
  }, [actingRealm, ruler.id]);
  useEffect(() => {
    if (pending) setWatchedId(pending.id);
  }, [pending?.id]);
  useEffect(() => {
    if (watched && ['completed', 'released'].includes(watched.status)) setPhase('result');
  }, [watched?.status, watched?.id]);
  const invalidate = () => {
    gate.current++;
    setQuoted(undefined);
    setQuoteBusy(false);
    onError('');
  };
  const updateDraft = (patch: Partial<DiplomacyDraft15>) => {
    invalidate();
    setDraft((d) => ({ ...d, ...patch }));
  };
  const chooseRealm = (id: string) => {
    invalidate();
    setRenounced(undefined);
    setDraft(emptyDiplomacyDraft15(id));
    setPhase('terms');
  };
  useMapPick15(props, (_, owner) => {
    if (active || phase === 'result') return;
    const problem = owner === actingRealm ? 'Choose a foreign realm.' : diplomaticCounterpartyProblem15(s, sc, b, actingRealm, owner);
    if (problem && !canRenounceAgreement(owner)) {
      invalidate();
      setPhase('realms');
      setDraft(emptyDiplomacyDraft15());
      onError(problem);
    } else chooseRealm(owner);
  });
  const chooseActor = (id: string) => {
    invalidate();
    setActor(id);
    if (id !== ruler.id) setDraft((d) => ({ ...d, bid: '0' }));
  };
  const dispatch = async (request: CourtRequest15) => {
    if (busy || submitting.current) return;
    submitting.current = true;
    onError('');
    try {
      await issue({ type: 'Court15', request });
    } catch (e) {
      onError((e as Error).message);
    } finally {
      submitting.current = false;
    }
  };
  const review = () => {
    if (busy || quoteBusy || active) return;
    invalidate();
    try {
      const order = diplomacyOrder15(draft),
        token = ++gate.current;
      const state = s,
        key = signature;
      setQuoteBusy(true);
      void props
        .work({ kind: 'quote', state, authorization, order })
        .then((result) => {
          if (
            gate.current !== token ||
            current.current.state !== state ||
            current.current.signature !== key
          )
            return;
          if (!result.quote) throw Error('No diplomatic quote was returned.');
          setQuoted({ state, signature: key, order, quote: result.quote, authorization });
          setPhase('review');
        })
        .catch((e) => {
          if (
            gate.current === token &&
            current.current.state === state &&
            current.current.signature === key
          )
            setNotice(String(e.message));
        })
        .finally(() => {
          if (gate.current === token) setQuoteBusy(false);
        });
    } catch (e) {
      setQuoteBusy(false);
      setNotice((e as Error).message);
    }
  };
  const confirm = () => {
    if (!quoted || !reviewCurrent || !quoted.quote.funded || busy || submitting.current || active)
      return;
    submitting.current = true;
    const id = `player-order-${s.turn}-${courtEventCount15(s)}`;
    setWatchedId(id);
    props.onConfirmed(id);
    onError('');
    void issue({
      type: 'Court15',
      request: {
        kind: 'reserve',
        orderId: id,
        authorization: quoted.authorization,
        order: quoted.order,
      },
    })
      .catch((e) => onError((e as Error).message))
      .finally(() => {
        submitting.current = false;
      });
  };
  const respond = (decision: 'accept' | 'oppose' | 'refuse') => {
    if (!pending) return;
    try {
      const request = diplomaticResponse15(s, sc, pending, decision, responseBid);
      if (ownProposal) props.onConfirmed(pending.id);
      void dispatch(request);
    } catch (e) {
      onError((e as Error).message);
    }
  };
  const newNegotiation = () => {
    invalidate();
    setRenounced(undefined);
    setWatchedId(undefined);
    setDraft(emptyDiplomacyDraft15());
    setPhase('realms');
  };
  const close = () => {
    if (!status && !notice && !renounce) props.onClose?.();
  };
  let buttons: [SierraActionControl, SierraActionControl, SierraActionControl] = [
    { label: 'Cancel', onClick: close, disabled: busy },
    {
      label: quoteBusy ? 'Quoting…' : 'Review',
      ariaLabel: 'Review Proposal',
      onClick: review,
      disabled: busy || quoteBusy || !live?.quote,
    },
    { label: 'Done', onClick: close },
  ];
  if (phase === 'assets' && !pending)
    buttons[1] = {
      label: 'Back',
      ariaLabel: 'Back to negotiations',
      onClick: () => setPhase('terms'),
    };
  if (phase === 'realms' || phase === 'result')
    buttons[1] = {
      label: phase === 'result' ? 'New Offer' : 'Review',
      onClick: newNegotiation,
      disabled: phase === 'realms' || !!active || busy,
    };
  if (phase === 'review')
    buttons[1] = {
      label: 'Roll',
      ariaLabel: 'Confirm & Roll',
      onClick: confirm,
      disabled: busy || !reviewCurrent || !quoted?.quote.funded || !!active,
    };
  if (pending?.status === 'reserved')
    buttons = [
      {
        label: 'Cancel',
        ariaLabel: 'Cancel Proposal',
        disabled: busy || !ownProposal,
        onClick: () =>
          void dispatch({
            kind: 'release',
            orderId: pending.id,
            authorization: pending.authorization,
          }),
      },
      {
        label: 'Roll',
        ariaLabel: 'Confirm Proposal',
        disabled: busy || !ownProposal,
        onClick: () => props.onConfirmed(pending.id),
      },
      { label: 'Done', onClick: close },
    ];
  else if (pending && incoming)
    buttons = [
      {
        label: responseConsent ? 'Go Away' : 'Oppose',
        ariaLabel: responseConsent
          ? pending.diplomaticImprovement
            ? 'Refuse Improved Offer'
            : 'Refuse Exchange'
          : 'Oppose Proposal',
        accessKey: responseConsent ? 'g' : 'o',
        disabled: busy,
        onClick: () => respond(responseConsent ? 'refuse' : 'oppose'),
      },
      {
        label: 'Accept',
        ariaLabel: responseConsent
          ? pending.diplomaticImprovement
            ? 'Accept Improved Offer & Roll'
            : 'Consent to Exchange & Roll'
          : 'Support Proposal · 0 RP',
        accessKey: 'a',
        disabled: busy,
        onClick: () => respond('accept'),
      },
      {
        label: 'Improve',
        accessKey: 'i',
        disabled: busy || !!improveProblem,
        title:
          improveProblem ??
          'Ask this NPC to make one revised offer. No extra action or attempt fee.',
        onClick: () =>
          void dispatch({
            kind: 'improve-diplomacy',
            version: 1,
            orderId: pending.id,
            authorization: playerAuthorization15(s, sc, undefined, responseRealm),
          }),
      },
    ];
  else if (pending)
    buttons = [
      { label: 'Cancel', disabled: true },
      {
        label: responseRealm ? 'Reply' : 'Roll',
        ariaLabel: responseRealm ? 'Receive Diplomatic Reply' : 'Resolve Negotiation',
        disabled: busy,
        onClick: () =>
          responseRealm || !ownProposal
            ? void issue({ type: 'AdvanceOther15' })
            : props.onConfirmed(pending.id),
      },
      { label: 'Done', onClick: close },
    ];
  const canRenounceAgreement = (id: string) =>
    ['pact', 'alliance', 'vassal'].includes(relation(s, actingRealm, id)?.kind ?? '') &&
    (gorgonDiplomacyBlocked15(s, actingRealm, id) ||
      diplomaticCounterpartyProblem15(s, sc, b, actingRealm, id) ===
        'This realm has already considered your proposal this season.');
  const realms = sc.realms
    .filter(
      (r) =>
        r.id !== actingRealm &&
        (showUnavailable ||
          !diplomaticCounterpartyProblem15(s, sc, b, actingRealm, r.id) ||
          canRenounceAgreement(r.id)),
    )
    .filter((r) =>
      `${r.name} ${rulingRegent(sc, r.id, s)?.name ?? ''}`
        .toLocaleLowerCase()
        .includes(search.toLocaleLowerCase()),
    );
  const realmColumns = [
    realms.filter((r) => r.domainType !== 'holding'),
    realms.filter((r) => r.domainType === 'holding'),
  ];
  const realmPages = Math.max(1, ...realmColumns.map((c) => Math.ceil(c.length / 5)));
  const page = Math.min(realmPage, realmPages - 1);
  const bodyKey = pending
    ? `${pending.id}-${pending.status}-${responseRealm ?? 'result'}-${pending.diplomaticImprovement?.status ?? 'original'}`
    : `${phase}-${picker.kind}-${picker.direction}`;
  return (
    <div
      className="diplomacy-hd"
      data-testid="diplomacy-hd"
      onKeyDown={(event) => {
        if (!event.ctrlKey && !event.metaKey && ['p', 'r'].includes(event.key.toLowerCase()))
          event.stopPropagation();
      }}
      data-phase={pending ? (incoming ? 'incoming' : pending.status) : phase}
    >
      <SierraActionFrame
        pack={pack}
        title={incoming ? 'Diplomacy Request' : 'Diplomacy'}
        onClose={close}
        buttons={buttons}
        error={props.errorMessage}
        contentKey={bodyKey}
        resources={
          <div className="diplomacy-resources">
            <span>Available · {formatGold(funds.goldAvailable)} · {formatRegency(funds.availableForNewObligations)}</span>
            {editing && (
              <div role="status" aria-label="Diplomatic chance" className="diplomacy-odds">
                {forecast ? (
                  <>
                    <strong>
                      {forecast.empty ? 'Base chance' : 'Chance before responses'} · {forecast.chance}%
                      {!percent && !forecast.refused && !forecast.belowMinimum &&
                        ` · ${actionChance(forecast.threshold, false)}`}
                    </strong>
                    <span>
                      Consideration {consideration15(forecast.reaction)}
                      {forecast.refused ? ' · Audience refused'
                        : !s.unrestrictedDiplomacy && forecast.minimum > 0 && ` · needs ${forecast.minimum}%`}
                    </span>
                  </>
                ) : 'Chance unavailable'}
              </div>
            )}
          </div>
        }
      >
        {phase === 'realms' && !pending ? (
          <>
            <p className="diplomacy-muted">
              Choose a realm here or on the map. Figures show reaction and base chance before responses.
            </p>
            <label className="diplomacy-search">
              Find realm
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setRealmPage(0);
                }}
              />
            </label>
            <div className="diplomacy-realm-columns" aria-label="Diplomatic counterparts">
              {realmColumns.map((column, i) => (
                <section
                  key={i}
                  aria-label={i ? 'Guilds, temples and independent domains' : 'Territorial realms'}
                >
                  <h4>{i ? 'Independent domains' : 'Realms'}</h4>
                  {column.slice(page * 5, (page + 1) * 5).map((r) => {
                    const problem = diplomaticCounterpartyProblem15(s, sc, b, actingRealm, r.id);
                    const base = !problem && !active
                      ? diplomacyForecast15(s, sc, b, authorization, emptyDiplomacyDraft15(r.id))
                      : null;
                    const c = rulingRegent(sc, r.id, s),
                      deployment = s.characters?.find((d) => d.regentId === c?.id);
                    return (
                      <div key={r.id} className="diplomacy-counterparty">
                        <button
                          className={`diplomacy-realm-choice relation-${diplomacyRelationClass15(s, actingRealm, r.id)}`}
                          disabled={!!problem && !canRenounceAgreement(r.id)}
                          title={problem ?? `${c?.name ?? r.name} · Right-click to inspect ruler`}
                          onClick={() => chooseRealm(r.id)}
                          onContextMenu={(e) => {
                            if (deployment) {
                              e.preventDefault();
                              setInspection(deployment.id);
                            }
                          }}
                        >
                          <CampaignShield15
                            pack={pack}
                            scenario={sc} realmId={r.id}
                          />
                          <span>{r.name}</span>
                          <strong>
                            {diplomaticReaction(s, r.id, actingRealm)}%
                            {base && <b> · {base.chance}%</b>}
                          </strong>
                        </button>
                        {problem && <small>{problem}</small>}
                      </div>
                    );
                  })}
                </section>
              ))}
            </div>
            {!realms.length && <p>No eligible counterparties match.</p>}
            {realmPages > 1 && (
              <nav className="sierra-list-pages" aria-label="Diplomatic realm pages">
                <button disabled={page === 0} onClick={() => setRealmPage(page - 1)}>
                  Previous Page
                </button>
                <span>
                  {page + 1}/{realmPages}
                </span>
                <button disabled={page >= realmPages - 1} onClick={() => setRealmPage(page + 1)}>
                  Next Page
                </button>
              </nav>
            )}
            <label className="diplomacy-show-unavailable">
              <input
                type="checkbox"
                checked={showUnavailable}
                onChange={(e) => {
                  setShowUnavailable(e.target.checked);
                  setRealmPage(0);
                }}
              />
              Show unavailable realms
            </label>
            <p className="diplomacy-legend">
              <span className="relation-war">War</span> ·{' '}
              <span className="relation-dislike">Dislike</span> ·{' '}
              <span className="relation-pact">Permissive</span> ·{' '}
              <span className="relation-alliance">Full allies</span> ·{' '}
              <span className="relation-vassal">Vassals</span> · Neutrals
            </p>
          </>
        ) : (
          <>
            {targetId && (
              <DiplomacyIdentity15
                state={s}
                scenario={sc}
                pack={pack}
                realmId={targetId}
                onRealm={
                  !pending && phase !== 'result'
                    ? () => {
                        invalidate();
                        setPhase('realms');
                      }
                    : undefined
                }
                onInspect={deployedRuler ? () => setInspection(deployedRuler.id) : undefined}
              />
            )}
            {pending ? (
              <section
                aria-label={
                  incoming ? 'Incoming diplomatic proposal' : 'Outgoing diplomatic proposal'
                }
              >
                <div className="diplomacy-offer-heading">
                  <h3>
                    {pending.status === 'reserved'
                      ? 'Awaiting confirmation'
                      : incoming
                        ? pending.diplomaticImprovement?.status === 'revised'
                          ? unchangedImprovement
                            ? 'Final Diplomatic Offer'
                            : 'Improved Diplomatic Offer'
                          : 'Diplomatic Offer'
                        : responseRealm
                          ? 'Awaiting diplomatic reply'
                          : 'Reply recorded'}
                  </h3>
                  <span>Ambassador · {characterName15(sc, pending.authorization.characterId)}</span>
                </div>
                <DiplomacySummary15
                  props={props}
                  order={pending.order}
                  quote={pending.quote}
                  proposer={pending.authorization.realmId}
                  incoming={incoming}
                  revision={pending.diplomaticImprovement}
                />
                {pending.diplomaticImprovement && (
                  <div className="diplomacy-revision">
                    <div role="status" aria-atomic="true">
                      {pending.diplomaticImprovement.status !== 'revised'
                        ? 'No revised offer is possible. The negotiation ends without an agreement.'
                        : unchangedImprovement
                          ? 'The proposer stands by the original terms. Your answer is required.'
                          : diplomaticRevisionChanges15(s, sc, pending).map(line => (
                              <strong key={line}>{line}</strong>
                            ))}
                    </div>
                    <details>
                      <summary>Original proposal</summary>
                      <DiplomacySummary15
                        props={props}
                        order={pending.diplomaticImprovement.originalOrder}
                        quote={pending.diplomaticImprovement.originalQuote}
                        proposer={pending.authorization.realmId}
                        incoming={incoming}
                      />
                    </details>
                  </div>
                )}
                <DiplomacyCosts15 quote={pending.quote} />
                {incoming && (
                  <p className="diplomacy-muted">
                    {realmName15(sc, pending.authorization.realmId)} pays the fee. You spend only your chosen RP. Transfers require success.
                  </p>
                )}
                {pending.status === 'reserved' ? (
                  <p>
                    Review the saved terms. Cancelling now releases the reservation without spending
                    its fee or action.
                  </p>
                ) : incoming ? (
                  <>
                    <p>
                      {responseConsent
                        ? 'Accept rolls for the terms shown above. Go Away refuses the offer.'
                        : 'Support costs no RP. Oppose spends the amount below. The roll decides the outcome.'}
                    </p>
                    <div className="diplomacy-reply">
                      <label>
                        RP opposition
                        <input
                          inputMode="numeric"
                          value={responseBid}
                          onChange={(e) => setResponseBid(e.target.value)}
                        />
                      </label>
                      {responseConsent && (
                        <button disabled={busy} onClick={() => respond('oppose')}>
                          Consent with RP Opposition
                        </button>
                      )}
                    </div>
                    <p className="diplomacy-muted">
                      {improveProblem ??
                        'Improve requests one revised offer.'}{' '}
                      Escape leaves the offer pending.
                    </p>
                  </>
                ) : (
                  <p>
                    {responseRealm
                      ? `${realmName15(sc, responseRealm)} must record its response. A zero-RP reply still requires the agreement roll.`
                      : 'The recorded response is ready for deterministic resolution.'}{' '}
                    Committed fees cannot be cancelled.
                  </p>
                )}
              </section>
            ) : phase === 'result' && renounced ? (
              <section className="diplomacy-result" role="status" aria-label="Diplomatic result">
                <h3>Agreement Renounced</h3>
                <p>
                  The renunciation of {realmName15(sc, renounced)} was recorded. Passage, fealty, RP
                  pledges and reciprocal GB tribute ended without transferring titles.
                </p>
                <p>This free diplomatic operation is retained in your correspondence.</p>
              </section>
            ) : phase === 'result' && watched ? (
              <section className="diplomacy-result" role="status" aria-label="Diplomatic result">
                <h3>
                  {watched.status === 'released'
                    ? 'Proposal Cancelled'
                    : watched.results[0]?.success
                      ? 'Agreement Accepted'
                      : 'Agreement Rejected'}
                </h3>
                <p>
                  {watched.status === 'released'
                    ? 'The uncommitted reservation was released. No attempt fee or action was spent.'
                    : watched.results[0]?.success
                      ? 'The agreement and its accepted terms have been recorded.'
                      : 'The proposal failed. Conditional property and payments did not transfer; the committed attempt and RP remain spent.'}
                </p>
                {watched.diplomaticImprovement && (
                  <>
                    <p>
                      {watched.diplomaticImprovement.status === 'revised'
                        ? 'One improved offer was requested. The terms below are the final revised offer.'
                        : 'An improvement was requested, but the proposer could not provide a legal, affordable revision.'}
                    </p>
                    <details>
                      <summary>Original proposal</summary>
                      <DiplomacySummary15
                        props={props}
                        order={watched.diplomaticImprovement.originalOrder}
                        quote={watched.diplomaticImprovement.originalQuote}
                        proposer={watched.authorization.realmId}
                      />
                    </details>
                  </>
                )}
                {watched.results.map((r, i) => (
                  <p key={i}>
                    {checkResult(r, percent)} · {r.success ? 'success' : 'failure'}
                  </p>
                ))}
                <DiplomacySummary15
                  props={props}
                  order={watched.order}
                  quote={watched.quote}
                  proposer={watched.authorization.realmId}
                />
                <DiplomacyCosts15 quote={{ ...watched.quote, rp: orderSpend15(watched).rp }} />
                {watched.results[0]?.success &&
                  watched.order.treaty === 'vassal' &&
                  fealtyTo(s, watched.order.targetRealmId)?.liege ===
                    watched.authorization.realmId && (
                    <p>
                      The subject remains independent unless a separately authorized incorporation
                      is completed.{' '}
                      {props.onVassals && <button onClick={props.onVassals}>Review Vassals</button>}
                    </p>
                  )}
              </section>
            ) : phase === 'assets' ? (
              <DiplomacyAssetPicker15
                key={`${picker.direction}-${picker.kind}`}
                state={s}
                scenario={sc}
                realmId={actingRealm}
                targetId={draft.targetRealmId}
                selection={picker}
                assets={draft.assets}
                forecast={forecast}
                onChange={(assets) => updateDraft({ assets })}
              />
            ) : phase === 'review' && quoted && reviewCurrent ? (
              <section aria-label="Review diplomatic agreement">
                <h3>Review the proposed agreement</h3>
                <p>Ambassador: {characterName15(sc, quoted.authorization.characterId)}</p>
                <DiplomacyCosts15 quote={quoted.quote} />
                <DiplomacySummary15
                  props={props}
                  order={quoted.order}
                  quote={quoted.quote}
                  proposer={actingRealm}
                />
                <p>
                  Gold and property change hands together only if both parties agree.
                </p>
                <p>
                  Consideration{' '}
                  {consideration15(BigInt(quoted.quote.diplomatic!.reactionUnits))}
                  {!s.unrestrictedDiplomacy && ` · minimum ${quoted.quote.diplomatic!.minimum}%`}. Success before responses{' '}
                  {actionChance(quoted.quote.diplomatic!.threshold, percent)}.
                </p>
                <p>
                  Your counterpart can spend RP to oppose this offer.
                </p>
                {!quoted.quote.funded && (
                  <p role="alert">Available funds do not cover this quote.</p>
                )}
                <button
                  onClick={() => {
                    invalidate();
                    setPhase('terms');
                  }}
                >
                  Edit Terms
                </button>
              </section>
            ) : (
              <fieldset className="petition-sheet" disabled={busy || !!active}>
                <legend>Negotiation terms</legend>
                <label>
                  Ambassador
                  <select disabled={!!props.delegatedActor} value={actorId} onChange={(e) => chooseActor(e.target.value)}>
                    {actors.map((c) => (
                      <option key={c.id} value={c.id}>
                        {characterEdit(s, c.id)?.name ?? c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="diplomacy-muted">
                  Domain {opportunities.standardAvailable ? 'available' : 'used'} · personal{' '}
                  {opportunities.personalAvailable ? 'available' : 'used'} · Court{' '}
                  {opportunities.courtSlots.length}
                </p>
                <DiplomacyNegotiation15
                  state={s}
                  scenario={sc}
                  pack={pack}
                  realmId={actingRealm}
                  actorId={actorId}
                  draft={draft}
                  forecast={forecast}
                  onChange={updateDraft}
                  quote={live?.quote}
                  onAssets={(selection) => {
                    invalidate();
                    setPicker(selection);
                    setPhase('assets');
                  }}
                />
                <label>
                  RP bid
                  <input
                    inputMode="numeric"
                    value={draft.bid}
                    disabled={actorId !== ruler.id}
                    onChange={(e) => updateDraft({ bid: e.target.value })}
                  />
                  {bidEffect && <b aria-hidden="true" className="diplomacy-change">{chanceChange15(bidEffect.chance)}</b>}
                </label>
                {actorId !== ruler.id && (
                  <p className="diplomacy-muted">
                    A lieutenant cannot spend the regent's RP to modify the roll.
                  </p>
                )}
                {live?.quote && <DiplomacyCosts15 quote={live.quote} />}
                {live?.reason && (
                  <p className="diplomacy-restriction" role="status" data-shortfall={forecast?.belowMinimum && !forecast.refused}>
                    {forecast?.belowMinimum && !forecast.refused
                      ? `Short by ${consideration15(120n * BigInt(forecast.minimum) - forecast.reaction)}. RP cannot help yet.`
                      : live.reason} <button onClick={() => setNotice(live.reason!)}>Explain</button>
                  </p>
                )}
                {['pact', 'alliance', 'vassal'].includes(agreement?.kind ?? '') && (
                  <button disabled={busy} onClick={() => setRenounce(true)}>
                    Renounce Agreement
                  </button>
                )}
              </fieldset>
            )}
          </>
        )}
        {!pending &&
          (history.length > 0 ||
            s.courtActions15!.events.some((e) => e.request.kind === 'renounce-agreement')) && (
            <details className="diplomacy-history">
              <summary>Diplomatic correspondence</summary>
              {[...history]
                .reverse()
                .slice(0, 8)
                .map((o) => (
                  <button
                    key={o.id}
                    onClick={() => {
                      invalidate();
                      setRenounced(undefined);
                      setWatchedId(o.id);
                      setPhase('result');
                    }}
                  >
                    {realmName15(sc, o.authorization.realmId)} →{' '}
                    {realmName15(sc, o.order.targetRealmId)} ·{' '}
                    {o.status === 'released'
                      ? 'Cancelled'
                      : o.results[0]?.success
                        ? 'Accepted'
                        : 'Rejected'}
                  </button>
                ))}
              {s
                .courtActions15!.events.filter((e) => e.request.kind === 'renounce-agreement')
                .slice(-8)
                .reverse()
                .map(
                  (e) =>
                    e.request.kind === 'renounce-agreement' &&
                    playerControls(s, sc, e.request.authorization.realmId) && (
                      <p key={e.id}>
                        {realmName15(sc, e.request.authorization.realmId)} renounced{' '}
                        {realmName15(sc, e.request.targetRealmId)}.
                      </p>
                    ),
                )}
            </details>
          )}
      </SierraActionFrame>
      {status && (
        <CharacterStatus
          key={status.id}
          model={status}
          pack={pack}
          onClose={() => setInspection(undefined)}
          onInventory={() => {}}
        />
      )}
      {(notice || renounce) && (
        <Modal
          title={renounce ? 'Renounce Agreement' : 'Diplomatic Terms'}
          onClose={() => {
            setNotice(undefined);
            setRenounce(false);
          }}
          className="sierra-hold"
          style={strategicMaterials(pack)}
        >
          <p>
            {renounce
              ? `Renounce the agreement with ${realmName15(sc, targetId)}? Passage, fealty, RP pledges and GB tribute end. Their reaction falls by 25 points. Sovereignty and holdings stay intact.`
              : notice}
          </p>
          {!renounce && forecast?.belowMinimum && (
            <p>Current consideration is {consideration15(forecast.reaction)}. You need {forecast.minimum}% before the roll.
              {' '}Each GB offered adds 2 percentage points of consideration. Each GB of seasonal tribute adds 5.
            </p>
          )}
          {!renounce && draft.treaty === 'vassal' && sc.realms.find(r => r.id === targetId)?.domainType === 'holding' && (
            <p>If accepted, the ruler joins you as a lieutenant and the domain’s holdings transfer to you.</p>
          )}
          {renounce && (
            <button
              disabled={busy || submitting.current}
              onClick={() => {
                if (submitting.current || busy) return;
                submitting.current = true;
                void issue({
                  type: 'Court15',
                  request: { kind: 'renounce-agreement', targetRealmId: targetId, authorization },
                })
                  .then((ok) => {
                    if (ok) {
                      setRenounce(false);
                      setWatchedId(undefined);
                      setRenounced(targetId);
                      setPhase('result');
                    }
                  })
                  .catch((e) => onError((e as Error).message))
                  .finally(() => {
                    submitting.current = false;
                  });
              }}
            >
              Confirm Renunciation
            </button>
          )}
          <button
            onClick={() => {
              setNotice(undefined);
              setRenounce(false);
            }}
          >
            {renounce ? 'Keep Agreement' : 'Back to Terms'}
          </button>
        </Modal>
      )}
    </div>
  );
}
