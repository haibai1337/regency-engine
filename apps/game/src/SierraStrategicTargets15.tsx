import { useEffect, useState } from 'react';
import { formatGold, goldFromGB } from '../../../packages/core';
import type { StrategicActionFields15 } from './StrategicActionFields15';
import { roadChoices15 } from './strategic-action-ui15';
import { SierraChoiceList15 } from './SierraChoiceList15';
import { provinceName15, realmName15, assetName15 } from './sierra-navigation15';

export function SierraStrategicTargets15({ state: s, scenario: sc, authorization: a, kind,
  selected, onSelect, draft: d, onChange, choices }: Parameters<typeof StrategicActionFields15>[0]) {
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const province = s.provinces.find((p) => p.id === selected);
  useEffect(()=>{
    const index = (kind === 'fortify' ? choices.forts : choices.agitation).findIndex(p=>p.id===selected);
    if (index>=0) {setPage(Math.floor(index / 4)); setSearch('');}
  },[selected,kind]);
  if (kind === 'build-road') return <>
    <div className="sierra-linked-lists">
      <SierraChoiceList15 label="Start province" choices={s.provinces.filter((p) => p.owner === a.realmId).map((p) => ({ id: p.id, label: provinceName15(sc, p.id), detail: sc.provinces.find((x) => x.id === p.id)?.terrain }))}
        value={selected} onChange={(id) => { onSelect(id); onChange({ ...d, to: '' }); }} />
      <SierraChoiceList15 key={selected} label="End province" pageSize={3} choices={roadChoices15(s, sc, a.realmId, selected).map((c) => ({
        id: c.id, label: provinceName15(sc, c.id), reason: c.reason,
        detail: c.existing ? 'Existing road' : formatGold(goldFromGB(BigInt(c.cost))),
      }))} value={d.to} onChange={(to) => onChange({ ...d, to })} />
    </div>
    <p>Route: {provinceName15(sc, selected)} → {d.to ? provinceName15(sc, d.to) : 'choose an endpoint'}</p>
    <p className="road-preview-legend">Gold: existing · Blue: proposed · Green: available · Dashed red: unavailable.</p>

  </>;
  const list = (kind === 'fortify' ? choices.forts : choices.agitation).filter((p) => provinceName15(sc, p.id).toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  const pages = Math.max(1, Math.ceil(list.length / 4));
  const current = Math.min(page, pages - 1);
  return <>
    {list.length > 6 || search ? <label className="sierra-list-search">Find province<input value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} /></label> : null}
    <table className="sierra-rule-grid" aria-label={kind === 'fortify' ? 'Castle construction' : 'Province loyalty'}>
      <thead><tr><th>Province</th>{kind === 'fortify' ? <><th>Existing</th><th>Desired</th></> : <><th>Loyalty</th><th>Change loyalty</th><th>GB</th><th>RP</th></>}</tr></thead>
      <tbody>{list.slice(current * 4, (current + 1) * 4).map((row) => {
        const p = s.provinces.find((p) => p.id === row.id)!;
        if (kind === 'fortify') {
          const level = s.fortifications?.find((f) => f.provinceId === p.id && f.kind === 'castle' && f.realmId === a.realmId)?.level ?? 0;
          const reason = choices.forts.find((f) => f.id === p.id)?.reason;
          return <tr key={p.id}><td><button className="sierra-level-button" disabled={!!reason} aria-pressed={selected === p.id} onClick={() => onSelect(p.id)}>{provinceName15(sc, p.id)}</button>{reason && <small className="sierra-choice-reason">{reason}</small>}</td><td>{level}</td><td>{level + 1}</td></tr>;
        }
        const c = choices.agitation.find((c) => c.id === p.id)!;
        const t = d.agitation.find((t) => t.provinceId === p.id);
        const change = (patch: Partial<NonNullable<typeof t>>) => onChange({ ...d, agitation: d.agitation.map((target) => target.provinceId === p.id ? { ...target, ...patch } : target) });
        const add = (direction: 'raise' | 'lower') => { onSelect(p.id); onChange({ ...d, agitation: [...d.agitation, { provinceId: p.id, direction, gold: '0', rp: '0' }] }); };
        return <tr key={p.id}><td>{provinceName15(sc, p.id)}</td><td>{p.loyalty}/4</td><td>{t ? <>
          <select aria-label={`Loyalty ${provinceName15(sc, p.id)}`} value={t.direction} onChange={(e) => change({ direction: e.target.value as 'raise' | 'lower' })}>
            <option value="raise" disabled={!!c.raise}>Raise</option><option value="lower" disabled={!!c.lower}>Lower</option>
          </select><button aria-label={`Remove ${provinceName15(sc, p.id)}`} onClick={() => onChange({ ...d, agitation: d.agitation.filter((x) => x.provinceId !== p.id) })}>Remove</button>
        </> : <><button title={c.raise ?? undefined} disabled={!!c.raise} onClick={() => add('raise')}>Raise</button><button title={c.lower ?? undefined} disabled={!!c.lower} onClick={() => add('lower')}>Lower</button></>}
        {c.raise && c.lower && <small className="sierra-choice-reason">{c.raise}</small>}</td>
          <td>{t ? <input aria-label={`Extra GB ${provinceName15(sc, p.id)}`} inputMode="numeric" value={t.gold} onChange={(e) => change({ gold: e.target.value })} /> : '—'}</td>
          <td>{t ? <input aria-label={`Extra RP ${provinceName15(sc, p.id)}`} inputMode="numeric" value={t.rp} onChange={(e) => change({ rp: e.target.value })} /> : '—'}</td></tr>;
      })}</tbody>
    </table>
    {!list.length && <p>No eligible provinces.</p>}
    {pages > 1 && <nav className="sierra-list-pages" aria-label="Province pages"><button disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button><span>{current + 1} / {pages}</span><button disabled={current === pages - 1} onClick={() => setPage(current + 1)}>Next</button></nav>}
    {kind === 'fortify' ? <>
      <p>Selected: {provinceName15(sc, selected)} · capacity {Math.min(province?.level ?? 0, sc.policy?.maxFort ?? 15)}</p>
      {(s.fortifications ?? []).filter((f) => f.provinceId === selected).map((f) => <p key={f.id}>{assetName15(s, sc, f.id)} · {realmName15(sc, f.realmId)} · level {f.level}</p>)}
      <p>8 GB per level. Review this season’s instalment before building.</p>
    </> : <>
      <p>{d.agitation.length} provinces selected. Each costs 1 GB + GB bid and 1 RP + RP bid; base RP adds no influence.</p>
      {d.agitation.map((t) => { const c = choices.agitation.find((c) => c.id === t.provinceId); return <p key={t.provinceId}>{provinceName15(sc, t.provinceId)}: {t.direction} · highest own holding {c?.influence} · sovereign Law {c?.law} ({c?.sovereign ? 'helps' : 'opposes'})</p>; })}

    </>}
  </>;
}
