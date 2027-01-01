import {
  intelligenceReport15,
  crystalSight15,
  formatGold,
  formatRegency,
  type Birthright15Campaign as State,
  type Scenario,
} from '../../../packages/core';
import { provinceName15, realmName15, characterName15 } from './sierra-navigation15';

/** Read-only dossiers for the acting realm. Only a discovered location is live. */
export function IntelligenceReports15({
  state: s,
  scenario: sc,
  realmId,
  latest = false,
}: {
  state: State;
  scenario: Scenario;
  realmId: string;
  latest?: boolean;
}) {
  const missions =
    s.courtActions15?.state.intelligence?.missions.filter((m) => m.realmId === realmId) ?? [];
  const sight = crystalSight15(s, realmId);
  return (
    <details data-testid="intelligence-reports15" open={latest || undefined}>
      <summary>Intelligence dispatches ({missions.length})</summary>
      <p>
        Discovered forces stay visible on the map. Finances, readiness, payroll and marches
        reflect the date of each report.
      </p>
      {!!sight.length && (
        <details>
          <summary>Danica’s Crystal | {sight.length} tracked troops</summary>
          <p>
            The Crystal tracks identities and locations. Existing reports keep their original dates.
          </p>
          {sight.map((u) => (
            <p key={u.unitId}>
              {sc.units.find((d) => d.id === u.type)?.name ?? u.type} | {u.unitId} |{' '}
              {realmName15(sc, u.realmId)} at {provinceName15(sc, u.provinceId)}
            </p>
          ))}
        </details>
      )}
      {[...missions].reverse().map((m, i) => (
        <details key={m.id} open={(latest && i === 0) || undefined}>
          <summary>
            {m.kind === 'scry' ? 'Scry' : 'Spy on Units'} · {provinceName15(sc, m.provinceId)} ·
            season {m.season}, round {m.round}
          </summary>
          <p>
            {characterName15(sc, m.characterId)} ·{' '}
            {m.success
              ? `${m.units.length} units observed`
              : 'Mission failed. No observations acquired'}
            .
          </p>
          {m.finances && (
            <p>
              <strong>{realmName15(sc, m.finances.realmId)} · season {m.season}, round {m.round}</strong>
              {' '}· Treasury {formatGold(m.finances.treasury)} · Regency {formatRegency(m.finances.regency)}
              {' '}· Projected net income {m.finances.netIncome === null ? 'unknown' : formatGold(m.finances.netIncome)}.
              {' '}Recorded at the time of the mission.
            </p>
          )}
          {m.officers?.map(c => (
            <p key={c.deploymentId}>{characterName15(sc, c.characterId)} · {realmName15(sc, c.realmId)}
              {' '}at {provinceName15(sc, c.provinceId)} when observed.</p>
          ))}
          {m.units.map((u, index) => {
            const latest = intelligenceReport15(s, realmId, u.unitId)!;
            const current = latest.mission.id === m.id && latest.current;
            return (
              <p key={u.unitId}>
                <strong>
                  {sc.units.find((p) => p.id === u.type)?.name ?? 'Military unit'} · company{' '}
                  {index + 1}
                </strong>{' '}
                · {realmName15(sc, u.realmId)} at {provinceName15(sc, u.provinceId)} when observed.{' '}
                {u.strength}% strength{u.blessed ? ', blessed' : ''} · {u.marches} recorded marches
                that season · movement {u.moved ? 'spent' : 'unspent'} · payroll {u.payroll} · last
                recorded support season {u.supportSeason || 'unknown'}.{' '}
                {current ? 'Readiness verified current.' : 'Historical readiness snapshot.'}{' '}
                {latest.location
                  ? `Tracked now: ${provinceName15(sc, latest.location.provinceId)} (${realmName15(sc, latest.location.realmId)}).`
                  : 'Unit no longer tracked in the current world.'}
              </p>
            );
          })}
        </details>
      ))}
      {!missions.length && (
        <p>
          No successful mission or Scry observation has been acquired. Failed missions reveal no
          unit details.
        </p>
      )}
    </details>
  );
}
