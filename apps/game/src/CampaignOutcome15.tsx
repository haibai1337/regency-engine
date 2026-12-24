import { campaignCharacter, empireScore15, empireTarget15, rulingRegent } from '../../../packages/core';
import { CharacterPortrait } from './CharacterPortrait';
import type { SierraProps15 } from './SierraCampaign15';
import { StrategicImage, strategicMaterials } from './StrategicArt';
import { assetUrl } from './original-assets';
import './campaign-outcomes15.css';

/** A functional result in the production 1.5 flow; the result itself is saved by core. */
export function CampaignOutcome15(props: SierraProps15) {
  const { state: s, scenario: sc, pack, busy } = props;
  const result = s.campaignOutcomes15?.results.at(-1);
  const ruler =
    (result?.rulerId && campaignCharacter(sc, result.rulerId, s)) || rulingRegent(sc, s.playerRealm, s)!;
  const realm = sc.realms.find((r) => r.id === (result?.realmId ?? s.playerRealm))!;
  const score = result?.score ?? empireScore15(s, sc);
  const victory = s.outcome === 'victory';
  const canContinue =
    victory &&
    result?.kind === 'victory' &&
    !s.campaignOutcomes15?.continuations.some((c) => c.resultId === result.id);
  return (
    <main
      className="campaign-outcome15"
      style={strategicMaterials(pack)}
      aria-label="Campaign result"
    >
      <article
        style={{
          backgroundImage: `linear-gradient(#f1dfb9e8, #ddc28de8), url("${assetUrl(pack, 'UI/DTURN_BK.PCX')}")`,
        }}
      >
        <header>
          <CharacterPortrait pack={pack} state={s} character={ruler} className="outcome-ruler15" />
          <div>
            <p className="outcome-kicker15">
              {realm.name} · {ruler.name}
            </p>
            <h1>{victory ? 'The Iron Throne of Anuire is yours.' : 'Your reign has ended.'}</h1>
            <p>
              {victory
                ? `${ruler.name} is acclaimed Emperor. Your victory is recorded.`
                : result?.reason === 'regent-death'
                  ? 'Your regent has died.'
                  : 'Your domain no longer meets its required survival conditions.'}
            </p>
          </div>
          {victory && (
            <StrategicImage
              pack={pack}
              id="UI/CROWN_TL.PCX"
              alt="Imperial crown"
              className="outcome-crown15"
            />
          )}
        </header>
        <h2>
          {victory ? 'Victory' : 'Defeat'} · {score.total} /{' '}
          {result?.target ?? empireTarget15(s.difficulty)} empire points
        </h2>
        <dl className="outcome-score15">
          <dt>Sovereign provinces</dt>
          <dd>{score.sovereign}</dd>
          <dt>Vassal provinces</dt>
          <dd>{score.vassals}</dd>
          <dt>Full alliances</dt>
          <dd>{score.fullAlliances}</dd>
          <dt>Permissive alliances</dt>
          <dd>{score.permissiveAlliances}</dd>
          <dt>Special province conquest</dt>
          <dd>{score.conquest}</dd>
          {!!score.relics && <><dt>Relics of Power</dt><dd>{score.relics}</dd></>}
        </dl>
        <p>
          {victory
            ? 'Continue the same campaign as Emperor, or begin another reign.'
            : 'You may load an earlier campaign or begin another reign.'}
        </p>
        <footer>
          {canContinue && (
            <button disabled={busy} onClick={() => void props.issue({ type: 'ContinueEmpire15' })}>
              Continue Empire
            </button>
          )}
          <button disabled={busy} onClick={props.save}>
            Save result
          </button>
          <button disabled={busy} onClick={() => props.open('load')}>
            Load campaign
          </button>
          <button disabled={busy} onClick={() => props.open('new')}>
            Begin another reign
          </button>
          <button disabled={busy} onClick={() => props.open('menu')}>
            Main menu
          </button>
        </footer>
      </article>
    </main>
  );
}
