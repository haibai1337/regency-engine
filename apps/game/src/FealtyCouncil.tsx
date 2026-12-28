import { useState } from 'react';
import { fealtyTo, type Command } from '../../../packages/core';
import { domainName, LegacyPick, Quantity, useDraft, type LegacyPanelProps } from './LegacyPanel';

export function FealtyCouncil({ state, scenario, onDraft }: LegacyPanelProps) {
  const realm = state.playerRealm;
  const fealty = fealtyTo(state, realm);
  const [mode, setMode] = useState('pledge');
  const [pledge, setPledge] = useState(fealty?.treaty.regencyPledge ?? 0);
  const [gift, setGift] = useState(1);
  const name = (id: string) => domainName(scenario, id);
  const subjects = state.treaties.filter(
    (t) =>
      t.kind === 'vassal' && t.vassal && t.vassal !== realm && (t.a === realm || t.b === realm),
  );
  const tribute = (from: string, to: string) =>
    (state.tributes ?? [])
      .filter((t) => t.payer === from && t.recipient === to)
      .reduce((n, t) => n + t.amount, 0);
  const obligations = (vassal: string, liege: string, pledged = 0) => (
    <p>
      {name(vassal)} → {name(liege)} · {pledged} RP and {tribute(vassal, liege)} GB/season
      {!!tribute(liege, vassal) && ' · In return ' + tribute(liege, vassal) + ' GB/season'}
    </p>
  );
  const cmd: Command | undefined = !fealty
    ? undefined
    : mode === 'gift'
      ? { type: 'DonateFealtyRegency', amount: gift }
      : mode === 'leave'
        ? { type: 'BreakTreaty', target: fealty.liege }
        : { type: 'SetFealtyRegency', amount: pledge };
  useDraft(
    onDraft,
    cmd,
    fealty
      ? (mode === 'gift'
          ? 'Donate ' + gift + ' RP to '
          : mode === 'leave'
            ? 'Declare independence from '
            : 'Set RP pledge to ') + name(fealty.liege)
      : '',
    fealty && mode === 'pledge' ? pledge + ' RP/season' : undefined,
  );
  const lieutenants = (state.characters ?? []).filter(
    (c) => c.realmId === realm && c.role === 'lieutenant',
  );
  return (
    <>
      {fealty ? (
        <>
          <div className="legacy-band">
            {obligations(realm, fealty.liege, fealty.treaty.regencyPledge)}
          </div>
          <LegacyPick
            label="Fealty"
            value={mode}
            onChange={setMode}
            items={[
              { id: 'pledge', name: 'Seasonal RP pledge' },
              { id: 'gift', name: 'Donate RP to liege' },
              { id: 'leave', name: 'Declare independence' },
            ]}
          />
          {mode === 'leave' ? (
            <p>
              Breaking your oath ends fealty and reciprocal tribute. Your former liege will take
              offence.
            </p>
          ) : mode === 'gift' ? (
            <Quantity label="RP donation" value={gift} min={1} max={65535} onChange={setGift} />
          ) : (
            <Quantity
              label="RP/season · 0 cancels"
              aria="Seasonal RP pledge"
              value={pledge}
              max={65535}
              onChange={setPledge}
            />
          )}
        </>
      ) : (
        <p>No liege. You can pledge or donate RP only as a vassal.</p>
      )}
      <h4>Vassals & lieutenants</h4>
      <div className={'legacy-list' + (fealty ? ' legacy-short' : '')}>
        {!subjects.length && !lieutenants.length && <p>No vassals or lieutenants in service.</p>}
        {subjects.map((t) => {
          const id = t.vassal!;
          return (
            <div key={id}>
              {obligations(id, realm, t.regencyPledge)}
              <p>
                {state.realms.find((r) => r.id === id)?.lieutenantOf
                  ? 'Holdings transferred.'
                  : 'Landed vassals take orders in their own round, using their own funds.'}
              </p>
            </div>
          );
        })}
        {lieutenants.map((c) => (
          <p key={c.id}>
            {scenario.regents?.find((r) => r.id === c.regentId)?.name ?? 'Lieutenant'}
            {c.originRealm && ' · ' + name(c.originRealm)} · {c.salary ?? 0} GB/season
          </p>
        ))}
      </div>
    </>
  );
}
