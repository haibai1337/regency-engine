import { useEffect, useState, type CSSProperties } from 'react';
import { originalAudio } from './audio';
import { clearTerrainCache } from '../../../packages/rendering/terrain-cache';
import { UpdateStatus, type DesktopUpdates } from './DesktopUpdates';
import type { OriginalAssets } from './original-assets';
import type { Settings } from './storage';
import './options.css';
import type {
  CampaignDifficulty,
  CampaignEventOptions,
  SelectionMode,
} from '../../../packages/core';
import { campaignEventStrings as text, campaignEventLabels, campaignEventGroups } from '../../../packages/ui/strings';
import { campaignAccessStrings as access } from '../../../packages/ui/strings';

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
export function OptionsPanel({
  updates,
  pack,
  settings,
  onChange,
  onClose,
  eventOptions,
  difficulty,
  activeCampaign,
  campaignModes,
  onModeChange,
  onCampaignChange,
  campaignBusy = false,
  selectionMode,
  unrestrictedDiplomacy,
  onAccessChange,
  gorgonAnuireDiplomacy,
  onGorgonDiplomacy,
  allowIncorporation = false,
  incorporationAvailable = true,
  onIncorporation,
  expireIdleWars,
  onExpireIdleWars,
}: {
  updates?: DesktopUpdates;
  pack: OriginalAssets;
  settings: Settings;
  onChange: (next: Settings) => void;
  onClose: () => void;
  eventOptions: CampaignEventOptions;
  difficulty: CampaignDifficulty;
  activeCampaign: boolean;
  campaignModes?: { adventures: boolean; tacticalBattles: boolean };
  onModeChange: (mode: 'adventures' | 'tacticalBattles', enabled: boolean) => void;
  onCampaignChange: (events: CampaignEventOptions, difficulty: CampaignDifficulty) => void;
  campaignBusy?: boolean;
  selectionMode: SelectionMode;
  unrestrictedDiplomacy: boolean;
  onAccessChange: (mode: SelectionMode, diplomacy: boolean) => void;
  gorgonAnuireDiplomacy?: boolean;
  onGorgonDiplomacy: (enabled: boolean) => void;
  allowIncorporation?: boolean;
  incorporationAvailable?: boolean;
  onIncorporation?: (v: boolean) => void;
  expireIdleWars?: boolean;
  onExpireIdleWars: (enabled: boolean) => void;
}) {
  const [tab, setTab] = useState<'general' | 'events' | 'access' | 'updates'>('general');
  const [playback, setPlayback] = useState(originalAudio.status);
  const [cacheStatus, setCacheStatus] = useState('');
  useEffect(() => originalAudio.subscribe(() => setPlayback(originalAudio.status)), []);
  useEffect(() => {
    if (tab === 'updates' && updates?.status.next) updates.dismiss();
  }, [tab, updates?.status.next]);
  const game = [
    {
      key: 'autosave',
      label: 'Automatic saves',
      description: 'Save each round and at key events.',
    },
    {
      key: 'largeText',
      label: 'Larger interface text',
      description: 'Make council text easier to read.',
    },
    {
      key: 'labels',
      label: 'Province labels',
      description: 'Show names and levels on the map.',
    },
    {
      key: 'percentageOdds',
      label: 'Show chances as percentages',
      description: 'Off shows the required d20 roll.',
    },
  ] as const;
  const status = settings.muted
    ? 'All audio is muted. Your channel settings are preserved.'
    : !settings.musicEnabled
      ? 'Music is off. Sound effects remain available.'
      : settings.musicVolume === 0
        ? 'Music volume is at zero. Raise the slider to hear it.'
        : playback.playing
          ? 'Original soundtrack playing'
          : 'Music will resume after a click or key press.';
  return (
    <div className="options-panel">
      {tab === 'general' && (
        <p className="options-intro">
          {activeCampaign && campaignModes ? 'Adventures and Tactical Battles apply to this campaign.' : 'Game preferences are saved on this device.'}
        </p>
      )}
      <nav className="options-tabs" aria-label="Options sections">
        <button aria-pressed={tab === 'general'} onClick={() => setTab('general')}>
          Game &amp; Audio
        </button>
        <button aria-pressed={tab === 'events'} onClick={() => setTab('events')}>
          {text.title}
        </button>
        <button aria-pressed={tab === 'access'} onClick={() => setTab('access')}>
          {access.title}
        </button>
        {updates && <button aria-pressed={tab === 'updates'} onClick={() => setTab('updates')}>
          Updates
        </button>}
      </nav>
      {tab === 'updates' && updates ? (
        <div className="options-grid options-updates">
          <section className="options-group options-game" aria-label="Update settings">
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
      ) : tab === 'access' ? (
        <div className="options-grid options-access">
          <section className="options-group" aria-label={access.title}>
            <h3>{access.developer} · {access.title}</h3>
            {campaignModes && <div className="options-setting">
              <div>
                <strong>{access.showAllUnits}</strong>
                <p>{access.showAllUnitsDescription}</p>
              </div>
              <Toggle label={access.showAllUnits} checked={!!settings.showAllUnits}
                onChange={showAllUnits => onChange({ ...settings, showAllUnits })} />
            </div>}
            <div className="options-setting">
              <div>
                <strong>{access.selection}</strong>
                <p>{access.selectionDescription}</p>
              </div>
              <Toggle
                label={access.selection}
                checked={selectionMode === 'UNRESTRICTED'}
                onChange={(value) =>
                  onAccessChange(value ? 'UNRESTRICTED' : 'CLASSIC', unrestrictedDiplomacy)
                }
              />
            </div>
            <div className="options-setting">
              <div>
                <strong>{access.diplomacy}</strong>
                <p>{access.diplomacyDescription}</p>
              </div>
              <Toggle
                label={access.diplomacy}
                checked={unrestrictedDiplomacy}
                onChange={(value) => onAccessChange(selectionMode, value)}
              />
            </div>
            {gorgonAnuireDiplomacy !== undefined && (
              <div className="options-setting">
                <div>
                  <strong>{access.gorgonDiplomacy}</strong>
                  <p>{access.gorgonDiplomacyDescription}</p>
                </div>
                <Toggle
                  label={access.gorgonDiplomacy}
                  checked={gorgonAnuireDiplomacy}
                  disabled={campaignBusy}
                  onChange={onGorgonDiplomacy}
                />
              </div>
            )}
            {expireIdleWars !== undefined && (
              <div className="options-setting">
                <div>
                  <strong>End wars after 8 idle seasons</strong>
                  <p>
                    Battles, invasions, occupations and sieges restart the count for both sides.
                    Only full seasons count. Switching this off clears the counts.
                  </p>
                </div>
                <Toggle
                  label="End wars after 8 idle seasons"
                  checked={expireIdleWars}
                  disabled={campaignBusy}
                  onChange={onExpireIdleWars}
                />
              </div>
            )}
            <div className="options-setting">
              <div>
                <strong>Allow Landed Vassal Incorporation</strong>
                <p>
                  Incorporate landed vassals through a paid ceremony in Birthright 1.5.
                  Switching this off preserves completed incorporations.
                </p>
              </div>
              {incorporationAvailable ? (
                <Toggle
                  label="Allow Landed Vassal Incorporation"
                  checked={allowIncorporation}
                  onChange={(v) => onIncorporation?.(v)}
                />
              ) : (
                <span>Available in Birthright 1.5 campaigns.</span>
              )}
            </div>
          </section>
        </div>
      ) : tab === 'events' ? (
        <div className="options-grid options-events">
          <div className="options-event-toolbar">
            <label>
              {text.difficulty}{' '}
              <select
                aria-label={text.difficulty}
                disabled={campaignBusy}
                value={difficulty}
                onChange={(e) =>
                  onCampaignChange(eventOptions, e.target.value as CampaignDifficulty)
                }
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </label>
            <div>
              {[true, false].map((value) => (
                <button
                  key={String(value)}
                  disabled={campaignBusy}
                  onClick={() =>
                    onCampaignChange(
                      Object.fromEntries(
                        Object.keys(eventOptions).map((key) => [key, value]),
                      ) as CampaignEventOptions,
                      difficulty,
                    )
                  }
                >
                  {value ? text.allOn : text.allOff}
                </button>
              ))}
            </div>
          </div>
          {campaignEventGroups.map(({ heading, keys }) => (
            <section className="options-group" key={heading} aria-label={heading}>
              <h3>{heading} · Developer</h3>
              {keys.map((key) => (
                <div className="options-setting" key={key}>
                  <div>
                    <strong>{campaignEventLabels[key].label}</strong>
                    <p>{campaignEventLabels[key].description}</p>
                  </div>
                  <Toggle
                    label={campaignEventLabels[key].label}
                    disabled={campaignBusy}
                    checked={eventOptions[key]}
                    onChange={(value) =>
                      onCampaignChange({ ...eventOptions, [key]: value }, difficulty)
                    }
                  />
                </div>
              ))}
            </section>
          ))}
          <p className="options-event-note">
            {text.timing} {activeCampaign ? text.saved : text.defaults}
          </p>
        </div>
      ) : (
        <div className="options-grid">
          <section className="options-group options-game" aria-labelledby="options-game-heading">
            <h3 id="options-game-heading">
              <span aria-hidden="true">I</span> Game
            </h3>
            {campaignModes && ([
              ['adventures', 'Adventures', 'Discover sites and lead a party.'],
              ['tacticalBattles', 'Tactical Battles', 'Choose Manual or Auto each time.'],
            ] as const).map(([key, label, description]) => (
              <div className="options-setting" key={key}>
                <div>
                  <strong>{label}</strong>
                  <p>{description}</p>
                </div>
                <Toggle label={label} checked={campaignModes[key]} disabled={campaignBusy}
                  onChange={enabled => onModeChange(key, enabled)} />
              </div>
            ))}
            {game.map(({ key, label, description }) => (
              <div className="options-setting" key={key}>
                <div>
                  <strong>{label}</strong>
                  <p>{description}</p>
                </div>
                <Toggle
                  label={label}
                  checked={settings[key] ?? false}
                  onChange={(value) => onChange({ ...settings, [key]: value })}
                />
              </div>
            ))}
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
          </section>
          <section className="options-group options-audio" aria-labelledby="options-audio-heading">
            <h3 id="options-audio-heading">
              <span aria-hidden="true">II</span> Audio
            </h3>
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
          </section>
        </div>
      )}
      <footer className="options-footer">
        {tab === 'general' ? <label className="options-resolution">
          Game resolution
          <select value={settings.fullHD ? 'full-hd' : 'window'}
            onChange={event => onChange({ ...settings, fullHD: event.target.value === 'full-hd' })}>
            <option value="window">Fit window</option>
            <option value="full-hd">Full HD · 1920 × 1080</option>
          </select>
          <small>{settings.fullHD ? 'Scaled to fit your screen.' : 'Uses the entire window.'}</small>
        </label> : <span>
          {tab === 'updates'
            ? 'Updates use GitHub. You can play offline.'
            : tab === 'access'
            ? access.note
            : 'Applies at the next eligible season.'}
        </span>}
        <button onClick={onClose}>Done</button>
      </footer>
    </div>
  );
}
