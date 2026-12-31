import { campaignCharacter, stackCharacters, stackSize, type Scenario, type StoredCampaign } from '../../../packages/core';
import type { ReactNode, Ref } from 'react';
import { CharacterPortrait } from './CharacterPortrait';
import { BattleCardMiniature } from './UnitBattleCard';
import { cardRealmIndex } from './unit-battlecard-data';
import { provinceName15, realmName15 } from './sierra-navigation15';
import type { OriginalAssets } from './original-assets';
import type { MapMarch15 } from './map-march15';
import './map-stack.css';

export interface StackMenu15 {
  march: MapMarch15;
  error: string;
  onClose: () => void;
  onNext: (id: string) => void;
  onOrders?: () => void;
  onMerge?: () => void;
  destinations?: ReactNode;
}

/** Work in local pixels, also on a CSS-scaled Full HD surface. Reserve space around
 * the selected figure and each legal destination before choosing the nearest side. */
export function placeStackMenu(el: HTMLElement, map: HTMLElement, x: number, y: number,
  destinations: readonly [number, number][]) {
  const w = el.offsetWidth, h = el.offsetHeight;
  const width = map.clientWidth;
  const right = width - w - 72;
  let best = Infinity;
  let left = 10, top = 68;
  for (const edge of [x + 56, x - w - 56, 10, right]) {
    const l = Math.max(10, Math.min(right, edge));
    const bottom = map.clientHeight - h - (l < 390 ? 184 : 86);
    for (const vertical of [y - 88, 68, bottom]) {
      const t = Math.max(68, Math.min(bottom, vertical));
      const gap = (px: number, py: number) =>
        Math.max(0, l - px, px - l - w, t - py, py - t - h);
      let score = Math.abs(l + w / 2 - x) + Math.abs(t + 88 - y);
      if (gap(x, y - 25) < 48) score += 100000;
      for (const [tx, ty] of destinations) score += Math.max(0, 72 - gap(tx, ty)) * 100;
      if (score < best) { best = score; left = l; top = t; }
    }
  }
  el.style.left = Math.round(left) + 'px';
  el.style.top = Math.round(top) + 'px';
  el.classList.toggle('stack-left', left + w / 2 < width / 2);
}

/** The map and its pointer controls stay live while a stack is selected. */
export function MapStack15({
  menu, anchor, state, scenario, pack, busy, onCharacter, onUnit,
}: {
  menu: StackMenu15;
  anchor: Ref<HTMLElement>;
  state: StoredCampaign;
  scenario: Scenario;
  pack: OriginalAssets;
  busy?: boolean;
  onCharacter: (id: string) => void;
  onUnit: (id: string) => void;
}) {
  const { army, local, position, readOnly, targets, quotes } = menu.march;
  const cards = cardRealmIndex(scenario, army.realmId);
  const problems = new Set([...quotes.values()].map(q => q.problem));
  const hint = readOnly || (targets.length
    ? 'Click open ground inside a green border to march.'
    : problems.size === 1 ? [...problems][0] : 'No legal march. Point at a neighbor to see why.');
  return (
    <aside ref={anchor} className="map-stack" aria-label="Selected stack" data-stack-id={army.id}>
      <header>
        <div>
          <strong>{realmName15(scenario, army.realmId)}</strong>
          <span>{provinceName15(scenario, army.provinceId)} · {stackSize(army)} / 15</span>
        </div>
        <button aria-label="Deselect stack" title="Deselect stack (Esc)" onClick={menu.onClose}>×</button>
      </header>
      <div className="map-stack-members" key={army.id}>
        {stackCharacters(state, army).map((character) => {
          const person = character.regentId ? campaignCharacter(scenario, character.regentId, state) : undefined;
          return (
            <button key={character.id} data-deployment-id={character.id} disabled={!person}
              title="Inspect character" onClick={() => onCharacter(character.id)}
              onContextMenu={(e) => { e.preventDefault(); if (person) onCharacter(character.id); }}>
              <span aria-hidden="true"><CharacterPortrait pack={pack} character={person} state={state} /></span>
              <strong>{person?.name ?? 'Unknown character'}</strong>
              <small>{character.role}</small>
            </button>
          );
        })}
        {army.units.map((unit) => {
          const profile = scenario.units.find((p) => p.id === unit.type);
          return (
            <button key={unit.id} data-unit-id={unit.id} disabled={!profile?.pc}
              title="Inspect BattleCard" onClick={() => onUnit(unit.id)}
              onContextMenu={(e) => { e.preventDefault(); if (profile?.pc) onUnit(unit.id); }}>
              <span>{profile?.pc && <BattleCardMiniature pack={pack} profileId={profile.id}
                icon={profile.pc.icon} realmIndex={cards} />}</span>
              <strong>{profile?.name ?? 'Unknown unit'}{unit.blessed && <span title="Blessed"> *</span>}</strong>
              <small>{unit.strength}%</small>
            </button>
          );
        })}
      </div>
      <p role={menu.error ? 'alert' : 'status'}>{menu.error || hint}</p>
      {menu.destinations}
      {(local.length > 1 || menu.onOrders) && <footer>
        {local.length > 1 && <button disabled={busy} onClick={() => menu.onNext(local[(position + 1) % local.length]!.id)}
          title="Select the next stack here">Stack {position + 1}/{local.length} ›</button>}
        {menu.onMerge && <button disabled={busy} onClick={menu.onMerge}>Merge</button>}
        {menu.onOrders && <button disabled={busy} onClick={menu.onOrders}>Army orders</button>}
      </footer>}
    </aside>
  );
}
