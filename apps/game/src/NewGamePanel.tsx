import { realmSelectable, realmRegentCandidates, type Scenario } from '../../../packages/core';
import { useEffect, useRef } from 'react';
import { Herald } from '../../../packages/ui/Herald';
import { Icon } from '../../../packages/ui/Icon';
import { CharacterPortrait } from './CharacterPortrait';
import { courtForFaction, prepareCourt } from './council-art';
import type { OriginalAssets } from './original-assets';
import './new-game.css';
import { campaignVersion, difficultyLabel, managementLabels, validCampaignSeed, type CampaignSetup } from './campaign-options';

export function NewGamePanel({
  scenario, pack, realmId, onRealm, regentId, onRegent, setup, onStart, onBack, onOptions, busy, unavailable15,
}: {
  scenario: Scenario;
  pack: OriginalAssets;
  realmId: string;
  onRealm: (id: string) => void;
  regentId: string;
  onRegent: (id: string) => void;
  setup: CampaignSetup;
  onStart: () => void;
  onBack: () => void;
  onOptions: () => void;
  busy: boolean;
  unavailable15: string;
}) {
  const { domain15, selectionMode, seed, ruleset, difficulty } = setup;
  // Sort the filtered copy only. Scenario order is part of campaign identity.
  const realms = scenario.realms
    .filter((realm) => realmSelectable(scenario, realm.id, selectionMode))
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  const selected = realms.find((realm) => realm.id === realmId) ?? realms[0]!;
  const domainList = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    // Returning from Options remounts the list. Reveal the selection without taking focus.
    const frame = requestAnimationFrame(() => {
      domainList.current?.selectedOptions[0]?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, []);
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

  const validSeed = validCampaignSeed(seed);
  const eventCount = Object.values(setup.eventOptions).filter(Boolean).length;
  return (
    <div className="new-game-panel">
        <div className="new-game-grid">
          <section className="kingdom-picker" aria-labelledby="kingdom-heading">
            <h3 id="kingdom-heading">Choose a domain <span>{realms.length}</span></h3>
            <select ref={domainList} className="kingdom-list" aria-label="Choose Anuire regent" size={11}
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
            <dl className="campaign-summary">
              <div><dt>Version</dt><dd>{campaignVersion(domain15)}</dd></div>
              <div><dt>Difficulty</dt><dd>{difficultyLabel(difficulty, domain15)}</dd></div>
              {domain15 ? <div><dt>Management</dt><dd>{managementLabels[setup.management]}</dd></div>
                : scenario.policy?.strategicRules === 'pc-1997' &&
                  <div><dt>Victory target</dt><dd>{setup.victoryTarget} points</dd></div>}
              <div><dt>Ruleset</dt><dd>{ruleset === 'CLASSIC' ? 'Classic' : 'Enhanced'}</dd></div>
              <div><dt>Faction access</dt><dd>{selectionMode}</dd></div>
              <div><dt>Events enabled</dt><dd>{eventCount} / {Object.keys(setup.eventOptions).length}</dd></div>
            </dl>
            <p className="campaign-goal">
              {unavailable15 && !domain15 ? 'Birthright 1.5 unavailable. ' + unavailable15
                : scenario.victory.metric === 'empire-points' || domain15
                  ? 'Earn Empire points through sovereignty, fealty and alliances.'
                  : 'Lead your domain to victory through expansion and alliances.'}
            </p>
            <button type="button" className="campaign-configure" autoFocus disabled={busy} onClick={onOptions}>
              <Icon name="settings" /> Campaign Options
            </button>
            {!validSeed && <p role="alert">Check the seed in Campaign Options.</p>}
          </section>
        </div>
      <footer className="new-game-footer" data-rules={domain15 ? '1.5' : 'legacy'}>
        <button type="button" disabled={busy} onClick={onBack}>Back to menu</button>
        <span aria-live="polite">
          <strong>{selected.name}</strong>
          <small>{regent.name}</small>
        </span>
        <button type="button" onClick={onStart} disabled={busy || !validSeed}>
          Begin your reign <Icon name="arrow" />
        </button>
      </footer>
    </div>
  );
}
