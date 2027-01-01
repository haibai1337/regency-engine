import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  characterActor35,
  bidTurn15,
  characterEdit,
  courtEventCount15,
  extensionResponseGroups15,
  formatGold,
  formatRegency,
  playerAuthorization15,
  responseAuthorization15,
  playerCommandRealm15,
  playerControls,
  regencyPoints,
  rulingRegent,
  type CourtRequest15,
  type DevelopmentOrder15,
} from '../../../packages/core';
import type { SierraProps15 } from './SierraCampaign15';
import type { PlayerWorkResult15 } from './player-worker15';
import { characterName15, orderResponder15, provinceName15, realmName15 } from './sierra-navigation15';
import { CharacterStatus } from './CharacterStatus';
import { CharacterPortrait } from './CharacterPortrait';
import { characterStatusModel } from './character-status-data';
import './sierra-special-actions.css';

export type ActionProps15 = SierraProps15 & {
  onConfirmed: (id: string) => void;
  onError: (message: string) => void;
  onClose?: () => void;
  errorMessage?: string;
};
export const espionageKinds15 = ['spy-units', 'assassinate', 'assassinate-character'];
export function wholeRP15(value: string) {
  if (!/^(0|[1-9][0-9]*)$/.test(value)) throw Error('Enter whole nonnegative RP.');
  return regencyPoints(value);
}

/** Map clicks have their own identity, including repeat clicks on the selected province.
 * Opening a different window must not replay the previous window's last click. */
export function useMapPick15(props: SierraProps15, pick: (id: string, owner: string) => void) {
  const previous = useRef(props.mapPick);
  useEffect(() => {
    const next = props.mapPick;
    if (previous.current === next) return;
    previous.current = next;
    const target = props.state.provinces.find(p => p.id === next?.id);
    if (target) pick(target.id, target.owner);
  }, [props.mapPick]);
}

/** Presentation-only lifecycle. Quotes and all mutations use the existing player worker/gateway. */
export function useSierraOrder15(
  props: ActionProps15,
  kinds: readonly string[],
  signature: string,
  actorId?: string,
) {
  const { state: s, scenario: sc } = props;
  const realm = props.actingRealm ?? playerCommandRealm15(s, sc);
  const authorization = playerAuthorization15(s, sc, actorId);
  const current = useRef({ state: s, signature });
  current.current = { state: s, signature };
  const gate = useRef(0),
    submitting = useRef(false);
  const [quoting, setQuoting] = useState(false);
  const [quoted, setQuoted] = useState<{
    state: typeof s;
    signature: string;
    order: DevelopmentOrder15;
    authorization: typeof authorization;
    value: NonNullable<PlayerWorkResult15['quote']>;
  }>();
  const orders = s.courtActions15!.state.orders;
  const anyPending = orders.find((o) => ['reserved', 'committed'].includes(o.status));
  const pending = anyPending && kinds.includes(anyPending.order.kind) ? anyPending : undefined;
  const recent = orders.filter(
    (o) =>
      kinds.includes(o.order.kind) &&
      o.authorization.realmId === realm &&
      ['completed', 'released'].includes(o.status),
  );
  const [watched, setWatched] = useState<string>();
  const result = orders.find(
    (o) =>
      o.id === watched &&
      kinds.includes(o.order.kind) &&
      ['completed', 'released'].includes(o.status),
  );
  const invalidate = () => {
    gate.current++;
    setQuoted(undefined);
    setQuoting(false);
  };
  useEffect(() => {
    invalidate();
    submitting.current = false;
  }, [s, signature]);
  useEffect(
    () => () => {
      gate.current++;
    },
    [],
  );
  useEffect(() => {
    if (pending) setWatched(pending.id);
  }, [pending?.id]);
  const protect = (f: () => void) => {
    try {
      props.onError('');
      f();
    } catch (e) {
      props.onError((e as Error).message);
    }
  };
  const review = (make: () => DevelopmentOrder15) =>
    protect(() => {
      if (props.busy || anyPending || submitting.current) return;
      const order = make(),
        token = ++gate.current;
      setQuoting(true);
      void props
        .work({ kind: 'quote', state: s, authorization, order })
        .then((r) => {
          if (
            token !== gate.current ||
            current.current.state !== s ||
            current.current.signature !== signature
          )
            return;
          setQuoting(false);
          if (r.quote) setQuoted({ state: s, signature, authorization, order, value: r.quote });
        })
        .catch((e) => {
          if (
            token === gate.current &&
            current.current.state === s &&
            current.current.signature === signature
          ) {
            setQuoting(false);
            props.onError(e.message);
          }
        });
    });
  const issue = (request: Parameters<typeof props.issue>[0]) => {
    if (props.busy || submitting.current) return;
    submitting.current = true;
    void props
      .issue(request)
      .catch((e) => props.onError(e.message))
      .finally(() => {
        submitting.current = false;
      });
  };
  const send = (request: CourtRequest15) => issue({ type: 'Court15', request });
  const confirm = () => {
    if (
      !quoted ||
      quoted.state !== s ||
      quoted.signature !== signature ||
      !quoted.value.funded ||
      props.busy ||
      submitting.current ||
      anyPending
    )
      return;
    const orderId = `player-order-${s.turn}-${courtEventCount15(s)}`;
    setWatched(orderId);
    props.onConfirmed(orderId);
    send({ kind: 'reserve', orderId, authorization: quoted.authorization, order: quoted.order });
  };
  const continueOrder = () => {
    if (!pending || props.busy || submitting.current) return;
    if (!playerControls(s, sc, pending.authorization.realmId)) {
      issue({ type: 'AdvanceOther15' });
      return;
    }
    submitting.current = true;
    props.onConfirmed(pending.id);
  };
  return {
    realm,
    authorization,
    pending,
    anyPending,
    recent,
    result,
    quoted,
    quoting,
    review,
    confirm,
    send,
    issue,
    protect,
    invalidate,
    continueOrder,
    showResult: (id: string) => {
      invalidate();
      setWatched(id);
    },
    back: () => {
      invalidate();
      setWatched(undefined);
    },
    locked: props.busy || !!s.courtActions15!.state.awaitingMaintenance,
  };
}
export type SierraOrderFlow15 = ReturnType<typeof useSierraOrder15>;

export function SierraPending15({
  props,
  flow,
  ceremony = false,
}: {
  props: ActionProps15;
  flow: SierraOrderFlow15;
  ceremony?: boolean;
}) {
  const [bid, setBid] = useState('0');
  const [side, setSide] = useState<'support' | 'oppose'>('oppose');
  const [holdingIds, setHoldingIds] = useState<string[]>([]);
  const p = flow.pending!;
  const ownOrder = playerControls(props.state, props.scenario, p.authorization.realmId);
  const privateAlchemy =
    !ownOrder && p.quote.extension?.kind === 'cast' && p.quote.extension.effect === 'alchemy';
  const target = p.quote.targets[p.index];
  const responder = orderResponder15(p);
  const responseActor = responseAuthorization15(
    props.state, props.scenario, props.overlays, p, playerAuthorization15(props.state, props.scenario, undefined, flow.realm),
  );
  const canBidRP = !p.bidding || responseActor.characterId === rulingRegent(props.scenario, flow.realm, props.state)?.id;
  const responseGroups = p.quote.extension
    ? extensionResponseGroups15(props.state, p.quote.extension, flow.realm)
    : null;
  useEffect(() => {
    setHoldingIds([]);
    setBid('0');
  }, [p.id, p.index, p.responseIndex]);
  return (
    <section className="sierra-action-correspondence" aria-label="Pending action">
      <h3>{p.status === 'reserved' ? 'Confirm saved order' : 'Responses & resolution'}</h3>
      <p>Acting character: {characterName15(props.scenario, p.authorization.characterId)}</p>
      {!privateAlchemy && (
        <p>
          {formatGold(p.quote.gold)} · {formatRegency(p.quote.rp)} · standard{' '}
          {p.quote.standard ? 1 : 0} · personal {p.quote.personal ? 1 : 0}
        </p>
      )}
      {p.status === 'reserved' && !ownOrder ? (
        <>
          <p>The proposing realm must confirm its own order.</p>
          <button disabled={flow.locked} onClick={flow.continueOrder}>
            Receive Proposal
          </button>
        </>
      ) : p.status === 'reserved' ? (
        <>
          <p>
            Awaiting confirmation. Cancel releases the reservation without executing the attempt.
          </p>
          <button disabled={flow.locked} onClick={flow.continueOrder}>
            Confirm Order
          </button>
          <button
            disabled={flow.locked}
            onClick={() =>
              flow.send({ kind: 'release', orderId: p.id, authorization: p.authorization })
            }
          >
            Cancel Order
          </button>
        </>
      ) : responder === flow.realm ? (
        <>
          <p>
            Your response to {realmName15(props.scenario, p.authorization.realmId)} in{' '}
            {provinceName15(props.scenario, target!.provinceId)}.
          </p>
          {!ceremony && (
            <label>
              Response
              <select value={side} onChange={(e) => setSide(e.target.value as typeof side)}>
                <option value="oppose">Oppose</option>
                <option value="support">Support</option>
              </select>
            </label>
          )}
          <label>
            RP opposition
            <input inputMode="numeric" disabled={!canBidRP} value={bid} onChange={(e) => setBid(e.target.value)} />
            {!canBidRP && ' A lieutenant can commit eligible Sources but cannot spend RP.'}
          </label>
          {responseGroups && (
            <fieldset>
              <legend>Your Source influence along this path</legend>
              {responseGroups.map((g) => (
                <label key={g.key}>
                  <input
                    type="checkbox"
                    checked={holdingIds.includes(g.records[0]!.id)}
                    onChange={(e) =>
                      setHoldingIds((ids) =>
                        e.target.checked
                          ? [...ids, g.records[0]!.id]
                          : ids.filter((id) => !g.records.some((r) => r.id === id)),
                      )
                    }
                  />
                  {provinceName15(props.scenario, g.provinceId)} · Source {String(g.activeLevel)}
                </label>
              ))}
            </fieldset>
          )}
          <button
            disabled={flow.locked}
            onClick={() =>
              flow.protect(() =>
                flow.send({
                  kind: 'respond',
                  orderId: p.id,
                  ...bidTurn15(p),
                  authorization: responseActor,
                  holdingIds,
                  side: ceremony ? 'oppose' : side,
                  bid: canBidRP ? wholeRP15(bid) : regencyPoints(0n),
                }),
              )
            }
          >
            {ceremony ? 'Oppose Ceremony' : 'Submit response'}
          </button>
          <button
            disabled={flow.locked}
            onClick={() =>
              flow.send({
                kind: 'respond',
                orderId: p.id,
                ...bidTurn15(p),
                authorization: responseActor,
                holdingIds: [],
                side: 'support',
                bid: regencyPoints(0n),
              })
            }
          >
            Pass · 0 RP
          </button>
        </>
      ) : responder ? (
        <>
          <p>Awaiting {realmName15(props.scenario, responder)}. The ruler may spend its own RP.</p>
          <button disabled={flow.locked} onClick={() => flow.issue({ type: 'AdvanceOther15' })}>
            Receive Response
          </button>
        </>
      ) : (
        <button disabled={flow.locked} onClick={flow.continueOrder}>
          Continue Action
        </button>
      )}
    </section>
  );
}

export function CharacterField15({
  props,
  id,
  children,
}: {
  props: Pick<SierraProps15, 'pack' | 'scenario' | 'state'>;
  id: string;
  children: ReactNode;
}) {
  const character = props.scenario.regents?.find((c) => c.id === id);
  return (
    <div className="br15-person br15-picker">
      <CharacterPortrait pack={props.pack} state={props.state} character={character} />
      {children}
    </div>
  );
}

export function SierraActor15({
  props,
  value,
  onChange,
  regentOnly = false,
}: {
  props: ActionProps15;
  value: string;
  onChange: (id: string) => void;
  regentOnly?: boolean;
}) {
  const realm = props.actingRealm ?? playerCommandRealm15(props.state, props.scenario);
  const ruler = rulingRegent(props.scenario, realm, props.state)!;
  return (
    <CharacterField15 props={props} id={value}>
      <label>
        Acting character
        <select value={value} disabled={!!props.delegatedActor} onChange={(e) => onChange(e.target.value)}>
          {props.overlays.characters!.records
            .filter(
              (c) =>
                c.id === ruler.id ||
                characterActor35(props.overlays, props.scenario, props.state, realm, c.id).eligible,
            )
            .map((c) => (
              <option key={c.id} value={c.id} disabled={regentOnly && c.id !== ruler.id}>
                {characterEdit(props.state, c.id)?.name ?? characterName15(props.scenario, c.id)}
                {regentOnly && c.id !== ruler.id ? ' · regent authorization required' : ''}
              </option>
            ))}
        </select>
      </label>
    </CharacterField15>
  );
}

/** The existing model masks foreign sheets; no new intelligence entitlement is created. */
export function SierraInquiry15({
  props,
  characterId,
  onClose,
}: {
  props: ActionProps15;
  characterId?: string;
  onClose: () => void;
}) {
  const realm = props.actingRealm ?? playerCommandRealm15(props.state, props.scenario);
  const deployment = props.state.characters?.find((c) => c.regentId === characterId);
  const model = characterId
    ? characterStatusModel(
        props.scenario,
        props.state,
        realm,
        deployment ? { deploymentId: deployment.id } : { regentId: characterId },
        props.overlays,
      )
    : null;
  useEffect(() => {
    props.onUnitInspectionChange?.(!!model);
    return () => props.onUnitInspectionChange?.(false);
  }, [!!model, props.onUnitInspectionChange]);
  return model ? (
    <CharacterStatus model={model} pack={props.pack} onClose={onClose} onInventory={() => {}} />
  ) : null;
}
