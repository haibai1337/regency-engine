import { createContext, type ReactNode } from 'react';
import { CharacterPortrait } from './CharacterPortrait';
import { RealmDevice15 } from './DiplomacyShield15';
import type { CharacterStatusModel, characterDetails15 } from './character-status-data';
import type { OriginalAssets } from './original-assets';
import './character-folio15.css';

// The same personal development dialog is also launched from Adventure muster.
// Only apply this presentation when the launcher belongs to a character folio.
export const InCharacterFolio = createContext(false);
export type PersonalDetails = ReturnType<typeof characterDetails15>;

export const art15 = (name: string) => '/art/character15/' + name + '.webp';
export const readable = (s: string) =>
  s
    .replace(/^blood-/, '')
    .replace(/[-_:]/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b[a-z]/g, (c) => c.toUpperCase());
export function Emblem({ name }: { name: string }) {
  return <img className="folio-emblem" alt="" draggable={false} src={art15(name)} />;
}

type Subject = { model: CharacterStatusModel; pack: OriginalAssets };
export function FolioHeader({ model, pack, title }: Subject & { title: string }) {
  return (
    <header className="folio-heading">
      <div className="folio-title">
        <Emblem name="crown" />
        <div>
          {title}
          <Emblem name="sword" />
        </div>
      </div>
      <div className="folio-name">
        <h2 title={model.name}>{model.name}</h2>
        <span>
          {model.role}
          {model.deceased && ' · Deceased'}
        </span>
      </div>
      <div className="folio-domain">
        <span>{model.domainName}</span>
        <RealmDevice15
          pack={pack}
          realmId={model.owner}
          color={model.domainColor}
          index={model.figureRealm ?? undefined}
        />
      </div>
    </header>
  );
}
export function FramedPortrait({ model, pack }: Subject) {
  return (
    <div className="folio-portrait">
      <CharacterPortrait
        pack={pack}
        character={model}
        className="status-portrait"
        fallback={<span>Portrait unavailable</span>}
      />
    </div>
  );
}

// Paintings identify families of objects. Selection, effects and identity always
// come from the registry and instance, including when a native icon is the only art.
export function itemPainting(id: number) {
  if (id >= 11 && id <= 20) return 'key';
  if ((id >= 21 && id <= 25) || id === 107) return 'amulet';
  if (id >= 30 && id <= 32) return 'cloak';
  if (id === 33 || id === 34) return 'gloves';
  if (id === 35 || id === 39 || id === 41) return 'crystal';
  if (id === 42) return 'ioun-red';
  if (id === 49) return 'libram';
  if (id === 50) return 'necklace';
  if ([27, 28, 47, 48, 125, 126, 129, 130, 131, 132, 238].includes(id)) return 'tome';
  if (id >= 51 && id <= 67) return 'potion';
  if ([26, 68, 69].includes(id)) return 'healing';
  if ((id >= 70 && id <= 76) || id === 104) return 'ruby-ring';
  if ((id >= 77 && id <= 81) || id === 105) return 'emerald-ring';
  if (id === 117) return 'blue-ring';
  if ((id >= 83 && id <= 87) || (id >= 99 && id <= 103)) return 'scroll';
  if (id >= 90 && id <= 97) return 'wand';
  if ([88, 106, 124].includes(id)) return 'crozier';
  if ([112, 113, 114].includes(id)) return 'crown';
  return (
    {
      7: 'dagger',
      9: 'spear',
      10: 'sword-item',
      108: 'banner',
      111: 'chalice',
      115: 'coffer',
      116: 'hammer',
      118: 'robes',
      122: 'sword-item',
      123: 'sceptre',
      128: 'orb',
    } as Record<number, string>
  )[id];
}
function gearIcon(piece: PersonalDetails['equipped'][number]) {
  if (piece.itemId) return itemPainting(piece.itemId);
  const name = piece.name.toLowerCase();
  if (piece.slot === 'armor')
    return /plate/.test(name)
      ? 'plate'
      : /mail/.test(name)
        ? 'mail'
        : /leather/.test(name)
          ? 'hide'
          : undefined;
  if (piece.slot === 'weapon') {
    if (/staff/.test(name)) return 'staff';
    if (/axe/.test(name)) return 'axe';
    if (/hammer/.test(name)) return 'hammer';
    if (/dagger/.test(name)) return 'dagger';
    if (/mace/.test(name)) return 'flanged-mace';
    if (/morningstar/.test(name)) return 'mace';
    if (/sword|sabre|rapier/.test(name)) return 'sword-item';
  }
}
export function Equipped({ details }: { details?: PersonalDetails }) {
  return (
    <section className="folio-equipped" aria-label="Equipped items">
      <h3>Equipped</h3>
      <div className="folio-scroll">
        {details?.equipped.length ? (
          details.equipped.map((piece, i) => {
            const icon = gearIcon(piece);
            return (
              <div key={piece.instanceId ?? i} className="folio-piece">
                {icon && <Emblem name={icon} />}
                <span>
                  <small>{readable(piece.slot)}</small>
                  {piece.name}
                </span>
              </div>
            );
          })
        ) : (
          <p>{details ? 'No confirmed equipment.' : 'Equipment unavailable.'}</p>
        )}
      </div>
    </section>
  );
}
export function Purse({ model }: Pick<Subject, 'model'>) {
  return model.personalGold !== undefined ? (
    <span className="folio-purse">
      <Emblem name="purse" />
      {model.personalGold} gp
    </span>
  ) : null;
}
export function FolioFooter({
  children,
  development,
  close,
  back,
}: {
  children?: ReactNode;
  development?: ReactNode;
  close: () => void;
  back: ReactNode;
}) {
  return (
    <footer className="folio-footer">
      {children}
      <InCharacterFolio.Provider value>{development}</InCharacterFolio.Provider>
      {back}
      <button className="folio-primary" title="Done (D / Escape)" onClick={close}>
        Done
      </button>
    </footer>
  );
}
