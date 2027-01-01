import { actionChance, checkResult, usePercentageOdds } from './action-chance';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  actionOpportunitySummary15,
  observedForces15,
  actionThreshold15,
  bidTurn15,
  goldFromGB,
  orderSpend15,
  regencyResources15,
  playerCommandRealm15,
  characterActor35,
  characterEdit,
  courtEventCount15,
  courtQuote15,
  formatGold,
  formatRegency,
  playerAuthorization15,
  responseAuthorization15,
  responseHoldingGroups15,
  regencyPoints,
  sacrificeQuote15,
  rulingRegent,
  knownRealmSpells15,
  legalCourtSeat15,
  politicalReceipts15,
  realmSpellSupport15,
  realmEffectActive15,
  sourceHandler35,
  spellEntitlement35,
  transportItemSupport15,
  SUMMONING_TYPES15,
  type DevelopmentOrder15,
  type CourtRequest15,
  type CourtProjection15,
} from '../../../packages/core';
import type { PlayerWorkResult15 } from './player-worker15';
import { RealmMagicFrame } from './RealmMagicFrame';
import { SierraActionFrame } from './SierraActionFrame';
import { CharacterField15, useMapPick15 } from './SierraOrderWorkflow15';
import { DevelopmentActionFields15, DevelopmentOrderSummary15 } from './DevelopmentActionFields15';
import { guildEndpoints15, summonConsequences15 } from './magic-commerce-ui15';
import {
  contestChoices15, palaceAt15, palaceOrderLevel15, palaceSites15, palaceStatus15, taxTargets15,
  developmentOrder15, developmentReview15, isDevelopmentScreen15, SIERRA_ACTION_HELP15, type DevelopmentInput15,
} from './sierra-development15';
import { palaceIcon } from '../../../packages/rendering/architecture';
import { IntelligenceReports15 } from './IntelligenceReports15';
import { RecruitLieutenant15 } from './RecruitLieutenant15';
import { CastleConstructionStatus15, StrategicActionFields15, StrategicQuoteDetails15 } from './StrategicActionFields15';
import { emptyStrategicDraft15, roadChoices15, isStrategicUI15, strategicOrderFromInput15, strategicChoices15, strategicReview15, strategicResult15, strategicTargetSummary15, roadPreview15 } from './strategic-action-ui15';
import type { RoadPreview15 } from '../../../packages/rendering/types';

import type { SierraProps15 as Props } from './SierraCampaign15';
import {
  orderName15,
  orderResponder15,
  otherResponders15,
  assetName15,
  characterName15,
  actionForOrder15,
  spellOrderFromInput15,
  provinceName15,
} from './sierra-navigation15';
const orderKinds: [DevelopmentOrder15['kind'], string][] = [
  ['create-holding', 'Create Holding'],
  ['rule-holding', 'Rule Holding'],
  ['realm-rule', 'Realm Rule'],
  ['rule-province', 'Rule Province'],
  ['increase-court', 'Increase Court'],
  ['build-palace', 'Build Palace'],
  ['fortify', 'Fortify'],
  ['agitate', 'Agitate'],
  ['build-road', 'Build Road'],
  ['assassinate', 'Military Assassination'],
  ['spy-units', 'Spy on Units'],
  ['assassinate-character', 'Assassinate Character / Regent'],
  ['recruit-lieutenant', 'Recruit Lieutenant'],
  ['trade-route', 'Guild Trade Contract'],
  ['forge-ley', 'Forge Ley Line'],
  ['cast-realm', 'Realm Magic'],
  ['tax-decree', 'Tax Decree'],
  ['seizure', 'Law Seizure'],
  ['contest', 'Political Contest'],
  ['restore-holding', 'Restore Holding'],
  ['military-suppress', 'Military Suppression'],
  ['military-destroy', 'Military Destruction'],
];
const multi = (e: React.ChangeEvent<HTMLSelectElement>) =>
  Array.from(e.target.selectedOptions, (o) => o.value);
function PalaceIcon15() {
  return <img src={palaceIcon} alt="" width={52} height={52} onError={e => { e.currentTarget.hidden = true; }} />;
}

function OrderReport15({ state, scenario, record }: {
  state: Props['state']; scenario: Props['scenario']; record: CourtProjection15['orders'][number];
}) {
  const percent = usePercentageOdds();
  const { order, quote, results } = record;
  const paid = orderSpend15(record);
  const cancelled = record.status === 'released';
  const province = (id: string) => scenario.provinces.find(p => p.id === id)?.name ?? id;
  const builtLevel = order.kind === 'build-palace' ? palaceOrderLevel15(state, record.id) : undefined;
  const title = order.kind !== 'build-palace' ? orderName15(order.kind)
    : !builtLevel ? 'Palace construction' : builtLevel === 1 ? 'Build Palace' : 'Upgrade Palace';
  return <div className="strategic-order-report">
    <h3>{title} · {cancelled ? 'Cancelled' : 'Resolved'}</h3>
    {cancelled ? <p>The reservation was released. No attempt was made.</p> : <>
      {!isStrategicUI15(order.kind) && results.map((r, i) => {
        const target = quote.targets[i];
        const level = target?.level;
        const change = order.kind === 'create-holding'
          ? r.success ? 'Level 0 holding established' : 'No holding established'
          : level !== undefined && ['rule-province', 'rule-holding', 'realm-rule'].includes(order.kind)
            ? r.success ? `Level ${level} → ${level + 1}` : `Level ${level} unchanged`
            : '';
        return <p key={i}>
          <strong>{province(r.provinceId)}{target?.holdingType && ' · ' + target.holdingType} · {r.success ? 'Success' : 'Failure'}</strong>
          {change && <span> · {change}</span>}<br/>
          {checkResult(r, percent)}
        </p>;
      })}
      {order.kind === 'increase-court' && <p>Court improved by one level. New actions take effect next round and upkeep changes next season.</p>}
      {order.kind === 'build-palace' && <p>{province(order.provinceId)} · Palace construction started{builtLevel && ` for level ${builtLevel}`}.</p>}
      {order.kind === 'tax-decree' && <p>Taxes {order.direction === 'raise' ? 'raised' : 'lowered'} one step in {order.provinceIds.map(province).join(', ')}.</p>}
      {strategicResult15(state, scenario, record, percent).map((line, i) => <p key={i}>{line}</p>)}
      <p>Order cost · {formatGold(paid.gold)} · {formatRegency(paid.rp)}
        {!!record.execution?.output && <> · Output {formatGold(record.execution.output)}</>}
      </p>
    </>}
  </div>;
}

export function Orders15(
  props: Props & {
    onError: (s: string) => void;
    actionKind: DevelopmentOrder15['kind'];
    onActionKind: (k: DevelopmentOrder15['kind']) => void;
    initialHolding?: string;
    onConfirmed: (id: string) => void;
    onClose?: () => void;
    errorMessage?: string;
    onRoadPreview?: (preview: RoadPreview15) => void;
  },
) {
  const { state: s, scenario: sc, overlays: b, busy, issue, onError } = props;
  const actingRealm = props.actingRealm ?? playerCommandRealm15(s, sc);
  const percent = usePercentageOdds();
  const kind = props.actionKind,
    setKind = props.onActionKind;
  const [actorId, setActor] = useState(props.delegatedActor ?? rulingRegent(sc, actingRealm, s)!.id);
  const [holdingId, setHolding] = useState(
    s.holdings.find((h) => h.realmId === actingRealm)?.id ?? '',
  );
  const [toHoldingId, setToHolding] = useState(s.holdings[0]?.id ?? '');
  const [holdingType, setHoldingType] = useState<'law' | 'guild' | 'temple' | 'source'>('law');
  const [bid, setBid] = useState('0');
  const [responseGold, setResponseGold] = useState('0');
  const [targets, setTargets] = useState<string[]>([]);
  const [units, setUnits] = useState<string[]>([]);
  const [victims, setVictims] = useState<string[]>([]);
  const [spellId, setSpell] = useState(
    sc.spells.find((sp) => realmSpellSupport15(sc, sp.id).implemented)?.id ?? '',
  );
  const [amount, setAmount] = useState('1');
  const [levels, setLevels] = useState(1);
  const [direction, setDirection] = useState<'raise' | 'lower'>('raise');
  const [chosenOpportunity, setOpportunity] = useState<'standard' | 'court'>();
  const [transport, setTransport] = useState('');
  const [routeMode, setRouteMode] = useState<'land' | 'sea'>('land');
  const [effect, setEffect] = useState('');
  const [fort, setFort] = useState('');
  const [summonTypes, setSummonTypes] = useState<string[]>([]);
  const [transportDest, setTransportDest] = useState('');
  const [useStaff, setUseStaff] = useState(false);
  const [responseSide, setResponseSide] = useState<'support' | 'oppose'>('oppose');
  const [strategicDraft, setStrategicDraft] = useState(emptyStrategicDraft15);
  const [recruitId, setRecruitId] = useState('');
  const [quoted, setQuoted] = useState<{
    order: DevelopmentOrder15;
    quote: NonNullable<PlayerWorkResult15['quote']>;
  }>();
  const quoteToken = useRef(0);
  const submitting = useRef(false);
  useEffect(() => () => { quoteToken.current++; }, []);
  useEffect(() => {
    quoteToken.current++;
    submitting.current = false;
    setQuoted(undefined);
  }, [
    s,
    kind,
    actorId,
    holdingId,
    toHoldingId,
    holdingType,
    bid,
    targets,
    units,
    victims,
    spellId,
    amount,
    levels,
    direction,
    chosenOpportunity,
    transport,
    routeMode,
    effect,
    fort,
    summonTypes,
    transportDest,
    useStaff,
    props.selected,
    strategicDraft,
    recruitId,
  ]);
  const authorization = playerAuthorization15(s, sc, actorId);
  const opportunities = useMemo(
    () => actionOpportunitySummary15(s, sc, b, actingRealm, actorId),
    [s, sc, b, actorId],
  );
  const canUseStandard = opportunities.standardAvailable && opportunities.personalAvailable;
  const opportunity = !canUseStandard && opportunities.courtSlots.length ? 'court' :
    opportunities.courtSlots.length ? chosenOpportunity ?? 'standard' : 'standard';
  const palaceSites = useMemo(() => kind === 'fortify' || kind === 'build-palace'
    ? palaceSites15(s, actingRealm) : [], [kind, s, actingRealm]);
  // Keep the chosen action when a map pick misses an eligible site.
  const [upgrading, setUpgrading] = useState(() =>
    kind === 'build-palace' && !!palaceAt15(s, actingRealm, props.selected)?.level);
  const sites = useMemo(() => {
    if (kind === 'tax-decree') return taxTargets15(s, sc, b, authorization, direction);
    if (kind === 'build-palace') return palaceSites.filter(site => !!site.palaceLevel === upgrading);
    if (kind === 'recruit-lieutenant') return s.provinces.filter(p => legalCourtSeat15(s, actingRealm, p.id));
    return null;
  }, [s, sc, b, kind, actingRealm, actorId, direction, palaceSites, upgrading]);
  const targetId = sites ? sites.find(p => p.id === props.selected)?.id ?? '' : props.selected;
  useEffect(() => {
    if (kind === 'tax-decree') setTargets([]);
  }, [kind, direction, props.selected]);
  useEffect(() => { setVictims([]); }, [holdingId]);
  const p = s.courtActions15!.state;
  const pending = p.orders.find(o => o.status === 'reserved' || o.status === 'committed');
  const palaceOrder = pending?.order ?? quoted?.order;
  const palaceTarget = palaceOrder?.kind === 'build-palace' ? palaceOrder.provinceId : targetId;
  const palaceLevel = kind === 'build-palace'
    ? palaceAt15(s, pending?.authorization.realmId ?? actingRealm, palaceTarget)?.level ?? 0 : 0;
  const orderTitle = kind === 'build-palace' && (palaceTarget ? palaceLevel > 0 : upgrading)
    ? 'Upgrade Palace' : orderName15(kind);
  const frameTitle = kind === 'build-palace' ? orderTitle : actionForOrder15(kind)?.label ?? orderTitle;
  const [watched, setWatched] = useState<string>();
  const [historyOpen, setHistoryOpen] = useState(false);
  useEffect(() => {
    if (pending && pending.authorization.realmId === actingRealm) setWatched(pending.id);
  }, [pending?.id, actingRealm]);
  const recent = p.orders.filter(o => o.authorization.realmId === actingRealm &&
    ['completed', 'released'].includes(o.status)).slice(-5).reverse();
  const result = !pending && recent.find(o => o.id === watched && o.order.kind === kind);
  const strategic = isStrategicUI15(kind);
  const development = isDevelopmentScreen15(kind);
  const provinceBids = kind === 'rule-province' && !!s.domainRules.allowProvinceBids;
  const developmentDraft: DevelopmentInput15 = { provinceId: targetId, holdingId, targetHoldingId: toHoldingId, holdingType, targets, opportunity, bid: kind === 'rule-province' && !provinceBids ? '0' : bid };
  const developmentReview = useMemo(() => development || (kind === 'build-palace' && targetId && !pending)
    ? developmentReview15(s, sc, b, authorization, kind, developmentDraft) : null,
    [s, sc, b, actorId, kind, targetId, holdingId, toHoldingId, holdingType, targets, bid, opportunity, pending]);
  const draftQuote = developmentReview?.quote;
  const draftOrder = developmentReview?.order;
  const previewChance = draftQuote?.targets[0] && draftOrder
    ? actionChance(actionThreshold15(draftOrder, draftQuote, draftQuote.targets[0]), percent) : '';
  const funds = regencyResources15(s, actingRealm);
  const provinceTarget = provinceBids && draftQuote?.targets[0];
  const guarantee = provinceTarget ? Math.max(0, provinceTarget.dc - provinceTarget.personalBonus - 1) : 0;
  const choices = useMemo(() => strategic ? strategicChoices15(s, sc, b, authorization) : null, [s, sc, b, actorId, strategic]);
  const strategicReview = useMemo(() => strategic ? strategicReview15(s, sc, b, authorization, kind, props.selected, strategicDraft) : null, [s, sc, b, actorId, kind, props.selected, strategicDraft]);
  const roadPreview = useMemo(() => kind === 'build-road' ? roadPreview15(s, sc, actingRealm, pending?.order.kind === 'build-road' ? pending.order.from : props.selected, pending?.order.kind === 'build-road' ? pending.order.to : strategicDraft.to) : [], [s, sc, actingRealm, kind, props.selected, strategicDraft.to, pending]);
  useEffect(() => { props.onRoadPreview?.(roadPreview); }, [roadPreview, props.onRoadPreview]);
  useEffect(() => () => props.onRoadPreview?.([]), [props.onRoadPreview]);
  const pendingTarget = pending?.quote.targets[pending.index];
  const responseRealm = orderResponder15(pending);
  useEffect(() => {
    if (responseRealm === actingRealm) {
      setBid('0');
      setResponseGold('0');
      setTargets([]);
    }
  }, [responseRealm, actingRealm, pending?.id, pending?.index]);
  const responderAuth = pending && responseRealm === actingRealm
    ? responseAuthorization15(s, sc, b, pending, playerAuthorization15(s, sc, undefined, actingRealm))
    : authorization;
  const canBidRP = !pending?.bidding || responderAuth.characterId === rulingRegent(sc, actingRealm, s)?.id;
  const responseGroups = pending && responseRealm === actingRealm && !isStrategicUI15(pending.order.kind)
    ? responseHoldingGroups15(s, sc, b, pending, responderAuth)
    : [];
  const chosenGroups = responseGroups.filter(g => targets.includes(g.records[0]!.id));
  const own = s.holdings.filter((h) => h.realmId === actingRealm);
  const contest = useMemo(() => kind === 'contest' || kind === 'restore-holding'
    ? contestChoices15(s, actingRealm, kind === 'restore-holding') : undefined, [kind, s, actingRealm]);
  const localContests = contest?.filter(c => c.holding.provinceId === props.selected);
  const rival = localContests?.find(c => c.holding.id === toHoldingId) ?? localContests?.[0];
  const fromOptions = localContests ? (kind === 'restore-holding'
    ? localContests.map(c => c.holding) : rival?.attackers ?? []) : own.filter(
    (h) =>
      !h.destroyed &&
      (kind === 'trade-route'
        ? h.type === 'guild' && h.level > 0
        : kind === 'forge-ley'
          ? h.type === 'source'
          : kind === 'seizure'
            ? h.type === 'law' && h.level > 0
            : ['rule-holding', 'restore-holding', 'contest'].includes(kind)
              ? h.provinceId === props.selected
              : true),
  );
  const targetOptions = localContests?.map(c => c.holding) ?? s.holdings.filter(
    (h) =>
      !h.destroyed &&
      (kind === 'trade-route'
        ? h.type === 'guild' && h.level > 0
        : kind === 'forge-ley'
          ? h.type === 'source'
          : kind.startsWith('military-')
            ? h.type !== 'source' && h.provinceId === props.selected
            : h.provinceId === props.selected),
  );
  useMapPick15(props, (id) => {
    if (pending) return;
    setWatched(undefined);
    setHistoryOpen(false);
    if (kind === 'build-road') {
      const endpoint = roadChoices15(s, sc, actingRealm, props.selected).find(p=>p.id === id);
      if (endpoint && !endpoint.reason && !strategicDraft.to) {
        setStrategicDraft({...strategicDraft, to: id});
      } else {
        props.onSelect(id);
        setStrategicDraft({...strategicDraft, to: ''});
      }
    }
    if (kind === 'rule-holding' || kind === 'rule-province') {
      const owned = s.provinces.some(p=>p.id === id && p.owner === actingRealm);
      setKind(owned ? 'rule-province' : 'rule-holding');
    }
    if (kind === 'agitate' && !strategicDraft.agitation.some(t=>t.provinceId === id)) {
      const choice = choices?.agitation.find(c=>c.id === id);
      if (choice && (!choice.raise || !choice.lower))
        setStrategicDraft({...strategicDraft, agitation: [...strategicDraft.agitation,
          {provinceId:id, direction: choice.raise ? 'lower' : 'raise', gold:'0', rp:'0'}]});
      else onError(choice?.raise || 'Choose a province where loyalty can change.');
    }
  });
  useEffect(() => {
    if (!pending) {setBid('0'); setUnits([]);}
  }, [props.selected, kind, actorId]);
  useEffect(() => {
    const sheet=b.characters?.records.find((c) => c.id === actorId);
    setSpell((sheet ? knownRealmSpells15(s,sheet) : []).find((id) => realmSpellSupport15(sc,id).implemented) ?? '');
  }, [actorId]);
  useEffect(() => {
    const h = s.holdings.find((h) => h.id === props.initialHolding);
    if (h?.realmId === actingRealm) setHolding(h.id);
    else if (h) setToHolding(h.id);
  }, [props.initialHolding]);
  useEffect(() => {
    if (!fromOptions.some((h) => h.id === holdingId))
      setHolding(
        fromOptions.find((h) => h.id === props.initialHolding)?.id ?? fromOptions[0]?.id ?? '',
      );
    if (!targetOptions.some((h) => h.id === toHoldingId))
      setToHolding(
        targetOptions.find((h) => h.id === props.initialHolding)?.id ?? targetOptions[0]?.id ?? '',
      );
  }, [kind, props.selected, toHoldingId, s]);
  useEffect(() => {
    setUnits([]);
    setTargets([]);
    setEffect('');
    setFort('');
    setSummonTypes([]);
    setTransportDest('');
    setUseStaff(false);
  }, [kind, spellId]);
  const realmName = (id: string) => sc.realms.find((r) => r.id === id)?.name ?? id;
  const holdingName = (id: string) => {
    return assetName15(s, sc, id);
  };
  const points = () => {
    if (!/^(0|[1-9][0-9]*)$/.test(bid)) throw Error('RP bids must be whole nonnegative points.');
    return regencyPoints(BigInt(bid));
  };
  const makeOrder = (): DevelopmentOrder15 => {
    if (strategic) return strategicOrderFromInput15(kind, props.selected, strategicDraft);
    if (development || kind === 'build-palace') return developmentOrder15(kind, developmentDraft);
    const provinceId = targetId;
    switch (kind) {
      case 'recruit-lieutenant':
        if (!recruitId) throw Error('Choose an available lieutenant.');
        return { kind, characterId:recruitId, provinceId };
      case 'declare-war':
      case 'investiture':
      case 'incorporate-domain':
        throw Error('Use the Investiture ceremony window.');
      case 'diplomacy':
        throw Error('Choose a proposal in the Diplomacy window.');
      case 'create-holding':
        return { kind, provinceId, holdingType, bid: points() };
      case 'rule-holding':
        return { kind, holdingId, bid: points() };
      case 'realm-rule':
        return { kind, targets: targets.map((holdingId) => ({ holdingId, bid: points() })) };
      case 'rule-province':
        return { kind, provinceId };
      case 'increase-court':
        return { kind, opportunity };
      case 'trade-route':
        return {
          kind,
          fromHoldingId: holdingId,
          toHoldingId,
          mode: routeMode,
          bid: points(),
          ...(transport && routeMode === 'sea' ? { transportUnitId: transport } : {}),
        };
      case 'forge-ley':
        return { kind, fromHoldingId: holdingId, toHoldingId, bid: points() };
      case 'cast-realm':
        return spellOrderFromInput15({
          spellId,
          provinceId,
          targets,
          units,
          amount,
          levels,
          effect,
          fort,
          direction,
          summonTypes,
          destination: transportDest,
          itemInstanceId: useStaff ? transportItemSupport15(s, actorId)?.instanceId : undefined,
        });
      case 'tax-decree':
        return {
          kind,
          provinceIds: [...new Set([provinceId, ...targets])],
          direction,
          opportunity,
        };
      case 'seizure':
        return { kind, lawHoldingId: holdingId, victimReceiptIds: victims, bid: points() };
      case 'contest':
        return { kind, attackingHoldingId: holdingId, targetHoldingId: toHoldingId, bid: points() };
      case 'restore-holding':
        return { kind, targetHoldingId: holdingId, bid: points() };
      case 'military-suppress':
        return { kind, targetHoldingId: toHoldingId, unitIds: units };
      case 'military-destroy':
        return { kind, targetHoldingId: toHoldingId };
    }
    throw Error('Choose an available domain action.');
  };
  const send = (request: CourtRequest15) => void issue({ type: 'Court15', request });
  const protect = (f: () => void) => {
    try {
      onError('');
      f();
    } catch (e) {
      onError(String((e as Error).message));
    }
  };
  const actors = b.characters!.records.filter(
    (c) => characterActor35(b, sc, s, actingRealm, c.id).eligible &&
      (!props.delegatedActor || c.id !== rulingRegent(sc, actingRealm, s)!.id),
  );
  const review = () =>
    protect(() => {
      const order = makeOrder(),
        token = ++quoteToken.current;
      void props
        .work({ kind: 'quote', state: s, authorization, order })
        .then((r) => {
          if (token === quoteToken.current) setQuoted({ order, quote: r.quote! });
        })
        .catch((e) => {
          if (token === quoteToken.current) onError(String(e.message));
        });
    });
  const confirmQuote = () => {
    if (!quoted || !quoted.quote.funded || busy || submitting.current) return;
    submitting.current = true;
    const orderId = `player-order-${s.turn}-${courtEventCount15(s)}`;
    setWatched(orderId);
    props.onConfirmed(orderId);
    void issue({ type: 'Court15', request: { kind: 'reserve', orderId, authorization, order: quoted.order } })
      .then((ok) => { if (!ok) submitting.current = false; })
      .catch((e) => { submitting.current = false; onError(String(e.message)); });
  };
  const casterSheet = b.characters?.records.find((c) => c.id === actorId);
  const content = (
    <fieldset className="domain-order" disabled={busy || !!p.awaitingMaintenance}>
      <legend>{orderTitle}</legend>
      {quoted || pending ? <p>Acting character · {characterName15(sc, pending?.authorization.characterId ?? actorId)}</p> : (
        <CharacterField15 props={props} id={actorId}>
          <label>
            Acting character
            <select disabled={!!props.delegatedActor} value={actorId} onChange={(e) => setActor(e.target.value)}>
              {actors.map((c) => (
                <option key={c.id} value={c.id}>
                  {characterEdit(s, c.id)?.name ?? c.name}
                </option>
              ))}
            </select>
          </label>
        </CharacterField15>
      )}
      {!quoted && !pending && !strategic && <p className="sierra-availability">
        Domain {opportunities.standardAvailable ? 'available' : 'used'} · Personal {opportunities.personalAvailable ? 'available' : 'used'} · Court {opportunities.courtSlots.length}
      </p>}
      {!opportunities.actor.eligible && <p>{opportunities.actor.reason}</p>}
      {kind === 'build-palace' && palaceTarget && (
        <div className="sierra-palace">
          <PalaceIcon15 />
          <div>
            <strong>{provinceName15(sc, palaceTarget)} · {palaceLevel ? `Level ${palaceLevel} → ${palaceLevel + 1}` : 'New palace · Level 1'}</strong>
            <p>Ready next round. Each funded level at your Court seat adds 1 capacity and costs 0.5 GB per season.</p>
          </div>
        </div>
      )}
      {pending ? (
        <div className="br15-order-result">
          <h3>
            {pending.order.kind === 'build-palace' ? orderTitle : orderName15(pending.order.kind)} ·{' '}
            {pending.status === 'reserved' ? 'Awaiting confirmation' : 'In progress'}
          </h3>
          <DevelopmentOrderSummary15 state={s} scenario={sc} order={pending.order} quote={pending.quote}
            currentTargetIndex={pending.status === 'committed' ? pending.index : undefined} />
          <p>
            {formatGold(pending.quote.gold)} / {formatRegency(pending.quote.rp)} · actor{' '}
            {characterName15(sc, pending.authorization.characterId)}
            {pendingTarget && !isStrategicUI15(kind) &&
              <> · Current chance {actionChance(actionThreshold15(pending.order, pending.quote, pendingTarget, pending.contributions), percent)}</>}
          </p>
          {pending.quote.itemModifiers?.map((note) => <p key={note}>{note}</p>)}
          {isStrategicUI15(pending.order.kind) && <><p>{strategicTargetSummary15(s, sc, pending.order)}</p><StrategicQuoteDetails15 state={s} scenario={sc} order={pending.order} quote={pending.quote} /></>}
          {pending.status === 'reserved' ? (
            <>
              <p>
                Your order is ready. Confirm the price and action cost, or cancel without spending
                them.
              </p>
              <button onClick={() => props.onConfirmed(pending.id)}>Confirm Order</button>
              <button
                onClick={() =>
                  send({
                    kind: 'release',
                    orderId: pending.id,
                    authorization: pending.authorization,
                  })
                }
              >
                Cancel Order
              </button>
            </>
          ) : responseRealm === actingRealm ? (
            <>
              <p>
                Your response to {realmName(pending.authorization.realmId)}. Choose whether to
                support or oppose the order, and how much influence to spend.
              </p>
              <label>
                Response
                <select
                  value={responseSide}
                  onChange={(e) => setResponseSide(e.target.value as typeof responseSide)}
                >
                  <option value="support">Support</option>
                  <option value="oppose">Oppose</option>
                </select>
              </label>
              {responseGroups.length > 0 ? <label>
                Contributing holdings
                <select multiple size={Math.max(2, Math.min(4, responseGroups.length))} value={targets} onChange={(e) => setTargets(multi(e))}>
                  {responseGroups.map((g) => (
                    <option key={g.key} value={g.records[0]!.id}>
                      {provinceName15(sc, g.provinceId)} · {g.type[0]!.toUpperCase() + g.type.slice(1)} {String(g.activeLevel)} · {realmName(g.realmId)}
                    </option>
                  ))}
                </select>
              </label> : !isStrategicUI15(pending.order.kind) && <p>No eligible holdings here. You can bid RP or pass.</p>}
              <label>
                RP bid
                <input disabled={!canBidRP} value={bid} onChange={(e) => setBid(e.target.value)} />
                {!canBidRP && ' A lieutenant can commit eligible holdings but cannot spend RP.'}
              </label>
              {pending.order.kind === 'agitate' && <label>GB bid
                <input type="number" min="0" step="1" value={responseGold}
                  onChange={e => setResponseGold(e.target.value)} />
              </label>}
              <button
                onClick={() =>
                  protect(() =>
                    send({
                      kind: 'respond',
                      orderId: pending.id,
                      ...bidTurn15(pending),
                      ...(pending.order.kind === 'agitate' && responseGold !== '0'
                        ? { goldBid: goldFromGB(BigInt(regencyPoints(responseGold))) } : {}),
                      authorization: responderAuth,
                      side: responseSide,
                      holdingIds: chosenGroups.map(g => g.records[0]!.id),
                      bid: canBidRP ? points() : regencyPoints(0n),
                    }),
                  )
                }
              >
                Submit response
              </button>
              <button
                onClick={() =>
                  send({
                    kind: 'respond',
                    orderId: pending.id,
                    ...bidTurn15(pending),
                    authorization: responderAuth,
                    side: 'support',
                    holdingIds: [],
                    bid: regencyPoints(0n),
                  })
                }
              >
                Pass · 0 RP
              </button>
            </>
          ) : responseRealm ? (
            <>
              <p>
                Awaiting {realmName(responseRealm)}. The ruler may oppose using eligible holdings and available RP.
              </p>
              <button onClick={() => void issue({ type: 'AdvanceOther15' })}>
                Receive response
              </button>
            </>
          ) : (
            <button onClick={() => props.onConfirmed(pending.id)}>Continue Action</button>
          )}
        </div>
      ) : (
        <>
          <div className="domain-draft" hidden={!!quoted}>

          {development && !quoted && <DevelopmentActionFields15 state={s} scenario={sc} realmId={actingRealm}
            kind={kind} onKind={setKind} draft={developmentDraft} contest={contest} onSelect={props.onSelect}
            onChange={(patch) => {
              if (patch.holdingId !== undefined) setHolding(patch.holdingId);
              if (patch.targetHoldingId !== undefined) setToHolding(patch.targetHoldingId);
              if (patch.holdingType !== undefined) setHoldingType(patch.holdingType);
              if (patch.targets !== undefined) setTargets(patch.targets);
            }} />}
          {strategic && choices && !quoted && <StrategicActionFields15 state={s} scenario={sc} authorization={authorization} kind={kind} selected={props.selected} onSelect={props.onSelect} draft={strategicDraft} onChange={setStrategicDraft} choices={choices} />}
          {kind === 'recruit-lieutenant' && !quoted && <RecruitLieutenant15 state={s} scenario={sc} overlays={b} pack={props.pack} realmId={actingRealm} characterId={recruitId} onChange={setRecruitId} onOpen={() => send({ kind:'recruit-roster', authorization })} />}
          {!(strategic && quoted) && (actionForOrder15(kind)?.orders.length ?? 0) > 1 && (
            <label>
              Action
              <select
                value={kind === 'build-palace' && upgrading ? 'upgrade-palace' : kind}
                onChange={(e) => {
                  const choice = e.target.value;
                  if (choice === 'build-palace' || choice === 'upgrade-palace') {
                    const upgrade = choice === 'upgrade-palace';
                    setUpgrading(upgrade);
                    const eligible = palaceSites.filter(p => !!p.palaceLevel === upgrade);
                    if (eligible.length && !eligible.some(p => p.id === props.selected)) props.onSelect(eligible[0]!.id);
                    setKind('build-palace');
                  } else setKind(choice as typeof kind);
                  setTargets([]);
                }}
              >
                {orderKinds
                  .filter(([id]) =>
                    (actionForOrder15(kind)?.orders as readonly string[] | undefined)?.includes(id),
                  )
                  .map(([id]) => (
                    <option key={id} value={id} disabled={id === 'build-palace' && !palaceSites.some(p => !p.palaceLevel)}>
                      {orderName15(id)}
                    </option>
                  ))}
                {(kind === 'fortify' || kind === 'build-palace') &&
                  <option value="upgrade-palace" disabled={!palaceSites.some(p => p.palaceLevel > 0)}>Upgrade Palace</option>}
              </select>
            </label>
          )}
          {kind === 'rule-province' && !provinceBids && <span className="rule-province-note">Province RP bids are off for this campaign.</span>}
          {provinceBids && <div className="rule-province-bid">
            <label>Extra RP
              <input type="number" min="0" step="1" max={provinceTarget ? guarantee : undefined} value={bid}
                onChange={e => setBid(e.target.value)} />
            </label>
            <button type="button" disabled={!provinceTarget || !guarantee || BigInt(guarantee) > funds.availableForNewObligations}
              title="Set the smallest bid that guarantees success" onClick={() => setBid(String(guarantee))}>
              100%{provinceTarget && ` · ${guarantee} RP`}
            </button>
          </div>}
          {!development && ['create-holding', 'rule-province', 'build-palace', 'tax-decree', 'cast-realm', 'recruit-lieutenant'].includes(
            kind,
          ) && (
            <label>
              Target province
              <select value={targetId} disabled={sites?.length === 0} onChange={(e) => props.onSelect(e.target.value)}>
                {!targetId && <option value="" disabled>{sites?.length === 0
                  ? kind === 'tax-decree' ? 'No eligible province for this change' :
                    kind === 'build-palace' && upgrading ? 'No palace available to upgrade' : 'No eligible province'
                  : 'Choose a province'}</option>}
                {sc.provinces.filter(p => !sites || sites.some(x => x.id === p.id)).map(p => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </label>
          )}
          {!development && ['create-holding'].includes(kind) && (
            <label>
              Holding type
              <select
                value={holdingType}
                onChange={(e) => setHoldingType(e.target.value as typeof holdingType)}
              >
                {['law', 'guild', 'temple', 'source'].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          )}
          {!development && [
            'rule-holding',
            'trade-route',
            'forge-ley',
            'contest',
            'restore-holding',
            'seizure',
          ].includes(kind) && (
            <label>
              Acting holding
              <select value={holdingId} onChange={(e) => setHolding(e.target.value)}>
                {fromOptions.map((h) => (
                  <option key={h.id} value={h.id}>
                    {holdingName(h.id)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!development && [
            'trade-route',
            'forge-ley',
            'contest',
            'military-suppress',
            'military-destroy',
          ].includes(kind) && (
            <label>
              Target holding
              <select value={toHoldingId} onChange={(e) => setToHolding(e.target.value)}>
                {targetOptions.map((h) => (
                  <option key={h.id} value={h.id}>
                    {holdingName(h.id)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!development && kind === 'realm-rule' && (
            <label>
              Holdings to rule
              <select multiple value={targets} onChange={(e) => setTargets(multi(e))}>
                {own.map((h) => (
                  <option key={h.id} value={h.id}>
                    {holdingName(h.id)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {(kind === 'tax-decree' ||
            (kind === 'cast-realm' &&
              ['death-plague', 'warding', 'demagogue', 'bless-land', 'blight', 'honest-dealing'].includes(spellId))) && (
            <label>
              Additional provinces
              <select multiple value={targets} onChange={(e) => setTargets(multi(e))}>
                {sc.provinces.filter(p => kind === 'tax-decree'
                  ? p.id !== targetId && sites?.some(x => x.id === p.id)
                  : sc.provinces.find(base => base.id === props.selected)?.adjacent.includes(p.id)).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {['increase-court', 'build-palace', 'tax-decree'].includes(kind) && (
            <label>
              Opportunity
              <select
                value={opportunity}
                onChange={(e) => setOpportunity(e.target.value as typeof opportunity)}
              >
                <option value="standard" disabled={!canUseStandard}>Standard{!canUseStandard && " · used"}</option>
                <option value="court" disabled={!opportunities.courtSlots.length}>Court · {opportunities.courtSlots.length} left</option>
              </select>
            </label>
          )}
          {(kind === 'tax-decree' || (kind === 'cast-realm' && spellId === 'demagogue')) && (
            <label>
              Direction
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value as typeof direction)}
              >
                <option value="raise">Raise</option>
                <option value="lower">Lower</option>
              </select>
            </label>
          )}
          {kind === 'trade-route' && (
            <>
              <label>
                Route mode
                <select
                  value={routeMode}
                  onChange={(e) => setRouteMode(e.target.value as typeof routeMode)}
                >
                  <option value="land">Land</option>
                  <option value="sea">Sea</option>
                </select>
              </label>
              <label>
                Real transport unit
                <select value={transport} onChange={(e) => setTransport(e.target.value)}>
                  <option value="">None</option>
                  {s.armies
                    .filter((a) => a.realmId === actingRealm)
                    .flatMap((a) => a.units)
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {assetName15(s, sc, u.id)}
                      </option>
                    ))}
                </select>
              </label>
              <p>
                Foreign endpoints require actual recorded consent. Original ship profiles are not
                invented.
              </p>
            </>
          )}
          {kind === 'seizure' && (
            <label>
              Actual victim receipt pools
              <select multiple value={victims} onChange={(e) => setVictims(multi(e))}>
                {politicalReceipts15(s, sc)
                  .filter(
                    (r) =>
                      r.realmId !== actingRealm &&
                      r.provinceId === s.holdings.find((h) => h.id === holdingId)?.provinceId,
                  )
                  .map((r) => (
                    <option key={r.key} value={r.key}>
                      {realmName(r.realmId)} · {r.type} · {formatGold(r.amount)}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {kind === 'cast-realm' && (
            <>
              <label>
                Realm spell
                <select value={spellId} onChange={(e) => setSpell(e.target.value)}>
                  {sc.spells.map((sp) => (
                    <option
                      key={sp.id}
                      value={sp.id}
                      disabled={!realmSpellSupport15(sc, sp.id).implemented}
                    >
                      {sp.name}
                      {!(casterSheet && knownRealmSpells15(s,casterSheet).includes(sp.id)) ? ' · not known' : ''}
                      {realmSpellSupport15(sc, sp.id).implemented ? '' : ' · unavailable'}
                    </option>
                  ))}
                </select>
              </label>
              <p data-testid="realm-spell-eligibility">
                {casterSheet && spellEntitlement35({...casterSheet,knownRealmSpells:knownRealmSpells15(s,casterSheet)}, spellId).eligible
                  ? 'Character entitlement confirmed.'
                  : 'Character is not eligible for this spell.'}{' '}
                {realmSpellSupport15(sc, spellId).reason ??
                  'Effect supported; review the order for validated holding/ley access, targets, action availability and exact costs.'}
              </p>
              {spellId === 'scry' && <p>
                Discover foreign units around this casting province. Each previously untracked unit
                has a distance-based chance within 600 original map units. Costs 5 GB + 10 RP,
                plus ley and antimagic charges. Operational observations are saved; discovered units
                retain location tracking. Scry grants no lasting protection to dispel.
              </p>}
              {['bless-land', 'blight', 'honest-dealing', 'bless-army'].includes(spellId) && (
                <p>
                  {spellId === 'bless-army'
                    ? 'Bless selected own units permanently, until dispelled or lost. Existing bonuses do not stack.'
                    : spellId === 'honest-dealing'
                      ? 'Block Agitate and Espionage; force the Guild income minimum through the next domain-turn boundary. 2 GB + 3 RP per province, plus resistance.'
                      : `${spellId === 'bless-land' ? 'Raise' : 'Lower'} province, Guild and Temple income once at the next Maintenance collection. ${spellId === 'bless-land' ? 1 : 2} GB + province level minus your local Temple level (minimum 1 RP per province), plus resistance.`}
                </p>
              )}
              {s.effects
                .filter((e) => realmEffectActive15(s, e) &&
                  (e.realmId === actingRealm || e.provinceId === props.selected))
                .map((e) => (
                  <p key={e.id}>
                    {sc.spells.find((sp) => sp.id === e.spellId)?.name ?? 'Realm effect'} ·{' '}
                    {sc.provinces.find((p) => p.id === e.provinceId)?.name} ·{' '}
                    {e.cast15?.durationVersion === 2
                      ? 'Permanent'
                      : e.cast15?.remainingCollections
                        ? 'Next eligible Maintenance collection'
                        : `${Math.max(0, e.expiresTurn - s.turn)} seasonal boundaries remaining`}
                    {e.originalEvent15 !== undefined
                      ? ' · Campaign event'
                      : e.cast15 ? ` · ${characterName15(sc, e.cast15.characterId)}` : ''}
                  </p>
                ))}
              {spellId === 'legion-of-the-dead' && (
                <p>
                  Raise one permanent unit of Skeletons per wizard level above 6 in this province
                  (patch 1.0.0.2, 1.0.0.4 baseline). 1 GB + 4 RP plus ley and resistance charges.
                  Skeletons have no native upkeep.
                </p>
              )}
              {spellId === 'summoning' && (
                <>
                  <p>
                    One permanent unit per three wizard levels, each a different type unlocked by
                    level: Goblin Skirmishers (1+), Wolf-riders (4+), Gnoll Infantry (7+),
                    Skeletons (10+). 2 GB + 5 RP per unit; ordinary upkeep applies.
                  </p>
                  <label>
                    Summoned units
                    <select multiple value={summonTypes} onChange={(e) => setSummonTypes(multi(e))}>
                      {SUMMONING_TYPES15.map((t) => (
                        <option key={t.type} value={t.type}>
                          {sc.units.find((u) => u.id === t.type)?.name ?? t.type} · wizard level{' '}
                          {t.minimumLevel}+
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              {spellId === 'transport' && (() => {
                const staff = transportItemSupport15(s, actorId);
                return (
                  <>
                    <p>
                      Move selected units from this casting province to a province holding one of
                      your Sources, one province per wizard level. 1 GB + 4 RP per unit; units of a
                      domain you are at war with cost double. A hostile force at the destination is
                      fought after every domain acts this round.
                    </p>
                    <label>
                      Destination (own Source)
                      <select value={transportDest} onChange={(e) => setTransportDest(e.target.value)}>
                        <option value="">Choose a province</option>
                        {[...new Set(s.holdings
                          .filter((h) => h.realmId === actingRealm && h.type === 'source' && !h.destroyed && h.provinceId !== props.selected)
                          .map((h) => h.provinceId))].map((id) => (
                          <option key={id} value={id}>
                            {provinceName15(sc, id)}
                          </option>
                        ))}
                      </select>
                    </label>
                    {staff && (
                      <label>
                        <input
                          type="checkbox"
                          checked={useStaff}
                          disabled={!staff.castAvailable}
                          onChange={(e) => setUseStaff(e.target.checked)}
                        />{' '}
                        Use Corgandal’s Staff (Source 0, 1 RP per unit, one charge) ·{' '}
                        {staff.remainingCharges === null
                          ? 'remaining charges unknown — unavailable'
                          : `${staff.remainingCharges} charge(s) left`}
                      </label>
                    )}
                  </>
                );
              })()}
              {spellId === 'alchemy' && (
                <label>
                  Alchemy quantity (GB)
                  <input value={amount} onChange={(e) => setAmount(e.target.value)} />
                </label>
              )}
              {spellId === 'raze' && (
                <label>
                  Castle levels to raze
                  <input
                    type="number"
                    min="1"
                    value={levels}
                    onChange={(e) => setLevels(Number(e.target.value))}
                  />
                </label>
              )}
              {['dispel-realm-magic', 'divine-dispel'].includes(spellId) && (
                <label>
                  Existing effect (Dispel)
                  <select value={effect} onChange={(e) => setEffect(e.target.value)}>
                    <option value="">None</option>
                    {s.effects.filter((e) => realmEffectActive15(s, e)).map((e) => (
                      <option key={e.id} value={e.id}>
                        {sc.spells.find((sp) => sp.id === e.spellId)?.name ?? 'Magic effect'} ·{' '}
                        {sc.provinces.find((p) => p.id === e.provinceId)?.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {['raze', 'stronghold'].includes(spellId) && (
                <label>
                  Castle
                  <select value={fort} onChange={(e) => setFort(e.target.value)}>
                    <option value="">None</option>
                    {s.fortifications?.map((f) => (
                      <option key={f.id} value={f.id}>
                        {assetName15(s, sc, f.id)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
          {(kind === 'military-suppress' ||
            (kind === 'cast-realm' && ['bless-army', 'mass-destruction', 'transport'].includes(spellId))) && (
            <label>
              Target units
              <select multiple value={units} onChange={(e) => setUnits(multi(e))}>
                {observedForces15(s, actingRealm).armies
                  .filter(
                    (a) =>
                      a.provinceId === props.selected &&
                      (kind !== 'cast-realm' ||
                        spellId === 'transport' ||
                        (spellId === 'bless-army'
                          ? a.realmId === actingRealm
                          : a.realmId !== actingRealm)),
                  )
                  .flatMap((a) =>
                    a.units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {assetName15(s, sc, u.id)} · {realmName(a.realmId)}
                      </option>
                    )),
                  )}
              </select>
            </label>
          )}
          {![
            'cast-realm',
            'rule-province',
            'increase-court',
            'build-palace',
            'tax-decree',
            'military-suppress',
            'military-destroy',
            'fortify',
            'agitate',
            'build-road',
            'assassinate',
          ].includes(kind) && (
            <label>
              Extra RP per target
              <input inputMode="numeric" type="number" min="0" step="1" value={bid} onChange={(e) => setBid(e.target.value)} />
            </label>
          )}
          </div>
          {!quoted && developmentReview?.reason && <p role="status">{developmentReview.reason}</p>}
          {!quoted && strategicReview?.reason && <p role="status">{strategicReview.reason}</p>}
          {quoted && <button onClick={() => { quoteToken.current++; setQuoted(undefined); }}>Edit choices</button>}
          {quoted && (
            <div className="br15-order-result">
              <p>
                {formatGold(quoted.quote.gold)} · {formatRegency(quoted.quote.rp)} {!strategic && <>· standard{' '}
                {quoted.quote.standard ? 1 : 0}, personal {quoted.quote.personal ? 1 : 0}, Court{' '}
                {quoted.quote.courtSlots.length}</>}
              </p>
              {quoted.quote.itemModifiers?.map((note) => <p key={note}>{note}</p>)}
              {quoted.quote.extension?.kind === 'cast' && (
                <p>
                  Spell: {formatRegency(quoted.quote.extension.baseRP)} ·{' '}
                  Ley access: {formatRegency(quoted.quote.extension.access.surcharge)} ·{' '}
                  Resistance: {formatRegency(regencyPoints(
                    quoted.quote.extension.extraRP - quoted.quote.extension.access.surcharge,
                  ))}
                </p>
              )}
              {quoted.quote.extension?.kind === 'cast' && quoted.quote.extension.units15 && (
                <p>
                  Creates:{' '}
                  {quoted.quote.extension.units15
                    .map((u) => `${u.count} × ${sc.units.find((x) => x.id === u.type)?.name ?? u.type}`)
                    .join(', ')}
                  {' · '}{summonConsequences15(sc, quoted.quote.extension.summonGrievanceRealmId)}
                </p>
              )}
              {quoted.quote.extension?.kind === 'cast' && quoted.quote.extension.transport15 && (
                <p>
                  Transport {quoted.quote.extension.unitIds.length} unit(s) to{' '}
                  {provinceName15(sc, quoted.quote.extension.transport15.destinationId)} ·{' '}
                  {quoted.quote.extension.transport15.unwilling ? 'unwilling (double RP)' : 'willing'}
                  {quoted.quote.extension.transport15.itemInstanceId ? ' · staff charge used' : ''}
                  {quoted.quote.extension.transport15.engagement
                    ? ' · hostile forces there: encounter at the end of the round'
                    : ''}
                </p>
              )}
              {strategic && <><p>{strategicTargetSummary15(s, sc, quoted.order)}</p><StrategicQuoteDetails15 state={s} scenario={sc} order={quoted.order} quote={quoted.quote} /></>}
              {!strategic && quoted.quote.targets.map((t, i) => {
                const responders = otherResponders15(t, quoted.quote.realmId);
                return (
                  <p key={i}>
                    {sc.provinces.find((p) => p.id === t.provinceId)?.name} · {actionChance(actionThreshold15(quoted.order, quoted.quote, t), percent)}{responders.length > 0 && ' before responses'} ·{' '}
                    {formatGold(t.gold)} · {formatRegency(t.bid)} · responses{' '}
                    {responders.map(realmName).join(', ') || 'none'}
                  </p>
                );
              })}
              {!quoted.quote.funded && <p>Available funds do not cover this quote.</p>}
            </div>
          )}
        </>
      )}
      {!pending && !quoted && recent.length > 0 && <details className="sierra-recent" open={historyOpen} onToggle={e => setHistoryOpen(e.currentTarget.open)}>
        <summary>Recent order results</summary>
        {recent.map(o => <OrderReport15 key={o.id} state={s} scenario={sc} record={o} />)}
      </details>}
      {kind === 'fortify' && <CastleConstructionStatus15 state={s} scenario={sc} realmId={actingRealm} />}
    </fieldset>
  );
  if (result) return <SierraActionFrame pack={props.pack}
    title={frameTitle} contentKey={'result-' + result.id}
    onClose={props.onClose}
    buttons={[
      {label: 'Back', onClick: () => setWatched(undefined)},
      {label: 'History', onClick: () => { setWatched(undefined); setHistoryOpen(true); }},
      {label: 'Done', onClick: props.onClose},
    ]}>
    <section className="sierra-resolved" role="status" aria-label="Order result">
      <OrderReport15 state={s} scenario={sc} record={result} />
    </section>
    {kind === 'fortify' && <CastleConstructionStatus15 state={s} scenario={sc} realmId={actingRealm} />}
    {(['assassinate', 'spy-units', 'assassinate-character'].includes(kind) ||
      (kind === 'cast-realm' && spellId === 'scry')) &&
      <IntelligenceReports15 state={s} scenario={sc} realmId={actingRealm} />}
  </SierraActionFrame>;
  const reviewDisabled = historyOpen || (!!sites && !targetId) || (kind === 'seizure' && (!holdingId || !victims.length)) || busy || !!p.awaitingMaintenance || !!pending ||
    (props.delegatedActor !== undefined && !actors.some((c) => c.id === actorId)) ||
    (quoted ? !quoted.quote.funded : strategic ? !strategicReview?.order : development || kind === 'build-palace' ? !developmentReview?.order : kind === 'cast-realm' && !realmSpellSupport15(sc, spellId).implemented);
  const cost = pending?.quote ?? quoted?.quote ?? developmentReview?.quote ?? strategicReview?.quote;
  const resources = <div className="sierra-price">
    <span>Available · {formatGold(funds.goldAvailable)} · {formatRegency(funds.availableForNewObligations)}</span>
    {!pending && !quoted && previewChance && <strong>{kind === 'realm-rule' ? 'First target' : 'Chance'} · {previewChance}</strong>}
    {cost && <strong>Cost · {formatGold(cost.gold)} · {formatRegency(cost.rp)}</strong>}
    {!cost && SIERRA_ACTION_HELP15[kind] && <span title={SIERRA_ACTION_HELP15[kind]}>Choose targets</span>}
  </div>;
  return kind === 'cast-realm' ? (
    <RealmMagicFrame
      pack={props.pack}
      onClose={props.onClose}
      onReview={quoted ? confirmQuote : review}
      reviewLabel={quoted ? 'Confirm Order' : 'Review Order'}
      resources={resources}
      cancelDisabled={busy || !!pending}
      reviewDisabled={reviewDisabled}
      error={props.errorMessage}
      selectedItemId={sc.spells.find((sp) => sp.id === spellId)?.originalItemId}
    >
      {content}
    </RealmMagicFrame>
  ) : <SierraActionFrame pack={props.pack} title={frameTitle}
    contentKey={pending?.status ?? (quoted ? 'review' : historyOpen ? 'history' : 'draft')}
    onClose={props.onClose} primary={{ label: quoted ? 'Confirm Order' : 'Review Order', onClick: quoted ? confirmQuote : review, disabled: reviewDisabled }}
    cancelDisabled={busy || !!pending} error={props.errorMessage} resources={resources}>{content}</SierraActionFrame>;
}

export function Court15(props: Props & {
  onError: (s: string) => void; page: string;
  canOrderPalace: (id: string) => boolean;
  onUpgradePalace: (provinceId: string) => void;
}) {
  const { state: s, scenario: sc, overlays: b, busy, issue } = props;
  const actingRealm = props.actingRealm ?? playerCommandRealm15(s, sc);
  const auth = playerAuthorization15(s, sc);
  const court = courtQuote15(s, actingRealm);
  const [person, setPerson] = useState(auth.characterId);
  const [pickedGuest, setGuest] = useState('');
  const [pickedFrom, setFrom] = useState('');
  const [pickedTo, setTo] = useState('');
  const [force, setForce] = useState<string[]>([]);
  const [pickedInstitution, setInstitution] = useState('');
  const [pickedFort, setFortId] = useState('');
  const guests = sc.realms.filter(r => r.id !== actingRealm && s.realms.some(x => x.id === r.id && !x.eliminated));
  const guest = guests.find(r => r.id === pickedGuest)?.id ?? guests[0]?.id ?? '';
  const guilds = useMemo(() => props.page === 'agreements' ? guildEndpoints15(s) : [], [s, props.page]);
  const origins = guilds.filter(g => g.realmId === actingRealm);
  const origin = origins.find(g => g.id === pickedFrom) ?? origins[0];
  const from = origin?.id ?? '';
  const terrain = (id: string) => sc.provinces.find(p => p.id === id)?.terrain;
  const destinations = origin ? guilds.filter(g => g.provinceId !== origin.provinceId &&
    terrain(g.provinceId) !== terrain(origin.provinceId)) : [];
  const to = destinations.find(g => g.id === pickedTo)?.id ?? destinations[0]?.id ?? '';
  const forts = (s.fortifications ?? []).filter(f => f.realmId === actingRealm ||
    s.holdings.some(h => h.provinceId === f.provinceId && h.realmId === actingRealm && h.type !== 'source' && !h.destroyed));
  const fort = forts.find(f => f.id === pickedFort) ?? forts.find(f => f.realmId === actingRealm) ?? forts[0];
  const fortId = fort?.id ?? '';
  const institutions = fort ? s.holdings.filter(h => !h.destroyed && h.type !== 'source' && h.provinceId === fort.provinceId &&
    (h.realmId === actingRealm || fort.realmId === actingRealm)) : [];
  const institution = institutions.find(h => h.id === pickedInstitution)?.id ?? institutions[0]?.id ?? '';
  const [sacrifice, setSacrifice] = useState('1');
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => {
    setConfirmed(false);
  }, [s, sacrifice]);
  useEffect(() => {
    setForce([]);
  }, [props.selected]);
  const policy = s.playerManagement15!;
  const send = (request: CourtRequest15) => void issue({ type: 'Court15', request });
  return (
    <fieldset disabled={busy || s.courtActions15!.state.awaitingMaintenance}>
      <legend>Realm Management</legend>
      {props.page === 'court' && (
        <>
          <p>
            Paid Court {court.paidLevel} · effective {court.effectiveLevel} · capacity{' '}
            {court.capacity} · {court.extraActions} extra actions per round. Current upkeep{' '}
            {formatGold(court.upkeep)}.
          </p>
          <p>
            Seat:{' '}
            {court.seat
              ? sc.provinces.find((p) => p.id === court.seat)?.name
              : 'Unseated opening Court 1'}
            .
          </p>
          <button
            disabled={!legalCourtSeat15(s, actingRealm, props.selected) || court.seat === props.selected}
            onClick={() => send({ kind: 'seat', authorization: auth, provinceId: props.selected })}
          >
            Seat court in selected province
          </button>
        </>
      )}
      {props.page === 'characters' && (
        <>
          <CharacterField15 props={props} id={person}>
            <label>
              Regent or lieutenant
              <select value={person} onChange={(e) => setPerson(e.target.value)}>
                {b.characters!.records
                  .filter(
                    (c) =>
                      c.id === auth.characterId ||
                      s.characters?.some((d) => d.realmId === actingRealm && d.regentId === c.id),
                  )
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {characterEdit(s, c.id)?.name ?? c.name}
                    </option>
                  ))}
              </select>
            </label>
          </CharacterField15>
          {s
            .regency15!.state.bloodlines.filter((x) => x.characterId === person)
            .map((x) => (
              <p key={x.characterId}>
                Bloodline: original {x.originalScore.toString()}, current{' '}
                {x.currentScore.toString()}; qualifying seasons {x.streak}/2. Stored RP is never
                capped.
              </p>
            ))}
          <p>
            {sourceHandler35(b, sc, s, actingRealm, person).eligible
              ? 'This character can oversee your Sources.'
              : 'Source management requires an authorized officer with reviewed magical qualifications.'}
            Source ownership alone grants no authorization.
          </p>
          <button
            disabled={person === auth.characterId || !props.selected}
            onClick={() =>
              send({
                kind: 'appoint',
                authorization: auth,
                characterId: person,
                provinceId: props.selected,
              })
            }
          >
            Appoint Existing Lieutenant
          </button>
          <button
            onClick={() =>
              send({ kind: 'source-handler', authorization: auth, characterId: person })
            }
          >
            Assign Source Officer
          </button>
          <button
            onClick={() => send({ kind: 'source-handler', authorization: auth, characterId: null })}
          >
            Relieve Source Officer
          </button>
          <button
            onClick={() =>
              send({
                kind: 'nominate-administrate',
                authorization: playerAuthorization15(s, sc, person),
              })
            }
          >
            Nominate Administrate actor · one seasonal check
          </button>
        </>
      )}
      {props.page === 'agreements' && (
        <>
          <details>
            <summary>Guests and trade agreements</summary>
            {s.provinces.filter(p => p.owner !== actingRealm && legalCourtSeat15(s, actingRealm, p.id)).map(p =>
              <button key={p.id} disabled={p.id === court.seat}
                onClick={() => send({kind: 'seat', authorization: auth, provinceId: p.id})}>
                Accept Court hospitality in {sc.provinces.find(x => x.id === p.id)?.name}
              </button>)}
            <label>
              Guest domain
              <select value={guest} onChange={(e) => setGuest(e.target.value)}>
                {guests.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
              </select>
            </label>
            <button disabled={!guest || !props.selected}
              onClick={() =>
                send({
                  kind: 'host-consent',
                  authorization: auth,
                  provinceId: props.selected,
                  guestRealmId: guest,
                  allowed: true,
                })
              }
            >
              Grant host consent in owned province
            </button>
            <button disabled={!guest || !props.selected}
              onClick={() =>
                send({
                  kind: 'host-consent',
                  authorization: auth,
                  provinceId: props.selected,
                  guestRealmId: guest,
                  allowed: false,
                })
              }
            >
              Withdraw host consent
            </button>
            {(
              [
                ['From Guild', from, setFrom, origins],
                ['To Guild', to, setTo, destinations],
              ] as const
            ).map(([label, value, setter, options]) => (
              <label key={label}>
                {label}
                <select disabled={!options.length} value={value} onChange={(e) => setter(e.target.value)}>
                  {!options.length && <option value="">No eligible Guild</option>}
                  {options.map((h) => (
                      <option key={h.id} value={h.id}>
                        {assetName15(s, sc, h.id)}
                      </option>
                    ))}
                </select>
              </label>
            ))}
            <button disabled={!from || !to}
              onClick={() =>
                send({
                  kind: 'trade-consent',
                  authorization: auth,
                  fromHoldingId: from,
                  toHoldingId: to,
                  allowed: true,
                })
              }
            >
              Grant own endpoint consent
            </button>
            <button disabled={!from || !to}
              onClick={() =>
                send({
                  kind: 'trade-consent',
                  authorization: auth,
                  fromHoldingId: from,
                  toHoldingId: to,
                  allowed: false,
                })
              }
            >
              Withdraw own consent
            </button>
          </details>
        </>
      )}
      {props.page === 'agreements' && (
        <>
          <details>
            <summary>Trade routes and ley lines</summary>
            {s.tradeRoutes
              .filter(
                (r) => r.realmId === actingRealm || r.contract15?.owners.includes(actingRealm),
              )
              .map((r) => (
                <p key={r.id}>
                  {assetName15(s, sc, r.from)} → {assetName15(s, sc, r.to)} · {r.status}
                  <button
                    onClick={() =>
                      send({ kind: 'terminate-contract', authorization: auth, routeId: r.id })
                    }
                  >
                    Terminate contract
                  </button>
                </p>
              ))}
            {s.leyLines
              ?.filter((l) => l.realmId === actingRealm)
              .map((l) => (
                <p key={l.id}>
                  {assetName15(s, sc, l.fromHoldingId)} → {assetName15(s, sc, l.toHoldingId)}
                </p>
              ))}
          </details>
        </>
      )}
      {props.page === 'court' && (
        <>
          <button onClick={() => send({ kind: 'fund-court', authorization: auth })}>
            Fund current Court · {formatGold(court.upkeep)}
          </button>
          {s.courtActions15!.state.palaces.filter(p => p.realmId === actingRealm).map(p => {
            const funded = p.fundedSeason === s.turn ? p.fundedLevel : 0;
            const name = provinceName15(sc, p.provinceId);
            return <div key={p.id} className="sierra-palace" role="group" aria-label={`${name} palace`}>
              <PalaceIcon15 />
              <div>
                <strong>{name} Palace · {palaceStatus15(p)}</strong>
                {!!p.level && <> · Funded {funded}/{p.level}</>}
                <div>
                  {!!p.level && <button disabled={!props.canOrderPalace(p.provinceId)}
                    onClick={() => props.onUpgradePalace(p.provinceId)}>Upgrade Palace</button>}
                  {funded < p.level && <button disabled={!legalCourtSeat15(s, actingRealm, p.provinceId)}
                    onClick={() => send({ kind: 'fund-palace', authorization: auth, palaceId: p.id })}>
                    Fund completed unpaid levels · 0.5 GB each
                  </button>}
                </div>
              </div>
            </div>;
          })}
        </>
      )}
      {props.page === 'occupation' && (
        <>
          <details>
            <summary>Occupation and fort protection</summary>
            <p>
              These controls require actual existing military control, paid troops and legal fort
              ownership. They create no invasion, movement or battle outcome.
            </p>
            <button disabled={!props.selected || s.provinces.some(p => p.id === props.selected && p.owner === actingRealm)}
              onClick={() =>
                send({ kind: 'fund-occupation', authorization: auth, provinceId: props.selected })
              }
            >
              Pay selected foreign occupation upkeep · 1 GB
            </button>
            <label>
              Stationed own force
              <select multiple value={force} onChange={(e) => setForce(multi(e))}>
                {s.armies
                  .filter((a) => a.realmId === actingRealm && a.provinceId === props.selected)
                  .flatMap((a) =>
                    a.units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {assetName15(s, sc, u.id)}
                      </option>
                    )),
                  )}
              </select>
            </label>
            <p>
              Military preparation requires actual paid coverage. Seasonal payroll is allocated
              after collection in Maintenance; an early military-payment workflow is unavailable. No
              RP collection is brought forward.
            </p>
            <button disabled={!props.selected || !force.length}
              onClick={() =>
                send({
                  kind: 'prepare-occupation',
                  authorization: auth,
                  provinceId: props.selected,
                  unitIds: force,
                })
              }
            >
              Prepare Occupation Force
            </button>
            <label>
              Fort asset
              <select disabled={!forts.length} value={fortId} onChange={(e) => setFortId(e.target.value)}>
                {!forts.length && <option value="">No eligible fort</option>}
                {forts.map(f => <option key={f.id} value={f.id}>{assetName15(s, sc, f.id)}</option>)}
              </select>
            </label>
            <label>
              Institution
              <select disabled={!institutions.length} value={institution} onChange={(e) => setInstitution(e.target.value)}>
                {!institutions.length && <option value="">No eligible institution in this province</option>}
                {institutions.map(h => <option key={h.id} value={h.id}>{assetName15(s, sc, h.id)}</option>)}
              </select>
            </label>
            <button disabled={!institution || !fortId}
              onClick={() =>
                send({
                  kind: 'link-institution-fort',
                  authorization: auth,
                  holdingId: institution,
                  fortificationId: fortId,
                })
              }
            >
              Protect Institution with Fort
            </button>
            <button disabled={!fort || fort.realmId !== actingRealm || fort.level <= 0}
              onClick={() =>
                send({ kind: 'fund-political-fort', authorization: auth, fortificationId: fortId })
              }
            >
              Pay own fort support · 1 GB
            </button>
            <p>
              Independent institution and fort owners must each authorize their own link; foreign
              approval is never invented.
            </p>
          </details>
        </>
      )}
      {props.page === 'characters' && (
        <>
          <details>
            <summary>Sacrifice Bloodline Strength</summary>
            <p>
              This permanently reduces current bloodline strength. It is never part of automatic
              funding.
            </p>
            <label>
              Points to sacrifice
              <input value={sacrifice} onChange={(e) => setSacrifice(e.target.value)} />
            </label>
            {(() => {
              try {
                const score = s.regency15!.state.bloodlines.find(
                  (x) => x.characterId === auth.characterId,
                )!.currentScore;
                if (!/^[1-9][0-9]*$/.test(sacrifice))
                  return <p>Enter positive whole bloodline points.</p>;
                const points = regencyPoints(sacrifice),
                  q = sacrificeQuote15(score, points);
                return (
                  <>
                    <p>
                      Lose {points.toString()} strength; receive {q.gain.toString()} RP.
                    </p>
                    <label>
                      <input
                        type="checkbox"
                        checked={confirmed}
                        onChange={(e) => setConfirmed(e.target.checked)}
                      />
                      I authorize this sacrifice by {rulingRegent(sc, actingRealm, s)!.name}.
                    </label>
                    <button
                      disabled={!confirmed}
                      onClick={() => void issue({ type: 'Sacrifice15', points, confirmed: true })}
                    >
                      Confirm Bloodline Sacrifice
                    </button>
                  </>
                );
              } catch (e) {
                return <p>{String((e as Error).message)}</p>;
              }
            })()}
          </details>
        </>
      )}
      {props.page === 'policies' && (
        <>
          <label>
            Management
            <select
              value={policy.mode}
              onChange={(e) =>
                void issue({
                  type: 'Management15',
                  policy: { ...policy, mode: e.target.value as typeof policy.mode },
                })
              }
            >
              <option value="basic">Basic · automatic</option>
              <option value="advanced">Advanced · guided</option>
              <option value="expert">Expert · manual</option>
            </select>
          </label>
          <label>
            Payroll preference
            <select
              value={policy.payroll}
              onChange={(e) =>
                void issue({
                  type: 'Management15',
                  policy: { ...policy, payroll: e.target.value as typeof policy.payroll },
                })
              }
            >
              <option value="gold-first">Gold first</option>
              <option value="rp-first">Eligible RP first</option>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={policy.growth}
              onChange={(e) =>
                void issue({
                  type: 'Management15',
                  policy: { ...policy, growth: e.target.checked },
                })
              }
            />
            Grow the bloodline when eligible and affordable
          </label>
          <p>Policies freeze when Maintenance begins. No automatic sacrifice is authorized.</p>
        </>
      )}
    </fieldset>
  );
}
