import { useEffect, useRef, useState } from 'react';
import {
  BattlefieldView,
  type ReviewMetrics,
  type ReviewSelection,
} from '../../../packages/rendering/battlefield-view';
import './battlefield-review.css';
import './battlefield-command.css';
import { strategicMaterials } from './StrategicArt';
import { loadOriginalAssets, type OriginalAssets } from './original-assets';
import { useBattleAudio } from './useBattleAudio';
import { BattlefieldStatus } from './BattlefieldStatus';
import { BattlefieldRosterControls } from './BattlefieldRosterControls';
import type { RosterOptions } from '../../../packages/rendering/battlefield-roster';
import {
  advancedCombatReviewEncounter,
  combatReviewEncounter,
  characterCombatReviewEncounter,
  mountainBattleReview,
  reviewCommanders,
  reviewArmies,
  reviewArmiesFromEncounter,
  rosterCombatReviewEncounter,
  tacticalSceneNames,
  terrainCombatReviewEncounter,
  type CharacterBattle,
  type FieldBattle,
} from '../../../packages/world-data/tactical-review';
import { BattlefieldCommanders, loadReviewCompany, type ReviewCompany } from './BattlefieldCommanders';
import { MountainBattle } from './MountainBattle';
import { BattlefieldCombatControls } from './BattlefieldCombatControls';
import { BattlefieldPlans, BattlefieldRosterBattle } from './BattlefieldRosterBattle';
import { BattlefieldTerrainOrders } from './BattlefieldTerrainOrders';
import { BattlefieldArcherControls } from './BattlefieldArcherControls';
import type { BattlefieldSceneId } from '../../../packages/import-tools/battlefield';

declare global {
  interface Window {
    __battlefieldReview?: BattlefieldView;
    __battlefieldClosed?: { disposed: boolean; canvasRemaining: number };
  }
}
const ms = (value: number) => `${value.toFixed(1)} ms`;
const mib = (value: number) => `${(value / 1048576).toFixed(1)} MiB`;
export default function BattlefieldReview({ onClose }: { onClose: () => void }) {
  const mountain = new URLSearchParams(location.search).get('combat') === 'mountain';
  const [sceneId, setSceneId] = useState<BattlefieldSceneId>(() => {
    if (mountain) return 'BATLM3';
    const search = new URLSearchParams(location.search);
    const scene = search.get('scene');
    return ['terrain', 'characters', 'ai'].includes(search.get('combat') ?? '') && scene && /^BATL[PWMS][0-3]$/.test(scene)
      ? scene as BattlefieldSceneId
      : 'BATLP0';
  });
  const host = useRef<HTMLDivElement>(null),
    viewer = useRef<BattlefieldView | null>(null);
  const [selection, setSelection] = useState<ReviewSelection>();
  const [metrics, setMetrics] = useState<ReviewMetrics>();
  const audio = useBattleAudio(metrics, 'review');
  const [pack, setPack] = useState<OriginalAssets>();
  const [error, setError] = useState('');
  const [company, setCompany] = useState<ReviewCompany>();
  const [loadingCompany, setLoadingCompany] = useState(false);
  const [companyError, setCompanyError] = useState('');
  const [stress, setStress] = useState(false),
    [paused, setPaused] = useState(false),
    [diagnostics, setDiagnostics] = useState(false);
  const movement = metrics?.mode === 'movement';
  const combat = metrics?.mode === 'combat';
  useEffect(() => {
    if (!combat || pack) return;
    let active = true;
    // Missing menu textures must never prevent access to the battlefield.
    void loadOriginalAssets().then((assets) => { if (active) setPack(assets); }, () => {});
    return () => { active = false; };
  }, [combat, pack]);
  const characterBattle = combat && metrics.combat?.version === 6;
  const advanced = combat && metrics.combat?.version === 7;
  const terrainBattle = advanced || characterBattle || (combat && metrics.combat?.version === 5);
  const rosterBattle = terrainBattle || (combat && metrics.combat?.version === 4);
  const rosterEnded = rosterBattle && metrics.combat?.phase === 'ended';
  const loadingTroops = !!metrics?.combat?.rosterLoading || loadingCompany;
  const cards = metrics?.combat?.rosterMaterial === 'cards';
  const cardToggle = (
    <button
      className="bf-battle-art"
      aria-pressed={cards}
      disabled={loadingTroops}
      title="BattleCard HD with Original fallback"
      onClick={() => void viewer.current?.setCombatRoster(cards ? 'original' : 'cards')}
    >
      BattleCard
    </button>
  );
  const archer = metrics?.mode === 'archer';
  const tactical = metrics?.movement;
  const roster = metrics?.mode === 'roster';
  const restore = useRef<Partial<RosterOptions> | null>(null);
  const pendingBattle = useRef<FieldBattle | null>(null);
  const started = useRef(false);
  const startTerrain = (next: FieldBattle) => {
    if (sceneId === next.scene) {
      void viewer.current?.enterCombat(next);
      return;
    }
    // Let the scene effect dispose the old view before loading another WAD.
    restore.current = null;
    pendingBattle.current = next;
    started.current = false;
    setSceneId(next.scene);
  };
  const startAdvanced = () => {
    const prior = viewer.current?.combatSnapshot()?.encounter;
    if (prior?.version === 7) return startTerrain(prior);
    const base = prior?.version === 4 || prior?.version === 5 || prior?.version === 6
      ? terrainCombatReviewEncounter(sceneId, reviewArmiesFromEncounter(prior), prior.seed)
      : terrainCombatReviewEncounter(sceneId);
    startTerrain(advancedCombatReviewEncounter(base, prior?.version === 6 ? prior.attachments : undefined));
  };
  const startCharacters = async (material: RosterOptions['material'] = 'original') => {
    const view = viewer.current;
    if (!view || loadingCompany) return;
    view.setPaused(true);
    setLoadingCompany(true);
    setCompanyError('');
    try {
      const roster = company ?? await loadReviewCompany();
      if (viewer.current !== view) return;
      setCompany(roster);
      const prior = view.combatSnapshot()?.encounter;
      let next: CharacterBattle;
      if (prior?.version === 6) next = prior;
      else {
        const base = prior?.version === 5 ? prior
          : prior?.version === 4 || prior?.version === 7
            ? terrainCombatReviewEncounter(sceneId, reviewArmiesFromEncounter(prior), prior.seed)
            : terrainCombatReviewEncounter(sceneId, reviewArmies([2, 16, 8, 18], [2, 23, 19, 26]));
        const officers = prior?.version === 7 ? prior.attachments : undefined;
        next = characterCombatReviewEncounter(base, officers ?? reviewCommanders(base, roster.people));
      }
      await view.enterCombat(next);
      if (material !== 'original' && viewer.current === view) await view.setCombatRoster(material);
    } catch (reason) {
      if (viewer.current === view) setCompanyError(String(reason));
    } finally {
      if (viewer.current === view) setLoadingCompany(false);
    }
  };
  useEffect(() => {
    if (!metrics?.ready || !viewer.current || started.current) return;
    started.current = true;
    const search = new URLSearchParams(location.search);
    const icon = Number(search.get('roster'));
    const home = Number(search.get('home')), away = Number(search.get('away'));
    const duel = [home, away].every((id) => Number.isInteger(id) && id >= 1 && id <= 29);
    const art = search.get('art');
    const material = art === 'cards' ? 'cards' : art === 'hd' ? 'candidate' : 'original';
    if (mountain) {
      const view = viewer.current;
      view.setPaused(true);
      setLoadingCompany(true);
      void (async () => {
        const roster = await loadReviewCompany();
        if (viewer.current !== view) return;
        setCompany(roster);
        await view.enterCombat(mountainBattleReview(roster.people), { spectator: true });
        if (viewer.current !== view) return;
        await view.setEnvironment('varied');
        if (viewer.current === view && material === 'cards') await view.setCombatRoster('cards');
      })().catch((reason) => {
        if (viewer.current === view) setCompanyError(String(reason));
      }).finally(() => {
        if (viewer.current === view) setLoadingCompany(false);
      });
    } else if (pendingBattle.current) {
      void viewer.current.enterCombat(pendingBattle.current);
      pendingBattle.current = null;
    } else if (restore.current) void viewer.current.enterRoster(restore.current);
    else if (search.get('combat') === 'characters') void startCharacters(material);
    else if (['roster', 'terrain', 'ai'].includes(search.get('combat') ?? '')) {
      const view = viewer.current;
      const encounter = search.get('combat') === 'ai'
        ? advancedCombatReviewEncounter(terrainCombatReviewEncounter(sceneId))
        : search.get('combat') === 'terrain'
          ? terrainCombatReviewEncounter(sceneId)
          : rosterCombatReviewEncounter(duel ? reviewArmies([home], [away]) : undefined);
      void view.enterCombat(encounter).then(() => {
        if (material !== 'original' && viewer.current === view) void view.setCombatRoster(material);
      });
    } else if (Number.isInteger(icon) && icon >= 1 && icon <= 29) {
      const clip = search.get('clip') ?? '';
      const options: Partial<RosterOptions> = { icon, material };
      if (/^(?:[SMADFW][03579]|[XZ]0)$/.test(clip)) {
        options.action = clip[0]!;
        // The last occurrence picks the stored view, not its mirrored octant.
        options.direction = '03579753'.lastIndexOf(clip[1]!);
      }
      void viewer.current.enterRoster(options);
    }
  }, [metrics?.ready]);
  useEffect(() => {
    setMetrics(undefined);
    setError('');
    setCompanyError('');
    setLoadingCompany(false);
    setSelection(undefined);
    setStress(false);
    setPaused(false);
    let view: BattlefieldView;
    try {
      view = new BattlefieldView(host.current!, setSelection, setMetrics, setError, sceneId);
      viewer.current = view;
      if (import.meta.env.DEV) window.__battlefieldReview = view;
    } catch (error) {
      setError(String(error));
      return;
    }
    return () => {
      view.dispose();
      viewer.current = null;
      if (window.__battlefieldReview === view) delete window.__battlefieldReview;
      window.__battlefieldClosed = {
        disposed: view.metrics().disposed,
        canvasRemaining: host.current?.querySelectorAll('canvas').length ?? 0,
      };
    };
  }, [sceneId]);
  const exportProfile = () => {
    const report = {
      recordedAt: new Date().toISOString(),
      userAgent: navigator.userAgent,
      browserViewport: [innerWidth, innerHeight],
      zoom: window.visualViewport?.scale,
      metrics: viewer.current?.metrics(),
      limitations: viewer.current?.diagnostics(),
      movementReplay: movement ? viewer.current?.movementReplay() : undefined,
      combatReplay: combat ? viewer.current?.combatReplay() : undefined,
      combatResult: combat ? viewer.current?.combatInfo()?.result : undefined,
      measurement:
        'RAF intervals and CPU render submission; input-to-submission proxy, not GPU/presentation latency. Texture bytes exclude driver/framebuffer allocations.',
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
    );
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${sceneId}-render-profile.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };
  if (mountain) return (
    <MountainBattle host={host} view={viewer.current} metrics={metrics} company={company}
      busy={loadingTroops} error={error || companyError} audio={audio} pack={pack} onClose={onClose} />
  );
  return (
    <main className={combat ? 'battlefield-review bf-command' : 'battlefield-review'}
      style={combat && pack ? strategicMaterials(pack) : undefined}
      aria-label="Battlefield development review">
      <header className="bf-header">
        <div>
          <span className="bf-eyebrow">BIRTHRIGHT · BATTLEFIELD DEVELOPMENT REVIEW</span>
          <h1>The Anuirean battlefield</h1>
        </div>
        <div className="bf-source">
          <b>{sceneId}</b>
          <span>
            {metrics?.environment.mode === 'varied' ? `Varied HQ · ${metrics.environment.family}`
              : 'Original Sierra scene · NOVA_B palette'}
          </span>
        </div>
        <button aria-pressed={roster} disabled={!metrics?.ready || loadingTroops}
          onClick={() => {
            if (roster) viewer.current?.setMode(stress ? 'stress' : 'sample');
            else void viewer.current?.enterRoster();
          }}>
          {roster ? 'Leave unit roster' : 'Unit roster'}
        </button>
        <button
          aria-pressed={characterBattle}
          disabled={!metrics?.ready || loadingTroops || characterBattle}
          onClick={() => void startCharacters()}
        >
          Character battle
        </button>
        <button
          aria-pressed={advanced}
          disabled={!metrics?.ready || loadingTroops || advanced}
          title="Start a paused battle with both armies under AI control. Keep the current setup and officers."
          onClick={startAdvanced}
        >
          Advanced AI
        </button>
        <button
          disabled={!metrics?.ready || sceneId !== 'BATLP0' || loadingTroops}
          aria-pressed={archer}
          onClick={() => {
            if (archer) viewer.current?.setMode(stress ? 'stress' : 'sample');
            else void viewer.current?.enterArcherTrial();
          }}
        >
          {archer ? 'Leave archer trial' : 'Archer HD trial'}
        </button>
        <button onClick={onClose}>Return to game</button>
      </header>
      <nav className="bf-toolbar" aria-label="Battlefield camera controls">
        <button onClick={() => viewer.current?.resetCamera()}>
          Overview <kbd>R</kbd>
        </button>
        <button onClick={() => viewer.current?.focus()}>
          Focus <kbd>F</kbd>
        </button>
        <button aria-label="Rotate left" onClick={() => viewer.current?.rotate(-1)}>
          ↶ <kbd>Q</kbd>
        </button>
        <button aria-label="Rotate right" onClick={() => viewer.current?.rotate(1)}>
          ↷ <kbd>E</kbd>
        </button>
        <span className="bf-toolbar-rule" />
        <button
          disabled={!metrics?.ready || sceneId !== 'BATLP0' || loadingTroops}
          aria-pressed={movement}
          title={
            sceneId !== 'BATLP0'
              ? 'The archer movement fixture uses Plains 1. Choose Terrain battle for this field.'
              : undefined
          }
          onClick={() => {
            if (movement) viewer.current?.setMode(stress ? 'stress' : 'sample');
            else void viewer.current?.enterMovement();
          }}
        >
          {movement ? 'Return to inspection' : 'Movement review'}
        </button>
        <button
          disabled={!metrics?.ready || (!combat && sceneId !== 'BATLP0') || loadingTroops}
          aria-pressed={combat}
          onClick={() => {
            if (combat) viewer.current?.setMode(stress ? 'stress' : 'sample');
            else {
              const prior = viewer.current?.combatSnapshot()?.encounter;
              void viewer.current?.enterCombat(prior && prior.version < 5 ? prior : combatReviewEncounter());
            }
          }}
        >
          {combat ? 'Inspect scene' : 'Combat review'}
        </button>
        {(!terrainBattle || characterBattle || advanced) && (
          <button
            disabled={!metrics?.ready || loadingTroops}
            onClick={() => {
              const prior = viewer.current?.combatSnapshot()?.encounter;
              if (prior?.version === 5) startTerrain(prior);
              else if (prior?.version === 4 || prior?.version === 6 || prior?.version === 7)
                startTerrain(terrainCombatReviewEncounter(sceneId, reviewArmiesFromEncounter(prior), prior.seed));
              else startTerrain(terrainCombatReviewEncounter(sceneId));
            }}
          >
            Terrain battle
          </button>
        )}
        {rosterBattle && metrics.combat ? (
          <>
            <button
              aria-pressed={metrics.combat.rosterMaterial === 'candidate'}
              disabled={metrics.combat.rosterLoading}
              onClick={() => void viewer.current?.setCombatRoster(!metrics.combat?.roster)}
            >
              {metrics.combat.rosterLoading ? metrics.combat.rosterMessage : metrics.combat.roster ? 'Original troops' : 'Previous HD'}
            </button>
            {cardToggle}
          </>
        ) : <label>
          <input
            type="checkbox"
            checked={stress}
            disabled={movement || combat || archer || roster}
            onChange={(e) => {
              setStress(e.target.checked);
              viewer.current?.setMode(e.target.checked ? 'stress' : 'sample');
            }}
          />
          30 units / 450 figures
        </label>}
        {combat && <button className="bf-sound" disabled={audio.locked} aria-pressed={!audio.muted}
          onClick={audio.toggleMute} title={audio.error || 'Toggle battle audio'}>
          {audio.muted ? 'Sound off' : 'Sound on'}
        </button>}
        <button
          className="bf-clock"
          disabled={rosterEnded}
          aria-pressed={metrics?.paused ?? paused}
          onClick={() => {
            const next = !(metrics?.paused ?? paused);
            setPaused(next);
            viewer.current?.setPaused(next);
          }}
        >
          {rosterEnded ? 'Battle over' : combat
            ? metrics?.paused
              ? 'Resume combat'
              : 'Pause combat'
            : metrics?.paused
              ? movement
                ? 'Resume movement'
                : 'Resume animation'
              : movement
                ? 'Pause movement'
                : 'Pause animation'}
        </button>
        {(movement || combat) && (
          <select
            disabled={rosterEnded}
            aria-label={combat ? 'Combat speed' : 'Movement speed'}
            value={metrics?.combat?.speed ?? tactical?.speed ?? 1}
            onChange={(e) => viewer.current?.setSpeed(Number(e.target.value) as 0.5 | 1 | 2)}
          >
            <option value={0.5}>½× speed</option>
            <option value={1}>1× speed</option>
            <option value={2}>2× speed</option>
          </select>
        )}
      </nav>
      <div className="bf-workspace">
        <section className="bf-scene" aria-label="Battlefield scene">
          <div className="bf-canvas" ref={host} />
          {rosterBattle && metrics.combat && <BattlefieldStatus info={metrics.combat} pack={pack} />}
          {terrainBattle && metrics.combat && !metrics.combat.result && (
            <BattlefieldTerrainOrders info={metrics.combat} view={viewer.current} />
          )}
          {(advanced || characterBattle) && metrics.combat && (
            <div className="bf-field-reports">
              {advanced && <BattlefieldPlans info={metrics.combat} />}
              {company && metrics.combat.units.some((u) => u.commander) && (
                <BattlefieldCommanders info={metrics.combat} view={viewer.current} company={company} />
              )}
            </div>
          )}
          {loadingCompany && !characterBattle && (
            <div className="bf-loading" role="status">Reading Anuire character sheets…</div>
          )}
          {companyError && <div className="bf-error" role="alert">
            Character battle unavailable · {companyError}
            <button onClick={() => setCompanyError('')}>Dismiss</button>
          </div>}
          {!metrics?.ready && !error && (
            <div className="bf-loading" role="status">
              Reading the original battlefield…
              <small>Checking source hashes and decoding full animations</small>
            </div>
          )}
          {error && (
            <div className="bf-error" role="alert">
              <b>Battlefield could not be rendered</b>
              <p>{error}</p>
              <span>Original data was not substituted.</span>
            </div>
          )}
          <div className="bf-scene-caption">
            <b>
              {roster && metrics.roster
                ? (metrics.roster.profiles.find((p) => p.icon === metrics.roster!.icon)?.title ?? 'Unit roster') + ' · ' + metrics.roster.source
                : archer
                ? 'Anuirean archer · unapproved asset trial'
                : combat
                  ? terrainBattle
                    ? `${metrics.environment.family} · ${tacticalSceneNames[sceneId]}`
                    : rosterBattle ? 'Roster battle · Plains 1' : `Tactical combat · ${metrics.combat?.version === 2 ? 'mixed-unit skirmish' : 'archer skirmish'}`
                  : movement
                    ? 'Tactical movement · original 3×5 field'
                    : stress
                      ? 'Animated stress presentation'
                      : 'Original art samples'}
            </b>
            <span>
              {roster && metrics.roster
                ? [selection?.id, metrics.roster.message].filter(Boolean).join(' · ')
                : archer
                ? selection
                  ? `${selection.label} · ${selection.id}`
                  : metrics?.archer?.material === 'model'
                    ? 'Rigged 3D mesh · ordinary / elite equipment · orbit to inspect'
                    : `${metrics?.archer?.material === 'candidate' ? 'HD A5 / original fallbacks' : 'Original art'} · same camera, timing and map scale`
                : combat
                  ? metrics.combat?.rosterMessage || 'Original troops · Right-click to move · Shift to queue'
                  : movement
                    ? '3 friendly units · 1 inert opponent · cosmetic followers'
                    : stress
                      ? '30 display groups · 15 figures each'
                      : 'Archer · Gargoyle · Harpy'}
            </span>
          </div>
        </section>
        <aside className={rosterBattle ? 'bf-sidebar bf-battle-sidebar' : 'bf-sidebar'} key={rosterBattle ? 'battle' : metrics?.mode}>
          {metrics?.mode === 'sample' && !stress && (
            <section>
              <button onClick={() => location.assign('?review=battlefield&combat=mountain')}>
                Watch 15 vs 15 · Mountains
              </button>
            </section>
          )}
          {roster && metrics.roster && (
            <BattlefieldRosterControls info={metrics.roster} view={viewer.current} />
          )}
          {rosterBattle && metrics.combat ? (
            <BattlefieldRosterBattle info={metrics.combat} view={viewer.current} startTerrain={startTerrain}
              company={company} setCompany={setCompany} />
          ) : combat && metrics.combat && (
            <>
              <button disabled={loadingTroops} onClick={() => void viewer.current?.enterCombat(rosterCombatReviewEncounter())}>
                Build a roster battle
              </button>
              <button aria-pressed={metrics.combat.rosterMaterial === 'candidate'} disabled={metrics.combat.rosterLoading}
                onClick={() => void viewer.current?.setCombatRoster(!metrics.combat?.roster)}>
                {metrics.combat.roster ? 'Restore original troops' : 'Previous HD'}
              </button>
              {cardToggle}
              <small role="status">{metrics.combat.rosterMessage}</small>
            </>
          )}
          <section aria-label="Battlefield map artwork">
            <h2>Battlefield map</h2>
            <label className="bf-environment-select">
              Environment
              <select
                aria-label="Battlefield environment"
                value={sceneId}
                disabled={movement || combat || archer || loadingCompany}
                onChange={(event) => {
                  const active = metrics?.roster;
                  restore.current = null;
                  if (roster && active) {
                    const { icon, action, direction, material, realm, opponent, layout } = active;
                    restore.current = { icon, action, direction, material, realm, opponent, layout };
                  }
                  started.current = !restore.current;
                  setSceneId(event.target.value as BattlefieldSceneId);
                }}
              >
                {(['P', 'W', 'M', 'S'] as const).map((family) => (
                  <optgroup
                    key={family}
                    label={{ P: 'Plains', W: 'Woodland', M: 'Mountains', S: 'Swamp' }[family]}
                  >
                    {[0, 1, 2, 3].map((variant) => (
                      <option key={variant} value={`BATL${family}${variant}`}>
                        {{ P: 'Plains', W: 'Woodland', M: 'Mountains', S: 'Swamp' }[family]}{' '}
                        {variant + 1} · BATL{family}
                        {variant}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            {sceneId !== 'BATLP0' && (
              <small>
                {terrainBattle
                  ? 'Edit armies to change the battlefield or deployment.'
                  : 'Choose Terrain battle to issue movement and combat orders on this field.'}
              </small>
            )}
            <div className="bf-profile-buttons">
              <button
                aria-pressed={metrics?.environment.mode === 'original'}
                disabled={!metrics?.ready || metrics.environment.loading}
                onClick={() => void viewer.current?.setEnvironment('original')}
              >
                Original map
              </button>
              <button
                aria-pressed={metrics?.environment.mode === 'varied'}
                disabled={!metrics?.ready || metrics.environment.loading}
                onClick={() => void viewer.current?.setEnvironment('varied')}
              >
                {metrics?.environment.loading ? 'Loading…' : 'Varied HQ map'}
              </button>
            </div>
            <small role="status">{metrics?.environment.message ?? 'Loading original map…'}</small>
          </section>
          {roster || rosterBattle ? null : archer && metrics.archer ? (
            <BattlefieldArcherControls info={metrics.archer} view={viewer.current} />
          ) : combat && metrics.combat ? (
            <BattlefieldCombatControls info={metrics.combat} view={viewer.current} />
          ) : movement && tactical ? (
            <>
              <section className="bf-orders">
                <h2>Command the archers</h2>
                <p>
                  Click / Shift-click to select. Drag a box for groups. Right-click to move;
                  Shift-right-click to queue.
                </p>
                <p className="bf-camera-hint">
                  Middle-drag or arrows pan · right-drag rotates · wheel zooms · F focuses.
                </p>
                <div className="bf-roster">
                  {tactical.units
                    .filter((u) => u.side === 'home')
                    .map((u, i) => (
                      <button
                        key={u.id}
                        aria-label={`Select archers ${i + 1}`}
                        aria-pressed={tactical.selected.includes(u.id)}
                        onClick={(e) => viewer.current?.selectUnits([u.id], e.shiftKey)}
                      >
                        Archers {i + 1}
                        <small>
                          {u.status}
                          {u.queue.length ? ` · ${u.queue.map((c) => c + 1).join(' → ')}` : ''}
                        </small>
                      </button>
                    ))}
                </div>
                <div className="bf-cell-grid" aria-label="Original battlefield grid">
                  {[10, 11, 12, 13, 14, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4].map((cell) => {
                    const occupant = tactical.units.find((u) => u.cell === cell),
                      reserved = tactical.units.some((u) => u.edge?.to === cell);
                    return (
                      <button
                        key={cell}
                        aria-label={`Cell ${cell + 1}${occupant ? ` ${occupant.id}` : ''}`}
                        className={occupant?.side === 'away' ? 'enemy' : reserved ? 'reserved' : ''}
                        onMouseEnter={(e) => viewer.current?.previewMove(cell, e.shiftKey)}
                        onClick={(e) => viewer.current?.orderMove(cell, e.shiftKey)}
                      >
                        {cell + 1}
                        <small>
                          {occupant?.side === 'away'
                            ? 'Enemy'
                            : occupant
                              ? `A${occupant.id.at(-1)}`
                              : reserved
                                ? '→'
                                : '·'}
                        </small>
                      </button>
                    );
                  })}
                </div>
                <div className="bf-order-feedback" role="status">
                  {tactical.message}
                </div>
                {tactical.preview && (
                  <small className="bf-preview">
                    {tactical.preview.ok
                      ? `Preview: ${tactical.preview.orders.map((o) => `${o.id} → ${o.target + 1}`).join('; ')}`
                      : tactical.preview.reason}
                  </small>
                )}
                <button onClick={() => viewer.current?.stopMovement()}>Stop selected</button>
                <small>
                  Tick {tactical.tick} · HD 20 Hz · {paused ? 'Paused' : 'Running'}. Stop completes
                  an active step. Grid clicks move; Shift queues. Gold lines show orders; blue lines
                  preview.
                </small>
              </section>
            </>
          ) : (
            <>
              <section>
                <h2>Inspect the field</h2>
                <p>Click a figure, tree or the ground. Double-click to focus.</p>
                <dl className="bf-controls">
                  <dt>Drag</dt>
                  <dd>Pan</dd>
                  <dt>Right-drag</dt>
                  <dd>Orbit</dd>
                  <dt>Wheel</dt>
                  <dd>Zoom</dd>
                  <dt>Arrow keys</dt>
                  <dd>Pan</dd>
                </dl>
              </section>
              <section className="bf-selection" aria-live="polite">
                <h2>{selection?.label ?? 'No selection'}</h2>
                {selection ? (
                  <>
                    <p className="bf-coordinates">
                      X {Math.round(selection.x)} · Y {Math.round(selection.y)}
                    </p>
                    <p className="bf-identity">{selection.id}</p>
                    <small>{selection.source}</small>
                  </>
                ) : (
                  <p>The original scene can be inspected without issuing orders.</p>
                )}
              </section>
            </>
          )}
          <section>
            <h2>Renderer profile</h2>
            <dl className="bf-metrics">
              <dt>Frame p50 / p95</dt>
              <dd>{metrics ? `${ms(metrics.frameMs.p50)} / ${ms(metrics.frameMs.p95)}` : '—'}</dd>
              <dt>Draw calls / triangles</dt>
              <dd>
                {metrics ? `${metrics.drawCalls} / ${metrics.triangles.toLocaleString()}` : '—'}
              </dd>
              <dt>Texture estimate</dt>
              <dd>{metrics ? mib(metrics.textureBytesEstimate) : '—'}</dd>
              <dt>Load / decode</dt>
              <dd>{metrics ? `${ms(metrics.loadMs)} / ${ms(metrics.decodeMs)}` : '—'}</dd>
              <dt>Input feedback p95</dt>
              <dd>{metrics?.inputSamples ? ms(metrics.inputMs.p95) : 'Awaiting input'}</dd>
              {(movement || combat) && (
                <>
                  <dt>Simulation tick p95</dt>
                  <dd>{metrics ? ms(metrics.simulationCpuMs.p95) : '—'}</dd>
                </>
              )}
            </dl>
            <div className="bf-profile-buttons">
              <button onClick={() => viewer.current?.resetProfile()}>Reset sample</button>
              <button onClick={exportProfile}>Export JSON</button>
            </div>
            <small>
              Live RAF timing. Memory is an estimate; input measures CPU submission, not display
              latency.
            </small>
          </section>
          <button
            className="bf-notes-toggle"
            aria-expanded={diagnostics}
            onClick={() => setDiagnostics(!diagnostics)}
          >
            Source notes {diagnostics ? '−' : '+'}
          </button>
          {diagnostics && (
            <ul className="bf-notes">
              {viewer.current?.diagnostics().map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          )}
        </aside>
      </div>
      <footer className="bf-footer">
        <span>
          {roster ? 'Roster inspection · visual formations only'
            : combat && metrics.combat?.rosterFallback ? metrics.combat.rosterFallback
            : combat && metrics.combat?.roster
              ? `${cards ? 'BattleCard HD' : 'Previous HD'} · ${metrics.combat.enhanced} HD figures · ${metrics.combat.original} Original`
            : archer
            ? 'BATLP0 · candidate preview only · no art approval implied'
            : metrics?.environment.mode === 'varied'
              ? `${sceneId} · Varied HQ environment · original animated units`
              : 'Authentic WAD environment · original animated art'}
        </span>
        <span>
          {combat
            ? 'Isolated combat · no campaign changes'
            : movement
              ? 'Isolated movement · no combat or campaign orders'
              : 'Presentation only · no movement, combat or campaign orders'}
        </span>
      </footer>
    </main>
  );
}
