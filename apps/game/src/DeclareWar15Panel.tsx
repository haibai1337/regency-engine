import { useMapPick15 } from './SierraOrderWorkflow15';
import { useMemo, useState } from 'react';
import {
  formatGold,
  formatRegency,
  mayInvade,
  playerCommandRealm15,
  regencyResources15,
  relation,
  rulingRegent,
  RULESETS,
  warTargetAvailable15,
} from '../../../packages/core';
import { SierraActionFrame } from './SierraActionFrame';
import { SierraChoiceList15 } from './SierraChoiceList15';
import { CampaignShield15 } from './DiplomacyShield15';
import { characterName15, realmName15 } from './sierra-navigation15';
import { diplomacyRelationClass15 } from './diplomacy-ui15';
import { specialActionReview15 } from './special-action-ui15';
import {
  SierraActor15,
  SierraInquiry15,
  SierraPending15,
  useSierraOrder15,
  type ActionProps15,
} from './SierraOrderWorkflow15';

export function DeclareWar15Panel(props: ActionProps15) {
  const { state: s, scenario: sc } = props;
  const realm = props.actingRealm ?? playerCommandRealm15(s, sc);
  const [actor, setActor] = useState(props.delegatedActor ?? rulingRegent(sc, realm, s)!.id);
  const [target, setTarget] = useState('');
  const [inspection, setInspection] = useState<string>();
  const flow = useSierraOrder15(props, ['declare-war'], `${actor}|${target}`, actor);
  const funds = regencyResources15(s, realm);
  const choices = useMemo(
    () =>
      s.realms
        .filter((r) => r.id !== realm && warTargetAvailable15(s, r))
        .map((r) => ({
          id: r.id,
          label: realmName15(sc, r.id),
          className: `sierra-relation-${diplomacyRelationClass15(s, realm, r.id)}`,
          detail: mayInvade(s, realm, r.id)
            ? 'War declared · invasion authorized'
            : r.controller === 'passive' ? 'Interregnum' : (relation(s, realm, r.id)?.kind ?? 'No agreement'),
          reason: specialActionReview15(s, sc, props.overlays, flow.authorization, {
            kind: 'declare-war',
            targetRealmId: r.id,
          }).reason,
          emblem: (
            <CampaignShield15 pack={props.pack} scenario={sc} realmId={r.id} />
          ),
        })),
    [s, sc, props.overlays, actor],
  );
  useMapPick15(props, (_, owner) => {
    if (flow.pending || flow.result) return;
    flow.invalidate();
    const found = choices.find(c=>c.id === owner);
    setTarget(found && !found.reason ? owner : '');
    if (!found || found.reason) props.onError(found?.reason ?? 'Choose another realm.');
  });
  const selected = choices.find((c) => c.id === target);
  const record = flow.pending ?? flow.result;
  const activeTarget = record?.order.kind === 'declare-war' ? record.order.targetRealmId : target;
  const interregnum = s.realms.find(r => r.id === activeTarget)?.controller === 'passive';
  const ruler = activeTarget && !interregnum ? rulingRegent(sc, activeTarget, s) : undefined;
  const chosen = ruler && s.courtActions15?.state.intelligence?.deaths.some(d =>
    d.realmId === activeTarget && d.successorId === ruler.id && d.landChoice);
  const q = flow.quoted?.value ?? record?.quote;
  const phase = flow.pending
    ? 'pending'
    : flow.result
      ? 'result'
      : flow.quoted
        ? 'review'
        : target
          ? 'declaration'
          : 'realms';
  return (
    <>
      <SierraActionFrame
        pack={props.pack}
        title="Declare War"
        onClose={props.onClose}
        error={props.errorMessage}
        contentKey={phase}
        resources={
          <>
            Available: {formatGold(funds.goldAvailable)} ·{' '}
            {formatRegency(funds.availableForNewObligations)}
          </>
        }
        buttons={[
          {
            label: flow.quoted ? 'Back' : 'Cancel',
            onClick: flow.quoted ? flow.invalidate : props.onClose,
          },
          {
            label: flow.quoted ? 'Declare War' : 'Review',
            disabled:
              flow.locked ||
              flow.quoting ||
              !!flow.anyPending ||
              !!flow.result ||
              !selected ||
              !!selected.reason,
            onClick: flow.quoted
              ? flow.confirm
              : () => flow.review(() => ({ kind: 'declare-war', targetRealmId: target })),
          },
          {
            label: flow.result ? 'Realms' : 'Done',
            onClick: flow.result
              ? () => {
                  flow.back();
                  setTarget('');
                }
              : props.onClose,
          },
        ]}
      >
        <div className="sierra-special-action" data-testid="declare-war-hd" data-phase={phase}>
          <p className="sierra-action-stage" role="status">
            {flow.pending
              ? 'Declaration pending'
              : flow.result
                ? 'Declaration result'
                : flow.quoted
                  ? 'Confirm declaration'
                  : 'Select a realm to declare war'}
          </p>
          {activeTarget && (
            <section
              className={`sierra-target-banner sierra-relation-${diplomacyRelationClass15(s, realm, activeTarget)}`}
            >
              <h3>
                <CampaignShield15
                  pack={props.pack}
                  scenario={sc} realmId={activeTarget}
                />{' '}
                {realmName15(sc, activeTarget)}
              </h3>
              <p>{chosen && "Land's Choice · "}{interregnum ? 'Interregnum' : ruler?.name ?? 'Unidentified ruler'}</p>
              {ruler && <button onClick={() => setInspection(ruler.id)}>
                Ruler Status
              </button>}
              <p>
                Agreement: {relation(s, realm, activeTarget)?.kind ?? 'none'}. Your invasion
                authority: {mayInvade(s, realm, activeTarget) ? 'declared' : 'not declared'}.
              </p>
            </section>
          )}
          {flow.pending ? (
            <SierraPending15 props={props} flow={flow} />
          ) : flow.result ? (
            <section className="sierra-action-result" role="status">
              <h3>
                {flow.result.status === 'released' ? 'Declaration cancelled' : 'War declared'}
              </h3>
              <p>
                {flow.result.status === 'released'
                  ? 'No declaration or action cost was executed.'
                  : `Your troops may invade ${realmName15(sc, activeTarget)} under the current movement rules. ${mayInvade(s, activeTarget, realm) ? 'The opponent has also declared against you.' : 'The opponent has no counter-declaration.'}`}
              </p>
              <p>
                This grants no automatic conquest or sovereignty. Military orders and their ordinary
                costs remain separate.
              </p>
            </section>
          ) : flow.quoted ? (
            <>
              <h3>Declare war on {realmName15(sc, target)}?</h3>
              <p>Authorized by {characterName15(sc, flow.quoted.authorization.characterId)}.</p>
              <p>
                <strong>
                  {formatGold(q!.gold)} · {formatRegency(q!.rp)}
                </strong>{' '}
                · standard {q!.standard ? 1 : 0} · personal {q!.personal ? 1 : 0} · Court{' '}
                {q!.courtSlots.length}
              </p>
              <p>
                Reciprocal tribute and fealty between opponents end. Existing alliance, reaction and
                passage consequences apply. NPC defenders may counter-declare and full allies may
                join under the existing rules.
              </p>
              <p>
                {RULESETS[s.ruleset].warExpires
                  ? 'Classic: declarations expire at the domain-turn boundary; no final-round declaration.'
                  : s.expireIdleWarsFrom !== undefined
                    ? 'Enhanced wars end after eight full seasons without battles, invasions, occupations or sieges.'
                    : 'Enhanced wars persist until settled.'}
              </p>
              <p>
                Confirm with Declare War. Back changes the target; Cancel closes without issuing a
                declaration.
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
                }}
              />
              <div className="sierra-war-realms">
                <SierraChoiceList15
                  label="Realms"
                  choices={choices}
                  value={target}
                  pageSize={10}
                  onChange={(id) => {
                    flow.invalidate();
                    setTarget(id);
                  }}
                />
              </div>
              <p>
                Declaration uses a domain action and the actor’s personal opportunity; no GB/RP fee.
                Review the actual quote before declaring.
              </p>
            </fieldset>
          )}
          {!flow.pending && (
            <details>
              <summary>Declarations & readiness</summary>
              <p>
                War authorization is directional. Alliances, paid movement, engagement, occupation
                and title requirements still apply.
              </p>
              {(s.warDeclarations ?? [])
                .filter((w) => w.actor === realm || w.target === realm)
                .map((w) => (
                  <p key={`${w.actor}-${w.target}`}>
                    {realmName15(sc, w.actor)} → {realmName15(sc, w.target)}
                  </p>
                ))}
              {flow.recent
                .slice(-3)
                .reverse()
                .map((o) => (
                  <p key={o.id}>
                    {o.order.kind === 'declare-war' ? realmName15(sc, o.order.targetRealmId) : ''}:{' '}
                    {o.status === 'released' ? 'cancelled' : 'declared'}
                  </p>
                ))}
            </details>
          )}
        </div>
      </SierraActionFrame>
      <SierraInquiry15
        props={props}
        characterId={inspection}
        onClose={() => setInspection(undefined)}
      />
    </>
  );
}
