import { useState } from 'react';
import { battleFearLeft } from '../../../packages/core/tactical-commanders';
import { FEAR_ID, FEAR_USES, fearDC15, hasBlood15 } from '../../../packages/core/blood-abilities15';
import { COMBAT_PROFILES, type CombatUnit } from '../../../packages/core/tactical-combat';
import { tacticalReferenceCharacters } from '../../../packages/core/tactical-characters';
import type { TacticalCharacter } from '../../../packages/core/tactical-character-state';
import {
  availableBattleSpells,
  readyBattleItems,
  tacticalMagicProfile,
} from '../../../packages/core/tactical-magic';
import type { BattlefieldView } from '../../../packages/rendering/battlefield-view';
import type { ReviewAttachment, TerrainBattle } from '../../../packages/world-data/tactical-review';
import { loadAnuireReference } from './anuire-reference';
import { assetUrl, loadOriginalAssets } from './original-assets';
import type { CampaignLabels15 } from './campaign-battle-units15';

type CombatInfo = NonNullable<ReturnType<BattlefieldView['combatInfo']>>;
type Officer = NonNullable<CombatUnit['commander']>;
export type ReviewCompany = Awaited<ReturnType<typeof loadReviewCompany>>;

/** The development review reads the same Anuire reference as campaign creation.
 * Keep just the verified sheets and portrait URLs, never a campaign or save. */
export async function loadReviewCompany() {
  const { scenario, overlays, overlayError } = await loadAnuireReference();
  if (!overlays) throw Error(overlayError);
  const people = tacticalReferenceCharacters(scenario, overlays);
  const pack = await loadOriginalAssets();
  const portraits = new Map<string, string>();
  for (const person of people) {
    const id = pack.portraits[String(person.avatarId)];
    const url = id && assetUrl(pack, id);
    if (url) portraits.set(person.id, url);
  }
  return { people, portraits };
}

const nameOf = (id: number) => tacticalMagicProfile(id)?.name ?? `#${id}`;
const abilityName = (id: string) => id.replace(/^blood-/, '').replaceAll('-', ' ');
const sideName = { home: 'Home', away: 'Away' };
const unitName = (u: CombatUnit, campaign?: CampaignLabels15) =>
  `${campaign?.get(u.id)?.slot ?? u.id.at(-1)} · ${COMBAT_PROFILES[u.strategicIcon]!.label} · ${u.disposition === 'field' ? 'cell ' + (u.cell + 1) : u.disposition}`;

function Portrait({ person, company }: { person: TacticalCharacter; company: ReviewCompany }) {
  const url = company.portraits.get(person.id);
  return url ? <img src={url} alt="" draggable={false} /> : null;
}

function OfficerStats({ person, officer }: { person: TacticalCharacter; officer?: Officer }) {
  const abilities = person.abilities;
  return (
    <div className="bf-officer-stats">
      <p>
        {person.role} · {person.race} · {person.classes.join(' / ')} · Level {person.level}
      </p>
      <p>
        HP {officer?.hp ?? person.currentHP}/{person.maximumHP} · AC {person.armorClass} · Melee{' '}
        {person.melee} · Ranged {person.ranged}
      </p>
      <p>
        Str {abilities.strength} · Dex {abilities.dexterity} · Con {abilities.constitution} · Int{' '}
        {abilities.intelligence} · Wis {abilities.wisdom} · Cha {abilities.charisma}
      </p>
      <p>
        Fortitude {person.saves.fortitude} · Reflex {person.saves.reflex} · Will {person.saves.will}
      </p>
      <p>
        Bloodline {person.bloodline.derivation} {person.bloodline.score}
        {person.bloodline.abilities.length > 0 &&
          ' · ' + person.bloodline.abilities.map(abilityName).join(', ')}
      </p>
      <p>
        XP {person.originalXP ?? 'unknown'} · earned {person.earnedXP}
        {officer && ` · +${officer.xp} here`}
      </p>
      <details>
        <summary>Equipment &amp; inventory ({person.inventory.length})</summary>
        <ul>
          {person.inventory.map((item) => {
            const active = officer?.items.find((i) => i.instanceId === item.id);
            return (
              <li key={item.id}>
                {item.name}
                {item.slot && ' · ' + item.slot}
                {item.charges !== null && ` · ${active?.charges ?? item.charges} charges`}
              </li>
            );
          })}
        </ul>
      </details>
    </div>
  );
}

interface SetupProps {
  company: ReviewCompany;
  units: TerrainBattle['units'];
  attachments: ReviewAttachment[];
  change: (next: ReviewAttachment[]) => void;
}

function OfficerPicker({
  side,
  company,
  units,
  attachments,
  change,
}: SetupProps & { side: 'home' | 'away' }) {
  const label = sideName[side];
  const slots = units.filter((u) => u.side === side);
  const assigned = attachments.filter((a) => slots.some((u) => u.id === a.unit));
  const [selected, setSelected] = useState(assigned[0]?.unit);
  const host = slots.find((u) => u.id === selected) ?? slots[0];
  const attachment = assigned.find((a) => a.unit === host?.id);
  const person = attachment?.character;
  const available = person ? availableBattleSpells(person) : [];
  const items = person ? readyBattleItems(person) : [];
  if (!host)
    return (
      <fieldset>
        <legend>{label}</legend>Choose this army’s units first.
      </fieldset>
    );
  const choose = (id: string) => {
    const character = company.people.find((p) => p.id === id);
    if (!character) return change(attachments.filter((a) => a !== attachment));
    const next = { unit: host.id, character, prepared: availableBattleSpells(character) };
    change(
      attachment ? attachments.map((a) => (a === attachment ? next : a)) : [...attachments, next],
    );
  };
  return (
    <fieldset className={side}>
      <legend>
        {label} · {assigned.length} attached
      </legend>
      <label>
        Unit
        <select
          aria-label={`${label} attachment`}
          value={host.id}
          onChange={(event) => setSelected(event.target.value)}
        >
          {slots.map((unit) => {
            const officer = assigned.find((a) => a.unit === unit.id);
            return (
              <option key={unit.id} value={unit.id}>
                {unit.id.at(-1)} · {COMBAT_PROFILES[unit.profile]!.label}
                {unit.disposition === 'reserve' && ' (reserve)'} ·{' '}
                {officer?.character.name ?? 'Unassigned'}
              </option>
            );
          })}
        </select>
      </label>
      <label>
        Officer
        <select
          aria-label={`${label} officer`}
          value={person?.id ?? ''}
          onChange={(event) => choose(event.target.value)}
        >
          <option value="">Unassigned</option>
          {company.people.map((p) => (
            <option
              key={p.id}
              value={p.id}
              disabled={attachments.some((a) => a !== attachment && a.character.id === p.id)}
            >
              {p.name} · {p.role} · L{p.level}
            </option>
          ))}
        </select>
      </label>
      {person && attachment && (
        <>
          <div className="bf-officer-name">
            <Portrait person={person} company={company} />
            <div>
              <b>{person.name}</b>
              <div>{assigned[0] === attachment ? 'Army commander' : 'Attached officer'}</div>
            </div>
            {assigned[0] !== attachment && (
              <button
                type="button"
                onClick={() => change([attachment, ...attachments.filter((a) => a !== attachment)])}
              >
                Make commander
              </button>
            )}
          </div>
          <OfficerStats person={person} />
          <h3>Battle preparation</h3>
          {hasBlood15(person.bloodline, FEAR_ID) && <p>Fear · {FEAR_USES} uses per battle · no preparation required</p>}
          {!available.length && !items.length && <p>No usable battle spells or charged items.</p>}
          {[...new Set(available)].map((id) => {
            const capacity = available.filter((x) => x === id).length;
            const prepared = attachment.prepared.filter((x) => x === id).length;
            return (
              <label className="bf-spell-count" key={id}>
                {nameOf(id)}
                <select
                  aria-label={`${label} preparation ${nameOf(id)}`}
                  value={prepared}
                  onChange={(event) => {
                    const remaining = attachment.prepared.filter((x) => x !== id);
                    const quantity = Number(event.target.value);
                    change(
                      attachments.map((a) =>
                        a !== attachment
                          ? a
                          : {
                              ...a,
                              prepared: [...remaining, ...Array<number>(quantity).fill(id)],
                            },
                      ),
                    );
                  }}
                >
                  {Array.from({ length: capacity + 1 }, (_, count) => (
                    <option key={count} value={count}>
                      {count} of {capacity}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
          {items.map((i) => (
            <p key={i.instanceId}>
              {nameOf(i.nativeId)} · {i.charges} charges
            </p>
          ))}
        </>
      )}
    </fieldset>
  );
}

export function CommanderSetup(props: SetupProps) {
  return (
    <div className="bf-officer-setup">
      <p>
        Assign one officer per unit. The first officer leads that side. Choose another unit to
        attach more. These are Anuire reference sheets.
      </p>
      <div className="bf-army-pair">
        <OfficerPicker {...props} side="home" />
        <OfficerPicker {...props} side="away" />
      </div>
    </div>
  );
}

function BattleMagic({
  officer,
  view,
  info,
}: {
  officer: Officer;
  view: BattlefieldView;
  info: CombatInfo;
}) {
  const [choice, setChoice] = useState('');
  const choices = [
    ...(battleFearLeft(officer)>0 ? [{id:FEAR_ID,key:'fear',itemId:undefined,
      label:'Fear · '+battleFearLeft(officer)+'/'+FEAR_USES}] : []),
    ...[...new Set(officer.prepared)].map((id) => ({
      id,
      key: 'spell-' + id,
      itemId: undefined,
      label: `${nameOf(id)} × ${officer.prepared.filter((s) => s === id).length}`,
    })),
    ...officer.items
      .filter((item) => item.charges !== null && item.charges > 0)
      .map((item) => ({
        id: item.nativeId,
        key: 'item-' + item.instanceId,
        itemId: item.instanceId,
        label: `${nameOf(item.nativeId)} · ${item.charges} charges`,
      })),
  ];
  const action = choices.find((c) => c.key === choice) ?? choices[0];
  if (!action) return <p>No battle spells or charges left.</p>;
  const profile = tacticalMagicProfile(action.id);
  const problem = view.combatMagicProblem(action.id, action.itemId);
  const pending = info.units.find((u) => u.id === info.selected)?.action?.kind === 'magic';
  return (
    <div className="bf-magic" data-ready={!problem && !pending}>
      <label htmlFor="bf-magic-action">{profile?.type==='blood' ? 'Blood ability' : action.itemId ? 'Charged item' : 'Prepared spell'}</label>
      <select
        id="bf-magic-action"
        aria-label="Battle magic"
        value={action.key}
        onChange={(event) => setChoice(event.target.value)}
      >
        {choices.map((c) => (
          <option key={c.key} value={c.key}>
            {c.label}
          </option>
        ))}
      </select>
      {profile && (
        <p>
          {profile.damage ? `${profile.damage} damage` : `${profile.delayRounds} rounds of delay`}
          {profile.result === 'R' && ' · rout check'} · range 1
          {profile.type==='blood' && ' · Will DC '+fearDC15(officer.character.level)}
        </p>
      )}
      <button
        disabled={!!problem || pending}
        onClick={() => view.combatMagic(action.id, action.itemId)}
      >
        {profile?.type==='blood' ? 'Use Fear' : action.itemId ? 'Use item' : 'Cast spell'}
      </button>
      <p className="bf-magic-reason" role="status">
          {pending
            ? 'Battle magic queued.'
            : officer.magicReadyAt > info.tick
              ? `Magic ready in ${((officer.magicReadyAt - info.tick) / 20).toFixed(1)} s`
              : problem || 'Target in range · Ready'}
      </p>
    </div>
  );
}

export function BattlefieldCommanders({
  company,
  info,
  view,
  campaign,
}: {
  company: ReviewCompany;
  info: CombatInfo;
  view: BattlefieldView | null;
  campaign?: CampaignLabels15;
}) {
  const home = info.units.filter((u) => u.side === 'home' && u.commander);
  const away = info.units.filter((u) => u.side === 'away');
  const selected = home.find((u) => u.id === info.selected);
  const officer = selected?.commander;
  const target = away.find((u) => u.id === info.target)?.commander;
  return (
    <details className="bf-commanders" open={info.version !== 7 || !info.homeAi || !!info.result}>
      <summary>{info.result ? 'Character outcomes' : 'Commanders & magic'}</summary>
      {info.result ? (
        info.result.characters?.map((person) => {
          const sheet = company.people.find((character) => character.id === person.id);
          return (
          <div className="bf-officer-result" key={person.id}>
            <div className="bf-officer-name">
              {sheet && <Portrait person={sheet} company={company} />}
              <div>
                <b>{person.name}</b>
                <div>{person.dead ? 'Dead' : `HP ${person.hp}`} · +{person.xp} XP</div>
                <div>{person.injury ? `${person.injury} injury` : 'Uninjured'}</div>
              </div>
            </div>
            <div>{campaign?.get(person.unit)?.name ??
              person.unit.replace('roster-home-', 'Home ').replace('roster-away-', 'Away ')}</div>
            {person.requiresEscape && <div>Lost bodyguard · escape required</div>}
            {person.spent.length > 0 && <div>Cast · {person.spent.map(nameOf).join(', ')}</div>}
            {person.items.map((item) => (
              <div key={item.instanceId}>
                {nameOf(item.nativeId)} · {item.charges} charges left
              </div>
            ))}
          </div>
          );
        })
      ) : (
        <>
          <select
            aria-label="Home commander"
            value={selected?.id ?? ''}
            onChange={(event) => view?.selectCombat(event.target.value)}
          >
            <option value="" disabled>
              Select a commander
            </option>
            {home.map((u) => (
              <option key={u.id} value={u.id}>
                {campaign?.get(u.id)?.slot ?? u.id.at(-1)} · {u.commander!.character.name}
              </option>
            ))}
          </select>
          {selected && officer && (
            <>
              <div className="bf-officer-name">
                <Portrait person={officer.character} company={company} />
                <div>
                  <b>{officer.lead ? 'Army commander' : 'Officer'}</b>
                  <div>
                    {officer.hp ? `HP ${officer.hp}/${officer.character.maximumHP}` : 'Fallen'} · +
                    {officer.xp} XP
                  </div>
                  <div>{officer.prepared.length} spells · {officer.items.length} items</div>
                  {officer.fearUsed === FEAR_USES && <div>Fear · 0/{FEAR_USES} left</div>}
                </div>
              </div>
              <p>
                {unitName(selected, campaign)} · Morale {selected.morale}
              </p>
              {officer.effects.length > 0 && <p>{officer.effects.join(' · ')}</p>}
              <details>
                <summary>Character sheet</summary>
                <OfficerStats person={officer.character} officer={officer} />
              </details>
            </>
          )}
          <label htmlFor="bf-magic-target">Magic target</label>
          <select
            id="bf-magic-target"
            aria-label="Magic target"
            value={info.target}
            onChange={(event) => view?.selectCombat(event.target.value)}
          >
            <option value="" disabled>
              Choose an enemy
            </option>
            {away.map((u) => (
              <option key={u.id} value={u.id} disabled={u.disposition !== 'field'}>
                {unitName(u, campaign)}
              </option>
            ))}
          </select>
          {target && (
            <details>
              <summary>
                {target.character.name} · HP {target.hp}
              </summary>
              <OfficerStats person={target.character} officer={target} />
              <p>{target.effects.join(' · ')}</p>
            </details>
          )}
          {officer && view && (
            <BattleMagic officer={officer} info={info} view={view} key={officer.character.id} />
          )}
          {officer && officer.spent.length > 0 && (
            <p>Cast · {officer.spent.map(nameOf).join(', ')}</p>
          )}
          {!campaign && <small>Edit armies → Commanders to change officers or preparation.</small>}
        </>
      )}
    </details>
  );
}
