import { actionChance, checkResult, usePercentageOdds } from './action-chance';
import { actionThreshold15 } from '../../../packages/core';
import { useMemo, useState } from 'react';
import {
  casting35,
  character35,
  characterActor35,
  fealtyTo,
  formatGold,
  formatRegency,
  hasStandingFortification,
  investitureGarrison,
  playerCommandRealm15,
  regencyResources15,
  rulingRegent,
  unitsHere,
  type DevelopmentOrder15,
} from '../../../packages/core';
import { SierraActionFrame } from './SierraActionFrame';
import { SierraChoiceList15 } from './SierraChoiceList15';
import { DiplomacyShield15 } from './DiplomacyShield15';
import { cardRealmIndex } from './unit-battlecard-data';
import { characterName15, otherResponders15, provinceName15, realmName15 } from './sierra-navigation15';
import { specialActionReview15 } from './special-action-ui15';
import {
  SierraActor15,
  SierraPending15,
  useSierraOrder15,
  wholeRP15,
  type ActionProps15,
} from './SierraOrderWorkflow15';

type TitleOrder = Extract<DevelopmentOrder15, { kind: 'investiture' | 'incorporate-domain' }>;
export function Investiture15Panel(
  props: ActionProps15 & { kind: TitleOrder['kind']; targetRealmId?: string },
) {
  const percent = usePercentageOdds();
  const { state: s, scenario: sc, overlays: b } = props;
  const realm = props.actingRealm ?? playerCommandRealm15(s, sc),
    ruler = rulingRegent(sc, realm, s)!;
  const occupied = useMemo(
    () => s.provinces.filter((p) => p.occupiedBy === realm && p.owner !== realm),
    [s, realm],
  );
  const province =
    occupied.find((p) => p.id === props.selected) ?? (occupied.length === 1 ? occupied[0] : undefined);
  const provinceId = province?.id ?? '';
  const [mode, setMode] = useState(props.kind),
    [subject, setSubject] = useState(props.targetRealmId ?? '');
  const [bid, setBid] = useState('0'),
    [consent, setConsent] = useState(false);
  const flow = useSierraOrder15(
    props,
    ['investiture', 'incorporate-domain'],
    `${mode}|${subject}|${provinceId}|${bid}`,
    ruler.id,
  );
  const makeOrder = (): TitleOrder =>
    mode === 'investiture'
      ? { kind: mode, provinceId, bid: wholeRP15(bid) }
      : { kind: mode, targetRealmId: subject, bid: wholeRP15(bid), confirmed: true };
  const invalidate = () => {
    flow.invalidate();
    setConsent(false);
  };
  const candidates = useMemo(
    () =>
      occupied.map((p) => ({
        id: p.id,
        label: provinceName15(sc, p.id),
        detail: `${realmName15(sc, p.owner)} · level ${p.level}`,
        reason: specialActionReview15(s, sc, b, flow.authorization, {
          kind: 'investiture',
          provinceId: p.id,
          bid: wholeRP15('0'),
        }).reason,
        emblem: (
          <DiplomacyShield15 pack={props.pack} index={cardRealmIndex(sc, p.owner) ?? undefined} />
        ),
      })),
    [s, sc, b, occupied],
  );
  const subjects = useMemo(
    () =>
      s.realms
        .filter((r) => !r.eliminated && fealtyTo(s, r.id)?.liege === realm)
        .map((r) => ({
          id: r.id,
          label: realmName15(sc, r.id),
          detail:
            sc.realms.find((d) => d.id === r.id)?.domainType === 'holding'
              ? 'Institutional subject'
              : 'Landed subject',
          reason: specialActionReview15(s, sc, b, flow.authorization, {
            kind: 'incorporate-domain',
            targetRealmId: r.id,
            bid: wholeRP15('0'),
            confirmed: true,
          }).reason,
        })),
    [s, sc, b, realm],
  );
  let problem: string | null | undefined;
  try {
    problem = mode === 'investiture' && !province
      ? 'Select an occupied foreign province.'
      : specialActionReview15(s, sc, b, flow.authorization, makeOrder()).reason;
  } catch (e) {
    problem = (e as Error).message;
  }
  const pending = flow.pending,
    result = flow.result,
    quoted = flow.quoted;
  const order = pending?.order ?? quoted?.order ?? result?.order;
  const quote = pending?.quote ?? quoted?.value ?? result?.quote;
  const priests = b.characters!.records.filter(
    (c) =>
      characterActor35(b, sc, s, realm, c.id).eligible &&
      casting35(character35(b.characters!, c.id, s)).classes.some(
        (cl) => cl.classId === 'cleric' && cl.level > 0,
      ),
  );
  const funds = regencyResources15(s, realm);
  const phase = pending ? 'pending' : result ? 'result' : quoted ? 'review' : 'titles';
  return (
    <>
      <SierraActionFrame
        pack={props.pack}
        title="Investiture"
        onClose={props.onClose}
        error={props.errorMessage}
        contentKey={`${phase}-${pending?.responseIndex ?? ''}`}
        resources={
          <>
            Available: {formatGold(funds.goldAvailable)} ·{' '}
            {formatRegency(funds.availableForNewObligations)}
          </>
        }
        buttons={[
          { label: quoted ? 'Back' : 'Cancel', onClick: quoted ? invalidate : props.onClose },
          {
            label: quoted ? 'Confirm & Roll' : 'Review Ceremony',
            disabled:
              flow.locked ||
              flow.quoting ||
              !!flow.anyPending ||
              !!result ||
              (quoted ? !consent || !quoted.value.funded : !!problem),
            onClick: quoted ? flow.confirm : () => flow.review(makeOrder),
          },
          {
            label: result ? 'Titles' : 'Done',
            onClick: result
              ? () => {
                  flow.back();
                  setConsent(false);
                }
              : props.onClose,
          },
        ]}
      >
        <div className="sierra-special-action" data-testid="investiture-hd" data-phase={phase}>
          <p className="sierra-action-stage" role="status">
            {pending
              ? 'Ceremony responses'
              : result
                ? 'Title result'
                : quoted
                  ? 'Review paid ceremony'
                  : 'Provinces & title ceremonies'}
          </p>
          {order && quote ? (
            <>
              <h3>
                {order.kind === 'incorporate-domain'
                  ? `Incorporate ${realmName15(sc, order.targetRealmId)}`
                  : `Invest ${provinceName15(sc, order.kind === 'investiture' ? order.provinceId : '')}`}
              </h3>
              <p>
                {realmName15(sc, quote.title?.targetRealmId ?? '')} →{' '}
                {realmName15(
                  sc,
                  pending?.authorization.realmId ?? result?.authorization.realmId ?? realm,
                )}
              </p>
            </>
          ) : null}
          {pending ? (
            <SierraPending15 props={props} flow={flow} ceremony />
          ) : result ? (
            <section className="sierra-action-result" role="status">
              <h3>
                {result.status === 'released'
                  ? 'Ceremony cancelled'
                  : result.results.every((r) => r.success)
                    ? 'Title ceremony succeeded'
                    : 'Title ceremony failed'}
              </h3>
              {result.results.map((r, i) => (
                <p key={i}>
                  {provinceName15(sc, r.provinceId)} · {r.success ? 'success' : 'failure'} · {checkResult(r, percent)}
                </p>
              ))}
              <p>
                {result.status === 'released'
                  ? 'No attempt executed; the reservation was released.'
                  : `Attempt paid: ${formatGold(result.quote.gold)} · ${formatRegency(result.quote.rp)}.`}
              </p>
              {result.status === 'completed' && (
                <p>
                  {result.results.every((r) => r.success)
                    ? result.order.kind === 'investiture'
                      ? 'Sovereignty transferred. Independent holdings retain their owners.'
                      : 'The complete subject transfer succeeded. Personal RP remains with the former ruler; subordinate vassals remain independent.'
                    : 'Sovereignty remains unchanged. Occupation requirements still apply to another attempt; incorporation remains all or none.'}
                </p>
              )}
            </section>
          ) : quoted ? (
            <>
              <p>Authorized by {characterName15(sc, quoted.authorization.characterId)}.</p>
              <p>
                <strong>
                  {formatGold(quoted.value.gold)} · {formatRegency(quoted.value.rp)}
                </strong>{' '}
                · standard {quoted.value.standard ? 1 : 0} · personal{' '}
                {quoted.value.personal ? 1 : 0}
              </p>
              {quoted.value.targets.map((t, i) => (
                <p key={i}>
                  {provinceName15(sc, t.provinceId)} · {formatGold(t.gold)} · {formatRegency(t.bid)}{' '}
                  · {actionChance(actionThreshold15(quoted.order, quoted.value, t), percent)}{' '}
                  before opposition. Responders:{' '}
                  {otherResponders15(t, quoted.value.realmId).map((r) => realmName15(sc, r)).join(', ') || 'none'}.
                </p>
              ))}
              <p>
                {mode === 'investiture'
                  ? 'Success transfers sovereignty. Independent holdings retain their owners.'
                  : 'Every quoted ceremony must succeed for one atomic incorporation. Treasury moves once; personal RP stays with the former ruler. Independent subordinate vassals and third-party property are preserved.'}
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                />
                I authorize these paid ceremonies and the stated title changes.
              </label>
              {!quoted.value.funded && (
                <p role="alert">Available GB/RP do not cover this ceremony.</p>
              )}
            </>
          ) : (
            <fieldset disabled={flow.locked || !!flow.anyPending}>
              <div className="sierra-mission-buttons" aria-label="Title procedure">
                <button
                  aria-pressed={mode === 'investiture'}
                  onClick={() => {
                    invalidate();
                    setMode('investiture');
                  }}
                >
                  Occupied province
                </button>
                <button
                  aria-pressed={mode === 'incorporate-domain'}
                  onClick={() => {
                    invalidate();
                    setMode('incorporate-domain');
                  }}
                >
                  Incorporate subject
                </button>
              </div>
              <SierraActor15 props={props} value={ruler.id} onChange={() => {}} regentOnly />
              <p>Only the regent can authorize a ceremony. Eligible priests assist automatically.</p>
              <div className="sierra-selection-columns">
                <div>
                  <SierraChoiceList15
                    label={mode === 'investiture' ? 'Provinces' : 'Subjects'}
                    choices={mode === 'investiture' ? candidates : subjects}
                    value={mode === 'investiture' ? provinceId : subject}
                    pageSize={3}
                    onChange={(id) => {
                      invalidate();
                      if (mode === 'investiture') props.onSelect(id);
                      else setSubject(id);
                    }}
                  />
                  {!(mode === 'investiture' ? candidates : subjects).length && (
                    <p>
                      {mode === 'investiture'
                        ? 'No occupied foreign province.'
                        : 'No independent direct subject.'}
                    </p>
                  )}
                </div>
                <section className="sierra-ceremony-record" aria-label="Ceremony requirements">
                  <h4>Ceremony</h4>
                  {mode === 'investiture' && province && (
                    <dl>
                      <dt>Province</dt>
                      <dd>{provinceName15(sc, province.id)}</dd>
                      <dt>Sovereign</dt>
                      <dd>{realmName15(sc, province.owner)}</dd>
                      <dt>Occupier</dt>
                      <dd>{province.occupiedBy ? realmName15(sc, province.occupiedBy) : 'none'}</dd>
                      <dt>Garrison</dt>
                      <dd>
                        {unitsHere(s, province.id, realm)} / {investitureGarrison(s, province)}{' '}
                        required
                      </dd>
                      <dt>Preparation</dt>
                      <dd>
                        {hasStandingFortification(s, province)
                          ? 'Fortifications remain'
                          : province.investitureReadyTurn != null
                            ? `Ready season ${province.investitureReadyTurn}`
                            : 'Not mature'}
                      </dd>
                    </dl>
                  )}
                  <p>
                    Priest assistance:{' '}
                    {priests.map((c) => characterName15(sc, c.id)).join(', ') || 'none available'}.
                  </p>
                  <p>
                    1 GB with priest or item, otherwise 4 GB. RP equal to level plus bid.
                  </p>
                </section>
              </div>
              {mode === 'incorporate-domain' && (
                <p>
                  Landed subjects require the incorporation option.
                </p>
              )}
              <label className="sierra-bid">
                Additional RP influence
                <input
                  aria-label="Additional RP influence"
                  value={bid}
                  inputMode="numeric"
                  onChange={(e) => {
                    invalidate();
                    setBid(e.target.value);
                  }}
                />
              </label>
              {problem && (mode !== 'investiture' || candidates.find((c) => c.id === provinceId)?.reason !== problem) && (
                <p role="status">{problem}</p>
              )}
              {mode === 'investiture' && (
                <details>
                  <summary>Title boundaries</summary>
                  <p>
                    Keep the required garrison through the season change without attack.
                    Occupation can continue during a siege. Investiture requires all castles
                    and wizard towers in the province to be at level 0.
                  </p>
                </details>
              )}
            </fieldset>
          )}
          {!pending && !result && flow.recent.length > 0 && (
            <details>
              <summary>Recent ceremonies</summary>
              {flow.recent
                .slice(-3)
                .reverse()
                .map((o) => (
                  <p key={o.id}>
                    {o.order.kind === 'investiture'
                      ? provinceName15(sc, o.order.provinceId)
                      : o.order.kind === 'incorporate-domain'
                        ? realmName15(sc, o.order.targetRealmId)
                        : ''}{' '}
                    ·{' '}
                    {o.status === 'released'
                      ? 'cancelled'
                      : o.results.every((r) => r.success)
                        ? 'successful'
                        : 'failed'}
                  </p>
                ))}
            </details>
          )}
        </div>
      </SierraActionFrame>
    </>
  );
}
