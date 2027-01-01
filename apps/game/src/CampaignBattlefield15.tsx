import { useEffect, useMemo, useRef, useState } from 'react';
import { BattlefieldView, type ReviewMetrics } from '../../../packages/rendering/battlefield-view';
import { environmentArtworkApproved } from '../../../packages/rendering/battlefield-environment';
import { battlefieldRealm } from '../../../packages/import-tools/battlefield-livery';
import { approvedBattleCards } from '../../../packages/import-tools/battlecard-release';
import { campaignBattleProjection15 } from '../../../packages/core/tactical-campaign15';
import { playerAuthorization15 } from '../../../packages/core';
import { BattlefieldCombatControls } from './BattlefieldCombatControls';
import { BattlefieldOrders } from './BattlefieldRosterBattle';
import { BattlefieldCommanders } from './BattlefieldCommanders';
import { CampaignGrid15 } from './BattlefieldTerrainOrders';
import { CampaignDeployment15 } from './CampaignDeployment15';
import { campaignLabels15, type CampaignField15 } from './campaign-battle-units15';
import { tacticalSceneNames } from '../../../packages/world-data/tactical-review';
import { assetUrl } from './original-assets';
import { provinceName15 } from './sierra-navigation15';
import type { CampaignBattlefieldProps, CampaignUnitArt } from './CampaignBattle15';
import './battlefield-review.css';
import './battlefield-command.css';
import { useBattleAudio } from './useBattleAudio';
import { strategicMaterials } from './StrategicArt';
import { battleOutcome, BattlefieldStatus } from './BattlefieldStatus';

export default function CampaignBattlefield15(p: CampaignBattlefieldProps) {
  const host = useRef<HTMLDivElement>(null),
    view = useRef<BattlefieldView | null>(null);
  const [metrics, setMetrics] = useState<ReviewMetrics>(),
    [error, setError] = useState(''),
    [restored, setRestored] = useState(false),
    [deployment, setDeployment] = useState<CampaignField15>(),
    [acting, setActing] = useState(false);
  const offer = p.state.courtActions15!.state.military!.tactical!.pending!;
  const audio = useBattleAudio(metrics, 'campaign', restored);
  const field = offer.encounter.version === 8 ? offer.encounter : undefined;
  const scene = field?.scene ?? 'BATLP0';
  const labels = useMemo(() => field && campaignLabels15(field, p.scenario), [field, p.scenario]);
  const province = p.state.courtActions15!.state.military!.engagements?.find((e) => e.id === offer.engagementId)?.provinceId;
  const company = useMemo(() => {
    const people = field?.attachments?.map((a) => a.character) ?? [];
    const portraits = new Map<string, string>();
    for (const person of people) {
      const id = p.pack.portraits[String(person.avatarId)];
      const url = id && assetUrl(p.pack, id);
      if (url) portraits.set(person.id, url);
    }
    return { people, portraits };
  }, [field, p.pack]);
  // Show the real formation rail with the first paused draw. While the remaining
  // actions and map are being prepared, only auto-resolution may change the battle.
  const drawn = field && metrics?.combat && (metrics.combat.enhanced > 0 || metrics.combat.original > 0);
  const info = restored || drawn ? metrics?.combat : undefined;
  // Keep a complete fallback on Original for this encounter until the player retries.
  useEffect(() => {
    if (info?.rosterFallback && info.rosterMaterial === 'original' && p.unitArt === 'cards')
      p.selectUnitArt('original');
  }, [info?.rosterFallback, info?.rosterMaterial, p.unitArt]);
  const loadUnitArt = (v: BattlefieldView, material: CampaignUnitArt) => {
    if (field || material === 'original') return v.setCombatRoster(material);
    // v3 has no realm on the encounter unit. Resolve its original army again
    // on resume and retry, leaving unrecognized owners on the native batch.
    const owners = new Map<string, number>();
    for (const unit of offer.encounter.units) {
      const owner = p.state.armies.find((army) =>
        army.units.some((original) => original.id === unit.sourceUnitId),
      );
      const realm = owner && battlefieldRealm(owner.realmId);
      if (realm !== undefined) owners.set(unit.id, realm);
    }
    return v.setCombatRoster(material, owners);
  };
  useEffect(() => {
    let v: BattlefieldView;
    try {
      v = new BattlefieldView(host.current!, () => {}, setMetrics, setError, scene, field ? p.images : undefined);
      view.current = v;
      v.setPaused(true);
    } catch (e) {
      setError(String(e));
      return;
    }
    const open = async () => {
      if (!(await v.loaded) || view.current !== v) return;
      const { replay } = offer;
      const varied = !p.originalMap && environmentArtworkApproved(scene);
      if (field) {
        await Promise.all([
          v.enterCombat(replay.encounter, {
            material: p.unitArt,
            replay: replay.tick || replay.inputs.length ? replay : undefined,
          }),
          varied && v.setEnvironment('varied'),
        ]);
        if (view.current !== v) return;
        v.resetCamera();
        setRestored(true);
      } else {
        // Legacy v3 needs the separate mixed Original batch and source army owners.
        await v.enterCombat(replay.encounter);
        if (view.current !== v) return;
        v.restoreCombat(replay);
        if (varied) void v.setEnvironment('varied');
        setRestored(true);
        if (p.unitArt === 'cards') await loadUnitArt(v, 'cards');
      }
    };
    void open().catch(e => { if (view.current === v) setError(String(e)); });
    return () => {
      v.dispose();
      view.current = null;
    };
  }, []);
  const prepare = () => {
    const current = view.current?.combatSnapshot();
    if (current?.encounter.version !== 8 || current.tick || current.inputs.length) return;
    view.current?.setPaused(true);
    setDeployment(current.encounter);
  };
  const applyDeployment = async (next: CampaignField15) => {
    const v = view.current;
    if (!v || acting) return;
    setDeployment(undefined);
    setRestored(false);
    setActing(true);
    setError('');
    try {
      await v.enterCombat(next, { material: p.unitArt });
      if (view.current === v) {
        v.resetCamera();
        setRestored(true);
      }
    } catch (reason) {
      setError(String(reason));
    } finally {
      setActing(false);
    }
  };
  const action = async (kind: 'battle-save' | 'battle-complete' | 'battle-auto', close = false) => {
    if (acting || p.busy || deployment || (!restored && kind !== 'battle-auto')) return;
    view.current?.setPaused(true);
    setActing(true);
    setError('');
    try {
      const base = {
        authorization: playerAuthorization15(p.state, p.scenario),
        engagementId: offer.engagementId,
        fingerprint: offer.fingerprint,
      };
      const replay = view.current?.combatReplay();
      if (kind !== 'battle-auto' && !replay)
        throw Error('Battle is not ready. Auto-resolution remains available.');
      const ok = await p.issue({
        type: 'Court15',
        request: kind === 'battle-auto' ? { kind, ...base } : { kind, ...base, replay: replay! },
      });
      if (ok && close) p.onReturn();
      if (!ok) setError('The command or save failed. Your battle remains pending.');
    } catch (e) {
      setError(String(e));
    } finally {
      setActing(false);
    }
  };
  const latestAction = useRef(action);
  latestAction.current = action;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        e.stopImmediatePropagation();
        void latestAction.current('battle-save');
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);
  let preview: ReturnType<typeof campaignBattleProjection15> | undefined;
  if (info?.result && view.current) {
    try {
      preview = campaignBattleProjection15(p.state, view.current.combatSnapshot()!);
    } catch {
      /* Limit result: auto-resolution remains available. */
    }
  }
  const disabled = !restored || p.busy || acting || !!deployment || !!info?.rosterLoading;
  const cards = info?.rosterMaterial === 'cards';
  const map = metrics?.environment;
  const mapName = map ? `${map.family} ${Number(scene[5]) + 1}` : scene;
  const toggleUnitArt = () => {
    if (!view.current || !info || disabled) return;
    const material = cards ? 'original' : 'cards';
    p.selectUnitArt(material);
    void loadUnitArt(view.current, material);
  };
  const unitArtButton = (
    <button disabled={!info || disabled || !approvedBattleCards}
      aria-pressed={cards} onClick={toggleUnitArt} title={info?.rosterMessage}>
      {!approvedBattleCards ? 'HD unavailable' : info?.rosterLoading ? info.rosterMessage
        : cards ? 'Original unit art' : info?.rosterFallback ? 'Retry BattleCard HD' : 'BattleCard HD'}
    </button>
  );
  const [roster, setRoster] = useState<'all' | 'reserve' | 'status'>('all');
  const [officers, showOfficers] = useState(false);
  const mapArt = (<>{environmentArtworkApproved(scene) && !info?.result && (
            <section aria-label="Battlefield map artwork">
              <button
                disabled={disabled || !info || map?.loading}
                aria-pressed={!!map?.approved}
                onClick={() => {
                  p.selectOriginalMap(!!map?.approved);
                  void view.current?.setEnvironment(map?.approved ? 'original' : 'varied');
                }}
              >
                {map?.loading ? 'Loading map…' : map?.approved ? 'Original map' : 'Varied HQ map'}
              </button>
              <small role="status" title={map?.message}>
                {map?.loading ? 'Original map visible' : map?.approved ? `${mapName} · Varied HQ`
                  : map?.message.startsWith('Original') ? `${mapName} · Original` : 'HQ unavailable · Original map'}
              </small>
            </section>
          )}</>);
  const unitLabel=(id:string)=>{
    const label = labels?.get(id);
    if (label) return `${label.name} · ${label.source}`;
    const unit=offer.encounter.units.find(u=>u.sourceUnitId===id);
    if(!unit) return id;
    const index=offer.encounter.units.filter(u=>u.side===unit.side).indexOf(unit)+1;
    const original=p.state.armies.flatMap(a=>a.units).find(u=>u.id===id);
    return `${unit.side==='home'?'Your':'Enemy'} ${p.scenario.units.find(u=>u.id===original?.type)?.name??'unit'} ${index}`;
  };
  return (
    <main
      className={'battlefield-review bf-command' + (field && !info?.result ? ' bf-line' : '')}
      style={strategicMaterials(p.pack)}
      role="dialog"
      aria-modal="true"
      aria-label="Campaign tactical battle"
      data-tick={info?.tick}
      data-phase={info?.phase}
      data-version={info?.version}
      data-scene={scene}
      data-commands={info?.commandCount}
      data-unit-art={info?.rosterMaterial}
      data-map-art={map?.approved ? 'varied' : 'original'}
      data-art-loading={info && (!restored || info.rosterLoading)}
      data-hd-figures={info?.enhanced}
      data-original-figures={info?.original}
    >
      <header className="bf-header">
        <div>
          <span className="bf-eyebrow">BIRTHRIGHT · CAMPAIGN BATTLE</span>
          <h1>{field && province ? provinceName15(p.scenario, province) : 'Hold the field'}</h1>
        </div>
        <div className="bf-source">
          <b>{scene} · {map?.approved ? 'Varied HQ' : field ? tacticalSceneNames[scene] : 'Original ground'}</b>
          <span>{field && (field.defenderSide === 'home' ? 'Defending · ' : 'Attacking · ')}
            {field?.fortLevel ? `Fort level ${field.fortLevel} · ` : ''}Campaign paused</span>
        </div>
        <button disabled={p.busy || acting} onClick={() => void action('battle-auto')}>
          Auto-resolve battle
        </button>
        <button disabled={disabled || !info} onClick={() => void action('battle-save', true)}>
          Checkpoint & return
        </button>
      </header>
      <nav className="bf-toolbar" aria-label="Battle controls">
        {field && info?.tick === 0 && !info.commandCount && (
          <button disabled={disabled || !metrics?.paused} onClick={prepare}>Deploy &amp; prepare</button>
        )}
        <button
          className="bf-clock"
          disabled={!info || disabled || !!info.result}
          onClick={() => view.current?.setPaused(!metrics?.paused)}
        >
          {info?.result ? 'Battle over' : metrics?.paused ? 'Resume battle' : 'Pause battle'}
        </button>
        <label>
          Speed{' '}
          <select
            aria-label="Battle speed"
            disabled={disabled || !!info?.result}
            defaultValue={1}
            onChange={(e) => view.current?.setSpeed(Number(e.target.value) as 0.5 | 1 | 2)}
          >
            <option value={0.5}>½×</option>
            <option value={1}>1×</option>
            <option value={2}>2×</option>
          </select>
        </label>
        <button className="bf-sound" disabled={audio.locked} aria-pressed={!audio.muted}
          onClick={audio.toggleMute} title={audio.error || 'Toggle battle audio'}>
          {audio.muted ? 'Sound off' : 'Sound on'}
        </button>
        <button disabled={!info || disabled} onClick={() => void action('battle-save')}>
          Save battle checkpoint
        </button>
        <button
          disabled={!info || !!info.result || disabled}
          aria-label="Concede field (field troops lost)" title="Retreat forfeits all troops still on the field"
          onClick={() => view.current?.retreatCombat()}
        >
          Retreat (field troops lost)
        </button>
        {field && unitArtButton}
        {field && mapArt}
        {field && !info?.result && company.people.length > 0 &&
          <button disabled={!restored} aria-pressed={officers} onClick={() => showOfficers(!officers)}>Commanders &amp; spells</button>}
        {!field && <small>
          Auto-resolution discards tactical progress and resolves the original campaign encounter.
        </small>}
      </nav>
      {deployment && field && labels && <CampaignDeployment15
        current={deployment} original={field} labels={labels}
        close={() => setDeployment(undefined)}
        apply={(next) => void applyDeployment(next)}
      />}
      <div className="bf-workspace">
        <section className="bf-scene" aria-label="Campaign battlefield">
          <div className="bf-canvas" ref={host} inert={!restored} />
          {field && info && <BattlefieldStatus info={info} pack={p.pack} campaign={labels} />}
          {field && info && (officers || info.result) && company.people.length > 0 && (
            <div className="bf-field-reports">
              <BattlefieldCommanders info={info} view={view.current} company={company} campaign={labels} />
            </div>
          )}
          {!info && !error && (
            <div className="bf-loading" role="status">
              Reading battlefield and animations…
            </div>
          )}
          {error && (
            <div className="bf-error" role="alert">
              {error}
              {!info && <button onClick={p.onReturn}>Return to battle decision</button>}
              {!!info && <button onClick={() => setError('')}>Dismiss</button>}
            </div>
          )}
          <div className="bf-scene-caption">
            {field ? <>
              <b>Blue · Your side &nbsp; Red · Opponent</b>
              <span>{info?.rosterMessage || 'Preparing battle animations…'} · Right-click to move · Shift to queue</span>
            </> : 'Tactical v3 · Blue: your forces · Red: opponent'}
          </div>
        </section>
        <aside className={field ? 'bf-sidebar bf-battle-sidebar bf-field-sidebar' : 'bf-sidebar'} aria-label="Battle orders" inert={!restored}>
          {!field && <section aria-label="Battlefield unit artwork">
            {unitArtButton}
            <small role="status">{info?.rosterMessage || 'Original units'}
              {cards && info && ` · ${info.enhanced} HD / ${info.original} Original`}
            </small>
          </section>}
          {!field && mapArt}
          {preview && (
            <section className="bf-orders bf-settlement">
              <h2>Campaign consequences</h2>
              <div className="bf-outcome">
                <strong>{preview.result.winner === 'home' ? 'Victory' : 'Defeat'}</strong>
                <span>{battleOutcome(preview.result.reason)}</span>
                <p>{preview.result.winner === 'home' ? 'Your side' : 'The opponent'} holds the field.
                  {' '}Retreat and military control follow campaign rules. Sovereignty stays separate.</p>
              </div>
              <button disabled={disabled} onClick={() => void action('battle-complete')}>
                Commit battle result
              </button>
              {field && <p>Commit to apply these losses and officer outcomes. Auto-resolution discards them.</p>}
              {field && labels ? [...new Set(field.units.map((unit) => unit.armyId))].map((id) => {
                const units = field.units.filter((unit) => unit.armyId === id);
                const first = units[0]!;
                return (
                  <section className={first.side} key={id}>
                    <h3 title={id}>{labels.get(first.id)!.source}
                      <span>{first.side === 'home' ? 'Home' : 'Away'}</span>
                    </h3>
                    <ul>
                      {units.map((unit) => {
                        const row = preview.units.find((result) => result.id === unit.id)!;
                        const label = labels.get(unit.id)!;
                        return (
                          <li key={unit.id}>
                            <span>{label.name}</span>
                            <b data-loss={row.before > row.after}>{row.before}% → {row.after}%</b>
                            {row.mergedInto && <small>Joined {labels.get(row.mergedInto)?.name}</small>}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              }) : <ul>
                {preview.units.map((u) => (
                  <li key={u.id}>
                    {unitLabel(u.id)}: {u.before}% → {u.after}%
                    {u.mergedInto ? ` · consolidated into ${unitLabel(u.mergedInto)}` : ''}
                  </li>
                ))}
              </ul>}
            </section>
          )}
          {info?.result && !preview && (
            <p role="status">No campaign result can be committed. Auto-resolution remains available.</p>
          )}
          {info && (
            <fieldset disabled={disabled} className="bf-campaign-orders">
              {field ? <section className="bf-roster-battle" data-roster={roster}>
                {!info.result && <nav className="campaign-command-tabs" aria-label="Formation controls">
                  <button aria-pressed={roster === 'all'} onClick={() => setRoster('all')}>Units</button>
                  <button aria-pressed={roster === 'reserve'} onClick={() => setRoster(roster === 'reserve' ? 'all' : 'reserve')}>
                    Reserves ({info.units.filter(u => u.side === 'home' && u.disposition === 'reserve').length})
                  </button>
                  <button aria-pressed={roster === 'status'} onClick={() => setRoster(roster === 'status' ? 'all' : 'status')}>Status</button>
                  <button onClick={() => { view.current?.resetCamera(); setRoster('all'); showOfficers(false); }}>Command View</button>
                </nav>}
                <BattlefieldOrders info={info} view={view.current} campaign={labels} />
              </section> : <BattlefieldCombatControls info={info} view={view.current} />}
            </fieldset>
          )}
          {field && labels && info && !info.result &&
            <CampaignGrid15 info={info} view={view.current} labels={labels} />}
        </aside>
      </div>
      <footer className="bf-footer">
        {field && info?.rosterFallback && <strong role="status" title={info.rosterMessage}>
          {info.rosterFallback}
        </strong>}
        Middle-drag pans · right-drag rotates · wheel zooms · F focuses · Ctrl+S saves a checkpoint.
        {' '}{field ? 'Auto-resolution discards tactical progress. Results update the manual save.' : 'Uncheckpointed progress is local.'}
      </footer>
    </main>
  );
}
