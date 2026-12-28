import { useContext, useState } from 'react';
import { HDControls15 } from './StrategicArt';
import type { CSSProperties, ReactNode } from 'react';
import {
  COURTS,
  economicForecast,
  provinceDomainPower,
  provinceController,
  provinceIncomeForecast,
  rulingRegent,
  sourcePotential,
  bloodlineStrength,
  validateCommand,
  type Campaign,
  type Command,
  type Scenario,
} from '../../../packages/core';
import { assetUrl, type OriginalAssets } from './original-assets';
import { CharacterPortrait } from './CharacterPortrait';
import { errors, signed } from '../../../packages/ui/strings';
import { DiplomacyShield15 } from './DiplomacyShield15';
import { Modal } from './Modal';

export type MaintenanceSection = 'taxation' | 'occupation' | 'payroll' | 'maintenance';
const sections: { id: MaintenanceSection; label: string; icon: number }[] = [
  { id: 'taxation', label: 'Taxation', icon: 0 },
  { id: 'occupation', label: 'Occupation', icon: 1 },
  { id: 'payroll', label: 'Payroll', icon: 2 },
  { id: 'maintenance', label: 'Maintenance', icon: 3 },
];
const taxRates = [
  { id: 'light', label: 'Light' },
  { id: 'moderate', label: 'Moderate' },
  { id: 'severe', label: 'Severe' },
] as const;
function gold(value: number) {
  return `${value.toFixed(1).replace(/\.0$/, '')} GB`;
}
function expenditure(amount: number, currency: 'GB' | 'RP' = 'GB') {
  return (amount > 0 ? '−' : '') + (currency === 'GB' ? gold(amount) : amount + ' RP');
}

export function MaintenanceScreenLayout({
  pack,
  identity,
  budget,
  regencyForecast,
  portrait,
  turn,
  treasury,
  regency,
  summary,
  children,
  section,
  onSection,
  collected,
  blocked = false,
  blockedReason,
  onCouncil,
  onTransition,
}: {
  pack: OriginalAssets;
  identity?: ReactNode;
  budget?: ReactNode;
  regencyForecast?: ReactNode;
  portrait: ReactNode;
  turn: number;
  treasury: string;
  regency: string;
  summary: ReactNode;
  children: ReactNode;
  section: MaintenanceSection;
  onSection: (section: MaintenanceSection) => void;
  collected: boolean;
  blocked?: boolean;
  blockedReason?: string;
  onCouncil: () => void;
  onTransition: () => void;
}) {
  const parchment = assetUrl(pack, 'UI/DTURN_BK.PCX');
  // The crossed-out sheet denotes unavailable controls, not unselected sections.
  const controls = assetUrl(pack, 'UI/DTURN_IC.PCX');
  // DTURN_IC and DTRN2_IC have 48×46 cells and padding below row two.
  // At 40px wide, stop each face before the next row. DDACT_IC is a single strip.
  const pitch = useContext(HDControls15) ? Math.floor(40 * 46 / 48) : 40;
  const controlIcon = (index: number, sheet = controls): CSSProperties => ({
    height: pitch,
    backgroundImage: `url("${sheet}")`,
    backgroundSize: '120px 80px',
    backgroundPosition: `-${(index % 3) * 40}px -${Math.floor(index / 3) * pitch}px`,
  });
  const transitionIcons = collected
    ? assetUrl(pack, 'UI/DDACT_IC.PCX')
    : blocked
      ? assetUrl(pack, 'UI/DTRN2_IC.PCX')
      : controls;
  return (
    <section
      className="maintenance-panel"
      aria-label="Realm Maintenance"
      style={
        {
          '--maintenance-parchment': parchment ? `url("${parchment}")` : 'none',
        } as CSSProperties
      }
    >
      <header className="maintenance-heading">
        {portrait}
        {identity ?? (
          <div>
            <span className="maintenance-kicker">Realm Management · Domain Turn {turn}</span>
            <h1>Maintenance</h1>
          </div>
        )}
        <div className="maintenance-balances">
          <span>
            Treasury <b>{treasury}</b>
          </span>
          <span>
            Regency <b>{regency} RP</b>
          </span>
          {regencyForecast}
        </div>
      </header>

      {summary}
      <div className="maintenance-content" key={identity ? section : undefined}>
        {children}
      </div>
      <nav className="maintenance-controls" aria-label="Realm management controls">
        {sections.map((item) => {
          const active = section === item.id;
          return (
            <button key={item.id} aria-pressed={active} onClick={() => onSection(item.id)}>
              <span
                className="maintenance-control-icon"
                aria-hidden="true"
                style={controlIcon(item.icon)}
              />
              {item.label}
            </button>
          );
        })}
        <button className="maintenance-report-control" onClick={onCouncil}>
          <span
            className="maintenance-control-icon"
            aria-hidden="true"
            style={controlIcon(4)}
          />
          Reports
        </button>
        <button
          className="maintenance-transition-control"
          disabled={blocked}
          title={blockedReason}
          onKeyDown={(event) => {
            if (identity && event.repeat && (event.key === 'Enter' || event.key === ' '))
              event.preventDefault();
          }}
          onClick={(event) => {
            // Collect Taxes and Select Actions occupy the same space. Do not spend
            // a second click of the collection gesture on settling the expenses.
            if (!identity || event.detail < 2) onTransition();
          }}
        >
          <span
            className="maintenance-control-icon"
            aria-hidden="true"
            style={collected ? {
              backgroundImage: `url("${transitionIcons}")`,
              backgroundSize: '80px 40px',
              backgroundPosition: blocked ? '-40px 0' : '0 0',
            } : controlIcon(5, transitionIcons)}
          />
          {collected ? 'Select Actions' : 'Collect Taxes'}
        </button>
      </nav>
      {budget}
    </section>
  );
}

export function MaintenanceScreen({
  pack,
  state,
  scenario,
  selected,
  onSelect,
  onCouncil,
  issue,
}: {
  pack: OriginalAssets;
  state: Campaign;
  scenario: Scenario;
  selected: string;
  onSelect: (id: string) => void;
  onCouncil: () => void;
  issue: (command: Command) => void;
}) {
  const [section, setSection] = useState<MaintenanceSection>('maintenance');
  const [review, setReview] = useState<Campaign>();
  const realm = state.realms.find((item) => item.id === state.playerRealm)!;
  const definition = scenario.realms.find((item) => item.id === realm.id)!;
  const regent = rulingRegent(scenario, realm.id, state);
  const shield = (id: string) => {
    const index = scenario.realms.find((r) => r.id === id)?.original?.index;
    return typeof index === 'number' ? <DiplomacyShield15 pack={pack} index={index} /> : null;
  };
  const flow = state.seasonFlow;
  const collected = flow?.maintenance?.stage === 'collected';
  const actual = flow?.maintenance?.actualIncome?.find(
    (report) => report.realmId === state.playerRealm,
  );
  const forecast = economicForecast(state, scenario, state.playerRealm);
  const playerHoldings = state.holdings.filter(
    (holding) => holding.realmId === state.playerRealm && !holding.destroyed,
  );
  const provinces = state.provinces.filter(
    (province) =>
      provinceController(province) === state.playerRealm ||
      playerHoldings.some((h) => h.provinceId === province.id),
  );
  const taxProvinces = state.provinces.filter(
    (province) =>
      provinceController(province) === state.playerRealm ||
      playerHoldings.some(
        (holding) =>
          holding.provinceId === province.id &&
          holding.type !== 'source' &&
          holding.level > 0 &&
          !holding.contested,
      ),
  );
  const units = state.armies
    .filter((army) => army.realmId === state.playerRealm)
    .flatMap((army) =>
      army.units.map((unit) => ({
        ...unit,
        armyId: army.id,
        provinceId: army.provinceId,
        upkeep: scenario.units.find((definition) => definition.id === unit.type)?.upkeep ?? 0,
        name: scenario.units.find((definition) => definition.id === unit.type)?.name ?? unit.type,
      })),
    );
  const forts = state.fortifications?.filter(
    (fort) => fort.realmId === state.playerRealm && fort.level > 0,
  );
  const transition: Command = { type: collected ? 'SelectActions' : 'CollectTaxes' };
  const blocker = validateCommand(state, scenario, state.playerRealm, transition);
  const blockedReason = blocker && (blocker.detail ?? errors[blocker.code]);
  const receipts = actual ?? forecast;
  const totalIncome =
    receipts.taxes +
    receipts.holdings +
    receipts.trade +
    (receipts.lawClaims ?? 0) +
    (receipts.tributeIn ?? 0) -
    (receipts.tributeOut ?? 0);
  const balance = collected
    ? realm.treasury - forecast.maintenance - forecast.military
    : realm.treasury + forecast.net;
  const unsupported = forts?.filter((f) => f.supported === false).length ?? 0;
  const unpaid = units.filter((u) => u.upkeep > 0 && u.payroll === 'unpaid').length;
  const shortfall = balance < 0 || (forecast.regencyUpkeep ?? 0) > realm.regency;
  const reviewCosts = collected && (unsupported > 0 || unpaid > 0 || shortfall);
  const occupied = state.provinces.filter(
    (province) => province.occupiedBy || province.owner === state.playerRealm,
  );
  const set = (command: Command) => issue(command);
  const heldLevel = (provinceId: string, type: string) =>
    playerHoldings
      .filter((holding) => holding.provinceId === provinceId && holding.type === type)
      .reduce((sum, holding) => sum + holding.level, 0);
  const claimed = (provinceId: string) =>
    state.provinceLawClaims?.find(
      (claim) => claim.provinceId === provinceId && claim.realmId === state.playerRealm,
    )?.enabled ??
    realm.lawClaims ??
    false;

  return (
    <MaintenanceScreenLayout
      pack={pack}
      identity={
        <div className="legacy-maintenance-identity">
          <h1>
            {shield(realm.id)}
            {definition.name}
          </h1>
          <strong>{regent?.name}</strong>
          <span>
            Domain Turn {state.turn} · Bloodline {bloodlineStrength(state, scenario, realm.id)}
          </span>
        </div>
      }
      regencyForecast={
        <span>
          Projected RP <b>+{forecast.regency} RP</b>
        </span>
      }
      portrait={<CharacterPortrait pack={pack} state={state} character={regent} />}
      turn={state.turn}
      treasury={gold(realm.treasury)}
      regency={String(realm.regency)}
      section={section}
      onSection={setSection}
      collected={collected}
      blocked={!!blocker}
      blockedReason={blockedReason ?? undefined}
      onCouncil={onCouncil}
      onTransition={() => (reviewCosts ? setReview(state) : set(transition))}
      budget={
        <dl aria-live="polite" className="legacy-season-ledger">
          <dt>{actual ? 'Actual income' : 'Projected income'}</dt>
          <dd>{signed(totalIncome)} GB</dd>
          <dt>Army payroll</dt>
          <dd>
            {expenditure(forecast.military)} · {expenditure(forecast.regencyUpkeep ?? 0, 'RP')}
          </dd>
          <dt>Castle support</dt>
          <dd>{expenditure(forecast.forts ?? 0)}</dd>
          <dt>Occupation</dt>
          <dd>{expenditure(forecast.occupation ?? 0)}</dd>
          <dt>Domain upkeep</dt>
          <dd>{expenditure(forecast.administration ?? 0)}</dd>
          <dt>Court and salaries</dt>
          <dd>{expenditure((forecast.court ?? 0) + (forecast.lieutenantSalaries ?? 0))}</dd>
          <dt>Projected balance</dt>
          <dd>{gold(balance)}</dd>
        </dl>
      }
      summary={
        <div className="maintenance-summary" aria-live="polite">
          <h2>{sections.find((s) => s.id === section)?.label}</h2>
          <div className="legacy-stage-note">
            {blockedReason ??
              (collected
                ? 'Taxes collected. Court, castle support and payroll remain open until you select actions.'
                : 'Review rates and law claims before collecting taxes. Collection locks both decisions.')}
            {shortfall && ' Check the shortfall before settling.'}
            {unsupported > 0 && ' Unsupported castles lose a level (' + unsupported + ').'}
            {unpaid > 0 && ' Unpaid units leave your army (' + unpaid + ').'}
          </div>
        </div>
      }
    >
      {reviewCosts && review === state && (
        <Modal
          title="Review expenses"
          className="legacy-season"
          onClose={() => setReview(undefined)}
        >
          <h3>{definition.name} · Settle the accounts?</h3>
          <p>
            Available · {gold(realm.treasury)} · {realm.regency} RP
          </p>
          <p>
            Planned spending · {gold(forecast.maintenance + forecast.military)} ·{' '}
            {forecast.regencyUpkeep ?? 0} RP
          </p>
          {shortfall && (
            <p>
              The plan exceeds your reserves. The court may shrink, unsupported castles lose a level
              and unpaid units leave your army.
            </p>
          )}
          {unsupported > 0 && (
            <p>Castles losing one level through withheld support · {unsupported}</p>
          )}
          {unpaid > 0 && (
            <p>Units leaving through withheld pay · {unpaid}. Mercenaries may mutiny.</p>
          )}
          <footer>
            <button onClick={() => setReview(undefined)}>Revise expenses</button>
            <button
              disabled={!!blocker}
              onClick={() => {
                setReview(undefined);
                set(transition);
              }}
            >
              Settle accounts
            </button>
          </footer>
        </Modal>
      )}
      {section === 'taxation' && (
        <div className="maintenance-table-wrap">
          <div className="maintenance-note">
            <strong>{actual ? 'Collected' : 'Forecast'}</strong> · Tax {gold(receipts.taxes)} ·
            Holdings {gold(receipts.holdings)} · Trade {gold(receipts.trade)} · Claims{' '}
            {signed(receipts.lawClaims ?? 0)} GB · Tribute{' '}
            {signed((receipts.tributeIn ?? 0) - (receipts.tributeOut ?? 0))} GB
          </div>
          <table className="maintenance-table taxation-table">
            <thead>
              <tr>
                <th>Province</th>
                <th>Rate</th>
                <th>Projected tax</th>
                <th>Projected holdings</th>
                <th>Law claim</th>
              </tr>
            </thead>
            <tbody>
              {taxProvinces.map((province) => {
                const income = provinceIncomeForecast(
                  state,
                  scenario,
                  state.playerRealm,
                  province.id,
                );
                const rateError = validateCommand(state, scenario, state.playerRealm, {
                  type: 'ChangeTaxPolicy',
                  provinceId: province.id,
                  tax: province.tax,
                });
                const claimError = validateCommand(state, scenario, state.playerRealm, {
                  type: 'SetProvinceLawClaim',
                  provinceId: province.id,
                  enabled: !claimed(province.id),
                });
                return (
                  <tr key={province.id} className={selected === province.id ? 'selected' : ''}>
                    <th>
                      <button
                        className="maintenance-row-link"
                        onClick={() => onSelect(province.id)}
                      >
                        {
                          scenario.provinces.find((definition) => definition.id === province.id)
                            ?.name
                        }
                      </button>
                    </th>
                    <td className="tax-rates">
                      {provinceController(province) !== state.playerRealm
                        ? 'Foreign control'
                        : province.contested
                          ? 'Contested'
                          : taxRates.map((rate) => (
                              <button
                                key={rate.id}
                                disabled={!!rateError}
                                aria-pressed={province.tax === rate.id}
                                title={
                                  rateError
                                    ? (rateError.detail ?? errors[rateError.code])
                                    : rate.label + ' taxation'
                                }
                                onClick={() =>
                                  set({
                                    type: 'ChangeTaxPolicy',
                                    provinceId: province.id,
                                    tax: rate.id,
                                  })
                                }
                              >
                                {rate.label}
                              </button>
                            ))}
                    </td>
                    <td>{gold(income.taxes)}</td>
                    <td>{gold(income.holdings)}</td>
                    <td>
                      {playerHoldings.some(
                        (holding) =>
                          holding.provinceId === province.id &&
                          holding.type === 'law' &&
                          holding.level > 0 &&
                          !holding.contested,
                      ) ? (
                        <label
                          className="maintenance-check"
                          title={
                            claimError
                              ? (claimError.detail ?? errors[claimError.code])
                              : 'Claim part of foreign income through your law holding.'
                          }
                        >
                          <input
                            type="checkbox"
                            checked={claimed(province.id)}
                            disabled={!!claimError}
                            onChange={(event) =>
                              set({
                                type: 'SetProvinceLawClaim',
                                provinceId: province.id,
                                enabled: event.target.checked,
                              })
                            }
                          />
                          Claim
                        </label>
                      ) : (
                        <span className="maintenance-muted">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!taxProvinces.length && (
                <tr>
                  <td colSpan={5}>No taxable provinces or holdings.</td>
                </tr>
              )}
            </tbody>
          </table>
          {collected && (
            <p className="maintenance-note">
              Rates and claims are locked. Province rows show estimates. The totals above are actual
              receipts.
            </p>
          )}
        </div>
      )}

      {section === 'occupation' && (
        <div className="maintenance-table-wrap">
          <table className="maintenance-table">
            <thead>
              <tr>
                <th>Province</th>
                <th>Sovereign</th>
                <th>Military control</th>
                <th>Occupation cost</th>
              </tr>
            </thead>
            <tbody>
              {occupied.map((province) => (
                <tr key={province.id} className={selected === province.id ? 'selected' : ''}>
                  <th>
                    <button className="maintenance-row-link" onClick={() => onSelect(province.id)}>
                      {scenario.provinces.find((definition) => definition.id === province.id)?.name}
                    </button>
                  </th>
                  <td>
                    {scenario.realms.find((definition) => definition.id === province.owner)?.name}
                  </td>
                  <td>
                    {province.occupiedBy
                      ? scenario.realms.find((definition) => definition.id === province.occupiedBy)
                          ?.name
                      : 'Sovereign control'}
                  </td>
                  <td>
                    {province.occupiedBy && province.occupiedBy !== province.owner ? '1 GB' : '—'}
                  </td>
                </tr>
              ))}
              {!occupied.length && (
                <tr>
                  <td colSpan={4}>No occupied or sovereign provinces to report.</td>
                </tr>
              )}
            </tbody>
          </table>
          <p className="maintenance-note">
            Your occupation costs total {gold(forecast.occupation ?? 0)}. Military control does not
            transfer the title. Pillage requires stationed troops during Domain Actions.
          </p>
        </div>
      )}

      {section === 'payroll' && (
        <div className="maintenance-table-wrap">
          <p className="maintenance-note">
            Auto pays gold first, then 5 RP per GB if gold runs short. Gold and Regency use only the
            chosen reserve. Unpaid units leave your army. Mercenaries may mutiny.
          </p>
          <table className="maintenance-table">
            <thead>
              <tr>
                <th>Unit</th>
                <th>Province</th>
                <th>Upkeep</th>
                <th>Auto</th>
                <th>Gold</th>
                <th>Regency</th>
                <th>Unpaid</th>
              </tr>
            </thead>
            <tbody>
              {units.map((unit) => (
                <tr key={unit.id}>
                  <th>{unit.name}</th>
                  <td>
                    {scenario.provinces.find((province) => province.id === unit.provinceId)?.name}
                  </td>
                  <td>
                    {gold(unit.upkeep)} / {unit.upkeep * 5} RP
                  </td>
                  {(['auto', 'gold', 'regency', 'unpaid'] as const).map((payroll) => (
                    <td key={payroll}>
                      <input
                        type="radio"
                        name={`payroll-${unit.id}`}
                        aria-label={`${unit.name}: ${payroll}`}
                        checked={(unit.payroll ?? 'auto') === payroll}
                        onChange={() => set({ type: 'SetUnitPayroll', unitId: unit.id, payroll })}
                      />
                    </td>
                  ))}
                </tr>
              ))}
              {!units.length && (
                <tr>
                  <td colSpan={7}>No military units are under this realm's command.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {section === 'maintenance' && (
        <div className="maintenance-table-wrap">
          <table className="maintenance-table province-maintenance-table">
            <thead>
              <tr>
                <th>Province</th>
                <th title="Province level / Source potential">
                  Level /<br />
                  Source
                </th>
                <th>Castle</th>
                <th>Law</th>
                <th>Temple</th>
                <th>Guild</th>
                <th>Source</th>
                <th>Power</th>
                <th>Tax</th>
              </tr>
            </thead>
            <tbody>
              {provinces.map((province) => (
                <tr key={province.id} className={selected === province.id ? 'selected' : ''}>
                  <th>
                    <button
                      className="maintenance-row-link"
                      onClick={() => onSelect(province.id)}
                      title={
                        'Sovereign · ' + scenario.realms.find((r) => r.id === province.owner)?.name
                      }
                    >
                      {shield(province.owner)}
                      {scenario.provinces.find((definition) => definition.id === province.id)?.name}
                    </button>
                  </th>
                  <td>
                    {province.level}/{sourcePotential(scenario, province.id, province.level)}
                  </td>
                  <td>{province.fort}</td>
                  <td>{heldLevel(province.id, 'law')}</td>
                  <td>{heldLevel(province.id, 'temple')}</td>
                  <td>{heldLevel(province.id, 'guild')}</td>
                  <td>{heldLevel(province.id, 'source')}</td>
                  <td>{provinceDomainPower(state, scenario, state.playerRealm, province.id)}</td>
                  <td>
                    {provinceController(province) === state.playerRealm ? province.tax : 'Foreign'}
                  </td>
                </tr>
              ))}
              {!provinces.length && (
                <tr>
                  <td colSpan={9}>No provinces or holdings are under your control.</td>
                </tr>
              )}
            </tbody>
          </table>
          <div className="maintenance-subsection">
            <div className="maintenance-subheading">
              <h2>Castle support</h2>
              <span>1 GB per castle · Unsupported castles lose one level.</span>
            </div>
            {forts?.length ? (
              <table className="maintenance-table">
                <thead>
                  <tr>
                    <th>Castle</th>
                    <th>Province</th>
                    <th>Level</th>
                    <th>Support</th>
                  </tr>
                </thead>
                <tbody>
                  {forts.map((fort) => (
                    <tr key={fort.id}>
                      <th>{fort.kind === 'castle' ? 'Castle' : 'Wizard tower'}</th>
                      <td>
                        {
                          scenario.provinces.find((province) => province.id === fort.provinceId)
                            ?.name
                        }
                      </td>
                      <td>{fort.level}</td>
                      <td>
                        <label className="maintenance-check">
                          <input
                            type="checkbox"
                            checked={fort.supported !== false}
                            onChange={(event) =>
                              set({
                                type: 'SetCastleSupport',
                                fortificationId: fort.id,
                                supported: event.target.checked,
                              })
                            }
                          />{' '}
                          Support
                        </label>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : !state.fortifications && provinces.some((province) => province.fort > 0) ? (
              <p className="maintenance-note">These castles receive automatic support.</p>
            ) : (
              <p className="maintenance-note">No individual fortifications require support.</p>
            )}
            <div className="maintenance-subheading">
              <h2>Court</h2>
              <span>{gold(COURTS[realm.court ?? 1]!.gold)} / season</span>
            </div>
            <div className="maintenance-court-controls">
              {COURTS.map((court, level) => (
                <button
                  key={court.name}
                  aria-pressed={(realm.court ?? 1) === level}
                  onClick={() => set({ type: 'SetCourt', level })}
                >
                  {court.name} · {gold(court.gold)}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </MaintenanceScreenLayout>
  );
}
