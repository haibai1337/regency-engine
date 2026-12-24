import { useEffect, useRef, useState } from 'react';
import {
  strategicArmy,
  stackCharacters,
  stackSize,
  type Scenario,
  type StoredCampaign,
} from '../../../packages/core';
import { Modal } from './Modal';
import { BattleCardMiniature, UnitBattleCard } from './UnitBattleCard';
import { cardRealmIndex, inspectionStack } from './unit-battlecard-data';
import type { OriginalAssets } from './original-assets';

/** Reuses the existing army/unit IDs; selecting a roster row is presentation only. */
export function ArmyUnitInspection({
  state,
  scenario,
  armyId,
  unitId,
  pack,
  presentation,
  onClose,
  onCharacter,
}: {
  state: StoredCampaign;
  scenario: Scenario;
  armyId: string;
  unitId?: string;
  pack: OriginalAssets;
  presentation: 'original' | 'relief';
  onClose: () => void;
  onCharacter: (id: string) => void;
}) {
  const stack = inspectionStack(state, armyId);
  const army = strategicArmy(state, armyId),
    characters = army ? stackCharacters(state, army) : [];
  const [selected, setSelected] = useState<string | null>(() =>
    unitId ?? (stack.length === 1 && !characters.length ? stack[0]!.unit.id : null),
  );
  const last = useRef<string | null>(null),
    root = useRef<HTMLDivElement>(null);
  const row = stack.find((r) => r.unit.id === selected),
    profile = scenario.units.find((p) => p.id === row?.unit.type);
  useEffect(() => {
    if (!selected && last.current)
      root.current
        ?.querySelector<HTMLElement>(`[data-unit-id="${CSS.escape(last.current)}"]`)
        ?.focus();
  }, [selected]);
  if (row && profile?.pc)
    return (
      <UnitBattleCard
        key={row.unit.id}
        profile={profile}
        pack={pack}
        presentation={presentation}
        realmIndex={cardRealmIndex(scenario, row.realmId)}
        unit={row.unit}
        onClose={() => (!unitId && army && stackSize(army) > 1 ? setSelected(null) : onClose())}
      />
    );
  const realm = scenario.realms.find((r) => r.id === army?.realmId)?.name ?? 'Army';
  const province = scenario.provinces.find((p) => p.id === army?.provinceId)?.name ?? '';
  return (
    <Modal title={`${realm} · ${province} — Army stack`} onClose={onClose}>
      <div ref={root} className="army-inspection-roster" data-testid="army-inspection-roster">
        <p>Select a unit to inspect its BattleCard.</p>
        {characters.map((c) => (
          <button
            key={c.id}
            data-character-id={c.id}
            onClick={() => onCharacter(c.id)}
            onContextMenu={(e) => {
              e.preventDefault();
              onCharacter(c.id);
            }}
          >
            {scenario.regents?.find((r) => r.id === c.regentId)?.name ?? 'Character'} ·{' '}
            {c.role ?? 'Character'} · Character Status
          </button>
        ))}
        {stack.map((r, i) => {
          const p = scenario.units.find((p) => p.id === r.unit.type);
          return (
            <button
              key={r.unit.id}
              type="button"
              data-unit-id={r.unit.id}
              disabled={!p?.pc}
              onClick={() => {
                last.current = r.unit.id;
                setSelected(r.unit.id);
              }}
              onContextMenu={(e) => {
                if (p?.pc) {
                  e.preventDefault();
                  last.current = r.unit.id;
                  setSelected(r.unit.id);
                }
              }}
            >
              {presentation === 'relief' && p?.pc && (
                <BattleCardMiniature pack={pack} profileId={p.id} icon={p.pc.icon}
                  realmIndex={cardRealmIndex(scenario, r.realmId)} />
              )}
              {i + 1}. {p?.name ?? 'Unknown profile'} · {r.unit.strength}%
              {r.unit.blessed ? ' · Blessed' : ''}
            </button>
          );
        })}
        {!stack.length && !characters.length && (
          <p>This army is no longer available for inspection.</p>
        )}
        <button onClick={onClose}>Return to map</button>
      </div>
    </Modal>
  );
}
