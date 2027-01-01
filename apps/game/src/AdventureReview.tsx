import { STRATEGIC_ITEMS15 } from '../../../packages/core/strategic-items15';
import { AdventureMap } from './AdventureMap';
import { bloodIds15, bloodDescription15 } from '../../../packages/core/blood-abilities15';
import { SeawardOverlay,SeaJournal } from './SeawardOverlay';
import { harbourLocation } from '../../../packages/core/seaward-world';
import { armNames,harbourGuide } from '../../../packages/core/seaward';
import { levels, playableSites as expeditions, isExpedition, type Expedition } from '../../../packages/core/adventure-expeditions';
import {PartyBar,PartyPack,equipmentName,career} from './AdventureParty';
import type { AdventureRunSession15 } from '../../../packages/core/adventure-campaign-state15';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AdventureView } from '../../../packages/rendering/adventure-view';
import { adventureKeys as keys } from '../../../packages/rendering/adventure-keys';
import { adventureTest } from './storage';
import { originalAudio } from './audio';
import type { AdventureParticipant } from '../../../packages/core/adventure-participant';
import type { AdventureHealthSession15 } from '../../../packages/core/adventure-health-state15';
import { PALACE_QUEST, CAVE, MALENTOR_DOWN, MALENTOR_UP } from '../../../packages/import-tools/adventure';
import './battlefield-review.css';
import './adventure-review.css';
declare global {
  interface Window {
    __adventureReview?: AdventureView;
    __adventureClosed?: { disposed: boolean; canvasRemaining: number };
  }
}
type Metrics = ReturnType<AdventureView['metrics']>;
function expeditionGuide(sector:number, taken:number[], lift:boolean) {
  if (sector >= CAVE.sector) return ['Caves beneath Malentor’s Tower', taken.includes(44)
    ? 'You have the Hammer. Complete adventure while alive, or explore the caves at your own risk.'
    : 'The west stair returns to the tower. Going east closes the bars behind you.'];
  if ([2,9,50,51,52,53,62].includes(sector)) return ['The cave passage', taken.includes(44)
    ? 'The cave bars close beyond the landing. You can still complete the quest from there.'
    : 'Going east beyond the landing traps you in the caves. Find the Hammer in the tower first.'];
  if (taken.includes(44)) return ['Hammer of Thunder', 'Choose Complete adventure from anywhere while you are alive. Retreat forfeits the quest.'];
  if ([158,159,160,271].includes(sector)) return ['The vault', 'The switch on the south wall lifts the enclosure. Face the Hammer at close range and press ' + keys.use + '.'];
  if ([155,156,157,297].includes(sector)) return ['The low passage','Follow the low corridor east into the vault. The southern switch raises the stone enclosure.'];
  if ([248,149,150,151,152,153,154,230,231,232,233,234,235,236,269].includes(sector))
    return ['The stone lift',lift?'Follow the east wall north, down the steps. Turn right at the bottom.':'Face the gargoyle by the south wall. Use the switch beside it, then turn left onto the stone steps.'];
  if ([101,102,103,104,107,110,113,116,117,118,119,120,273,100,99].includes(sector))
    return ['The Bone Key',taken.includes(201)?'Return to the round room. Take the eastern door.':'Open the door east of the beds. The Bone Key rests on a shelf against the south wall.'];
  if ([94,54,121,122,272,91,93].includes(sector)) return ['The round room',taken.includes(201)?'Use the Bone Key on the eastern door.':'Go around the central wall to the southern passage. Find the Bone Key before heading east.'];
  if ([45,46,47,8,48,49].includes(sector)) return ['Lower stair','At the next landing take the passage on the right into the round room.'];
  if ([67,68,69,70,71,72,73,74,228].includes(sector)) return ['Beyond the hall','Gargoyles guard this chamber. Return through the wooden hall to the stairs and continue down to the vault route.'];
  if (sector===6 || MALENTOR_DOWN.includes(sector)) return ['The stair landing','Descend on the right. Visit the wooden hall through the first opening or continue down to the second opening for the vault.'];
  if ([56,329,327,161,55].includes(sector)) return;
  if (MALENTOR_UP.includes(sector) || [1,35,34,33,10,32,31,11,18,17,12,19,13,21,20,22,14,23,24,25,0,26,27,15,28,29,16,30,66,63].includes(sector))
    return ['Upper stair','The Blue Key is at the top. The Hammer lies below the wooden hall. Retrace the stairs to descend.'];
  return ['The upper galleries','Use ' + keys.use + ' on doors and foes. The blue locks lead towards the Tiny Key. Return to the stairs to reach the lower vault.'];
}

function palaceGuide(p: {x:number;y:number;floor:number}, taken: number[], unlocked: boolean) {
  if (taken.includes(PALACE_QUEST.thing)) return ['Crystal recovered', 'You can finish anywhere while alive. Retreat forfeits the quest.'];
  if (taken.includes(243)) {
    if (p.x > 640 && p.y < 625 && p.floor >= 256)
      return ['The treasury', 'Look down at the central plinth. Face the crystal and press ' + keys.use + '.'];
    if (p.x > 175 && p.floor >= 240)
      return ['East wing', 'Go to the eastern gallery. The locked vault door faces north, south of the round table.'];
    return ['Stone Key', 'Cross to the east wing through the north hall or return to the gardens and climb the eastern stairs.'];
  }
  if (p.x < -960 && p.floor >= 240)
    return unlocked ? ['West wing', 'The blue door is open. Search the round table in the room to the west.']
      : ['West wing', 'Face the arch opposite the blue door and press ' + keys.use + ' to open the linked lock.'];
  if (p.floor >= 240) return ['Upper palace', 'The Stone Key is in the west wing. Use the north hall to cross the palace.'];
  return ['The Yearlong Gardens', 'Head northwest. Climb the outer stairs to the west wing and look for the Stone Key.'];
}

function towerGuide(sector: number, doors: Metrics['pairedDoors']) {
  if (sector === 6) return ['The stair landing', 'Take the right stair down to the wooden hall, or climb the left stair to the upper landing.'];
  if (sector === 36) return ['Upper landing', 'This inspection ends on the landing. Turn back and follow the stairs down to the wooden hall.'];
  if (MALENTOR_UP.includes(sector)) return ['Upper stair', 'Follow the curve up to the landing, or descend past the entrance passage to reach the hall.'];
  if (MALENTOR_DOWN.includes(sector)) return ['Lower stair', 'Follow the steps down. Turn right through the narrow opening onto the wooden floor.'];
  if (sector === 55) return ['The wooden hall', doors === 'closed'
    ? 'Walk down the centre of the hall towards the torches. Crossing the floor raises both doors.'
    : 'The doorways flank the torches. Crossing the same stretch of floor again reverses the doors once they stop.'];
  if ([67, 68, 69, 70].includes(sector)) return [sector === 67 || sector === 69 ? 'West passage' : 'East passage',
    'This inspection ends here. Return through the doorway to explore the other side.'];
  return ['The tower entrance', 'Pass between the torches, turn left in the columned passage, then right towards the stairs.'];
}
export default function AdventureReview({
  onClose,
  participant,
  health,
  scene = 'TUTOR',
  visit,
}: {
  onClose: () => void;
  participant?: AdventureParticipant;
  scene?: 'TUTOR' | 'DOOM_MW' | 'NOWEL_KW' | 'SEAWARD' | Expedition;
  visit?: { pending: AdventureRunSession15; busy: boolean; enter: () => Promise<boolean>; save: (replay: unknown) => Promise<boolean>; end: (replay?: unknown) => Promise<boolean>; cancel: () => Promise<boolean>; registerClose: (fn: (() => Promise<void>) | undefined) => void };
  health?: {
    pending?: AdventureHealthSession15;
    reason?: string;
    busy: boolean;
    begin: (world: unknown) => Promise<boolean>;
    save: (replay: unknown) => Promise<boolean>;
    commit: (replay: unknown, result: unknown) => Promise<boolean>;
  };
}) {
  const site=scene==='SEAWARD'||isExpedition(scene)?expeditions[scene]:undefined;
  const palace = scene === 'NOWEL_KW', malentor = scene === 'DOOM_MW', title = site ? site.title : palace ? 'Rose Palace' : malentor ? 'Malentor’s Tower' : 'Ruidewash Keep';
  const tutorial = visit?.pending.version === 4;
  const admittedFingerprint = visit?.pending.participant.fingerprint;
  const admitted = useMemo(() => visit?.pending.participant,
    [admittedFingerprint]);
  const admissionHPPolicy = visit?.pending.hpPolicy;
  const host = useRef<HTMLDivElement>(null),
    view = useRef<AdventureView | null>(null),
    file = useRef<HTMLInputElement>(null);
  const [metrics, setMetrics] = useState<Metrics>(),
    [error, setError] = useState(''),
    [diagnostics, setDiagnostics] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const sidebar = useRef<HTMLElement>(null);
  useEffect(() => { sidebar.current?.scrollTo({ top: 0 }); }, [inventoryOpen]);
  const [hpStart, setHpStart] = useState<'campaign-current' | 'review-maximum' | undefined>(
    health?.pending ? 'campaign-current' : participant && (participant.version === 2 || (participant.version === 3 && participant.origin === 'original-reference')) ? 'review-maximum' : undefined,
  );
  const [healthMode, setHealthMode] = useState(!!health?.pending),
    [healthReady, setHealthReady] = useState(false);
  const beginSent = useRef(false), restoredSession = useRef<number | undefined>(undefined), beganHere = useRef(false);
  useEffect(() => {
    if (participant && !hpStart) return;
    let instance: AdventureView;
    try {
      instance = new AdventureView(
        host.current!,
        setMetrics,
        setError,
        participant && hpStart ? { participant, hpStart } : undefined,
        scene,
        admitted,
        admissionHPPolicy,
        tutorial,
      );
      view.current = instance;
      if (healthMode || visit) instance.setPaused(true);
      if (import.meta.env.DEV) window.__adventureReview = instance;
    } catch (e) {
      setError(String(e));
      return;
    }
    return () => {
      const element = host.current;
      instance.dispose();
      view.current = null;
      delete window.__adventureReview;
      window.__adventureClosed = {
        disposed: instance.metrics().disposed,
        canvasRemaining: element?.querySelectorAll('canvas').length ?? 0,
      };
    };
  }, [participant, hpStart, scene, admitted, admissionHPPolicy, tutorial]);
  useEffect(() => {
    const instance = view.current;
    if (!healthMode || !metrics?.ready || !instance || !health) return;
    if (health.pending && restoredSession.current !== health.pending.id) {
      try {
        instance.restore(health.pending.checkpoint);
        restoredSession.current = health.pending.id;
        setHealthReady(true);
        if (beganHere.current) instance.setPaused(false);
      } catch (e) { setError(String(e)); }
    } else if (!health.pending && !beginSent.current) {
      beginSent.current = true;
      beganHere.current = true;
      void health.begin(instance.personalWorldSnapshot()).then(ok => {
        if (!ok) setError('The campaign rejected this health opening. Return and recapture the live character.');
      }).catch(e => setError(String(e)));
    }
  }, [healthMode, metrics?.ready, health?.pending]);
  const visitRestored = useRef(''), enteredHere = useRef(false);
  const [visitReady, setVisitReady] = useState(false), [visitSaving, setVisitSaving] = useState(false);
  useEffect(() => {
    const instance = view.current, key = `${visit?.pending.id}:${visit?.pending.stage}`;
    if (!visit || !metrics?.ready || !instance || visitRestored.current === key) return;
    try {
      instance.restore(visit.pending.checkpoint);
      instance.setPaused(!(visit.pending.stage === 'entered' && enteredHere.current));
      visitRestored.current = key;
      setVisitReady(true);
    } catch (e) { setError(String(e)); }
  }, [visit?.pending.id, visit?.pending.stage, metrics?.ready]);
  const visitBusy = !!visit && (!visitReady || visit.busy || visitSaving), entered = visit?.pending.stage === 'entered';
  const closeVisit = async () => {
    if (!visit || visit.busy || visitSaving) return;
    if (!entered || !visitReady) { onClose(); return; }
    view.current?.setPaused(true); setVisitSaving(true);
    try { if (await visit.save(view.current?.replay())) onClose(); else setError('Saving failed. The viewer remains open; retry before closing.'); }
    catch (e) { setError(String(e)); } finally { setVisitSaving(false); }
  };
  useEffect(() => { visit?.registerClose(closeVisit); return () => visit?.registerClose(undefined); });
  const close = () => { if (visit) void closeVisit(); else onClose(); };
  const state = metrics?.state,
    dialog = metrics?.dialogs.find((d) => d.id === state?.dialog),
    personal = metrics?.personal, dungeon = metrics?.dungeon;
  const quest = state?.tower, harbour=state?.seaward;
  const port=state&&harbour?harbourLocation(state.position):'Seaward';
  const guidance=harbour && state ? harbourGuide(harbour,state.position) : undefined;
  const stamped=useRef(false);
  async function saveCrossing(){
    if(!visit||!view.current)return;
    setVisitSaving(true);setError('');
    try{
      if(!await visit.save(view.current.replay()))setError('The crossing could not be saved. Please retry.');
    }catch(e){setError(String(e))}finally{setVisitSaving(false)}
  }
  useLayoutEffect(()=>{
    if(!harbour?.result||metrics?.reading?.id!=='bolt'||stamped.current||!entered||visitBusy)return;
    stamped.current=true;
    void saveCrossing();
  },[harbour?.result,metrics?.reading,entered,visitBusy]);
  const level=levels[scene];
  const rescue=site && 'rescue' in site;
  const activeScene = level && state && state.position.sector>=level.sector ? level.second : malentor && quest && state && state.position.sector >= CAVE.sector ? 'DOOM2MW' : scene;
  // Wait for the admitted checkpoint. Seaward borrows artwork but has no original SCN.
  const scoreActive = entered && visitReady && scene !== 'SEAWARD';
  const cue = metrics?.musicCues?.[activeScene] ?? 100;
  const fighting = !!metrics?.personalCombat;
  useLayoutEffect(() => {
    if (scoreActive) return originalAudio.enterAdventure();
  }, [scoreActive]);
  useLayoutEffect(() => {
    if (scoreActive) originalAudio.adventureScore(cue, fighting);
  }, [scoreActive, cue, fighting]);
  const recovered = entered && visitReady && state?.phase === 'exploring' && (
    tutorial ? dungeon?.objective && dungeon.hp > 0 && dungeon.phase === 'exploring'
      : harbour ? !!harbour.result && !!quest?.hp : quest && quest.hp > 0 && quest.taken.includes(site ? site.quest.thing : palace ? PALACE_QUEST.thing : 44)
  );
  const [continued, setContinued] = useState(false);
  const prompt = useRef<HTMLDialogElement>(null), relic = useRef<HTMLCanvasElement>(null);
  const showRecovery = !!recovered && !continued && !metrics?.reading;
  useLayoutEffect(() => {
    const panel = prompt.current, instance = view.current;
    if (!showRecovery || !panel || !instance) return;
    instance.setPaused(true);
    const art = harbour?undefined:instance.questItemArt(), canvas = relic.current;
    if (canvas && art) {
      canvas.width = art.width;
      canvas.height = art.height;
      canvas.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(art.rgba), art.width, art.height), 0, 0);
      canvas.hidden = false;
    }
    panel.showModal();
    panel.querySelector('h2')?.focus();
    return () => panel.close();
  }, [showRecovery]);
  const continueExploring = () => {
    if (visitBusy) return;
    prompt.current?.close();
    setContinued(true);
    setError('');
    view.current?.setPaused(false);
  };
  const endVisit = async () => {
    const instance = view.current;
    if (!visit || !entered || visitBusy || !instance) return;
    instance.setPaused(true);
    setVisitSaving(true);
    setError('');
    try {
      if (await visit.end(instance.replay())) onClose();
      else setError('Return could not be saved. Your visit remains available. Please retry.');
    } catch (e) { setError(String(e)); }
    finally { setVisitSaving(false); }
  };
  const tower = guidance ? [port,guidance.next] : site ? [site.quest.name,recovered ? 'You can finish from any room.' : site.guide] : palace && state && quest ? palaceGuide(state.position, quest.taken, quest.doors[465]!.goal > 256)
    : malentor && state ? (quest && expeditionGuide(state.position.sector,quest.taken,quest.liftStart!==null)) ??
    towerGuide(state.position.sector, metrics.pairedDoors) : undefined;
  const download = () => {
    const replay = view.current?.replay();
    if (!replay) return;
    const report = {
      replay,
      result: view.current?.result(),
      profile: {
        viewport: [innerWidth, innerHeight],
        zoom: visualViewport?.scale,
        userAgent: navigator.userAgent,
        metrics: view.current?.metrics(),
      },
      measurement:
        'RAF/CPU and input-to-submission proxies, estimated texture allocation; not GPU timing, display latency or total VRAM. Inspection result has no campaign authority.',
    };
    const url = URL.createObjectURL(
        new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
      ),
      a = document.createElement('a');
    a.href = url;
    a.download = malentor ? 'Malentor-entrance-review.json' : 'Ruidewash-entrance-review.json';
    a.click();
    URL.revokeObjectURL(url);
  };
  const interact = () => {
    setError('');
    view.current?.interact();
    host.current?.querySelector('canvas')?.focus();
  };
  const showInventory = (open: boolean) => {
    setInventoryOpen(open);
    if (!metrics?.paused) host.current?.querySelector('canvas')?.focus();
  };
  const action = (command: unknown) => {
    view.current?.command(command);
    host.current?.querySelector('canvas')?.focus();
  };
  const canAct = entered && !visitBusy && !metrics?.paused && state?.phase === 'exploring';
  const party=metrics?.party,hero=party?.members[party.active]?.sheet??admitted;
  const actor=party?.members[party.active];
  const powers=actor && bloodIds15(actor.sheet.values.bloodline).map(id=>({
    id,...bloodDescription15(actor.sheet.values.bloodline,id,actor.sheet.values.heightened),
  }));
  const recovery=actor && state ? Math.ceil(Math.max(0,actor.next-state.tick)/20) : 0;
  const inventorySize=(actor?.pack.length??0)+(quest ? metrics?.towerItems?.inventory.reduce((n,i)=>n+i.quantity,0)??0 : dungeon?.inventory.length ?? 0);
  const defending = quest?.defending || dungeon?.defending;
  return (
    <main
      className={'battlefield-review adventure-review'+(visit?' adv-play':'')}
      onLoadCapture={scene==='SEAWARD' ? e=>{
        const image=e.target;
        if(image instanceof HTMLImageElement && image.matches('.adv-face[data-character-id]'))
          view.current?.seawardPortrait(image);
      }:undefined}
      aria-label={visit ? `${title} expedition` : `${title} Adventure reconstruction`}
    >
      <header className="bf-header">
        <div>
          {adventureTest ? <a className="bf-eyebrow" href="/adventures">‹ ALL ADVENTURES</a>
            : <span className="bf-eyebrow">BIRTHRIGHT · ADVENTURE</span>}
          <h1>{title}</h1>
        </div>
        <div className="bf-source">
          <b>{tutorial ? 'Ruidewash tutorial' : visit ? site ? site.title+' expedition' : palace ? 'Palace expedition' : 'Tower expedition' : participant ? 'The keep entrance' : 'Exploration only · no combat'}</b>
          <span>
            {visit ? entered ? 'Campaign paused · Action spent' : 'Entry costs one full action' : participant ? 'First guard encounter' : 'Entrance inspection'}
          </span>
        </div>
        <button disabled={health?.busy || visit?.busy || visitSaving} onClick={close}>{visit ? 'Save and close' : healthMode ? 'Return without applying HP' : adventureTest ? 'Back to Adventures' : 'Return to campaign'}</button>
      </header>
      <nav className="bf-toolbar" aria-label="Adventure controls">
        {(tutorial || quest) && <button aria-pressed={inventoryOpen} onClick={() => showInventory(!inventoryOpen)}>Inventory ({inventorySize})</button>}
        <button
          disabled={!metrics?.ready || (!!visit && (!entered || visitBusy)) || (healthMode && (!healthReady || health?.busy))}
          onClick={() => view.current?.setPaused(!metrics?.paused)}
        >
          {metrics?.paused ? 'Resume exploration' : 'Pause exploration'}
        </button>
        {((!site && !malentor && !palace) || quest) && <button disabled={!state || state.phase === 'ended' || (!!visit && (!entered || visitBusy || metrics?.paused)) || (healthMode && (!healthReady || health?.busy))} onClick={interact}>
          {metrics?.pickup ? 'Pick up' : quest || tutorial ? 'Use / fight' : 'Use door'} ({keys.use})
        </button>}
        {!healthMode && !visit && <button
          disabled={!state}
          onClick={() => {
            setError('');
            view.current?.reset();
          }}
        >
          Restart entrance
        </button>}
        {!participant && !visit && (
          <button
            disabled={!state || state.phase === 'ended'}
            onClick={() => view.current?.command({ kind: 'finish' })}
          >
            Finish exploration
          </button>
        )}
        {participant && (
          <>
            <button
              disabled={!personal?.canAttack || (healthMode && (!healthReady || health?.busy))}
              onClick={() => action({ kind: 'attack' })}
            >
              Attack ({keys.use})
            </button>
            <button
              disabled={!personal || personal.phase === 'ended' || metrics?.paused || (healthMode && (!healthReady || health?.busy))}
              onClick={() => action({ kind: 'defend' })}
            >
              Defend ({keys.defend})
            </button>
            <button
              disabled={!personal || personal.phase === 'ended' || (healthMode && (!healthReady || health?.busy))}
              onClick={() => view.current?.command({ kind: 'retreat' })}
            >
              Retreat ({keys.retreat})
            </button>
          </>
        )}
        {(tutorial || quest) && <>
          <button disabled={!canAct} onClick={()=>action({kind:'retreat'})}>Retreat ({keys.retreat})</button>
          <button disabled={!canAct} aria-pressed={!!defending} onClick={() => action({kind:'defend'})}>Defend ({keys.defend})</button>
        </>}
        {!!quest?.flightTicks && <span>Flying · {Math.ceil(quest.flightTicks/20)}s · Space ↑ C ↓</span>}
        {quest && !quest.flightTicks && <>
          <button disabled={!canAct} onClick={() => action({kind:'jump'})}>Jump ({keys.jump})</button>
          <button disabled={!canAct} aria-pressed={quest.crouching}
            onClick={() => action({kind:'crouch',held:!quest.crouching})}>Crouch ({keys.crouch})</button>
        </>}
        {tutorial && <>
          <button disabled={!dungeon?.canMissile || visitBusy} onClick={() => action({kind:'missile'})}>Necklace ({dungeon?.missiles ?? 0})</button>
          <button disabled={!dungeon?.potions || metrics?.paused || visitBusy} onClick={() => action({kind:'fly'})}>Drink flying potion ({dungeon?.potions ?? 0})</button>
        </>}
        {visit && <>
          {!entered ? <>
            <button disabled={visitBusy} onClick={async () => { enteredHere.current = true; if (!await visit.enter()) { enteredHere.current = false; setError('Entry could not be saved. The reservation remains unspent.'); } }}>Enter (uses one action)</button>
            <button disabled={visit.busy || visitSaving} onClick={async () => { if (await visit.cancel()) onClose(); }}>Cancel reservation</button>
          </> : <>
            <button disabled={visitBusy} onClick={async () => {
              const instance = view.current!, paused = instance.metrics().paused;
              instance.setPaused(true); setVisitSaving(true);
              try { if (!await visit.save(instance.replay())) setError('Save failed. Progress is paused; retry saving.'); else if (!paused) instance.setPaused(false); }
              catch (e) { setError(String(e)); } finally { setVisitSaving(false); }
            }}>Save Adventure</button>
            <button disabled={visitBusy} className={recovered ? 'adv-complete' : undefined} onClick={endVisit}>
              {recovered ? 'Complete adventure' : tutorial ? 'Exit Adventure' : 'End visit and return'}
            </button>
          </>}
        </>}
        {healthMode && health && <>
          <button disabled={!healthReady || health.busy} onClick={async () => {
            view.current?.setPaused(true);
            if (!await health.save(view.current?.replay())) setError('Adventure checkpoint was rejected.');
          }}>Save encounter</button>
          <button disabled={!healthReady || health.busy} onClick={async () => {
            view.current?.setPaused(true);
            if (view.current?.personalSnapshot()?.phase === 'exploring') view.current.command({ kind: 'finish' });
            if (!await health.commit(view.current?.replay(), view.current?.result())) setError('Health return was rejected; no HP was applied.');
          }}>Apply HP and return</button>
        </>}
        {!healthMode && !visit && <button disabled={!state} onClick={download}>
          Export review
        </button>}
        {!healthMode && !visit && <button disabled={!state} onClick={() => file.current?.click()}>
          Load review
        </button>}
        <input
          hidden
          ref={file}
          type="file"
          accept="application/json,.json"
          aria-label="Load Adventure review JSON"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              if (f.size > 1_000_000) throw Error('Review exceeds bounded replay size.');
              const input = JSON.parse(await f.text());
              view.current?.restore(input.replay ?? input);
              setError('');
            } catch (e) {
              setError(String(e));
            } finally {
              e.target.value = '';
            }
          }}
        />
      </nav>
      <div className="bf-workspace">
        <section className="bf-scene" aria-label={`${title} ${metrics?.cameraMode ?? 'first-person'} scene`}>
          <div ref={host} className="bf-canvas" />
          {entered&&harbour&&metrics&&view.current&&state?.phase==='exploring'&&<SeawardOverlay metrics={metrics} view={view.current} busy={visitBusy} retry={()=>void saveCrossing()} error={error}/>}
          {visit && metrics?.ready && <nav className="adv-camera-controls" aria-label="Camera controls">
            {harbour && metrics.harbourHD && <button className="sea-quality"
              aria-label="Seaward HD" aria-pressed={metrics.harbourHD.enabled}
              title={metrics.harbourHD.enabled ? 'Switch to Standard' : 'Switch to HD'}
              onClick={() => view.current?.setSeawardHD(!metrics.harbourHD?.enabled)}>
              <span>Standard</span> / <span>HD</span>
            </button>}
            <button disabled={!metrics.cameraOrbit.available} aria-pressed={metrics.cameraMode === 'third-person'}
              onClick={() => { view.current?.setCameraMode(metrics.cameraMode === 'third-person' ? 'first-person' : 'third-person'); host.current?.querySelector('canvas')?.focus(); }}>
              {metrics.cameraMode === 'third-person' ? 'First-person' : 'Third-person'} ({keys.camera})
            </button>
            {metrics.cameraMode === 'third-person' && <button onClick={() => { view.current?.recenterCamera(); host.current?.querySelector('canvas')?.focus(); }}>Centre camera ({keys.centre})</button>}
            {entered && state?.phase==='exploring' && view.current?.mapWorld &&
              <AdventureMap view={view.current} world={view.current.mapWorld} state={state} party={party} guards={dungeon?.guards}
                paused={metrics.paused} disabled={showRecovery || visitBusy || !!metrics.reading} title={harbour?port:activeScene==='DOOM2MW' ? 'Caves beneath Malentor’s Tower' : level ? title + (activeScene===level.second?' · II':' · I') : title}/>}
          </nav>}
          {participant && !hpStart && (
            <div
              className="adv-prepare"
              role="region"
              aria-label="Read-only Adventure participant"
              data-snapshot={participant.fingerprint}
              data-campaign={participant.version === 1 ? participant.campaignHash : participant.version === 3 ? participant.campaign?.hash : undefined}
            >
              <h2>{participant.name}</h2>
              <p>Live campaign snapshot · one original guard · inspection-only outcome</p>
              <p>
                Reviewed maximum HP: <b>{participant.maximumHP}</b>. Campaign current HP:{' '}
                <b>{participant.currentHP ?? 'unspecified'}</b>.
              </p>
              <p>
                Native plate mail and footman’s mace are the base equipment. Explicit ring-slot
                bonuses apply once; an explicit AC replaces the armor total. Other equipment
                replacements, item activation and spells remain unavailable.
              </p>
              <p>
                Starting at maximum HP creates a fresh review. It cannot heal, equip or reward the
                campaign character.
              </p>
              {participant.currentHP !== null && participant.currentHP > 0 && (
                <button onClick={() => setHpStart('campaign-current')}>
                  Start with campaign current HP
                </button>
              )}
              {health && <>
                <p>Health-only encounter: your ruler’s recorded HP may be applied once on return.
                  No XP, gold, items, death or victory changes. You may save/resume or discard it.</p>
                {health.reason ? <p>{health.reason}</p> : <button disabled={health.busy} onClick={() => {
                  setHealthMode(true); setHpStart('campaign-current');
                }}>Start health-only encounter</button>}
              </>}
              <button onClick={() => setHpStart('review-maximum')}>
                Start fresh review at maximum HP
              </button>
            </div>
          )}
          {!metrics?.ready && !error && (!participant || hpStart) && (
            <div className="bf-loading" role="status">
              Reading {title}…
              <small>Checking original map, palette and animation resources</small>
            </div>
          )}
          {error && !showRecovery && (
            <div className="bf-error" role="alert">
              <p>{error}</p>
              <button onClick={() => setError('')}>Dismiss</button>
              <button onClick={close}>Return to campaign</button>
            </div>
          )}
          {metrics?.cameraMode !== 'third-person' && !metrics?.reading && <span className="adv-crosshair" aria-hidden="true">
            +
          </span>}
          <div className="bf-scene-caption">
            <b>
              {state?.phase === 'ended'
                ? 'Exploration stopped'
                : malentor && quest && state?.position.sector === 62 ? quest.caveEntryArmed
                  ? 'Walk forward to enter the caves · Step back to cancel'
                  : 'Cave entrance · ' + keys.use + ' to unlock the way to the caves'
                : canAct && metrics?.pickup ? keys.use + ' · Pick up ' + metrics.pickup.name
                : canAct && metrics?.target?.hint && !metrics.melee ? keys.use + ' · ' + metrics.target.hint
                : tower ? tower[0] + (quest && state ? ' · Facing ' + ['E','NE','N','NW','W','SW','S','SE'][Math.round(state.position.yaw/450)%8] : '')
                : metrics?.target?.supported
                  ? 'Entrance door · ' + keys.use + ' to operate'
                  : metrics?.cameraMode === 'third-person'
                    ? (metrics.cameraOrbit.actualDistance ? 'Third-person · move in the direction of the camera' : 'Tight passage · camera moved to the hero’s eyes')
                    : 'Click the scene to control the view'}
            </b>
            <span>
              {metrics?.cameraMode === 'third-person'
                ? 'WASD move with camera · ← → turn · right-drag orbits or steers · wheel zooms · ' + keys.centre + ' centres · ' + keys.camera + ' changes view'
                : 'WASD move · ← → turn · right-drag looks · PgUp/PgDn look up/down'}
            </span>
          </div>
        </section>
        <aside className="bf-sidebar" ref={sidebar}>
          {actor && !!powers?.length && <section className="adv-personal" aria-label="Blood Abilities">
            <details open={powers.some(p=>p.limit>0) || inventoryOpen}>
              <summary>Blood Abilities{recovery ? ' · '+recovery+'s recovery' : ''}</summary>
              {powers.map(p=>{
                const left=p.limit-(actor.bloodSpent?.[p.id]??0);
                const sensing=p.id===217 && actor.effects.find(e=>e.name==='sense evil');
                return <div key={p.id}>
                  {p.limit && p.id!==226 ? <button
                    disabled={!canAct || !left || !actor.hp || !!recovery || !!sensing ||
                      (p.id>=219 && actor.hp>=actor.sheet.maximumHP)}
                    onClick={()=>action({kind:'blood',id:p.id})}>
                    {p.name} · {left}/{p.limit}{sensing && ' · '+Math.ceil((sensing.until-(state?.tick??0))/20)+'s'}
                  </button> : <strong>{p.name}{p.id===226 && ' · '+left+'/1 · Map (M twice)'}</strong>}
                  <details><summary>{p.mode} · Details</summary><p>{p.effect}</p></details>
                </div>;
              })}
            </details>
          </section>}
          {inventoryOpen&&party&&metrics&&view.current&&<PartyPack metrics={metrics} party={party} view={view.current} disabled={!canAct}/>}
          {!inventoryOpen&&metrics?.melee&&<strong className="adv-enemy">{metrics.melee.name} · {metrics.melee.hp}/{metrics.melee.max} HP</strong>}
          {tutorial && <nav className="adv-sidebar-tabs" aria-label="Ruidewash panels">
            <button aria-pressed={!inventoryOpen} onClick={() => showInventory(false)}>Expedition</button>
            <button aria-pressed={inventoryOpen} onClick={() => showInventory(true)}>Inventory ({inventorySize})</button>
          </nav>}
          {quest && inventoryOpen ? <section className="adv-inventory" aria-label={site ? site.title+' inventory' : palace ? 'Rose Palace inventory' : 'Malentor inventory'}>
            <h2>Expedition inventory</h2>
            <p>{hero?.name} · HP <b>{quest.hp}/{hero?.maximumHP}</b></p>
            <p className="adv-inventory-notice" role="status">{state?.feedback}</p>
            <p className="adv-inventory-help">{harbour?'Seaward supplies stay local.':'Unused magic items travel home. Mundane finds are sold on a living return.'}</p>
            {!metrics?.towerItems?.inventory.length && <p>Face a nearby item and press {keys.use}, or click it to collect it.</p>}
            <ul>{metrics?.towerItems?.inventory.map(item => <li key={item.nativeType}>
              <strong>{item.name}</strong>
              <small>{item.quantity} {palace ? 'in pack' : 'collected'}{item.nativeType === (site ? site.quest.type : palace ? PALACE_QUEST.type : 393) && ' · Quest objective'}</small>
              {site && item.nativeType===214 && <button disabled={!canAct || !!quest.flightTicks}
                onClick={()=>{showInventory(false);action({kind:'fly'})}}>Drink flying potion</button>}
              {[211,213,286].includes(item.nativeType) &&
                <button disabled={!canAct || quest.hp >= (hero?.maximumHP ?? 0)}
                  onClick={() => action({kind:'heal',nativeType:item.nativeType})}>Use · heal {item.nativeType===211?'6–21':item.nativeType===213?'4–10':'1–3'} HP</button>}
              {party&&view.current&&metrics&&<PartyPack metrics={metrics} party={party} view={view.current} disabled={!canAct} type={item.nativeType}/>}
            </li>)}</ul>
            <button onClick={() => showInventory(false)}>Back to expedition</button>
          </section> : tutorial && inventoryOpen ? <section className="adv-inventory" aria-label="Ruidewash inventory">
            <h2>Expedition inventory</h2>
            <p>{hero?.name} · HP <b>{dungeon?.hp ?? hero?.maximumHP}/{hero?.maximumHP}</b></p>
            <p className="adv-inventory-notice" role="status">{dungeon?.feedback}</p>
            <p className="adv-inventory-help">Collected here, for this expedition. {metrics?.paused ? 'Paused: resume exploration to use items. Active timers are frozen.' : 'Use consumes a charge. Pause exploration to freeze active timers.'}</p>
            {!dungeon?.inventory.length && <p>No items collected yet. Click a nearby object to collect it.</p>}
            <ul>
              {dungeon?.inventory.map(item => <li key={item.nativeType}>
                <strong>{item.name}</strong>
                <small>{item.quantity} collected{item.remaining === undefined ? '' : ` · ${item.remaining} ${item.nativeType === 214 ? 'remaining' : item.remaining === 1 ? 'use left' : 'uses left'}`}
                  {item.worn ? ' · Worn' : ''}{item.activeTicks > 0 ? ` · Active ${Math.ceil(item.activeTicks / 20)}s` : ''}</small>
                <div className="adv-item-actions">
                  {item.use && <button aria-label={`${item.nativeType === 347 ? item.worn ? 'Remove' : 'Wear' : 'Use'} ${item.name}`}
                    disabled={!entered || visitBusy || metrics?.paused || dungeon.phase !== 'exploring' || item.remaining === 0 ||
                      ([282,378].includes(item.nativeType) && item.activeTicks > 0) || (item.nativeType === 325 && !dungeon.canMissile)}
                    onClick={() => action(item.use!)}>{item.nativeType === 347 ? item.worn ? 'Remove' : 'Wear' : 'Use'}</button>}
                  <details><summary>Details</summary><p>{item.description}</p></details>
                </div>
                {party&&view.current&&metrics&&<PartyPack metrics={metrics} party={party} view={view.current} disabled={!canAct} type={item.nativeType}/>}
            </li>)}
            </ul>
          </section> : <>
          {!!metrics?.towerItems?.nearby.length && <section className="adv-pickups" aria-label="Nearby items">
            {metrics.towerItems.nearby.map(t => <button key={t.id} disabled={!canAct}
              onClick={() => action({kind:'take',thing:t.id})}>{rescue && t.id===site.quest.thing?'Rescue':'Collect'} {t.name}</button>)}
          </section>}
          {hero && !inventoryOpen && <section className="adv-personal" aria-label="Admitted ruler" data-participant={hero.fingerprint}>
            <h2>{hero.name}</h2>
            <p>{career(hero)} · HP <b>{dungeon?.hp ?? quest?.hp ?? hero.maximumHP}/{hero.maximumHP}</b></p>
            <p>{equipmentName(hero,actor?.pack)} · AC {metrics?.armor??hero.armorClass}{defending && <b> +4 defending</b>}</p>
            {!!metrics?.foeEffects.length&&<p>{metrics.melee?.name} · {metrics.foeEffects.join(' · ')}</p>}
            {!!actor?.effects.length&&<p>{actor.effects.map(e=>e.name+' · '+Math.ceil((e.until-(state?.tick??0))/20)+'s').join(' / ')}</p>}
            <details><summary>Commands &amp; abilities</summary>
              <p>Click a portrait or press 1–4 to lead. The leader’s icons command only companions on Follow. Other icons command that hero. Open a spellbook to cast without switching.</p>
              <p>Tick companions for the group panel. With none checked, that panel commands all companions. G regroups all.</p>
              <p>Q fights, collects or interacts. E defends. Shift runs, C crouches, Space jumps. R ends the expedition without success.</p>
              <p>{hero.values.preparedSpells.length} prepared spells</p>
            </details>
          </section>}
          {tutorial && <section className="adv-personal" aria-label="Ruidewash expedition status">
            <h2>{dungeon?.objective ? 'Regalia recovered' : 'Recover the Regalia of Empire'}</h2>
            <p role="status">{dungeon?.feedback ?? 'Preparing the saved tutorial.'}</p>
            <p>{!entered ? 'Preparation is free. Confirm entry to spend one full action.' : dungeon?.phase === 'ended' ? 'Exit Adventure to save your result.' : recovered ? 'Choose Complete adventure from anywhere while you are alive.' : 'Save at any point. Exit Adventure returns with your remaining HP.'}</p>
            <p>{keys.jump} jumps. Hold {keys.run} to run and {keys.crouch} to crouch. In flight, hold {keys.jump} to rise or {keys.crouch} to descend.</p>
            {!!dungeon?.flightTicks && <p>Flying: {(dungeon.flightTicks/20).toFixed(0)} seconds remaining.</p>}
            {!!dungeon?.utility.stridingTicks && <p>Striding and springing: {Math.ceil(dungeon.utility.stridingTicks / 20)} seconds remaining.</p>}
            {!!dungeon?.utility.lightTicks && <p>Illumination: {Math.ceil(dungeon.utility.lightTicks / 20)} seconds remaining.</p>}
            {dungeon?.nearby.map(t => <button key={t.id} disabled={!entered || visitBusy || metrics?.paused || dungeon.phase === 'ended'} onClick={() => action({kind:'take',thing:t.id})}>Collect {t.name}</button>)}
            {dungeon?.hasFireRing && <button disabled={metrics?.paused || visitBusy || dungeon.phase === 'ended'} onClick={() => action({kind:'fire-ring'})}>{dungeon.fireRing ? 'Remove' : 'Wear'} fire-resistance ring</button>}
            <p>Two original goblin guards. Keys work at their locks. A successful return brings the Regalia and quest XP. Wounds persist.</p>
          </section>}
          {participant && (
            <section className="adv-personal" aria-label="Personal encounter status">
              <h2>{participant.name}</h2>
              {healthMode && <p className="adv-ended">Health-only encounter · {healthReady ? 'campaign HP is unchanged until you apply the result' : 'saving the opening…'}. Restart and review imports are unavailable.</p>}
              {(participant.version === 2 || (participant.version === 3 && participant.origin === 'original-reference')) && (
                <p>Original reference character · fresh maximum-HP review. No campaign required.</p>
              )}
              <p>
                HP{' '}
                <b>
                  {personal?.hp ?? '—'}/{participant.maximumHP}
                </b>{' '}
                · Goblin{' '}
                <b>
                  {personal?.guardHP ?? '—'}/{personal?.guardMaximumHP ?? '—'}
                </b>
              </p>
              <p>
                Attack {participant.attack >= 0 ? '+' : ''}
                {participant.attack} · AC {participant.armorClass}
                {personal?.defending ? ' +4 defending' : ''}
              </p>
              <p>
                Face the guard within 100 map units. {keys.use} attacks, {keys.defend} defends, {keys.retreat} ends the review by
                retreat.
              </p>
              <p className="bf-order-feedback" role="status">
                {personal?.feedback ?? 'Choose the initial HP policy to begin.'}
              </p>
              {personal && personal.recoveryTicks > 0 && personal.phase !== 'ended' && (
                <p>Attack ready in {(personal.recoveryTicks / 20).toFixed(1)} s</p>
              )}
              {personal?.phase === 'ended' && (
                <p className="adv-ended">
                  {personal.reason === 'guard-defeated'
                    ? 'Guard defeated'
                    : personal.reason === 'incapacitated'
                      ? 'Incapacitated'
                      : 'Review finished'}
                  . {healthMode ? 'HP is not yet applied. Apply the result or return without applying it.' : 'Campaign HP, items, XP and victory are unchanged.'}
                </p>
              )}
              <small>
                Footman’s mace · one basic strike · 3 s HD review recovery. Personal spells and
                special equipment effects are unavailable.
              </small>
              {participant.version === 3 && (
                <details className="adv-equipment">
                  <summary>Equipment and health</summary>
                  <p>Plate mail · native type 10. Footman’s mace · native type 9 · 1d6+1 base damage.</p>
                  <p>{participant.equipment.armorAuthority === 'editor-total'
                    ? 'AC is the explicit editor total; native armor and item AC bonuses are not added again.'
                    : `AC ${participant.armorClass} = 10 + 7 native plate + ${participant.equipment.dexterity} reviewed Dexterity + ${participant.equipment.modifiers.armor} explicit item bonus.`}</p>
                  <p>Explicit item modifiers: attack {participant.equipment.modifiers.attack}, damage {participant.equipment.modifiers.damage}. Unslotted items and unactivated consumables grant no inferred effects.</p>
                  <p>{participant.origin === 'original-reference'
                    ? 'Reference review starts at maximum HP. It has no campaign health record.'
                    : `Campaign current HP: ${participant.currentHP ?? 'unknown'} · ${participant.hpAuthority === 'character-editor' ? 'saved Character Editor value' : 'no recorded value'} · revision ${participant.campaign!.editorRevision}.`}</p>
                  <p>Review HP is local. Restart and return never change campaign health.</p>
                </details>
              )}
            </section>
          )}
          {site || malentor || palace ? <section className="adv-original-dialog">
            <h2>{tower?.[0] ?? (palace ? 'The Yearlong Gardens' : 'The tower entrance')}</h2>
            {visit && (!harbour || !entered || visit.busy || visitSaving) && <p role="status">{visit.busy || visitSaving ? 'Saving Adventure progress...' : entered ? 'Progress can be saved at any point.' : 'Your action is reserved. Cancel before entry to release it.'}</p>}
            {guidance && quest?.hp!==0 && <p className="sea-context">{guidance.why}</p>}
            {quest && (!harbour || metrics?.melee || (state?.feedback!==site?.guide && !harbour.log.some(n=>n.title===state?.feedback)&& !state?.feedback.startsWith('Seaward.') && !state?.feedback.startsWith('Lower Seaward.'))) && <p className="adv-tower-feedback" aria-live="polite"><b>{metrics?.melee && state?.phase === 'exploring' && quest.hp>0
              ? metrics.melee.name+' · '+metrics.melee.hp+'/'+metrics.melee.max+' HP · '+(quest.next>state!.tick?'Recovering':'Strike with ' + keys.use)
              : state?.feedback}</b></p>}
            <p className={guidance?'sea-next':undefined}>{guidance&&quest?.hp!==0&&<b>Next step</b>}{quest?.hp===0?'Return to the campaign. The quest is incomplete.':
              malentor && quest && state?.position.sector===158 && quest.doors[159]!.height>70 && !quest.taken.includes(44)
                ? 'Walk towards the central pedestal. Face the Hammer and press ' + keys.use + ' to collect it.' : tower?.[1]}</p>
            {malentor && metrics?.pairedDoors && (!quest || [55,67,68,69,70,71,72,74].includes(state!.position.sector)) && <p className="adv-tower-doors" aria-live="polite">Hall doors · <b>{metrics.pairedDoors}</b></p>}
            {harbour&&harbour.log.some(n=>n.id==='crane'||n.id==='span')&&<p>Crane · {armNames[harbour.arm]}{harbour.hook&& !harbour.result?' · Hook on '+harbour.hook:''}</p>}
            {harbour&&<SeaJournal h={harbour}/>}
            {quest && <p>Pack · {metrics?.towerItems?.inventory.map(item => item.name + (item.quantity > 1 ? ' × ' + item.quantity : '')).join(' · ') || 'Empty'}</p>}
            {!visit && <p>This scene has no opening dialogue. No campaign discovery, party or action is created.</p>}
          </section> : <section className="adv-original-dialog" aria-live="polite">
            <h2>
              {participant || tutorial
                ? 'Original tutorial guidance'
                : state?.phase === 'ended'
                  ? 'At the combat boundary'
                  : 'Original tutorial guidance'}
            </h2>
            <p>{dialog?.text ?? 'Loading original guidance…'}</p>
          </section>}
          {!participant && !admitted && (
            <section className="bf-orders">
              <h2>Exploration observer</h2>
              <p>
                No campaign party is assigned. Personal combat, item pickup and rewards are
                unavailable.
              </p>
              {!site && !malentor && !palace && <p>
                The default Adventure review link opens the first-guard encounter directly,
                without requiring a campaign.
              </p>}
              <p className="bf-order-feedback" role="status">
                {state?.feedback ?? 'Preparing the entrance.'}
              </p>
              {state?.phase === 'ended' && (
                <p className="adv-ended">
                  {state.reason === 'combat-inputs-unqualified'
                    ? 'This observer stops at the original combat tutorial. The separate first-guard encounter includes personal combat.'
                    : 'Review finished. Its result cannot change the campaign.'}
                </p>
              )}
            </section>
          )}
          {!visit && metrics?.selection && (
            <section className="bf-selection">
              <h2>{metrics.selection.label}</h2>
              <p>{metrics.selection.source}</p>
            </section>
          )}
          {!visit && <button onClick={() => setDiagnostics((v) => !v)} aria-expanded={diagnostics}>
            Source and performance details
          </button>}
          {diagnostics && metrics && (
            <section className="adv-details">
              <p>{activeScene}.WAD / {activeScene}.SCN · NOVA_D</p>
              {participant && (
                <p>
                  Read-only snapshot {participant.fingerprint.slice(0, 16)} ·{' '}
                  {participant.values.inventory.length} possession rows ·{' '}
                  {participant.values.preparedSpells.length} prepared spell rows. HP start:{' '}
                  {personal?.hpStart}. Native armor uses a declared hybrid ascending conversion;
                  explicit ring-slot scalar bonuses are counted once. No item activation, iterative attacks,
                  criticals, spells, quests or rewards are executed. The stationary guard uses
                  retail AC/THAC0/damage with seeded AVA hit dice; camera/range/recovery/defend
                  policies are HD reconstruction.
                </p>
              )}
              <p>
                Map units: {state?.position.x.toFixed(1)}, {state?.position.y.toFixed(1)} · floor{' '}
                {state?.position.floor} · sector {state?.position.sector}
              </p>
              <p>
                RAF p50/p95/p99: {metrics.frameMs.p50.toFixed(1)} / {metrics.frameMs.p95.toFixed(1)}{' '}
                / {metrics.frameMs.p99.toFixed(1)} ms
              </p>
              <p>
                {metrics.drawCalls} draws · {(metrics.textureBytesEstimate / 1048576).toFixed(1)}{' '}
                MiB estimated textures
              </p>
              <ul>
                {metrics.unsupported.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </section>
          )}
          </>}
        </aside>
      </div>
      {showRecovery && <dialog ref={prompt} className="adv-recovery" aria-labelledby="adv-recovered-item"
        aria-describedby="adv-recovered-details" onCancel={event => { event.preventDefault(); continueExploring(); }}>
        <canvas ref={relic} aria-hidden="true" hidden />
        <p className="bf-eyebrow">{harbour?'SEAWARD · PASSAGE RECORDED':rescue?'CAPTIVE RESCUED':'QUEST ITEM RECOVERED'}</p>
        <h2 id="adv-recovered-item" tabIndex={-1}>{tutorial ? 'Regalia of Empire' : site ? site.quest.name : palace ? PALACE_QUEST.name : 'Hammer of Thunder'}</h2>
        {rescue && <p>On successful return, {party?.members.find(m => m.hp > 0 && m.items.includes(site.quest.thing))?.sheet.name ?? hero?.name} receives {STRATEGIC_ITEMS15[site.rewardItem]!.name}.</p>}
        <p id="adv-recovered-details">{harbour
          ? 'Choose Complete adventure to sail home and read the letters from Seaward. If you stay, you can still return from anywhere while alive.'
          : <>You can complete {title} now. If you keep exploring, you can finish from anywhere as long as you stay alive.</>}</p>
        {error && <p role="alert">{error}</p>}
        <div>
          <button className="adv-complete" disabled={visitBusy} onClick={endVisit}>Complete adventure</button>
          <button disabled={visitBusy} onClick={continueExploring}>Continue exploring</button>
        </div>
      </dialog>}
      {party&&view.current&&metrics&&<PartyBar key={party.active} party={party} view={view.current} metrics={metrics} disabled={!canAct}/>}
      <footer className="bf-footer">
        {harbour?'By sea to Mieres · Face a brass diamond and press Q · M opens the map · Orders and supplies travel with you':tutorial ? 'Ruidewash tutorial expedition · one full action · remaining HP and completion saved once · no exit healing' : site ? site.title+(rescue?' · Rescue ':' · Recover ')+site.quest.name+' and return alive · One action on entry · '+(rescue ? 'Reward on return · '+STRATEGIC_ITEMS15[site.rewardItem]!.name : 'Keep remaining HP and recovered treasure') : palace ? 'Rose Palace · Recover Danica’s Crystal of Scrying and return alive · One action on entry · Keep remaining HP and recovered treasure' : visit ? 'Malentor’s Tower · Recover the Hammer of Thunder and return alive · One action on entry · Keep remaining HP and recovered treasure' : healthMode ? 'Health-only campaign opening · apply HP once, save a checkpoint, or discard · no rewards or death changes'
          : 'Original geometry and animated art · Review JSON is separate from campaign saves · No campaign or tactical combat commands'}
      </footer>
    </main>
  );
}
