import { useState } from 'react';
import {
  playerCommandRealm15,
  playerAuthorization15,
  playerControls,
  fealtyTo,
  incorporationProblem15,
  rulingRegent,
  formatGold,
  formatRegency,
  regencyPoints,
} from '../../../packages/core';
import type { SierraProps15 } from './SierraCampaign15';
import { realmName15 } from './sierra-navigation15';
import { Modal } from './Modal';
import { strategicMaterials } from './StrategicArt';
export { Investiture15Panel as Title15Panel } from './Investiture15Panel';

export function Vassals15Panel(
  props: SierraProps15 & { onIncorporate: (id: string) => void; onError: (e: string) => void },
) {
  const { state: s, scenario: sc, overlays: b, busy, issue } = props;
  const actor = props.actingRealm ?? playerCommandRealm15(s, sc),
    a = playerAuthorization15(s, sc);
  const [pledge, setPledge] = useState('0'),
    [donation, setDonation] = useState('1');
  const [endFealty, setEndFealty] = useState(false),
    [kept, setKept] = useState('');
  const fealty = fealtyTo(s, actor),
    root = s.playerRealm;
  const subjects = s.realms.filter(
    (r) =>
      r.id !== root && playerControls(s, sc, r.id) && r.controller !== 'passive' && !r.eliminated,
  );
  const points = (v: string) => {
    if (!/^(0|[1-9][0-9]*)$/.test(v)) throw Error('Enter whole nonnegative RP.');
    return regencyPoints(v);
  };
  return (
    <div>
      <h3>Vassals & Incorporation</h3>
      <p>
        Each independent vassal keeps its own ruler, treasury, RP, Court and action opportunities.
        Control becomes available in its own round slot.
      </p>
      <label>
        <input
          type="checkbox"
          checked={s.allowLandedVassalIncorporation ?? false}
          disabled={busy || actor !== root}
          onChange={(e) =>
            void issue({
              type: 'Court15',
              request: {
                kind: 'incorporation-option',
                allowed: e.target.checked,
                authorization: playerAuthorization15(s, sc, undefined, root),
              },
            })
          }
        />
        Allow Landed Vassal Incorporation · optional HD rule
      </label>
      <p>
        Off preserves independent vassalage. Enabling this option never absorbs a subject
        automatically. Disabling it does not reverse completed incorporations.
      </p>
      {subjects.map((r) => {
        const f = fealtyTo(s, r.id)!,
          direct = f.liege === root,
          problem = incorporationProblem15(
            s,
            sc,
            b,
            actor,
            r.id,
            sc.realms.find((d) => d.id === r.id)?.domainType === 'holding',
          );
        return (
          <section className="br15-order-result" key={r.id}>
            <h4>
              {realmName15(sc, r.id)} · {rulingRegent(sc, r.id, s)?.name}
            </h4>
            <p>
              {direct ? 'Direct' : 'Indirect'} subject · immediate liege {realmName15(sc, f.liege)}{' '}
              · {formatGold(r.treasury)} · {formatRegency(r.regency)} · {r.actions} domain actions ·
              Court {r.court ?? 0}
            </p>
            <p>
              RP pledge: {formatRegency(f.treaty.regencyPledge ?? regencyPoints(0n))} per season.
            </p>
            {(s.tributes ?? [])
              .filter((t) => t.payer === r.id || t.recipient === r.id)
              .map((t) => (
                <p key={t.id}>
                  {realmName15(sc, t.payer)} → {realmName15(sc, t.recipient)}:{' '}
                  {formatGold(t.amount)} per season.
                </p>
              ))}
            <p>
              {s.domainTurn?.order[s.domainTurn.cursor] === r.id
                ? 'This is the subject’s legitimate action slot.'
                : 'Await this subject’s legitimate action slot for direct orders.'}
            </p>
            <button onClick={() => setKept(r.id)}>Keep Independent</button>
            {kept === r.id && <p role="status">This subject remains independent.</p>}
            <button
              disabled={busy || !!problem || s.domainTurn?.order[s.domainTurn.cursor] !== actor}
              onClick={() => props.onIncorporate(r.id)}
            >
              Incorporate into Realm
            </button>
            {problem && <small>{problem}</small>}
          </section>
        );
      })}
      {!subjects.length && <p>No independent subjects.</p>}
      {fealty && (
        <section>
          <h4>Your oath to {realmName15(sc, fealty.liege)}</h4>
          <label>
            Fixed seasonal RP pledge
            <input value={pledge} onChange={(e) => setPledge(e.target.value)} />
          </label>
          <button
            disabled={busy}
            onClick={() => {
              try {
                void issue({
                  type: 'Court15',
                  request: { kind: 'fealty-pledge', authorization: a, amount: points(pledge) },
                });
              } catch (e) {
                props.onError(String((e as Error).message));
              }
            }}
          >
            Set Pledge
          </button>
          <label>
            RP donation from this ruler’s reserve
            <input value={donation} onChange={(e) => setDonation(e.target.value)} />
          </label>
          <button
            disabled={busy}
            onClick={() => {
              try {
                void issue({
                  type: 'Court15',
                  request: {
                    kind: 'fealty-donation',
                    authorization: a,
                    targetRealmId: fealty.liege,
                    amount: points(donation),
                  },
                });
              } catch (e) {
                props.onError(String((e as Error).message));
              }
            }}
          >
            Donate RP
          </button>
          <p>
            Only actual available reserves transfer. No storage cap or automatic percentage is
            imposed.
          </p>
          <button disabled={busy} onClick={() => setEndFealty(true)}>
            End Fealty
          </button>
        </section>
      )}
      <h4>Incorporated domains</h4>
      {s.courtActions15!.state.incorporations?.map((i) => (
        <p key={i.orderId}>
          {realmName15(sc, i.targetRealmId)} → {realmName15(sc, i.realmId)} · treasury transferred{' '}
          {formatGold(i.treasury)} · former ruler’s RP retained {formatRegency(i.retainedRP)}.
          Original record is passive.
        </p>
      ))}
      {endFealty && fealty && (
        <Modal
          title="End Fealty"
          onClose={() => setEndFealty(false)}
          style={strategicMaterials(props.pack)}
        >
          <p>
            End this oath, passage rights, RP pledge and reciprocal GB tribute? Direct and indirect
            player control through this oath will end.
          </p>
          <button
            disabled={busy}
            onClick={() =>
              void issue({
                type: 'Court15',
                request: {
                  kind: 'renounce-agreement',
                  authorization: a,
                  targetRealmId: fealty.liege,
                },
              }).then((ok) => {
                if (ok) setEndFealty(false);
              })
            }
          >
            Confirm Independence
          </button>
          <button onClick={() => setEndFealty(false)}>Keep Oath</button>
        </Modal>
      )}
    </div>
  );
}
