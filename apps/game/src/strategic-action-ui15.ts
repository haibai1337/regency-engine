import { checkResult } from './action-chance';
/** Presentation adapters only. Shared Court quotes remain the authority for every order. */
import {
  economicHoldingGroups15,
  holdingContact15,
  observedForces15,
  previewDevelopmentOrder15,
  regencyResources15,
  goldFromGB,
  regencyPoints,
  roadEdges,
  roadCost,
  roadProblem,
  characterDeceased15,
  type Birthright15Campaign as State,
  type Scenario,
  type CharacterOverlays35,
  type RegencyAuthorization15,
  type DevelopmentOrder15,
  type CourtProjection15,
} from '../../../packages/core';
import { quoteStrategic15, freeStrategicOrder15 } from '../../../packages/core/strategic-actions15';
import type { StrategicOrder15 } from '../../../packages/core/strategic-actions-state15';
import type { RoadPreview15 } from '../../../packages/rendering/types';
import { provinceName15, realmName15, assetName15 } from './sierra-navigation15';

export const strategicKinds15 = [
  'fortify',
  'agitate',
  'build-road',
  'assassinate',
  'spy-units',
  'assassinate-character',
] as const;
export const isStrategicUI15 = (kind: string) => strategicKinds15.some((k) => k === kind);
export type AgitateInput15 = {
  provinceId: string;
  direction: 'raise' | 'lower';
  gold: string;
  rp: string;
};
export type StrategicDraft15 = {
  characterId?: string;
  targetProvince?: string;
  targetRealmId?: string;
  to: string;
  unitId: string;
  rp: string;
  agitation: AgitateInput15[];
};
export const emptyStrategicDraft15 = (): StrategicDraft15 => ({
  to: '',
  unitId: '',
  rp: '0',
  agitation: [],
});
function whole(value: string) {
  if (!/^\d+$/.test(value)) throw Error('Bids must be nonnegative whole GB / RP.');
  return BigInt(value);
}
export function strategicOrderFromInput15(
  kind: string,
  provinceId: string,
  d: StrategicDraft15,
): StrategicOrder15 {
  switch (kind) {
    case 'fortify':
      return { kind, provinceId };
    case 'build-road':
      if (!d.to) throw Error('Choose an available neighboring province.');
      return { kind, from: provinceId, to: d.to };
    case 'agitate':
      if (!d.agitation.length) throw Error('Add at least one eligible province.');
      return {
        kind,
        targets: d.agitation.map((t) => ({
          provinceId: t.provinceId,
          direction: t.direction,
          bid: regencyPoints(whole(t.rp)),
          goldBid: goldFromGB(whole(t.gold)),
        })),
      };
    case 'assassinate':
      if (!d.unitId) throw Error('Choose an eligible foreign military unit.');
      return { kind, unitId: d.unitId, bid: regencyPoints(whole(d.rp)) };
    case 'assassinate-character':
      if (!d.characterId) throw Error('Choose a currently deployed foreign character.');
      return { kind, characterId: d.characterId, bid: regencyPoints(whole(d.rp)) };
    case 'spy-units':
      if (!d.targetProvince || !d.targetRealmId) throw Error('Choose a legal foreign province.');
      return {
        kind,
        provinceId: d.targetProvince,
        targetRealmId: d.targetRealmId,
        bid: regencyPoints(whole(d.rp)),
      };
    default:
      throw Error('Choose an available strategic action.');
  }
}
export function strategicReview15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  a: RegencyAuthorization15,
  kind: string,
  provinceId: string,
  d: StrategicDraft15,
) {
  try {
    const order = strategicOrderFromInput15(kind, provinceId, d);
    const quote = previewDevelopmentOrder15(s, sc, b, a, order);
    return {
      order,
      quote,
      reason: quote.funded ? null : 'Available Treasury / Regency does not cover this order.',
    };
  } catch (e) {
    return { reason: (e as Error).message };
  }
}
function problem(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  a: RegencyAuthorization15,
  order: StrategicOrder15,
) {
  try {
    quoteStrategic15(s, sc, b, a, order);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}
export function strategicChoices15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  a: RegencyAuthorization15,
) {
  const visible = observedForces15(s, a.realmId);
  return {
    spies: s.provinces
      .filter((p) => p.owner !== a.realmId)
      .map((p) => ({
        id: p.id,
        realmId: p.owner,
        reason: problem(s, sc, b, a, {
          kind: 'spy-units',
          provinceId: p.id,
          targetRealmId: p.owner,
          bid: regencyPoints(0n),
        }),
      })),
    characters: (visible.characters ?? [])
      .filter((c) => c.realmId !== a.realmId && c.regentId && !characterDeceased15(s, c.regentId))
      .map((c) => ({
        id: c.regentId!,
        realmId: c.realmId,
        provinceId: c.provinceId,
        reason: problem(s, sc, b, a, {
          kind: 'assassinate-character',
          characterId: c.regentId!,
          bid: regencyPoints(0n),
        }),
      })),
    forts: s.provinces
      .filter((p) => p.owner === a.realmId)
      .map((p) => ({
        id: p.id,
        reason: problem(s, sc, b, a, { kind: 'fortify', provinceId: p.id }),
      })),
    agitation: s.provinces
      .filter(
        (p) =>
          p.owner === a.realmId ||
          s.holdings.some(
            (h) => h.provinceId === p.id && h.realmId === a.realmId && holdingContact15(h),
          ),
      )
      .map((p) => {
        const check = (direction: 'raise' | 'lower') =>
          problem(s, sc, b, a, {
            kind: 'agitate',
            targets: [
              { provinceId: p.id, direction, bid: regencyPoints(0n), goldBid: goldFromGB(0n) },
            ],
          });
        const groups = economicHoldingGroups15(s.holdings).filter((g) => g.provinceId === p.id);
        return {
          id: p.id,
          raise: check('raise'),
          lower: check('lower'),
          loyalty: p.loyalty,
          sovereign: p.owner === a.realmId,
          influence: Math.max(
            -1,
            ...groups
              .filter((g) => g.realmId === a.realmId && g.records.some(holdingContact15))
              .map((g) => Number(g.activeLevel)),
          ),
          law: groups
            .filter((g) => g.realmId === p.owner && g.type === 'law')
            .reduce((n, g) => n + Number(g.activeLevel), 0),
        };
      }),
    units: visible.armies
      .filter((army) => army.realmId !== a.realmId)
      .flatMap((army) =>
        army.units.map((u) => ({
          id: u.id,
          provinceId: army.provinceId,
          realmId: army.realmId,
          type: sc.units.find((t) => t.id === u.type)?.name ?? 'Unknown military unit',
          reason: problem(s, sc, b, a, {
            kind: 'assassinate',
            unitId: u.id,
            bid: regencyPoints(0n),
          }),
        })),
      ),
  };
}
export function roadChoices15(s: State, sc: Scenario, realm: string, from: string) {
  const existing = roadEdges(s, sc, from);
  return (sc.provinces.find((p) => p.id === from)?.adjacent ?? []).map((to) => ({
    id: to,
    existing: existing.includes(to),
    reason: roadProblem(s, sc, realm, from, to),
    cost: roadCost(sc, from, to),
  }));
}
export function roadPreview15(
  s: State,
  sc: Scenario,
  realm: string,
  from: string,
  to: string,
): RoadPreview15 {
  return roadChoices15(s, sc, realm, from).map((c) => ({
    from,
    to: c.id,
    status: c.existing
      ? 'existing'
      : c.reason
        ? 'unavailable'
        : c.id === to
          ? 'proposed'
          : 'available',
  }));
}
export function castleQueue15(s: State, sc: Scenario, realmId: string) {
  const cash = regencyResources15(s, realmId).goldAvailable;
  return (s.fortifications ?? [])
    .filter((f) => f.realmId === realmId && f.construction15 && f.constructionTarget !== undefined)
    .map((f) => {
      const p = s.provinces.find((p) => p.id === f.provinceId);
      const remaining = Math.max(
        0,
        ((f.constructionTarget ?? f.level) - f.level) * 8 - (f.constructionSpent ?? 0),
      );
      const status = !remaining
        ? 'Complete'
        : !p ||
            p.owner !== realmId ||
            p.occupiedBy ||
            p.contested ||
            p.militaryContested ||
            s.armies.some((a) => a.provinceId === f.provinceId && a.realmId !== realmId)
          ? 'Paused: peaceful owned control required'
          : (f.constructionTarget ?? 0) > Math.min(p.level, sc.policy?.maxFort ?? 15)
            ? 'Paused: province construction capacity reduced'
            : cash < 120n
              ? 'Paused: less than 1 GB available'
              : f.constructionPaidTurn === s.turn
                ? 'Season funded; continues after next Maintenance'
                : 'Awaiting seasonal funding after Maintenance';
      return { fort: f, remaining, status };
    });
}
export function strategicAllowance15(
  s: State,
  sc: Scenario,
  a: RegencyAuthorization15,
  kind: string,
) {
  if (kind === 'build-road')
    return 'Free order: no standard, personal or Court opportunity. Treasury pays the full road price.';
  if (kind === 'agitate' || ['assassinate', 'spy-units', 'assassinate-character'].includes(kind)) {
    const order: StrategicOrder15 =
      kind === 'agitate'
        ? { kind, targets: [] }
        : { kind: 'assassinate', unitId: '', bid: regencyPoints(0n) };
    if (freeStrategicOrder15(s, sc, a, order))
      return `${kind === 'agitate' ? 'Priest' : 'Rogue'} ruler’s first seasonal allowance available: no standard / personal opportunity; ordinary GB / RP fees still apply.`;
  }
  return 'Uses one standard and the acting character’s personal opportunity.';
}
export function strategicResult15(
  s: State,
  sc: Scenario,
  o: CourtProjection15['orders'][number],
  percent = false,
): string[] {
  if (o.status === 'released') return ['Cancelled; no attempt executed.'];
  if (o.status !== 'completed') return [];
  const order = o.order;
  if (order.kind === 'spy-units')
    return [
      o.results[0]?.success
        ? 'Spy mission succeeded. Read the saved operational dossier below.'
        : 'Spy mission failed; no protected information acquired.',
    ];
  if (order.kind === 'assassinate-character') {
    const death = s.courtActions15?.state.intelligence?.deaths.find((d) => d.id === o.id);
    return [
      o.results[1]?.success
        ? 'Character killed. Deployment and offices removed; domain assets and inventory preserved.'
        : o.results[0]?.success
          ? 'Agent found; the lethal attempt failed.'
          : 'No agent found; the character survived.',
      ...o.results.map(
        (r, i) =>
          `${i ? 'Lethal attempt' : 'Locate agent'}: ${checkResult(r, percent)}.`,
      ),
      ...(death?.successorId
        ? [
            `${death.landChoice ? "Land's Choice" : 'Lieutenant succeeds'}: ${sc.regents?.find((r) => r.id === death.successorId)?.name ?? death.successorId}.`,
          ]
        : death?.ruler
          ? ['No surviving lieutenant. The NPC realm retains its property with no active ruler.']
          : []),
    ];
  }
  if (order.kind === 'fortify' && o.quote.strategic?.kind === 'fortify')
    return [
      `Castle level ${o.quote.strategic.targetLevel} queued in ${provinceName15(sc, order.provinceId)}; ${o.quote.strategic.spentGB} of 8 GB funded by this order. See construction status below.`,
    ];
  if (order.kind === 'build-road')
    return [
      `Road built: ${provinceName15(sc, order.from)} → ${provinceName15(sc, order.to)}. Only supported return connections are included.`,
    ];
  if (order.kind === 'agitate')
    return o.results.map(
      (r, i) =>
        `${provinceName15(sc, r.provinceId)}: ${r.success ? `loyalty ${order.targets[i]?.direction === 'raise' ? 'raised' : 'lowered'} one grade` : 'loyalty unchanged'} (${checkResult(r, percent)}).`,
    );
  if (order.kind === 'assassinate') {
    const [agent, strike] = o.results;
    return [
      !agent?.success
        ? `Agent could not locate the target. Unit survives (${agent ? checkResult(agent, percent) : 'no roll'}).`
        : strike?.success
          ? `Assassination succeeded; the selected unit was removed. Army control and diplomatic grievance updated.`
          : 'Agent located the target; assassination failed. Unit survives.',
      ...o.results.map(
        (r, i) =>
          `${i === 0 ? 'Locate agent' : 'Assassination'}: ${r.success ? 'success' : 'failure'} (${checkResult(r, percent)}).`,
      ),
    ];
  }
  return [];
}
export function strategicTargetSummary15(s: State, sc: Scenario, order: DevelopmentOrder15) {
  if (order.kind === 'spy-units')
    return `Spy on Units · ${provinceName15(sc, order.provinceId)} · ${realmName15(sc, order.targetRealmId)}`;
  if (order.kind === 'assassinate-character')
    return `Assassinate · ${sc.regents?.find((c) => c.id === order.characterId)?.name ?? order.characterId}`;
  if (order.kind === 'fortify')
    return `Castle construction · ${provinceName15(sc, order.provinceId)}`;
  if (order.kind === 'build-road')
    return `${provinceName15(sc, order.from)} → ${provinceName15(sc, order.to)}`;
  if (order.kind === 'agitate')
    return order.targets
      .map(
        (t) =>
          `${provinceName15(sc, t.provinceId)}: ${t.direction} loyalty by one grade on success`,
      )
      .join('; ');
  if (order.kind === 'assassinate') {
    const army = s.armies.find((a) => a.units.some((u) => u.id === order.unitId));
    return army
      ? `${assetName15(s, sc, order.unitId)} · ${realmName15(sc, army.realmId)}`
      : 'Selected military unit (no longer deployed)';
  }
  return '';
}
