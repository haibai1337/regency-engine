import { useMapPick15 } from './SierraOrderWorkflow15';
import { useEffect, useMemo, useState } from 'react';
import {
  formatGold,
  formatRegency,
  holdingContact15,
  observedForces15,
  playerCommandRealm15,
  regencyResources15,
  realmEffectActive15,
  rulingRegent,
  sourceAccess15,
  SUMMONING_TYPES15,
  transportItemSupport15,
} from '../../../packages/core';
import { RealmMagicFrame } from './RealmMagicFrame';
import { SierraChoiceList15 } from './SierraChoiceList15';
import { CampaignShield15, magicShield15 } from './DiplomacyShield15';
import {
  assetName15,
  characterName15,
  provinceName15,
  realmName15,
  spellOrderFromInput15,
} from './sierra-navigation15';
import { spellAvailability15, realmSpellNotes15 } from './magic-commerce-ui15';
import { MagicProgress15, MagicQuote15 } from './SierraMagicReview15';
import { SierraActor15, useSierraOrder15, type ActionProps15 } from './SierraOrderWorkflow15';
import { CharacterInventory } from './CharacterInventory';
import { inventoryModel } from './inventory-data';
import { CharacterStatus } from './CharacterStatus';
import { characterStatusModel } from './character-status-data';
import { strategicAllowance15 } from './strategic-action-ui15';
import './sierra-magic-commerce.css';

export const emptySpellTargets15 = () => ({
  targets: [] as string[],
  units: [] as string[],
  amount: '1',
  levels: 1,
  effect: '',
  fort: '',
  direction: 'raise' as 'raise' | 'lower',
  summonTypes: [] as string[],
  destination: '',
  useStaff: false,
});
const areaSpells = [
  'death-plague',
  'warding',
  'demagogue',
  'bless-land',
  'blight',
  'honest-dealing',
];
const unitSpells = ['bless-army', 'mass-destruction', 'transport'];

export function RealmSpell15Panel(props: ActionProps15) {
  const { state: s, scenario: sc, overlays: b } = props;
  const realm = props.actingRealm ?? playerCommandRealm15(s, sc),
    ruler = rulingRegent(sc, realm, s)!;
  const [actor, setActor] = useState(props.delegatedActor ?? ruler.id);
  const [targetRealm, setTargetRealm] = useState('');
  const [province, setProvince] = useState('');
  const [spellId, setSpell] = useState('');
  const [draft, setDraft] = useState(emptySpellTargets15);
  const [inspect, setInspect] = useState<'spellbook' | 'status'>();
  const flow = useSierraOrder15(
    props,
    ['cast-realm'],
    JSON.stringify([actor, targetRealm, province, spellId, draft]),
    actor,
  );
  const funds = regencyResources15(s, realm);
  const held = s.holdings.filter(
    (h) => h.realmId === realm && ['source', 'temple'].includes(h.type) && !h.destroyed,
  );
  const provinces = s.provinces.filter((p) => held.some((h) => h.provinceId === p.id));
  const available = useMemo(
    () =>
      sc.spells.map((sp) => ({
        ...sp,
        ...spellAvailability15(s, sc, b, realm, actor, province, sp.id),
      })),
    [s, sc, b, realm, actor, province],
  );
  const spell = available.find((sp) => sp.id === spellId);
  const staff = transportItemSupport15(s, actor);
  const change = (patch: Partial<typeof draft>) => {
    flow.invalidate();
    setDraft((d) => ({ ...d, ...patch }));
  };
  const clearTargets = () => {
    flow.invalidate();
    setDraft(emptySpellTargets15());
  };
  const chooseRealm = (id: string) => {
    clearTargets();
    setTargetRealm(id);
    setProvince('');
    setSpell('');
  };
  const chooseProvince = (id: string) => {
    clearTargets();
    props.onSelect(id);
    setProvince(id);
    setSpell('');
  };
  useMapPick15(props, (id, owner) => {
    if (flow.pending || flow.result) return;
    if (!provinces.some(p=>p.id===id)) {
      chooseRealm('');
      props.onError('Choose a province with one of your Sources or Temples.');
      return;
    }
    setTargetRealm(owner);
    chooseProvince(id);
  });
  const chooseSpell = (id: string) => {
    clearTargets();
    setSpell(id);
  };
  const make = () =>
    spellOrderFromInput15({
      ...draft,
      spellId,
      provinceId: province,
      ...(draft.useStaff && staff?.castAvailable ? { itemInstanceId: staff.instanceId } : {}),
    });
  const record = flow.pending ?? flow.result;
  const activeOrder = record?.order ?? flow.quoted?.order;
  const activeSpell =
    activeOrder?.kind === 'cast-realm'
      ? sc.spells.find((sp) => sp.id === activeOrder.spellId)
      : spell;
  const activeProvince = activeOrder?.kind === 'cast-realm' ? activeOrder.provinceId : province;
  // Warm the same indexed shield and palette before confirmation, even on a saved order.
  const reviewOrder = flow.pending?.order ?? flow.quoted?.order;
  useEffect(() => {
    if (reviewOrder?.kind !== 'cast-realm' || reviewOrder.spellId !== 'demagogue' ||
        reviewOrder.direction !== 'raise') return;
    const targets = new Set([reviewOrder.provinceId, ...(reviewOrder.additionalProvinces ?? [])]);
    const owners = new Set(s.provinces.filter(p => targets.has(p.id)).map(p => p.owner));
    for (const owner of owners) void magicShield15(props.pack, sc, owner).catch(() => undefined);
  }, [reviewOrder, s.provinces, props.pack, sc]);
  const phase = flow.pending
    ? 'pending'
    : flow.result
      ? 'result'
      : flow.quoted
        ? 'review'
        : spellId
          ? 'targets'
          : province
            ? 'spells'
            : targetRealm
              ? 'provinces'
              : 'realms';
  const model = useMemo(
    () => inventoryModel(sc, s, realm, { regentId: actor }, b),
    [sc, s, realm, actor, b],
  );
  const status =
    inspect === 'status' ? characterStatusModel(sc, s, realm, { regentId: actor }, b) : null;
  useEffect(() => {
    props.onUnitInspectionChange?.(!!inspect);
    return () => props.onUnitInspectionChange?.(false);
  }, [inspect]);
  const provinceDetails = (id: string) => {
    const local = held.filter((h) => h.provinceId === id);
    let power: number | undefined;
    for (const level of [
      ...new Set(held.filter((h) => h.type === 'source').map((h) => h.level)),
    ].sort((a, b) => b - a)) {
      try {
        power = sourceAccess15(s, sc, realm, id, level).level;
        break;
      } catch {
        /* No legal directed access at this strength. */
      }
    }
    return `${local.map((h) => `${h.type === 'source' ? 'Source' : 'Temple'} ${h.level}${!holdingContact15(h) ? ' (contested or suppressed)' : ''}`).join(' · ')}${power !== undefined ? ` · reachable Source ${power}` : ''}`;
  };
  const visible = observedForces15(s, realm);
  const targetUnits = visible.armies
    .filter(
      (a) =>
        a.provinceId === province &&
        (spellId === 'bless-army'
          ? a.realmId === realm
          : spellId === 'mass-destruction'
            ? a.realmId !== realm
            : true),
    )
    .flatMap((a) => a.units.map((u) => ({ ...u, realmId: a.realmId })));
  const effects = s.effects.filter(
    (e) =>
      realmEffectActive15(s, e) &&
      (e.provinceId === province ||
        (e.kind === 'bless-army' &&
          visible.armies.some(
            (a) =>
              a.provinceId === province && a.units.some((u) => e.cast15?.unitIds.includes(u.id)),
          ))),
  );
  const forts = (s.fortifications ?? []).filter(
    (f) =>
      f.provinceId === province && (spellId === 'raze' ? f.kind === 'castle' : f.realmId === realm),
  );
  const toggle = (key: 'targets' | 'units' | 'summonTypes', id: string) =>
    change({
      [key]: draft[key].includes(id) ? draft[key].filter((x) => x !== id) : [...draft[key], id],
    });
  const holdingReason =
    spell?.reason &&
    !(
      spellId === 'transport' &&
      draft.useStaff &&
      staff?.castAvailable &&
      spell.known &&
      spell.level >= (spell.casterLevel ?? 1)
    );
  return (
    <>
      <RealmMagicFrame
        pack={props.pack}
        onClose={props.onClose}
        onReview={() => flow.review(make)}
        reviewDisabled={true}
        cancelDisabled={false}
        error={props.errorMessage}
        contentKey={phase}
        selectedItemId={activeSpell?.originalItemId}
        resources={
          <>
            Available: {formatGold(funds.goldAvailable)} ·{' '}
            {formatRegency(funds.availableForNewObligations)}
          </>
        }
        buttons={[
          {
            label: flow.quoted ? 'Back' : 'Cancel',
            onClick: flow.quoted ? flow.invalidate : props.onClose,
          },
          {
            label: flow.quoted ? 'Confirm Cast' : 'Review Cast',
            onClick: flow.quoted ? flow.confirm : () => flow.review(make),
            disabled:
              flow.locked ||
              flow.quoting ||
              !!flow.anyPending ||
              !!flow.result ||
              !spell ||
              !!holdingReason ||
              (flow.quoted ? !flow.quoted.value.funded : false),
          },
          {
            label: flow.result ? 'New Spell' : 'Spellbook',
            disabled: !flow.result && !model,
            title: !model
              ? 'This character’s Inventory is not available to this viewer.'
              : undefined,
            onClick: flow.result
              ? () => {
                  flow.back();
                  clearTargets();
                  setSpell('');
                }
              : () => setInspect('spellbook'),
          },
        ]}
      >
        <div
          className="sierra-special-action sierra-realm-spell"
          data-testid="realm-spell-hd"
          data-phase={phase}
          data-map-cast={flow.result?.status === 'completed' && activeSpell &&
            ['warding', 'bless-land', 'blight', 'bless-army', 'death-plague', 'dispel',
              'raze', 'alchemy', 'demagogue', 'honest-dealing'].includes(activeSpell.effect) ? 'yes' : undefined}
        >
          <p className="sierra-action-stage">
            {record
              ? 'Realm magic · recorded order'
              : flow.quoted
                ? 'Confirm realm magic'
                : 'Realm → province & holding → spell → targets'}
          </p>
          {activeSpell && (
            <section className="sierra-spell-reference">
              <h3>
                {activeSpell?.name ?? 'Casting province'}
                {activeProvince ? ` · ${provinceName15(sc, activeProvince)}` : ''}
              </h3>
              {flow.quoted || record ? (
                <p>{realmSpellNotes15[activeSpell.id] ?? activeSpell.unavailableReason}</p>
              ) : (
                <details>
                  <summary>Spell description</summary>
                  <p>{realmSpellNotes15[activeSpell.id] ?? activeSpell.unavailableReason}</p>
                </details>
              )}
            </section>
          )}
          {record ? (
            <MagicProgress15 props={props} flow={flow} />
          ) : flow.quoted ? (
            <>
              <MagicQuote15 props={props} quote={flow.quoted.value} order={flow.quoted.order} />
              <p>
                This confirms the quoted caster, spell, access and targets. Opening the Spellbook
                spends no resources.
              </p>
            </>
          ) : (
            <fieldset disabled={flow.locked || !!flow.anyPending}>
              {!targetRealm && (
                <>
                  <SierraActor15
                    props={props}
                    value={actor}
                    onChange={(id) => {
                      clearTargets();
                      setActor(id);
                      setTargetRealm('');
                      setProvince('');
                      setSpell('');
                    }}
                  />
                  <p>{strategicAllowance15(s, sc, flow.authorization, 'cast-realm')}</p>
                </>
              )}
              <nav className="sierra-magic-commerce-steps" aria-label="Casting selections">
                {targetRealm && (
                  <button type="button" onClick={() => chooseRealm('')}>
                    {characterName15(sc, actor)} · change caster
                  </button>
                )}
                {targetRealm && (
                  <button type="button" onClick={() => chooseRealm('')}>
                    {realmName15(sc, targetRealm)} · change realm
                  </button>
                )}
                {province && (
                  <button type="button" onClick={() => chooseProvince('')}>
                    {provinceName15(sc, province)} · change province
                  </button>
                )}
                {spellId && (
                  <button type="button" onClick={() => chooseSpell('')}>
                    Change spell
                  </button>
                )}
              </nav>
              {!targetRealm ? (
                <SierraChoiceList15
                  label="Realms with your Sources or Temples"
                  empty="You need a Source or Temple before you can cast a realm spell."
                  value={targetRealm}
                  pageSize={4}
                  choices={[...new Set(provinces.map((p) => p.owner))].map((id) => ({
                    id,
                    label: realmName15(sc, id),
                    detail: `${provinces.filter((p) => p.owner === id).length} casting province(s)`,
                    emblem: (
                      <CampaignShield15
                        pack={props.pack}
                        scenario={sc} realmId={id}
                      />
                    ),
                  }))}
                  onChange={chooseRealm}
                />
              ) : !province ? (
                <div className="sierra-casting-province">
                  <SierraChoiceList15
                    label="Provinces & holding power"
                    value={province}
                    pageSize={4}
                    choices={provinces
                      .filter((p) => p.owner === targetRealm)
                      .map((p) => ({
                        id: p.id,
                        label: provinceName15(sc, p.id),
                        detail: provinceDetails(p.id),
                      }))}
                    onChange={chooseProvince}
                  />
                </div>
              ) : !spellId ? (
                <>
                  <p>{provinceDetails(province)}</p>
                  <SierraChoiceList15
                    label="Realm spells"
                    value={spellId}
                    pageSize={4}
                    choices={available.map((sp) => ({
                      id: sp.id,
                      label: sp.name,
                      detail: `${sp.holding === 'source' ? 'Source' : 'Temple'} ${sp.minLevel} · caster ${sp.casterLevel ?? 1}+${sp.known ? '' : ' · not known'}`,
                      reason:
                        sp.id === 'transport' &&
                        staff?.castAvailable &&
                        sp.known &&
                        sp.level >= (sp.casterLevel ?? 1)
                          ? null
                          : sp.reason,
                    }))}
                    onChange={chooseSpell}
                  />
                </>
              ) : (
                <fieldset className="sierra-spell-inputs">
                  <legend>{spell?.name} · casting instructions</legend>
                  <p>{provinceDetails(province)}</p>
                  <p>
                    Requires {spell?.holding === 'source' ? 'Source' : 'Temple'} {spell?.minLevel} ·
                    caster level {spell?.casterLevel ?? 1}+; current caster {spell?.level}.
                  </p>
                  {holdingReason && <p role="alert">{spell?.reason}</p>}
                  {spellId === 'alchemy' && (
                    <label>
                      Gold bars to create
                      <input
                        inputMode="numeric"
                        value={draft.amount}
                        onChange={(e) => change({ amount: e.target.value })}
                      />
                    </label>
                  )}
                  {areaSpells.includes(spellId) && (
                    <>
                      <p>
                        Primary province is included. Select adjacent additional provinces; the
                        quote checks caster capacity.
                      </p>
                      <div
                        className="sierra-spell-checks"
                        role="group"
                        aria-label="Additional provinces"
                      >
                        {(sc.provinces.find((p) => p.id === province)?.adjacent ?? []).map((id) => (
                          <label key={id}>
                            <input
                              type="checkbox"
                              checked={draft.targets.includes(id)}
                              onChange={() => toggle('targets', id)}
                            />
                            {provinceName15(sc, id)}
                          </label>
                        ))}
                      </div>
                    </>
                  )}
                  {spellId === 'demagogue' && (
                    <label>
                      Loyalty change
                      <select
                        value={draft.direction}
                        onChange={(e) =>
                          change({ direction: e.target.value as typeof draft.direction })
                        }
                      >
                        <option value="raise">Raise one grade</option>
                        <option value="lower">Lower one grade</option>
                      </select>
                    </label>
                  )}
                  {unitSpells.includes(spellId) && (
                    <>
                      <h4>Units in {provinceName15(sc, province)}</h4>
                      {!targetUnits.length && (
                        <p>
                          No eligible{' '}
                          {spellId === 'bless-army'
                            ? 'own'
                            : spellId === 'mass-destruction'
                              ? 'foreign'
                              : 'military'}{' '}
                          units here.
                        </p>
                      )}
                      <div className="sierra-spell-checks" role="group" aria-label="Target units">
                        {targetUnits.map((u) => (
                          <label key={u.id}>
                            <input
                              type="checkbox"
                              checked={draft.units.includes(u.id)}
                              onChange={() => toggle('units', u.id)}
                            />
                            <span>
                              {assetName15(s, sc, u.id)} · {realmName15(sc, u.realmId)}
                            </span>
                          </label>
                        ))}
                      </div>
                    </>
                  )}
                  {spellId === 'summoning' && (
                    <div className="sierra-spell-checks" role="group" aria-label="Summoned units">
                      {SUMMONING_TYPES15.map((t) => (
                        <label key={t.type}>
                          <input
                            type="checkbox"
                            disabled={(spell?.level ?? 0) < t.minimumLevel}
                            checked={draft.summonTypes.includes(t.type)}
                            onChange={() => toggle('summonTypes', t.type)}
                          />
                          <span>
                            {sc.units.find((u) => u.id === t.type)?.name ?? 'Monster unit'} · level{' '}
                            {t.minimumLevel}+
                          </span>
                        </label>
                      ))}
                    </div>
                  )}
                  {spellId === 'transport' && (
                    <>
                      <label>
                        Destination (own Source)
                        <select
                          value={draft.destination}
                          onChange={(e) => change({ destination: e.target.value })}
                        >
                          <option value="">Choose a province</option>
                          {[
                            ...new Set(
                              held
                                .filter((h) => h.type === 'source' && h.provinceId !== province)
                                .map((h) => h.provinceId),
                            ),
                          ].map((id) => (
                            <option key={id} value={id}>
                              {provinceName15(sc, id)}
                            </option>
                          ))}
                        </select>
                      </label>
                      {staff && (
                        <label>
                          <input
                            type="checkbox"
                            checked={draft.useStaff}
                            disabled={!staff.castAvailable}
                            onChange={(e) => change({ useStaff: e.target.checked })}
                          />
                          Use Corgandal’s Staff ·{' '}
                          {staff.remainingCharges === null
                            ? 'charges unknown; unavailable'
                            : `${staff.remainingCharges} charge(s)`}
                        </label>
                      )}
                    </>
                  )}
                  {['stronghold', 'raze'].includes(spellId) && (
                    <label>
                      {spellId === 'raze' ? 'Castle to raze' : 'Fort to improve'}
                      <select value={draft.fort} onChange={(e) => change({ fort: e.target.value })}>
                        <option value="">
                          {spellId === 'stronghold' ? 'Create a wizard tower' : 'Choose a castle'}
                        </option>
                        {forts.map((f) => (
                          <option key={f.id} value={f.id}>
                            {assetName15(s, sc, f.id)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {spellId === 'raze' && (
                    <label>
                      Castle levels to remove
                      <input
                        type="number"
                        min="1"
                        value={draft.levels}
                        onChange={(e) => change({ levels: Number(e.target.value) })}
                      />
                    </label>
                  )}
                  {['dispel-realm-magic', 'divine-dispel'].includes(spellId) && (
                    <label>
                      Active effect to dispel
                      <select
                        value={draft.effect}
                        onChange={(e) => change({ effect: e.target.value })}
                      >
                        <option value="">Choose an active effect</option>
                        {effects.map((e) => (
                          <option key={e.id} value={e.id}>
                            {sc.spells.find((sp) => sp.id === e.spellId)?.name ?? 'Realm effect'} ·{' '}
                            {provinceName15(sc, e.provinceId)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {effects.length > 0 && (
                    <details>
                      <summary>Active realm effects here</summary>
                      {effects.map((e) => (
                        <p key={e.id}>
                          {sc.spells.find((sp) => sp.id === e.spellId)?.name ?? 'Realm effect'} ·{' '}
                          {e.cast15?.durationVersion === 2
                            ? 'permanent'
                            : e.cast15?.remainingCollections
                              ? 'next eligible collection'
                              : `${Math.max(0, e.expiresTurn - s.turn)} seasonal boundaries remaining`}
                        </p>
                      ))}
                    </details>
                  )}
                  <p>
                    Review Cast calculates the exact GB, RP, access surcharge, resistance and
                    opportunity requirements.
                  </p>
                </fieldset>
              )}
            </fieldset>
          )}
          {!record && (
            <details>
              <summary>Spellbook & casting reference</summary>
              <p>
                Investiture uses the Investiture action. The Spellbook lets you inspect original
                spell descriptions without casting or spending resources.
              </p>
              <button disabled={!model} onClick={() => setInspect('spellbook')}>
                Inspect Caster’s Spellbook
              </button>
            </details>
          )}
          {!!flow.recent.length && (
            <details>
              <summary>Recorded realm magic</summary>
              {flow.recent
                .slice(-5)
                .reverse()
                .map((o) => {
                  const order = o.order;
                  return (
                    <p key={o.id}>
                      <button onClick={() => flow.showResult(o.id)}>
                        View{' '}
                        {order.kind === 'cast-realm'
                          ? sc.spells.find((sp) => sp.id === order.spellId)?.name
                          : 'spell'}{' '}
                        · {o.status}
                      </button>
                    </p>
                  );
                })}
            </details>
          )}
        </div>
      </RealmMagicFrame>
      {inspect === 'spellbook' && model && (
        <CharacterInventory
          key={actor}
          model={model}
          pack={props.pack}
          initialCategory="IC_REALM_SPELL"
          onClose={() => setInspect(undefined)}
          onStatus={() => setInspect('status')}
        />
      )}
      {inspect === 'status' && status && (
        <CharacterStatus
          model={status}
          pack={props.pack}
          onClose={() => setInspect(undefined)}
          onInventory={() => setInspect('spellbook')}
        />
      )}
    </>
  );
}
