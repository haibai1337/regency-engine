import { rulerHasItem15 } from './strategic-items15';
import type { Birthright15Campaign as State } from './schema';
import { findById } from './immutable-data';
import { taxDice, holdingDice } from './economy';
import { goldFromGBRatio, goldUnits, type GoldUnits } from './quantities';

/** HD compatibility: retain the native min/max-vs-mean change on approved deterministic income.
 * Event semantics remain replay compatible; cast effects use the verified tax streams. */
export function campaignMagicIncome15(
  s: State,
  provinceId: string,
  stream: 'province' | 'law' | 'guild' | 'temple' | 'source',
  base: GoldUnits,
  holdingLevel = 0n,
) {
  // Same result as below for these two cases, without scanning effects and provinces first.
  if (base === 0n || stream === 'source') return { amount: base, effectIds: [] as string[] };
  const effects = s.effects.filter(
    (e) =>
      e.provinceId === provinceId &&
      (e.originalEvent15 !== undefined || (e.cast15 && stream !== 'law')) &&
      (e.expiresTurn > s.turn || (e.cast15?.remainingCollections ?? 0) > 0),
  );
  const honest = stream === 'guild' && effects.some((e) => e.kind === 'honest-dealing');
  const provinceOwner = findById(s.provinces, provinceId)?.owner;
  const staff = !!provinceOwner && ['province','guild','temple'].includes(stream) && rulerHasItem15(s,provinceOwner,106);
  const blessed = staff || effects.some((e) => e.kind === 'bless-land');
  const blighted = effects.some((e) => e.kind === 'blight');
  if (!honest && !blessed && !blighted) return { amount: base, effectIds: [] as string[] };
  const province = findById(s.provinces, provinceId)!;
  const dice =
    stream === 'province'
      ? taxDice(province.level, province.tax)
      : holdingDice(province.level, Number(holdingLevel > 6n ? 6n : holdingLevel));
  const [count, sides, modifier] = dice;
  let sum = 0n,
    outcomes = 0n;
  const visit = (left: number, value: number) => {
    if (!left) {
      sum += BigInt(Math.max(0, value + modifier));
      outcomes++;
      return;
    }
    for (let face = 1; face <= sides; face++) visit(left - 1, value + face);
  };
  visit(count, 0);
  const mean = goldFromGBRatio(sum, outcomes);
  const extreme =
    BigInt(Math.max(0, (honest || !blessed ? count : count * sides) + modifier)) * 120n;
  const result = base + extreme - mean;
  return {
    amount: goldUnits(result < 0n ? 0n : result),
    effectIds: (staff ? ['original-item-106'] : []).concat(effects
      .filter((e) => ['bless-land', 'blight', 'honest-dealing'].includes(e.kind ?? ''))
      .flatMap((e) => (e.id ? [e.id] : []))),
  };
}
