import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { checkAttachments } from '../../../packages/core/tactical-commanders';
import {
  COMBAT_PROFILES,
  combatFigureCount,
  type CombatUnit,
} from '../../../packages/core/tactical-combat';
import type { BattlefieldView } from '../../../packages/rendering/battlefield-view';
import {
  terrainAt,
  tacticalLayout,
  tacticalScenes,
  type TacticalSceneId,
} from '../../../packages/core/tactical-terrain';
import { terrainEffect, terrainLabel } from './BattlefieldTerrainOrders';
import { CommanderSetup, loadReviewCompany, type ReviewCompany } from './BattlefieldCommanders';
import type { CampaignLabels15 } from './campaign-battle-units15';
import { battleOutcome, battleReadiness, StrengthBar } from './BattlefieldStatus';
import {
  advancedCombatReviewEncounter,
  characterCombatReviewEncounter,
  combatReviewEncounter,
  reviewArmies,
  reviewArmiesFromEncounter,
  reviewSlotCell,
  rosterCombatReviewEncounter,
  tacticalSceneNames,
  terrainCombatReviewEncounter,
  type FieldBattle,
  type ReviewArmies,
  type RosterBattle,
  type RosterSlot,
} from '../../../packages/world-data/tactical-review';

const sides = ['home', 'away'] as const;
const sideName = { home: 'Home', away: 'Away' };
const lanes = ['Centre', 'Left', 'Right', 'Inner left'];
const families = ['plains', 'woodland', 'mountains', 'swamp'] as const;
const familyName = { plains: 'Plains', woodland: 'Woodland', mountains: 'Mountains', swamp: 'Swamp' };
const traits = {
  'vs-cavalry': '+1 attack against mounted units.',
  'missile-vs-cavalry': '+1 missile against mounted units.',
  'vs-pikes-irreg': '+1 attack against pikes and irregulars.',
  'melee-vs-pikes-irreg': '+1 melee against pikes and irregulars.',
  pikemen: 'Cancels charges. +1 attack and defense against mounted units.',
  'ignore-rf-by-magic': 'Resists magical fallback and rout.',
  'ignore-rf-except-magic': 'Resists nonmagical fallback and rout.',
  'ignore-terrain': '',
  nobonus: '',
};
const unitName = (unit: CombatUnit) =>
  `${sideName[unit.side]} ${unit.id.at(-1)} · ${COMBAT_PROFILES[unit.strategicIcon]!.label}`;

function ArmySetup({
  encounter,
  company,
  setCompany,
  close,
  start,
}: {
  encounter: RosterBattle | FieldBattle;
  company?: ReviewCompany;
  setCompany: (company: ReviewCompany) => void;
  close: () => void;
  start: (next: RosterBattle | FieldBattle) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [armies, updateArmies] = useState(() => reviewArmiesFromEncounter(encounter));
  const [attachments, setAttachments] = useState(() =>
    encounter.version === 6 || encounter.version === 7 ? encounter.attachments ?? [] : [],
  );
  const [officers, setOfficers] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!officers || company) return;
    let active = true;
    setError('');
    loadReviewCompany().then(
      (roster) => { if (active) setCompany(roster); },
      (reason) => { if (active) setError(String(reason)); },
    );
    return () => { active = false; };
  }, [officers, company, setCompany]);
  const setArmies = (next: ReviewArmies) => {
    updateArmies(next);
    if (encounter.version !== 6 && encounter.version !== 7) return;
    const hosts = rosterCombatReviewEncounter(next).units;
    setAttachments(previous => previous.filter(a => hosts.some(u => u.id === a.unit)));
  };
  const [seed, setSeed] = useState(String(encounter.seed));
  const [scene, setScene] = useState(encounter.version !== 4 ? encounter.scene : undefined);
  const family = scene && families.find((f) => tacticalScenes(f).includes(scene));
  const layout = scene && tacticalLayout(scene);
  const fielded = sides.every((side) => armies[side].some((slot) => slot && !slot.reserve));
  const distinct = sides.every((side) => {
    const cells = armies[side].flatMap((slot, i) =>
      slot && !slot.reserve ? [slot.cell ?? reviewSlotCell(side, i)] : [],
    );
    return new Set(cells).size === cells.length;
  });
  const qualified = useMemo(() => attachments.length
    ? checkAttachments(rosterCombatReviewEncounter(armies).units, attachments)
    : encounter.version !== 6,
  [armies, attachments, encounter.version]);
  const valid = fielded && distinct && qualified;
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog className={scene ? 'bf-armies bf-terrain-armies' : 'bf-armies'} ref={dialog} onCancel={close} aria-labelledby="bf-armies-heading">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          if (!scene) return start(rosterCombatReviewEncounter(armies, Number(seed)));
          const base = terrainCombatReviewEncounter(scene, armies, Number(seed));
          if (encounter.version === 7) return start(advancedCombatReviewEncounter(base, attachments));
          start(encounter.version === 6 ? characterCombatReviewEncounter(base, attachments) : base);
        }}
      >
        <div className="bf-army-heading">
          <h2 id="bf-armies-heading">Edit armies</h2>
          {(encounter.version === 6 || encounter.version === 7) && <>
            <button type="button" aria-pressed={!officers} onClick={() => setOfficers(false)}>Units &amp; field</button>
            <button type="button" aria-pressed={officers} onClick={(event) => {
              if (event.currentTarget.form?.reportValidity()) setOfficers(true);
            }}>Commanders</button>
          </>}
          {!officers && <>
          <button type="button" onClick={() => setArmies(reviewArmies([5], [8]))}>
            One on one
          </button>
          <button type="button" onClick={() => setArmies(reviewArmies())}>
            Mixed ranks
          </button>
          <button
            type="button"
            onClick={() => setArmies(reviewArmies([25, 27, 28, 29], [8, 3, 26, 7]))}
          >
            Creatures
          </button>
          </>}
        </div>
        {officers && !company ? (
          <p role={error ? 'alert' : 'status'}>{error || 'Reading Anuire character sheets…'}</p>
        ) : officers && company ? (
          <CommanderSetup
            company={company}
            units={rosterCombatReviewEncounter(armies).units}
            attachments={attachments}
            change={setAttachments}
          />
        ) : <>
        {scene && family ? (
          <div className="bf-battlefield-choice">
            <label>
              Terrain family
              <select aria-label="Terrain family" value={family} onChange={(event) =>
                setScene(tacticalScenes(event.target.value as (typeof families)[number])[0]!)
              }>
                {families.map(f => <option key={f} value={f}>{familyName[f]}</option>)}
              </select>
            </label>
            <label>
              Layout
              <select aria-label="Battlefield layout" value={scene}
                onChange={(event) => setScene(event.target.value as TacticalSceneId)}>
                {tacticalScenes(family).map((id) =>
                  <option key={id} value={id}>{tacticalSceneNames[id]} · {id}</option>
                )}
              </select>
            </label>
            <span>Choose a back-row cell or hold a unit in reserve. Lower strength to start damaged.</span>
          </div>
        ) : <p>
          Opposing units start in matching lanes. Set strength below its maximum to test losses
          before battle.
        </p>}
        <div className="bf-army-pair">
          {sides.map((side) => (
            <fieldset key={side} className={side}>
              <legend>
                {sideName[side]} · {side === 'home' ? 'Blue' : 'Red'}
              </legend>
              <div className="bf-army-labels">
                <span>{scene ? 'Unit' : 'Lane and unit'}</span>
                <span>Strength</span>
                <span>{scene ? 'Deployment' : 'Reserve'}</span>
              </div>
              {armies[side].map((slot, i) => {
                const label = `${sideName[side]} ${i + 1}`;
                const stats = slot ? COMBAT_PROFILES[slot.profile]! : null;
                const change = (next: RosterSlot | null) =>
                  setArmies({
                    ...armies,
                    [side]: armies[side].map((prev, n) => (n === i ? next : prev)),
                  });
                return (
                  <div className="bf-army-slot" key={i}>
                    <select
                      aria-label={`${label} unit`}
                      value={slot?.profile ?? 0}
                      onChange={(event) => {
                        const profile = Number(event.target.value);
                        change(
                          profile
                            ? {
                                profile,
                                strength: COMBAT_PROFILES[profile]!.healthy,
                                reserve: slot?.reserve ?? false,
                                cell: slot?.cell,
                              }
                            : null,
                        );
                      }}
                    >
                      <option value="0">Empty lane</option>
                      {Object.entries(COMBAT_PROFILES).map(([icon, p]) => (
                        <option key={icon} value={icon}>
                          {icon.padStart(2, '0')} · {p.label}
                        </option>
                      ))}
                    </select>
                    {slot && stats && (
                      <>
                        <label>
                          <input
                            type="number"
                            aria-label={`${label} strength`}
                            required
                            min={1}
                            max={stats.healthy}
                            value={slot.strength || ''}
                            onChange={(event) =>
                              change({ ...slot, strength: Number(event.target.value) })
                            }
                          />
                          /{stats.healthy}
                        </label>
                        {layout ? (
                          <select
                            aria-label={`${label} deployment`}
                            value={slot.reserve ? 'reserve' : (slot.cell ?? reviewSlotCell(side, i))}
                            onChange={event => change({
                              ...slot,
                              reserve: event.target.value === 'reserve',
                              cell: event.target.value === 'reserve' ? slot.cell : Number(event.target.value),
                            })}
                          >
                            {layout.cells.map((cell, index) =>
                              Math.floor(index / 5) === (side === 'home' ? 0 : 2) &&
                              <option key={index} value={index} disabled={cell.blocked}>
                                {index + 1} · {cell.blocked ? 'Blocked' : terrainLabel[cell[side]]}
                              </option>
                            )}
                            <option value="reserve">Reserve</option>
                          </select>
                        ) : <input
                          type="checkbox"
                          aria-label={`${label} reserve`}
                          checked={slot.reserve}
                          onChange={(event) => change({ ...slot, reserve: event.target.checked })}
                        />}
                      </>
                    )}
                    <div className="bf-army-stats">
                      <b>
                        {i + 1} · {scene ? (slot ? `Type ${stats!.militaryType}` : 'Empty') : lanes[i]}
                      </b>
                      {stats && (
                        <>
                          {' '}
                          · {stats.combatClass} · Morale {stats.morale} · Move {stats.move}
                          <br />
                          Melee {stats.melee} · Missile {stats.missile} · Charge {stats.charge} ·
                          Defense {stats.defense}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </fieldset>
          ))}
        </div>
        </>}
        <div className="bf-army-submit">
          <label>
            Seed{' '}
            <input
              type="number"
              required
              min={0}
              max={4294967295}
              value={seed}
              onChange={(event) => setSeed(event.target.value)}
            />
          </label>
          <span>
            {!fielded ? 'Each side needs a unit on the field.'
              : !distinct ? 'Choose a different deployment cell for each unit.'
              : !qualified ? attachments.length === 0
                ? 'Choose at least one officer in Commanders.'
                : 'Check officer assignments, shared artifacts and spell preparation.'
              : encounter.version === 7 ? 'Starts paused with both AIs on. Commanders are optional.'
              : 'A new battle replaces this review and starts paused.'}
          </span>
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="submit" disabled={!valid}>
            Start battle
          </button>
        </div>
      </form>
    </dialog>
  );
}

type CombatInfo = NonNullable<ReturnType<BattlefieldView['combatInfo']>>;

export function BattlefieldPlans({ info }: { info: CombatInfo }) {
  const manual = !info.homeAi && info.units.some((u) => u.commander);
  return (
    <details className="bf-ai-plans" open={!manual && !info.result?.characters?.length}>
      <summary>AI plans</summary>
      {sides.map((side) => {
        const plan = info.plans?.[side];
        const enabled = side === 'home' ? info.homeAi : info.ai;
        return (
          <section className={side} aria-label={`${sideName[side]} plan`} key={side}>
            <strong>{sideName[side]} · {enabled ? (plan ? `Tick ${plan.tick}` : 'AI on') : 'AI off'}</strong>
            {enabled && plan && (
              <>
                <p>{plan.objective}</p>
                {!plan.orders.length && <div className="bf-plan-order">No new orders</div>}
                {plan.orders.map(({ actor, kind, reason }, i) => {
                  const unit = info.units.find((u) => u.id === actor);
                  return (
                    <div className="bf-plan-order" key={i}>
                      <b title={unit && unitName(unit)}>{unit && `${unit.id.at(-1)} · `}{kind}</b>
                      {' · '}{reason}
                    </div>
                  );
                })}
              </>
            )}
          </section>
        );
      })}
      {!info.result && (info.ai || info.homeAi) && !info.plans?.home && !info.plans?.away && (
        <p>Orders appear here when the battle is running.</p>
      )}
    </details>
  );
}

function UnitDetails({ unit, tick, scene, campaign }: {
  unit: CombatUnit;
  tick: number;
  scene?: TacticalSceneId;
  campaign?: CampaignLabels15;
}) {
  const p = COMBAT_PROFILES[unit.strategicIcon]!;
  const terrain = scene && terrainAt(scene, unit);
  const label = campaign?.get(unit.id);
  return (
    <div className="bf-unit-detail">
      <b>{label?.name ?? unitName(unit)}</b> · Type {p.militaryType}
      {label && <><br />{label.source}{label.blessed && ' · Blessed'}</>}
      <br />
      {p.combatClass} · Morale {unit.morale} · Move {p.move} · Defense {p.defense}
      <br />
      Melee {p.melee} · Missile {p.missile} · Charge {p.charge}
      {unit.charging && unit.strength * 4 >= unit.healthy * 3 && ' active'}
      <br />
      {unit.disposition === 'field' ? `Cell ${unit.cell + 1}` : unit.disposition}
      {unit.edge && ` → ${unit.edge.to + 1}`}
      {' · '}
      {combatFigureCount(unit)} / {p.rows * p.columns} figures
      {unit.readyAt > tick && ` · Cooldown ${((unit.readyAt - tick) / 20).toFixed(1)} s`}
      {unit.rallyAt !== undefined &&
        ` · Rally check in ${((unit.rallyAt - tick) / 20).toFixed(1)} s`}
      {terrain && unit.disposition === 'field' && (
        <><br />{terrainEffect(unit, terrain)}</>
      )}
      {unit.leadership && (unit.leadership.attack || unit.leadership.defense || unit.leadership.melee || unit.leadership.noRout) ? (
        <><br />Leadership · +{unit.leadership.attack} attack · +{unit.leadership.defense} defense
          {unit.leadership.melee > 0 && ` · +${unit.leadership.melee} melee`}
          {unit.leadership.noRout && ' · rout protection'}</>
      ) : null}
      {traits[p.bonus] && (
        <>
          <br />
          {traits[p.bonus]}
        </>
      )}
    </div>
  );
}

export function BattlefieldRosterBattle({
  info,
  view,
  startTerrain,
  company,
  setCompany,
}: {
  info: CombatInfo;
  view: BattlefieldView | null;
  startTerrain: (next: FieldBattle) => void;
  company?: ReviewCompany;
  setCompany: (company: ReviewCompany) => void;
}) {
  const [editor, setEditor] = useState<RosterBattle | FieldBattle>();
  const terrain = info.version >= 5;
  const edit = () => {
    const encounter = view?.combatSnapshot()?.encounter;
    if (encounter?.version !== 4 && encounter?.version !== 5 &&
      encounter?.version !== 6 && encounter?.version !== 7) return;
    view?.setPaused(true);
    setEditor(encounter);
  };
  return (
    <section className="bf-roster-battle">
      <h2>
        {info.version === 7 ? 'Advanced AI' : info.version === 6 ? 'Character battle' : terrain ? 'Terrain battle' : 'Roster battle'} <span>Tick {info.tick} · 20 Hz</span>
      </h2>
      <div className="bf-battle-commands">
        <button onClick={edit} disabled={info.rosterLoading}>
          Edit armies
        </button>
        <button onClick={() => view?.resetCombat()} disabled={info.rosterLoading}>
          Restart battle
        </button>
      </div>
      {editor && (
        <ArmySetup
          encounter={editor}
          company={company}
          setCompany={setCompany}
          close={() => setEditor(undefined)}
          start={(next) => {
            setEditor(undefined);
            if (next.version !== 4) startTerrain(next);
            else void view?.enterCombat(next);
          }}
        />
      )}
      <BattlefieldOrders info={info} view={view} />
    </section>
  );
}

export function BattlefieldOrders({ info, view, campaign }: {
  info: CombatInfo;
  view: BattlefieldView | null;
  campaign?: CampaignLabels15;
}) {
  const terrain = info.version >= 5;
  const group = terrain && info.selectedIds.length > 1;
  const selected = info.units.find((u) => u.id === info.selected);
  const target = info.units.find((u) => u.id === info.target);
  const deploy = selected?.disposition === 'reserve';
  const attack = campaign && target && view?.combatAttackOptions(target.id);
  const ended = !!info.result;
  const log = useRef<HTMLDetailsElement>(null);
  useLayoutEffect(() => {
    // Concession may be below the fold. Open the result at the winner and
    // commitment controls, then leave subsequent scrolling to the player.
    if (ended) log.current?.closest('.bf-sidebar')?.scrollTo(0, 0);
  }, [ended]);
  const actor = (id: string) => campaign?.get(id)?.name ?? id.replace('roster-', '');
  const cells = deploy && view && !ended ? Array.from({ length: 5 }, (_, cell) => ({
    cell, problem: view.combatDeploymentProblem(cell),
  })) : [];
  return (
    <>
      {info.result && !campaign && (
        <div className="bf-combat-result bf-outcome" role="status">
          <strong>{info.result.winner ? `${sideName[info.result.winner]} wins` : 'Draw'}</strong>
          <span>{battleOutcome(info.result.reason)} · {(info.tick / 20).toFixed(1)} s</span>
          {sides.map((side) => {
            const units = info.units.filter((u) => u.side === side);
            const start = units.reduce((n, u) => n + u.initialStrength, 0);
            const remaining = units.reduce((n, u) => n + u.strength, 0);
            return (
              <div key={side}>
                <b>{sideName[side]}</b> · {start - remaining} lost
                <div>{remaining} of {start} strength left</div>
              </div>
            );
          })}
        </div>
      )}
      {!ended && <div className="bf-battle-sides">
        {sides.map((side) => (
          <div className={side} key={side}>
            <label>
              <strong>{sideName[side]}</strong>
              {campaign ? <span>{info.units.filter((u) => u.side === side).length} units</span> : <>
              <input
                type="checkbox"
                aria-label={`${sideName[side]} AI`}
                disabled={ended}
                checked={side === 'home' ? !!info.homeAi : info.ai}
                onChange={(event) =>
                  side === 'home'
                    ? view?.setCombatHomeAi(event.target.checked)
                    : view?.setCombatAi(event.target.checked)
                }
              />
              AI
              </>}
            </label>
            {info.units
              .filter((u) => u.side === side)
              .map((u) => (
                <button
                  key={u.id}
                  aria-label={`Select ${u.id}`}
                  aria-pressed={u === selected || u === target || (terrain && info.selectedIds.includes(u.id))}
                  data-disposition={u.disposition}
                  title={`${campaign?.get(u.id)?.source ?? unitName(u)} · Morale ${u.morale} · ${u.status}`}
                  onClick={(event) => view?.selectCombat(u.id, terrain && event.shiftKey)}
                >
                  <span className="bf-unit-heading">
                    {terrain && u.disposition === 'field' && <em>#{u.cell + 1}</em>}
                    {campaign?.get(u.id)?.slot ?? u.id.at(-1)} · {COMBAT_PROFILES[u.strategicIcon]!.label}
                  </span>
                  {campaign && <small className="bf-unit-source">
                    {campaign.get(u.id)?.source}{campaign.get(u.id)?.blessed && ' · Blessed'}
                  </small>}
                  {u.commander && (
                    <small className="bf-commander-tag">
                      {u.commander.hp ? u.commander.character.name : 'Fallen commander'}
                    </small>
                  )}
                  <StrengthBar unit={u} />
                  <span className="bf-readiness">
                    <b>
                      {u.strength}/{u.healthy}
                    </b>
                    <em>Morale {u.morale}</em>
                    <span>{battleReadiness(u, info.tick)}</span>
                  </span>
                </button>
              ))}
          </div>
        ))}
      </div>}
      {!ended && (
        <>
          {deploy ? (
            <section className="bf-deploy-picker" aria-label="Reserve deployment">
              <strong>Deploy {campaign?.get(selected.id)?.name ?? unitName(selected)}</strong>
              <div>
                {cells.map(({ cell, problem }) => (
                  <button disabled={!!problem} key={cell} title={problem}
                    onClick={() => view?.combatMove(cell)}>Cell {cell + 1}</button>
                ))}
              </div>
              {cells.every((c) => c.problem) && <p>{selected.rallyAt !== undefined
                ? 'Waiting for the unit to rally.' : 'Clear a back-row cell before deploying.'}</p>}
            </section>
          ) : (
            <div className="bf-battle-commands bf-tactical-orders">
              <button disabled={!!campaign && !attack?.engage} onClick={() => view?.combatOrder('engage')} title="Close with the selected enemy">Engage</button>
              <button disabled={!!campaign && !attack?.shoot} onClick={() => view?.combatOrder('shoot')} title="Fire at an adjacent enemy">Shoot</button>
              <button onClick={() => view?.combatOrder('stop')} title="Clear movement orders">{group ? 'Stop group' : 'Stop order'}</button>
              <button onClick={() => view?.combatOrder('withdraw')} title="Withdraw from your back row">To reserves</button>
            </div>
          )}
          {target?.engaged && (
            <strong className="bf-fire-warning">
              Shooting into melee can also damage your engaged unit.
            </strong>
          )}
          {target?.edge && <div>Missile range uses destination cell {target.edge.to + 1}.</div>}
          <div className="bf-order-feedback" role="status" data-accepted={info.message.includes(' accepted at tick ')}>
            {campaign && terrain ? info.message.replace(/ at tick \d+$/, '').replace(/^group-/, 'Group ') : info.message}
          </div>
          {terrain ? (
            <p className="bf-camera-hint">{group
              ? `${info.selectedIds.length} selected for movement. Combat orders apply to Home ${campaign?.get(info.selected)?.slot ?? selected?.id.at(-1)}.`
              : campaign ? 'Shift-click or drag to select a group. Deploy reserves to a free blue back-row cell.'
              : 'Shift-click or drag a box to select a group. Edit armies to change the field.'}</p>
          ) : <details className="bf-combat-destinations">
            <summary>{deploy ? 'Deploy' : 'Move'} to a cell</summary>
            <div className="bf-cell-grid">
              {[10, 11, 12, 13, 14, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4].map((cell) => (
                <button
                  key={cell}
                  onClick={(e) => view?.combatMove(cell, e.shiftKey)}
                  aria-label={`${deploy ? 'Deploy' : 'Move'} to cell ${cell + 1}`}
                >
                  {cell + 1}
                  <small>
                    {info.units
                      .filter((u) => u.cell === cell && u.disposition === 'field')
                      .map((u) => (u.side === 'home' ? 'H' : 'A') + u.id.at(-1))
                      .join(' ') || '·'}
                  </small>
                </button>
              ))}
            </div>
          </details>}
        </>
      )}
      <div className={campaign && !ended ? 'campaign-unit-report' : undefined} style={campaign && !ended ? undefined : {display:'contents'}}>
      {selected && !ended && <UnitDetails unit={selected} tick={info.tick} scene={terrain ? info.scene : undefined} campaign={campaign} />}
      {target && !ended && <UnitDetails unit={target} tick={info.tick} scene={terrain ? info.scene : undefined} campaign={campaign} />}
      {!campaign && <details className="bf-combat-events" open={ended}>
        <summary>Losses by unit</summary>
        <table>
          <thead>
            <tr>
              <th>Unit</th>
              <th>Start</th>
              <th>Lost</th>
              <th>Left</th>
              {info.result?.winner && <th>Kept</th>}
            </tr>
          </thead>
          <tbody>
            {info.units.map((unit) => {
              const result = info.result?.units.find((row) => row.id === unit.id);
              return (
                <tr key={unit.id}>
                  <td>
                    {unitName(unit)}
                    {result?.mergedInto && (
                      <small>Joined {result.mergedInto.replace('roster-', '')}</small>
                    )}
                  </td>
                  <td>{unit.initialStrength}</td>
                  <td>{unit.initialStrength - unit.strength}</td>
                  <td>{unit.strength}</td>
                  {info.result?.winner && <td>{result?.survivingStrength ?? '—'}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
        <p>
          {info.result?.winner
            ? info.result.characters?.length
              ? 'Bodyguards with a surviving officer keep even one remaining point. Other units combine and need at least quarter strength.'
              : 'Kept shows strength after merging survivors and applying the quarter-strength minimum. No campaign changes.'
            : 'Lost counts only strength lost since this battle began.'}
        </p>
      </details>}
      <details className="bf-combat-events" ref={log}>
        <summary>Combat log · {info.events.length} recent</summary>
        <ol>
          {info.events
            .slice()
            .reverse()
            .map((e, i) => (
              <li key={`${e.tick}:${i}`}>
                [{e.tick}] {actor(e.actor)}
                {e.target && ` → ${actor(e.target)}`}
                {' · '}
                {e.detail}
                {e.kind === 'casualty' && ` · ${e.fromFigures} → ${e.toFigures} figures`}
                {e.roll !== undefined && ` · Roll ${e.roll}`}
              </li>
            ))}
        </ol>
      </details>
      </div>
      {!campaign && !ended && (
        <button disabled={info.rosterLoading} onClick={() => view?.retreatCombat()}>
          Concede field (field troops lost)
        </button>
      )}
      {!campaign && (!terrain || info.scene === 'BATLP0') && <button
        disabled={info.rosterLoading}
        onClick={() => void view?.enterCombat(combatReviewEncounter())}
      >
        Start archer v1 skirmish
      </button>}
    </>
  );
}
