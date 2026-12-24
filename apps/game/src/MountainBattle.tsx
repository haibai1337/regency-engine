import type { RefObject } from 'react';
import { COMBAT_PROFILES } from '../../../packages/core/tactical-combat';
import { tacticalMagicProfile } from '../../../packages/core/tactical-magic';
import type { BattlefieldView, ReviewMetrics } from '../../../packages/rendering/battlefield-view';
import type { ReviewCompany } from './BattlefieldCommanders';
import type { useBattleAudio } from './useBattleAudio';
import { assetUrl, type OriginalAssets } from './original-assets';
import { strategicMaterials } from './StrategicArt';
import './mountain-battle.css';
import { battleOutcome } from './BattlefieldStatus';

type Props = {
  host: RefObject<HTMLDivElement | null>;
  view: BattlefieldView | null;
  metrics?: ReviewMetrics;
  company?: ReviewCompany;
  busy: boolean;
  error: string;
  audio: ReturnType<typeof useBattleAudio>;
  pack?: OriginalAssets;
  onClose: () => void;
};
const banners = { home: 'Blue host', away: 'Red host' };

export function MountainBattle({ host, view, metrics, company, busy, error, audio, pack, onClose }: Props) {
  const battle = metrics?.combat;
  const result = battle?.result;
  const ready = !!battle && !busy && !error;
  const seconds = Math.floor((battle?.tick ?? 0) / 20);
  const hd = battle?.rosterMaterial === 'cards';
  const restart = () => {
    view?.resetCombat();
    view?.resetCamera();
  };
  const spell = battle?.events.slice().reverse().find((e) => e.strike?.method === 'magic' && !e.strike.collateral);
  const caster = battle?.units.find((u) => u.id === spell?.actor);
  const victim = battle?.units.find((u) => u.id === spell?.target);
  const casts = battle?.units.reduce((n, u) => n + (u.commander?.spent.length ?? 0), 0);
  const activeCasters = battle?.units.filter((u) => u.commander?.spent.length).length;
  return (
    <main className="battlefield-review bf-command bf-mountain"
      style={pack ? strategicMaterials(pack) : undefined} aria-label="Mountain battle">
      <header className="bf-header">
        <div>
          <span className="bf-eyebrow">BIRTHRIGHT · TACTICAL BATTLE</span>
          <h1>Mountain Pass</h1>
        </div>
        <div className="bf-source">
          <b>15 vs 15 · Both armies under AI command</b>
          <span>29 unit types · Four lieutenants · {metrics?.environment.mode === 'varied' ? 'Varied HQ' : 'Original'} mountains</span>
        </div>
        <button onClick={onClose}>Return to game</button>
      </header>
      <nav className="bf-toolbar" aria-label="Playback and camera">
        <button className="bf-clock" disabled={!ready}
          onClick={() => result ? restart() : view?.setPaused(!metrics?.paused)}>
          {result ? 'Reset battle' : !ready || !battle.tick && metrics?.paused ? 'Start battle' : metrics?.paused ? 'Resume' : 'Pause'}
        </button>
        <select aria-label="Combat speed" disabled={!ready || !!result} value={battle?.speed ?? 1}
          onChange={(e) => view?.setSpeed(Number(e.target.value) as 0.5 | 1 | 2)}>
          <option value={0.5}>½× speed</option><option value={1}>1× speed</option><option value={2}>2× speed</option>
        </select>
        <time>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</time>
        {!result && <button onClick={restart} disabled={!ready || !battle.tick}>Restart</button>}
        <span className="bf-toolbar-rule" />
        <button onClick={() => view?.resetCamera()} disabled={!ready}>Overview</button>
        <button onClick={() => view?.rotate(-1)} disabled={!ready} aria-label="Rotate left">↶</button>
        <button onClick={() => view?.rotate(1)} disabled={!ready} aria-label="Rotate right">↷</button>
        <span className="bf-mountain-help">Drag to pan · Wheel to zoom · Select a unit to focus</span>
        <button aria-pressed={hd} disabled={!ready || (!metrics?.paused && !result)}
          title="Pause to switch. Loading every BattleCard angle requires over 1 GB of extra memory."
          onClick={() => void view?.setCombatRoster(hd ? 'original' : 'cards')}>BattleCard HD</button>
        <button aria-pressed={!audio.muted} disabled={audio.locked} onClick={audio.toggleMute}>
          {audio.muted ? 'Sound off' : 'Sound on'}
        </button>
      </nav>
      <div className="bf-workspace">
        <section className="bf-scene" aria-label="Mountain battlefield">
          <div className="bf-canvas" ref={host} />
          {error ? <div className="bf-error" role="alert">{error}</div>
            : !ready ? <div className="bf-loading" role="status">{battle?.rosterLoading
              ? battle.rosterMessage : 'Preparing the mountain field and both armies…'}</div>
            : result ? <div className="bf-scene-caption" role="status">
              <b>{result.winner ? banners[result.winner] + ' wins' : 'Battle ended'}</b>
              <span>{battleOutcome(result.reason)} · {casts} spells cast</span>
            </div> : null}
        </section>
        <aside className="bf-sidebar" aria-label="Armies and lieutenants">
          <div className="bf-muster">
            {battle && (['home', 'away'] as const).map((side) => {
              const army = battle.units.filter((u) => u.side === side);
              const field = army.filter((u) => u.disposition === 'field');
              const reserve = army.filter((u) => u.disposition === 'reserve');
              return <section key={side} className={side} aria-label={banners[side]}>
                <h2>{banners[side]} <b>{field.reduce((n, u) => n + u.strength, 0)}</b></h2>
                <small>{field.length} field · {reserve.length} reserve</small>
                {army.map((u) => {
                  const name = COMBAT_PROFILES[u.strategicIcon]!.label;
                  const icon = pack?.mapIcons[u.strategicIcon];
                  const src = icon && pack && assetUrl(pack, 'UI/' + icon + '.PCX');
                  return <button key={u.id} disabled={u.disposition !== 'field'} data-state={u.disposition}
                    title={[name, u.commander?.character.name, u.status, u.strength + '/' + u.healthy].filter(Boolean).join(' · ')}
                    onClick={() => { view?.selectCombat(u.id); view?.focus(); }}>
                    {src && <img src={src} alt="" />}
                    <span>{name.replace('Mercenary ', 'Merc. ')}</span>
                    <b>{u.strength || '–'}</b>
                  </button>;
                })}
                {army.map((u) => {
                  const officer = u.commander;
                  if (!officer) return null;
                  const portrait = company?.portraits.get(officer.character.id);
                  const last = officer.spent.at(-1);
                  return <article key={u.id} title={officer.character.name + ' · ' + COMBAT_PROFILES[u.strategicIcon]!.label}>
                    {portrait && <img src={portrait} alt="" />}
                    <div><strong>{officer.character.name}</strong>
                      <small>{officer.spent.length} cast · {u.disposition === 'destroyed'
                        ? 'Off field' : last ? tacticalMagicProfile(last)?.name : u.disposition === 'field' ? 'Ready' : 'Reserve'}</small>
                    </div>
                  </article>;
                })}
              </section>;
            })}
          </div>
          {battle && <div className="bf-spell-report">
            <strong>Battle magic · {casts} cast</strong>
            <div>{!result && caster?.commander && victim && spell?.strike?.magic
              ? caster.commander.character.name + ' · ' + tacticalMagicProfile(spell.strike.magic)?.name +
                ' → ' + COMBAT_PROFILES[victim.strategicIcon]!.label + (spell.strike.resisted ? ' (resisted)' : '')
              : casts ? activeCasters + ' of 4 lieutenants used battle magic.'
              : 'Lieutenants cast when a target is in range.'}</div>
          </div>}
        </aside>
      </div>
      <footer className="bf-footer">
        <span>{battle?.rosterFallback || (hd ? 'BattleCard HD troops' : 'Original troops')} · BATLM3</span>
        <span>Gold rings mark officers · Numbers show strength</span>
        <span>Isolated battle · No campaign changes</span>
      </footer>
    </main>
  );
}
