import { createPortal } from 'react-dom';
import { useState, useRef, useContext } from 'react';
import { InCharacterFolio, readable, Emblem } from './CharacterFolio15';
import {
  ABILITIES35,
  advancement15,
  character35,
  characterExperience15,
  characterDeceased15,
  experienceThreshold35,
  personalBook15,
  spellKey15,
  isBirthright15Campaign,
  playerAuthorization15,
  itemSlot15,
  itemUse15,
  type StoredCampaign,
  type CourtRequest15,
  type CharacterOverlays35,
  type Scenario,
} from '../../../packages/core';
import { playableSpell15 } from '../../../packages/core/personal-magic15';
import { packName15, courtRing15 } from '../../../packages/core/personal-items15';
import { characterDetails15 } from './character-status-data';
import { realmSpellNotes15, spellAvailability15 } from './magic-commerce-ui15';
import './character-development.css';

type Props = {
  state: StoredCampaign;
  scenario: Scenario;
  overlays?: CharacterOverlays35;
  id: string;
  realm: string;
  busy?: boolean;
  send?: (r: CourtRequest15) => Promise<boolean>;
  book?: boolean;
};
type Choice = NonNullable<Parameters<typeof advancement15>[3]>;
const label = (s: string) =>
  s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^(.)/, (c) => c.toUpperCase());
const delta = (a: number, b: number) => (a === b ? String(a) : a + ' → ' + b);
export function CharacterDevelopment(props: Props) {
  const [open, setOpen] = useState(false);
  const { state, id, overlays, send } = props;
  if (
    !send ||
    !isBirthright15Campaign(state) ||
    !overlays?.characters ||
    characterDeceased15(state, id)
  )
    return null;
  const xp = characterExperience15(state, overlays, id);
  const pending = xp.pendingLevels;
  return (
    <>
      <button
        type="button"
        className="rpg-open"
        onClick={() => setOpen(true)}
        disabled={props.busy}
      >
        {props.book ? 'Spellbook' : pending ? 'Level up · ' + pending : 'Character & spells'}
      </button>
      {open && (
        <DevelopmentDialog
          {...props}
          key={id + '-' + (state.characterEditor?.revisions.length ?? 0)}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}
function DevelopmentDialog({
  state,
  scenario,
  overlays,
  id,
  realm,
  send,
  busy,
  book,
  close,
}: Props & { close: () => void }) {
  const [choice, choose] = useState<Choice>({});
  const [tab, select] = useState(book ? 'Spellbook' : 'Character');
  const [realmPage, setRealmPage] = useState<boolean>();
  const [realmSpellId, selectRealmSpell] = useState<string>();
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState<Record<string, number>>({});
  const ref = useRef<HTMLDialogElement>(null);
  const folio = useContext(InCharacterFolio);
  const [sending, setSending] = useState(false);
  if (!isBirthright15Campaign(state) || !overlays?.characters || !send) return null;
  const sheet = character35(overlays.characters, id, state);
  const { values, stats, gear, ac, realmBook } = characterDetails15(sheet, state, scenario);
  const xp = characterExperience15(state, overlays, id);
  const plan = advancement15(state, overlays, id, choice);
  const authorization = playerAuthorization15(state, scenario, id, realm);
  const submit = async (request: CourtRequest15) => {
    setSending(true);
    try {
      if (await send(request)) {
        if (request.kind !== 'strategic-item' && request.kind !== 'base-equipment') close();
        else setNotice('Equipment updated.');
      } else
        setNotice(
          'Order rejected. Finish any pending order and check this character’s availability.',
        );
    } finally {
      setSending(false);
    }
  };
  const bookRows = personalBook15(values);
  const count = (sp: (typeof bookRows)[number]) =>
    draft[spellKey15(sp)] ??
    values.preparedSpells.find((p) => spellKey15(p) === spellKey15(sp))?.count ??
    0;
  const used = (sp: (typeof bookRows)[number]) =>
    bookRows
      .filter((p) => p.classId === sp.classId && p.level === sp.level)
      .reduce((n, p) => n + count(p), 0);
  const floor = experienceThreshold35(xp.effectiveLevel ?? 1);
  const purse = state.courtActions15?.state.characterProgress?.purses?.find(
    (p) => p.characterId === id,
  );
  const pieces = values.inventory.filter(
    (i) =>
      i.instanceId &&
      i.originalItemId &&
      (itemSlot15(i.originalItemId) || itemUse15(i.originalItemId)),
  );
  const combat = stats?.combat;
  const spellbook = tab === 'Spellbook';
  const showRealm = realmPage ?? (!bookRows.length && realmBook.length > 0);
  const selected = realmBook.find((entry) => entry.id === realmSpellId) ?? realmBook[0];
  const reason = spellbook && showRealm && selected?.spell
    ? spellAvailability15(state, scenario, overlays, realm, id, '', selected.id).reason
    : undefined;
  const preparation = spellbook && !showRealm && bookRows.map((sp) => (
    <div key={spellKey15(sp)} className="rpg-row">
      <span>
        {folio ? readable(sp.id) : label(sp.id)} · {label(sp.classId)} {sp.level} · {used(sp)}/{sp.limit} slots
      </span>
      <button
        aria-label={'Forget ' + sp.id}
        disabled={!count(sp)}
        onClick={() => setDraft({ ...draft, [spellKey15(sp)]: count(sp) - 1 })}
      >
        −
      </button>
      <b>{count(sp)}</b>
      <button
        aria-label={'Memorize ' + sp.id}
        disabled={used(sp) >= sp.limit}
        onClick={() => setDraft({ ...draft, [spellKey15(sp)]: count(sp) + 1 })}
      >
        +
      </button>
    </div>
  ));
  const prepared = bookRows.filter(sp => count(sp));
  const save = (
    <button
      className={folio ? 'folio-primary' : undefined}
      disabled={bookRows.some((sp) => used(sp) > sp.limit)}
      onClick={() =>
        void submit({
          kind: 'prepare-personal',
          authorization,
          spells: prepared.map(sp => ({
            classId: sp.classId, id: sp.id, level: sp.level, count: count(sp),
          })),
        })
      }
    >
      Save preparation
    </button>
  );
  const change = (i: number, arr: string[], value: string) =>
    arr.map((x, j) => (i === j ? value : x));
  return createPortal(
    <dialog
      className={folio ? 'rpg-sheet folio15' : 'rpg-sheet'}
      aria-label="Character development"
      ref={(d) => {
        ref.current = d;
        if (d && !d.open) d.showModal();
      }}
      onCancel={close}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <header>
        <div>
          <h2>{values.name}</h2>
          <span>{values.classes.map((c) => (folio ? readable(c.classId) : label(c.classId)) + ' ' + c.level).join(' · ')}</span>
        </div>
        <button onClick={close}>Close</button>
      </header>
      <div className="rpg-meter">
        Level {xp.effectiveLevel} · {xp.progressionXP ?? 'Special profile'}{' '}
        {xp.nextThreshold ? ' / ' + xp.nextThreshold : ''} XP
        <progress
          value={Math.max(0, (xp.progressionXP ?? 0) - floor)}
          max={Math.max(1, (xp.nextThreshold ?? xp.progressionXP ?? 1) - floor)}
        />
        +{xp.earnedXP} earned{(!folio || purse) && ' · ' + (purse?.gp ?? 0) + ' gp'}
      </div>
      <nav>
        {['Character', 'Equipment', 'Spellbook'].map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              select(t);
              setNotice('');
            }}
          >
            {t === 'Character' && plan ? 'Level up' : t}
          </button>
        ))}
      </nav>
      <fieldset disabled={busy || sending} className={folio && spellbook ? 'folio-book personal-book' : undefined}>
        {tab === 'Character' && (
          <>
            {stats && combat && (
              <p>
                {folio && values.currentHP == null ? 'Max HP ' + stats.hp : 'HP ' + (values.currentHP ?? stats.hp) + '/' + stats.hp} · AC{' '}
                {ac}{' '}
                · Melee {combat.melee} · Fortitude {combat.fortitude} · Reflex {combat.reflex} ·
                Will {combat.will}
              </p>
            )}
            {plan ? (
              <>
                <h3>Advance to level {plan.level}</h3>
                <div className="rpg-options">
                  <label>
                    Class
                    <select
                      aria-label="Class"
                      value={plan.classId}
                      onChange={(e) => choose({ classId: e.target.value })}
                    >
                      {plan.classes.map((c) => (
                        <option key={c} value={c}>
                          {label(c)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {plan.ability && (
                    <label>
                      Ability +1
                      <select
                        value={plan.ability}
                        onChange={(e) => choose({ classId: plan.classId, ability: e.target.value })}
                      >
                        {ABILITIES35.map((a) => (
                          <option key={a} value={a}>
                            {label(a)} ({values.abilities[a]})
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    Train first
                    <select
                      value={choice.skill ?? ''}
                      onChange={(e) => choose({ ...choice, skill: e.target.value })}
                    >
                      <option value="">Class priorities</option>
                      {plan.skills.map((k) => (
                        <option key={k} value={k}>
                          {label(k)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {plan.featOptions.map((f, i) => (
                    <label key={i}>
                      {label(f.grant)} feat
                      <select
                        value={f.selected}
                        onChange={(e) =>
                          choose({
                            ...choice,
                            feats: [
                              ...plan.featOptions.slice(0, i).map((p) => p.selected),
                              e.target.value,
                            ],
                          })
                        }
                      >
                        {f.pool.map((k) => (
                          <option key={k} value={k}>
                            {label(k)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                  {plan.learned.map((name, i) => (
                    <label key={i}>
                      Learn spell
                      <select
                        value={name}
                        onChange={(e) =>
                          choose({ ...choice, spells: change(i, plan.learned, e.target.value) })
                        }
                      >
                        {plan.learnable
                          .filter((k) => name === k.id || !plan.learned.includes(k.id))
                          .map((k) => (
                            <option key={k.id} value={k.id}>
                              {label(k.id)} · {k.level}
                              {playableSpell15(k.id) ? ' · Adventure' : ' · Knowledge only'}
                            </option>
                          ))}
                      </select>
                    </label>
                  ))}
                </div>
                <p>
                  Skill points {plan.budget} ·{' '}
                  {Object.entries(plan.gains)
                    .map(([k, n]) => label(k) + ' +' + n)
                    .join(' · ')}
                </p>
                <p>
                  Maximum HP {delta(plan.before.hp, plan.result.hp)} · Base attack{' '}
                  {delta(plan.before.combat.baseAttack, plan.result.combat.baseAttack)} · Saves{' '}
                  {(['fortitude', 'reflex', 'will'] as const)
                    .map((k) => delta(plan.before.combat[k], plan.result.combat[k]))
                    .join(' / ')}
                </p>
                <p>
                  {plan.result.features
                    .filter((f) => !plan.before.features.includes(f))
                    .map(label)
                    .join(' · ')}
                </p>
                <button
                  onClick={() =>
                    void submit({
                      kind: 'advance-character',
                      authorization,
                      ...choice,
                      level: plan.level,
                      classId: plan.classId,
                    })
                  }
                >
                  Confirm level {plan.level}
                </button>
              </>
            ) : (
              <p>
                {xp.requiresExceptionalReview
                  ? 'Exceptional progression preserved.'
                  : xp.nextThreshold
                    ? xp.nextThreshold - (xp.progressionXP ?? 0) + ' XP to next level.'
                    : 'Ordinary progression complete.'}
              </p>
            )}
            {stats && (
              <details>
                <summary>Class abilities and feats</summary>
                {[
                  ...stats.features,
                  ...values.feats.map((f) => f.id + (f.target ? ' / ' + f.target : '')),
                ]
                  .map(label)
                  .join(' · ')}
              </details>
            )}
          </>
        )}
        {tab === 'Equipment' && (
          <>
            <p>
              Base equipment ·{' '}
              {combat && 'AC ' + ac}{' '}
              ·{' '}
              {values.armorClass !== null
                ? 'Editor AC override'
                : 'One weapon, one suit of armor, one shield and two rings'}
            </p>
            {gear &&
              (['weapon', 'armor'] as const).map((piece) => {
                const stowed = piece === 'armor' ? values.stowedArmor : values.stowedWeapon;
                const replaced = values.inventory.some((i) => i.slot === piece);
                if (!(piece === 'armor' ? gear.equipment.nativeArmor : gear.equipment.nativeWeapon))
                  return null;
                return (
                  <div key={piece} className="rpg-row">
                    <span>
                      {piece === 'armor'
                        ? gear.armorName + ' · +' + gear.equipment.nativeArmorBonus + ' AC'
                        : gear.weaponName +
                          ' · ' +
                          gear.equipment.weaponDamage.count +
                          'd' +
                          gear.equipment.weaponDamage.sides +
                          ' + ' +
                          gear.equipment.weaponDamage.bonus}{' '}
                      · {replaced ? 'Replaced' : stowed ? 'Stowed' : 'Equipped'}
                    </span>
                    <button
                      disabled={replaced}
                      onClick={() =>
                        void submit({
                          kind: 'base-equipment',
                          piece,
                          stowed: !stowed,
                          authorization,
                        })
                      }
                    >
                      {stowed ? 'Equip' : 'Remove'}
                    </button>
                  </div>
                );
              })}
            {!pieces.length && (
              <p>No other usable equipment. Recovered magic items appear here on return.</p>
            )}
            {pieces.map((i) => (
              <div className="rpg-row" key={i.id}>
                <span>
                  {packName15(i)}{' '}
                  {i.charges === null
                    ? itemUse15(i.originalItemId!)
                      ? '· charges unknown'
                      : ''
                    : ' × ' + i.charges}{' '}
                  {i.slot
                    ? ' · ' +
                      label(i.slot) +
                      [
                        i.armorBonus && ' +' + i.armorBonus + ' AC',
                        i.saveBonus && ' +' + i.saveBonus + ' saves',
                        i.attackBonus && ' +' + i.attackBonus + ' attack',
                        i.damageBonus && ' +' + i.damageBonus + ' damage',
                      ]
                        .filter(Boolean)
                        .join('')
                    : ''}
                </span>
                {itemSlot15(i.originalItemId!) && (
                  <button
                    onClick={() =>
                      void submit({
                        kind: 'strategic-item',
                        authorization,
                        instanceId: i.instanceId!,
                        operation: { kind: 'wear', worn: !i.slot },
                      })
                    }
                  >
                    {i.slot ? 'Remove' : 'Equip'}
                  </button>
                )}
                {!courtRing15(i.originalItemId!) &&
                  (!itemUse15(i.originalItemId!) || !!i.charges) && (
                    <select
                      aria-label={'Quick slot for ' + packName15(i)}
                      value={i.quick ?? 0}
                      onChange={(e) =>
                        void submit({
                          kind: 'strategic-item',
                          authorization,
                          instanceId: i.instanceId!,
                          operation: { kind: 'quick', slot: Number(e.target.value) },
                        })
                      }
                    >
                      <option value="0">No shortcut</option>
                      {[1, 2, 3, 4, 5, 6].map((n) => (
                        <option key={n} value={n}>
                          Slot {n}
                        </option>
                      ))}
                    </select>
                  )}
              </div>
            ))}
          </>
        )}
        {spellbook && (
          <>
            <section>
              <div className="rpg-book-tabs" role="group" aria-label="Spellbook sections">
                <button aria-pressed={!showRealm} onClick={() => setRealmPage(false)}>
                  Personal Spells
                </button>
                <button aria-pressed={showRealm} onClick={() => setRealmPage(true)}>
                  Realm Spells ({realmBook.length})
                </button>
              </div>
              {showRealm ? (
                <div className="folio-scroll rpg-realm-list" role="group" aria-label="Known realm spells">
                  {realmBook.map(({ id, name, spell }) => (
                    <button
                      key={id}
                      aria-pressed={selected?.id === id}
                      onClick={() => selectRealmSpell(id)}
                    >
                      {folio && <Emblem name="scroll-red" />}
                      <span>
                        {name}
                        {spell && spell.effect !== 'investiture' && (
                          <small>
                            {spell.holding === 'source' ? 'Source' : 'Temple'} {spell.minLevel}
                            {' · Caster level '}{spell.casterLevel ?? 1}+
                          </small>
                        )}
                      </span>
                    </button>
                  ))}
                  {!realmBook.length && <p>No known realm spells.</p>}
                </div>
              ) : (
                <div className="folio-scroll">
                  {preparation}
                  {!bookRows.length && <p>No personal spells available to this character.</p>}
                </div>
              )}
            </section>
            {showRealm ? (
              <section>
                <h3>Realm Magic</h3>
                <div className="folio-scroll rpg-realm-detail" key={selected?.id} aria-live="polite">
                  {folio && <Emblem name="realm" />}
                  {selected && <h4>{selected.name}</h4>}
                  {selected?.spell?.effect === 'investiture' ? (
                    <p>Use Domain actions → Investiture to perform this ceremony.</p>
                  ) : selected && !selected.spell ? (
                    <p>This entry has no matching realm spell in the campaign.</p>
                  ) : (
                    <>
                      {selected && <p>{realmSpellNotes15[selected.id]}</p>}
                      {reason && <p>{reason}</p>}
                      <p>Use Domain actions → Realm Spell to check access, targets and costs.</p>
                    </>
                  )}
                </div>
              </section>
            ) : (
              <section>
                {folio && <h3>Prepared</h3>}
                <div className="folio-scroll">
                  {folio && <Emblem name="astrolabe" />}
                  {folio && (prepared.length ? prepared.map(sp => (
                    <div key={spellKey15(sp)} className="rpg-row">
                      <span>{readable(sp.id)} · {readable(sp.classId)} {sp.level}</span>
                      <b>×{count(sp)}</b>
                    </div>
                  )) : <p>No spells prepared.</p>)}
                  {!!bookRows.length && <p>Choose uses before departure. Each class and spell level shares a limit. New expeditions replenish prepared spells.</p>}
                </div>
                {!!bookRows.length && save}
              </section>
            )}
          </>
        )}
      </fieldset>
      {notice && <p role="status">{notice}</p>}
    </dialog>,
    document.body,
  );
}
