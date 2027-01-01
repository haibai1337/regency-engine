import { usePercentageOdds } from './action-chance';
import { useMapPick15 } from './SierraOrderWorkflow15';
import { useMemo, useState } from 'react';
import {
  formatGold,
  formatRegency,
  orderSpend15,
  playerCommandRealm15,
  regencyResources15,
  rulingRegent,
} from '../../../packages/core';
import { SierraActionFrame } from './SierraActionFrame';
import { SierraChoiceList15 } from './SierraChoiceList15';
import { CampaignShield15 } from './DiplomacyShield15';
import { characterName15, provinceName15, realmName15 } from './sierra-navigation15';
import {
  emptyStrategicDraft15,
  strategicAllowance15,
  strategicChoices15,
  strategicOrderFromInput15,
  strategicResult15,
  strategicReview15,
  strategicTargetSummary15,
} from './strategic-action-ui15';
import { StrategicQuoteDetails15 } from './StrategicActionFields15';
import { IntelligenceReports15 } from './IntelligenceReports15';
import {
  SierraActor15,
  SierraInquiry15,
  SierraPending15,
  espionageKinds15,
  useSierraOrder15,
  type ActionProps15,
} from './SierraOrderWorkflow15';

export function Espionage15Panel(
  props: ActionProps15 & { initialKind: string;  },
) {
  const percent = usePercentageOdds();
  const { state: s, scenario: sc, overlays: b } = props;
  const realm = props.actingRealm ?? playerCommandRealm15(s, sc),
    ruler = rulingRegent(sc, realm, s)!;
  const [actor, setActor] = useState(props.delegatedActor ?? ruler.id);
  const [targetRealm, setTargetRealm] = useState('');
  const [kind, setKind] = useState(
    espionageKinds15.includes(props.initialKind) ? props.initialKind : 'spy-units',
  );
  const [draft, setDraft] = useState(emptyStrategicDraft15);
  const [inspection, setInspection] = useState<string>();
  const signature = JSON.stringify([actor, targetRealm, kind, draft]);
  const flow = useSierraOrder15(props, espionageKinds15, signature, actor);
  const choices = useMemo(
    () => strategicChoices15(s, sc, b, flow.authorization),
    [s, sc, b, actor],
  );
  const funds = regencyResources15(s, realm);
  const targetProvinces = s.provinces.filter(
    (p) =>
      p.owner === targetRealm ||
      choices.units.some((u) => u.realmId === targetRealm && u.provinceId === p.id) ||
      choices.characters.some((c) => c.realmId === targetRealm && c.provinceId === p.id),
  );
  const province = targetProvinces.find((p) => p.id === draft.targetProvince);
  const change = (patch: Partial<typeof draft>) => {
    flow.invalidate();
    setDraft((d) => ({ ...d, ...patch }));
  };
  const resetProvince = () =>
    change({
      targetProvince: undefined,
      targetRealmId: undefined,
      unitId: '',
      characterId: undefined,
    });
  const chooseProvince = (id: string) => {
    const p = s.provinces.find((p) => p.id === id)!;
    change({ targetProvince: id, targetRealmId: p.owner, unitId: '', characterId: undefined });
    props.onSelect(id);
  };
  useMapPick15(props, (id, owner) => {
    if (flow.pending || flow.result) return;
    const realmId = targetProvinces.some(p => p.id === id) ? targetRealm : owner;
    setTargetRealm(realmId === realm ? '' : realmId);
    if (realmId === realm) resetProvince();
    else chooseProvince(id);
  });
  const selectMission = (next: string) => {
    flow.invalidate();
    setKind(next);
    change({ unitId: '', characterId: undefined });
  };
  const preview = useMemo(
    () =>
      province ? strategicReview15(s, sc, b, flow.authorization, kind, province.id, draft) : null,
    [s, sc, b, actor, kind, province?.id, draft],
  );
  const pending = flow.pending,
    quoted = flow.quoted,
    result = flow.result;
  const activeOrder = pending?.order ?? quoted?.order ?? result?.order;
  const activeQuote = pending?.quote ?? quoted?.value ?? result?.quote;
  const stage = pending
    ? 'pending'
    : result
      ? 'result'
      : quoted
        ? 'review'
        : !targetRealm
          ? 'realms'
          : !province
            ? 'provinces'
            : 'mission';
  return (
    <>
      <SierraActionFrame
        pack={props.pack}
        title="Espionage"
        onClose={props.onClose}
        error={props.errorMessage}
        contentKey={`${stage}-${pending?.responseIndex ?? ''}`}
        resources={
          <>
            Available: {formatGold(funds.goldAvailable)} ·{' '}
            {formatRegency(funds.availableForNewObligations)}
          </>
        }
        buttons={[
          { label: quoted ? 'Back' : 'Cancel', onClick: quoted ? flow.invalidate : props.onClose },
          {
            label: quoted ? 'Confirm & Roll' : 'Review Order',
            disabled:
              flow.locked ||
              flow.quoting ||
              !!flow.anyPending ||
              !!result ||
              (quoted ? !quoted.value.funded : !preview?.order),
            onClick: quoted
              ? flow.confirm
              : () => flow.review(() => strategicOrderFromInput15(kind, province?.id ?? '', draft)),
          },
          { label: result ? 'New Mission' : 'Done', onClick: result ? flow.back : props.onClose },
        ]}
      >
        <div className="sierra-special-action" data-testid="espionage-hd" data-phase={stage}>
          <p className="sierra-action-stage" role="status">
            {pending
              ? 'Responses & resolution'
              : result
                ? 'Mission result'
                : quoted
                  ? 'Review mission'
                  : !targetRealm
                    ? 'Select a realm for this activity'
                    : !province
                      ? 'Select a province'
                      : 'Types · choose a mission'}
          </p>
          {activeOrder && activeQuote ? (
            <>
              <p>
                <strong>{strategicTargetSummary15(s, sc, activeOrder)}</strong>
              </p>
              {!result && (
                <StrategicQuoteDetails15
                  state={s}
                  scenario={sc}
                  order={activeOrder}
                  quote={activeQuote}
                />
              )}
            </>
          ) : null}
          {pending ? (
            <SierraPending15 props={props} flow={flow} />
          ) : result ? (
            <section className="sierra-action-result" role="status">
              <h3>{result.status === 'released' ? 'Mission cancelled' : 'Espionage resolved'}</h3>
              {(result.authorization.realmId === realm
                ? strategicResult15(s, sc, result, percent)
                : [
                    'Your response is recorded. The proposing realm retains its private mission results.',
                  ]
              ).map((line, i) => (
                <p key={i}>{line}</p>
              ))}
              <p>
                Attempt paid:{' '}
                {result.status === 'released'
                  ? 'none'
                  : `${formatGold(result.quote.gold)} · ${formatRegency(orderSpend15(result).rp)}`}
                .
              </p>
              <IntelligenceReports15 state={s} scenario={sc} realmId={realm}
                latest={result.authorization.realmId === realm && result.order.kind === 'spy-units' && result.status === 'completed'} />
            </section>
          ) : quoted ? (
            <>
              <p>Acting character: {characterName15(sc, quoted.authorization.characterId)}</p>
              <p>
                <strong>
                  {formatGold(quoted.value.gold)} · {formatRegency(quoted.value.rp)}
                </strong>
              </p>
              {!quoted.value.funded && (
                <p role="alert">Available resources do not cover this mission.</p>
              )}
              <p>
                Confirm pays for the attempt even if it fails. Locating an assassin alone does not
                kill the target.
              </p>
            </>
          ) : (
            <fieldset disabled={flow.locked || !!flow.anyPending}>
              {!targetRealm ? (
                <>
                  <SierraActor15
                    props={props}
                    value={actor}
                    onChange={(id) => {
                      flow.invalidate();
                      setActor(id);
                    }}
                  />
                  <p>{strategicAllowance15(s, sc, flow.authorization, kind)}</p>
                  <SierraChoiceList15
                    label="Target realm"
                    value={targetRealm}
                    pageSize={6}
                    choices={s.realms
                      .filter(
                        (r) =>
                          r.id !== realm &&
                          !r.eliminated &&
                          r.controller !== 'passive' &&
                          r.behavior !== 'monsters',
                      )
                      .map((r) => ({
                        id: r.id,
                        label: realmName15(sc, r.id),
                        emblem: (
                          <CampaignShield15
                            pack={props.pack}
                            scenario={sc} realmId={r.id}
                          />
                        ),
                      }))}
                    onChange={(id) => {
                      flow.invalidate();
                      setTargetRealm(id);
                      resetProvince();
                    }}
                  />
                </>
              ) : (
                <>
                  <div className="sierra-target-banner">
                    <button
                      onClick={() => {
                        setTargetRealm('');
                        resetProvince();
                      }}
                    >
                      {realmName15(sc, targetRealm)} · change realm
                    </button>
                    <button onClick={() => setInspection(rulingRegent(sc, targetRealm, s)?.id)}>
                      Ruler Status
                    </button>
                    {province && (
                      <button onClick={resetProvince}>
                        {provinceName15(sc, province.id)} · change province
                      </button>
                    )}
                  </div>
                  {!province ? (
                    <SierraChoiceList15
                      key={targetRealm}
                      label="Provinces"
                      value={draft.targetProvince ?? ''}
                      pageSize={6}
                      choices={targetProvinces.map((p) => ({
                        id: p.id,
                        label: provinceName15(sc, p.id),
                        detail:
                          p.owner === targetRealm
                            ? undefined
                            : `Deployment in ${realmName15(sc, p.owner)}`,
                      }))}
                      onChange={chooseProvince}
                    />
                  ) : (
                    <>
                      <div className="sierra-mission-buttons" aria-label="Types">
                        <button
                          aria-pressed={kind === 'spy-units'}
                          onClick={() => selectMission('spy-units')}
                        >
                          Spy on Units
                        </button>
                        <button
                          aria-pressed={kind !== 'spy-units'}
                          onClick={() => selectMission('assassinate')}
                        >
                          Assassinate
                        </button>
                      </div>
                      {kind !== 'spy-units' && (
                        <>
                          <div
                            className="sierra-mission-buttons"
                            aria-label="Assassination targets"
                          >
                            <button
                              aria-pressed={kind === 'assassinate'}
                              onClick={() => selectMission('assassinate')}
                            >
                              Military units
                            </button>
                            <button
                              aria-pressed={kind === 'assassinate-character'}
                              onClick={() => selectMission('assassinate-character')}
                            >
                              Character / Regent
                            </button>
                          </div>
                          <SierraChoiceList15
                            key={`${kind}-${province.id}`}
                            label={kind === 'assassinate' ? 'Units' : 'Characters'}
                            value={
                              kind === 'assassinate' ? draft.unitId : (draft.characterId ?? '')
                            }
                            pageSize={4}
                            choices={(kind === 'assassinate' ? choices.units : choices.characters)
                              .filter((t) => t.provinceId === province.id)
                              .map((t) => ({
                                id: t.id,
                                label:
                                  kind === 'assassinate'
                                    ? choices.units.find((u) => u.id === t.id)!.type
                                    : characterName15(sc, t.id),
                                detail: realmName15(sc, t.realmId),
                                reason: t.reason,
                                emblem: (
                                  <CampaignShield15
                                    pack={props.pack}
                                    scenario={sc} realmId={t.realmId}
                                  />
                                ),
                              }))}
                            onChange={(id) =>
                              change(kind === 'assassinate' ? { unitId: id } : { characterId: id })
                            }
                          />
                          {kind === 'assassinate-character' && draft.characterId && (
                            <button onClick={() => setInspection(draft.characterId)}>
                              Character Status
                            </button>
                          )}
                        </>
                      )}
                      <label>
                        Modify Success using Regency
                        <input
                          aria-label="Additional RP influence"
                          inputMode="numeric"
                          value={draft.rp}
                          onChange={(e) => change({ rp: e.target.value })}
                        />
                      </label>
                      <p>
                        Attempt: 1 GB plus RP influence.{' '}
                        {kind === 'spy-units'
                          ? 'Success reveals local forces and records the ruler’s treasury, net income forecast and RP.'
                          : 'Locate an agent, then resolve a separate lethal check.'}
                      </p>
                      {preview?.reason && <p role="status">{preview.reason}</p>}
                      <details>
                        <summary>Mission and information limits</summary>
                        <p>{strategicAllowance15(s, sc, flow.authorization, kind)}</p>
                        <p>
                          Honest Dealing prevents Espionage. Reinforcements joining a known army
                          become visible. A successful spy mission reveals all forces in this province.
                          Only spotted targets can be assassinated. Locations stay current. Finances
                          and readiness reflect the date of the report.
                        </p>
                        <p>
                          Military success removes only the selected unit. Character death removes
                          deployment and offices; an eligible lieutenant may succeed a killed ruler.
                          Assets and inventory are preserved by the current succession rules.
                        </p>
                        <p>
                          Province administration and unrelated spy missions have no separate
                          executor. Scry belongs to Realm Spell.
                        </p>
                      </details>
                    </>
                  )}
                  {!targetProvinces.length && (
                    <p>No current province or public deployment is available for this realm.</p>
                  )}
                </>
              )}
            </fieldset>
          )}
          {!pending && !result && (
            <details>
              <summary>Mission reports & results</summary>
              <IntelligenceReports15 state={s} scenario={sc} realmId={realm} />
              {flow.recent
                .slice(-4)
                .reverse()
                .map((o) => (
                  <section key={o.id}>
                    <h4>{strategicTargetSummary15(s, sc, o.order)}</h4>
                    {strategicResult15(s, sc, o, percent).map((line, i) => (
                      <p key={i}>{line}</p>
                    ))}
                  </section>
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
