import {
  intelligenceReport15,
  crystalSight15,
  type Birthright15Campaign as State,
  type Scenario,
} from '../../../packages/core';
import { provinceName15, realmName15, characterName15 } from './sierra-navigation15';

/** Read-only mission dossiers; ordinary public map information remains available. */
export function IntelligenceReports15({
  state: s,
  scenario: sc,
  realmId,
}: {
  state: State;
  scenario: Scenario;
  realmId: string;
}) {
  const missions =
    s.courtActions15?.state.intelligence?.missions.filter((m) => m.realmId === realmId) ?? [];
  const sight = crystalSight15(s, realmId);
  return (
    <details data-testid="intelligence-reports15">
      <summary>Intelligence dispatches ({missions.length})</summary>
      <p>
        Snapshots preserve readiness at observation time. Discovered identities retain location
        tracking; a later location does not refresh their payroll or marching dossier.
      </p>
      {!!sight.length && (
        <details>
          <summary>Danica’s Crystal | {sight.length} tracked troops</summary>
          <p>
            Acquired identities and locations; this sight does not refresh paid operational
            dossiers.
          </p>
          {sight.map((u) => (
            <p key={u.unitId}>
              {sc.units.find((d) => d.id === u.type)?.name ?? u.type} | {u.unitId} |{' '}
              {realmName15(sc, u.realmId)} at {provinceName15(sc, u.provinceId)}
            </p>
          ))}
        </details>
      )}
      {[...missions].reverse().map((m) => (
        <details key={m.id}>
          <summary>
            {m.kind === 'scry' ? 'Scry' : 'Spy on Units'} · {provinceName15(sc, m.provinceId)} ·
            season {m.season}, round {m.round}
          </summary>
          <p>
            {characterName15(sc, m.characterId)} ·{' '}
            {m.success
              ? `${m.units.length} units observed`
              : 'Mission failed; no observations acquired'}
            .
          </p>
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
                {u.strength}% strength{u.blessed ? ', blessed' : ''}; {u.marches} recorded marches
                this season; movement {u.moved ? 'spent' : 'unspent'}; payroll {u.payroll}; last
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
