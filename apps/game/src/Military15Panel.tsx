import { CampaignBattlePolicy15 } from './CampaignBattle15';
import { useEffect, useRef, useState } from 'react';
import { SierraActionFrame } from './SierraActionFrame';
import { SierraChoiceList15 } from './SierraChoiceList15';
import {
  militaryActionQuote15,
  militaryDue15,
  playerAuthorization15,
  playerCommandRealm15,
  formatGold,
  goldUnits,
  recruitmentProblem,
  allied,
  fundedUnits15,
  monsterDefinition15,
  monsterProvider15,
  strategicStacks,
  strategicArmy,
  stackSize,
  stackCharacters,
  militaryRoute15,
  hasStrategicItem15,
  pendingEngagements15,
  pillageLoot15,
  pillageCollectionSeason15,
  type MilitaryAction15,
} from '../../../packages/core';
import type { SierraProps15 } from './SierraCampaign15';
import { realmName15, provinceName15 } from './sierra-navigation15';
import { BattleCardMiniature, UnitBattleCard } from './UnitBattleCard';
import { cardRealmIndex } from './unit-battlecard-data';
import { originalAudio } from './audio';
import { CharacterStatus } from './CharacterStatus';
import { characterStatusModel } from './character-status-data';
import { CharacterInventory } from './CharacterInventory';
import { inventoryModel } from './inventory-data';

function MonsterCue({ type }: { type: string }) {
  const stop = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => stop.current?.(), []);
  const monster = monsterDefinition15(type);
  return monster ? (
    <button
      type="button"
      onClick={() => {
        stop.current?.();
        originalAudio.unlock();
        stop.current = originalAudio.recording(monster.sound, 'monster-inspection');
      }}
    >
      Play original creature cue
    </button>
  ) : null;
}

export { DeclareWar15Panel as War15Panel } from './DeclareWar15Panel';

export function Military15Panel(
  props: SierraProps15 & {
    musterOnly?: boolean;
    onClose?: () => void;
    errorMessage?: string;
    initialArmy?: string;
    onArmyChange?: (id: string) => void;
    onInvest: () => void;
    onError: (s: string) => void;
  },
) {
  const { state: s, scenario: sc, overlays: b } = props,
    realm = props.actingRealm ?? playerCommandRealm15(s, sc),
    a = playerAuthorization15(s, sc);
  const stacks = strategicStacks(s);
  const [armyId, setArmy] = useState(
    props.initialArmy ??
      stacks.find((a) => a.realmId === realm && a.provinceId === props.selected)?.id ??
      stacks.find((a) => a.realmId === realm)?.id ??
      '',
  );
  const [destination, setDestination] = useState(''),
    [unitType, setUnitType] = useState(sc.units.find((u) => u.recruitable)?.id ?? ''),
    [selected, setSelected] = useState<string[]>([]),
    [other, setOther] = useState('');
  const armyPages = ['March', 'Troops', 'Support', 'Siege', 'Muster', 'Reports'] as const;
  const [armyPage, setArmyPage] = useState<(typeof armyPages)[number]>('March');
  const musterPage = props.musterOnly || armyPage === 'Muster';
  const provinces = sc.provinces.filter(p => musterPage
    ? s.provinces.some(x => x.id === p.id && x.owner === realm)
    : stacks.some(stack => stack.provinceId === p.id));
  const provincePicker = (
    <label>
      Province
      <select disabled={!provinces.length} value={props.selected} onChange={(e) => props.onSelect(e.target.value)}>
        {!provinces.some(p => p.id === props.selected) && <option value={props.selected} disabled>
          {musterPage ? 'Choose an owned province' : 'Choose a province with troops or characters'}
        </option>}
        {provinces.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  );
  const [mustered, setMustered] = useState(false);
  const [review, setReview] = useState<{
    action: MilitaryAction15;
    gold: ReturnType<typeof militaryActionQuote15>['gold'];
    route?: string;
  } | null>(null);
  const [inspect, setInspect] = useState<{ type: string; unitId?: string } | null>(null);
  const [characterInspection, setCharacterInspection] = useState<string | null>(null);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const status = characterInspection
    ? characterStatusModel(sc, s, realm, { deploymentId: characterInspection }, b)
    : null;
  const inventory =
    characterInspection && inventoryOpen
      ? inventoryModel(sc, s, realm, { deploymentId: characterInspection }, b)
      : null;
  useEffect(() => {
    props.onUnitInspectionChange?.(!!inspect || !!status);
    return () => props.onUnitInspectionChange?.(false);
  }, [!!inspect, !!status, props.onUnitInspectionChange]);
  const army = strategicArmy(s, armyId),
    cp = s.courtActions15!.state;
  const neighbors = sc.provinces.find(p => p.id === army?.provinceId)?.adjacent ?? [];
  const ownSlot = s.domainTurn!.order[s.domainTurn!.cursor] === realm && !cp.awaitingMaintenance;
  useEffect(() => {
    setReview(null);
    setSelected([]);
  }, [s, armyId]);
  useEffect(() => {
    if (props.initialArmy) setArmy(props.initialArmy);
  }, [props.initialArmy]);
  useEffect(() => {
    setMustered(false);
    setDestination(props.selected);
    setReview(null);
  }, [props.selected]);
  // The list follows the moving stack. Retain a longer route only when explicitly picked on the map.
  useEffect(() => {
    setDestination(army?.provinceId ?? '');
    setOther('');
    setReview(null);
  }, [armyId, army?.provinceId]);
  const quote = (action: MilitaryAction15) => {
    try {
      props.onError('');
      const q = militaryActionQuote15(s, sc, realm, action);
      if (!q.funded) throw Error('Available GB do not cover this order.');
      const route =
        action.kind === 'travel'
          ? militaryRoute15(s, sc, realm, action.armyId, action.destination)
              .path.map((id) => provinceName15(sc, id))
              .join(' → ')
          : undefined;
      setReview({ action, gold: q.gold, route });
    } catch (e) {
      props.onError((e as Error).message);
    }
  };
  const problem = (action: MilitaryAction15) => {
    try {
      militaryActionQuote15(s, sc, realm, action);
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  };
  const local = s.provinces.find((p) => p.id === army?.provinceId),
    selectedProvince = s.provinces.find((p) => p.id === props.selected)!;
  const unsupported = army?.units.some((u) => !sc.units.find((p) => p.id === u.type)?.pc) ?? false;
  const due = unsupported
    ? 0n
    : (army?.units.reduce((n, u) => n + militaryDue15(s, sc, army.realmId, u.id), 0n) ?? 0n);
  const order = (request: Parameters<typeof props.issue>[0]) => void props.issue(request);
  const receipts = cp.military?.reports ?? [];
  const content = (
    <div className="sierra-military">
      {(!review || props.musterOnly) && (
        <>
          {!props.musterOnly && (
            <>
              <h3>Armies & Muster</h3>
              <nav className="army-pages" aria-label="Army orders">
                {armyPages.map((page) => (
                  <button
                    key={page}
                    aria-pressed={armyPage === page}
                    onClick={() => {
                      props.onError('');
                      setArmyPage(page);
                    }}
                  >
                    {page}
                    {page === 'Reports' && pendingEngagements15(s).length > 0 ? ' •' : ''}
                  </button>
                ))}
              </nav>
              {armyPage === 'March' && <CampaignBattlePolicy15 {...props} />}
            </>
          )}
          {musterPage && (
            <>
              {(!props.musterOnly || !review) && (
                <fieldset disabled={props.busy || !ownSlot}>
                  <legend>Muster at {provinceName15(sc, props.selected)}</legend>
                  {props.musterOnly ? (
                    <div className="sierra-linked-lists">
                      <SierraChoiceList15
                        label="Province"
                        value={props.selected}
                        onChange={props.onSelect}
                        choices={s.provinces
                          .filter((p) => p.owner === realm)
                          .map((p) => ({
                            id: p.id,
                            label: provinceName15(sc, p.id),
                            detail: `Province level ${p.level}`,
                          }))}
                      />
                      <SierraChoiceList15
                        label="Troops"
                        pageSize={3}
                        value={unitType}
                        onChange={(id) => {
                          setUnitType(id);
                          setReview(null);
                          setMustered(false);
                        }}
                        choices={sc.units
                          .filter(
                            (u) =>
                              u.pc &&
                              (u.recruitable ||
                                (monsterDefinition15(u.id) && monsterProvider15(s, sc, realm))),
                          )
                          .map((u) => ({
                            id: u.id,
                            label: u.name,
                            detail: `${u.cost} GB`,
                            reason: problem({
                              kind: 'muster',
                              provinceId: props.selected,
                              unitType: u.id,
                            }),
                          }))}
                      />
                    </div>
                  ) : (
                    <>
                      {provincePicker}
                      <label>
                        Troop type
                        <select
                          value={unitType}
                          onChange={(e) => {
                            setUnitType(e.target.value);
                            setReview(null);
                          }}
                        >
                          {sc.units
                            .filter(
                              (u) =>
                                u.pc &&
                                (u.recruitable ||
                                  (monsterDefinition15(u.id) && monsterProvider15(s, sc, realm))),
                            )
                            .map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name} · {u.cost} GB
                                {monsterDefinition15(u.id) ? ' · Monster pact (1.5)' : ''}
                              </option>
                            ))}
                        </select>
                      </label>
                    </>
                  )}
                  {monsterDefinition15(unitType) && (
                    <p>
                      Birthright 1.5 monster pact: one of each type per season, at most two standing
                      units of each type. Muster also pays the first season’s support (
                      {monsterDefinition15(unitType)!.upkeepGB} GB). Future support is paid at
                      Maintenance.
                    </p>
                  )}
                  <p>
                    {recruitmentProblem(s, sc, realm, props.selected, unitType) ??
                      (monsterDefinition15(unitType)
                        ? 'This province meets the Birthright 1.5 monster-pact conditions.'
                        : 'This province meets the original recruitment conditions.')}{' '}
                    Seasonal muster:{' '}
                    {selectedProvince.musteredTurn === s.turn
                      ? (selectedProvince.musteredCount ?? 0)
                      : 0}
                    /{selectedProvince.level}.
                  </p>
                  {!props.musterOnly && (
                    <button
                      onClick={() =>
                        quote({ kind: 'muster', provinceId: props.selected, unitType })
                      }
                    >
                      Review Muster
                    </button>
                  )}
                  {hasStrategicItem15(s, a.characterId, 111) && (
                    <>
                      <button
                        onClick={() =>
                          quote({ kind: 'chalice-muster', provinceId: props.selected })
                        }
                      >
                        Raise Skeleton · Chalice of the Dead · 1 GB
                      </button>
                      <p>
                        Chalice of the Dead: one Skeleton per domain-action round in your own
                        province, for 1 GB. It counts toward the seasonal muster limit; Skeletons
                        have no native upkeep.
                      </p>
                    </>
                  )}
                </fieldset>
              )}
              <button type="button" onClick={() => setInspect({ type: unitType })}>
                <BattleCardMiniature
                  pack={props.pack}
                  profileId={unitType}
                  icon={sc.units.find((p) => p.id === unitType)?.pc?.icon}
                  realmIndex={cardRealmIndex(sc, realm)}
                />
                Inspect BattleCard
              </button>
              <MonsterCue key={unitType} type={unitType} />
            </>
          )}
          {!musterPage && armyPage !== 'Reports' && (
            <>
              <div className="army-pickers">
                {provincePicker}
                <label>
                  Army
                  <select
                    value={armyId}
                    onChange={(e) => {
                      setArmy(e.target.value);
                      props.onArmyChange?.(e.target.value);
                      setOther('');
                    }}
                  >
                    <option value="">Choose an army</option>
                    {stacks
                      .filter(
                        (a) =>
                          a.realmId === realm ||
                          a.provinceId === props.selected ||
                          a.id === props.initialArmy,
                      )
                      .map((a, i) => (
                        <option key={a.id} value={a.id}>
                          {i + 1}. {realmName15(sc, a.realmId)} · {provinceName15(sc, a.provinceId)}{' '}
                          · {stackSize(a)} / 15
                        </option>
                      ))}
                  </select>
                </label>
              </div>
              {army && (
                <>
                  <p>
                    <strong>{provinceName15(sc, army.provinceId)}</strong> · Sovereignty:{' '}
                    {realmName15(sc, local!.owner)} · Occupation:{' '}
                    {local!.occupiedBy ? realmName15(sc, local!.occupiedBy) : 'none'} ·{' '}
                    {army.units.length} {army.units.length === 1 ? 'unit' : 'units'} ·{' '}
                    {!!army.characterIds?.length && <>{army.characterIds.length} companions · </>}
                    Upkeep {formatGold(goldUnits(due))}
                    {unsupported
                      ? ' · Original-profile warfare is unavailable for this preserved legacy unit type.'
                      : ''}
                    {army.retreatedTurn === s.turn ? ' · Regrouping until next season' : ''}
                  </p>
                  {armyPage === 'March' && (
                    <fieldset
                      className="march-orders"
                      disabled={props.busy || !ownSlot || army.realmId !== realm}
                    >
                      <legend>Movement</legend>
                      <label>
                        Destination
                        <select
                          value={destination}
                          onChange={(e) => {
                            setDestination(e.target.value);
                            setReview(null);
                          }}
                        >
                          <option value={army.provinceId}>
                            Choose a neighbor or click the map
                          </option>
                          {destination && destination !== army.provinceId && !neighbors.includes(destination) && (
                            <option value={destination}>{provinceName15(sc, destination)} · map selection</option>
                          )}
                          {sc.provinces
                            .filter((p) => neighbors.includes(p.id))
                            .sort((a, b) => a.name.localeCompare(b.name, 'en'))
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                        </select>
                      </label>
                      <p>
                        {destination === army.provinceId
                          ? 'Choose a destination to see the route and price.'
                          : (problem({ kind: 'travel', armyId, destination }) ??
                            (() => {
                              const r = militaryRoute15(s, sc, realm, armyId, destination);
                              return `Route: ${r.path.map((id) => provinceName15(sc, id)).join(' → ')} · ${formatGold(r.gold)}. Characters travel with this stack.`;
                            })())}
                      </p>
                      <button
                        disabled={destination === army.provinceId}
                        onClick={() => quote({ kind: 'travel', armyId, destination })}
                      >
                        Review March
                      </button>
                      <button
                        disabled={destination === army.provinceId}
                        onClick={() => quote({ kind: 'withdraw', armyId, destination })}
                      >
                        Review Withdrawal
                      </button>
                      <p>
                        Marching costs GB and uses no domain action. Hostile encounters resolve
                        after all domains act.
                      </p>
                    </fieldset>
                  )}
                  {armyPage === 'Troops' && (
                    <div className="army-roll">
                      <table>
                        <thead>
                          <tr>
                            <th>Select</th>
                            <th>Troops</th>
                            <th>Strength</th>
                            <th>Ratings</th>
                          </tr>
                        </thead>
                        <tbody>
                          {stackCharacters(s, army).map((c) => (
                            <tr
                              key={c.id}
                              data-character-id={c.id}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                setInventoryOpen(false);
                                setCharacterInspection(c.id);
                              }}
                            >
                              <td>
                                <input
                                  type="checkbox"
                                  aria-label={`Select ${sc.regents?.find((r) => r.id === c.regentId)?.name ?? c.id}`}
                                  checked={selected.includes(c.id)}
                                  onChange={(e) =>
                                    setSelected(
                                      e.target.checked
                                        ? [...selected, c.id]
                                        : selected.filter((id) => id !== c.id),
                                    )
                                  }
                                />
                              </td>
                              <td>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInventoryOpen(false);
                                    setCharacterInspection(c.id);
                                  }}
                                >
                                  {sc.regents?.find((r) => r.id === c.regentId)?.name ??
                                    'Character'}{' '}
                                  · Character Status
                                </button>
                              </td>
                              <td>{c.role ?? 'Character'}</td>
                              <td>{sc.regents?.find((r) => r.id === c.regentId)?.class}</td>
                            </tr>
                          ))}
                          {army.units.map((u) => {
                            const p = sc.units.find((p) => p.id === u.type)!;
                            const icon = u.nativeIcon ?? p.pc?.icon;
                            return (
                              <tr
                                key={u.id}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  setInspect({ type: p.id, unitId: u.id });
                                }}
                              >
                                <td>
                                  <input
                                    aria-label={`Select ${p.name} ${u.id}`}
                                    type="checkbox"
                                    checked={selected.includes(u.id)}
                                    onChange={(e) =>
                                      setSelected(
                                        e.target.checked
                                          ? [...selected, u.id]
                                          : selected.filter((id) => id !== u.id),
                                      )
                                    }
                                  />
                                </td>
                                <td>
                                  <BattleCardMiniature
                                    pack={props.pack}
                                    profileId={p.id}
                                    icon={icon}
                                    realmIndex={cardRealmIndex(sc, army.realmId)}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setInspect({ type: p.id, unitId: u.id })}
                                  >
                                    {p.name} · Inspect
                                  </button>
                                  {u.blessed ? ' · Blessed' : ''}
                                </td>
                                <td>{u.strength}%</td>
                                <td>
                                  Melee {p.pc?.melee} · Defence {p.pc?.defense} · Morale{' '}
                                  {p.pc?.morale} · Move {p.pc?.move}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {armyPage !== 'March' && (
                    <fieldset
                      className="stack-commands"
                      disabled={props.busy || !ownSlot || army.realmId !== realm}
                    >
                      {armyPage === 'Support' && (
                        <>
                          <legend>Army upkeep</legend>
                          <button disabled={!due} onClick={() => quote({ kind: 'fund', armyId })}>
                            Review GB Upkeep Funding
                          </button>
                          <button
                            disabled={!army.units.length || s.domainTurn!.round !== 3}
                            onClick={() => quote({ kind: 'fund', armyId, coverage: 'next' })}
                          >
                            Review Next-Season GB Support
                          </button>
                          <p>
                            Current funding covers only this season’s unpaid upkeep. Final-round
                            advance support prepays next season’s unit upkeep and, when occupied,
                            its 1 GB occupation fee. RP payroll remains at Maintenance after
                            collection.
                          </p>
                        </>
                      )}
                      {armyPage === 'Troops' && (
                        <>
                          <button
                            disabled={!selected.length || selected.length === stackSize(army)}
                            onClick={() =>
                              quote({
                                kind: 'split',
                                armyId,
                                unitIds: selected.filter((id) =>
                                  army.units.some((u) => u.id === id),
                                ),
                                characterIds: selected.filter((id) =>
                                  army.characterIds?.includes(id),
                                ),
                              })
                            }
                          >
                            Form separate army
                          </button>
                          <button
                            disabled={
                              selected.length !== 1 || !army.units.some((u) => u.id === selected[0])
                            }
                            onClick={() => quote({ kind: 'disband', armyId, unitId: selected[0]! })}
                          >
                            Disband selected unit
                          </button>
                          <label>
                            Merge with
                            <select value={other} onChange={(e) => setOther(e.target.value)}>
                              <option value="">Choose a co-located army</option>
                              {stacks
                                .filter(
                                  (a) =>
                                    a.id !== army.id &&
                                    a.realmId === realm &&
                                    a.provinceId === army.provinceId,
                                )
                                .map((a) => (
                                  <option key={a.id} value={a.id}>
                                    {a.units.length} units / {a.characterIds?.length ?? 0}{' '}
                                    characters ·{' '}
                                    {a.units
                                      .map((u) => sc.units.find((p) => p.id === u.type)?.name)
                                      .join(', ')}
                                  </option>
                                ))}
                            </select>
                          </label>
                          <button
                            disabled={!other}
                            onClick={() => quote({ kind: 'join', armyId, otherArmyId: other })}
                          >
                            Review Merge
                          </button>
                        </>
                      )}
                      {armyPage === 'Siege' && (
                        <>
                          <legend>Siege & Occupation</legend>
                          {s.fortifications
                            ?.filter(
                              (f) =>
                                f.provinceId === army.provinceId &&
                                f.level > 0 &&
                                !allied(s, realm, f.realmId),
                            )
                            .map((f) => (
                              <p key={f.id}>
                                {f.kind === 'castle' ? 'Castle' : 'Wizard tower'} ·{' '}
                                {realmName15(sc, f.realmId)} · Level {f.level}
                                <button
                                  onClick={() => quote({ kind: 'besiege', armyId, fortId: f.id })}
                                >
                                  Review Siege
                                </button>
                              </p>
                            ))}
                          <p>
                            A valid funded besieging force reduces a hostile fort by one level at
                            the seasonal boundary. Repeated clicks do not cause repeated damage.
                          </p>
                          {local?.owner === realm && !local.occupiedBy && (
                            <button
                              onClick={() => quote({ kind: 'occupy-own', provinceId: local.id })}
                            >
                              Review Occupy Own Province · 1 GB this season
                            </button>
                          )}
                          {local?.owner === realm && local.occupiedBy === realm && (
                            <button
                              onClick={() => quote({ kind: 'release-own', provinceId: local.id })}
                            >
                              Release Own Occupation
                            </button>
                          )}
                          {local?.occupiedBy === realm &&
                            (() => {
                              const staged = cp.military?.pillages?.find(
                                (x) =>
                                  x.provinceId === local.id &&
                                  x.collectionSeason === pillageCollectionSeason15(s) &&
                                  x.status !== 'lapsed',
                              );
                              const projected = pillageLoot15(
                                fundedUnits15(s, sc, b, realm, local.id).length,
                                local.level,
                              );
                              return (
                                <>
                                  <button
                                    disabled={!!staged}
                                    onClick={() => quote({ kind: 'pillage', provinceId: local.id })}
                                  >
                                    {staged
                                      ? 'Pillage Staged'
                                      : `Review Pillage · projected loot ${formatGold(projected.loot)}`}
                                  </button>
                                  <p>
                                    Pillage takes effect at the next Maintenance: Severe-equivalent
                                    loot for {projected.units} occupying unit(s), replacing this
                                    province’s tax, then −1 province level and −1 loyalty. Law,
                                    Guild and Temple above the new level shrink; Sources are
                                    untouched.
                                  </p>
                                </>
                              );
                            })()}
                          {local?.occupiedBy === realm && (
                            <>
                              <button
                                disabled={cp.politics!.occupationFunding.some(
                                  (f) =>
                                    f.realmId === realm &&
                                    f.provinceId === local.id &&
                                    f.season === s.turn,
                                )}
                                onClick={() =>
                                  order({
                                    type: 'Court15',
                                    request: {
                                      kind: 'fund-occupation',
                                      authorization: a,
                                      provinceId: local.id,
                                    },
                                  })
                                }
                              >
                                Pay Occupation Support · 1 GB
                              </button>
                              <button
                                onClick={() =>
                                  order({
                                    type: 'Court15',
                                    request: {
                                      kind: 'prepare-occupation',
                                      authorization: a,
                                      provinceId: local.id,
                                      unitIds: fundedUnits15(s, sc, b, realm, local.id),
                                    },
                                  })
                                }
                              >
                                Prepare Funded Occupation
                              </button>
                              {local.owner !== realm && (
                                <button
                                  onClick={() => {
                                    props.onSelect(local.id);
                                    props.onInvest();
                                  }}
                                >
                                  Investiture
                                </button>
                              )}
                            </>
                          )}
                        </>
                      )}
                    </fieldset>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
      {review && (
        <div className="br15-order-result" role="status">
          <h4>Confirm Military Order</h4>
          {review.route && <p>{review.route}</p>}
          <p>
            {
              (
                {
                  muster:
                    'Muster ' +
                    (sc.units.find((u) => u.id === unitType)?.name ?? 'troops') +
                    ' in ' +
                    provinceName15(sc, props.selected),
                  'chalice-muster': 'Raise one Skeleton with the Chalice of the Dead',
                  'native-muster': 'Original special muster',
                  'occupy-own': 'Occupy your own province with its funded garrison',
                  'release-own': 'End your own-province occupation',
                  pillage: 'Stage pillage for the next Maintenance collection',
                  march:
                    'March; any hostile encounter is fought after every domain acts this round',
                  travel:
                    'March along this route. Any battle follows the last domain’s action this round',
                  withdraw: 'Withdraw and regroup',
                  split: 'Split selected units',
                  join: 'Merge armies',
                  disband: 'Permanently disband this unit',
                  fund:
                    review.action.kind === 'fund' && review.action.coverage === 'next'
                      ? 'Prepay next-season unit and occupation support'
                      : 'Fund this season’s upkeep',
                  besiege: 'Maintain a seasonal siege',
                } as const
              )[review.action.kind]
            }{' '}
            · {formatGold(review.gold)}.{' '}
            {review.action.kind === 'march' || review.action.kind === 'travel'
              ? 'Casualties and retreats persist. Sovereignty requires separate Investiture.'
              : review.action.kind === 'occupy-own'
                ? 'Your troops count as Law for loyalty; this province yields no provincial Regency while occupied.'
                : ''}
          </p>
          <button
            disabled={props.busy}
            onClick={() =>
              void props
                .issue({
                  type: 'Court15',
                  request: { kind: 'military', authorization: a, action: review.action },
                })
                .then((ok) => {
                  if (ok) {
                    setReview(null);
                    setMustered(!!props.musterOnly);
                  }
                })
            }
          >
            Confirm Order
          </button>
          <button onClick={() => setReview(null)}>
            {props.musterOnly ? 'Edit muster' : 'Cancel'}
          </button>
        </div>
      )}
      {!review && (props.musterOnly ? mustered : armyPage === 'Reports') && (
        <>
          {!props.musterOnly && <h3>Battle & Military Reports</h3>}
          {!props.musterOnly && pendingEngagements15(s).length > 0 && (
            <div className="br15-order-result" role="status">
              <h4>Troops are on the march</h4>
              {pendingEngagements15(s).map((e) => (
                <p key={e.id}>
                  {realmName15(sc, e.realmId)} has entered {provinceName15(sc, e.provinceId)}. The
                  battle is fought after every domain has acted this round.
                </p>
              ))}
            </div>
          )}
          {receipts
            .slice(props.musterOnly ? -1 : -12)
            .reverse()
            .map((r) => (
              <div className="br15-order-result" key={r.id}>
                <strong>
                  {realmName15(sc, r.realmId)} ·{' '}
                  {r.kind === 'march' || r.kind === 'travel'
                    ? 'March'
                    : r.kind === 'encounter'
                      ? 'Encounter'
                      : r.kind === 'controller-march'
                        ? 'Monsters on the march'
                        : r.kind === 'pillage' || r.kind === 'pillage-result'
                          ? 'Pillage'
                          : r.kind === 'occupy-own' || r.kind === 'release-own'
                            ? 'Own occupation'
                            : r.kind === 'summon'
                              ? 'Summoned troops'
                              : r.kind === 'transport'
                                ? 'Transport'
                                : r.kind === 'withdraw'
                                  ? 'Withdrawal'
                                  : r.kind === 'fund'
                                    ? 'Military funding'
                                    : r.kind === 'besiege' || r.kind === 'siege-result'
                                      ? 'Siege'
                                      : ['muster', 'chalice-muster', 'native-muster'].includes(
                                            r.kind,
                                          )
                                        ? 'Muster'
                                        : 'Army organization'}
                </strong>
                <p>
                  {r.from ? provinceName15(sc, r.from) : ''}
                  {r.to && r.to !== r.from ? ` → ${provinceName15(sc, r.to)}` : ''} · Paid{' '}
                  {formatGold(r.gold)}
                </p>
                {r.entries.map((e, i) => (
                  <p key={i}>{militaryReportText15(e, sc)}</p>
                ))}
              </div>
            ))}
          {!props.musterOnly && !receipts.length && !pendingEngagements15(s).length && (
            <p>No military orders or battles recorded.</p>
          )}
        </>
      )}
      {inventory ? (
        <CharacterInventory
          key={inventory.id}
          model={inventory}
          pack={props.pack}
          busy={props.busy}
          onStatus={() => setInventoryOpen(false)}
          onClose={() => setCharacterInspection(null)}
          onItemOperation={(instanceId, operation) =>
            props.issue({
              type: 'Court15',
              request: {
                kind: 'strategic-item',
                instanceId,
                operation,
                authorization: playerAuthorization15(s, sc, realm, inventory.id),
              },
            })
          }
        />
      ) : (
        status && (
          <CharacterStatus
            key={status.id}
            model={status}
            pack={props.pack}
            onClose={() => setCharacterInspection(null)}
            onInventory={() => {
              if (status.own && status.inventory.permitted) setInventoryOpen(true);
            }}
          />
        )
      )}
      {inspect && sc.units.find((p) => p.id === inspect.type)?.pc && (
        <UnitBattleCard
          profile={sc.units.find((p) => p.id === inspect.type)!}
          pack={props.pack}
          completion
          realmIndex={cardRealmIndex(
            sc,
            s.armies.find((a) => a.units.some((u) => u.id === inspect.unitId))?.realmId ?? realm,
          )}
          unit={s.armies.flatMap((a) => a.units).find((u) => u.id === inspect.unitId)}
          onClose={() => setInspect(null)}
        />
      )}
    </div>
  );
  return props.musterOnly ? (
    <SierraActionFrame
      pack={props.pack}
      title="Muster Troops"
      onClose={props.onClose}
      resources={
        <div className="sierra-price">
          <span>Treasury · {formatGold(s.realms.find((r) => r.id === realm)!.treasury)}</span>
          {review && <strong>Cost · {formatGold(review.gold)}</strong>}
        </div>
      }
      error={props.errorMessage}
      cancelDisabled={props.busy}
      primary={{
        label: 'Review Muster',
        onClick: () => quote({ kind: 'muster', provinceId: props.selected, unitType }),
        disabled:
          props.busy ||
          !ownSlot ||
          !!review ||
          !!problem({ kind: 'muster', provinceId: props.selected, unitType }),
      }}
    >
      {content}
    </SierraActionFrame>
  ) : (
    content
  );
}
export function militaryReportText15(
  e: { code: string; data: Record<string, string | number | boolean> },
  sc: SierraProps15['scenario'],
) {
  const p = typeof e.data.province === 'string' ? provinceName15(sc, e.data.province) : '';
  if (e.code === 'battle.auto-only') return `Auto-resolution at ${p}: ${e.data.reason}`;
  if (e.code.startsWith('battle.'))
    return `${e.code === 'battle.won' ? 'Victory' : 'Defeat'} at ${p}. Attacker casualties ${e.data.attackerLoss}%; defender casualties ${e.data.defenderLoss}%.`;
  if (e.code === 'army.retreated')
    return `Retreat from ${p} to ${provinceName15(sc, String(e.data.destination))}.`;
  if (e.code === 'army.trapped') return `The trapped army at ${p} was destroyed.`;
  if (e.code === 'province.occupied')
    return `Military occupation established at ${p}; legal sovereignty is unchanged.`;
  if (e.code === 'province.liberated') return `${p} liberated.`;
  if (e.code === 'army.moved') return `Troops reached ${p}.`;
  if (e.code === 'army.engaged')
    return `Troops entered ${p}; the encounter awaits the end of the round.`;
  if (e.code === 'province.self-occupied') return `Own-province occupation established at ${p}.`;
  if (e.code === 'province.pillage-staged')
    return `Pillage of ${p} staged for the next Maintenance.`;
  if (e.code === 'province.pillaged')
    return `${p} pillaged by ${e.data.units} unit(s); province level is now ${e.data.level}.`;
  if (e.code === 'unit.summoned')
    return `${sc.units.find((u) => u.id === e.data.unit)?.name ?? 'Troops'} raised at ${p}.`;
  if (e.code === 'army.transported')
    return `${e.data.units} unit(s) transported from ${p} to ${provinceName15(sc, String(e.data.destination))}.`;
  if (e.code === 'fort.besieged') return `${p}: besieged fort reduced to level ${e.data.level}.`;
  if (e.code === 'fort.siege-started')
    return `Siege at ${p} will resolve at the seasonal boundary while a sufficient funded force remains.`;
  if (e.code === 'unit.recruited')
    return `${sc.units.find((u) => u.id === e.data.unit)?.name ?? 'Troops'} mustered at ${p}.`;
  if (e.code === 'unit.disbanded') return `Unit disbanded at ${p}.`;
  if (e.code === 'occupation.ended') return `Occupation ended at ${p}.`;
  return 'Military control updated.';
}
