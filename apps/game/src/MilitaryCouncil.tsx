import { useMemo, useState } from 'react';
import {
  campaignCharacter,
  goldBars,
  npcPayrollExempt,
  provinceController,
  recruitmentProblem,
  STACK_CAPACITY,
  stackCharacters,
  stackSize,
  strategicStacks,
  type Army,
  type Command,
  type Scenario,
} from '../../../packages/core';
import { BattleCardMiniature, UnitBattleCard } from './UnitBattleCard';
import { cardRealmIndex } from './unit-battlecard-data';
import { legacyMarch } from './legacy-march';
import {
  LegacyPick,
  LegacyTabs,
  NoOrder,
  provinceName,
  useDraft,
  useOrigin,
  type LegacyPanelProps,
} from './LegacyPanel';

type Unit = Scenario['units'][number];

export function MilitaryCouncil(props: LegacyPanelProps & { armyId?: string }) {
  const [inspect, setInspect] = useState<Unit>();
  const { pack, state, scenario } = props;
  const realmIndex = cardRealmIndex(scenario, state.playerRealm);
  const card = (unit: Unit, label: string) => (
    <button
      type="button"
      className="legacy-card"
      aria-label={'Inspect ' + unit.name + ' BattleCard'}
      onClick={() => setInspect(unit)}
    >
      <BattleCardMiniature
        pack={pack}
        profileId={unit.id}
        icon={unit.pc?.icon}
        realmIndex={realmIndex}
      />
      {label}
    </button>
  );
  return (
    <>
      <div className="legacy-panel">
        {props.action === 'muster' ? (
          <Muster {...props} card={card} />
        ) : (
          <Armies {...props} card={card} inspect={setInspect} />
        )}
      </div>
      {inspect && (
        <UnitBattleCard
          pack={pack}
          profile={inspect}
          realmIndex={realmIndex}
          onClose={() => setInspect(undefined)}
        />
      )}
    </>
  );
}

type Card = (unit: Unit, label: string) => React.ReactNode;

function Muster({
  state,
  scenario,
  selected,
  select,
  onDraft,
  card,
}: LegacyPanelProps & { card: Card }) {
  const [unitId, setUnit] = useState('');
  const realm = state.playerRealm;
  // A qualifying local holding can grant muster rights in another sovereign’s province.
  const places = useMemo(() => {
    const pool = scenario.units.filter((u) => u.pc && u.recruitable);
    const local = new Set(
      state.holdings
        .filter((h) => h.realmId === realm && !h.destroyed && !h.contested)
        .map((h) => h.provinceId),
    );
    return state.provinces
      .filter((p) => provinceController(p) === realm || local.has(p.id))
      .map((p) => ({
        p,
        units: pool.filter((u) => !recruitmentProblem(state, scenario, realm, p.id, u.id)),
      }));
  }, [state, scenario, realm]);
  const base = useOrigin(
    selected,
    places.map((x) => x.p.id),
  );
  const place = places.find((x) => x.p.id === base) ?? (!base ? places[0] : undefined);
  const units = place?.units ?? [];
  const unit =
    units.find((u) => u.id === unitId) ?? units.find((u) => u.pc?.icon === 1) ?? units[0];
  const province = place?.p;
  const count = province?.musteredTurn === state.turn ? (province.musteredCount ?? 0) : 0;
  const reason = !province
    ? 'Choose a controlled province or a qualifying holding.'
    : count >= province.level
      ? 'This province has reached its seasonal muster limit.'
      : 'No unit can muster here. Check control, population, local holdings and hostile troops.';
  const location = provinceName(scenario, province?.id ?? selected);
  useDraft(
    onDraft,
    unit && province
      ? { type: 'RecruitUnit', provinceId: province.id, unitType: unit.id }
      : undefined,
    unit ? 'Muster ' + unit.name + ' in ' + location : reason,
    unit ? '+' + unit.upkeep + ' GB/season upkeep' : undefined,
  );
  return (
    <>
      <LegacyPick
        label="Province"
        aria="Muster province"
        value={province?.id ?? ''}
        onChange={select}
        items={places
          .filter(
            (x) => x.units.length || x.p.id === province?.id || provinceController(x.p) === realm,
          )
          .map(({ p, units }) => ({
            id: p.id,
            name:
              provinceName(scenario, p.id) +
              ' · level ' +
              p.level +
              (units.length ? '' : ' · blocked'),
          }))}
        empty={location + ' · no rights'}
      />
      <LegacyPick
        label="Unit"
        aria="Original unit type"
        value={unit?.id ?? ''}
        onChange={setUnit}
        items={units.map((u) => ({
          id: u.id,
          name: u.name + ' · ' + u.cost + ' GB · ' + u.upkeep + ' GB upkeep',
        }))}
      />
      {province && (
        <p>
          {location} · Mustered {count} of {province.level} this season
        </p>
      )}
      {unit?.pc ? (
        <>
          <div className="legacy-line legacy-band">
            {card(unit, 'Inspect BattleCard')}
            <div>
              <strong>{unit.name}</strong> · {unit.pc.race}
              {unit.pc.mercenary && ' mercenary'}
              <p>
                Purchase {unit.cost} GB · Upkeep {unit.upkeep} GB/season
              </p>
            </div>
          </div>
          <table className="legacy-table" aria-label="Battle ratings">
            <thead>
              <tr>
                {['Melee', 'Defence', 'Missile', 'Charge', 'Morale', 'Move'].map((stat) => (
                  <th key={stat}>{stat}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{unit.pc.melee}</td>
                <td>{unit.pc.defense}</td>
                <td>{unit.pc.missile}</td>
                <td>{unit.pc.charge}</td>
                <td>{unit.pc.morale}</td>
                <td>{unit.pc.move}</td>
              </tr>
            </tbody>
          </table>
        </>
      ) : (
        <p className="legacy-reason">{reason}</p>
      )}
    </>
  );
}

type ArmyPanel = LegacyPanelProps & { card: Card; inspect: (unit: Unit) => void; armyId?: string };

function Armies(props: ArmyPanel) {
  const { state, scenario, selected, select } = props;
  const [id, setId] = useState(props.armyId);
  const armies = strategicStacks(state).filter((a) => a.realmId === state.playerRealm);
  const army =
    armies.find((a) => a.id === id) ?? armies.find((a) => a.provinceId === selected) ?? armies[0];
  if (!army)
    return <NoOrder onDraft={props.onDraft} reason="No armies in service. Muster troops first." />;
  const items = armies.map((a, i) => ({
    id: a.id,
    name:
      provinceName(scenario, a.provinceId) +
      ' · Army ' +
      (i + 1) +
      ' · ' +
      stackSize(a) +
      '/' +
      STACK_CAPACITY,
  }));
  return (
    <>
      <LegacyPick
        label="Your army"
        value={army.id}
        items={items}
        onChange={(next) => {
          setId(next);
          select(armies.find((a) => a.id === next)!.provinceId);
        }}
      />
      <ArmyOrders key={army.id} {...props} army={army} armies={armies} items={items} />
    </>
  );
}

function ArmyOrders({
  state,
  scenario,
  onDraft,
  army,
  armies,
  items,
  card,
  inspect,
}: ArmyPanel & {
  army: Army;
  armies: Army[];
  items: { id: string; name: string }[];
}) {
  const [mode, setMode] = useState<'march' | 'split' | 'join' | 'disband'>('march');
  const [selected, setSelected] = useState<string[]>([]);
  const [other, setOther] = useState('');
  const [chosen, setChosen] = useState('');
  const [unitId, setUnit] = useState('');
  const name = (id: string) => provinceName(scenario, id);
  const unit = (id: string) => scenario.units.find((u) => u.id === id)!;
  const march = legacyMarch(state, scenario, army.id)!;
  const destination = march.quotes.has(chosen)
    ? chosen
    : (march.targets[0] ?? [...march.quotes.keys()][0]);
  const quote = destination ? march.quotes.get(destination) : undefined;
  const others = armies.filter(
    (a) =>
      a.id !== army.id &&
      a.provinceId === army.provinceId &&
      stackSize(a) + stackSize(army) <= STACK_CAPACITY,
  );
  const join = others.find((a) => a.id === other) ?? others[0];
  const characters = stackCharacters(state, army);
  const departing = army.units.filter((u) => selected.includes(u.id));
  const officers = characters.filter((c) => selected.includes(c.id));
  const disband = army.units.find((u) => u.id === unitId);
  const exempt = npcPayrollExempt(state, scenario, state.playerRealm);
  const cost = (u: Army['units'][number]) =>
    exempt || u.payroll === 'unpaid' ? 0 : unit(u.type).upkeep;
  const upkeep = goldBars(
    army.units.reduce((total, u) => total + (u.payroll === 'regency' ? 0 : cost(u)), 0),
  );
  const regency = army.units.reduce(
    (total, u) => total + (u.payroll === 'regency' ? cost(u) * 5 : 0),
    0,
  );
  const payroll = (u: Army['units'][number]) =>
    u.payroll === 'unpaid'
      ? 'Unpaid'
      : u.payroll === 'regency'
        ? cost(u) * 5 + ' RP'
        : cost(u) + ' GB';
  const count = departing.length + officers.length;
  const location = name(army.provinceId);
  const armyId = army.id;
  let cmd: Command | undefined,
    label = '',
    note: string | undefined;
  switch (mode) {
    case 'march':
      if (destination) {
        cmd = { type: 'MoveArmy', armyId, destination };
        label =
          destination === army.provinceId
            ? 'Local encounter · ' + location
            : location + ' → ' + name(destination);
        note = quote?.warnings.join(' ');
      } else label = 'No neighbouring provinces.';
      break;
    case 'split':
      if (count && count < stackSize(army)) {
        cmd = {
          type: 'SplitArmy',
          armyId,
          unitIds: departing.map((u) => u.id),
          ...(officers.length ? { characterIds: officers.map((c) => c.id) } : {}),
        };
        label = location + ' · Detach ' + count + ' of ' + stackSize(army);
      } else label = 'Select members to detach. Leave at least one behind.';
      break;
    case 'join':
      if (join) {
        cmd = { type: 'JoinArmies', armyId, otherArmyId: join.id };
        label =
          'Join forces in ' + location + ' · ' + (stackSize(join) + stackSize(army)) + ' members';
      } else label = 'No other friendly army here fits the 15-member limit.';
      break;
    case 'disband':
      if (disband) {
        cmd = { type: 'DisbandUnit', armyId, unitId: disband.id };
        label = 'Disband ' + unit(disband.type).name + ' · ' + disband.strength + '% · ' + location;
        note = 'Remove permanently' + (cost(disband) ? ' · −' + payroll(disband) + '/season' : '');
      } else label = 'Choose a unit to disband.';
  }
  useDraft(onDraft, cmd, label, note);
  const choose = (id: string) =>
    setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  return (
    <>
      <LegacyTabs
        tabs={[
          ['march', 'March'],
          ['split', 'Split'],
          ['join', 'Join'],
          ['disband', 'Disband'],
        ]}
        value={mode}
        onChange={setMode}
      />
      {mode === 'march' && (
        <LegacyPick
          label="Destination"
          aria="March destination"
          value={destination ?? ''}
          onChange={setChosen}
          items={[...march.quotes].map(([id, value]) => ({
            id,
            name:
              (id === army.provinceId ? 'Local encounter' : name(id)) +
              ' · ' +
              (value.problem ? 'blocked' : value.price),
          }))}
        />
      )}
      {mode === 'join' && !!others.length && (
        <LegacyPick
          label="Join another army"
          value={join!.id}
          onChange={setOther}
          items={items.filter((item) => others.some((a) => a.id === item.id))}
        />
      )}
      {!cmd && <p className="legacy-reason">{label}</p>}
      <p className="legacy-band">
        <strong>
          {army.units.length} {army.units.length === 1 ? 'unit' : 'units'} · {characters.length}{' '}
          {characters.length === 1 ? 'character' : 'characters'}
        </strong>
        {' · '}
        {upkeep} GB{regency ? ' + ' + regency + ' RP' : ''}/season
      </p>
      <div className="legacy-list legacy-roster" aria-label="Army roster">
        {army.units.map((u, i) => {
          const profile = unit(u.type);
          return (
            <div
              key={u.id}
              className="legacy-line"
              onContextMenu={(event) => {
                event.preventDefault();
                if (profile.pc) inspect(profile);
              }}
            >
              <label>
                {mode === 'split' && (
                  <input
                    type="checkbox"
                    checked={selected.includes(u.id)}
                    aria-label={'Split ' + profile.name + ' ' + (i + 1)}
                    onChange={() => choose(u.id)}
                  />
                )}
                {mode === 'disband' && (
                  <input
                    type="radio"
                    name="legacy-disband"
                    checked={u.id === unitId}
                    aria-label={'Disband ' + profile.name + ' ' + (i + 1)}
                    onChange={() => setUnit(u.id)}
                  />
                )}
                {profile.name} · {u.strength}% · {payroll(u)}
                {u.blessed && ' · Blessed'}
              </label>
              {profile.pc && card(profile, 'BattleCard')}
            </div>
          );
        })}
        {characters.map((c) => (
          <label key={c.id}>
            {mode === 'split' && (
              <input
                type="checkbox"
                checked={selected.includes(c.id)}
                onChange={() => choose(c.id)}
              />
            )}
            {(c.regentId && campaignCharacter(scenario, c.regentId, state)?.name) || 'Officer'} ·{' '}
            {c.role ?? 'Character'}
          </label>
        ))}
      </div>
    </>
  );
}
