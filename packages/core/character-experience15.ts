/** CD RULES sections 177/145 amounts, qualified ACTNMENU callers. */
import type { Birthright15Campaign as State, Scenario } from './schema';
import { character35, type CharacterOverlays35 } from './character-sheets';
import type { CourtProjection15 } from './court-actions-state15';
import { characterDeceased15 } from './character-lifecycle15';
import { campaignCharacter } from './regents';
import { progressProjection15 } from './lieutenants15';

type Order = CourtProjection15['orders'][number];
const category = (type: string) =>
  ['fighter', 'paladin', 'ranger'].includes(type)
    ? 0
    : type === 'priest'
      ? 1
      : ['thief', 'bard'].includes(type)
        ? 2
        : type === 'wizard'
          ? 3
          : -1;
export const experienceThreshold35 = (level: number) => 500 * level * (level - 1);
export function characterExperience15(
  s: Pick<State, 'courtActions15' | 'characterEditor'>,
  b: CharacterOverlays35,
  characterId: string,
) {
  const sheet = character35(b.characters!, characterId, s);
  const native = sheet.inventory.avaClasses.filter((c) => c.classCode >= 0 && c.level > 0);
  const originalXP =
    native.length && native.every((c) => c.experience !== null && c.experience >= 0)
      ? native.reduce((n, c) => n + c.experience!, 0)
      : null;
  const earnedXP =
    s.courtActions15?.state.characterProgress?.awards
      .filter((a) => a.characterId === characterId)
      .reduce((n, a) => n + a.amount, 0) ?? 0;
  const reviewedLevel =
    sheet.reconstruction?.levels.length ??
    sheet.exceptionalProfile?.monsterSheet?.racialHD.length ??
    null;
  // Advancing changes the effective sheet. It must never raise the opening XP floor.
  const opening = character35(b.characters!, characterId).reconstruction?.levels.length;
  const progressionXP =
    opening && reviewedLevel && !sheet.exceptionalProfile
      ? experienceThreshold35(opening) + earnedXP
      : null;
  let eligibleLevel = reviewedLevel;
  if (progressionXP !== null && eligibleLevel)
    while (eligibleLevel < 20 && progressionXP >= experienceThreshold35(eligibleLevel + 1))
      eligibleLevel++;
  return {
    originalXP,
    earnedXP,
    totalXP: originalXP === null ? null : originalXP + earnedXP,
    reviewedLevel: opening ?? reviewedLevel,
    effectiveLevel: reviewedLevel,
    nextThreshold: progressionXP !== null && reviewedLevel && reviewedLevel < 20 ? experienceThreshold35(reviewedLevel + 1) : null,
    progressionXP,
    eligibleLevel,
    pendingLevels: eligibleLevel && reviewedLevel ? Math.max(0, eligibleLevel - reviewedLevel) : 0,
    requiresExceptionalReview: !!sheet.exceptionalProfile,
  };
}
function reward(
  s: State,
  sc: Scenario,
  o: Order,
  index: number,
): { category: string; amount: number } | null {
  const order = o.order,
    t = o.quote.targets[index];
  const classes = (campaignCharacter(sc,o.authorization.characterId,s)?.classes ?? [])
    .map((c) => category(c.type))
    .filter((c) => c >= 0);
  if (!classes.length) return null;
  let name = '',
    values: number[] = [],
    multiplier = 1;
  const holding = (family: 'create' | 'contest' | 'rule', type: string) => {
    name = `${family}-${type}`;
    const preferred = ['law', 'temple', 'guild', 'source'].indexOf(type);
    values = [0, 1, 2, 3].map((c) => (c === preferred ? (family === 'rule' ? 1000 : 2000) : 500));
  };
  if (order.kind === 'agitate') {
    name = 'agitate';
    values = [500, 1000, 1000, 1000];
  } else if (order.kind === 'build-road') {
    name = 'build-road';
    values = [50, 50, 50, 50];
  } else if (order.kind === 'trade-route') {
    name = 'trade-route';
    values = [500, 500, 3000, 500];
  } else if (order.kind === 'forge-ley') {
    name = 'forge-ley';
    values = [500, 500, 500, 2000];
  } else if (
    order.kind === 'spy-units' ||
    order.kind === 'assassinate' ||
    order.kind === 'assassinate-character'
  ) {
    if (order.kind !== 'spy-units' && !o.results[1]?.success) return null;
    name = order.kind === 'spy-units' ? 'spy' : 'assassinate';
    values = [500, 500, 1000, 500];
  } else if (order.kind === 'create-holding') holding('create', order.holdingType);
  else if (order.kind === 'contest' || order.kind === 'restore-holding') {
    const type = s.holdings.find((h) => h.id === order.targetHoldingId)?.type;
    if (!type) return null;
    holding('contest', type);
  } else if (order.kind === 'rule-province') {
    name = 'rule-province';
    values = [1000, 1000, 1000, 1000];
    multiplier = (t?.level ?? 0) + 1;
  } else if (order.kind === 'rule-holding' || order.kind === 'realm-rule') {
    if (!t?.holdingType) return null;
    holding('rule', t.holdingType);
    multiplier = t.level + 1;
  } else if (order.kind === 'declare-war') {
    name = 'declare-war';
    values = [1000, 500, 500, 500];
  } else if (order.kind === 'investiture') {
    name = 'investiture';
    values = [5000, 5000, 5000, 5000];
  } else if (order.kind === 'diplomacy' && ['pact', 'alliance', 'vassal'].includes(order.treaty)) {
    name = `diplomacy-${order.treaty}`;
    values = Array(4).fill(
      { pact: 2000, alliance: 4000, vassal: 10000 }[order.treaty as 'pact' | 'alliance' | 'vassal'],
    );
  } else if (order.kind === 'cast-realm') {
    name = `realm-spell-${order.spellId}`;
    values = [1000, 1000, 1000, 1000];
    multiplier = sc.spells.find((sp) => sp.id === order.spellId)?.casterLevel ?? 0;
  } else return null;
  return { category: name, amount: Math.max(...classes.map((c) => values[c]!)) * multiplier };
}
/** What a reduction's award compares against: each order's status and result count before it. */
export type OrderProgress15 = ReadonlyMap<string, { status: Order['status']; results: number }>;
export function orderProgress15(s: State): OrderProgress15 {
  const progress = new Map<string, { status: Order['status']; results: number }>();
  for (const o of s.courtActions15!.state.orders)
    if (!progress.has(o.id)) progress.set(o.id, { status: o.status, results: o.results.length });
  return progress;
}
export function awardResolvedExperience15(
  s: State,
  sc: Scenario,
  b: CharacterOverlays35,
  before: OrderProgress15,
) {
  for (const o of s.courtActions15!.state.orders) {
    const prior = before.get(o.id);
    if (
      !prior ||
      prior.status === 'completed' ||
      characterDeceased15(s, o.authorization.characterId)
    )
      continue;
    const count = o.results.length || (o.status === 'completed' ? 1 : 0);
    const multiple = ['agitate', 'realm-rule'].includes(o.order.kind);
    for (let i = multiple ? prior.results : 0; i < count; i++) {
      if (!multiple && (i > 0 || o.status !== 'completed')) continue;
      if (o.results.length && !o.results[i]?.success) continue;
      const q = reward(s, sc, o, i);
      if (!q?.amount) continue;
      recordCharacterExperience15(s, b, {
        orderId: o.id,
        targetIndex: i,
        realmId: o.authorization.realmId,
        characterId: o.authorization.characterId,
        season: s.turn,
        round: s.domainTurn!.round,
        ...q,
      });
    }
  }
}

/** Both domain and tactical awards feed the existing pending-level review. */
export function recordCharacterExperience15(
  s: State,
  b: CharacterOverlays35,
  award: ReturnType<typeof progressProjection15>['awards'][number],
) {
  const p = progressProjection15(s);
  if (p.awards.some((a) => a.orderId === award.orderId && a.targetIndex === award.targetIndex))
    throw Error('Duplicate domain XP award');
  p.awards.push(award);
  refreshAdvancement15(s, b, award.characterId);
}
export function refreshAdvancement15(s: State, b: CharacterOverlays35, characterId: string) {
  const p = progressProjection15(s);
  const progress = characterExperience15(s, b, characterId);
  p.pending = p.pending.filter((pending) => pending.characterId !== characterId);
  if (progress.pendingLevels)
    p.pending.push({
      characterId,
      reviewedLevel: progress.reviewedLevel!,
      eligibleLevel: progress.eligibleLevel!,
      earnedXP: progress.earnedXP,
    });
}
