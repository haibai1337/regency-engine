import { createContext, useContext } from 'react';

// Local display preference only. The shared d20 check succeeds on equality and has
// no automatic success on a natural 20 against an unreachable requirement.
export const PercentageOdds = createContext(false);
export const usePercentageOdds = () => useContext(PercentageOdds);

export function actionPercent(threshold: bigint | number | string) {
  const raw = BigInt(threshold);
  return raw < 1n ? 100 : raw > 20n ? 0 : Number(21n - raw) * 5;
}

export function actionChance(threshold: bigint | number | string, percent: boolean) {
  if (percent) return actionPercent(threshold) + '%';
  const raw = BigInt(threshold);
  return 'd20 ≥ ' + (raw < 1n ? 1n : raw);
}

export function checkResult(check: {roll: number; threshold: string}, percent: boolean) {
  return percent ? actionChance(check.threshold, true) + ' chance'
    : `d20 ${check.roll} · required ${BigInt(check.threshold) < 1n ? '1' : check.threshold}`;
}
