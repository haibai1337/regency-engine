import { actionChance, usePercentageOdds } from './action-chance';
import { actionThreshold15 } from '../../../packages/core';
import { useState } from 'react';
import { SierraChoiceList15 } from './SierraChoiceList15';
import { SierraStrategicTargets15 } from './SierraStrategicTargets15';
import {
  formatGold,
  formatRegency,
  type Birthright15Campaign as State,
  type Scenario,
  type RegencyAuthorization15,
  type DevelopmentOrder15,
  type DevelopmentQuote15,
} from '../../../packages/core';
import {
  castleQueue15,
  strategicAllowance15,
  type strategicChoices15,
  type StrategicDraft15,
} from './strategic-action-ui15';
import { provinceName15, realmName15, assetName15, otherResponders15 } from './sierra-navigation15';

export function StrategicActionFields15({
  state: s,
  scenario: sc,
  authorization: a,
  kind,
  selected,
  onSelect,
  draft: d,
  onChange,
  choices,
}: {
  state: State;
  scenario: Scenario;
  authorization: RegencyAuthorization15;
  kind: string;
  selected: string;
  onSelect: (id: string) => void;
  draft: StrategicDraft15;
  onChange: (draft: StrategicDraft15) => void;
  choices: ReturnType<typeof strategicChoices15>;
}) {
  const [realm, setRealm] = useState('');
  const espionage = ['assassinate', 'spy-units', 'assassinate-character'].includes(kind);
  const realmIds = new Set((kind === 'assassinate' ? choices.units : kind === 'spy-units' ? choices.spies : choices.characters).map((c) => c.realmId));
  const unit = choices.units.find((u) => u.id === d.unitId);
  return (
    <div className="strategic-action-fields">
      <p className="strategic-allowance">{strategicAllowance15(s, sc, a, kind)}</p>

      {['fortify', 'agitate', 'build-road'].includes(kind) && <SierraStrategicTargets15 state={s} scenario={sc} authorization={a} kind={kind} selected={selected} onSelect={onSelect} draft={d} onChange={onChange} choices={choices} />}
      {espionage && <SierraChoiceList15 label="Target realm" choices={sc.realms.filter((r) => realmIds.has(r.id)).map((r) => ({ id: r.id, label: r.name }))}
        value={realm} onChange={(id) => { setRealm(id); onChange({ ...d, unitId: '', characterId: undefined, targetProvince: undefined, targetRealmId: undefined }); }} />}
      {kind === 'assassinate' && (
        <>
          <label>
            Foreign military target
            <select value={d.unitId} onChange={(e) => onChange({ ...d, unitId: e.target.value })}>
              <option value="">Choose an eligible unit</option>
              {choices.units.filter((u) => u.realmId === realm).map((u) => (
                <option key={u.id} value={u.id} disabled={!!u.reason}>
                  {assetName15(s, sc, u.id)} · {realmName15(sc, u.realmId)}
                  {u.reason ? ` · ${u.reason}` : ''}
                </option>
              ))}
            </select>
          </label>
          {unit && (
            <p>
              <strong>{unit.type}</strong> · {provinceName15(sc, unit.provinceId)} ·{' '}
              {realmName15(sc, unit.realmId)}
              {unit.reason ? ` · ${unit.reason}` : ''}
            </p>
          )}
          <label>
            Additional RP influence
            <input
              inputMode="numeric"
              value={d.rp}
              onChange={(e) => onChange({ ...d, rp: e.target.value })}
            />
          </label>
          <p>
            Attempt: 1 GB plus your RP bid. The defender may oppose with RP. First locate an agent;
            on success a separate assassination check uses the agent’s level and target’s muster
            cost. The first success alone does not remove a unit.
          </p>
          <p>
            A successful assassination removes only this military unit, refreshes army control and
            creates a diplomatic grievance. Choose Character / Regent under Action for character
            targets. Honest Dealing prevents Espionage.
          </p>
          {!choices.units.some((u) => !u.reason) && <p>No eligible foreign military target.</p>}
        </>
      )}
      {kind === 'spy-units' && (
        <>
          <label>
            Foreign realm and province
            <select
              value={d.targetProvince ?? ''}
              onChange={(e) => {
                const p = choices.spies.find((p) => p.id === e.target.value);
                onChange({ ...d, targetProvince: p?.id, targetRealmId: p?.realmId });
              }}
            >
              <option value="">Choose a province to investigate</option>
              {choices.spies.filter((p) => p.realmId === realm).map((p) => (
                <option key={p.id} value={p.id} disabled={!!p.reason}>
                  {realmName15(sc, p.realmId)} · {provinceName15(sc, p.id)}
                  {p.reason ? ` · ${p.reason}` : ''}
                </option>
              ))}
            </select>
          </label>
          <p>
            On success, acquire an operational dossier on foreign troops currently in this province:
            readiness, payroll policy, recorded marches and last recorded support. Discovered units
            remain tracked; detailed readiness becomes historical when conditions change.
          </p>
          {!choices.spies.some((p) => !p.reason) && <p>No eligible foreign province.</p>}
        </>
      )}
      {kind === 'assassinate-character' && (
        <>
          <label>
            Character / Regent target
            <select
              value={d.characterId ?? ''}
              onChange={(e) => onChange({ ...d, characterId: e.target.value })}
            >
              <option value="">Choose a deployed foreign character</option>
              {choices.characters.filter((c) => c.realmId === realm).map((c) => (
                <option key={c.id} value={c.id} disabled={!!c.reason}>
                  {sc.regents?.find((r) => r.id === c.id)?.name ?? c.id} ·{' '}
                  {realmName15(sc, c.realmId)} · {provinceName15(sc, c.provinceId)}
                  {c.reason ? ` · ${c.reason}` : ''}
                </option>
              ))}
            </select>
          </label>
          <p>
            First locate an agent, then make a separate lethal check against the target's highest
            original class level. High-level regents are difficult targets. A first-stage success
            alone does not kill the character.
          </p>
          <p>
            Death permanently removes the character and offices. A surviving lieutenant succeeds a
            killed ruler; the realm keeps its assets and balances. Your campaign continues if a
            legitimate lieutenant succeeds; otherwise your regent's death ends the campaign.
          </p>
          {!choices.characters.some((c) => !c.reason) && <p>No eligible foreign character.</p>}
        </>
      )}
      {['spy-units', 'assassinate-character'].includes(kind) && (
        <>
          <label>
            Additional RP influence
            <input
              inputMode="numeric"
              value={d.rp}
              onChange={(e) => onChange({ ...d, rp: e.target.value })}
            />
          </label>
          <p>
            Attempt: 1 GB plus your RP bid. The defender may oppose with RP. Province level and your
            local Guild improve the first check. Honest Dealing prevents Espionage.
          </p>
        </>
      )}
    </div>
  );
}

export function CastleConstructionStatus15({
  state: s,
  scenario: sc,
  realmId,
}: {
  state: State;
  scenario: Scenario;
  realmId: string;
}) {
  const queues = castleQueue15(s, sc, realmId);
  if (!queues.length) return null;
  return (
    <section className="strategic-construction-status" aria-label="Castle construction status">
      <h4>Castle construction</h4>
      {!queues.length ? (
        <p>No authorized castle construction.</p>
      ) : (
        queues.map(({ fort: f, remaining, status }) => (
          <p key={f.id}>
            <strong>{assetName15(s, sc, f.id)}</strong> · level {f.level} → {f.constructionTarget} ·{' '}
            {8 - Math.min(8, remaining)}/8 GB paid for next level · {remaining} GB remaining ·{' '}
            {status}.
          </p>
        ))
      )}
    </section>
  );
}

export function StrategicQuoteDetails15({
  scenario: sc,
  order,
  quote: q,
}: {
  state: State;
  scenario: Scenario;
  order: DevelopmentOrder15;
  quote: DevelopmentQuote15;
}) {
  const percent = usePercentageOdds();
  return (
    <div className="strategic-quote-details">
      <p>
        Action cost: standard {q.standard ? 1 : 0} · personal {q.personal ? 1 : 0} · Court{' '}
        {q.courtSlots.length}.
      </p>
      {q.strategic?.kind === 'fortify' && (
        <p>
          Castle level {q.strategic.targetLevel}: 8 GB total · this season’s installment{' '}
          {q.strategic.spentGB} GB (1d6 result {q.strategic.constructionRoll}) ·{' '}
          {8 - q.strategic.spentGB} GB remains for later Maintenance. No instant level.
        </p>
      )}
      {q.targets.map((t, i) => {
        const threshold = actionThreshold15(order, q, t);
        return (
          <p key={i}>
            <strong>{provinceName15(sc, t.provinceId)}</strong> · {formatGold(t.gold)} /{' '}
            {formatRegency(t.bid)} ·{' '}
            {['assassinate', 'assassinate-character'].includes(order.kind)
              ? 'locate agent'
              : order.kind === 'spy-units'
                ? 'intelligence check'
                : 'loyalty check'}{' '}
            · {actionChance(threshold, percent)} before responses. Eligible responders:{' '}
            {otherResponders15(t, q.realmId).map((r) => realmName15(sc, r)).join(', ') || 'none'}. {percent ? 'Each opposing RP reduces the chance by up to 5 percentage points.' : 'Each opposing RP raises the required result by one.'}
          </p>
        );
      })}
      {q.strategic?.kind === 'assassinate' && (
        <p>
          Acting character level {q.strategic.characterLevel} · target muster cost{' '}
          {q.strategic.targetMusterGB} GB. A second check determines whether the unit is removed.
        </p>
      )}
      {(q.strategic?.kind === 'spy-units' || q.strategic?.kind === 'assassinate-character') && (
        <p>
          Local Guild level {q.strategic.guildLevel}.
          {q.strategic.kind === 'assassinate-character' &&
            ` Target's highest original class level: ${q.strategic.targetLevel}. A second d20 must reach 10 + target level − agent level (minimum 1, maximum 21).`}
        </p>
      )}
      <p>
        Confirmation spends the quoted resources even if a check fails. A pending unconfirmed order
        can be cancelled.
      </p>
    </div>
  );
}
