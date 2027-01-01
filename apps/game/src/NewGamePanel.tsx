import {
  realmSelectable,
  realmRegentCandidates,
  type RulesetId,
  type Scenario,
  type SelectionMode,
  type CampaignEventOptions,
  type CampaignDifficulty,
} from '../../../packages/core';
import { useEffect, useState } from 'react';
import { Herald } from '../../../packages/ui/Herald';
import { Icon } from '../../../packages/ui/Icon';
import { CharacterPortrait } from './CharacterPortrait';
import { courtForFaction, prepareCourt } from './council-art';
import type { OriginalAssets } from './original-assets';
import './new-game.css';
import { campaignAccessStrings as access, campaignEventStrings, campaignEventLabels, campaignEventGroups } from '../../../packages/ui/strings';

export function NewGamePanel({
  scenario,
  pack,
  realmId,
  onRealm,
  regentId,
  onRegent,
  ruleset,
  onRuleset,
  seed,
  onSeed,
  victoryTarget,
  onVictoryTarget,
  onStart,
  selectionMode,
  onAccess,
  onBack,
  domain15,
  onDomain15,
  management15,
  onManagement15,
  available15,
  busy,
  unavailable15,
  allowProvinceBids,
  onProvinceBids,
  allowIncorporation = false,
  onIncorporation,
  gorgonAnuireDiplomacy,
  onGorgonDiplomacy,
  expireIdleWars,
  onExpireIdleWars,
  eventOptions,
  difficulty,
  onCampaignChange,
}: {
  scenario: Scenario;
  pack: OriginalAssets;
  realmId: string;
  onRealm: (id: string) => void;
  regentId: string;
  onRegent: (id: string) => void;
  ruleset: RulesetId;
  onRuleset: (value: RulesetId) => void;
  seed: string;
  onSeed: (value: string) => void;
  victoryTarget: 300 | 400 | 500;
  onVictoryTarget: (value: 300 | 400 | 500) => void;
  onStart: () => void;
  selectionMode: SelectionMode;
  onAccess: (mode: SelectionMode) => void;
  onBack: () => void;
  domain15: boolean;
  onDomain15: (v: boolean) => void;
  management15: 'basic' | 'advanced' | 'expert';
  onManagement15: (v: 'basic' | 'advanced' | 'expert') => void;
  available15: boolean;
  busy: boolean;
  unavailable15: string;
  allowProvinceBids: boolean;
  onProvinceBids: (enabled: boolean) => void;
  allowIncorporation?: boolean;
  onIncorporation?: (v: boolean) => void;
  gorgonAnuireDiplomacy: boolean;
  onGorgonDiplomacy: (enabled: boolean) => void;
  expireIdleWars: boolean;
  onExpireIdleWars: (enabled: boolean) => void;
  eventOptions?: CampaignEventOptions;
  difficulty?: CampaignDifficulty;
  onCampaignChange?: (options: CampaignEventOptions, difficulty: CampaignDifficulty) => void;
}) {
  // Sort the filtered copy only. Scenario order is part of campaign identity.
  const realms = scenario.realms
    .filter((realm) => realmSelectable(scenario, realm.id, selectionMode))
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  const selected = realms.find((realm) => realm.id === realmId) ?? realms[0]!;
  const court = courtForFaction(Number(selected.original?.index));
  useEffect(() => {
    // Skip intermediate halls while the player scrolls through the domain list.
    const timer = window.setTimeout(() => void prepareCourt(court), 150);
    return () => window.clearTimeout(timer);
  }, [court]);
  const candidates = realmRegentCandidates(scenario, selected.id);
  const regent = candidates.find((candidate) => candidate.id === regentId) ?? selected.regent;
  const lieutenant = candidates.find((candidate) => candidate.id !== regent.id);
  const provinces = scenario.initial.provinces.filter(
    (province) => province.owner === realmId,
  ).length;
  const classes = regent.classes?.length
    ? regent.classes.map((entry) => `${entry.type} ${entry.level}`).join(' / ')
    : regent.class;

  const [advanced, setAdvanced] = useState(false);
  const validSeed = seed.trim() !== '' && Number.isInteger(Number(seed)) && Number(seed) >= 0 && Number(seed) <= 4294967295;

  return (
    <div className="new-game-panel" onKeyDown={event => {
      if (event.key === 'Escape' && advanced) {
        event.preventDefault();
        event.stopPropagation();
        setAdvanced(false);
      }
    }}>
      {advanced ? (
        <fieldset className="new-game-grid campaign-details" disabled={busy}>
          <section>
            <h3>Advanced options</h3>
            <label className="campaign-detail-field">Campaign seed
              <input aria-label="Campaign seed" inputMode="numeric" value={seed} onChange={event => onSeed(event.target.value)} />
            </label>
            {!validSeed && <p role="alert">Enter a whole number from 0 to 4294967295.</p>}
            {difficulty && eventOptions && onCampaignChange && <>
              <label className="campaign-detail-field">{campaignEventStrings.difficulty}
                <select value={difficulty} onChange={event => onCampaignChange(eventOptions, event.target.value as CampaignDifficulty)}>
                  <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
                </select>
              </label>
              <div className="campaign-event-buttons">
                <span>{campaignEventStrings.title}</span>
                {[true, false].map(value => <button key={String(value)} type="button" onClick={() =>
                  onCampaignChange(Object.fromEntries(Object.keys(eventOptions).map(key => [key, value])) as CampaignEventOptions, difficulty)}>
                  {value ? campaignEventStrings.allOn : campaignEventStrings.allOff}
                </button>)}
              </div>
            </>}
            {domain15 && <h3>{access.developer}</h3>}
            {domain15 && <label><input type="checkbox" checked={allowIncorporation} onChange={event => onIncorporation?.(event.target.checked)} />
              Allow landed vassal incorporation</label>}
            {domain15 && <label>
              <input type="checkbox" aria-label={access.gorgonDiplomacy} checked={gorgonAnuireDiplomacy}
                onChange={event => onGorgonDiplomacy(event.target.checked)} />
              {access.gorgonDiplomacy}
              <small>{access.gorgonDiplomacyDescription}</small>
            </label>}
            {domain15 && ruleset === 'ENHANCED' && <label>
              <input type="checkbox" checked={expireIdleWars} onChange={event => onExpireIdleWars(event.target.checked)} />
              End wars after 8 idle seasons
              <small>Battles, invasions, occupations and sieges restart the count.</small>
            </label>}
            {domain15 && <label><input type="checkbox" checked={allowProvinceBids}
              onChange={event => onProvinceBids(event.target.checked)} />
              Allow RP bids for Rule Province
              <small>Each RP adds 5 percentage points, up to 100%. One attempt per season.</small>
            </label>}
          </section>
          {eventOptions && difficulty && onCampaignChange && campaignEventGroups.map(({heading, keys}) =>
            <section key={heading} aria-label={heading}>
              <h3>{heading} · Developer</h3>
              {keys.map(key => <label key={key}>
                <input type="checkbox" checked={eventOptions[key]} onChange={event => onCampaignChange({...eventOptions, [key]:event.target.checked}, difficulty)} />
                {campaignEventLabels[key].label}
                <small>{campaignEventLabels[key].description}</small>
              </label>)}
            </section>)}
        </fieldset>
      ) : (
        <div className="new-game-grid">
          <section className="kingdom-picker" aria-labelledby="kingdom-heading">
            <h3 id="kingdom-heading">Choose a domain <span>{realms.length}</span></h3>
            <select className="kingdom-list" aria-label="Choose Anuire regent" size={11}
              value={realmId} onChange={event => onRealm(event.target.value)}>
              {realms.map(realm => <option key={realm.id} value={realm.id}>{realm.name}</option>)}
            </select>
          </section>
          <section className="regent-preview" aria-labelledby="regent-heading">
            <p className="new-game-kicker">Choose your regent</p>
            <h3 id="regent-heading">{selected.name}</h3>
            <div className="regent-candidates" role="group" aria-label="Choose your ruling regent">
              {candidates.map((candidate) => {
                const active = candidate.id === regent.id;
                return (
                  <button
                    type="button"
                    key={candidate.id}
                    aria-label={`Rule as ${candidate.name}`}
                    aria-pressed={active}
                    onClick={() => onRegent(candidate.id)}
                  >
                    <span className="regent-frame">
                      <CharacterPortrait
                        pack={pack}
                        character={candidate}
                        fallback={<Herald realm={selected} size={64} />}
                      />
                    </span>
                    <strong>{candidate.name}</strong>
                    <small>{active ? '✓ Regent' : 'Lieutenant'}</small>
                  </button>
                );
              })}
            </div>
            <h4>{regent.name}</h4>
            <p className="regent-class">{classes}</p>
            <dl className="regent-facts">
              <div>
                <dt>Bloodline</dt>
                <dd>{regent.bloodline.strength}</dd>
              </div>
              <div>
                <dt>Starting provinces</dt>
                <dd>{provinces}</dd>
              </div>
            </dl>

            {!lieutenant && <p>{selected.capital ? selected.motto : 'No second candidate'}</p>}
          </section>
          <section className="campaign-setup" aria-labelledby="campaign-heading">
            <h3 id="campaign-heading">Your campaign</h3>
          <label>
            Campaign version
            <select
              aria-label="Domain rules"
              value={domain15 ? '1.5' : 'legacy'}
              disabled={busy}
              onChange={(e) => onDomain15(e.target.value === '1.5')}
            >
              <option value="legacy">Birthright HD · Legacy</option>
              <option value="1.5" disabled={!available15}>
                Birthright 1.5
              </option>
            </select>
          </label>
          {domain15 && (
            <label>
              Management
              <select
                aria-label="Management mode"
                value={management15}
                disabled={busy}
                onChange={(e) => onManagement15(e.target.value as typeof management15)}
              >
                <option value="basic">Basic · automatic</option>
                <option value="advanced">Advanced · guided</option>
                <option value="expert">Expert · manual</option>
              </select>
            </label>
          )}

            <label>
              Ruleset
              <select
                aria-label="Ruleset"
                value={ruleset}
                onChange={(event) => onRuleset(event.target.value as RulesetId)}
              >
                <option value="ENHANCED">{domain15 && expireIdleWars
                  ? 'Enhanced · Developer · 8 idle seasons' : 'Enhanced · Developer · persistent wars'}</option>
                <option value="CLASSIC">Classic · seasonal wars</option>
              </select>
            </label>
            {scenario.policy?.strategicRules === 'pc-1997' && !domain15 && (
              <label>
                Empire difficulty
                <select
                  aria-label="Empire difficulty"
                  value={victoryTarget}
                  onChange={(event) =>
                    onVictoryTarget(Number(event.target.value) as 300 | 400 | 500)
                  }
                >
                  <option value="300">Easy · 300 points</option>
                  <option value="400">Medium · 400 points</option>
                  <option value="500">Hard · 500 points</option>
                </select>
              </label>
            )}

            <label>Faction access
              <select aria-label="Faction access" value={selectionMode} onChange={event=>onAccess(event.target.value as SelectionMode)}>
                <option value="CLASSIC">CLASSIC · {domain15 && scenario.maritimeRoutes ? 'standard domains' : 'original domains'}</option>
                <option value="UNRESTRICTED">UNRESTRICTED · Developer · all landed</option>
              </select>
            </label>
            <p className="campaign-goal">
              {domain15 ? 'Manage Adventures and Tactical Battles in Options.'
                : !available15 && unavailable15 ? 'Birthright 1.5 unavailable. ' + unavailable15 : scenario.victory.metric === 'empire-points'
                  ? 'Win ' + victoryTarget + ' Empire points through sovereignty, fealty and alliances.'
                  : 'Lead your domain to victory through expansion and alliances.'}
            </p>
          </section>
        </div>
      )}
      <footer className="new-game-footer" data-rules={domain15 ? '1.5' : 'legacy'}>
        <button type="button" disabled={busy} onClick={onBack}>Back to menu</button>
        <button type="button" disabled={busy} aria-expanded={advanced} onClick={()=>setAdvanced(!advanced)}>
          {advanced ? 'Back to selection' : 'Advanced options'}
        </button>
        <span aria-live="polite">
          <strong>{selected.name}</strong>
          <small>{validSeed ? regent.name : 'Check the seed in Advanced options'}</small>
        </span>
        <button type="button" onClick={onStart} disabled={busy || !validSeed}>
          Begin your reign <Icon name="arrow" />
        </button>
      </footer>
    </div>
  );
}
