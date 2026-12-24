import {HeroPortrait,equipmentName,career} from './AdventureParty';
import {PARTY_LIMIT} from '../../../packages/core/adventure-participant-state';
import {expeditionParticipant,checkMemberHealth} from '../../../packages/core/adventure-participant';
import {actionOpportunitySummary15} from '../../../packages/core/court-actions15';
import { createPalaceWorld, createMalentorWorld } from '../../../packages/core/adventure-entrance';
import { createDungeonWorld } from '../../../packages/core/adventure-dungeon';
import type { AdmissionHPPolicy } from '../../../packages/core/adventure-participant-state';
import { entranceVisitProblem15, rulerEntranceEligibility15, playerAuthorization15, type Birthright15Campaign as State, type Scenario, type CharacterOverlays35, type PlayerCommand15, type AdventureRunCommand15 } from '../../../packages/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { type AdventureAdmissionCatalog } from '../../../packages/core/adventure-admission';
import { loadAdventureMetadata } from './original-assets';
import './adventure-sites.css';
/** Display the same confirmed result on the map and when reopening Adventure. */
export function lastExpedition15(run: State['adventureRun15']) {
  const receipt = run?.receipts.slice().reverse().find(item => item.status === 'returned');
  if (receipt?.status !== 'returned') return;
  const { outcome, party } = receipt.result as { outcome: string; party: { hp: number }[] };
  const [site, relic] = {
    3: ['Malentor’s Tower', 'Hammer of Thunder'],
    4: ['Ruidewash Keep', 'Regalia'],
    5: ['Rose Palace', 'Danica’s Crystal of Scrying'],
  }[receipt.session.version];
  const result = outcome === 'success' ? `Completed · ${relic} recovered`
    : outcome === 'defeat' ? 'Defeated' : 'Withdrew';
  return [site, result, ...party.map(member => member.hp + ' HP')].join(' · ');
}

/** The source catalogue and saved discoveries remain distinct. */
export function AdventureSites15({ state, scenario, overlays, busy, issue, onOpen, quick, leaderId }: {
  quick?:string;
  leaderId?:string;
  state: State; scenario: Scenario; overlays: CharacterOverlays35; busy: boolean;
  issue: (command: PlayerCommand15 | AdventureRunCommand15) => Promise<boolean>; onOpen?: () => void;
}) {
  const [catalogue, setCatalogue] = useState<AdventureAdmissionCatalog>(),
    [error, setError] = useState(''), [loading, setLoading] = useState(false), [siteId, setSiteId] = useState('original-adventure-00'),
    [initializeHP, setInitializeHP] = useState(!!quick);
  const sovereign=state.realms.find(r=>r.id===state.playerRealm)?.regentId;
  const roster=useMemo(()=>{
    const ids=[...new Set([sovereign,...(state.characters??[]).filter(c=>c.realmId===state.playerRealm&&c.role==='lieutenant').map(c=>c.regentId)])];
    return ids.flatMap(id=>{
      if(!id)return [];
      try{
        const p=expeditionParticipant(state,scenario,overlays,[id]);
        const availability=actionOpportunitySummary15(state,scenario,overlays,state.playerRealm,id);
        checkMemberHealth(state,p);
        return [{p,eligible:availability.personalAvailable}];
      }catch{return []}
    });
  },[state,scenario,overlays,sovereign]);
  const [members,select]=useState<string[]>(()=>leaderId ? roster.filter(r=>r.eligible && r.p.id === leaderId).map(r=>r.p.id) : roster.filter(r=>r.eligible).slice(0,quick?PARTY_LIMIT:1).map(r=>r.p.id));
  const lead=roster.find(r=>r.p.id===members[0])?.p;
  const unknown=roster.some(r=>members.includes(r.p.id)&&r.p.currentHP===null);
  const healthProblem=unknown&&!initializeHP?'Confirm first entry HP for unrecorded participants.':undefined;
  const hpPolicy: AdmissionHPPolicy = initializeHP && lead?.currentHP===null ? 'hd-first-admission-maximum-v1' : 'recorded-current-v1';
  const palace = siteId === 'original-adventure-05';
  const normalScene = palace ? 'nowel_kw' : 'doom_mw';
  const ruler = useMemo(()=>state.courtActions15?.state.adventures?.available[palace?5:13]===1
    ?rulerEntranceEligibility15(state,scenario,overlays,hpPolicy,false,normalScene,members):undefined,[state,scenario,overlays,hpPolicy,palace,normalScene,members]);
  const tutorialRuler=useMemo(()=>rulerEntranceEligibility15(state,scenario,overlays,hpPolicy,true,undefined,members),[state,scenario,overlays,hpPolicy,members]);
  const alive = useRef(false), preparing = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    let active = true; alive.current = true;
    void loadAdventureMetadata().then(c => { if (active) setCatalogue(c.catalog); }).catch(e => { if (active) setError(String(e)); });
    return () => { active = false; alive.current = false; preparing.current?.abort(); };
  }, []);

  useEffect(() => {
    const a = state.courtActions15?.state.adventures;
    if (a && catalogue) setSiteId(a.available[13] === 1 ? 'original-adventure-13' : a.available[5] === 1 ? 'original-adventure-05' : catalogue.sites.find(s => a.available[s.index] === 1)?.id ?? 'original-adventure-00');
  }, [catalogue, state.courtActions15?.state.adventures?.enabledSeason]);
  if (!catalogue && error) return <p role="alert">{error} Campaign entry is unavailable; nothing was spent.</p>;
  if (!catalogue) return <p role="status">Reading original Adventure locations…</p>;
  const discoveries = state.courtActions15?.state.adventures, available = discoveries?.available,
    discovered = catalogue.sites.filter(s=>available?.[s.index]===1),
    playable = discovered.filter(s=>s.index===5 || s.index===13),
    site = playable.find(s=>s.id===siteId);
  const partyBlock = !lead ? 'Choose an available party leader.' : healthProblem;
  const problem = !site || site.scene !== normalScene ? 'There is no open route here.' : partyBlock ?? entranceVisitProblem15(state, scenario, overlays, false, normalScene,members[0])
    ?? ruler?.reason;
  const run = async (fn: () => Promise<void>) => { if (loading || busy || preparing.current) return; setLoading(true); setError(''); try { await fn(); } catch (e) { if (alive.current) setError(String(e)); } finally { preparing.current=undefined; if (alive.current) setLoading(false); } };
  const report = lastExpedition15(state.adventureRun15);
  return <section className="adventure-sites" aria-label="Adventure expeditions">
    <div className="expedition-destinations">
      {!quick && <section aria-label="Campaign discoveries">
        <h3>Campaign discoveries</h3>
        {!discoveries ? <>
          <p>Enable discoveries to hear the first report now. Further reports may arrive when the season changes.</p>
      <button disabled={busy || loading || !!state.adventureHealth15?.pending || !!state.adventureRun15?.pending} onClick={() => void run(async () => {
        const data = await loadAdventureMetadata();
        if (!alive.current) return;
        await issue({ type: 'Court15', request: { kind: 'adventure-enable', authorization: playerAuthorization15(state, scenario), catalog: JSON.parse(JSON.stringify(data.catalog)), proof: JSON.parse(JSON.stringify(data.proof)) } });
      })}>Enable original Adventure discoveries</button>
        </> : <>
          <p>Discovered in this campaign: {discovered.map(x=>x.name).join(', ') || 'none'}.</p>
          {!playable.length && <p>No open expedition routes yet. Check again next season or play the tutorial.</p>}
        </>}
        {playable.length>0 && <label>Destination
          <select value={siteId} disabled={loading||busy} onChange={event=>setSiteId(event.target.value)}>
            {playable.map(x=><option key={x.id} value={x.id}>{x.name} · {x.realmName}</option>)}
          </select>
        </label>}
      </section>}
      {site && quick!=='Ruidewash Keep' && <section aria-label="Selected site">
        <h3>{site.name}</h3>
        <p>{site.realmName} · Difficulty {site.difficulty}/4</p>
        <p>{palace ? 'Recover the Stone Key and find the crystal in the east wing.' : 'Find the Hammer of Thunder in the vault below the hall.'}</p>
        {problem && <p>{problem}</p>}
        <button disabled={!!problem || !ruler?.participant || busy || loading || !onOpen} onClick={() => void run(async () => {
          const { loadAdventureArt } = await import('../../../packages/rendering/battlefield-art');
          if (!alive.current) return;
          preparing.current = new AbortController();
          const art = await loadAdventureArt(preparing.current.signal, false, palace ? 'NOWEL_KW' : 'DOOM_MW');
          if (!alive.current) return;
          const world = palace ? createPalaceWorld(art) : createMalentorWorld(art, true);
          const request = { kind: 'prepare-ruler' as const, members, scene: palace ? 'nowel_kw' as const : 'doom_mw' as const, world: JSON.parse(JSON.stringify(world)), participant: ruler!.participant!.fingerprint, hpPolicy };
          if (await issue({ type: 'AdventureRun15', request }) && alive.current) onOpen?.();
        })}>Begin campaign expedition</button>
      </section>}
      {(!quick||quick==='Ruidewash Keep')&&<section className="adventure-sites-tutorial" aria-label="Ruidewash tutorial">
        <h3>Ruidewash Keep</h3>
        <p>Tutorial · Recover the Regalia of Empire. Complete once per campaign.</p>
        {(partyBlock||tutorialRuler.reason)&&<p>{partyBlock??tutorialRuler.reason}</p>}
      <button disabled={!!partyBlock || !tutorialRuler.participant || loading || busy || !onOpen} onClick={() => void run(async () => {
        const { loadAdventureArt } = await import('../../../packages/rendering/battlefield-art');
        if (!alive.current) return;
        preparing.current = new AbortController();
        const art = await loadAdventureArt(preparing.current.signal, true, 'TUTOR');
        if (!alive.current) return;
        const world = createDungeonWorld(art);
        if (await issue({type:'AdventureRun15', request:{kind:'prepare-tutorial',members,world:JSON.parse(JSON.stringify(world)),participant:tutorialRuler.participant!.fingerprint,hpPolicy}}) && alive.current) onOpen?.();
      })}>Prepare Ruidewash tutorial</button>
      </section>}
      <p>Up to four expeditions per campaign, including cancelled preparations.</p>
      {loading && <p role="status">Preparing your expedition…</p>}
      {error && <p role="alert">{error}</p>}
    </div>
    <div className="expedition-roster">
    <section className="adv-muster" aria-label="Adventure action cost">
      <h3>{quick??'Prepare your expedition'} <span>{members.length} / {PARTY_LIMIT}</span></h3>
      <p>Choose a leader and up to three companions. A lieutenant may lead without the regent.</p>
      <div className="adv-choices">{roster.map(({p,eligible})=>{
        const i=members.indexOf(p.id),leading=i===0;
        const choose=()=>select([p.id,...members.filter(id=>id!==p.id&&id!==sovereign)].slice(0,PARTY_LIMIT));
        return <article key={p.id} className={leading?'leading':i>0?'ordered':''}>
          <HeroPortrait hero={p}/>
          <div><strong>{p.name}</strong><small>{career(p)} · HP {p.currentHP??(initializeHP?p.maximumHP:'?')}/{p.maximumHP}</small>
          <small>{equipmentName(p)} · AC {p.armorClass}</small>
          <small>STR {p.values.abilities.strength} · DEX {p.values.abilities.dexterity} · WIS {p.values.abilities.wisdom} · ATK {p.attack>=0?'+':''}{p.attack}</small>
          {p.values.preparedSpells.length>0&&<small>Prepared · {p.values.preparedSpells.map(sp=>sp.id+' × '+sp.count).join(', ')}</small>}</div>
          <div className="adv-choose">{!eligible?<span>Committed</span>:leading?<b>Leader</b>:<>
            <button disabled={busy||loading} onClick={choose}>Lead</button>
            {p.id!==sovereign&&<button disabled={busy||loading||i<0&&members.length>=PARTY_LIMIT} onClick={()=>select(i<0?[...members,p.id]:members.filter(id=>id!==p.id))}>{i<0?'Add':'Remove'}</button>}</>}
          </div>
        </article>;
      })}</div>
      {unknown&&<label className="adventure-hp-policy"><input type="checkbox" checked={initializeHP} disabled={loading||busy} onChange={e=>setInitializeHP(e.target.checked)}/> Initialize unrecorded HP on first entry</label>}
      <p><b>Entry · 1 domain action · 0 GB · 0 RP</b><br/>Each member spends a personal action. Injuries persist. Preparation and cancellation are free.</p>
    </section>
    {report && <p className="adventure-sites-status" role="status"><b>{report}</b></p>}
    </div>
  </section>;
}
