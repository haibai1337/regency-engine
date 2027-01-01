import type { ReactNode } from 'react';
import { bloodDescription15, bloodIds15 } from '../../../packages/core/blood-abilities15';
import { BLOOD_ABILITY_IDS } from '../../../packages/core/realm-spells';
import { ABILITIES35, experienceThreshold35 } from '../../../packages/core';
import { Modal } from './Modal';
import { STATUS_FIELDS, type CharacterStatusModel } from './character-status-data';
import type { OriginalAssets } from './original-assets';
import {
  Emblem,
  Equipped,
  FolioFooter,
  FolioHeader,
  FramedPortrait,
  Purse,
  readable,
  type PersonalDetails,
} from './CharacterFolio15';

const alignments: Record<string, string> = {
  LG: 'Lawful Good',
  NG: 'Neutral Good',
  CG: 'Chaotic Good',
  LN: 'Lawful Neutral',
  TN: 'True Neutral',
  CN: 'Chaotic Neutral',
  LE: 'Lawful Evil',
  NE: 'Neutral Evil',
  CE: 'Chaotic Evil',
};
function ReferenceSheet({ model }: { model: CharacterStatusModel }) {
  return (
    <section className="folio-record folio-reference" id="status-record">
      <h3>{model.index < 0 ? 'Campaign record' : 'Sierra record'}</h3>
      <div className="folio-scroll">
        {STATUS_FIELDS.map(([field, label]) => (
          <div key={field} data-field={field} data-value={model.fields[field]}>
            <span>{label.slice(0, -1)}</span>
            <b>{model.fields[field]}</b>
          </div>
        ))}
      </div>
      {model.masked && <small>Some statistics are concealed.</small>}
    </section>
  );
}
const signed = (value: number) => (value > 0 ? '+' + value : String(value));
function CampaignSheet({
  details,
  model,
}: {
  details: PersonalDetails;
  model: CharacterStatusModel;
}) {
  const { values, stats, ac } = details;
  const xp = model.progression;
  if (!stats || !xp) return <ReferenceSheet model={model} />;
  const floor = experienceThreshold35(xp.effectiveLevel ?? 1);
  const c = stats.combat;
  return (
    <section
      className="folio-record folio-campaign"
      id="status-record"
      aria-label="Birthright 1.5 character"
    >
      <div className="folio-classes">
        <h3>
          {values.classes.map((cls) => (
            <span key={cls.classId}>
              {readable(cls.classId)} {cls.level}
            </span>
          ))}
          {!values.classes.length && readable(values.race)}
        </h3>
        <span>
          Level {xp.effectiveLevel ?? '—'} · {alignments[values.alignment] ?? values.alignment}
        </span>
      </div>
      <div className="folio-attributes">
        {ABILITIES35.map((a) => (
          <div key={a} data-field={a} data-value={values.abilities[a]}>
            <Emblem name={a} />
            <span>{readable(a)}</span>
            <b>{values.abilities[a]}</b>
          </div>
        ))}
      </div>
      <h3 className="folio-subtitle">Combat</h3>
      <div className="folio-combat">
        <div
          title={
            values.currentHP == null ? 'Current HP unrecorded' : 'Current / maximum hit points'
          }
        >
          <Emblem name="constitution" />
          <span>{values.currentHP == null ? 'Max HP' : 'HP'}</span>
          <b>
            {values.currentHP != null && values.currentHP + ' / '}
            {stats.hp}
          </b>
        </div>
        <div>
          <Emblem name="defense" />
          <span>Armor Class</span>
          <b>{ac}</b>
        </div>
        {(
          [
            ['Base attack', c.baseAttack],
            ['Melee', c.melee],
            ['Ranged', c.ranged],
            ['Fortitude', c.fortitude],
            ['Reflex', c.reflex],
            ['Will', c.will],
          ] as const
        ).map(([label, score]) => (
          <div key={label}>
            <span>{label}</span>
            <b>{signed(score)}</b>
          </div>
        ))}
      </div>
      <div className="folio-experience" aria-label="Campaign experience">
        <div>
          <b>Experience</b>
          <span>
            {xp.progressionXP?.toLocaleString('en-US') ?? 'Special profile'}
            {xp.nextThreshold ? ' / ' + xp.nextThreshold.toLocaleString('en-US') : ''} XP
          </span>
        </div>
        {xp.nextThreshold && xp.progressionXP != null && (
          <progress
            aria-label="Progress to next level"
            max={Math.max(1, xp.nextThreshold - floor)}
            value={Math.max(0, xp.progressionXP - floor)}
          />
        )}
        <small>
          +{xp.earnedXP} earned
          {xp.pendingLevels
            ? ' · ' + xp.pendingLevels + ' level(s) available'
            : xp.nextThreshold && xp.progressionXP != null
              ? ' · ' +
                (xp.nextThreshold - xp.progressionXP).toLocaleString('en-US') +
                ' to next level'
              : ''}
        </small>
      </div>
    </section>
  );
}
function ExperienceRecord({ model }: { model: CharacterStatusModel }) {
  const xp = model.progression;
  return (
    <section className="folio-restricted folio-ledger" aria-label="Experience ledger">
      <Emblem name="ink" />
      <h3>Experience ledger</h3>
      <div>
        <p>
          Sierra XP <b>{xp?.originalXP?.toLocaleString('en-US') ?? 'Unknown'}</b>
        </p>
        <p>
          Campaign awards <b>+{xp?.earnedXP.toLocaleString('en-US') ?? '—'}</b>
        </p>
        <p>
          Combined XP <b>{xp?.totalXP?.toLocaleString('en-US') ?? 'Unknown'}</b>
        </p>
      </div>
      <p>For level advancement, return to the Birthright 1.5 sheet.</p>
      <Emblem name="flourish" />
    </section>
  );
}
function Heritage({ details }: { details: PersonalDetails }) {
  const { bloodline, preparedSpells, realmSpells } = details.values;
  const casting = details.stats?.casting;
  const magic =
    casting?.approved &&
    (casting.classes.length || casting.sourceRealmMagic || casting.templeRealmMagic);
  return (
    <div className="folio-heritage">
      <section className="folio-blood" aria-label="Bloodline">
        <div className="blood-title">
          <Emblem name="bloodstone" />
          <h3>Bloodline</h3>
        </div>
        <div className="blood-values">
          <div>
            <small>Derivation</small>
            <b>{readable(bloodline.derivation)}</b>
          </div>
          <div>
            <small>Strength</small>
            <b>{bloodline.score}</b>
          </div>
          <div>
            <small>Grade</small>
            <b>{readable(bloodline.grade)}</b>
          </div>
        </div>
        <h4>Blood Abilities</h4>
        <div className="folio-scroll">
          {bloodIds15(bloodline).map(id=>{
            const p=bloodDescription15(bloodline,id,details.values.heightened);
            const hd = details.hdBlood?.ids.includes(id);
            return <details key={id}><summary>{p.name} · {p.mode}{hd && ' · HD'}</summary>
              {p.effect} {p.limit ? p.limit+' per expedition · 1s recovery.' : ''}
              {hd && <p>{details.hdBlood?.note}</p>}
            </details>;
          })}
          {[...new Set(bloodline.abilities)].filter(key=>!BLOOD_ABILITY_IDS.includes(key)).map(key=>
            <div key={key}>{key} · Unrecognized · no effect</div>
          )}
          {!bloodline.abilities.length && 'None recorded'}
        </div>
      </section>
      <div className="folio-trappings">
        <Equipped details={details} />
        {!!magic && (
          <div className="folio-spell-summary">
            <Emblem name="astrolabe" />
            <div className="folio-scroll">
              {casting.classes.map((c) => (
                <div key={c.classId}>
                  {readable(c.classId)} · Caster {c.casterLevel} · Spell level {c.maximumSpellLevel}
                </div>
              ))}
              <small>
                {preparedSpells.reduce((sum, p) => sum + p.count, 0)} prepared ·{' '}
                {realmSpells.length} realm {realmSpells.length === 1 ? 'spell' : 'spells'}
              </small>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function StatusFolio15({
  model,
  pack,
  development,
  error,
  move,
  bow,
  standing,
  close,
  inventory,
  profile,
  toggle,
  children,
}: {
  model: CharacterStatusModel;
  pack: OriginalAssets;
  development?: ReactNode;
  children: ReactNode;
  error: string;
  move: () => void;
  bow: () => void;
  standing: boolean;
  close: () => void;
  inventory: () => void;
  profile: boolean;
  toggle: () => void;
}) {
  const details = model.campaignDetails?.();
  const permitted = model.own && model.inventory.permitted;
  return (
    <Modal title={'Character Status — ' + model.name} className="folio15" onClose={close}>
      <div
        className="folio-body"
        data-testid="character-status"
        data-character-id={model.id}
        data-variant={model.own ? 'own' : 'foreign'}
        data-masked={String(model.masked)}
      >
        <FolioHeader model={model} pack={pack} title="Character Status" />
        <div className="folio-status">
          <section className="folio-gallery">
            <FramedPortrait pack={pack} model={model} />
            <button
              className="folio-figure"
              disabled={!standing}
              onClick={bow}
              title="Bow"
              aria-label={'Bow: ' + model.name}
            >
              {children}
            </button>
            <div className="gallery-controls">
              <button
                disabled={!standing}
                onClick={move}
                aria-label="Move — play character animations"
                title="Move (M)"
              >
                Move
              </button>
              <button disabled={!standing} onClick={bow}>
                Bow
              </button>
            </div>
          </section>
          {details && !profile ? (
            <CampaignSheet model={model} details={details} />
          ) : (
            <ReferenceSheet model={model} />
          )}
          {details ? (
            profile ? (
              <ExperienceRecord model={model} />
            ) : (
              <Heritage details={details} />
            )
          ) : (
            <section className="folio-restricted">
              <Emblem name="bloodstone" />
              <h3>{model.own ? 'Restricted record' : 'Foreign character'}</h3>
              <p>
                {model.own ? 'No approved campaign statistics to display.' : model.inventory.reason}
              </p>
              <Emblem name="flourish" />
            </section>
          )}
        </div>
        <FolioFooter
          close={close}
          development={development}
          back={
            <button
              disabled={!permitted}
              onClick={inventory}
              title={permitted ? 'Inventory (I)' : model.inventory.reason}
            >
              Inventory
            </button>
          }
        >
          {details && model.index >= 0 && (
            <button aria-controls="status-record" aria-expanded={profile} onClick={toggle}>
              {profile ? 'Birthright 1.5' : 'Sierra record'}
            </button>
          )}
          <div className="folio-message" role="status">
            {error ||
              (model.deceased
                ? 'Deceased — preserved character record. No action or appointment authority.'
                : details && (
                    <>
                      <span>{readable(details.values.race)}</span>
                      <Purse model={model} />
                    </>
                  ))}
          </div>
        </FolioFooter>
      </div>
    </Modal>
  );
}
