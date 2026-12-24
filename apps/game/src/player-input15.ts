import { goldUnits, type MaintenancePlan15 } from '../../../packages/core';
/** Exact GB input; display fractions never pass through a floating-point balance. */
export function parseGoldInput15(text: string) {
  const match = /^(?:(\d+) )?(\d+)\/(\d+)$/.exec(text.trim());
  let numerator: bigint, denominator: bigint;
  if (match) {
    denominator = BigInt(match[3]!);
    numerator = BigInt(match[2]!) + BigInt(match[1] ?? '0') * denominator;
  } else {
    const decimal = /^(\d+)(?:\.(\d+))?$/.exec(text.trim());
    if (!decimal) throw Error('Enter nonnegative GB, for example 2, 0.5 or 1/3.');
    denominator = 10n ** BigInt(decimal[2]?.length ?? 0);
    numerator = BigInt(decimal[1]!) * denominator + BigInt(decimal[2] ?? '0');
  }
  if (!denominator || (numerator * 120n) % denominator)
    throw Error('The amount must be exactly representable in the seasonal ledger.');
  return goldUnits((numerator * 120n) / denominator);
}
export function emptyExpertPlan15(recommendation: MaintenancePlan15): MaintenancePlan15 {
  return {
    authorization: structuredClone(recommendation.authorization),
    courtLevel: 0,
    palaceLevels: recommendation.palaceLevels.map((p) => ({ id: p.id, level: 0 })),
    funding: [],
    payroll: [],
    growth: false,
    acceptDefaults: false,
  };
}
