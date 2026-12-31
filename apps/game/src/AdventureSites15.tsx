import { CharacterDevelopment } from './CharacterDevelopment';
import { personalItems15 } from '../../../packages/core/personal-items15';
import { STRATEGIC_ITEMS15 } from '../../../packages/core/strategic-items15';
import { partyMembers } from '../../../packages/core/adventure-participant-state';
import { SeawardLetter, seawardReturn } from './SeawardLetters';
import { createSeawardWorld } from '../../../packages/core/seaward-world';
import { bySite, byVersion, seaward } from '../../../packages/core/adventure-expeditions';
import {HeroPortrait,equipmentName,career} from './AdventureParty';
import {PARTY_LIMIT} from '../../../packages/core/adventure-participant-state';
import {expeditionParticipant} from '../../../packages/core/adventure-participant';
import {actionOpportunitySummary15} from '../../../packages/core/court-actions15';
import { createExpeditionWorld, createPalaceWorld, createMalentorWorld } from '../../../packages/core/adventure-entrance';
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
  const raw=receipt.result as {outcome?:string;party?:{hp:number}[];hp?:number;completed?:boolean};
  const outcome=raw.outcome??(raw.completed?'success':raw.hp?'withdrawal':'defeat'),party=raw.party??[{hp:raw.hp??0}];
  const saved=byVersion(receipt.session.version);
  const [site, relic] = saved ? [saved.title,saved.quest.name] : {
    3: ['Malentor’s Tower', 'Hammer of Thunder'],
    4: ['Ruidewash Keep', 'Regalia'],
    5: ['Rose Palace', 'Danica’s Crystal of Scrying'],
  }[receipt.session.version as 3|4|5];
  const reward = receipt.reward;
  const owner = partyMembers(receipt.session.participant).find(m=>m.id===reward?.ownerId);
  const result = saved===seaward && outcome==='success' ? 'Returned to Court' : reward && owner ? `Rescued ${relic} · ${STRATEGIC_ITEMS15[reward.originalItemId]!.name} awarded to ${owner.name}`
    : outcome === 'success' ? `Completed · ${relic} recovered`
    : outcome === 'defeat' ? 'Defeated' : 'Withdrew';
  const {shares,awards}=receipt.settlement;
  const xp=shares.reduce((n,x)=>n+x.questXP+x.goldXP+x.killXP,0),gp=shares.reduce((n,x)=>n+x.gp,0);
  return [site, result, ...party.map(member => member.hp + ' HP'),...(xp||gp?[xp+' XP',gp+' gp',(awards.length+Number(!!reward))+' items']:[])].join(' · ');
}

/** The source catalogue and saved discoveries remain distinct. */
export function AdventureSites15({ state, scenario, overlays, busy, issue, onOpen, quick, solo, leaderId }: {
  quick?:string;
  solo?:boolean;
  leaderId?:string;
  state: State; scenario: Scenario; overlays: CharacterOverlays35; busy: boolean;
  issue: (command: PlayerCommand15 | AdventureRunCommand15) => Promise<boolean>; onOpen?: () => void;
}) {
  const [catalogue, setCatalogue] = useState<AdventureAdmissionCatalog>(),
    [error, setError] = useState(''), [loading, setLoading] = useState(false), [siteId, setSiteId] = useState('original-adventure-00');
  const [letter,showLetter]=useState(quick===seaward.title);
  const post=seawardReturn(state.adventureRun15);
  const crossing=post?.crossing;
  const sovereign=state.realms.find(r=>r.id===state.playerRealm)?.regentId;
  const roster=useMemo(()=>{
    const ids=[...new Set([sovereign,...(state.characters??[]).filter(c=>c.realmId===state.playerRealm&&c.role==='lieutenant').map(c=>c.regentId)])];
    return ids.flatMap(id=>{
      if(!id)return [];
      try{
        const p=expeditionParticipant(state,scenario,overlays,[id]);
        const availability=actionOpportunitySummary15(state,scenario,overlays,state.playerRealm,id);
        return [{p,eligible:availability.personalAvailable}];
      }catch{return []}
    });
  },[state,scenario,overlays,sovereign]);
  const [members,select]=useState<string[]>(()=>leaderId ? roster.filter(r=>r.eligible && r.p.id === leaderId).map(r=>r.p.id) : roster.filter(r=>r.eligible).slice(0,quick&&!solo?PARTY_LIMIT:1).map(r=>r.p.id));
  const lead=roster.find(r=>r.p.id===members[0])?.p;
  const hpPolicy: AdmissionHPPolicy = lead?.currentHP===null ? 'hd-first-admission-maximum-v1' : 'recorded-current-v1';
  const palace = siteId === 'original-adventure-05';
  const selected=bySite(siteId);
  const normalScene = selected?.scene ?? (palace ? 'nowel_kw' : 'doom_mw');
  const index=Number(siteId.slice(-2));
  const ruler = useMemo(()=>state.courtActions15?.state.adventures?.available[index]===1
    ?rulerEntranceEligibility15(state,scenario,overlays,hpPolicy,false,normalScene,members):undefined,[state,scenario,overlays,hpPolicy,index,normalScene,members]);
  const invited=!!state.seawardInvitation15 && (!quick||quick===seaward.title);
  const voyage=useMemo(()=>invited&&!crossing&&lead?rulerEntranceEligibility15(state,scenario,overlays,hpPolicy,false,seaward.scene,members):undefined,[state,scenario,overlays,hpPolicy,members,lead,invited,crossing]);
  const tutorialRuler=useMemo(()=>rulerEntranceEligibility15(state,scenario,overlays,hpPolicy,true,undefined,members),[state,scenario,overlays,hpPolicy,members]);
  const alive = useRef(false), preparing = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    let active = true; alive.current = true;
    void loadAdventureMetadata().then(c => { if (active) setCatalogue(c.catalog); }).catch(e => { if (active) setError(String(e)); });
    return () => { active = false; alive.current = false; preparing.current?.abort(); };
  }, []);

  useEffect(() => {
    const a = state.courtActions15?.state.adventures;
    if (a && catalogue) {
      const open=catalogue.sites.filter(s=>a.available[s.index]===1);
      const target=open.find(s=>s.name===quick) ?? open.find(s=>s.index===13) ?? open.find(s=>s.index===5||bySite(s.id));
      setSiteId(target?.id ?? 'original-adventure-00');
    }
  }, [catalogue, state.courtActions15?.state.adventures?.enabledSeason]);
  if (!catalogue && error) return <p role="alert">{error} Campaign entry is unavailable; nothing was spent.</p>;
  if (!catalogue) return <p role="status">Reading original Adventure locations…</p>;
  const discoveries = state.courtActions15?.state.adventures, available = discoveries?.available,
    discovered = catalogue.sites.filter(s=>available?.[s.index]===1),
    playable = discovered.filter(s=>s.index===5 || s.index===13 || bySite(s.id)),
    site = playable.find(s=>s.id===siteId);
  const partyBlock = !lead ? 'Choose an available party leader.' : undefined;
  const problem = !site || site.scene !== normalScene ? 'There is no open route here.' : partyBlock ?? entranceVisitProblem15(state, scenario, overlays, false, normalScene,members[0])
    ?? ruler?.reason;
  const run = async (fn: () => Promise<void>) => { if (loading || busy || preparing.current) return; setLoading(true); setError(''); try { await fn(); } catch (e) { if (alive.current) setError(String(e)); } finally { preparing.current=undefined; if (alive.current) setLoading(false); } };
  const report = lastExpedition15(state.adventureRun15);
  return <section className="adventure-sites" aria-label="Adventure expeditions">
    <div className="expedition-destinations">
      {invited && <section className="sea-invitation" aria-label="Sea passage to Seaward">
        <h3>{seaward.title}</h3>
        <p>By sea to Seaward · Mieres</p>
        <button onClick={()=>showLetter(true)}>{crossing?'Read Court correspondence':'Read letter from Seaward'}</button>
        {letter&&<SeawardLetter post={post} close={()=>showLetter(false)}/>}
        {!crossing&&<>
          <button disabled={busy||loading||!onOpen||!voyage?.participant} onClick={()=>void run(async()=>{
            if(!voyage?.participant)return;
            if(await issue({type:'AdventureRun15', request:{kind:'prepare-ruler',scene:seaward.scene,members,hpPolicy,
              world:JSON.parse(JSON.stringify(createSeawardWorld())),participant:voyage.participant.fingerprint}})&&alive.current)onOpen?.();
          })}>Prepare sea passage</button>
          {(partyBlock||voyage?.reason)&&<p>{partyBlock??voyage?.reason}</p>}
        </>}
      </section>}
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
      {site && quick!==seaward.title && quick!=='Ruidewash Keep' && <section aria-label="Selected site">
        <h3>{site.name}</h3>
        <p>{site.realmName} · Difficulty {site.difficulty}/4
          {site.locationCandidates[0]?.realmIndex !== site.realmIndex && ' · Site province unconfirmed'}</p>
        <p>{selected ? selected.guide : palace ? 'Recover the Stone Key and find the crystal in the east wing.' : 'Find the Hammer of Thunder in the vault below the hall.'}</p>
        {problem && <p>{problem}</p>}
        <button disabled={!!problem || !ruler?.participant || busy || loading || !onOpen} onClick={() => void run(async () => {
          const { loadAdventureArt } = await import('../../../packages/rendering/battlefield-art');
          if (!alive.current) return;
          preparing.current = new AbortController();
          const art = await loadAdventureArt(preparing.current.signal, false, selected?.pack ?? (palace ? 'NOWEL_KW' : 'DOOM_MW'));
          if (!alive.current) return;
          const world = selected ? createExpeditionWorld(art) : palace ? createPalaceWorld(art) : createMalentorWorld(art, true);
          const request: AdventureRunCommand15['request'] = { kind: 'prepare-ruler', members, scene: normalScene, world: JSON.parse(JSON.stringify(world)), participant: ruler!.participant!.fingerprint, hpPolicy };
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
          <div><strong>{p.name}</strong><small>{career(p)} · HP {p.currentHP??p.maximumHP}/{p.maximumHP}</small>
          <small>{equipmentName(p)} · AC {p.armorClass}</small>
          <small>STR {p.values.abilities.strength} · DEX {p.values.abilities.dexterity} · WIS {p.values.abilities.wisdom} · ATK {p.attack>=0?'+':''}{p.attack}</small>
          {p.values.preparedSpells.length>0&&<small>Prepared · {p.values.preparedSpells.map(sp=>sp.id+' × '+sp.count).join(', ')}</small>}</div>
          <div className="adv-choose">
            <CharacterDevelopment state={state} scenario={scenario} id={p.id} realm={state.playerRealm} overlays={overlays} busy={busy||loading}
              send={request=>issue({type:'Court15',request})}/>{!eligible?<span>Committed</span>:leading?<b>Leader</b>:<>
            <button disabled={busy||loading} onClick={choose}>Lead</button>
            {p.id!==sovereign&&<button disabled={busy||loading||i<0&&members.length>=PARTY_LIMIT} onClick={()=>select(i<0?[...members,p.id]:members.filter(id=>id!==p.id))}>{i<0?'Add':'Remove'}</button>}</>}
          </div>
        </article>;
      })}</div>
      <p><b>Entry · 1 domain action · 0 GB · 0 RP</b><br/>Each member spends a personal action. Each new expedition starts at full HP. Preparation and cancellation are free.</p>
    </section>
    {report && <p className="adventure-sites-status" role="status"><b>{report}</b></p>}
    {state.adventureRun15?.receipts.slice().reverse().flatMap(r=>r.status==='returned'?[
      <details className="rpg-rewards" key={r.session.id} onToggle={e=>{if(e.currentTarget.open)e.currentTarget.scrollIntoView({block:'nearest'})}}><summary>Expedition {r.session.id} · rewards and injuries</summary>
      {r.settlement.shares.map((a,i)=><p key={a.id}><b>{partyMembers(r.session.participant)[i]?.name}</b>
      {' · '+(a.lethal?'Fallen · ':'')+((r.result as {party?:{hp:number}[]}).party?.[i]?.hp??(r.result as {hp?:number}).hp??'—')+' HP · '+a.questXP+' quest XP · '+a.killXP+' combat XP · '+a.goldXP+' treasure XP · '+a.gp+' gp ('+a.banked+' gp to treasury)'}
      {[...r.settlement.awards,...(r.reward?[r.reward]:[])].filter(x=>x.ownerId===a.id).map(x=>' · '+personalItems15[x.originalItemId]?.name).join('')}</p>)}</details>]:[])}

    </div>
  </section>;
}
