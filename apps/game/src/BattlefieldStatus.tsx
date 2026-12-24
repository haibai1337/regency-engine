import { COMBAT_PROFILES, type CombatUnit } from '../../../packages/core/tactical-combat';
import type { BattlefieldView } from '../../../packages/rendering/battlefield-view';
import type { CampaignLabels15 } from './campaign-battle-units15';
import { assetUrl, type OriginalAssets } from './original-assets';

type BattleInfo = NonNullable<ReturnType<BattlefieldView['combatInfo']>>;

export function battleOutcome(reason: string) {
  return reason === 'majority' ? 'Above 4:1 on the field for 50 ticks' : reason.replaceAll('-', ' ');
}

export function battleReadiness(unit: CombatUnit, tick: number) {
  if (unit.rallyAt !== undefined) return `Rally ${Math.max(0, (unit.rallyAt - tick) / 20).toFixed(1)} s`;
  if (unit.disposition !== 'field') return unit.disposition;
  if (unit.forced || unit.edge) return unit.status;
  if (unit.disabledUntil && unit.disabledUntil > tick)
    return `No attack for ${((unit.disabledUntil - tick) / 20).toFixed(1)} s`;
  if (unit.readyAt > tick) return `Wait ${((unit.readyAt - tick) / 20).toFixed(1)} s`;
  return unit.status;
}

export function StrengthBar({ unit }: { unit: CombatUnit }) {
  return (
    <span className="bf-strength" aria-hidden="true">
      <i style={{ width: `${100 * unit.strength / unit.healthy}%` }} />
    </span>
  );
}

/** Source map icons identify the two selections, including formations held off-field. */
export function BattlefieldStatus({ info, pack, campaign }: {
  info: BattleInfo;
  pack?: OriginalAssets;
  campaign?: CampaignLabels15;
}) {
  if (info.result || (!info.selected && !info.target)) return null;
  const units = [info.selected, info.target].flatMap((id) => info.units.filter((u) => u.id === id));
  if (!units.length) return null;
  return (
    <section className="bf-formation-report" aria-label="Selected unit and target">
      {units.map((unit) => {
        const label = campaign?.get(unit.id);
        const profile = COMBAT_PROFILES[unit.strategicIcon]!;
        const icon = pack?.mapIcons[unit.strategicIcon];
        const src = icon && pack && assetUrl(pack, `UI/${icon}.PCX`);
        const number = label?.slot ?? unit.id.at(-1);
        const home = unit.side === 'home';
        return (
          <article key={unit.id} className={unit.side}>
            {src && <img src={src} alt="" draggable={false} />}
            <div>
              <strong>{home ? 'Home' : 'Target'} {number} · {profile.label}</strong>
              <span>
                <b>{unit.strength}/{unit.healthy}</b> · Morale {unit.morale}
                {unit.disposition === 'field' && ` · Cell ${unit.cell + 1}`}
                {unit.edge && ` → ${unit.edge.to + 1}`}
              </span>
              <span>{battleReadiness(unit, info.tick)}{unit.charging && unit.strength * 4 >= unit.healthy * 3 && ' · Charge'}</span>
              <span>Melee {profile.melee} · Missile {profile.missile} · Defense {profile.defense}</span>
            </div>
          </article>
        );
      })}
    </section>
  );
}
