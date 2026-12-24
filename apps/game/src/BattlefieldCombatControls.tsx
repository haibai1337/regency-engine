import type { BattlefieldView } from '../../../packages/rendering/battlefield-view';
import { battleOutcome } from './BattlefieldStatus';
import { COMBAT_PROFILES } from '../../../packages/core/tactical-combat';
import {
  combatReviewEncounter,
  mixedCombatReviewEncounter,
} from '../../../packages/world-data/tactical-review';

export function BattlefieldCombatControls({
  info,
  view,
}: {
  info: NonNullable<ReturnType<BattlefieldView['combatInfo']>>;
  view: BattlefieldView | null;
}) {
  const campaign = info.version === 3;
  const selected = info.units.find((u) => u.id === info.selected),
    target = info.units.find((u) => u.id === info.target);
  return (
    <section className="bf-orders bf-combat-orders">
      <h2>
        {campaign
          ? 'Campaign battle'
          : info.version === 2
            ? 'Mixed-unit skirmish'
            : 'Archer skirmish'}
      </h2>
      {!campaign && (
        <button
          onClick={() =>
            void view?.enterCombat(
              info.version === 1 ? mixedCombatReviewEncounter() : combatReviewEncounter(),
            )
          }
        >
          {info.version === 1 ? 'Start mixed-unit skirmish' : 'Start archer v1 skirmish'}
        </button>
      )}
      <p>
        Blue is your side; red is the opponent. Select a friendly unit and a target below or on the
        field.
      </p>
      <div className="bf-combat-roster">
        {info.units.map((u) => (
          <button
            key={u.id}
            aria-label={`Select ${u.id}`}
            aria-pressed={u.id === info.selected || u.id === info.target}
            className={u.side === 'away' ? 'enemy' : ''}
            onClick={() => view?.selectCombat(u.id)}
          >
            {u.side === 'home' ? 'Home' : 'Away'}{' '}
            {campaign ? info.units.filter((v) => v.side === u.side).indexOf(u) + 1 : u.id.at(-1)}{' '}
            <b>{u.strength}/{u.healthy}</b>
            {info.version !== 1 && <small>{COMBAT_PROFILES[u.strategicIcon]!.label}</small>}
            <small>{u.disposition !== 'field' ? u.disposition : u.status}</small>
          </button>
        ))}
      </div>
      <p className="bf-combat-target">
        {selected ? `Home ${campaign ? info.units.filter(u=>u.side==='home').indexOf(selected)+1 : selected.id.at(-1)}` : 'No friendly selected'} →{' '}
        {target ? `Away ${campaign ? info.units.filter(u=>u.side==='away').indexOf(target)+1 : target.id.at(-1)}` : 'No target'}
      </p>
      <div className="bf-combat-actions">
        <button onClick={() => view?.combatOrder('engage')}>Engage</button>
        <button onClick={() => view?.combatOrder('shoot')}>Shoot</button>
        {!campaign && <button onClick={() => view?.combatOrder('cast')}>Magic Missile</button>}
        <button onClick={() => view?.combatOrder('stop')}>Stop order</button>
        {info.version !== 1 && (
          <button onClick={() => view?.combatOrder('withdraw')}>To reserves</button>
        )}
      </div>
      <small>
        {selected?.caster
          ? `Rogr Aglondier · ${selected.caster.charges} prepared charge`
          : 'No prepared spell on this unit'}{' '}
        · Range: one adjacent cell.{' '}
        {selected && selected.readyAt > info.tick
          ? `Ready in ${((selected.readyAt - info.tick) / 20).toFixed(1)} s.`
          : ''}
      </small>
      {info.version !== 1 && (
        <small>
          {selected?.strategicIcon === 9
            ? 'Engage starts a charge at 12/15 strength or higher. '
            : ''}
          {selected?.charging && selected.strength * 4 >= selected.healthy * 3
            ? 'Charge active. '
            : ''}
          Select a reserve, then a free back-row cell to deploy. Moving or engaged ranged targets
          are unsupported.
        </small>
      )}
      <div className="bf-order-feedback" role="status">
        {info.message}
      </div>
      <details className="bf-combat-destinations">
        <summary>
          {selected?.disposition === 'reserve' ? 'Deploy to a cell' : 'Move to a cell'}
        </summary>
        <div className="bf-cell-grid" aria-label="Combat destinations">
          {[10, 11, 12, 13, 14, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4].map((cell) => (
            <button
              key={cell}
              aria-label={`${selected?.disposition === 'reserve' ? 'Deploy' : 'Move'} to cell ${cell + 1}`}
              onClick={(e) => view?.combatMove(cell, e.shiftKey)}
            >
              {cell + 1}
            </button>
          ))}
        </div>
      </details>
      <p className="bf-camera-hint">
        Right-click moves · Shift queues · middle-drag pans · right-drag rotates · wheel zooms · F
        focuses.
      </p>
      {!campaign && (
        <label className="bf-combat-ai">
          <input
            type="checkbox"
            checked={info.ai}
            disabled={info.phase === 'ended'}
            onChange={(e) => view?.setCombatAi(e.target.checked)}
          />{' '}
          Opponent AI
        </label>
      )}
      <small>
        Tick {info.tick} · 20 Hz · {info.phase}. Strength is a unit value; figures are cosmetic.
      </small>
      {info.result && (
        <div className="bf-combat-result" role="status">
          <h3>{campaign ? 'Battle result ready' : 'Review encounter ended'}</h3>
          <p>
            {info.result.winner ? `${info.result.winner} holds the field` : 'No field winner'} ·{' '}
            {battleOutcome(info.result.reason)}
          </p>
          <p>
            {info.result.units.reduce((n, u) => n + u.losses, 0)} strength lost. Reserve survivors
            are retained.{' '}
            {campaign
              ? 'Review the campaign consequences before committing.'
              : 'Export JSON includes the replay and result; no campaign result is applied.'}
          </p>
        </div>
      )}
      <details className="bf-combat-events">
        <summary>Combat events ({info.events.length} recent)</summary>
        <ol>
          {info.events.map((e, i) => (
            <li key={`${e.tick}:${i}`}>
              [{e.tick}] {e.actor.replace('combat-', '')} {e.detail}
              {e.damage !== undefined ? ` · ${e.damage} damage` : ''}
            </li>
          ))}
        </ol>
      </details>
      {!campaign && <button onClick={() => view?.resetCombat()}>New skirmish</button>}
    </section>
  );
}
