import { useState } from 'react';
import {
  commandCost,
  dmControls,
  investitureTerms,
  sourcePotential,
  unitsHere,
  validateCommand,
  type Command,
} from '../../../packages/core';
import { errors, loyaltyNames } from '../../../packages/ui/strings';
import { ProvinceFortifications } from './MapPanel';
import {
  LegacyPick,
  LegacyTabs,
  Quantity,
  domainName,
  provinceName,
  useDraft,
  type LegacyPanelProps,
} from './LegacyPanel';
import { panelName, provinceTargets, type Panel } from './legacy-orders';

const types = ['law', 'guild', 'temple', 'source'] as const;
type Kind = (typeof types)[number];
const title = (s: string) => s[0]!.toUpperCase() + s.slice(1);
type Props = LegacyPanelProps & { action: Panel; open: (id: Panel) => void };

export function LegacyProvince(props: Props) {
  const { state: s, scenario: sc, selected, action, select } = props;
  const list = provinceTargets(s, action)
    .map((p) => ({ id: p.id, name: provinceName(sc, p.id) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const current = list.some((p) => p.id === selected);
  const empty =
    action === 'invest'
      ? 'Occupy an enemy province and maintain its garrison through a season.'
      : action === 'contest'
        ? 'No rival holding in a province where you have influence.'
        : 'No eligible provinces.';
  const reason = list.length
    ? provinceName(sc, selected) +
      ' is outside your authority for this order. Choose another province.'
    : empty;
  return (
    <div className="legacy-panel legacy-province">
      <LegacyPick
        label="Province"
        aria={action === 'province' ? 'Inspect province' : 'Target province'}
        items={list}
        value={selected}
        onChange={select}
        empty={list.length ? provinceName(sc, selected) + ' · unavailable' : 'None available'}
      />
      {current ? (
        <ProvinceDetails key={selected} {...props} />
      ) : (
        <Unavailable onDraft={props.onDraft} reason={reason} />
      )}
    </div>
  );
}

function Unavailable({ onDraft, reason }: Pick<Props, 'onDraft'> & { reason: string }) {
  useDraft(onDraft, undefined, reason);
  return <p className="legacy-reason">{reason}</p>;
}

function ProvinceDetails({ state: s, scenario: sc, selected, action, open, onDraft }: Props) {
  const actor = s.playerRealm;
  const p = s.provinces.find((p) => p.id === selected)!;
  const def = sc.provinces.find((p) => p.id === selected)!;
  const realm = s.realms.find((r) => r.id === actor)!;
  const cap = sourcePotential(sc, selected, p.level);
  const holdings = s.holdings.filter((h) => h.provinceId === selected && !h.destroyed);
  const own = holdings.filter((h) => h.realmId === actor);
  const rivals = holdings.filter((h) => h.realmId !== actor);
  const [kind, setKind] = useState<Kind>(
    types.find((t) => !own.some((h) => h.type === t)) ?? 'law',
  );
  const [rival, setRival] = useState(rivals[0]?.id);
  const [chosen, setChosen] = useState<string[]>(p.owner !== actor && own[0] ? [own[0].id] : []);
  const [rp, setRP] = useState(0);
  const [gb, setGB] = useState(0);
  const [direction, setDirection] = useState<'raise' | 'lower'>(p.loyalty >= 3 ? 'lower' : 'raise');
  const [tax, setTax] = useState(p.tax);
  const holding = rivals.find((h) => h.id === rival);
  const castle = s.fortifications?.find(
    (f) => f.provinceId === selected && f.kind === 'castle' && f.realmId === actor,
  );
  const project = castle?.constructionTarget ?? castle?.level ?? 0;
  const installment = castle?.constructionPaidTurn === s.turn;
  const selectedHoldings = chosen.map((id) => s.holdings.find((h) => h.id === id)!);
  const name = def.name;
  const labels = selectedHoldings.map(
    (h) => title(h.type) + ' ' + h.level + ' in ' + provinceName(sc, h.provinceId),
  );
  const provinceId = selected;
  function proposal(bid: number): Command | undefined {
    switch (action) {
      case 'rule':
        return chosen.length
          ? {
              type: 'RuleHoldings',
              holdings: chosen.map((holdingId) => ({ holdingId, regencyBid: bid })),
            }
          : { type: 'DevelopProvince', provinceId, regencyBid: bid };
      case 'create':
        return { type: 'CreateHolding', provinceId, holdingType: kind, regencyBid: bid };
      case 'contest':
        return holding && { type: 'ContestHolding', holdingId: holding.id, regencyBid: bid };
      case 'agitate':
        return {
          type: 'Agitate',
          targets: [{ provinceId, direction, regencyBid: bid, goldBid: gb }],
        };
      case 'fortify':
        return { type: 'Fortify', provinceId };
      case 'invest':
        return { type: 'InvestProvince', provinceId, regencyBid: bid };
      case 'tax':
        return { type: 'ChangeTaxPolicy', provinceId, tax };
      case 'pillage':
        return { type: 'PillageProvince', provinceId };
    }
  }
  const base = proposal(0);
  const per = action === 'rule' ? Math.max(1, chosen.length) : 1;
  const available = dmControls(s, actor)
    ? 10000 * per
    : realm.regency - (base ? commandCost(s, sc, base).regency : 0);
  const max = Math.min(action === 'invest' ? 9 : 10000, Math.max(0, Math.floor(available / per)));
  const bid = Math.min(rp, max);
  const desc =
    action === 'rule'
      ? chosen.length
        ? 'Rule ' + labels.join(', ')
        : 'Rule Province'
      : action === 'create'
        ? 'Create ' + title(kind) + ' holding'
        : action === 'contest' && holding
          ? 'Contest ' +
            domainName(sc, holding.realmId) +
            ' · ' +
            title(holding.type) +
            ' ' +
            holding.level
          : action === 'agitate'
            ? title(direction) + ' loyalty'
            : action === 'tax'
              ? title(tax) + ' taxation'
              : panelName(action);
  const commitment =
    action === 'fortify'
      ? '8 GB per level · ' +
        (installment ? 'paid this season' : '1d6 GB due now') +
        ', then 1d6 GB per season'
      : action === 'pillage'
        ? 'Province level, loyalty and holdings will suffer.'
        : action === 'tax'
          ? 'Applies to the next tax collection.'
          : undefined;
  useDraft(
    onDraft,
    proposal(bid),
    action === 'rule' && chosen.length ? desc : desc + ' · ' + name,
    commitment,
  );
  const status = (
    <div className="legacy-local">
      <b>
        {name} ·{' '}
        <span data-testid="province-level">
          {p.level} / {def.maxLevel}
        </span>{' '}
        · Source {cap}
      </b>
      <span>
        {domainName(sc, p.owner)}
        {p.occupiedBy && ' · Occupied by ' + domainName(sc, p.occupiedBy)}
        {p.contested && ' · Contested'}
      </span>
    </div>
  );
  const forts = (
    <div className="legacy-forts">
      <ProvinceFortifications state={s} scenario={sc} provinceId={selected} />
      {castle?.constructionTarget !== undefined && project > castle.level && (
        <span>Paid {castle.constructionSpent ?? 0}/8 GB toward the next level.</span>
      )}
    </div>
  );
  if (action === 'province') {
    const links: Panel[] = [
      'rule',
      'create',
      'contest',
      'agitate',
      'fortify',
      'invest',
      'pillage',
      'tax',
      'muster',
      'military',
      'trade',
      'ley',
    ];
    return (
      <>
        {status}
        <div className="legacy-links">
          {links
            .filter((id) => provinceTargets(s, id).some((t) => t.id === p.id))
            .map((id) => (
              <button key={id} onClick={() => open(id)}>
                {panelName(id)}
              </button>
            ))}
        </div>
        <p>
          {title(def.terrain)} · Loyalty {loyaltyNames[p.loyalty] ?? p.loyalty} · {title(p.tax)}{' '}
          taxes
        </p>
        {forts}
        {s.armies
          .filter((a) => a.provinceId === selected)
          .map((a) => (
            <p key={a.id}>
              <b>{domainName(sc, a.realmId)}</b> · {a.units.length}{' '}
              {a.units.length === 1 ? 'unit' : 'units'} ·{' '}
              {a.units.map((u) => sc.units.find((d) => d.id === u.type)?.name).join(', ')}
            </p>
          ))}
        <table className="legacy-table">
          <thead>
            <tr>
              <th>Holding</th>
              <th>Owner</th>
              <th>Level</th>
            </tr>
          </thead>
          <tbody>
            {holdings.map((h) => (
              <tr key={h.id}>
                <td>{title(h.type)}</td>
                <td>{domainName(sc, h.realmId)}</td>
                <td>
                  {h.level}
                  {h.contested && ' · Contested'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </>
    );
  }
  function toggle(id?: string) {
    setChosen(!id ? [] : chosen.includes(id) ? chosen.filter((t) => t !== id) : [...chosen, id]);
    setRP(0);
  }
  return (
    <>
      {status}
      {action === 'rule' && (
        <>
          <table className="legacy-rule legacy-table">
            <thead>
              <tr>
                <th>Province</th>
                {types.map((t) => (
                  <th key={t}>{title(t)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <button
                    aria-label="Rule Province"
                    aria-pressed={!chosen.length}
                    disabled={p.owner !== actor}
                    title={
                      p.owner !== actor
                        ? 'Only the sovereign can rule a province.'
                        : 'Rule Province'
                    }
                    onClick={() => toggle()}
                  >
                    {p.level}
                    {p.contested ? ' *' : ''}
                  </button>
                </td>
                {types.map((t) => {
                  const local = own.filter((h) => h.type === t);
                  return (
                    <td key={t}>
                      {!local.length
                        ? '—'
                        : local.map((h) => {
                            const problem = validateCommand(s, sc, actor, {
                              type: 'ImproveHolding',
                              holdingId: h.id,
                            });
                            return (
                              <button
                                key={h.id}
                                aria-label={'Rule ' + title(t) + ' ' + h.level}
                                aria-pressed={chosen.includes(h.id)}
                                title={
                                  problem
                                    ? (problem.detail ?? errors[problem.code])
                                    : 'Select ' + t + ' for Rule'
                                }
                                onClick={() => toggle(h.id)}
                              >
                                {h.level}
                                {h.contested ? ' *' : ''}
                              </button>
                            );
                          })}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td>Capacity</td>
                {types.map((t) => (
                  <td key={t}>
                    {holdings.filter((h) => h.type === t).reduce((n, h) => n + h.level, 0)} /{' '}
                    {t === 'source' ? cap : p.level}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
          <p>
            {chosen.length
              ? chosen.length + ' selected · One roll per holding, one action for the group.'
              : 'Choose Province or select holdings to rule together.'}{' '}
            {holdings.some((h) => h.contested) && '* Contested. Rule can restore control.'}
          </p>
          {!chosen.length && !p.contested && p.owner === actor && p.level < def.maxLevel && (
            <p>
              Province {p.level} → {p.level + 1} · Source {cap} →{' '}
              {sourcePotential(sc, p.id, p.level + 1)}
            </p>
          )}
          <AdditionalHoldings
            state={s}
            scenario={sc}
            selected={selected}
            chosen={chosen}
            toggle={toggle}
          />
        </>
      )}
      {action === 'create' && (
        <>
          <LegacyTabs
            tabs={types.map((t) => [t, title(t)])}
            value={kind}
            onChange={(v) => {
              setKind(v);
              setRP(0);
            }}
          />
          <p>
            Establish a level-zero {kind} holding. Existing levels{' '}
            {holdings.filter((h) => h.type === kind).reduce((n, h) => n + h.level, 0)} /{' '}
            {kind === 'source' ? cap : p.level}.
          </p>
        </>
      )}
      {action === 'contest' && (
        <>
          <LegacyPick
            label="Rival"
            items={rivals.map((h) => ({
              id: h.id,
              name:
                domainName(sc, h.realmId) +
                ' · ' +
                title(h.type) +
                ' ' +
                h.level +
                (h.contested ? ' · Contested' : ''),
            }))}
            value={rival ?? ''}
            onChange={(id) => {
              setRival(id);
              setRP(0);
            }}
          />
          <p>
            {holding?.contested || !holding?.level
              ? 'Success destroys this holding.'
              : 'Success suspends income and regency until restored.'}
          </p>
        </>
      )}
      {action === 'agitate' && (
        <>
          <p>
            Current loyalty · {loyaltyNames[p.loyalty] ?? p.loyalty} ({p.loyalty})
          </p>
          <LegacyTabs
            tabs={[
              ['raise', 'Raise loyalty'],
              ['lower', 'Lower loyalty'],
            ]}
            value={direction}
            onChange={setDirection}
          />
          <Quantity
            label="Extra GB"
            value={gb}
            onChange={setGB}
            max={
              dmControls(s, actor)
                ? 10000
                : Math.max(0, Math.min(10000, Math.floor(realm.treasury) - 1))
            }
          />
        </>
      )}
      {action === 'invest' && (
        <p>
          Garrison {unitsHere(s, p.id, actor)} / {investitureTerms(s, sc, p, actor, bid).garrison}{' '}
          units. Sovereignty changes on success. Independent holdings keep their owners.
        </p>
      )}
      {action === 'fortify' && (
        <>
          {forts}
          <p>
            Castle project · Level {project} → {project + 1} · Limit {p.level}
          </p>
        </>
      )}
      {action === 'pillage' && (
        <p>
          Garrison · {unitsHere(s, p.id, actor)} units. Pillage may be ordered once per season here.
        </p>
      )}
      {action === 'tax' && (
        <>
          <p>Current rate · {title(p.tax)}</p>
          <LegacyTabs
            tabs={[
              ['light', 'Light'],
              ['moderate', 'Moderate'],
              ['severe', 'Severe'],
            ]}
            value={tax}
            onChange={setTax}
          />
        </>
      )}
      {['rule', 'invest', 'agitate', 'create', 'contest'].includes(action) && (
        <div className="legacy-line">
          <Quantity
            label={per > 1 ? 'RP bid per holding' : 'RP bid'}
            aria="RP bid"
            value={bid}
            max={max}
            onChange={setRP}
          />
          <span>0–{max} RP · Each point lowers the roll by 1</span>
        </div>
      )}
    </>
  );
}

function AdditionalHoldings({
  state,
  scenario,
  selected,
  chosen,
  toggle,
}: Pick<Props, 'state' | 'scenario' | 'selected'> & {
  chosen: string[];
  toggle: (id: string) => void;
}) {
  const [filter, setFilter] = useState('');
  const holdings = state.holdings.filter(
    (h) => h.realmId === state.playerRealm && h.provinceId !== selected && !h.destroyed,
  );
  if (!holdings.length) return null;
  return (
    <section className="legacy-batch">
      <div className="legacy-line">
        <b>Other holdings</b>
        {holdings.length > 4 && (
          <input
            type="search"
            aria-label="Find other holdings"
            placeholder="Find province…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        )}
      </div>
      <div className="legacy-batch-list">
        {holdings.map((h) => {
          const name = provinceName(scenario, h.provinceId);
          if (!name.toLowerCase().includes(filter.toLowerCase())) return null;
          const problem = validateCommand(state, scenario, state.playerRealm, {
            type: 'ImproveHolding',
            holdingId: h.id,
          });
          return (
            <button
              key={h.id}
              type="button"
              className="legacy-choice"
              aria-pressed={chosen.includes(h.id)}
              title={problem ? (problem.detail ?? errors[problem.code]) : 'Add to this order'}
              onClick={() => toggle(h.id)}
            >
              <span>{name}</span>
              <b>
                {title(h.type)} {h.level}
                {h.contested ? ' *' : ''}
              </b>
            </button>
          );
        })}
      </div>
    </section>
  );
}
