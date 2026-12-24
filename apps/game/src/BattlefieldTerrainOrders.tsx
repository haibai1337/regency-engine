import { useState } from 'react';
import { COMBAT_PROFILES, type CombatUnit } from '../../../packages/core/tactical-combat';
import {
  tacticalLayout,
  terrainCharge,
  terrainRate,
  type Terrain,
} from '../../../packages/core/tactical-terrain';
import type { BattlefieldView } from '../../../packages/rendering/battlefield-view';
import type { CampaignLabels15 } from './campaign-battle-units15';

export const terrainLabel: Record<Terrain, string> = {
  normal: 'Open',
  forest: 'Forest',
  mountain: 'Mountain',
  swamp: 'Swamp',
  river: 'River',
  'deep-water': 'Deep water',
};

export function terrainEffect(unit: CombatUnit, terrain: Terrain) {
  const icon = unit.strategicIcon;
  const speed = terrainRate(icon, terrain);
  const charge =
    COMBAT_PROFILES[icon]!.charge === 0
      ? ''
      : terrainCharge(icon, terrain)
        ? ' · charge terrain'
        : ' · terrain blocks charge';
  return `${terrainLabel[terrain]} · ${speed} map units/tick${charge}`;
}

const grid = [10, 11, 12, 13, 14, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4];
const shortLabel = { ...terrainLabel, mountain: 'Mtn', 'deep-water': 'Deep' };

/** Read the verified logical halves, independently of camera, scenery or material.
 * Occupants and reservations are live. All orders still use the combat validator. */
export function BattlefieldTerrainOrders({
  info,
  view,
  campaign,
}: {
  info: NonNullable<ReturnType<BattlefieldView['combatInfo']>>;
  view: BattlefieldView | null;
  campaign?: CampaignLabels15;
}) {
  const [hover, setHover] = useState<number>();
  const layout = tacticalLayout(info.scene);
  const selected = info.units.find((unit) => unit.id === info.selected);
  const deploy = selected?.disposition === 'reserve';
  const inspect = hover ?? (selected?.disposition === 'field' ? selected.cell : undefined);
  const cell = inspect !== undefined ? layout.cells[inspect] : undefined;
  const clear = () => {
    setHover(undefined);
    view?.previewCombatMove(undefined);
  };
  return (
    <details className="bf-terrain-orders" open>
      <summary>Terrain &amp; orders</summary>
      <div className="bf-terrain-key">
        <span>Away above</span> <span>Home below</span>
      </div>
      <div className="bf-terrain-cells" aria-label="Battlefield terrain" onMouseLeave={clear}>
        {grid.map((index) => {
          const tile = layout.cells[index]!;
          const occupants = info.units.filter(
            (unit) => unit.disposition === 'field' && unit.cell === index,
          );
          const reserved = info.units.some((unit) => unit.edge?.to === index);
          const active = occupants.some((unit) => info.selectedIds.includes(unit.id));
          const title = tile.blocked
            ? 'Blocked'
            : `Away ${terrainLabel[tile.away]} · Home ${terrainLabel[tile.home]}`;
          const preview = (append: boolean) => {
            setHover(index);
            if (selected) view?.previewCombatMove(index, append);
          };
          return (
            <button
              key={index}
              aria-label={`${deploy ? 'Deploy' : 'Move'} to cell ${index + 1}`}
              title={`Cell ${index + 1} · ${title}${reserved ? ' · reserved' : ''}`}
              data-blocked={tile.blocked}
              data-reserved={reserved}
              data-selected={active}
              data-target={occupants.some((unit) => unit.id === info.target)}
              data-deploy={deploy && index < 5 && !!view && !view.combatDeploymentProblem(index)}
              disabled={!!info.result}
              onMouseEnter={(event) => preview(event.shiftKey)}
              onFocus={() => preview(false)}
              onBlur={clear}
              onClick={(event) => view?.combatMove(index, event.shiftKey)}
            >
              <span data-terrain={tile.away}>
                {tile.blocked ? 'Closed' : shortLabel[tile.away]}
              </span>
              <b>
                <i>{index + 1}</i>
                {occupants.map((unit) => (
                  <em className={unit.side} key={unit.id}>
                    {occupants.length < 2 && (unit.side === 'home' ? 'H' : 'A')}
                    {campaign?.get(unit.id)?.slot ?? unit.id.at(-1)}
                  </em>
                ))}
                {reserved && !occupants.length && ' ↦'}
              </b>
              <span data-terrain={tile.home}>
                {tile.blocked ? 'Closed' : shortLabel[tile.home]}
              </span>
            </button>
          );
        })}
      </div>
      <div className="bf-cell-info">
        {cell && inspect !== undefined ? (
          <>
            <b>Cell {inspect + 1}</b> ·{' '}
            {cell.blocked
              ? 'Blocked'
              : selected
                ? terrainEffect(selected, cell.home)
                : `${terrainLabel[cell.away]} / ${terrainLabel[cell.home]}`}
          </>
        ) : (
          deploy ? 'Choose a highlighted back-row cell.' : 'Select a home unit, then choose a destination.'
        )}
        {hover !== undefined && info.preview && (
          <div>
            {info.preview.ok
              ? info.preview.orders
                  ?.map((order) => `H${campaign?.get(order.id)?.slot ?? order.id.at(-1)} → ${order.target + 1}`)
                  .join(' · ')
              : info.preview.reason}
          </div>
        )}
      </div>
    </details>
  );
}

/** A grid square may contain both sides. Selecting either formation must
 * never also move the active unit. The number is a separate movement control. */
export function CampaignGrid15({info,view,labels}:{
  info:NonNullable<ReturnType<BattlefieldView['combatInfo']>>;
  view:BattlefieldView | null;
  labels:CampaignLabels15;
}) {
  const layout=tacticalLayout(info.scene);
  const selected=info.units.find(unit=>unit.id===info.selected);
  const deploy=selected?.disposition==='reserve';
  const [hover,setHover]=useState<number>();
  const clear=()=>{setHover(undefined);view?.previewCombatMove(undefined)};
  return <section className="campaign-grid" aria-label="Battlefield terrain" onMouseLeave={clear}>
    <div className="campaign-grid-key">
      <strong>Command View</strong>
      <span>Blue · {deploy?'deploy':'move'}</span><span>Red · attack</span>
    </div>
    <div className="bf-terrain-cells">
      {grid.map(index=>{
        const tile=layout.cells[index]!;
        const occupants=info.units.filter(unit=>unit.disposition==='field' && unit.cell===index);
        const move=view?.combatMoveCheck(index);
        const preview=(append:boolean)=>{setHover(index);view?.previewCombatMove(index,append)};
        return <div key={index} className="campaign-square" data-blocked={tile.blocked}>
          <button type="button" className="grid-destination" aria-label={`${deploy?'Deploy':'Move'} to cell ${index+1}`}
            data-legal={!!move?.ok} aria-disabled={!move?.ok}
            title={move?.ok ? `${deploy?'Deploy':'Move'} · ${terrainLabel[tile.home]}` : move?.reason}
            onMouseEnter={e=>preview(e.shiftKey)} onFocus={()=>preview(false)} onBlur={clear}
            onClick={e=>{if(view?.combatMoveCheck(index,e.shiftKey)?.ok) view.combatMove(index,e.shiftKey)}}>
            {index+1}
          </button>
          {(['away','home'] as const).map(side=>{
            const unit=occupants.find(u=>u.side===side);
            if(!unit) return <span key={side} data-terrain={tile[side]}>{tile.blocked?'Closed':shortLabel[tile[side]]}</span>;
            const name=COMBAT_PROFILES[unit.strategicIcon]!.label;
            const attack=side==='away' ? view?.combatAttackOptions(unit.id) : undefined;
            return <button type="button" className={'grid-unit '+side} key={side}
              data-attack={!!(attack?.engage || attack?.shoot)}
              aria-label={`${side==='home'?'Select formation':'Target'} ${labels.get(unit.id)?.slot} · ${name} · cell ${index+1}`}
              aria-pressed={info.selectedIds.includes(unit.id)||unit.id===info.target}
              onMouseEnter={clear}
              title={`${name} · ${unit.strength}/${unit.healthy} · ${terrainLabel[tile[side]]} ${attack?.engage?'· Engage':''} ${attack?.shoot?'· Shoot':''}`}
              onClick={e=>view?.selectCombat(unit.id,e.shiftKey)}>
              <b>{labels.get(unit.id)?.slot}</b> {name}
            </button>;
          })}
        </div>
      })}
    </div>
    <div className="campaign-grid-tip">{hover !== undefined && info.preview
      ? info.preview.ok ? 'Route · '+info.preview.orders?.map(o=>labels.get(o.id)?.slot+' → '+(o.target+1)).join(' · ') : info.preview.reason
      : 'Select a name to command or target. Click a number to move.'}</div>
  </section>;
}
