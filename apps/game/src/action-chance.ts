import { createContext, useContext } from 'react';

// Local display preference only. The shared d20 check succeeds on equality and has
// no automatic success on a natural 20 against an unreachable requirement.
export const PercentageOdds = createContext(false);
export const usePercentageOdds = () => useContext(PercentageOdds);

export function actionChance(threshold: bigint | number | string, percent: boolean) {
  const raw = BigInt(threshold);
  const target = raw < 1n ? 1n : raw;
  if (percent) return (target > 20n ? 0 : Number(21n - target) * 5) + '%';
  return 'd20 ≥ ' + target;
}

export function checkResult(check: {roll: number; threshold: string}, percent: boolean) {
  return percent ? actionChance(check.threshold, true) + ' chance'
    : `d20 ${check.roll} · required ${BigInt(check.threshold) < 1n ? '1' : check.threshold}`;
}
