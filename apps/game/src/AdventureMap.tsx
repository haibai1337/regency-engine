import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { divination15 } from '../../../packages/core/adventure-divination15';
import type { PartyCommand } from '../../../packages/core/adventure-party-command';
import { adventureEdge15, bloodSense15, hasBlood15 } from '../../../packages/core/blood-abilities15';
import { harbourBarrier, harbourGuide, stationIds, stations, visibleStation } from '../../../packages/core/seaward';
import { below, bridgeTag, deep, quay } from '../../../packages/core/seaward-world';
import { sectorAt } from '../../../packages/core/adventure-exploration';
import type { AdventureWorld } from '../../../packages/core/adventure-exploration';
import type { AdventureView } from '../../../packages/rendering/adventure-view';

type Metrics = ReturnType<AdventureView['metrics']>;
type Props = {
  world: AdventureWorld;
  view: AdventureView;
  state: NonNullable<Metrics['state']>;
  guards?: NonNullable<Metrics['dungeon']>['guards'];
  party: Metrics['party'];
  paused: boolean;
  disabled: boolean;
  title: string;
};

// North stays up. The visited sectors come from the same steps on a live run
// and on replay. Detection highlights objects without revealing unvisited geometry.
function draw(
  canvas: HTMLCanvasElement,
  { world, state, party, guards }: Props,
  large: boolean,
  zoom: number,
) {
  const { clientWidth: width, clientHeight: height } = canvas;
  if (!width || !height) return;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
  if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio);
  const c = canvas.getContext('2d')!;
  c.resetTransform();
  c.clearRect(0, 0, canvas.width, canvas.height);
  const { wad } = world,
    hero = state.position;
  const member=party?.members[party.active];
  const {visited,sameLevel,pins,revealed}=divination15(world,state,party,guards);
  const secrets=revealed||member?.effects.some(e=>e.name==='detect secrets')||hasBlood15(member?.sheet.values.bloodline,215);
  if (state.seaward && party) {
    for (const m of party.members) {
      if (m.hp && sameLevel(m.position.sector)) visited.add(m.position.sector);
    }
  }
  const rooms = (world.regions ?? []).filter((r) => visited.has(r.sector));
  let west = hero.x - 400,
    east = hero.x + 400,
    south = hero.y - 320,
    north = hero.y + 320;
  if (large)
    for (const room of rooms)
      for (const ring of room.rings)
        for (const point of ring) {
          west = Math.min(west, point.x);
          east = Math.max(east, point.x);
          south = Math.min(south, point.y);
          north = Math.max(north, point.y);
        }
  if(large)for(const p of pins){
    west=Math.min(west,p.x);east=Math.max(east,p.x);
    south=Math.min(south,p.y);north=Math.max(north,p.y);
  }
  const scale =
    2 ** (zoom / 2) * Math.min((width - 36) / (east - west), (height - 36) / (north - south));
  // Fit the explored area on opening. Keep the leader in view as we zoom.
  const pad = 26;
  const x = Math.max(pad, Math.min(width - pad, width / 2 + (hero.x - (west + east) / 2) * scale));
  const y = Math.max(
    pad,
    Math.min(height - pad, height / 2 - (hero.y - (north + south) / 2) * scale),
  );
  c.scale(ratio, ratio);
  c.save();
  c.translate(x, y);
  c.scale(scale, -scale);
  c.translate(-hero.x, -hero.y);
  c.fillStyle = '#665738';
  for (const room of rooms) {
    if (state.seaward && wad.sectors[room.sector]!.tag === bridgeTag && state.seaward.arm !== 1) continue;
    c.beginPath();
    for (const ring of room.rings) {
      for (const [i, p] of ring.entries())
        if (i === 0) c.moveTo(p.x, p.y);
        else c.lineTo(p.x, p.y);
      c.closePath();
    }
    c.fill('evenodd');
  }
  for (const line of wad.lines) {
    const a = wad.sides[line.front]!.sector,
      b = wad.sides[line.back]?.sector;
    if (!visited.has(a) && (b === undefined || !visited.has(b))) continue;
    // Retail SECRET_BIT and NOT_ON_MAP_BIT. Reveal a hidden edge only
    // after seeing both rooms, without exposing other map layers.
    const both = b !== undefined && visited.has(a) && visited.has(b);
    const edge=adventureEdge15(line.flags,both,secrets);
    if (edge==='hidden') continue;
    const wall = b === undefined || !!(line.flags & 1) || !!(state.seaward && harbourBarrier(world,state.seaward,line));
    const door = state.tower?.doors[a] ?? (b === undefined ? undefined : state.tower?.doors[b]);
    const secret = edge==='revealed'||edge==='wall';
    if (
      !wall &&
      !secret &&
      !door &&
      b !== undefined &&
      wad.sectors[a]!.floor === wad.sectors[b]!.floor
    )
      continue;
    const start = wad.vertices[line.start]!,
      end = wad.vertices[line.end]!;
    c.strokeStyle = secret ? secrets?'#70f9ce':'#ebd7a1' : door ? '#e5904b' : wall ? '#ebd7a1' : '#a59776';
    c.lineWidth = (secret || wall ? 1.7 : door ? 2.5 : 0.8) / scale;
    c.beginPath();
    c.moveTo(start.x, start.y);
    c.lineTo(end.x, end.y);
    c.stroke();
  }
  for(const p of pins){
    const r=(large?4:2.5)/scale;
    c.fillStyle={enemy:'#ff6251',magic:'#ca99ff',treasure:'#ffce55',trap:'#ff9045',objective:'#fff484'}[p.kind];
    if(p.kind==='trap'){
      c.beginPath();c.moveTo(p.x,p.y+r*1.6);c.lineTo(p.x-r*1.5,p.y-r);c.lineTo(p.x+r*1.5,p.y-r);c.closePath();c.fill();
    }else{
      c.beginPath();c.arc(p.x,p.y,r,0,Math.PI*2);c.fill();
      if(p.kind==='objective'){
        c.strokeStyle='#fff4a8';c.lineWidth=2/scale;
        c.beginPath();c.arc(p.x,p.y,2.4*r,0,Math.PI*2);c.stroke();
      }
    }
  }
  if(state.seaward){
    const h=state.seaward;
    if(h.log.some(n=>n.id==='crane'||n.id==='span')){
      c.save();
      c.translate((below(hero.x)?deep:0)+12*quay,5*quay);
      c.rotate(h.arm===0?Math.PI/2:h.arm===2?-Math.PI/4:0);
      c.fillStyle='#78d5ed99';
      const length=(h.arm===2?5.5:3)*quay;
      c.fillRect(-length/2,-quay*.42,length,quay*.84);
      c.restore();
    }
    const active=harbourGuide(h,hero).focus;
    for(const id of stationIds){
      const p=stations[id];
      if(!visibleStation(h,id)||!visited.has(sectorAt(world,p)??-1))continue;
      c.fillStyle=h.log.some(n=>n.id===id)?'#d6ad70':'#fff4c6';
      const r=(large?4:2.5)/scale;
      c.fillRect(p.x-r,p.y-r,2*r,2*r);
      if(active.includes(id)){
        c.strokeStyle='#ffdd66'; c.lineWidth=2/scale;
        c.beginPath();c.arc(p.x,p.y,r*2.7,0,Math.PI*2);c.stroke();
      }
    }
  }
  c.restore();
  c.fillStyle = '#f6d990';
  c.font = 'bold 14px Georgia';
  c.textAlign = 'center';
  c.fillText('N', width - 18, 22);
  c.translate(x, y);
  for (const [i, m] of party?.members.entries() ?? []) {
    if (i === party?.active || !m.hp || !sameLevel(m.position.sector)) continue;
    c.fillStyle = '#81e6e2';
    c.beginPath();
    c.arc((m.position.x - hero.x) * scale, (hero.y - m.position.y) * scale, 4, 0, Math.PI * 2);
    c.fill();
  }
  c.rotate((-hero.yaw * Math.PI) / 1800);
  c.beginPath();
  c.moveTo(11, 0);
  c.lineTo(-8, -7);
  c.lineTo(-4, 0);
  c.lineTo(-8, 7);
  c.closePath();
  c.strokeStyle = '#251409';
  c.lineWidth = 3;
  c.stroke();
  c.fillStyle = '#ffdc55';
  c.fill();
  return (px:number,py:number)=>({x:hero.x+(px-x)/scale,y:hero.y-(py-y)/scale});
}

export function AdventureMap(props: Props) {
  const { view, paused, disabled, title, party } = props;
  const [mode, setMode] = useState<'off' | 'small' | 'large'>('off');
  const [travel,setTravel]=useState<Extract<PartyCommand,{kind:'cast'|'activate'}>|'blood'>(), [error,setError]=useState('');
  const unproject=useRef<ReturnType<typeof draw>>(undefined);
  const member=party?.members[party.active], line=member?.sheet.values.bloodline;
  const travelLeft=1-(member?.bloodSpent?.[226]??0);
  const [smallZoom, setSmall] = useState(0),
    [largeZoom, setLarge] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null),
    panel = useRef<HTMLDialogElement>(null);
  const button = useRef<HTMLButtonElement>(null),
    resume = useRef(false);
  const large = mode === 'large',
    zoom = large ? largeZoom : smallZoom;
  function cycle() {
    if (disabled) return;
    setTravel(undefined); setError('');
    if (mode === 'off') {
      setMode('small');
      if (!paused)
        scene
          ?.querySelector<HTMLCanvasElement>('.bf-canvas canvas')
          ?.focus({ preventScroll: true });
    } else if (mode === 'small') {
      resume.current = !paused;
      view.setPaused(true);
      setLarge(0);
      setMode('large');
    } else {
      panel.current?.close();
      setMode('off');
      if (resume.current) view.setPaused(false);
    }
  }
  useEffect(()=>{
    view.chooseDestination=command=>{
      if(disabled||large)return;
      resume.current=!paused;
      view.setPaused(true);
      setTravel(command);setError('');setLarge(0);setMode('large');
    };
    return ()=>{view.chooseDestination=undefined;};
  },[disabled,large,paused,view]);
  function change(amount: number) {
    (large ? setLarge : setSmall)((z) => Math.max(-5, Math.min(7, z + amount)));
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (disabled || e.ctrlKey || e.altKey || e.metaKey || e.target instanceof HTMLInputElement)
        return;
      if (e.key.toLowerCase() === 'm') {
        if (!e.repeat) cycle();
      } else if (mode !== 'off' && ['+', '=', '-'].includes(e.key)) change(e.key === '-' ? -1 : 1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    }
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });
  useLayoutEffect(() => {
    if (large) panel.current?.showModal();
  }, [large]);
  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const paint = () => { unproject.current=draw(el,props,large,zoom); };
    paint();
    window.addEventListener('resize', paint);
    return () => window.removeEventListener('resize', paint);
  });
  const scene = button.current?.closest('.bf-scene');
  const surface = (
    <canvas className="adv-map-surface" ref={canvas} aria-label="Explored area" data-zoom={zoom}
      style={{cursor:travel?'crosshair':undefined}}
      onClick={e=>{
        if (!large || !travel || !unproject.current || disabled) return;
        const to=unproject.current(e.nativeEvent.offsetX,e.nativeEvent.offsetY);
        const result=view.command(travel==='blood'?{kind:'travel',to}:{...travel,to});
        if (!result.ok) setError(result.reason);
        else cycle();
      }} />
  );
  return (
    <>
      <button ref={button} disabled={disabled} onClick={cycle} aria-pressed={mode !== 'off'}>
        Map (M)
      </button>
      {mode === 'small' &&
        scene &&
        createPortal(<div className="adv-minimap">{surface}</div>, scene)}
      {large && (
        <dialog
          ref={panel}
          className="adv-fullmap"
          aria-label="Adventure map"
          onCancel={(e) => {
            e.preventDefault();
            cycle();
          }}
        >
          <header>
            <strong>{title}</strong>
            <span role="status">{error || (travel?(travel==='blood'?'Travel':travel.kind==='cast'?'Teleport':'Gem of Shifting')+' · Click clear ground on this level.':'Exploration paused')}</span>
            {(!travel||travel==='blood') && hasBlood15(line,226) && <button aria-pressed={!!travel}
              disabled={disabled || !travelLeft || !member?.hp || member.next>props.state.tick}
              onClick={()=>{setTravel(travel?undefined:'blood');setError('')}}>
              {travel?'Cancel Travel':'Travel · '+travelLeft+'/1'}
            </button>}
          </header>
          {surface}
          <footer>
            <span>
              Gold arrow · You{' '}
              {party && party.members.length > 1 ? ' · Blue dots for companions' : ''}
              {(member?.effects.some(e=>['detect enemies','sense evil','detect evil','infravision'].includes(e.name))||
                line && bloodSense15(line)==='Brenna')&&' · Red enemies'}
              {party?.members[party.active]?.effects.some(e=>e.name==='detect magic')&&' · Violet magic'}
              {(member?.effects.some(e=>e.name==='detect secrets')||hasBlood15(line,215))&&' · Green secrets'}
              {party?.located!==undefined&&' · Ring marks objective on its level'}
              {member?.effects.some(e=>e.name==='find traps')&&' · Orange traps'}
              {member?.effects.some(e=>e.name==='find treasure')&&' · Gold treasure'}
              {props.state.seaward && ' · Ring for current task · Ivory to inspect · Gold visited'}
            </span>
            <button aria-label="Zoom out" disabled={zoom <= -5} onClick={() => change(-1)}>
              −
            </button>
            <button aria-label="Zoom in" disabled={zoom >= 7} onClick={() => change(1)}>
              +
            </button>
            <button onClick={cycle}>Close map (M)</button>
          </footer>
        </dialog>
      )}
    </>
  );
}
