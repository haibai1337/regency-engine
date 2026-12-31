import { useEffect, useState } from 'react';
import { contestDestroysHolding15 } from '../../../packages/core';
import type { Birthright15Campaign as State, Scenario, DevelopmentOrder15, DevelopmentQuote15 } from '../../../packages/core';
import { SierraChoiceList15 } from './SierraChoiceList15';
import { provinceName15, realmName15, assetName15, orderName15 } from './sierra-navigation15';
import type { contestChoices15, DevelopmentInput15 } from './sierra-development15';

const types = ['law', 'guild', 'temple', 'source'] as const;

/** Saved quote targets identify the action being answered, independently of map selection. */
export function DevelopmentOrderSummary15({ state, scenario, order, quote, currentTargetIndex }: {
  state: State; scenario: Scenario; order: DevelopmentOrder15; quote: DevelopmentQuote15; currentTargetIndex?: number;
}) {
  const target = quote.targets[currentTargetIndex ?? 0];
  if ((order.kind === 'contest' || order.kind === 'restore-holding') && target && quote.political) {
    const holding = state.holdings.find(h => h.id === order.targetHoldingId);
    const attacker = order.kind === 'contest' ? state.holdings.find(h => h.id === order.attackingHoldingId) : undefined;
    const name = (type: string) => type.charAt(0).toUpperCase() + type.slice(1);
    return <section aria-label="Pending action details">
      <h4>Target · {provinceName15(scenario, target.provinceId)} · {holding && realmName15(scenario, holding.realmId)}
        {' · '}{name(target.holdingType ?? 'holding')} {target.level}</h4>
        {order.kind === 'contest' ? <p>
          {attacker && <>{realmName15(scenario, attacker.realmId)} attacks with {name(attacker.type)} {target.intrinsicBonus}.</>}
        {' '}Success {contestDestroysHolding15(state, scenario, quote.political) ? 'destroys' : 'suppresses'} the holding.
      </p> : <p>Success restores the holding.</p>}
    </section>;
  }
  if (order.kind === 'seizure' && quote.political) return <section aria-label="Pending action details">
    <h4>Seizure in {provinceName15(scenario, quote.political.provinceId)}</h4>
    <p>Affected domains · {[...new Set(quote.political.victims.map(v => realmName15(scenario, v.realmId)))].join(', ')}</p>
  </section>;
  if (!['create-holding', 'rule-holding', 'realm-rule', 'rule-province'].includes(order.kind)) return null;
  return <section aria-label="Pending action details">
    <h4>{realmName15(scenario, quote.realmId)} · {orderName15(order.kind)}</h4>
    {quote.targets.map((target, index) => {
      if (currentTargetIndex !== undefined && index !== currentTargetIndex) return null;
      return <p key={index}>
        <strong>{provinceName15(scenario, target.provinceId)}</strong>
        {target.holdingType && <> · {target.holdingType[0]!.toUpperCase() + target.holdingType.slice(1)} holding</>}
        {' · '}{order.kind === 'create-holding' ? 'Create level 0' : `Level ${target.level} → ${target.level + 1}`}
        {currentTargetIndex !== undefined && quote.targets.length > 1 && <> · Target {index + 1} of {quote.targets.length}</>}
      </p>;
    })}
  </section>;
}

/** Independent reconstruction of PaintRule/CreateHolding/Contest's grid and linked lists. */
export function DevelopmentActionFields15({ state: s, scenario: sc, realmId, kind, onKind, draft: d, onChange, onSelect, contest }: {
  state: State; scenario: Scenario; realmId: string; kind: DevelopmentOrder15['kind'];
  contest?: ReturnType<typeof contestChoices15>;
  onKind: (kind: DevelopmentOrder15['kind']) => void; draft: DevelopmentInput15;
  onChange: (patch: Partial<DevelopmentInput15>) => void; onSelect: (id: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const province = s.provinces.find((p) => p.id === d.provinceId);
  const own = s.holdings.filter((h) => h.realmId === realmId && !h.destroyed);
  const relevant = s.provinces.filter(p => contest
    ? contest.some(c => c.holding.provinceId === p.id)
    : p.owner === realmId || own.some(h => h.provinceId === p.id));
  useEffect(()=>{
    const index = relevant.findIndex(p=>p.id===d.provinceId);
    if (index >= 0) { setSearch(''); setPage(Math.floor(index / 4)); }
  },[d.provinceId]);
  const creatable = types.filter(type => !own.some(h => h.provinceId === d.provinceId && h.type === type));
  useEffect(() => {
    if (kind === 'create-holding' && creatable[0] && !creatable.includes(d.holdingType))
      onChange({holdingType: creatable[0]});
  }, [s, kind, realmId, d.provinceId, d.holdingType]);
  const isRule = ['rule-province', 'rule-holding', 'realm-rule'].includes(kind);
  const selectProvince = (id: string) => { onSelect(id); onChange({ provinceId: id }); };
  if (isRule) {
    const rows = relevant.filter((p) => provinceName15(sc, p.id).toLocaleLowerCase().includes(search.toLocaleLowerCase()));
    const pages = Math.max(1, Math.ceil(rows.length / 4));
    const current = Math.min(page, pages - 1);
    const visible = rows.slice(current * 4, (current + 1) * 4);
    return <div>
      <label className="sierra-list-search">Find province<input value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} /></label>
      <table className="sierra-rule-grid" aria-label="Province and holding levels">
        <thead><tr><th>Province</th><th>Level</th>{types.map((t) => <th key={t}>{t[0]!.toUpperCase() + t.slice(1)}</th>)}</tr></thead>
        <tbody>{visible.map((p) => <tr key={p.id}>
          <td>{provinceName15(sc, p.id)}</td>
          <td>{p.owner === realmId ? <button className="sierra-level-button" aria-label={`Rule province ${provinceName15(sc, p.id)}, level ${p.level}`}
            aria-pressed={kind === 'rule-province' && d.provinceId === p.id}
            onClick={() => { onKind('rule-province'); selectProvince(p.id); }}>{p.level}</button> : '—'}</td>
          {types.map((type) => <td key={type}>{own.filter((h) => h.type === type && h.provinceId === p.id).map((h) =>
            <button className="sierra-level-button" key={h.id} aria-label={`Rule ${assetName15(s, sc, h.id)}`}
              aria-pressed={kind === 'realm-rule' ? d.targets.includes(h.id) : kind === 'rule-holding' && d.holdingId === h.id}
              onClick={() => {
                selectProvince(p.id);
                if (kind === 'realm-rule') onChange({ targets: d.targets.includes(h.id) ? d.targets.filter((id) => id !== h.id) : [...d.targets, h.id] });
                else { onKind('rule-holding'); onChange({ holdingId: h.id }); }
              }}>{h.level}{h.contested ? '*' : ''}</button>) || '—'}</td>)}
        </tr>)}</tbody>
      </table>
      {!rows.length && <p>No owned provinces or holdings match.</p>}
      {pages > 1 && <nav className="sierra-list-pages" aria-label="Rule province pages">
        <button disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button><span>{current + 1} / {pages}</span>
        <button disabled={current === pages - 1} onClick={() => setPage(current + 1)}>Next</button>
      </nav>}
      <p>{kind === 'rule-province' ? `Province: ${provinceName15(sc, d.provinceId)}` : kind === 'realm-rule' ? `${d.targets.length} holdings selected` : assetName15(s, sc, d.holdingId)}
        {own.some(h => h.contested && visible.some(p => p.id === h.provinceId)) && ' · * = contested holding'}
      </p>
    </div>;
  }
  if (kind === 'create-holding') return <div>
    <div className="sierra-linked-lists">
      <SierraChoiceList15 label="Realm" choices={sc.realms.filter((r) => s.provinces.some((p) => p.owner === r.id)).map((r) => ({ id: r.id, label: r.name }))}
        value={province?.owner ?? ''} onChange={(id) => { const p = s.provinces.find((p) => p.owner === id); if (p) selectProvince(p.id); }} />
      <SierraChoiceList15 key={province?.owner} label="Province" choices={s.provinces.filter((p) => p.owner === province?.owner).map((p) => ({ id: p.id, label: provinceName15(sc, p.id), detail: `Level ${p.level}` }))}
        value={d.provinceId} onChange={selectProvince} />
    <SierraChoiceList15 label="Holding type" empty="You already have every holding type here." choices={creatable.map((type) => ({ id: type, label: type[0]!.toUpperCase() + type.slice(1), detail: 'Create level 0' }))}
      value={d.holdingType} onChange={(holdingType) => onChange({ holdingType: holdingType as DevelopmentInput15['holdingType'] })} />
    </div>
  </div>;
  const local = contest?.filter(c => c.holding.provinceId === d.provinceId) ?? [];
  const targets = local.map(c => c.holding);
  const attackers = local.find(c => c.holding.id === d.targetHoldingId)?.attackers ?? [];
  return <div>
    <div className="sierra-linked-lists">
      <SierraChoiceList15 label="Province" empty={kind === 'restore-holding' ? 'No suppressed holdings to restore.' : 'No rival holdings within reach.'} choices={relevant.map((p) => ({ id: p.id, label: provinceName15(sc, p.id), detail: realmName15(sc, p.owner) }))}
        value={d.provinceId} onChange={selectProvince} />
      <SierraChoiceList15 key={d.provinceId} label={kind === 'restore-holding' ? 'Own holdings' : 'Rival holdings'} choices={targets.map((h) => ({ id: h.id, label: `${h.type} (${h.level})`, detail: realmName15(sc, h.realmId) }))}
        value={kind === 'restore-holding' ? d.holdingId : d.targetHoldingId}
        onChange={(id) => onChange(kind === 'restore-holding' ? { holdingId: id } : { targetHoldingId: id })} />
    {kind === 'contest' && <SierraChoiceList15 label="Attacking holding" choices={attackers.map((h) => ({ id: h.id, label: `${h.type} (${h.level})` }))}
      value={d.holdingId} onChange={(holdingId) => onChange({ holdingId })} />}
    </div>
  </div>;
}
