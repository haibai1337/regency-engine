import { useState, type CSSProperties, type ReactNode } from 'react';
import {
  diplomaticAssetProblem15,
  diplomaticReaction,
  diplomacyFactors,
  relation,
  rulingRegent,
  type Birthright15Campaign as State,
  type Scenario,
  type DevelopmentQuote15,
  type DiplomaticAsset15,
} from '../../../packages/core';
import { SierraChoiceList15 } from './SierraChoiceList15';
import { DiplomacyShield15 } from './DiplomacyShield15';
import { CharacterPortrait } from './CharacterPortrait';
import { assetUrl, type OriginalAssets } from './original-assets';
import { provinceName15, realmName15 } from './sierra-navigation15';
import { cardRealmIndex } from './unit-battlecard-data';
import {
  diplomaticAssetName15,
  DIPLOMATIC_TREATIES15,
  type DiplomacyDraft15,
} from './diplomacy-ui15';

export function diplomacyRelationClass15(s: State, from: string, to: string) {
  const t = relation(s, from, to);
  if (
    t?.kind === 'war' ||
    s.warDeclarations?.some(
      (w) => (w.actor === from && w.target === to) || (w.actor === to && w.target === from),
    )
  )
    return 'war';
  if (diplomaticReaction(s, to, from) < 25) return 'dislike';
  if (t?.kind === 'vassal') return 'vassal';
  if (t?.kind === 'alliance') return 'alliance';
  if (t?.kind === 'pact') return 'pact';
  return 'neutral';
}
export function DiplomacyIdentity15({
  state: s,
  scenario: sc,
  pack,
  realmId,
  onRealm,
  onInspect,
}: {
  state: State;
  scenario: Scenario;
  pack: OriginalAssets;
  realmId: string;
  onRealm?: () => void;
  onInspect?: () => void;
}) {
  const ruler = rulingRegent(sc, realmId, s);
  return (
    <div className="diplomacy-identity">
      {ruler && (
        <button
          className="diplomacy-portrait"
          title="Inspect ruler"
          disabled={!onInspect}
          onClick={onInspect}
        >
          <CharacterPortrait pack={pack} state={s} character={ruler} />
        </button>
      )}
      <div>
        <button
          className="diplomacy-realm-name"
          onClick={onRealm}
          disabled={!onRealm}
          onContextMenu={(e) => {
            if (onInspect) {
              e.preventDefault();
              onInspect();
            }
          }}
        >
          <DiplomacyShield15 pack={pack} index={cardRealmIndex(sc, realmId) ?? undefined} />
          {realmName15(sc, realmId)}
        </button>
        <p>{ruler?.name ?? 'Unidentified ruler'}</p>
        {onInspect && (
          <button className="diplomacy-text-link" onClick={onInspect}>
            Ruler Status
          </button>
        )}
      </div>
    </div>
  );
}

export function DiplomaticChoice15({
  pack,
  label,
  checked,
  onChange,
  type = 'checkbox',
  name,
  note,
  disabled,
  children,
}: {
  pack: OriginalAssets;
  label: string;
  checked: boolean;
  onChange: () => void;
  type?: 'checkbox' | 'radio';
  name?: string;
  note?: ReactNode;
  disabled?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="diplomacy-term">
      <label className="diplomacy-check-label">
        <input type={type} name={name} checked={checked} onChange={onChange} disabled={disabled} />
        <span
          className="diplomacy-native-check"
          aria-hidden="true"
          style={{
            backgroundImage: `url("${assetUrl(pack, checked ? 'UI/DCHECK2.PCX' : 'UI/DCHECK1.PCX')}")`,
          }}
        />
        <span>{label}</span>
      </label>
      {note && <span className="diplomacy-modifier">{note}</span>}
      {children && <div className="diplomacy-term-detail">{children}</div>}
    </div>
  );
}

export type DiplomacyAssetSelection15 = {
  kind: 'province' | 'holding';
  direction: 'offer' | 'request';
};
export function DiplomacyNegotiation15({
  state: s,
  scenario: sc,
  pack,
  realmId,
  actorId,
  draft: d,
  onChange,
  onAssets,
  quote,
}: {
  state: State;
  scenario: Scenario;
  pack: OriginalAssets;
  realmId: string;
  actorId: string;
  draft: DiplomacyDraft15;
  onChange: (patch: Partial<DiplomacyDraft15>) => void;
  onAssets: (selection: DiplomacyAssetSelection15) => void;
  quote?: DevelopmentQuote15;
}) {
  const amount = (label: string, value: string, change: (value: string) => void) => (
    <label className="diplomacy-amount">
      <input aria-label={label} title={label} inputMode="decimal" value={value} onChange={(e) => change(e.target.value)} />
      <span>GB</span>
    </label>
  );
  const property = (kind: 'province' | 'holding', direction: 'offer' | 'request') => {
    const selected = d.assets.filter((a) => a.kind === kind && a.direction === direction);
    const label = `${direction === 'offer' ? 'Offer' : 'Demand'} ${kind === 'province' ? 'Territory' : 'Holding'}`;
    return (
      <DiplomaticChoice15
        pack={pack}
        label={label}
        checked={!!selected.length}
        disabled={d.treaty === 'vassal'}
        onChange={() =>
          selected.length
            ? onChange({
                assets: d.assets.filter((a) => !(a.kind === kind && a.direction === direction)),
              })
            : onAssets({ kind, direction })
        }
        note={
          <button
            className="diplomacy-property-choice"
            onClick={() => onAssets({ kind, direction })}
            disabled={d.treaty === 'vassal'}
          >
            {selected.length ? 'Edit ('+selected.length+')' : 'Choose'}{' '}
            {kind === 'province' ? 'provinces' : 'holdings'}
          </button>
        }
      />
    );
  };
  return (
    <div className="diplomacy-negotiation" aria-label="Petitions, Demands and Offers">
      <section aria-label="Petitions">
        <h3>Petitions</h3>
        {(['pact', 'alliance', 'vassal', 'peace', 'unchanged'] as const).map((treaty) => (
          <DiplomaticChoice15
            key={treaty}
            pack={pack}
            type="radio"
            name="diplomatic-petition"
            label={DIPLOMATIC_TREATIES15[treaty]}
            checked={d.treaty === treaty}
            disabled={treaty === 'vassal' && d.assets.length > 0}
            onChange={() => onChange({ treaty })}
            note={
              ['pact', 'alliance', 'vassal'].includes(treaty)
                ? `needs ${diplomacyFactors(s, sc, realmId, d.targetRealmId, treaty === 'unchanged' ? 'peace' : treaty, actorId).minimum}%`
                : treaty === 'unchanged'
                  ? 'retain treaties'
                  : 'peace / payments'
            }
          />
        ))}
        <DiplomaticChoice15
          pack={pack}
          label="Request Gold"
          checked={d.demandPayment}
          note="−3% per GB"
          onChange={() =>
            onChange({ demandPayment: !d.demandPayment, offerPayment: false, offerGold: '0' })
          }
        >
          {d.demandPayment &&
            amount('Gold requested', d.demandGold, (demandGold) => onChange({ demandGold }))}
        </DiplomaticChoice15>
      </section>
      <section aria-label="Demands">
        <h3>Demands</h3>
        {property('province', 'request')}
        {property('holding', 'request')}
        <DiplomaticChoice15
          pack={pack}
          label="Demand Tribute"
          checked={d.changeDemandTribute}
          note="−10% per GB / season"
          onChange={() => onChange({ changeDemandTribute: !d.changeDemandTribute })}
        >
          {d.changeDemandTribute &&
            amount('Tribute requested', d.demandTribute, (demandTribute) =>
              onChange({ demandTribute }),
            )}
        </DiplomaticChoice15>
      </section>
      <section aria-label="Offers">
        <h3>Offers</h3>
        {property('province', 'offer')}
        {property('holding', 'offer')}
        <DiplomaticChoice15
          pack={pack}
          label="Offer Tribute"
          checked={d.changeOfferTribute}
          note="+5% per GB / season"
          onChange={() => onChange({ changeOfferTribute: !d.changeOfferTribute })}
        >
          {d.changeOfferTribute &&
            amount('Tribute offered', d.offerTribute, (offerTribute) => onChange({ offerTribute }))}
        </DiplomaticChoice15>
        <DiplomaticChoice15
          pack={pack}
          label="Offer Gold"
          checked={d.offerPayment}
          note="+2% per GB"
          onChange={() =>
            onChange({ offerPayment: !d.offerPayment, demandPayment: false, demandGold: '0' })
          }
        >
          {d.offerPayment &&
            amount('Gold offered', d.offerGold, (offerGold) => onChange({ offerGold }))}
        </DiplomaticChoice15>
      </section>
      <p className="diplomacy-explanation">
        {d.assets.length}/12 properties · {d.treaty === 'unchanged' ? 'Keep current agreement.' : 'Replace agreement on acceptance.'} Unchecked tribute stays. Zero ends it.
      </p>
      {d.treaty === 'vassal' && <p>Negotiate property separately from an oath or incorporation.</p>}
      {quote?.itemModifiers?.map((note) => (
        <p key={note}>{note}</p>
      ))}
    </div>
  );
}

export function DiplomacyAssetPicker15({
  state: s,
  scenario: sc,
  realmId,
  targetId,
  selection,
  assets,
  onChange,
}: {
  state: State;
  scenario: Scenario;
  realmId: string;
  targetId: string;
  selection: DiplomacyAssetSelection15;
  assets: DiplomaticAsset15[];
  onChange: (assets: DiplomaticAsset15[]) => void;
}) {
  const owner = selection.direction === 'offer' ? realmId : targetId;
  const candidates: DiplomaticAsset15[] = (
    selection.kind === 'province'
      ? s.provinces.filter((p) => p.owner === owner)
      : s.holdings.filter((h) => h.realmId === owner && !h.destroyed)
  ).map((record) => ({
    id: record.id,
    ...selection,
    ...(selection.kind === 'province' ? { includeArmies: true } : {}),
  }));
  const provinceId = (a: DiplomaticAsset15) =>
    a.kind === 'province' ? a.id : s.holdings.find((h) => h.id === a.id)!.provinceId;
  const provinces = [...new Set(candidates.map(provinceId))];
  const [selected, setSelected] = useState(provinces[0] ?? '');
  const toggle = (asset: DiplomaticAsset15) => {
    const present = assets.some((a) => a.id === asset.id && a.kind === asset.kind);
    if (present) onChange(assets.filter((a) => !(a.id === asset.id && a.kind === asset.kind)));
    else if (assets.length < 12) onChange([...assets, asset]);
  };
  const choices = (items: DiplomaticAsset15[]) =>
    items.map((a) => {
      const present = assets.some((p) => p.id === a.id && p.kind === a.kind);
      return {
        id: a.id,
        label: a.kind === 'province' ? provinceName15(sc, a.id) : diplomaticAssetName15(s, sc, a),
        detail: present ? 'Selected · click to remove' : 'Click to add to the agreement',
        reason: present
          ? null
          : (diplomaticAssetProblem15(s, realmId, targetId, a) ??
            (assets.length >= 12 ? 'Twelve properties are already selected.' : null)),
      };
    });
  return (
    <section className="diplomacy-property-screen" aria-label="Select diplomatic property">
      <h3>
        {selection.direction === 'offer' ? 'Offer' : 'Demand'}{' '}
        {selection.kind === 'province' ? 'Territory' : 'Holding'}
      </h3>
      <p>
        {realmName15(sc, owner)} · {assets.length}/12 total properties selected
      </p>
      {selection.kind === 'province' ? (
        <SierraChoiceList15
          label="Provinces"
          choices={choices(candidates)}
          value={selected}
          onChange={(id) => {
            setSelected(id);
            toggle(candidates.find((a) => a.id === id)!);
          }}
          pageSize={3}
        />
      ) : (
        <div className="sierra-linked-lists">
          <SierraChoiceList15
            label="Provinces"
            choices={provinces.map((id) => ({ id, label: provinceName15(sc, id) }))}
            value={selected}
            onChange={setSelected}
          />
          <SierraChoiceList15
            key={selected}
            label="Holdings" pageSize={3}
            choices={choices(candidates.filter((a) => provinceId(a) === selected))}
            value=""
            onChange={(id) => toggle(candidates.find((a) => a.id === id)!)}
          />
        </div>
      )}
      <p>
        Only the actual owner’s legal property can be selected. Province offers include that owner’s
        stationed troops; independent holdings, forts and foreign forces remain separate.
      </p>
    </section>
  );
}

export function diplomacyCheckStyle15(pack: OriginalAssets): CSSProperties {
  return {
    '--diplomacy-unchecked': `url("${assetUrl(pack, 'UI/DCHECK1.PCX')}")`,
    '--diplomacy-checked': `url("${assetUrl(pack, 'UI/DCHECK2.PCX')}")`,
  } as CSSProperties;
}
