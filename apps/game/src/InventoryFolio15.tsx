import type { InventoryView } from './CharacterInventory';
import { STRATEGIC_ITEMS15, itemPower15, itemSlot15, itemUse15, personalItems15 } from '../../../packages/core';
import {
  Equipped,
  FolioFooter,
  FolioHeader,
  FramedPortrait,
  Emblem,
  Purse,
  art15,
  itemPainting,
  readable,
  type PersonalDetails,
} from './CharacterFolio15';
import {
  INVENTORY_CATEGORIES,
  inventoryIcon,
  inventoryScroll,
  type OriginalInventoryItem,
} from './inventory-data';
import { assetUrl } from './original-assets';
import { PREPARATION_UNAVAILABLE, sierraPlainText } from './spellbook-data';
import './armory15.css';

const itemName = (item: OriginalInventoryItem) =>
  sierraPlainText(item.name.displayedText ?? item.name.text ?? '') ||
  personalItems15[item.itemId]?.name ||
  'Item ' + item.itemId;
function Miniature({
  view,
  item,
  selected,
}: {
  view: InventoryView;
  item: OriginalInventoryItem;
  selected: boolean;
}) {
  const icon = inventoryIcon(item, selected);
  const painting =
    item.categorySymbol === 'IC_SPELL'
      ? 'scroll-blue'
      : item.categorySymbol === 'IC_REALM_SPELL'
        ? 'scroll-red'
        : item.categorySymbol === 'IC_BLOODAB'
          ? 'blood-ruby'
          : itemPainting(item.itemId);
  const original = assetUrl(view.pack, icon) ?? assetUrl(view.pack, 'UI/I_BLANK.PCX');
  return (
    <img
      alt=""
      draggable={false}
      src={painting ? art15(painting) : original}
      data-source-icon={icon}
      data-requested-icon={item.requestedIcons[selected ? 1 : 0]}
      onError={(e) => {
        if (original && e.currentTarget.getAttribute('src') !== original)
          e.currentTarget.src = original;
      }}
    />
  );
}
function Rack({ view, book }: { view: InventoryView; book: boolean }) {
  const {
    rows,
    category,
    categoryName,
    first,
    setFirst,
    selectedId,
    setSelectedId,
    setNotice,
    model,
    loaded,
    preparation,
  } = view;
  const scroll = (direction: -1 | 1) => setFirst(inventoryScroll(first, direction, rows.length));
  return (
    <div className="armory-list">
      <div className="armory-list-heading">
        <button aria-label="Scroll up" disabled={!first} onClick={() => scroll(-1)}>
          ▲
        </button>
        <h3>
          {preparation ? 'Prepare Magic' : categoryName}{' '}
          {rows.length > 0 && (
            <small>
              {rows.length > 6 ? first + 1 + '–' + (first + 6) + ' / ' : ''}
              {rows.length}
            </small>
          )}
        </h3>
        <button
          aria-label="Scroll down"
          disabled={first >= rows.length - 6}
          onClick={() => scroll(1)}
        >
          ▼
        </button>
      </div>
      <div
        role="listbox"
        aria-label={categoryName}
        data-first-row={first}
        data-row-count={rows.length}
        onWheel={(e) => {
          if (e.deltaY) scroll(e.deltaY > 0 ? 1 : -1);
        }}
      >
        {rows.slice(first, first + 6).map((row) => {
          const { item: it } = row;
          const id = it.itemId,
            active = id === selectedId;
          const instances = model.runtime.filter((i) => i.originalItemId === id);
          const worn = instances.some((i) => i.worn) || row.worn;
          const charges = instances.length === 1 ? row.charges : null;
          const spell = loaded?.spells.find((s) => s.itemId === id);
          const power = model.blood?.find(p=>p.id===id);
          const name = power?.name ?? itemName(it);
          const choose = () => {
            setSelectedId(active ? null : id);
            setNotice('');
          };
          return (
            <div
              key={id}
              role="option"
              aria-selected={active}
              tabIndex={0}
              data-item-id={id}
              data-worn={worn === null ? 'unverified' : String(worn)}
              data-prepared={category === 'IC_SPELL' ? 'unknown' : undefined}
              data-equipment-group={it.equipmentGroup ?? 'unverified'}
              title={name}
              onClick={choose}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  choose();
                }
              }}
            >
              <div className="armory-icon">
                <Miniature view={view} item={it} selected={active} />
              </div>
              <div className="armory-item-name">
                {name}
                {power && <small>{power.mode}</small>}
                {worn && <small>Worn</small>}
                {charges != null && charges < 255 && (
                  <small>
                    {charges} {charges === 1 ? 'charge' : 'charges'}
                  </small>
                )}
              </div>
              {!book && <b>×{row.sourceCopies}</b>}
              {spell && (
                <small>
                  {spell.type === 'WIZARD' ? 'Wizard' : 'Priest'} {spell.level}
                </small>
              )}
              {preparation && (
                <button
                  aria-label={'Memorize ' + name + ' — unavailable'}
                  disabled
                  title={PREPARATION_UNAVAILABLE}
                >
                  ±
                </button>
              )}
            </div>
          );
        })}
        {!rows.length && (
          <div className="armory-empty">
            <Emblem name={book ? 'ink' : 'coffer'} />
            {model.verified
              ? 'No verified entries in this category.'
              : 'No inventory member recovered. Possessions are unverified.'}
          </div>
        )}
      </div>
    </div>
  );
}

// Display contributions from the normalized campaign copy. Protection can be
// suppressed by a stronger worn copy. The native description is separate.
function ActiveBonuses({ details, view }: { details?: PersonalDetails; view: InventoryView }) {
  const item = details?.values.inventory.find((i) => i.instanceId === view.copy?.id);
  if (!item?.slot) return null;
  const entries = [
    ['AC', item.armorBonus],
    ['saves', item.saveBonus],
    ['attack', item.attackBonus],
    ['damage', item.damageBonus],
    ['caster level', item.casterBonus],
  ] as const;
  const bonuses = entries
    .filter(([, v]) => v)
    .map(([label, v]) => (v > 0 ? '+' : '') + v + ' ' + label);
  return bonuses.length ? (
    <p>
      <b>{bonuses.join(' · ')}</b>
    </p>
  ) : null;
}

function ItemRecord({ view, details }: { view: InventoryView; details?: PersonalDetails }) {
  const {
    copy,
    copies,
    selected,
    description,
    ready,
    model,
    giving,
    recipientId,
    setRecipientId,
    setCopyId,
    operate,
    actionButtons,
  } = view;
  const item = selected?.item,
    slot = item && itemSlot15(item.itemId);
  const effect = item && STRATEGIC_ITEMS15[item.itemId]?.effect;
  return (
    <section className="armory-detail" aria-label="Item details">
      {item ? (
        <>
          <div className="armory-preview">
            <Miniature view={view} item={item} selected />
            <div>
              <h3>{itemName(item)}</h3>
              {copy && (
                <span>
                  {slot
                    ? readable(slot) +
                      ' · ' +
                      (copy.worn ? 'Worn' : copy.worn === null ? 'Wear unverified' : 'Carried')
                    : model.deceased
                      ? 'Owner deceased'
                      : 'Carried'}
                  {copy.charges != null && copy.charges < 255
                    ? ' · ' + copy.charges + (copy.charges === 1 ? ' charge' : ' charges')
                    : itemUse15(item.itemId) || item.itemId === 124
                      ? ' · Charges unknown'
                      : ''}
                </span>
              )}
            </div>
          </div>
          <div className="folio-scroll armory-description" key={copy?.id ?? item.itemId}>
            {copy && (
              <section aria-label="Campaign effect">
                <h4>Birthright 1.5</h4>
                <ActiveBonuses details={details} view={view} />
                <p>{effect || personalEffect(item.itemId)}</p>
              </section>
            )}
            <h4>Sierra description</h4>
            <p>{description}</p>
            {copy && (
              <details>
                <summary>Provenance</summary>
                {copy.originalOwnerId} · Item {copy.originalItemId} · Copy {copy.sourceIndex + 1}
              </details>
            )}
          </div>
          {copies.length > 1 && copy && (
            <label>
              Copy
              <select aria-label="Copy" value={copy.id} onChange={(e) => setCopyId(e.target.value)}>
                {copies.map((c, i) => (
                  <option value={c.id} key={c.id}>
                    {i + 1} of {copies.length}
                    {c.worn ? ' · worn' : ''}
                    {c.charges != null && c.charges < 255 ? ' · charges ' + c.charges : ''}
                    {c.quick ? ' · slot ' + c.quick : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          {giving && copy && (
            <div className="armory-give">
              <label>
                Give to
                <select
                  aria-label="Give to"
                  value={recipientId}
                  disabled={!ready || !!copy.worn}
                  onChange={(e) => setRecipientId(e.target.value)}
                >
                  <option value="">Choose character</option>
                  {model.recipients.map((c) => (
                    <option value={c.id} key={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                disabled={!ready || !!copy.worn || !recipientId}
                onClick={() => void operate({ kind: 'transfer', recipientId })}
              >
                Confirm Give
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="armory-empty">
          <Emblem name="coffer" />
          <h3>Personal Treasury</h3>
          <p>
            {view.rows.length
              ? 'Select an item to inspect a copy.'
              : 'Choose a category to inspect its contents.'}
          </p>
        </div>
      )}
      <div className="armory-actions">{actionButtons}</div>
    </section>
  );
}

// Descriptive text for the personal effects in personal-items15 and adventure-party.
// Only an existing command or the expedition itself can apply them.
function personalEffect(id: number) {
  id=itemPower15(id);
  if(id===27||id===28)return 'While carried by a '+(id===27?'good':'evil')+' cleric, +1 Wisdom and +1 effective cleric level in Adventures.';
  if(id>=47&&id<=49)return '+1 effective wizard level in Adventures for a '+['neutral','evil','good'][id-47]+' wizard while carried.';
  if(id>=129&&id<=131)return 'A wizard can read this once in an Adventure. Study '+[5,3,1][id-129]+' unknown spells of ranks '+['1–3','4–6','7–9'][id-129]+' and prepare them after returning.';
  if ((id >= 73 && id <= 76) || (id >= 30 && id <= 32))
    return (
      '+' +
      (id >= 73 ? id - 72 : id - 29) +
      ' AC and saves while worn. Only the strongest protection applies.'
    );
  if (id >= 51 && id <= 55)
    return 'In an Adventure, temporarily adds +' + (id - 50) + ' to attack and damage.';
  if (id >= 56 && id <= 62)
    return 'In an Adventure, temporarily boosts attack and damage according to the recipient’s Strength.';
  if (id >= 83 && id <= 87) return 'In an Adventure, temporarily adds +' + (id - 82) + ' AC.';
  const uses: Record<number, string> = {
    21: 'Slows the party’s fall',
    22: 'Doubles speed and adds 1 AC',
    23: 'Improves party movement and jumping',
    24: 'Turns undead as a level 6 priest',
    25: 'Lets the party walk on water',
    26: 'Heals 1d3 HP',
    29: 'Opens keyed doors automatically while carried',
    35: 'Unlocks blue gem doors',
    36: 'Unlocks green gem doors',
    37: 'Unlocks doors sealed for the Gem of Passage',
    38: 'Moves the party to a safe map location',
    50: 'Deals 2d6 damage',
    63: 'Shrinks the party to one quarter size',
    64: 'Grants temporary invulnerability to a warrior',
    65: 'Floats the party above the floor at walking speed',
    66: 'Protects the party from fire',
    67: 'Grants flight',
    68: 'Heals 2d4 + 2 HP',
    69: 'Heals 3d6 + 3 HP',
    70: 'Slows the party’s fall',
    72: 'Doubles the party’s jump range',
    82: 'Revives a fallen companion',
    88: 'A cleric can heal 6–21 HP per use. A full staff has 3 charges',
    89: 'Deals 1d6 damage',
    90: 'Detects enemies',
    91: 'Deals 6d6 damage',
    92: 'Deals 6d6 damage',
    93: 'Illuminates the party',
    94: 'Deals 6d6 damage',
    95: 'Detects magic',
    96: 'Petrifies one foe on a failed save',
    97: 'Detects secrets',
    98: 'Adds two priest caster levels for 180 seconds',
  };
  if (uses[id]) return 'Adventure use · ' + uses[id] + '.';
  if (id === 71) return 'Grants fire resistance in Adventures while worn.';
  return itemSlot15(id)
    ? 'Personal equipment. Worn bonuses appear here when applied.'
    : 'No strategic use recorded.';
}

function ReferenceBook({ view, details }: { view: InventoryView; details?: PersonalDetails }) {
  const { category, selected, description, magic, model, preparation } = view;
  const blood = category === 'IC_BLOODAB';
  const power = blood && model.blood?.find(p=>p.id===selected?.item.itemId);
  const known = category === 'IC_REALM_SPELL' && !selected && !magic && details?.realmBook;
  return (
    <section className="folio-book reference-book" data-blood={blood}>
      <Rack view={view} book />
      <article className="armory-page">
        <h3>{blood ? 'Blood Abilities · 1.5' : known ? 'Known in this campaign' : magic ? 'Birthright 1.5' : 'Sierra record'}</h3>
        <div className="folio-scroll" key={String(!!magic) + category + view.selectedId}>
          {!magic && (
            <Emblem
              name={blood ? 'bloodstone' : category === 'IC_REALM_SPELL' ? 'realm' : 'astrolabe'}
            />
          )}
          {selected && <h4>{power ? power.name : itemName(selected.item)}</h4>}
          {power && <>
            <strong>{power.mode}{model.deceased ? ' · Deceased' : power.limit ? ' · Adventure' : ''}</strong>
            <p>{power.effect}</p>
            {!!power.limit && !model.deceased && <p>
              {power.limit}/{power.limit} per expedition · 1s recovery
              {power.id===218 && <><br />Battle · Commanders &amp; magic · 2.5s recovery</>}
            </p>}
            {details?.hdBlood?.ids.includes(power.id) && (
              <details>
                <summary>HD interpretation</summary>
                <p>{details.hdBlood.note}</p>
              </details>
            )}
          </>}
          {known && <p>{known.map((entry) => entry.name).join(' · ') || 'No known realm spells.'}</p>}
          {magic}
          {!magic && selected && !power && <p>{description}</p>}
          {!magic && !selected && (!known || view.rows.length > 0) && (
            <p>Choose {blood ? 'an ability' : 'a spell'} to read the original entry.</p>
          )}
          {preparation && <p>Personal preparation is available through the Spellbook.</p>}
          {category === 'IC_REALM_SPELL' && !!model.learnedSpells.length && (
            <p>
              Learned from tomes in 1.5 ·{' '}
              {model.learnedSpells.map((x) => readable(x.spellId)).join(', ')}
            </p>
          )}
        </div>
        {!blood && <div className="armory-actions">{view.actionButtons}</div>}
      </article>
    </section>
  );
}

export function InventoryFolio15({ view }: { view: InventoryView }) {
  const {
    model,
    pack,
    category,
    loaded,
    error,
    development,
    notice,
    onStatus,
    onClose,
    toolbar,
    switchCategory,
  } = view;
  const book = category !== 'IC_MUNDANE' && category !== 'IC_MAGITEM';
  const details = model.status.campaignDetails?.();
  const evidence = model.verified
    ? view.spellDetail
    : 'Missing source inventory · possessions remain unverified';
  return (
    <>
      <FolioHeader model={model.status} pack={pack} title={category==='IC_BLOODAB' ? 'Blood Abilities' : book ? 'Spellbook' : 'Inventory'} />
      <div className="armory-content">
        <div role="group" aria-label="Inventory categories" className="armory-tabs">
          {INVENTORY_CATEGORIES.map((tab, i) => (
            <button
              key={tab.id}
              aria-pressed={category === tab.id}
              disabled={!loaded}
              onClick={() => switchCategory(tab.id)}
            >
              <Emblem name={['coffer', 'ruby-ring', 'intelligence', 'realm', 'bloodstone'][i]!} />
              {tab.label}
            </button>
          ))}
        </div>
        {book ? (
          <ReferenceBook view={view} details={details} />
        ) : (
          <div className="armory-columns">
            <section className="armory-owner">
              <div className="armory-portrait">
                <FramedPortrait pack={pack} model={model.status} />
                <Purse model={model.status} />
              </div>
              <Equipped details={details} />
              {!!model.consumedItems.length && (
                <details className="armory-history folio-scroll">
                  <summary>Used or discarded ({model.consumedItems.length})</summary>
                  {model.consumedItems.map((i) => (
                    <p key={i.id}>
                      {personalItems15[i.originalItemId]?.name}{' '}
                      {model.learnedSpells.find((x) => x.instanceId === i.id)?.spellId}
                    </p>
                  ))}
                </details>
              )}
            </section>
            <section className="armory-rack">
              <Rack view={view} book={false} />
              <h3>Quick slots</h3>
              {view.quickSlots}
            </section>
            <ItemRecord view={view} details={details} />
          </div>
        )}
        <div className="armory-message" data-testid="inventory-evidence" role="status">
          {error ||
            notice ||
            (!loaded
              ? 'Loading Inventory…'
              : view.preparation
                ? PREPARATION_UNAVAILABLE
                : category==='IC_BLOODAB' ? 'Select an ability to see its effects. Use active powers during an expedition or battle.'
                : evidence ||
                  (view.copy
                    ? 'Choose a numbered slot to assign or clear a shortcut.'
                    : book
                      ? 'Sierra catalogue · Prepare personal spells in the Spellbook.'
                      : 'Personal inventory · Select an item to view its properties.'))}
          {view.unmapped.length > 0 && ' · Unmapped entries: ' + view.unmapped.length}
        </div>
      </div>
      <FolioFooter
        close={onClose}
        development={development}
        back={
          <button title="Status (S)" onClick={onStatus}>
            Status
          </button>
        }
      >
        {toolbar}
      </FolioFooter>
    </>
  );
}
