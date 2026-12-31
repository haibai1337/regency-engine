import { useMapPick15 } from './SierraOrderWorkflow15';
import { useMemo, useState } from 'react';
import { actionChance, usePercentageOdds } from './action-chance';
import {
  actionThreshold15,
  commerceState15,
  formatGold,
  formatRegency,
  holdingContact15,
  inspectContract15,
  playerCommandRealm15,
  regencyResources15,
  rulingRegent,
  tradeCanonicalKey15,
  tradeEndpointQuote15,
} from '../../../packages/core';
import { SierraActionFrame } from './SierraActionFrame';
import { SierraChoiceList15 } from './SierraChoiceList15';
import { DiplomacyShield15 } from './DiplomacyShield15';
import { cardRealmIndex } from './unit-battlecard-data';
import { assetUrl } from './original-assets';
import { provinceName15, realmName15 } from './sierra-navigation15';
import { strategicAllowance15 } from './strategic-action-ui15';
import { specialActionReview15 } from './special-action-ui15';
import { guildEndpoints15 } from './magic-commerce-ui15';
import { MagicProgress15, MagicQuote15 } from './SierraMagicReview15';
import {
  SierraActor15,
  useSierraOrder15,
  wholeRP15,
  type ActionProps15,
} from './SierraOrderWorkflow15';
import './sierra-magic-commerce.css';

type Props = ActionProps15 & { initialHolding?: string };
export const ForgeLeyLine15Panel = (props: Props) => <EndpointAction15 {...props} family="ley" />;
export const TradeRoute15Panel = (props: Props) => <EndpointAction15 {...props} family="trade" />;

/** Shared linked-list primitive; network and commercial interiors keep their separate identities. */
function EndpointAction15(props: Props & { family: 'ley' | 'trade' }) {
  const { state: s, scenario: sc, family } = props;
  const percent = usePercentageOdds();
  const realm = props.actingRealm ?? playerCommandRealm15(s, sc),
    ruler = rulingRegent(sc, realm, s)!;
  const [actor, setActor] = useState(props.delegatedActor ?? ruler.id);
  const [from, setFrom] = useState(props.initialHolding ?? '');
  const [to, setTo] = useState('');
  const [bid, setBid] = useState('0');
  const [terminate, setTerminate] = useState<string>();
  const kind = family === 'ley' ? 'forge-ley' : 'trade-route';
  const flow = useSierraOrder15(props, [kind], JSON.stringify([actor, from, to, bid]), actor);
  const funds = regencyResources15(s, realm);
  const groups = useMemo(() => guildEndpoints15(s), [s]);
  const sources = s.holdings.filter(
    (h) => h.realmId === realm && h.type === 'source' && !h.destroyed,
  );
  const endpoints =
    family === 'ley'
      ? sources.map((h) => ({
          ...h,
          detail: `Source ${h.level} · outgoing ${
            (s.leyLines ?? []).filter((l) => l.fromHoldingId === h.id && l.status !== 'destroyed')
              .length +
            (s.courtActions15?.state.orders ?? []).filter(
              (o) =>
                ['reserved', 'committed'].includes(o.status) &&
                o.quote.extension?.kind === 'ley' &&
                o.quote.extension.fromHoldingId === h.id,
            ).length
          }/3`,
          reason: !holdingContact15(h) ? 'Source is contested or fully suppressed.' : null,
        }))
      : groups.map((g) => ({
          ...g,
          level: Number(g.activeLevel),
          detail: `${realmName15(sc, g.realmId)} · Guild ${g.activeLevel} · routes ${g.used + g.reserved}/${g.capacity}`,
          reason: null,
        }));
  const origin = endpoints.find((h) => h.id === from && h.realmId === realm);
  const destination = endpoints.find((h) => h.id === to);
  const make = () =>
    family === 'ley'
      ? { kind: 'forge-ley' as const, fromHoldingId: from, toHoldingId: to, bid: wholeRP15(bid) }
      : {
          kind: 'trade-route' as const,
          fromHoldingId: from,
          toHoldingId: to,
          mode: 'land' as const,
          bid: wholeRP15(bid),
        };
  const destinations = useMemo(
    () =>
      endpoints
        .filter((h) => h.provinceId !== origin?.provinceId)
        .map((h) => {
          const order =
            family === 'ley'
              ? {
                  kind: 'forge-ley' as const,
                  fromHoldingId: from,
                  toHoldingId: h.id,
                  bid: wholeRP15('0'),
                }
              : {
                  kind: 'trade-route' as const,
                  fromHoldingId: from,
                  toHoldingId: h.id,
                  mode: 'land' as const,
                  bid: wholeRP15('0'),
                };
          // Consent can be recorded before an order is eligible. Keep the endpoint selectable so its owners can review it.
          const review = origin
            ? specialActionReview15(s, sc, props.overlays, flow.authorization, order)
            : undefined;
          return {
            id: h.id,
            label: provinceName15(sc, h.provinceId),
            detail: h.detail,
            reason: family === 'ley' ? (h.reason ?? review?.reason) : null,
            eligibility: review?.reason,
            emblem: (
              <DiplomacyShield15
                pack={props.pack}
                index={cardRealmIndex(sc, h.realmId) ?? undefined}
              />
            ),
          };
        }),
    [s, sc, actor, from, family],
  );
  const record = flow.pending ?? flow.result;
  const order = record?.order ?? flow.quoted?.order;
  const activeFrom = order && 'fromHoldingId' in order ? order.fromHoldingId : from;
  const activeTo = order && 'toHoldingId' in order ? order.toHoldingId : to;
  const endpointName = (id: string) => {
    const h = s.holdings.find((h) => h.id === id);
    return h
      ? `${provinceName15(sc, h.provinceId)} · ${h.type === 'source' ? 'Source' : 'Guild'} ${h.level}`
      : 'Former endpoint';
  };
  let key: string | undefined;
  if (family === 'trade' && origin && destination) {
    try {
      key = tradeCanonicalKey15(s, origin.id, destination.id);
    } catch {
      /* Quote shows authoritative rejection. */
    }
  }
  const consents = key ? commerceState15(s).consents.filter((c) => c.canonicalKey === key) : [];
  const bilateral = origin && destination && origin.realmId !== destination.realmId;
  const phase = flow.pending
    ? 'pending'
    : flow.result
      ? 'result'
      : flow.quoted
        ? 'review'
        : 'endpoints';
  const quote = flow.quoted?.value;
  const leyPreview = useMemo(() => {
    if (family !== 'ley' || phase !== 'endpoints' || !origin || !destination) return;
    try {
      const draft = make();
      const { quote, reason } = specialActionReview15(s, sc, props.overlays, flow.authorization, draft);
      const target = quote?.targets[0];
      if (!quote || !target) return { reason };
      return { quote, reason, threshold: actionThreshold15(draft, quote, target) };
    } catch (e) {
      return { reason: (e as Error).message };
    }
  }, [s, sc, props.overlays, family, phase, realm, actor, from, to, bid]);
  const changeFrom = (id: string) => {
    flow.invalidate();
    setFrom(id);
    setTo('');
    setBid('0');
  };
  const changeTo = (id: string) => {
    flow.invalidate();
    setTo(id);
    setBid('0');
  };
  useMapPick15(props, id => {
    if (flow.pending || flow.result) return;
    const local = endpoints.filter(h=>h.provinceId === id && !h.reason);
    if (!origin || to || id === origin.provinceId) {
      const start = local.find(h=>h.realmId === realm);
      changeFrom(start?.id ?? '');
      if (!start) props.onError('Choose a starting province from the highlighted holdings.');
    } else {
      const matches = local.filter(h=>destinations.some(d=>d.id === h.id && !d.reason));
      changeTo(matches.length === 1 ? matches[0]!.id : '');
      if (matches.length !== 1) props.onError(matches.length ? 'Several Guilds operate here. Choose one from the end list.' : 'No eligible endpoint here.');
    }
  });
  const title = family === 'ley' ? 'Forge Ley Line' : 'Trade Route';
  return (
    <SierraActionFrame
      pack={props.pack}
      title={title}
      onClose={props.onClose}
      error={props.errorMessage}
      contentKey={phase}
      resources={
        <div className={family === 'ley' ? 'sierra-price' : undefined}>
          <span>Available: {formatGold(funds.goldAvailable)} · {formatRegency(funds.availableForNewObligations)}</span>
          {leyPreview?.quote && (
            <strong>Cost · {formatGold(leyPreview.quote.gold)} · {formatRegency(leyPreview.quote.rp)}</strong>
          )}
        </div>
      }
      buttons={[
        {
          label: flow.quoted ? 'Back' : 'Cancel',
          onClick: flow.quoted ? flow.invalidate : props.onClose,
        },
        {
          label: flow.quoted ? 'Confirm & Roll' : 'Review Order',
          disabled:
            flow.locked ||
            flow.quoting ||
            !!flow.anyPending ||
            !!flow.result ||
            !origin ||
            !destination ||
            !!leyPreview?.reason ||
            (flow.quoted ? !quote?.funded : false),
          onClick: flow.quoted ? flow.confirm : () => flow.review(make),
        },
        {
          label: flow.result ? 'New Order' : 'Done',
          onClick: flow.result
            ? () => {
                flow.back();
                setFrom('');
                setTo('');
                setBid('0');
              }
            : props.onClose,
        },
      ]}
    >
      <div
        className={`sierra-special-action sierra-${family}-action`}
        data-testid={`${family}-hd`}
        data-phase={phase}
      >
        {(!origin || !destination || phase !== 'endpoints') && (
          <p className="sierra-action-stage">
            <img
              className="sierra-holding-emblem"
              src={assetUrl(props.pack, family === 'ley' ? 'UI/SOURCE1.PCX' : 'UI/GUILD1.PCX')}
              alt=""
            />
            {flow.pending
              ? 'Saved order · responses and resolution'
              : flow.result
                ? `${title} result`
                : flow.quoted
                  ? 'Confirm the selected connection'
                  : 'Select start and end provinces'}
          </p>
        )}
        {(order || (origin && destination)) && (
          <div className="sierra-connection-banner">
            <strong>{endpointName(activeFrom)}</strong>
            <span aria-label="directed connection">→</span>
            <strong>{endpointName(activeTo)}</strong>
          </div>
        )}
        {record ? (
          <MagicProgress15 props={props} flow={flow} />
        ) : flow.quoted ? (
          <>
            <MagicQuote15 props={props} quote={flow.quoted.value} order={flow.quoted.order} />
            <p>
              Confirm reserves the quoted cost, then submits this attempt through the Court.
              Cancellation is available while the reservation is uncommitted.
            </p>
          </>
        ) : (
          <fieldset disabled={flow.locked || !!flow.anyPending}>
            <SierraActor15
              props={props}
              value={actor}
              onChange={(id) => {
                flow.invalidate();
                setActor(id);
                setFrom('');
                setTo('');
                setBid('0');
              }}
            />
            <p>{strategicAllowance15(s, sc, flow.authorization, kind)}</p>
            {origin && destination ? <nav className="sierra-linked-lists connection-selection" aria-label="Change endpoints">
              <button onClick={()=>changeFrom('')}>Change start<small>{origin.detail}</small></button>
              <button onClick={()=>changeTo('')}>Change end<small>{destination.detail}</small></button>
            </nav> : <div className="sierra-linked-lists">
              <SierraChoiceList15
                label="Start province"
                empty={family === 'ley' ? 'You need a Source to forge a ley line.' : 'You need an active Guild to establish a trade route.'}
                value={from}
                pageSize={3}
                choices={endpoints
                  .filter((h) => h.realmId === realm)
                  .map((h) => ({
                    id: h.id,
                    label: provinceName15(sc, h.provinceId),
                    detail: h.detail,
                    reason: h.reason,
                    emblem: (
                      <DiplomacyShield15
                        pack={props.pack}
                        index={cardRealmIndex(sc, h.realmId) ?? undefined}
                      />
                    ),
                  }))}
                onChange={changeFrom}
              />
              {origin ? (
                <SierraChoiceList15
                  key={from}
                  label="End province"
                  value={to}
                  pageSize={3}
                  choices={destinations}
                  onChange={changeTo}
                />
              ) : (
                <section>
                  <h4>End province</h4>
                  <p>Select your starting {family === 'ley' ? 'Source' : 'Guild'} first.</p>
                </section>
              )}
            </div>}
            {family === 'ley' ? (
              <p>
                Each Source has three outgoing slots. Reachable Sources provide their own power. Levels do not add together.
              </p>
            ) : (
              <>
                {!destination && <p>Land routes need connecting roads and passage. New sea routes are unavailable.</p>}
                {origin && destination && (
                  <section className="sierra-trade-terms" aria-label="Trade agreement">
                    <h3>Guild agreement & seasonal shares</h3>
                    {destinations.find((d) => d.id === to)?.eligibility && (
                      <p role="status">
                        Formation unavailable: {destinations.find((d) => d.id === to)!.eligibility}
                      </p>
                    )}
                    {[origin, destination].map((h) => {
                      const g = groups.find((g) => g.id === h.id)!;
                      return (
                        <p key={h.id}>
                          {provinceName15(sc, h.provinceId)}:{' '}
                          {formatGold(tradeEndpointQuote15(g).seasonalShare)} to{' '}
                          {realmName15(sc, h.realmId)} per eligible season · {g.reserved} reserved.
                        </p>
                      );
                    })}
                    <p>Shares depend on a successful route and eligibility at Maintenance.</p>
                    {bilateral && (
                      <>
                        {[...new Set([origin.realmId, destination.realmId])].map((id) => (
                          <p key={id}>
                            {realmName15(sc, id)}:{' '}
                            {consents.some((c) => c.realmId === id && c.allowed)
                              ? 'consent recorded'
                              : 'consent required'}
                            .
                          </p>
                        ))}
                        <button
                          type="button"
                          disabled={!key}
                          onClick={() =>
                            flow.send({
                              kind: 'trade-consent',
                              authorization: flow.authorization,
                              fromHoldingId: from,
                              toHoldingId: to,
                              allowed: !consents.some((c) => c.realmId === realm && c.allowed),
                            })
                          }
                        >
                          {consents.some((c) => c.realmId === realm && c.allowed)
                            ? 'Revoke Your Consent'
                            : 'Record Your Consent'}
                        </button>

                      </>
                    )}
                  </section>
                )}
              </>
            )}
            {origin && destination && (
              <label className="sierra-bid">
                Additional RP influence
                <input
                  inputMode="numeric"
                  value={bid}
                  onChange={(e) => {
                    flow.invalidate();
                    setBid(e.target.value);
                  }}
                />
              </label>
            )}
            {leyPreview?.threshold !== undefined && (
              <p role="status" aria-label="Ley line chance">
                <strong>Chance before responses · {actionChance(leyPreview.threshold, true)}
                  {!percent && ` · ${actionChance(leyPreview.threshold, false)}`}
                </strong>
                {' · '}{leyPreview.threshold > 1n
                  ? `${leyPreview.threshold - 1n} more RP for 100%`
                  : 'No more RP needed'}
              </p>
            )}
            {leyPreview?.reason && <p role="alert">{leyPreview.reason}</p>}
          </fieldset>
        )}
        <details className="sierra-network-records">
          <summary>{family === 'ley' ? 'Your ley-line network' : 'Your trade contracts'}</summary>
          {family === 'ley' ? (
            <>
              {!(s.leyLines ?? []).some((l) => l.realmId === realm) && (
                <p>No recorded ley lines.</p>
              )}
              {(s.leyLines ?? [])
                .filter((l) => l.realmId === realm)
                .map((l) => (
                  <p key={l.id}>
                    {endpointName(l.fromHoldingId)} → {endpointName(l.toHoldingId)} ·{' '}
                    {l.status ?? 'active'}
                  </p>
                ))}
            </>
          ) : (
            <>
              {!s.tradeRoutes.some((r) => r.contract15?.owners.includes(realm)) && (
                <p>No bilateral contracts.</p>
              )}
              {s.tradeRoutes
                .filter((r) => r.contract15?.owners.includes(realm))
                .map((r) => {
                  const inspection = inspectContract15(s, sc, r);
                  return (
                    <section key={r.id} className="sierra-trade-record">
                      <h4>
                        {provinceName15(sc, r.from)} → {provinceName15(sc, r.to)}
                      </h4>
                      <p>
                        {r.status ?? 'active'} ·{' '}
                        {inspection.eligible ? 'eligible for collection' : inspection.reason} ·{' '}
                        <small>{r.id}</small>
                      </p>
                      {inspection.shares.map((share, i) => (
                        <p key={i}>
                          {realmName15(sc, share.realmId)}: {formatGold(share.amount)} per eligible
                          collection.
                        </p>
                      ))}
                      {!['terminated', 'destroyed'].includes(r.status ?? '') &&
                        (terminate === r.id ? (
                          <>
                            <p>
                              End this contract and release its transport reservation? This cannot
                              restore past income.
                            </p>
                            <button
                              disabled={flow.locked || !!flow.anyPending}
                              onClick={() => {
                                flow.send({
                                  kind: 'terminate-contract',
                                  authorization: flow.authorization,
                                  routeId: r.id,
                                });
                                setTerminate(undefined);
                              }}
                            >
                              Confirm Termination
                            </button>
                            <button onClick={() => setTerminate(undefined)}>Keep Contract</button>
                          </>
                        ) : (
                          <button
                            disabled={flow.locked || !!flow.anyPending}
                            onClick={() => setTerminate(r.id)}
                          >
                            Terminate Contract
                          </button>
                        ))}
                    </section>
                  );
                })}
            </>
          )}
          {flow.recent
            .slice(-3)
            .reverse()
            .map((o) => (
              <p key={o.id}>
                <button onClick={() => flow.showResult(o.id)}>
                  View{' '}
                  {o.status === 'released'
                    ? 'cancelled'
                    : o.results.some((r) => !r.success)
                      ? 'failed'
                      : 'completed'}{' '}
                  order
                </button>{' '}
                · {formatGold(o.quote.gold)} · {formatRegency(o.quote.rp)}
              </p>
            ))}
        </details>
      </div>
    </SierraActionFrame>
  );
}
