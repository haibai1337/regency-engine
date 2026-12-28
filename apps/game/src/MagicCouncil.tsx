import { useEffect, useState } from 'react';
import {
  availableSource,
  bloodlineStrength,
  casterProfile,
  characterEdit,
  inspectLeyLine,
  isTrueWizard,
  leyLineProblem,
  magicalHoldingLevel,
  provincePath,
  rulingRegent,
  sourcePotential,
  type Campaign,
  type Command,
  type Scenario,
} from '../../../packages/core';
import { CharacterPortrait } from './CharacterPortrait';
import { loadInventoryArt, type InventoryArt } from './inventory-art';
import { StrategicImage } from './StrategicArt';
import {
  domainName,
  LegacyPick,
  LegacyTabs,
  LinkedChoices,
  NoOrder,
  provinceName,
  Quantity,
  useBid,
  useDraft,
  useOrigin,
  type LegacyPanelProps,
} from './LegacyPanel';

type Spell = Scenario['spells'][number];
type Effect = Campaign['effects'][number];
const descriptions: Partial<Record<Spell['effect'], string>> = {
  alchemy: 'Turn RP into gold, one Gold Bar per RP before fees.',
  'death-plague': 'Lower each province by one level and reduce excess holdings permanently.',
  demagogue: 'Shift provincial loyalty by one step.',
  dispel: 'Remove a temporary effect for its recorded RP cost plus any ward surcharge.',
  'mass-destruction': 'Destroy foreign units here. Characters are immune.',
  raze: 'Permanently reduce the level of a castle.',
  stronghold: 'Raise a tower or improve a fortification by one.',
  warding: 'Bar foreign armies from entering or leaving through next season.',
  'bless-land': 'Maximise the next provincial, guild and temple tax rolls.',
  'bless-army': 'Permanently add one to each chosen unit’s offensive power.',
  blight: 'Minimise the next provincial, guild and temple tax rolls.',
  'honest-dealing': 'Block agitation and minimise guild income through next season.',
};

export function MagicCouncil(props: LegacyPanelProps) {
  return (
    <div className="legacy-panel">
      {props.action === 'bloodline' ? (
        <Bloodline {...props} />
      ) : props.action === 'ley' ? (
        <LeyLines {...props} />
      ) : (
        <Spellbook {...props} />
      )}
    </div>
  );
}

function Bloodline({ state, scenario, pack, onDraft }: LegacyPanelProps) {
  const regent = rulingRegent(scenario, state.playerRealm, state)!;
  const strength = bloodlineStrength(state, scenario, state.playerRealm);
  const grade = ['Tainted', 'Minor', 'Major', 'Great', 'True'][regent.bloodline.grade ?? -1];
  useDraft(
    onDraft,
    { type: 'IncreaseBloodline' },
    regent.name + ' · Bloodline ' + strength + ' → ' + (strength + 1),
  );
  return (
    <>
      <div className="legacy-line legacy-band">
        <CharacterPortrait
          className="legacy-portrait"
          pack={pack}
          state={state}
          character={regent}
        />
        <div>
          <strong>{regent.name}</strong> ·{' '}
          {regent.classes?.map((c) => c.type + ' ' + c.level).join(' / ') ?? regent.class}
          <p>
            {grade} {regent.bloodline.derivation} bloodline · Strength {strength}
          </p>
        </div>
      </div>
      <p>
        Bloodline strength and applicable domain power limit seasonal RP collection. Spend RP to
        increase strength by one.
      </p>
      <h4>Blood abilities</h4>
      <div className="legacy-list">
        {regent.bloodline.abilities
          .map((a) => a.replace(/^blood-/, '').replaceAll('-', ' '))
          .join(' · ') || 'None recorded'}
      </div>
    </>
  );
}

function LeyLines(props: LegacyPanelProps) {
  const [view, setView] = useState<'new' | 'lines'>('new');
  const { state, scenario } = props;
  const lines = (state.leyLines ?? []).filter((l) => l.realmId === state.playerRealm);
  const name = (id: string) =>
    provinceName(scenario, state.holdings.find((h) => h.id === id)?.provinceId);
  return (
    <>
      <LegacyTabs
        tabs={[
          ['new', 'Forge line'],
          ['lines', 'Network'],
        ]}
        value={view}
        onChange={setView}
      />
      {view === 'new' ? (
        <Forge {...props} />
      ) : (
        <ReadOnly onDraft={props.onDraft}>
          <p>Connected sources share their highest level. No seasonal upkeep.</p>
          <div className="legacy-list">
            {lines.map((line) => {
              const info = inspectLeyLine(state, line);
              return (
                <p key={line.id}>
                  <strong>
                    {name(line.fromHoldingId)} ↔ {name(line.toHoldingId)}
                  </strong>{' '}
                  · {info.status}
                  {info.reason && ' · ' + info.reason}
                </p>
              );
            })}
            {!lines.length && <p>No lines forged yet.</p>}
          </div>
        </ReadOnly>
      )}
    </>
  );
}

function ReadOnly({
  onDraft,
  children,
}: Pick<LegacyPanelProps, 'onDraft'> & { children: React.ReactNode }) {
  useDraft(onDraft, undefined, '');
  return children;
}

function Forge({ state, scenario, selected, select, onDraft }: LegacyPanelProps) {
  const [destination, setDestination] = useState('');
  const actor = state.playerRealm;
  const sources = state.holdings.filter(
    (h) => h.realmId === actor && h.type === 'source' && !h.destroyed && !h.contested,
  );
  const origin = useOrigin(
    selected,
    sources.map((h) => h.provinceId),
  );
  const [chosenSource, setSource] = useState('');
  const local = sources.filter((h) => h.provinceId === origin);
  const from = local.find((h) => h.id === chosenSource) ?? local[0];
  const name = (id: string) => provinceName(scenario, id);
  const item = (h: (typeof sources)[number]) => ({
    id: h.id,
    label:
      name(h.provinceId) + ' · ' + h.level + ' / ' + availableSource(state, actor, h.provinceId),
  });
  const ends = from
    ? sources
        .filter((h) => h.provinceId !== from.provinceId)
        .map((h) => ({
          h,
          reason: leyLineProblem(state, scenario, actor, {
            type: 'ForgeLeyLine',
            fromHoldingId: from.id,
            toHoldingId: h.id,
          }),
        }))
    : [];
  const eligible = ends.filter((x) => !x.reason).map((x) => x.h);
  const to = eligible.find((h) => h.id === destination) ?? eligible[0];
  const reason = !isTrueWizard(scenario, actor, state)
    ? 'Only wizard regents may forge ley lines.'
    : sources.length < 2
      ? 'You need uncontested sources in two provinces.'
      : !from
        ? 'Choose your own uncontested source.'
        : (ends[0]?.reason ?? 'No eligible destination.');
  const path = from && to ? provincePath(scenario, from.provinceId, to.provinceId) : undefined;
  const used = (state.leyLines ?? []).filter(
    (l) => l.fromHoldingId === from?.id && inspectLeyLine(state, l).status !== 'destroyed',
  ).length;
  const base: Command | undefined =
    from && to ? { type: 'ForgeLeyLine', fromHoldingId: from.id, toHoldingId: to.id } : undefined;
  const bid = useBid(state, scenario, base);
  useDraft(
    onDraft,
    base && { ...base, regencyBid: bid.value },
    from && to ? name(from.provinceId) + ' ↔ ' + name(to.provinceId) : reason,
  );
  return (
    <>
      <LinkedChoices
        from={{
          label: 'Origin source',
          value: from?.id,
          choices: sources.map(item),
          onChange: (id) => {
            setSource(id);
            setDestination('');
            select(sources.find((h) => h.id === id)!.provinceId);
          },
        }}
        to={{
          label: 'Destination source',
          value: to?.id,
          choices: eligible.map(item),
          onChange: setDestination,
        }}
      />
      {from && to && path ? (
        <>
          <div className="legacy-band legacy-line">
            <div>
              <strong>{path.length - 1} borders</strong> · {used}/3 outgoing lines used
              <p>Source levels · local / network</p>
            </div>
            <Quantity label="RP bid" aria="Ley Regency bid" {...bid} />
          </div>
          <div className="legacy-list legacy-short">{path.map(name).join(' → ')}</div>
        </>
      ) : (
        <p className="legacy-reason">{reason}</p>
      )}
    </>
  );
}

function effectName(scenario: Scenario, e: Effect) {
  return e.kind === 'antimagic'
    ? 'Antimagic ward (+' + ((e.resistance ?? 0) + 1) + ' RP)'
    : (scenario.spells.find((s) => s.id === e.spellId)?.name ?? 'Realm effect');
}

function Spellbook(props: LegacyPanelProps) {
  const { state, scenario, selected, onDraft } = props;
  const [view, setView] = useState<'cast' | 'effects'>('cast');
  const [spellId, setSpell] = useState('');
  const [book, setBook] = useState<InventoryArt>();
  useEffect(() => {
    let active = true;
    void loadInventoryArt()
      .then((art) => {
        if (active) setBook(art);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const realm = state.realms.find((r) => r.id === state.playerRealm)!;
  const regent = rulingRegent(scenario, realm.id, state)!;
  const known =
    characterEdit(state, regent.id)?.realmSpells ?? realm.knownSpells ?? regent.realmSpells ?? [];
  const spells = scenario.spells.filter((s) => known.includes(s.id));
  const spell =
    spells.find((s) => s.id === spellId) ??
    spells.find((s) => s.implemented !== false) ??
    spells[0];
  const icon = book?.items.find((i) => i.itemId === spell?.originalItemId)?.icons[0];
  const effects = state.effects.filter(
    (e) => (e.realmId === realm.id || e.provinceId === selected) && e.expiresTurn > state.turn,
  );
  return (
    <>
      <LegacyTabs
        tabs={[
          ['cast', 'Known spells'],
          ['effects', 'Active effects'],
        ]}
        value={view}
        onChange={setView}
      />
      {view === 'effects' ? (
        <ReadOnly onDraft={onDraft}>
          <p>Your spells and other effects in {provinceName(scenario, selected)}</p>
          <div className="legacy-list">
            {effects.map((e) => (
              <p key={e.id ?? e.spellId + e.provinceId}>
                <strong>{effectName(scenario, e)}</strong> · {provinceName(scenario, e.provinceId)}{' '}
                · {domainName(scenario, e.realmId)}
                {' · '}
                {e.expiresTurn - state.turn} seasonal boundaries left
              </p>
            ))}
            {!effects.length && <p>No active effects.</p>}
          </div>
        </ReadOnly>
      ) : spell ? (
        <>
          <div className="legacy-line">
            {icon && <StrategicImage pack={props.pack} id={icon} className="legacy-spell-art" />}
            <LegacyPick
              label="Spell"
              aria="Realm spell"
              value={spell.id}
              onChange={setSpell}
              items={spells.map((s) => ({
                id: s.id,
                name:
                  s.name + ' · ' + s.holding + (s.implemented === false ? ' · unavailable' : ''),
              }))}
            />
          </div>
          {spell.implemented === false ? (
            <NoOrder
              onDraft={onDraft}
              reason={
                spell.effect === 'investiture'
                  ? 'Use Investiture for the ceremony.'
                  : 'This spell cannot be cast in Legacy.'
              }
            />
          ) : (
            <CastingBase key={spell.id} {...props} spell={spell} />
          )}
        </>
      ) : (
        <>
          <div className="legacy-line legacy-band">
            <CharacterPortrait
              className="legacy-portrait"
              pack={props.pack}
              state={state}
              character={regent}
            />
            <div>
              <strong>{regent.name}</strong>
              <p>
                {regent.classes?.map((c) => c.type + ' ' + c.level).join(' / ') ?? regent.class}
              </p>
            </div>
          </div>
          <NoOrder onDraft={onDraft} reason="Your regent knows no realm spells." />
          <p>
            Arcane spells require a wizard or bard and an uncontested local source. Divine spells
            require a priest and an uncontested local temple.
          </p>
          <p>Active effects lists spells affecting the selected province.</p>
        </>
      )}
    </>
  );
}

function CastingBase(props: LegacyPanelProps & { spell: Spell }) {
  const { state, scenario, selected, select, spell, onDraft } = props;
  const actor = state.playerRealm;
  const school = spell.holding as 'source' | 'temple';
  const caster = casterProfile(scenario, actor, school, state);
  const sites = state.holdings
    .filter((h) => h.realmId === actor && h.type === school && !h.destroyed && !h.contested)
    .map((h) => h.provinceId);
  const bases = [...new Set(sites)]
    .map((id) => ({ id, power: magicalHoldingLevel(state, actor, id, school) }))
    .sort((a, b) => b.power - a.power);
  const base = useOrigin(
    selected,
    bases.map((b) => b.id),
  );
  const here = bases.find((b) => b.id === base);
  const potential =
    here &&
    sourcePotential(scenario, here.id, state.provinces.find((p) => p.id === here.id)!.level);
  return (
    <>
      <LegacyPick
        label="Cast in"
        aria="Magic casting province"
        value={here?.id ?? ''}
        onChange={select}
        items={bases.map((b) => ({
          id: b.id,
          name: provinceName(scenario, b.id) + ' · ' + school + ' ' + b.power,
        }))}
        empty={
          bases.length
            ? provinceName(scenario, selected) + ' · no local holding'
            : 'No local ' + school
        }
      />
      <p>
        Caster {caster?.level ?? 'ineligible'} / {spell.casterLevel ?? 1} · {school}{' '}
        {here?.power ?? 0} / {spell.minLevel}
        {school === 'source' && here && ' · Potential ' + potential}
      </p>
      <p>{descriptions[spell.effect]}</p>
      {here ? (
        <Targets key={here.id} {...props} base={here.id} />
      ) : (
        <NoOrder
          onDraft={onDraft}
          reason={'You need your own uncontested local ' + school + ', even in foreign territory.'}
        />
      )}
    </>
  );
}

function Targets({
  state,
  scenario,
  spell,
  base,
  onDraft,
}: LegacyPanelProps & { spell: Spell; base: string }) {
  const [direction, setDirection] = useState<'raise' | 'lower'>('raise');
  const [amount, setAmount] = useState(1);
  const [unitIds, setUnits] = useState<string[]>([]);
  const [additional, setAdditional] = useState<string[]>([]);
  const [fortId, setFort] = useState('');
  const [effectId, setEffect] = useState('');
  const actor = state.playerRealm;
  const area = [
    'death-plague',
    'demagogue',
    'warding',
    'bless-land',
    'blight',
    'honest-dealing',
  ].includes(spell.effect);
  const troops = ['bless-army', 'mass-destruction'].includes(spell.effect);
  const raze = spell.effect === 'raze',
    stronghold = spell.effect === 'stronghold';
  const neighbors = scenario.provinces.find((p) => p.id === base)!.adjacent;
  const units = state.armies
    .filter(
      (a) =>
        a.provinceId === base &&
        (spell.effect === 'bless-army' ? a.realmId === actor : a.realmId !== actor),
    )
    .flatMap((a) =>
      a.units
        .filter((u) => spell.effect !== 'bless-army' || !u.blessed)
        .map((u) => ({ ...u, owner: a.realmId })),
    );
  const forts = (state.fortifications ?? []).filter(
    (f) =>
      f.provinceId === base && f.level > 0 && (raze ? f.kind === 'castle' : f.realmId === actor),
  );
  const tower = forts.find((f) => f.kind === 'wizard-tower');
  const fort = forts.find((f) => f.id === fortId) ?? (raze ? forts[0] : tower);
  const effects = state.effects.filter(
    (e) => e.id && e.kind && e.provinceId === base && e.expiresTurn > state.turn,
  );
  const effect = effects.find((e) => e.id === effectId) ?? effects[0];
  const command: Command = {
    type: 'CastRealmSpell',
    spellId: spell.id,
    provinceId: base,
    ...(area ? { additionalProvinces: additional } : {}),
    ...(spell.effect === 'demagogue' ? { direction } : {}),
    ...(spell.effect === 'alchemy' || raze ? { amount } : {}),
    ...(troops ? { unitIds } : {}),
    ...((raze || stronghold) && fort ? { fortificationId: fort.id } : {}),
    ...(spell.effect === 'dispel' && effect ? { effectId: effect.id } : {}),
  };
  const name = (id: string) => provinceName(scenario, id);
  const fortName = (f: (typeof forts)[number]) =>
    f.kind.replace('-', ' ') + ' ' + f.level + ' · ' + domainName(scenario, f.realmId);
  const detail = area
    ? (spell.effect === 'demagogue' ? direction + ' loyalty · ' : '') +
      [base, ...additional].map(name).join(', ')
    : name(base) +
      (troops
        ? ' · ' + unitIds.length + ' units'
        : spell.effect === 'alchemy'
          ? ' · Create ' + amount + ' GB'
          : spell.effect === 'dispel' && effect
            ? ' · ' + effectName(scenario, effect)
            : raze && fort
              ? ' · ' + fortName(fort) + ' −' + amount
              : stronghold
                ? ' · ' + (fort ? fortName(fort) + ' +1' : 'New tower')
                : '');
  useDraft(onDraft, command, spell.name + ' · ' + detail);
  const toggle = (ids: string[], id: string) =>
    ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
  return (
    <>
      {spell.effect === 'demagogue' && (
        <LegacyTabs
          tabs={[
            ['raise', 'Raise loyalty'],
            ['lower', 'Lower loyalty'],
          ]}
          value={direction}
          onChange={setDirection}
        />
      )}
      {(raze || stronghold) && (
        <LegacyPick
          label="Fortification"
          aria="Spell fortification"
          value={fort?.id ?? ''}
          onChange={(id) => {
            setAmount(1);
            setFort(id);
          }}
          empty="No castle here"
          items={[
            ...(stronghold && !tower ? [{ id: '', name: 'Create a wizard tower' }] : []),
            ...forts.map((f) => ({ id: f.id, name: fortName(f) })),
          ]}
        />
      )}
      {(spell.effect === 'alchemy' || (raze && fort)) && (
        <Quantity
          label={raze ? 'Levels to remove' : 'GB to create'}
          aria="Spell amount"
          min={1}
          max={raze ? fort?.level : 10000}
          value={amount}
          onChange={setAmount}
        />
      )}
      {spell.effect === 'dispel' && (
        <LegacyPick
          label="Dispel"
          aria="Dispel target effect"
          value={effect?.id ?? ''}
          onChange={setEffect}
          empty="No temporary province effects"
          items={effects.map((e) => ({
            id: e.id!,
            name: effectName(scenario, e) + ' · ' + (e.regencyCost ?? 0) + ' RP',
          }))}
        />
      )}
      {area && !!neighbors.length && (
        <>
          <h4>Additional adjacent provinces</h4>
          <div className="legacy-list legacy-short legacy-pair">
            {neighbors.map((id) => (
              <label key={id}>
                <input
                  type="checkbox"
                  checked={additional.includes(id)}
                  onChange={() => setAdditional(toggle(additional, id))}
                />
                {name(id)}
              </label>
            ))}
          </div>
        </>
      )}
      {troops && (
        <div className="legacy-list legacy-short">
          {units.map((u, i) => (
            <label key={u.id}>
              <input
                type="checkbox"
                checked={unitIds.includes(u.id)}
                onChange={() => setUnits(toggle(unitIds, u.id))}
              />
              {i + 1}. {scenario.units.find((d) => d.id === u.type)?.name} · {u.strength}% ·{' '}
              {domainName(scenario, u.owner)}
            </label>
          ))}
          {!units.length && <p>No eligible military units here.</p>}
        </div>
      )}
    </>
  );
}
