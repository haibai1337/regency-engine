import { courtRing15 } from '../../../packages/core/personal-items15';
import { itemSlot15,itemUse15,personalItems15, STRATEGIC_ITEMS15, type CourtRequest15 } from '../../../packages/core';
import { useContext, useEffect, useMemo, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { InventoryFolio15 } from './InventoryFolio15';
import { Emblem, itemPainting } from './CharacterFolio15';
import { HDControls15 } from './StrategicArt';
import { Modal } from './Modal';
import { SierraParagraph, SierraText } from './SierraText';
import { assetUrl, type OriginalAssets } from './original-assets';
import { loadInventoryArt, type InventoryArt } from './inventory-art';
import {
  INVENTORY_CATEGORIES,
  INVENTORY_OPERATIONS,
  inventoryIcon,
  inventoryItemName,
  inventoryRows,
  inventoryScroll,
  type InventoryCategory,
  type InventoryModel,
} from './inventory-data';
import './inventory.css';
import { PREPARATION_UNAVAILABLE, sierraPlainText, sourceSpellDetail } from './spellbook-data';

const position = (x: number, y: number, width: number, height: number): CSSProperties => ({
  left: `${(x / 392) * 100}%`,
  top: `${(y / 348) * 100}%`,
  width: `${(width / 392) * 100}%`,
  height: `${(height / 348) * 100}%`,
});

/** Both presentations share selection, permissions and command dispatch. */
function useInventory({
  model,
  pack,
  onStatus,
  onClose,
  onItemOperation,development,
  busy = false,
  initialCategory = 'IC_MUNDANE',
}: {
  development?:React.ReactNode;
  model: InventoryModel;
  pack: OriginalAssets;
  onStatus: () => void;
  onClose: () => void;
  busy?: boolean;
  initialCategory?: InventoryCategory;
  onItemOperation?: (instanceId: string, operation: Extract<CourtRequest15,{kind:'strategic-item'}>['operation']) => Promise<boolean>;
}) {
  const hd = useContext(HDControls15);
  const [loaded, setLoaded] = useState<InventoryArt>();
  const [error, setError] = useState('');
  const [category, setCategory] = useState<InventoryCategory>(initialCategory);
  const [offset, setFirst] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [copyId, setCopyId] = useState('');
  const [recipientId, setRecipientId] = useState('');
  const [giving, setGiving] = useState(false);
  const [sending, setSending] = useState(false);
  const [preparation, setPreparation] = useState(false);
  const [showMagic, setShowMagic] = useState(false);
  const [categoryViews, setCategoryViews] = useState<
    Partial<Record<InventoryCategory, { first: number; selectedId: number | null }>>
  >({});
  useEffect(() => {
    let active = true;
    void loadInventoryArt()
      .then((data) => {
        if (active) setLoaded(data);
      })
      .catch((e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : 'Inventory assets unavailable.');
      });
    return () => {
      active = false;
    };
  }, []);
  const rows = useMemo(
    () => (loaded ? inventoryRows(model, loaded.items, category) : []),
    [model, loaded, category],
  );
  useEffect(() => {
    if (hd && loaded && category === 'IC_MUNDANE' && !rows.length &&
      !Object.keys(categoryViews).length && inventoryRows(model, loaded.items, 'IC_MAGITEM').length)
      setCategory('IC_MAGITEM');
  }, [hd, loaded, model, category, rows.length, categoryViews]);
  const first = Math.min(offset, Math.max(0,rows.length-6));
  const selected = rows.find((row) => row.item.itemId === selectedId);
  const copies = model.runtime.filter((i) => i.originalItemId === selectedId);
  const copy = copies.find((i) => i.id === copyId) ?? copies[0];
  useEffect(() => {
    setGiving(false);
    setRecipientId('');
  }, [category, copy?.id]);
  const slot=selectedId===null?undefined:itemSlot15(selectedId);
  const relic = selectedId === null ? undefined : STRATEGIC_ITEMS15[selectedId]||copy?{
    name:personalItems15[selectedId]?.name??copy?.id,
    effect:STRATEGIC_ITEMS15[selectedId]?.effect??(slot?'Equip in '+slot+' slot.':itemUse15(selectedId)?'Use in Adventure inventory.':'Carried item.'),
    worn:!!slot,consumable:selectedId===132}:undefined;
  const ready = !!onItemOperation && !!copy && !model.deceased && !busy && !sending;
  const operate = async (operation: Extract<CourtRequest15,{kind:'strategic-item'}>['operation']) => {
    if (!copy || !onItemOperation) return;
    setSending(true);
    try {
      if (await onItemOperation(copy.id,operation)) setNotice(operation.kind === 'wear'
        ? `${relic?.name}: ${operation.worn ? 'worn and active' : 'removed'}.`
        : operation.kind === 'use' ? `${relic?.name} consumed. Acquired realm knowledge is recorded below and in Realm Spell.`
        : operation.kind==='quick' ? 'Quick slots updated.'
        : operation.kind==='drop' ? 'Item discarded.'
        : `${relic?.name} given to ${model.recipients.find((c) => c.id === operation.recipientId)?.name ?? operation.recipientId}. Ownership and charges preserved.`);
      else setNotice('Item order rejected. The campaign message explains why.');
    } finally { setSending(false); }
  };
  const art = loaded?.art;
  const categoryName = INVENTORY_CATEGORIES.find((c) => c.id === category)!.label;
  const spell = category === 'IC_SPELL' || category === 'IC_REALM_SPELL';
  const actions = [
    spell ? 'Cast' : relic?.worn ? (copy?.worn ? 'Remove' : 'Wear') : 'Use',
    category === 'IC_SPELL' ? 'Forget' : 'Drop',
    category === 'IC_SPELL' ? 'Memorize' : 'Give',
  ];
  const actionReasons = [
    spell ? INVENTORY_OPERATIONS.spells : INVENTORY_OPERATIONS.use,
    category === 'IC_SPELL' ? INVENTORY_OPERATIONS.spells : INVENTORY_OPERATIONS.drop,
    category === 'IC_SPELL' ? INVENTORY_OPERATIONS.spells : INVENTORY_OPERATIONS.give,
  ];
  const buttonArt = (stem: string) =>
    ({
      '--inventory-normal': `url("${assetUrl(pack, `UI/${stem}A.PCX`)}")`,
      '--inventory-active': `url("${assetUrl(pack, `UI/${stem}B.PCX`)}")`,
    }) as CSSProperties;
  const text = (
    value: string,
    x: number,
    y: number,
    options: {
      color?: number;
      selector?: number;
      align?: 'left' | 'center' | 'right';
      maxWidth?: number;
      native?: boolean;
      fit?: boolean;
    } = {},
  ) =>
    art && (
      <SierraText
        art={art}
        text={value}
        x={x}
        y={y}
        spaceWidth={392}
        spaceHeight={348}
        {...options}
      />
    );
  const buttonText = (label: string, width: number, height: number, color: number, selector = 2) => {
    if (hd) return label;
    return art && (
      <SierraText
        art={art}
        text={label}
        x={width / 2}
        y={(height - art.fonts.get(selector)!.height) / 2}
        spaceWidth={width}
        spaceHeight={height}
        color={color}
        selector={selector}
        align="center"
      />
    );
  };
  const switchCategory = (next: InventoryCategory) => {
    if (next === category) return;
    setCategoryViews((views) => ({ ...views, [category]: { first, selectedId } }));
    setCategory(next);
    if (hd && (next === 'IC_MUNDANE' || next === 'IC_MAGITEM')) setShowMagic(false);
    setFirst(categoryViews[next]?.first ?? 0);
    setSelectedId(categoryViews[next]?.selectedId ?? null);
    if (next !== 'IC_SPELL') setPreparation(false);
    setNotice('');
  };
  const keyboard = (event: KeyboardEvent | globalThis.KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || (hd && event.target instanceof HTMLSelectElement)) return;
    if (event.key.toLowerCase() === 's') {
      event.preventDefault();
      onStatus();
    } else if (event.key.toLowerCase() === 'd') {
      event.preventDefault();
      onClose();
    } else if (/^[1-6]$/.test(event.key)) {
      event.preventDefault();
      if (hd) {
        const assignment = model.hotBoxes[Number(event.key) - 1]?.assignment;
        setNotice('Quick slot ' + event.key + ' · ' + (assignment ?? 'empty'));
        return;
      }
      setNotice(`Hot box ${event.key}: assignment is unverified. ${INVENTORY_OPERATIONS.equip}`);
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && rows.length) {
      event.preventDefault();
      const current = rows.findIndex((r) => r.item.itemId === selectedId);
      const next = Math.max(
        0,
        Math.min(
          rows.length - 1,
          current < 0 ? first : current + (event.key === 'ArrowDown' ? 1 : -1),
        ),
      );
      setSelectedId(rows[next]!.item.itemId);
      if (hd) setNotice('');
      if (next < first) setFirst(next);
      else if (next >= first + 6) setFirst(next - 5);
    }
  };
  // A submitted operation temporarily disables the focused button. Chromium can
  // then send the next shortcut to the dialog or body instead of the inner view.
  useEffect(() => {
    if (!hd) return;
    const unhandled = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.target === document.body || (event.target instanceof HTMLDialogElement &&
          event.target.querySelector('[data-testid="character-inventory"]'))) keyboard(event);
    };
    window.addEventListener('keydown', unhandled);
    return () => window.removeEventListener('keydown', unhandled);
  });
  const unmapped = loaded
    ? model.itemIds.filter((id) => !loaded.items.some((item) => item.itemId === id))
    : [];
  const description = sierraPlainText(
    selected?.item.description?.displayedText ??
      selected?.item.description?.text ??
      (selected
        ? 'No original description recovered for this item.'
        : preparation
          ? 'Consult Spellbook for personal preparation.'
          : ''),
  );
  const spellDetail = selected && loaded ? sourceSpellDetail(selected.item, loaded.spells) : null;
  function action(index: number) {
    if (!copy || !ready || preparation) return;
    if (index === 0) {
      void operate(relic?.consumable ? { kind: 'use' } : { kind: 'wear', worn: !copy.worn });
    } else if (index === 1) {
      if (window.confirm('Discard this copy permanently?')) void operate({ kind: 'drop' });
    } else if (hd) {
      setGiving(!giving);
    } else {
      setNotice('Choose a recipient below, then confirm Give.');
    }
  }
  function actionTitle(index: number) {
    if (preparation) return PREPARATION_UNAVAILABLE;
    if (index === 0 && relic?.consumable) return 'Consume this original realm tome once';
    if (index === 0 && relic?.worn) return 'Change equipment';
    if (index === 1 && copy) return 'Discard this copy';
    if (index === 2 && copy) return 'Give the selected copy to a living character serving this domain';
    if (hd && index === 0 && copy) return relic?.effect;
    if (hd && !copy && !spell) return category === 'IC_BLOODAB'
      ? 'Blood abilities are listed for reference.' : 'Select a personal item first.';
    return actionReasons[index];
  }
  const actionButtons = actions.map((label, index) => {
    const allowed = index === 0 ? relic?.worn || relic?.consumable
      : !copy?.worn && (index === 1 || model.recipients.length > 0);
    return (
      <button
        key={index}
        className={hd ? 'armory-action' : 'inventory-original-button inventory-action'}
        disabled={preparation || !ready || !allowed}
        aria-label={label}
        aria-expanded={hd && index === 2 && copy ? giving : undefined}
        onClick={() => action(index)}
        title={actionTitle(index)}
        style={hd ? undefined : {
          ...position(12, 236 + index * 24, 100, 24),
          ...buttonArt(`INVBTN${index + 6}`),
        }}
      >
        {buttonText(label, 100, 24, 16)}
      </button>
    );
  });
  const quickSlots = (<div role="group" aria-label="Six quick slots">
            {model.hotBoxes.map((box, index) => (
              <button
                key={box.number}
                className={hd ? 'armory-quick' : 'inventory-hot-box'}
                disabled={!ready||!copy||courtRing15(copy.originalItemId)||!slot&&(!itemUse15(copy.originalItemId)||!copy.charges)}
                aria-label={`Hot box ${box.number} · ${box.assignment??'empty'}`}
                data-assignment={box.assignment??'empty'}
                onClick={()=>void operate({kind:'quick',slot:copy?.quick===box.number?0:box.number})}
                style={hd ? undefined : position(15 + index * 32, 317, 25, 18)}
                title={box.assignment??'Assign selected copy'}
              >
                {hd ? <>
                  <span>{box.number}</span>
                  {box.assignment && <Emblem name={itemPainting(model.runtime.find(i => i.quick === box.number)!.originalItemId) ?? 'flourish'} />}
                </> : buttonText((box.assignment?'*':'')+String(box.number), 25, 18, 16)}
              </button>
            ))}
          </div>);
  const toolbar = (<div className={hd ? 'folio-toolbar' : 'inventory-magic-toolbar'}>
          {!hd && development}
          <button
            aria-pressed={preparation}
            disabled={!loaded}
            onClick={() => {
              if (!preparation && category !== 'IC_SPELL') switchCategory('IC_SPELL');
              if (hd) setShowMagic(false);
              setPreparation(!preparation);
              setNotice('');
            }}
          >
            Preparation reference
          </button>
          <button
            aria-expanded={showMagic}
            disabled={!model.magic}
            title={model.masked ? 'Character intelligence restrictions apply.' : undefined}
            onClick={() => {
              if (hd && !showMagic && !spell && category !== 'IC_BLOODAB') switchCategory('IC_SPELL');
              if (hd) setPreparation(false);
              setShowMagic(!showMagic);
            }}
          >
            Birthright 1.5 magic
          </button>
        </div>);
  const magic = showMagic && model.magic && (
          <section className={hd ? 'armory-lore' : 'inventory-magic-extension'} aria-label="Approved Birthright 1.5 magic">
            {category === 'IC_BLOODAB' ? (
              <p>
                {model.magic.bloodline.derivation} ·{' '}
                {model.magic.bloodline.grade ?? 'grade unverified'} · score{' '}
                {model.magic.bloodline.score}. The source abilities retain their identities.
                No additional powers or activations are inferred.
              </p>
            ) : (
              <>
                <p>
                  {model.magic.casting.sourceRealmMagic
                    ? 'Source realm qualification'
                    : 'No ordinary Source realm qualification'}{' '}
                  ·{' '}
                  {model.magic.casting.templeRealmMagic
                    ? 'Temple realm qualification'
                    : 'No ordinary Temple realm qualification'}
                  . Actual realm casting also requires office, holding/ley access, targets,
                  resources and an action.
                </p>
                {model.magic.casting.classes.map((c) => (
                  <p key={c.classId}>
                    {c.classId} {c.level} · caster {c.casterLevel} · maximum spell level{' '}
                    {c.maximumSpellLevel}. Daily capacity:{' '}
                    {c.slots.map((slot) => `${slot.spellLevel}: ${slot.total}`).join(' / ') ||
                      'none'}
                    · See Spellbook for personal uses.
                    {c.progression === 'sierra-effective-casting' &&
                      ' Approved exceptional casting; further acquisitions unknown.'}
                  </p>
                ))}
                {!model.magic.casting.classes.length && (
                  <p>No ordinary casting class is approved.</p>
                )}
                {category === 'IC_REALM_SPELL' ? (
                  <p>
                    {selected
                      ? (() => {
                          const access = model.magic!.realm.find(
                            (s) => s.originalItemId === selected.item.itemId,
                          );
                          return access
                            ? `1.5 character entitlement: ${access.eligible ? 'eligible' : 'ineligible'}. This is not a castability quote.`
                            : 'No approved 1.5 realm entitlement for this source entry.';
                        })()
                      : 'Select a source realm spell to inspect its 1.5 character entitlement. Use the domain Realm Spell action for an exact quote.'}
                  </p>
                ) : (
                  <>
                    <p>Authored Wizard spellbook (1.5 levels; distinct from Sierra references):</p>
                    <p>
                      {model.magic.spellbook
                        .map((s) => `${s.spell} (${s.spellLevel})`)
                        .join(' · ') || 'No authored Wizard acquisitions.'}
                    </p>
                    {!!model.magic.spontaneous.length && (
                      <p>
                        Bard known spells:{' '}
                        {model.magic.spontaneous
                          .map((s) => `${s.spell} (${s.spellLevel})`)
                          .join(' · ')}
                        .
                      </p>
                    )}
                    {!!model.magic.known.length && <p>Campaign known spells: {model.magic.known.map((s)=>`${s.id} (${s.level})`).join(' · ')}</p>}
                    {!!model.magic.prepared.length && <p>Campaign prepared spells: {model.magic.prepared.map((s)=>`${s.id} ×${s.count}`).join(' · ')}. Personal slots refresh on new expeditions.</p>}
                    {model.magic.casting.divineFirst && (
                      <p>
                        Divine class-list access requires preparation in the personal Spellbook.
                      </p>
                    )}
                  </>
                )}
              </>
            )}
          </section>
        );
  return { hd, model, pack, onStatus, onClose, development, loaded, error, category, categoryName,
    switchCategory, first, setFirst, selectedId, setSelectedId, rows, selected, copies, copy, setCopyId,
    giving, recipientId, setRecipientId, ready, operate, onItemOperation, preparation, notice, setNotice,
    keyboard, description, spellDetail, unmapped, relic, actionButtons, quickSlots, toolbar, magic,
    text, art, buttonArt, buttonText, showMagic };
}
export type InventoryView = ReturnType<typeof useInventory>;

export function CharacterInventory(props: Parameters<typeof useInventory>[0]) {
  const view = useInventory(props);
  const { hd, model, pack, onStatus, onClose, loaded, error, category, categoryName,
    switchCategory, first, setFirst, selectedId, setSelectedId, rows, selected, copies, copy, setCopyId,
    recipientId, setRecipientId, ready, operate, onItemOperation, preparation, notice, setNotice,
    keyboard, description, spellDetail, unmapped, relic, actionButtons, quickSlots, toolbar, magic,
    text, art, buttonArt, buttonText, showMagic } = view;
  return (
    <Modal
      title={`Inventory — ${model.name}`}
      className={hd ? 'folio15' : 'character-inventory-modal'}
      onClose={onClose}
    >
      <div
        className={hd ? "folio-body armory" : `character-inventory-shell${showMagic ? ' inventory-with-extension' : ''}`}
        data-testid="character-inventory"
        data-character-id={model.id}
        data-evidence={model.verified ? 'verified-source' : 'missing-source'}
        data-context={preparation ? 'preparation-reference' : 'strategic-inventory'}
        onKeyDown={keyboard}
        onContextMenu={(event) => {
          const control = (event.target as Element).closest('[title]');
          const help =
            control && event.currentTarget.contains(control) ? control.getAttribute('title') : null;
          if (help) {
            event.preventDefault();
            setNotice(help);
          }
        }}
      >
        {hd ? <InventoryFolio15 view={view} /> : <>
        <div
          className="character-inventory-panel"
          style={{ backgroundImage: `url("${assetUrl(pack, 'UI/INV_PANL.PCX')}")` }}
        >
          {text(preparation ? 'Prepare Magic' : 'Inventory', 42, 21, {
            selector: 13,
            native: true,
          })}
          {text(model.name, 239, 80, {
            selector: 3,
            color: 173,
            align: 'center',
            maxWidth: 230,
            fit: true,
          })}
          <div role="group" aria-label="Inventory categories">
            {INVENTORY_CATEGORIES.map((item, index) => (
              <button
                key={item.id}
                className="inventory-original-button inventory-category"
                aria-pressed={category === item.id}
                aria-label={item.label}
                disabled={!loaded}
                style={{
                  ...position(12, 108 + index * 24, 100, 24),
                  ...buttonArt(`INVBTN${index + 1}`),
                }}
                onClick={() => switchCategory(item.id)}
                title={`Browse ${item.label}`}
              >
                {buttonText(item.label, 100, 24, category === item.id ? 31 : 221)}
              </button>
            ))}
          </div>
          {loaded && (
            <div
              className="inventory-list"
              role="listbox"
              aria-label={categoryName}
              data-first-row={first}
              data-row-count={rows.length}
              style={position(120, 108, 239, 119)}
            >
              {rows.slice(first, first + 6).map((row, index) => {
                const item = row.item,
                  selected = selectedId === item.itemId;
                const mapping = loaded.spells.find((s) => s.itemId === item.itemId);
                const name =
                  inventoryItemName(
                    sierraPlainText(
                      item.name.displayedText ?? item.name.text ?? `Original item ${item.itemId}`,
                    ),
                    row.worn,
                    row.charges,
                  ) +
                  (preparation && mapping
                    ? ` (${mapping.type === 'WIZARD' ? 'W' : 'P'}${mapping.level})`
                    : '');
                const icon = inventoryIcon(item, selected);
                return (
                  <div
                    key={item.itemId}
                    className="inventory-row"
                    role="option"
                    aria-label={`${name}; original item ${item.itemId}`}
                    aria-selected={selected}
                    tabIndex={0}
                    data-item-id={item.itemId}
                    data-worn={row.worn === null ? 'unverified' : String(row.worn)}
                    data-prepared={category === 'IC_SPELL' ? 'unknown' : undefined}
                    data-equipment-group={item.equipmentGroup ?? 'unverified'}
                    style={{ top: `${((index * 20) / 119) * 100}%` }}
                    onClick={(event) => {
                      if ((event.target as Element).closest('button')) return;
                      setSelectedId(selected ? null : item.itemId);
                      setNotice('');
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setSelectedId(selected ? null : item.itemId);
                        setNotice('');
                      }
                    }}
                  >
                    {preparation ? (
                      (['+', '-'] as const).map((sign, part) => (
                        <button
                          key={sign}
                          disabled
                          className="inventory-original-button inventory-preparation-control"
                          aria-label={`${sign === '+' ? 'Memorize' : 'Forget'} ${sierraPlainText(item.name.text ?? '')} — unavailable`}
                          title={PREPARATION_UNAVAILABLE}
                          style={
                            {
                              left: `${((3 + part * 15) / 239) * 100}%`,
                              top: '-5%',
                              width: `${((part ? 14 : 15) / 239) * 100}%`,
                              height: '100%',
                              backgroundSize: `${(12 / (part ? 14 : 15)) * 100}% 90%`,
                              '--inventory-normal': `url("${assetUrl(pack, 'UI/I_ADSUBA.PCX')}")`,
                            } as CSSProperties
                          }
                        >
                          {buttonText(sign, part ? 14 : 15, 20, 16, 3)}
                        </button>
                      ))
                    ) : (
                      <button
                        className="inventory-item-icon"
                        disabled={!onItemOperation}
                        onClick={()=>setSelectedId(item.itemId)}
                        aria-label={`Select ${name}`}
                        title="Select to equip or assign a shortcut"
                      >
                        <img
                          src={assetUrl(pack, icon) ?? assetUrl(pack, 'UI/I_BLANK.PCX')}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          data-source-icon={icon}
                          data-requested-icon={item.requestedIcons[selected ? 1 : 0]}
                          style={{
                            width: `${((pack.assets[icon]?.width ?? 26) / 29) * 100}%`,
                            height: `${((pack.assets[icon]?.height ?? 18) / 20) * 100}%`,
                          }}
                        />
                      </button>
                    )}
                    {category !== 'IC_REALM_SPELL' && category !== 'IC_BLOODAB' && art && (
                      <SierraText
                        art={art}
                        text={category === 'IC_SPELL' ? '—' : String(row.sourceCopies)}
                        color={selected ? 31 : 175}
                        selector={3}
                        x={50}
                        y={5}
                        align="right"
                        maxWidth={19}
                        fit
                        spaceWidth={239}
                        spaceHeight={20}
                      />
                    )}
                    {art && (
                      <SierraText
                        art={art}
                        text={name}
                        color={selected ? 31 : 175}
                        selector={3}
                        x={55}
                        y={5}
                        maxWidth={184}
                        fit
                        spaceWidth={239}
                        spaceHeight={20}
                      />
                    )}
                  </div>
                );
              })}
              {!rows.length && art && (
                <SierraParagraph
                  art={art}
                  text={
                    model.verified
                      ? 'No verified entries in this category.'
                      : 'No inventory member recovered. Possessions are unverified.'
                  }
                  x={5}
                  y={15}
                  width={229}
                  height={88}
                  spaceWidth={239}
                  spaceHeight={119}
                />
              )}
            </div>
          )}
          {[
            [-1, 'Scroll up', 'INVBTNU', 108],
            [1, 'Scroll down', 'INVBTND', 168],
          ].map(([direction, label, stem, y]) => (
            <button
              key={String(stem)}
              className="inventory-original-button inventory-scroll"
              aria-label={String(label)}
              title={`${label} — one row`}
              disabled={!loaded || (direction === -1 ? first === 0 : first >= rows.length - 6)}
              style={{ ...position(360, Number(y), 24, 60), ...buttonArt(String(stem)) }}
              onClick={() =>
                setFirst(inventoryScroll(first, Number(direction) as -1 | 1, rows.length))
              }
            />
          ))}
          {art && (
            <SierraParagraph art={art} text={description} x={123} y={240} width={230} height={45} />
          )}
          {text('* = Being worn and in effect', 240, 285, {
            selector: 3,
            color: 175,
            align: 'center',
            maxWidth: 236,
            fit: true,
          })}
          {actionButtons}
          {quickSlots}
          <button
            className="inventory-original-button"
            aria-label="Status"
            title="Return to this character's Status (S)"
            style={{ ...position(216, 312, 84, 28), ...buttonArt('INVBTNS') }}
            onClick={onStatus}
          >
            {buttonText('Status', 84, 28, 1, 3)}
          </button>
          <button
            className="inventory-original-button"
            aria-label="Done"
            title="Return to the strategic map (D / Escape)"
            style={{ ...position(300, 312, 84, 28), ...buttonArt('INVBTNX') }}
            onClick={onClose}
          >
            {buttonText('Done', 84, 28, 1, 3)}
          </button>
          {!loaded && (
            <span className="inventory-loading" role="status">
              {error || 'Loading recovered Inventory…'}
            </span>
          )}
        </div>
        {relic && copy && !preparation && <section className="inventory-strategic-item" aria-label="Strategic relic">
          <p><strong>{relic.name}</strong> | {relic.consumable ? 'Single use' : relic.worn ? copy.worn === true ? 'Worn / active' : 'Inactive until worn' : model.deceased ? 'Inactive: owner deceased' : 'Passive while held'} | {relic.consumable ? '1 use available' : itemUse15(copy.originalItemId)||copy.originalItemId===124 ? copy.charges === null ? 'Remaining charges unknown' : `${copy.charges} charges` : 'No charge cost'}.</p>
          <p>{relic.effect}</p>
          <p>Source owner: {copy.originalOwnerId} | original item {copy.originalItemId} | copy {copy.sourceIndex + 1}.</p>
          {copies.length > 1 && <label>Copy <select value={copy.id} onChange={(e) => setCopyId(e.target.value)}>{copies.map((c) => <option key={c.id} value={c.id}>{c.id}</option>)}</select></label>}
          {!!onItemOperation && <div className="inventory-transfer-controls">
            <label>Give to <select disabled={!ready || copy.worn === true} value={recipientId} onChange={(e) => setRecipientId(e.target.value)}><option value="">Choose character</option>{model.recipients.map((c) => <option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
            <button disabled={!ready || !recipientId || copy.worn === true} onClick={() => void operate({kind:'transfer',recipientId})}>Confirm Give</button>
          </div>}
        </section>}
        {!!model.consumedItems.length && <details className="inventory-strategic-item"><summary>Used or discarded ({model.consumedItems.length})</summary>{model.consumedItems.map((i) => <p key={i.id}>{STRATEGIC_ITEMS15[i.originalItemId]?.name??personalItems15[i.originalItemId]?.name}: removed. {i.originalItemId===132&&model.learnedSpells.find((x) => x.instanceId === i.id)?.spellId}</p>)}</details>}
        {!!model.learnedSpells.length && <p className="inventory-strategic-item">Tome-acquired realm knowledge: {model.learnedSpells.map((x) => x.spellId).join(', ')}. These acquisitions belong to this character.</p>}
        {toolbar}
        {magic}
        <div className="inventory-caption" data-testid="inventory-evidence">
          <span>
            {model.verified
              ? 'Source inventory · physical counts are recorded copies'
              : 'Missing source inventory · possessions remain unverified'}
          </span>
          <span>
            {preparation
              ? PREPARATION_UNAVAILABLE
              : (relic && copy ? 'Choose a copy above. Click a numbered box to assign or clear its shortcut.' : spellDetail ?? 'Select a physical copy to inspect its equipment and available actions.')}
          </span>
        </div>
        <p className="inventory-feedback" role="status">
          {error ||
            notice ||
            (selected
              ? relic && copy ? relic.effect : spellDetail
                ? 'Original description · inspect here; activation is unavailable in Inventory.'
                : `Original item ${selected.item.itemId} · worn state unverified · original description; effects are not applied here.`
              : 'Select an entry to inspect. Supported relics expose their strategic status and legal transfers.')}
          {unmapped.length
            ? ` ${unmapped.length} source entries have no recovered item mapping; their IDs are preserved.`
            : ''}
        </p>
        </>}
      </div>
    </Modal>
  );
}
