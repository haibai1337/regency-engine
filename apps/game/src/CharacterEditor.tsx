import { useEffect, useMemo, useState } from 'react';
import {
  ABILITIES35,
  CLASSES35,
  FEATS35,
  SKILLS35,
  PC_REALM_SPELLS,
  character35,
  characterEdit,
  originalEditorValues,
  currentEditorValues,
  characterEditorWarnings,
  projectBloodEdit15,
  characterEditValuesSchema,
  derivedSheet35,
  skillCheck35,
  type CharacterEditValues as Values,
  type CharacterEditCommand,
  type CharacterOverlays35,
  type StoredCampaign,
  type Scenario,
} from '../../../packages/core';
import { Modal } from './Modal';
import { strategicMaterials } from './StrategicArt';
import { CharacterPortrait } from './CharacterPortrait';
import type { OriginalAssets } from './original-assets';
import { characterExperience15, personalPreparation15, characterDeceased15 } from '../../../packages/core';
import type { OriginalInventoryItem } from './inventory-data';
import './character-editor.css';

const tabs = [
  'Identity',
  'Classes',
  'Abilities & Vitals',
  'Skills & Feats',
  'Bloodline',
  'Equipment',
  'Spells',
  'Sierra Source',
] as const;
type Tab = (typeof tabs)[number];
type Column = { key: string; label: string; type?: 'number'; nullable?: boolean; list?: string };
/** Small accessible row editor shared by classes, items, feats and spell collections. */
function Rows<T extends object>({
  label,
  rows,
  columns,
  onChange,
  create,
  editing,
}: {
  label: string;
  rows: T[];
  columns: Column[];
  onChange: (rows: T[]) => void;
  create: () => T;
  editing: boolean;
}) {
  return (
    <section className="ce-rows" aria-label={label}>
      <h3>{label}</h3>
      <div className="ce-table-scroll">
        <table>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key}>{c.label}</th>
              ))}
              {editing && <th>Remove</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {columns.map((c) => {
                  const value = (row as Record<string, unknown>)[c.key];
                  return (
                    <td key={c.key}>
                      {editing ? (
                        <input
                          aria-label={`${label} ${i + 1} ${c.label}`}
                          type={c.type ?? 'text'}
                          step={c.type === 'number' ? 'any' : undefined}
                          list={c.list}
                          value={value === null ? '' : String(value ?? '')}
                          onChange={(e) => {
                            const next = [...rows];
                            next[i] = {
                              ...row,
                              [c.key]:
                                e.target.value === '' && c.nullable
                                  ? null
                                  : c.type === 'number'
                                    ? Number(e.target.value)
                                    : e.target.value,
                            };
                            onChange(next);
                          }}
                        />
                      ) : (
                        <span>{value === null ? '—' : String(value ?? '')}</span>
                      )}
                    </td>
                  );
                })}
                {editing && (
                  <td>
                    <button
                      type="button"
                      aria-label={`Remove ${label} ${i + 1}`}
                      onClick={() => onChange(rows.filter((_, n) => n !== i))}
                    >
                      ×
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <p>No entries recorded.</p>}
      {editing && (
        <button type="button" onClick={() => onChange([...rows, create()])}>
          Add {label.toLowerCase()}
        </button>
      )}
    </section>
  );
}
export function CharacterEditor({
  state,
  scenario,
  overlays,
  pack,
  busy,
  onApply,
  onClose,
}: {
  state: StoredCampaign;
  scenario: Scenario;
  overlays: CharacterOverlays35;
  pack: OriginalAssets;
  busy: boolean;
  onApply: (c: CharacterEditCommand) => Promise<boolean>;
  onClose: () => void;
}) {
  const records = overlays.characters!.records;
  const [id, setId] = useState(
    state.realms.find((r) => r.id === state.playerRealm)?.regentId ?? records[0]!.id,
  );
  const [query, setQuery] = useState(''),
    [tab, setTab] = useState<Tab>('Identity');
  const [editing, setEditing] = useState(false),
    [draft, setDraft] = useState<Values | null>(null),
    [reset, setReset] = useState(false);
  // Keep the trailing newline while the next identity is still being typed.
  const [powerText, setPowerText] = useState('');
  const [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [applying, setApplying] = useState(false);
  const [items, setItems] = useState<OriginalInventoryItem[]>([]),
    [newSkill, setNewSkill] = useState('administrate');
  useEffect(() => {
    let active = true;
    void fetch('/original/inventory/items.json')
      .then((r) => (r.ok ? r.json() : []))
      .then((v: OriginalInventoryItem[]) => {
        if (active) setItems(v);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const original = records.find((c) => c.id === id) ?? records[0]!;
  const home = scenario.realms.find((r) => r.regent.id === id || r.regentCandidates?.includes(id));
  const source = useMemo(() => originalEditorValues(original), [original]);
  const saved = characterEdit(state, id);
  const live = useMemo(
    () => currentEditorValues(original, state, scenario),
    [original, state, scenario],
  );
  const v = draft ?? live;
  const preview = useMemo(() => {
    const parsed = characterEditValuesSchema.safeParse(v);
    if (!parsed.success) return null;
    projectBloodEdit15(state, original, parsed.data, overlays);
    return character35(overlays.characters!, id, {
      characterEditor: { version: 1, revisions: [{ characterId: id, values: parsed.data }] },
    });
  }, [v, id, overlays, state, original]);
  const derived = preview ? derivedSheet35(preview) : null;
  const warnings = characterEditorWarnings(v, original);
  const filtered = records.filter((c) =>
    `${characterEdit(state, c.id)?.name ?? c.name} ${c.id} ${c.exceptionalProfile?.kind ?? ''}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  const set = <K extends keyof Values>(key: K, value: Values[K]) => {
    setReset(false);
    setDraft((prior) => ({
      ...(prior ?? live),
      [key]: value,
      ...(key === 'inventory' ? { inventoryOverride: true } : {}),
    }));
  };
  const field = <K extends keyof Values>(
    key: K,
    label: string,
    type: 'text' | 'number' = 'text',
    nullable = false,
  ) => (
    <label>
      {label}
      {editing ? (
        <input
          aria-label={label}
          type={type}
          step={type === 'number' ? 'any' : undefined}
          value={v[key] === null ? '' : String(v[key])}
          onChange={(e) =>
            set(
              key,
              (e.target.value === '' && nullable
                ? null
                : type === 'number'
                  ? Number(e.target.value)
                  : e.target.value) as Values[K],
            )
          }
        />
      ) : (
        <strong>{v[key] === null ? 'Automatic / unrecorded' : String(v[key])}</strong>
      )}
    </label>
  );
  function begin() {
    setDraft(structuredClone(live));
    setPowerText(live.bloodline.abilities.join('\n'));
    setEditing(true);
    setReset(false);
    setError('');
    setNotice('');
  }
  function cancel() {
    setDraft(null);
    setEditing(false);
    setReset(false);
    setError('');
  }
  async function apply() {
    setError('');
    setApplying(true);
    try {
      const parsed = characterEditValuesSchema.safeParse(v);
      if (!parsed.success)
        throw Error(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n'));
      const ok = await onApply(
        reset
          ? { type: 'ResetCharacterEdit', characterId: id }
          : { type: 'ApplyCharacterEdit', characterId: id, values: parsed.data },
      );
      if (!ok)
        throw Error(
          'The campaign could not apply these changes. Review the campaign notification.',
        );
      setDraft(null);
      setEditing(false);
      setReset(false);
      setNotice(
        reset ? 'Original character restored.' : 'Character changes applied to this campaign.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setApplying(false);
    }
  }
  const spellColumns: Column[] = [
    { key: 'id', label: 'Spell', list: 'ce-spells' },
    { key: 'level', label: 'Level', type: 'number' },
    { key: 'classId', label: 'Casting class', list: 'ce-classes' },
  ];
  return (
    <Modal
      title="Character Editor"
      className="character-editor-modal"
      onClose={() => {
        if (!applying) onClose();
      }}
      style={strategicMaterials(pack)}
    >
      <div className="character-editor" data-testid="character-editor" data-character-id={id}>
        <aside className="ce-selector">
          <label>
            Find a character
            <input
              autoFocus
              aria-label="Search characters"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              disabled={editing}
            />
          </label>
          <p>
            {filtered.length} / {records.length} characters · all factions
          </p>
          <div className="ce-character-list" role="listbox" aria-label="Characters">
            {filtered.map((c) => (
              <button
                type="button"
                role="option"
                aria-selected={c.id === id}
                key={c.id}
                disabled={editing || applying}
                onClick={() => {
                  setId(c.id);
                  setDraft(null);
                  setNotice('');
                  setError('');
                }}
              >
                <strong>{characterEdit(state, c.id)?.name ?? c.name}</strong>
                <small>
                  {c.exceptionalProfile?.kind ?? c.id}
                  {characterEdit(state, c.id) ? ' · edited' : ''}
                </small>
              </button>
            ))}
          </div>
        </aside>
        <main className="ce-sheet">
          <header className="ce-heading">
            <CharacterPortrait
              pack={pack}
              character={{ id, name: v.name, avatarId: original.inventory.avatarId, portrait: v.portrait }}
              className="ce-portrait"
            />
            <div>
              <h2>{v.name}</h2>
              <p>
                {original.exceptionalProfile
                  ? `${original.exceptionalProfile.kind} · preserved custom profile`
                  : 'Birthright character record'}
              </p>
              <small>
                {saved ? 'Campaign override' : 'Original / reviewed baseline'} · {id} · {characterExperience15(state,overlays,id).earnedXP} XP earned
                {'courtActions15' in state&&characterDeceased15(state,id)?' · Deceased':v.currentHP===0?' · Incapacitated':''}
              </small>
            </div>
            {!editing && (
              <button type="button" disabled={busy} onClick={begin}>
                Edit Mode
              </button>
            )}
          </header>
          <nav className="ce-tabs" aria-label="Character sections">
            {tabs.map((t) => (
              <button type="button" key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
                {t}
              </button>
            ))}
          </nav>
          <div className="ce-content" key={id}>
            {tab === 'Identity' && (
              <>
                <div className="ce-fields">
                  {field('name', 'Name')}
                  {field('title', 'Title')}
                  {field('race', 'Race')}
                  {field('culture', 'Culture')}
                  {field('alignment', 'Alignment')}
                  <label>
                    Portrait
                    {editing ? (
                      <select
                        aria-label="Portrait"
                        value={v.portrait ?? ''}
                        onChange={(e) => set('portrait', e.target.value || null)}
                      >
                        <option value="">Character default</option>
                        {[...new Set(Object.values(pack.portraits))].sort().map((p) => (
                          <option key={p}>{p}</option>
                        ))}
                      </select>
                    ) : (
                      <strong>{v.portrait ?? 'Character default'}</strong>
                    )}
                  </label>
                </div>
                <p>
                  {home?.name ?? 'Independent or special character'} · Sierra identity and portrait
                  IDs are preserved. Choose a shared portrait to override this character’s default
                  appearance.
                </p>
              </>
            )}
            {tab === 'Classes' && (
              <>
                <Rows
                  label="Classes"
                  rows={v.classes}
                  columns={[
                    { key: 'classId', label: 'Class', list: 'ce-classes' },
                    { key: 'level', label: 'Levels', type: 'number' },
                  ]}
                  editing={editing}
                  onChange={(x) => set('classes', x)}
                  create={() => ({ classId: 'fighter', level: 1 })}
                />
                <div className="ce-fields">
                  {field('effectiveMartialLevel', 'Effective martial level', 'number', true)}
                  {field('effectiveWizardLevel', 'Effective wizard level', 'number', true)}
                  {field('innateCasterLevel', 'Innate casting level', 'number', true)}
                </div>
                <p>
                  {original.exceptionalProfile?.progression.rationale ??
                    'Class changes recalculate hit dice, base attack, saves, skills and spell slots. Existing level HP rolls are retained; added levels use the rounded-up half hit die.'}
                </p>
                {original.exceptionalProfile?.unknowns.map((u) => (
                  <p key={u}>{u}</p>
                ))}
              </>
            )}
            {tab === 'Abilities & Vitals' && (
              <>
                <div className="ce-fields">
                  {ABILITIES35.map((a) => (
                    <label key={a}>
                      {a[0]!.toUpperCase() + a.slice(1)}
                      {editing ? (
                        <input
                          aria-label={a}
                          type="number"
                          value={v.abilities[a]}
                          onChange={(e) =>
                            set('abilities', { ...v.abilities, [a]: Number(e.target.value) })
                          }
                        />
                      ) : (
                        <strong>
                          {v.abilities[a]} ({Math.floor((v.abilities[a] - 10) / 2) >= 0 ? '+' : ''}
                          {Math.floor((v.abilities[a] - 10) / 2)})
                        </strong>
                      )}
                    </label>
                  ))}
                  {field('maximumHP', 'Maximum HP override', 'number', true)}
                  {field('currentHP', 'Current HP', 'number', true)}
                  {field('armorClass', 'Armor Class override', 'number', true)}
                </div>
                <p>
                  Leave overrides empty to use recalculated values. AC is ascending D&D 3.5 AC;
                  native descending Sierra AC is separate.
                </p>
              </>
            )}
            {tab === 'Skills & Feats' && (
              <>
                <section>
                  <h3>Skill ranks</h3>
                  <div className="ce-skills">
                    {Object.entries(v.skills).map(([skill, rank]) => (
                      <label key={skill}>
                        {skill}
                        {editing ? (
                          <input
                            aria-label={`Ranks ${skill}`}
                            type="number"
                            step="0.5"
                            value={rank}
                            onChange={(e) =>
                              set('skills', { ...v.skills, [skill]: Number(e.target.value) })
                            }
                          />
                        ) : (
                          <strong>
                            {rank} ranks · check{' '}
                            {preview ? (skillCheck35(preview, skill)?.total ?? 'custom') : '—'}
                          </strong>
                        )}
                      </label>
                    ))}
                  </div>
                  {editing && (
                    <div className="ce-add-skill">
                      <select
                        aria-label="Add skill"
                        value={newSkill}
                        onChange={(e) => setNewSkill(e.target.value)}
                      >
                        {Object.keys(SKILLS35).map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          set('skills', { ...v.skills, [newSkill]: v.skills[newSkill] ?? 0 })
                        }
                      >
                        Add skill
                      </button>
                    </div>
                  )}
                </section>
                <Rows
                  label="Feats"
                  rows={v.feats}
                  columns={[
                    { key: 'id', label: 'Feat', list: 'ce-feats' },
                    { key: 'target', label: 'Target', nullable: true },
                  ]}
                  editing={editing}
                  onChange={(x) => set('feats', x)}
                  create={() => ({ id: 'improvedInitiative', target: null })}
                />
              </>
            )}
            {tab === 'Bloodline' && (
              <>
                <div className="ce-fields">
                  {(['score', 'derivation', 'grade'] as const).map((key) => (
                    <label key={key}>
                      Bloodline {key}
                      {editing ? (
                        <input
                          aria-label={`Bloodline ${key}`}
                          type={key === 'score' ? 'number' : 'text'}
                          value={v.bloodline[key]}
                          onChange={(e) =>
                            set('bloodline', {
                              ...v.bloodline,
                              [key]: key === 'score' ? Number(e.target.value) : e.target.value,
                            })
                          }
                        />
                      ) : (
                        <strong>{v.bloodline[key]}</strong>
                      )}
                    </label>
                  ))}
                </div>
                <label>
                  Blood powers (one identity per line)
                  {editing ? (
                    <textarea
                      aria-label="Blood powers"
                      value={powerText}
                      onChange={(e) => {
                        setPowerText(e.target.value);
                        set('bloodline', {
                          ...v.bloodline,
                          abilities: e.target.value.split('\n').filter(Boolean),
                        });
                      }}
                    />
                  ) : (
                    <p>{v.bloodline.abilities.join(', ') || 'None recorded'}</p>
                  )}
                </label>
                <p>
                  Use original IDs such as blood-healing-major or blood-travel.
                  Unrecognized IDs are retained without effects.
                  {preview?.editorValues?.heightened && ' Heightened Ability includes +'+
                    preview.editorValues.heightened.amount+' '+preview.editorValues.heightened.key+'.'}
                </p>
              </>
            )}
            {tab === 'Equipment' && (
              <>
                <p>
                  Each row is one item copy. Enter a slot to equip it. Explicit bonuses apply to
                  derived combat/casting; unknown source bonuses stay zero.
                </p>
                <Rows
                  label="Items"
                  rows={v.inventory}
                  columns={[
                    { key: 'id', label: 'Copy ID' },
                    { key: 'originalItemId', label: 'Sierra ID', type: 'number', nullable: true },
                    { key: 'name', label: 'Name' },
                    { key: 'slot', label: 'Slot', nullable: true },
                    { key: 'charges', label: 'Charges', type: 'number', nullable: true },
                  ]}
                  editing={editing}
                  onChange={(x) => set('inventory', x)}
                  create={() => ({
                    id: `custom-${v.inventory.length + 1}`,
                    originalItemId: null,
                    name: 'New item',
                    slot: null,
                    charges: null,
                    armorBonus: 0,
                    attackBonus: 0,
                    damageBonus: 0,
                    saveBonus: 0,
                    casterBonus: 0,
                  })}
                />
                <Rows
                  label="Equipment bonuses"
                  rows={v.inventory}
                  columns={[
                    { key: 'id', label: 'Copy ID' },
                    { key: 'armorBonus', label: 'AC', type: 'number' },
                    { key: 'attackBonus', label: 'Attack', type: 'number' },
                    { key: 'damageBonus', label: 'Damage', type: 'number' },
                    { key: 'saveBonus', label: 'Saves', type: 'number' },
                    { key: 'casterBonus', label: 'Caster', type: 'number' },
                  ]}
                  editing={editing}
                  onChange={(x) => set('inventory', x)}
                  create={() => ({
                    id: `custom-${v.inventory.length + 1}`,
                    originalItemId: null,
                    name: 'New item',
                    slot: null,
                    charges: null,
                    armorBonus: 0,
                    attackBonus: 0,
                    damageBonus: 0,
                    saveBonus: 0,
                    casterBonus: 0,
                  })}
                />
                <details>
                  <summary>Recovered item catalogue ({items.length})</summary>
                  {items.map((i) => (
                    <p key={i.itemId}>
                      {i.itemId} · {i.name.displayedText ?? i.name.text ?? 'Unknown item'}
                    </p>
                  ))}
                </details>
              </>
            )}
            {tab === 'Spells' && (
              <>
                <div className="ce-fields">
                  {(['sourceMagic', 'templeMagic'] as const).map((key) => (
                    <label key={key}>
                      {key === 'sourceMagic' ? 'Source realm magic' : 'Temple realm magic'}
                      {editing ? (
                        <select
                          aria-label={key}
                          value={v[key] === null ? 'auto' : String(v[key])}
                          onChange={(e) =>
                            set(key, e.target.value === 'auto' ? null : e.target.value === 'true')
                          }
                        >
                          <option value="auto">Automatic qualification</option>
                          <option value="true">Explicitly grant access</option>
                          <option value="false">Explicitly remove access</option>
                        </select>
                      ) : (
                        <strong>
                          {v[key] === null
                            ? 'Automatic'
                            : v[key]
                              ? 'Granted override'
                              : 'Removed override'}
                        </strong>
                      )}
                    </label>
                  ))}
                </div>
                {(['spellbook', 'knownSpells', 'preparedSpells'] as const).map((key) => (
                  <Rows
                    key={key}
                    label={
                      key === 'spellbook'
                        ? 'Spellbook'
                        : key === 'knownSpells'
                          ? 'Known spells'
                          : 'Prepared spells'
                    }
                    rows={v[key]}
                    columns={
                      key === 'preparedSpells'
                        ? [...spellColumns, { key: 'count', label: 'Count', type: 'number' }]
                        : spellColumns
                    }
                    editing={editing}
                    onChange={(x) => set(key, x as Values[typeof key])}
                    create={() => ({ id: 'new-spell', level: 1, classId: 'wizard', count: 1 })}
                  />
                ))}
                <label>
                  Realm spells (one ID per line)
                  {editing ? (
                    <textarea
                      aria-label="Realm spells"
                      value={v.realmSpells.join('\n')}
                      onChange={(e) =>
                        set('realmSpells', e.target.value.split('\n').filter(Boolean))
                      }
                    />
                  ) : (
                    <p>{v.realmSpells.join(', ') || 'None recorded'}</p>
                  )}
                </label>
                <p>
                  Gorgon, Rhuobhe, Chimaera and Spider retain their special profiles and recovered
                  spell entitlements. Personal Adventure casts available · {personalPreparation15(v).reduce((n,x)=>n+x.remaining,0)}. Unsupported entries and excess slots do not grant uses.
                  Tactical and 3D adventure execution remain future systems.
                </p>
                <details>
                  <summary>Realm spell identities</summary>
                  {PC_REALM_SPELLS.map((s) => (
                    <p key={s.id}>
                      {s.id} · {s.name}
                    </p>
                  ))}
                </details>
              </>
            )}
            {tab === 'Sierra Source' && (
              <>
                <p>
                  Preserved source record · read only. Reset restores the imported identity and
                  reviewed HD conversion, removing this campaign's overrides.
                </p>
                <pre>
                  {JSON.stringify(
                    {
                      original: original.original,
                      inventory: original.inventory,
                      bloodline: original.bloodline,
                      exceptionalProfile: original.exceptionalProfile,
                      sierraSpellEntitlement: original.sierraSpellEntitlement,
                      provenance: original.provenance,
                    },
                    null,
                    2,
                  )}
                </pre>
              </>
            )}
          </div>
          <div className="ce-derived" aria-label="Effective character capabilities">
            {derived ? (
              <>
                <strong>Effective</strong>
                <span>
                  HP {derived.hp}
                  {v.currentHP !== null ? ` / current ${v.currentHP}` : ''}
                </span>
                <span>AC {derived.combat.unarmoredAC}</span>
                <span>BAB +{derived.combat.baseAttack}</span>
                <span>
                  Melee {derived.combat.melee >= 0 ? '+' : ''}
                  {derived.combat.melee}
                </span>
                <span>
                  Saves {derived.combat.fortitude}/{derived.combat.reflex}/{derived.combat.will}
                </span>
                <span>
                  Casters{' '}
                  {derived.casting.classes.map((c) => `${c.classId} ${c.casterLevel}`).join(', ') ||
                    'none'}
                </span>
              </>
            ) : (
              <span>No reviewed combat sheet. Add classes to define a custom profile.</span>
            )}
          </div>
          {error && (
            <p role="alert" className="ce-error">
              {error}
            </p>
          )}
          {notice && <p role="status">{notice}</p>}
          <footer className="ce-footer">
            {editing ? (
              <>
                <div>
                  <label>
                    <input
                      type="checkbox"
                      checked={v.allowOverrides}
                      onChange={(e) => set('allowOverrides', e.target.checked)}
                    />{' '}
                    Allow intentional rule overrides
                  </label>
                  {warnings.length > 0 && (
                    <details>
                      <summary>{warnings.length} validation advisory/advisories</summary>
                      {warnings.map((w) => (
                        <p key={w}>{w}</p>
                      ))}
                    </details>
                  )}
                </div>
                <button
                  type="button"
                  disabled={busy || applying}
                  onClick={() => {
                    setDraft(structuredClone(source));
                    setPowerText(source.bloodline.abilities.join('\n'));
                    setReset(true);
                    setError('');
                  }}
                >
                  Reset to Original
                </button>
                <button type="button" disabled={applying} onClick={cancel}>
                  Cancel
                </button>
                <button type="button" disabled={busy || applying} onClick={() => void apply()}>
                  {applying ? 'Applying…' : reset ? 'Apply Reset' : 'Apply'}
                </button>
              </>
            ) : (
              <>
                <small>View mode · enter Edit Mode to change this campaign.</small>
                <button type="button" onClick={onClose}>
                  Done
                </button>
              </>
            )}
          </footer>
        </main>
        <datalist id="ce-classes">
          {Object.keys(CLASSES35).map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <datalist id="ce-feats">
          {Object.keys(FEATS35).map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
        <datalist id="ce-spells">
          {PC_REALM_SPELLS.map((s) => (
            <option key={s.id} value={s.id} />
          ))}
        </datalist>
      </div>
    </Modal>
  );
}
