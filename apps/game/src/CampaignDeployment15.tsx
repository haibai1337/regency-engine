import { useEffect, useRef, useState } from 'react';
import { tacticalMagicProfile } from '../../../packages/core/tactical-magic';
import { COMBAT_PROFILES } from '../../../packages/core/tactical-combat';
import { tacticalLayout } from '../../../packages/core/tactical-terrain';
import { terrainLabel } from './BattlefieldTerrainOrders';
import type { CampaignField15, CampaignLabels15 } from './campaign-battle-units15';

/** Work on the local deployment only. The campaign validates every change
 * against the original offer when the replay is saved or committed. */
export function CampaignDeployment15({
  original,
  current,
  labels,
  close,
  apply,
}: {
  original: CampaignField15;
  current: CampaignField15;
  labels: CampaignLabels15;
  close: () => void;
  apply: (next: CampaignField15) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(current);
  const home = draft.units.filter((u) => u.side === 'home');
  const field = home.filter((u) => u.disposition === 'field');
  const back = tacticalLayout(draft.scene).cells.slice(0, 5);
  const casters =
    original.attachments?.filter(
      (a) => a.prepared.length && home.some((unit) => unit.id === a.unit),
    ) ?? [];
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  function deploy(unit: CampaignField15['units'][number], value: string) {
    const next = structuredClone(draft);
    const moving = next.units.find((u) => u.id === unit.id)!;
    if (value === 'reserve') moving.disposition = 'reserve';
    else {
      const cell = Number(value);
      const previous = next.units.find(
        (u) => u.side === 'home' && u.disposition === 'field' && u.cell === cell,
      );
      if (previous) {
        previous.cell = moving.cell;
        previous.disposition = moving.disposition;
      }
      moving.cell = cell;
      moving.disposition = 'field';
    }
    setDraft(next);
  }
  return (
    <dialog
      ref={dialog}
      className="bf-armies bf-deployment"
      aria-label="Deploy and prepare"
      onCancel={close}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (field.length) apply(draft);
        }}
      >
        <div className="bf-army-heading">
          <h2>Deploy and prepare</h2>
          <span>
            {field.length} on the field · {home.length - field.length} in reserve
          </span>
          <button type="button" onClick={() => setDraft(original)}>
            Restore defaults
          </button>
        </div>
        <p>
          Choose an open position or swap with its occupant. At least one home unit must take the
          field.
        </p>
        <div className="bf-deployment-columns">
          <section aria-label="Home deployment">
            {home.map((unit) => {
              const label = labels.get(unit.id)!;
              const officer = draft.attachments?.find((a) => a.unit === unit.id)?.character;
              return (
                <label key={unit.id}>
                  <span>
                    <b>{label.name}</b> · {unit.strength}/{COMBAT_PROFILES[unit.profile]!.healthy}
                    <small title={label.armyId}>
                      {label.source}
                      {label.blessed && ' · Blessed'}
                      {officer && ` · ${officer.name}`}
                    </small>
                  </span>
                  <select
                    aria-label={`Home ${label.slot} deployment`}
                    value={unit.disposition === 'field' ? unit.cell : 'reserve'}
                    onChange={(event) => deploy(unit, event.target.value)}
                  >
                    {back.map((tile, cell) => {
                      const occupant = field.find((u) => u.cell === cell && u.id !== unit.id);
                      return (
                        <option key={cell} value={cell} disabled={tile.blocked}>
                          Cell {cell + 1} · {terrainLabel[tile.home]}
                          {occupant && ` · swap H${labels.get(occupant.id)!.slot}`}
                        </option>
                      );
                    })}
                    <option value="reserve">Reserve</option>
                  </select>
                </label>
              );
            })}
          </section>
          <section aria-label="Battle preparation">
            <h3>Battle spells</h3>
            {!casters.length && <p>No home officers have spells available for this battle.</p>}
            {casters.map((caster) => (
              <fieldset key={caster.unit}>
                <legend>
                  {caster.character.name} · Home {labels.get(caster.unit)!.slot}
                </legend>
                {[...new Set(caster.prepared)].map((id) => {
                  const name = tacticalMagicProfile(id)?.name ?? `Spell ${id}`;
                  const available = caster.prepared.filter((spell) => spell === id).length;
                  const prepared = draft.attachments!.find((a) => a.unit === caster.unit)!.prepared;
                  return (
                    <label key={id}>
                      {name}
                      <select
                        aria-label={`${caster.character.name} preparation ${name}`}
                        value={prepared.filter((spell) => spell === id).length}
                        onChange={(event) => {
                          const next = structuredClone(draft);
                          const officer = next.attachments!.find((a) => a.unit === caster.unit)!;
                          officer.prepared = [
                            ...prepared.filter((spell) => spell !== id),
                            ...Array<number>(Number(event.target.value)).fill(id),
                          ];
                          setDraft(next);
                        }}
                      >
                        {Array.from({ length: available + 1 }, (_, n) => (
                          <option key={n} value={n}>
                            {n} of {available}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                })}
              </fieldset>
            ))}
            <p>Reserves enter through a free home cell. Officers stay with their assigned units.</p>
          </section>
        </div>
        <div className="bf-army-submit">
          <span>Deployment locks when you give an order or start the clock.</span>
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="submit" disabled={!field.length}>
            Apply deployment
          </button>
        </div>
      </form>
    </dialog>
  );
}
