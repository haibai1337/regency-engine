import { useEffect, useState, type ReactNode } from 'react';

export type SierraChoice15 = { id: string; label: string; detail?: string; reason?: string | null; emblem?: ReactNode; className?: string; pressed?: boolean };

/** Source little-button lists with an HD search and bounded pages. Reasons remain readable. */
export function SierraChoiceList15({ label, choices, value, onChange, pageSize = 4, empty }: {
  label: string; choices: SierraChoice15[]; value: string; onChange: (id: string) => void; pageSize?: number; empty?: string;
}) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  useEffect(() => {
    const index = choices.findIndex(c=>c.id===value);
    if (index >= 0) { setSearch(''); setPage(Math.floor(index/pageSize)); }
  },[value,pageSize]);
  const filtered = choices.filter((c) => `${c.label} ${c.detail ?? ''}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages - 1);
  return <section className="sierra-choice-list" aria-label={label}>
    <h4>{label}</h4>
    {choices.length > pageSize && <label className="sierra-list-search">Find
      <input aria-label={`Find ${label}`} value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} />
    </label>}
    <div className="sierra-choice-rows">
      {filtered.slice(current * pageSize, (current + 1) * pageSize).map((c) => <div key={c.id} className={c.className}>
        <button type="button" aria-pressed={c.pressed ?? value === c.id} disabled={!!c.reason} title={c.reason ?? c.detail}
          onClick={() => onChange(c.id)}>
          {c.emblem}<span><strong>{c.label}</strong>{c.detail && <small>{c.detail}</small>}</span>
        </button>
        {c.reason && <small className="sierra-choice-reason">{c.reason}</small>}
      </div>)}
    </div>
    {!filtered.length && <p>{!choices.length && empty ? empty : 'No matching choices.'}</p>}
    {pages > 1 && <nav className="sierra-list-pages" aria-label={`${label} pages`}>
      <button type="button" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button>
      <span>{current + 1} / {pages}</span>
      <button type="button" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>Next</button>
    </nav>}
  </section>;
}
