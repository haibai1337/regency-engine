import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { originalAudio } from './audio';
import { clearTerrainCache } from '../../../packages/rendering/terrain-cache';
import { UpdateStatus, type DesktopUpdates } from './DesktopUpdates';
import type { OriginalAssets } from './original-assets';
import type { Settings } from './storage';
import './options.css';
import { campaignAccessStrings as access, campaignEventStrings as text,
  campaignEventLabels, campaignEventGroups } from '../../../packages/ui/strings';
import { campaignVersion, difficultyLabel, managementLabels, validCampaignSeed, type CampaignSetup } from './campaign-options';

const sections = {
  setup: 'Setup', rules: 'Rules', events: 'Events',
  map: 'Interface & Map', audio: 'Audio', system: 'System',
};
type Section = keyof typeof sections;

function Developer() {
  return <span className="options-dev" title={access.developer}>DEV</span>;
}

function FixedValue({ children }: { children: ReactNode }) {
  return <span className="options-fixed">
    {children}
    <svg role="img" aria-label="Fixed at campaign start" width="17" height="19" viewBox="0 0 16 18">
      <path d="M4 8V5a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="2" y="7" width="12" height="10" rx="2" fill="currentColor" />
      <path stroke="#f4dfb2" strokeWidth="2" d="M8 10v4" />
    </svg>
  </span>;
}

function Setting({ label, hint, developer, children }: {
  label: string; hint?: string; developer?: boolean; children: ReactNode;
}) {
  return <div className="options-setting">
    <div>
      <strong>{label}</strong>{developer && <Developer />}
      {hint && <p>{hint}</p>}
    </div>
    {children}
  </div>;
}

function Choice<T extends string>({ label, value, choices, onChange, fixed, disabled, hint, developer }: {
  label: string; value: T; choices: Record<T, string>; onChange: (choice: T) => void;
  fixed?: boolean; disabled?: boolean; hint?: string; developer?: boolean;
}) {
  return <Setting label={label} developer={developer} hint={hint}>
    {fixed ? <FixedValue>{choices[value]}</FixedValue> :
      <select aria-label={label} value={value} disabled={disabled}
        onChange={event => onChange(event.target.value as T)}>
        {(Object.keys(choices) as T[]).map(key => <option key={key} value={key}>{choices[key]}</option>)}
      </select>}
  </Setting>;
}

function Toggle({
  label,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="options-toggle"
      role="switch"
      disabled={disabled}
      aria-label={label}
      aria-checked={checked}
      onClick={() => onChange(!checked)}
    >
      <span className="options-toggle-track" aria-hidden="true">
        <span />
      </span>
      <b aria-hidden="true">{checked ? 'On' : 'Off'}</b>
    </button>
  );
}

interface PanelProps {
  updates?: DesktopUpdates;
  pack: OriginalAssets;
  settings: Settings;
  onChange: (next: Settings) => void;
  onClose: () => void;
  fromSelection: boolean;
  setup: CampaignSetup;
  activeCampaign: boolean;
  available15: boolean;
  unavailable15: string;
  legacyEmpire: boolean;
  managementFrozen: boolean;
  campaignBusy: boolean;
  campaignModes: { adventures: boolean; tacticalBattles: boolean };
  onModeChange: (mode: 'adventures' | 'tacticalBattles', enabled: boolean) => void;
  onCampaignChange: (patch: Partial<CampaignSetup>) => void;
}

function Setup({ setup: s, onCampaignChange: change, activeCampaign: active, managementFrozen,
  available15, unavailable15, legacyEmpire, campaignModes, onModeChange }: PanelProps) {
  const valid = validCampaignSeed(s.seed);
  return <>
    <Setting label="Campaign version" hint={!available15 ? unavailable15 : undefined}>
      {active ? <FixedValue>{campaignVersion(s.domain15)}</FixedValue> :
        <select aria-label="Campaign version" value={s.domain15 ? '1.5' : 'legacy'}
          onChange={e => change({ domain15: e.target.value === '1.5' })}>
          <option value="1.5" disabled={!available15}>{campaignVersion(true)}</option>
          <option value="legacy">{campaignVersion(false)}</option>
        </select>}
    </Setting>
    <Choice label={text.difficulty} value={s.difficulty} choices={{
      easy: difficultyLabel('easy', s.domain15), medium: difficultyLabel('medium', s.domain15),
      hard: difficultyLabel('hard', s.domain15),
    }} onChange={difficulty => change({ difficulty })} />
    {s.domain15 ? <Choice label="Management mode" value={s.management} choices={managementLabels}
      disabled={managementFrozen} hint={managementFrozen ? 'Finish Maintenance before changing this policy.' : undefined}
      onChange={management => change({ management })} />
      : legacyEmpire && <Choice label="Victory target" fixed={active} value={String(s.victoryTarget)}
          choices={{ '300': '300 points', '400': '400 points', '500': '500 points' }}
          onChange={target => change({ victoryTarget: Number(target) as CampaignSetup['victoryTarget'] })} />}
    <Choice label="Faction access" value={s.selectionMode} fixed={active && s.domain15}
      developer={s.selectionMode === 'UNRESTRICTED'}
      choices={{ CLASSIC: 'CLASSIC · standard domains', UNRESTRICTED: 'UNRESTRICTED · all landed' }}
      onChange={selectionMode => change({ selectionMode })} />
    <Setting label="Campaign seed">
      {active ? <FixedValue>{s.seed}</FixedValue> :
        <input aria-label="Campaign seed" inputMode="numeric" value={s.seed} aria-invalid={!valid}
          onChange={e => change({ seed: e.target.value })} />}
    </Setting>
    {!valid && <p className="options-invalid" role="alert">Enter a whole number from 0 to 4294967295.</p>}
    {s.domain15 && <>
      <h4>Game modes <small>{active ? 'This campaign' : 'Defaults saved on this device'}</small></h4>
      {([['adventures', 'Adventures', 'Discover sites and lead a party.'],
        ['tacticalBattles', 'Tactical Battles', 'Choose Manual or Auto for each eligible battle.']] as const)
        .map(([key, label, hint]) => <Setting key={key} label={label} hint={hint}>
          <Toggle label={label} checked={campaignModes[key]} onChange={enabled => onModeChange(key, enabled)} />
        </Setting>)}
    </>}
  </>;
}

function Rules({ setup: s, onCampaignChange: change, activeCampaign: active }: PanelProps) {
  const seasonal = s.ruleset === 'CLASSIC';
  function rule(key: 'unrestrictedDiplomacy' | 'gorgonAnuireDiplomacy' | 'expireIdleWars' |
    'allowLandedVassalIncorporation' | 'allowProvinceBids', label: string, hint: string, fixed = false) {
    return <Setting label={label} hint={hint}>
      {fixed ? <FixedValue>{s[key] ? 'On' : 'Off'}</FixedValue> :
        <Toggle label={label} checked={s[key]} onChange={enabled => change({ [key]: enabled })} />}
    </Setting>;
  }
  return <>
    <Choice label="Ruleset" value={s.ruleset} fixed={active} developer={!seasonal}
      choices={{ CLASSIC: 'Classic', ENHANCED: 'Enhanced' }}
      hint={seasonal ? 'Wars end each season.' : s.domain15 && s.expireIdleWars
        ? 'Wars can end after eight idle seasons.' : 'Wars persist across seasons.'}
      onChange={ruleset => change({ ruleset })} />
    <h4>Diplomacy &amp; war <Developer /></h4>
    {rule('unrestrictedDiplomacy', access.diplomacy, access.diplomacyDescription, active && s.domain15)}
    {s.domain15 && <>
      {rule('gorgonAnuireDiplomacy', access.gorgonDiplomacy, access.gorgonDiplomacyDescription)}
      {!seasonal && rule('expireIdleWars', 'End wars after 8 idle seasons',
        'Battles, invasions, occupations and sieges restart the count. Turning this off clears all counts.')}
      <h4>Domain rules <Developer /></h4>
      {rule('allowLandedVassalIncorporation', 'Allow landed vassal incorporation',
        'Incorporate landed vassals by paid ceremony. Completed incorporations are preserved.')}
      {rule('allowProvinceBids', 'Allow RP bids for Rule Province',
        'Each RP adds 5 percentage points, up to 100%. One attempt per season.', active)}
    </>}
  </>;
}

function Events({ setup: { eventOptions }, onCampaignChange: change }: PanelProps) {
  return <div className="options-events">
    <div className="options-event-toolbar">
      <Developer />
      <div>
        {[true, false].map(enabled => <button key={String(enabled)} type="button" onClick={() =>
          change({ eventOptions: Object.fromEntries(Object.keys(eventOptions).map(key => [key, enabled])) as typeof eventOptions })}>
          {enabled ? text.allOn : text.allOff}
        </button>)}
      </div>
    </div>
    {campaignEventGroups.map(({ heading, keys }) => <section key={heading} aria-label={heading}>
      <h4>{heading}</h4>
      {keys.map(key => <div className="options-setting" key={key}>
        <strong>{campaignEventLabels[key].label}</strong>
        <Toggle label={campaignEventLabels[key].label} checked={eventOptions[key]}
          onChange={enabled => change({ eventOptions: { ...eventOptions, [key]: enabled } })} />
        <p>{campaignEventLabels[key].description}</p>
      </div>)}
    </section>)}
  </div>;
}

function InterfaceOptions({ setup, settings, onChange }: PanelProps) {
  return <>
    <Choice label="Game resolution" value={settings.fullHD ? 'full-hd' : 'window'}
      choices={{ window: 'Fit window', 'full-hd': 'Full HD · 1920 × 1080' }}
      hint={settings.fullHD ? 'Scaled to fit your screen.' : 'Uses the entire window.'}
      onChange={size => onChange({ ...settings, fullHD: size === 'full-hd' })} />
    <Setting label="Larger interface text" hint="Make council text easier to read.">
      <Toggle label="Larger interface text" checked={settings.largeText}
        onChange={largeText => onChange({ ...settings, largeText })} />
    </Setting>
    <Setting label="Show chances as percentages" hint="Off shows the required d20 roll.">
      <Toggle label="Show chances as percentages" checked={!!settings.percentageOdds}
        onChange={percentageOdds => onChange({ ...settings, percentageOdds })} />
    </Setting>
    <h4>Map</h4>
    <Setting label="Province labels" hint="Show names and levels on the map.">
      <Toggle label="Province labels" checked={settings.labels}
        onChange={labels => onChange({ ...settings, labels })} />
    </Setting>
    {setup.domain15 && <Setting label={access.showAllUnits} hint={access.showAllUnitsDescription} developer>
      <Toggle label={access.showAllUnits} checked={!!settings.showAllUnits}
        onChange={showAllUnits => onChange({ ...settings, showAllUnits })} />
    </Setting>}
  </>;
}

function AudioOptions({ pack, settings, onChange }: PanelProps) {
  const [playback, setPlayback] = useState(originalAudio.status);
  useEffect(() => originalAudio.subscribe(() => setPlayback(originalAudio.status)), []);
  const status = settings.muted
    ? 'All audio is muted. Your channel settings are preserved.'
    : !settings.musicEnabled
      ? 'Music is off. Sound effects remain available.'
      : settings.musicVolume === 0
        ? 'Music volume is at zero. Raise the slider to hear it.'
        : playback.playing
          ? 'Original soundtrack playing'
          : 'Music will resume after a click or key press.';
  return <div className="options-audio">
    <div className="options-setting options-soundtrack">
      <div>
        <strong>Original soundtrack</strong>
        <p>The music of Birthright: The Gorgon’s Alliance.</p>
      </div>
      <Toggle
        label="Original soundtrack"
        checked={settings.musicEnabled}
        onChange={(value) => onChange({ ...settings, musicEnabled: value })}
      />
    </div>
    {(['musicVolume', 'effectsVolume'] as const).map((key) => {
      const label = key === 'musicVolume' ? 'Music volume' : 'Effects volume';
      return (
        <div className="options-volume" key={key}>
          <div>
            <label htmlFor={`options-${key}`}>{label}</label>
            <output htmlFor={`options-${key}`}>{Math.round(settings[key] * 100)}%</output>
          </div>
          <input
            id={`options-${key}`}
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={settings[key]}
            style={{ '--volume-fill': `${settings[key] * 100}%` } as CSSProperties}
            aria-valuetext={`${Math.round(settings[key] * 100)} percent`}
            onChange={(event) =>
              onChange({ ...settings, [key]: Number(event.target.value) })
            }
          />
        </div>
      );
    })}
    <div className={`options-setting options-master ${settings.muted ? 'is-muted' : ''}`}>
      <div>
        <strong>Mute all audio</strong>
        <p>Silence music and effects together.</p>
      </div>
      <Toggle
        label="Mute all audio"
        checked={settings.muted}
        onChange={(value) => onChange({ ...settings, muted: value })}
      />
    </div>
    <p className="options-playback" role="status" data-testid="audio-status">
      <span
        className={playback.playing && !settings.muted ? 'is-playing' : ''}
        aria-hidden="true"
      />
      {status}
    </p>
    {playback.error && (
      <div className="options-audio-error" role="alert">
        <p>{playback.error}</p>
        <button onClick={originalAudio.unlock}>Resume playback</button>
      </div>
    )}
    <div className="options-audio-tools">
      <button onClick={() => originalAudio.effect('council')}>Test sound effects</button>
      <span>
        {settings.campaignTrack === 'default'
          ? 'Strategy music · original 105'
          : 'Manual recording override'}
      </span>
    </div>
    <details className="options-recordings">
      <summary>Recording selection &amp; original catalog</summary>
      <label htmlFor="options-recording">Strategy recording</label>
      <select
        id="options-recording"
        value={settings.campaignTrack}
        onChange={(event) => onChange({ ...settings, campaignTrack: event.target.value })}
      >
        <option value="default">Original realm / domain music (105)</option>
        {Object.keys(pack.assets)
          .filter((id) => /^MUSIC\//.test(id))
          .map((id) => (
            <option key={id} value={id}>
              Adventure recording {id.replace('MUSIC/', '')} (manual override)
            </option>
          ))}
      </select>
      {import.meta.env.MODE !== 'engine' && <a href="/original/catalog.html" target="_blank" rel="noreferrer">
        Browse the original recordings
      </a>}
    </details>
  </div>;
}

function SystemOptions({ settings, onChange, updates }: PanelProps) {
  const [cacheStatus, setCacheStatus] = useState('');
  useEffect(() => {
    if (updates?.status.next) updates.dismiss();
  }, [updates?.status.next]);
  return <>
    <Setting label="Automatic saves" hint="Save each round and at key events.">
      <Toggle label="Automatic saves" checked={settings.autosave}
        onChange={autosave => onChange({ ...settings, autosave })} />
    </Setting>
    <div className="options-setting">
      <div>
        <strong>Relief map cache</strong>
        <p role="status">{cacheStatus || 'Keeps saves and installed art intact.'}</p>
      </div>
      <button type="button" className="options-clear-cache" aria-label="Clear Relief map cache"
        disabled={cacheStatus === 'Clearing…'} onClick={async () => {
          setCacheStatus('Clearing…');
          try {
            await clearTerrainCache();
            setCacheStatus('Local terrain cache cleared.');
          } catch { setCacheStatus('Storage unavailable. Try again later.'); }
        }}>Clear</button>
    </div>
    {updates && (
      <div className="options-updates">
        <section className="options-group" aria-label="Update settings">
          <h3>Update settings</h3>
          <div className="options-setting">
            <strong>Automatically check for updates</strong>
            <Toggle label="Automatically check for updates" checked={updates.status.autoCheck}
              disabled={updates.busy} onChange={autoCheck => updates.configure({ autoCheck })} />
          </div>
          <div className="options-setting">
            <div>
              <strong>Automatically download updates</strong>
              <p>You choose when to restart.</p>
            </div>
            <Toggle label="Automatically download updates" checked={updates.status.autoDownload}
              disabled={updates.busy} onChange={autoDownload => updates.configure({ autoDownload })} />
          </div>
          <div className="options-setting">
            <label htmlFor="update-channel"><strong>Update channel</strong></label>
            <select id="update-channel" value={updates.status.channel} disabled={updates.busy}
              onChange={e => updates.configure({ channel: e.target.value === 'preview' ? 'preview' : 'stable' })}>
              <option value="stable">Stable</option>
              <option value="preview">Preview</option>
            </select>
          </div>
          <p>Preview includes early releases that may require a new campaign.</p>
        </section>
        <UpdateStatus updates={updates} />
      </div>
    )}
  </>;
}

const panels = { setup: Setup, rules: Rules, events: Events, map: InterfaceOptions, audio: AudioOptions, system: SystemOptions };

export function OptionsPanel(props: PanelProps) {
  const [tab, setTab] = useState<Section>('setup');
  const campaign = tab === 'setup' || tab === 'rules' || tab === 'events';
  const Panel = panels[tab];
  const note = !campaign ? 'Preferences are saved on this device.'
    : !props.activeCampaign ? 'Campaign settings apply to the next game in this session.'
    : tab === 'events' ? text.timing
    : 'Changes apply to this campaign. Locked values were set at launch.';
  function navigation(heading: string, tabs: Section[]) {
    return <section aria-label={heading}>
      <h3>{heading}</h3>
      {tabs.map(key => <button key={key} type="button" aria-pressed={tab === key}
        autoFocus={props.fromSelection && key === 'setup'} onClick={() => setTab(key)}>
        {tab === key && <span aria-hidden="true">◆</span>}{sections[key]}
      </button>)}
    </section>;
  }
  return <div className="options-panel">
    <div className="options-layout">
      <nav className="options-tabs" aria-label="Options sections">
        {navigation('Campaign', ['setup', 'rules', 'events'])}
        {navigation('Game', ['map', 'audio', 'system'])}
      </nav>
      <fieldset key={tab} className="options-sheet" aria-labelledby="options-heading"
        disabled={campaign && props.campaignBusy}>
        <h3 id="options-heading">{campaign && 'Campaign '}{sections[tab]}<span aria-hidden="true">✥</span></h3>
        <Panel {...props} />
      </fieldset>
    </div>
    <footer className="options-footer">
      <span>{note}</span>
      <button onClick={props.onClose}>{props.fromSelection ? 'Back to selection' : 'Done'}</button>
    </footer>
  </div>;
}
