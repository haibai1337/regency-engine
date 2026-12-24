import { useState } from 'react';
import {
  formatGold,
  goldUnits,
  goldFromGB,
  palaceUpkeep15,
  regencyPayrollQuote15,
  rulingRegent,
  maintenanceFunding15,
  maintenanceBoundary15,
  maintenancePlanDefaults15,
  maintenanceCash15,
  maintenanceChoiceRealm15,
  type Birthright15Campaign as State,
  type Scenario,
  type MaintenancePlan15,
  type PlayerCommand15,
} from '../../../packages/core';
import { emptyExpertPlan15, parseGoldInput15 } from './player-input15';
import { assetName15, streamName15, consequenceName15 } from './sierra-navigation15';
import { season } from '../../../packages/ui/strings';
import { MaintenanceScreenLayout, type MaintenanceSection } from './MaintenanceScreen';
import type { OriginalAssets } from './original-assets';
import { CharacterPortrait } from './CharacterPortrait';

/** 1.5 ledger adapter for the shared six-control Maintenance screen. */
export function MaintenanceScreen15({
  state,
  scenario,
  pack,
  selected,
  onSelect,
  onCouncil,
  issue,
  busy,
}: {
  state: State;
  scenario: Scenario;
  pack: OriginalAssets;
  selected: string;
  onSelect: (id: string) => void;
  onCouncil: () => void;
  issue: (c: PlayerCommand15) => Promise<boolean>;
  busy: boolean;
}) {
  const [section, setSection] = useState<MaintenanceSection>('maintenance');
  const m = maintenanceBoundary15(state)!;
  const realmId = maintenanceChoiceRealm15(state, scenario) ?? state.playerRealm;
  const realm = state.realms.find((r) => r.id === realmId)!;
  const collected = m.stage !== 'frozen';
  const lines = m.snapshot.lines.filter((l) => l.realmId === realmId);
  const cash = maintenanceCash15(m);
  const income = goldUnits(
    (cash.production.find((p) => p.realmId === realmId)?.amount ?? 0n) +
      cash.transfers.reduce(
        (n, t) =>
          n +
          (t.targetRealmId === realmId ? t.amount : 0n) -
          (t.realmId === realmId ? t.amount : 0n),
        0n,
      ),
  );
  const expenses = goldUnits(
    lines
      .filter((l) => l.direction === 'expense' && l.stream !== 'contract-transfer')
      .reduce(
        (n, l) =>
          n +
          (l.amount === null
            ? 0n
            : l.amount > l.paid + l.waiver + l.reduction
              ? l.amount - l.paid - l.waiver - l.reduction
              : 0n),
        0n,
      ),
  );
  const provinceName = (id: string) => scenario.provinces.find((p) => p.id === id)?.name ?? id;
  const realmName = (id: string) => scenario.realms.find((r) => r.id === id)?.name ?? id;
  return (
    <MaintenanceScreenLayout
      pack={pack}
      portrait={
        <CharacterPortrait
          pack={pack}
          state={state}
          character={rulingRegent(scenario, realmId, state)}
        />
      }
      turn={state.turn}
      treasury={formatGold(realm.treasury)}
      regency={String(realm.regency)}
      section={section}
      onSection={setSection}
      collected={collected}
      blocked={busy || (collected && !!maintenanceChoiceRealm15(state, scenario))}
      onCouncil={onCouncil}
      onTransition={() => void issue({ type: collected ? 'SelectActions15' : 'CollectTaxes15' })}
      summary={
        <div className="maintenance-summary">
          <div>
            <span>{collected ? 'Actual income' : 'Projected income'}</span>
            <b>{formatGold(income)}</b>
          </div>
          <div>
            <span>Maintenance + armies</span>
            <b>{formatGold(expenses)}</b>
          </div>
          <div>
            <span>Domain</span>
            <b>{realmName(realmId)}</b>
          </div>
          <div>
            <span>{collected ? 'Collected Regency' : 'Regency'}</span>
            <b>
              {String(m.snapshot.rp.find((q) => q.realmId === realmId)?.collectibleRP ?? 'Unknown')}{' '}
              RP
            </b>
          </div>
          <div>
            <span>Rules</span>
            <b>Birthright 1.5</b>
          </div>
        </div>
      }
    >
      <div className="maintenance-table-wrap">
        {section === 'taxation' ? (
          <>
            <table className="maintenance-table taxation-table">
              <thead>
                <tr>
                  <th>Province / holding</th>
                  <th>Income</th>
                  <th>{collected ? 'Collected' : 'Projected'}</th>
                </tr>
              </thead>
              <tbody>
                {lines
                  .filter((l) => l.direction === 'income')
                  .map((l) => {
                    const provinceId =
                      l.assetIds.find((id) => state.provinces.some((p) => p.id === id)) ??
                      state.holdings.find((h) => l.assetIds.includes(h.id))?.provinceId;
                    return (
                      <tr key={l.key} className={provinceId === selected ? 'selected' : ''}>
                        <th>
                          {provinceId ? (
                            <button
                              className="maintenance-row-link"
                              onClick={() => onSelect(provinceId)}
                            >
                              {provinceName(provinceId)}
                            </button>
                          ) : (
                            l.assetIds.map((id) => assetName15(state, scenario, id)).join(', ')
                          )}
                        </th>
                        <td>{streamName15(l.stream)}</td>
                        <td>{l.amount === null ? 'Unresolved' : formatGold(l.amount)}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
            <p className="maintenance-note">
              Birthright 1.5 tax modifiers use the paid, once-per-season Tax Decree domain action.
              Law Seizure also uses its existing action. Maintenance collects their recorded
              entitlements.
            </p>
          </>
        ) : section === 'occupation' ? (
          <>
            <table className="maintenance-table">
              <thead>
                <tr>
                  <th>Province</th>
                  <th>Sovereign</th>
                  <th>Military control</th>
                  <th>Support</th>
                </tr>
              </thead>
              <tbody>
                {state.provinces
                  .filter((p) => p.owner === realmId || p.occupiedBy === realmId)
                  .map((p) => (
                    <tr key={p.id} className={p.id === selected ? 'selected' : ''}>
                      <th>
                        <button className="maintenance-row-link" onClick={() => onSelect(p.id)}>
                          {provinceName(p.id)}
                        </button>
                      </th>
                      <td>{realmName(p.owner)}</td>
                      <td>{p.occupiedBy ? realmName(p.occupiedBy) : 'Sovereign control'}</td>
                      <td>
                        {lines
                          .filter((l) => l.stream === 'occupation' && l.assetIds.includes(p.id))
                          .map((l) => (l.amount === null ? 'Unresolved' : formatGold(l.amount)))
                          .join(', ') || '—'}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            <p className="maintenance-note">
              Allocate occupation support under Maintenance. Sovereignty and military control remain
              separate; staged pillage is unavailable.
            </p>
          </>
        ) : (
          <Maintenance15Panel
            key={`${m.id}:${realmId}:${section}:${m.stage}:${m.plans.length}`}
            state={state}
            scenario={scenario}
            realmId={realmId}
            issue={issue}
            busy={busy}
            section={section === 'payroll' ? 'payroll' : 'overview'}
            manualTransitions
          />
        )}
      </div>
    </MaintenanceScreenLayout>
  );
}

export function Maintenance15Panel({
  state,
  scenario,
  issue,
  busy,
  section = 'overview',
  realmId = state.playerRealm,
  manualTransitions = false,
}: {
  state: State;
  scenario: Scenario;
  issue: (c: PlayerCommand15) => Promise<boolean>;
  busy: boolean;
  section?: 'overview' | 'payroll';
  realmId?: string;
  manualTransitions?: boolean;
}) {
  const m = maintenanceBoundary15(state);
  const [error, setError] = useState('');
  if (!m)
    return (
      <>
        <p>
          Seasonal payments become available after the third action round. Review projected expenses
          in Treasury.
        </p>
        {section === 'payroll' && (
          <>
            <h3>Companies on the payroll</h3>
            {state.armies
              .filter((a) => a.realmId === realmId)
              .flatMap((a) =>
                a.units.map((u) => <p key={u.id}>{assetName15(state, scenario, u.id)}</p>),
              )}
          </>
        )}
      </>
    );

  const closing = m.closing.find((c) => c.realmId === realmId);
  return (
    <div className="br15-maintenance">
      <h3>
        {season(m.season)} · {streamName15(m.stage)}
      </h3>
      {error && <p role="alert">{error}</p>}
      {m.stage === 'funding' ? (
        <FundingEditor
          key={`${m.id}:${realmId}`}
          state={state}
          scenario={scenario}
          busy={busy}
          issue={issue}
          onError={setError}
          section={section}
          realmId={realmId}
          manualTransitions={manualTransitions}
        />
      ) : (
        !manualTransitions &&
        m.stage !== 'closed' && (
          <button disabled={busy} onClick={() => void issue({ type: 'ContinueMaintenance15' })}>
            Continue settlement
          </button>
        )
      )}
      {closing && (
        <p role="status">
          Closing balance: {formatGold(closing.gold)} · {closing.rp.toString()} RP. The next action
          round is ready.
        </p>
      )}
      <h4>{section === 'payroll' ? 'Army payroll' : 'Seasonal income and obligations'}</h4>
      <table className={manualTransitions ? 'maintenance-table' : undefined}>
        <thead>
          <tr>
            <th>Asset / stream</th>
            <th>Gross</th>
            <th>Prior payment / waiver</th>
          </tr>
        </thead>
        <tbody>
          {m.snapshot.lines
            .filter(
              (l) => l.realmId === realmId && (section !== 'payroll' || l.stream === 'military'),
            )
            .map((l) => (
              <tr key={l.key}>
                <td>
                  {l.direction === 'income' ? '+' : '−'} {streamName15(l.stream)}
                  <small>
                    {l.assetIds.map((id) => assetName15(state, scenario, id)).join(', ')}
                  </small>
                </td>
                <td>{l.amount === null ? 'Unresolved' : formatGold(l.amount)}</td>
                <td>
                  {formatGold(l.paid)} / {formatGold(l.waiver)}
                  <small>{l.status === 'priced' ? '' : 'Requires review'}</small>
                </td>
              </tr>
            ))}
        </tbody>
      </table>
      <p>
        Seasonal Regency collection:{' '}
        {m.snapshot.rp.find((q) => q.realmId === realmId)?.collectibleRP?.toString() ?? 'Unknown'}{' '}
        RP. Payments already made are credited.
        {!!m.snapshot.rp.find((q) => q.realmId === realmId)?.itemBloodlineBonus && <> Effective relic bloodline bonus: +{m.snapshot.rp.find((q) => q.realmId === realmId)!.itemBloodlineBonus!.toString()} to this collection cap; personal bloodline and stored RP remain separate.</>}
      </p>
      {m.administrate
        .filter((a) => a.realmId === realmId)
        .map((a) => (
          <p key={a.realmId}>
            Administrate:{' '}
            {a.die === null
              ? a.reason
              : `d20 ${a.die} + ${a.modifier}; saving ${formatGold(a.saving)}`}
          </p>
        ))}
      <h4>Unpaid obligations and consequences</h4>
      {m.defaults
        .filter((d) => d.realmId === realmId)
        .map((d) => (
          <p key={d.key}>
            {consequenceName15(d.kind)}: {formatGold(d.amount)}
            {d.rp === undefined ? '' : ` / ${d.rp} RP`}
          </p>
        ))}
      {!m.defaults.some((d) => d.realmId === realmId) && <p>No defaults recorded.</p>}
      {!!m.snapshot.diagnostics.length && (
        <p>
          Some seasonal obligations have incomplete information. Review unresolved entries above
          before allocating funds.
        </p>
      )}
    </div>
  );
}
function FundingEditor({
  state,
  scenario,
  busy,
  issue,
  onError,
  section,
  realmId,
  manualTransitions,
}: {
  state: State;
  scenario: Scenario;
  busy: boolean;
  issue: (c: PlayerCommand15) => Promise<boolean>;
  onError: (s: string) => void;
  section: 'overview' | 'payroll';
  realmId: string;
  manualTransitions: boolean;
}) {
  // One pure view per accepted state, never a second settlement or forecast.
  const [view] = useState(() => maintenanceFunding15(state, scenario));
  const decision = view.decisions.find((d) => d.realmId === realmId)!;
  const [plan, setPlan] = useState<MaintenancePlan15>(() =>
    state.playerManagement15?.fundingDraft?.boundaryId === view.boundaryId &&
    state.playerManagement15.fundingDraft.plan.authorization.realmId === realmId
      ? structuredClone(state.playerManagement15.fundingDraft.plan)
      : decision.mode === 'expert'
        ? emptyExpertPlan15(decision.recommendation)
        : { ...structuredClone(decision.recommendation), acceptDefaults: false },
  );
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [invalid, setInvalid] = useState<string[]>([]);
  const defaults = maintenancePlanDefaults15(state, scenario, plan);
  let payrollError = '',
    payrollCost: ReturnType<typeof regencyPayrollQuote15> | null = null;
  try {
    payrollCost = regencyPayrollQuote15(
      state,
      scenario,
      {
        realmId: realmId,
        turn: state.turn,
        lines: view.lines.filter((l) => l.realmId === realmId),
      },
      plan.payroll,
    );
  } catch (e) {
    payrollError = String((e as Error).message);
  }
  const allocatedGold = goldUnits(
    plan.funding.reduce((n, f) => n + f.amount, 0n) + (payrollCost?.selected.goldCost ?? 0n),
  );
  const growthPrice =
    (state.regency15!.state.bloodlines.find((b) => b.characterId === plan.authorization.characterId)
      ?.currentScore ?? 0n) + 1n;
  const lines = view.lines.filter((l) => l.realmId === realmId && l.direction === 'expense');
  const changeAmount = (
    key: string,
    text: string,
    apply: (value: ReturnType<typeof goldUnits>) => void,
  ) => {
    setDrafts((d) => ({ ...d, [key]: text }));
    try {
      apply(parseGoldInput15(text));
      setInvalid((a) => a.filter((k) => k !== key));
      onError('');
    } catch (e) {
      setInvalid((a) => [...a.filter((k) => k !== key), key]);
      onError(String((e as Error).message));
    }
  };
  const fund = (key: string, amount: ReturnType<typeof goldUnits>) =>
    setPlan((p) => ({
      ...p,
      funding: [...p.funding.filter((f) => f.key !== key), ...(amount ? [{ key, amount }] : [])],
    }));
  if (decision.accepted)
    return (
      <div>
        <p>Your seasonal budget is confirmed. Continue to settle payments.</p>
        {!manualTransitions && (
          <button disabled={busy} onClick={() => void issue({ type: 'ContinueMaintenance15' })}>
            Settle accepted allocations
          </button>
        )}
      </div>
    );
  if (decision.mode === 'basic')
    return (
      <div>
        <p>
          Basic automatically accepts its recorded affordable policy, including explicit defaults.
          No sacrifice or subsidy is added.
        </p>
        {!manualTransitions && (
          <button disabled={busy} onClick={() => void issue({ type: 'ContinueMaintenance15' })}>
            Settle Basic policy
          </button>
        )}
      </div>
    );
  return (
    <fieldset disabled={busy}>
      <legend>
        {decision.mode === 'expert'
          ? 'Expert · explicit allocations'
          : 'Advanced · review recommendation'}
      </legend>
      <p>
        Available: {formatGold(decision.resources.goldAvailable)} ·{' '}
        {decision.resources.availableForNewObligations.toString()} RP.
      </p>
      <button
        onClick={() => {
          setPlan({ ...structuredClone(decision.recommendation), acceptDefaults: false });
          setDrafts({});
          setInvalid([]);
        }}
      >
        Load affordable recommendation
      </button>
      <button
        onClick={() => {
          setPlan(emptyExpertPlan15(decision.recommendation));
          setDrafts({});
          setInvalid([]);
        }}
      >
        Clear allocations
      </button>
      <button
        disabled={!!invalid.length}
        onClick={() => void issue({ type: 'FundingDraft15', plan })}
      >
        Save budget draft
      </button>
      <p>
        Save your budget draft before saving the campaign to retain these edits. Funds are spent
        when you confirm the plan.
      </p>
      <p>
        Pay a full military obligation or leave it unpaid. Regular units may use RP: 5 RP per GB,
        rounded once for the aggregate. Unpaid regulars are lost; mercenaries defect or desert.
        Unsupported forts lose one level, occupation ends, and Court/palace support falls.
      </p>
      {section === 'payroll' && (
        <p>
          Payroll is part of the complete seasonal budget. Confirmation includes all allocations and
          the consequences listed below. Open Maintenance to edit Court, palace and other expenses.
        </p>
      )}
      {lines
        .filter((l) => section !== 'payroll' || l.stream === 'military')
        .map((l) => {
          const unitId = l.assetIds[0]!;
          const payroll = plan.payroll.find((p) => p.unitId === unitId);
          const allocation = plan.funding.find((f) => f.key === l.key)?.amount ?? goldUnits(0n);
          const recorded = state.regency15!.state.receipts.some(
            (r) =>
              r.kind === 'payroll' &&
              r.realmId === realmId &&
              (r.coverageSeason ?? r.seasonIndex) === state.turn,
          );
          const payrollInput = l.stream === 'military' && !recorded;
          const updatePayroll = (field: 'gold' | 'rpGold', amount: ReturnType<typeof goldUnits>) =>
            setPlan((p) => {
              const prior = p.payroll.find((a) => a.unitId === unitId) ?? {
                unitId,
                gold: goldUnits(0n),
                rpGold: goldUnits(0n),
              };
              const next = { ...prior, [field]: amount };
              return {
                ...p,
                payroll: [
                  ...p.payroll.filter((a) => a.unitId !== unitId),
                  ...(next.gold || next.rpGold ? [next] : []),
                ],
              };
            });
          return (
            <div className="br15-funding-line" key={l.key}>
              <strong>
                {streamName15(l.stream)} ·{' '}
                {l.assetIds.map((id) => assetName15(state, scenario, id)).join(', ')}
              </strong>
              <small>
                Gross {l.amount === null ? 'unknown' : formatGold(l.amount)}; already paid{' '}
                {formatGold(l.paid)}, waived {formatGold(l.waiver)}, reduction{' '}
                {formatGold(l.reduction)}
              </small>
              {l.stream === 'contract-transfer' || l.status !== 'priced' ? (
                <p>
                  {l.stream === 'contract-transfer'
                    ? 'Settled under the recorded trade contract.'
                    : 'Cost requires review; automatic allocation is unavailable.'}
                </p>
              ) : payrollInput ? (
                <div className="br15-pair">
                  {(['gold', 'rpGold'] as const).map((field) => (
                    <label key={field}>
                      {field === 'gold' ? 'Cash GB' : 'RP-funded GB'}
                      <input
                        value={
                          drafts[`${l.key}-${field}`] ??
                          formatGold(payroll?.[field] ?? goldUnits(0n)).replace(' GB', '')
                        }
                        onChange={(e) =>
                          changeAmount(`${l.key}-${field}`, e.target.value, (v) =>
                            updatePayroll(field, v),
                          )
                        }
                      />
                    </label>
                  ))}
                </div>
              ) : (
                <label>
                  Allocate GB
                  <input
                    value={drafts[l.key] ?? formatGold(allocation).replace(' GB', '')}
                    onChange={(e) => changeAmount(l.key, e.target.value, (v) => fund(l.key, v))}
                  />
                </label>
              )}
            </div>
          );
        })}
      {section === 'overview' && (
        <>
          <label>
            Supported Court level
            <input
              type="number"
              min="0"
              value={plan.courtLevel}
              onChange={(e) => {
                const level = Number(e.target.value);
                if (!Number.isSafeInteger(level) || level < 0) return;
                const line = lines.find((l) => l.stream === 'court')!;
                const amount = goldUnits(
                  goldFromGB(BigInt(level)) > line.paid
                    ? goldFromGB(BigInt(level)) - line.paid
                    : 0n,
                );
                setPlan((p) => ({
                  ...p,
                  courtLevel: level,
                  funding: [
                    ...p.funding.filter((f) => f.key !== line.key),
                    ...(amount ? [{ key: line.key, amount }] : []),
                  ],
                }));
                setDrafts((d) => ({ ...d, [line.key]: formatGold(amount).replace(' GB', '') }));
              }}
            />
          </label>
          {plan.palaceLevels.map((a) => (
            <label key={a.id}>
              Supported palace · {assetName15(state, scenario, a.id)}
              <input
                type="number"
                min="0"
                value={a.level}
                onChange={(e) => {
                  const level = Number(e.target.value);
                  if (!Number.isSafeInteger(level) || level < 0) return;
                  const line = lines.find(
                    (l) => l.stream === 'infrastructure' && l.assetIds.includes(a.id),
                  )!;
                  const cost = palaceUpkeep15(level) - line.paid - line.reduction,
                    amount = goldUnits(cost > 0n ? cost : 0n);
                  setPlan((p) => ({
                    ...p,
                    palaceLevels: p.palaceLevels.map((x) => (x.id === a.id ? { ...x, level } : x)),
                    funding: [
                      ...p.funding.filter((f) => f.key !== line.key),
                      ...(amount ? [{ key: line.key, amount }] : []),
                    ],
                  }));
                  setDrafts((d) => ({ ...d, [line.key]: formatGold(amount).replace(' GB', '') }));
                }}
              />
            </label>
          ))}
          <p>Support levels determine Court and palace payments.</p>
        </>
      )}
      <p>
        Allocate {formatGold(allocatedGold)} in cash and{' '}
        {payrollCost?.selected.rpCost.toString() ?? '?'} RP for payroll
        {plan.growth ? `, plus ${growthPrice} RP for eligible bloodline growth` : ''}.
      </p>
      {payrollError && <p role="alert">{payrollError}</p>}
      <label>
        <input
          type="checkbox"
          checked={plan.growth}
          onChange={(e) => setPlan((p) => ({ ...p, growth: e.target.checked }))}
        />
        Request eligible +1 bloodline growth · {growthPrice.toString()} RP; two qualifying
        boundaries required
      </label>
      <div role="status">
        <h4>Consequences of these allocations</h4>
        {defaults.length ? (
          defaults.map((d) => (
            <p key={d.key}>
              {consequenceName15(d.consequence)} ·{' '}
              {d.assetIds.map((id) => assetName15(state, scenario, id)).join(', ')} · unpaid{' '}
              {formatGold(d.amount)}
            </p>
          ))
        ) : (
          <p>These allocations fund all obligations.</p>
        )}
      </div>
      <label>
        <input
          type="checkbox"
          checked={plan.acceptDefaults}
          onChange={(e) => setPlan((p) => ({ ...p, acceptDefaults: e.target.checked }))}
        />
        I confirm these allocations and accept their listed unpaid/default consequences.
      </label>
      <button
        disabled={!plan.acceptDefaults || !!invalid.length || !!payrollError}
        onClick={() =>
          void issue({ type: 'Court15', request: { kind: 'maintenance-decide', plan } })
        }
      >
        Confirm funding plan
      </button>
    </fieldset>
  );
}
