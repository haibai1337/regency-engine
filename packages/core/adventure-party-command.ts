import { z } from 'zod';
import { PARTY_LIMIT } from './adventure-participant-state';
const slot = z
  .number()
  .int()
  .min(0)
  .max(PARTY_LIMIT - 1);
const thing = z.number().int().min(0).max(4095);
const point = z.strictObject({
  x: z.number().finite().min(-65536).max(65536),
  y: z.number().finite().min(-65536).max(65536),
});
const order = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.enum(['follow', 'stay', 'guard', 'regroup', 'hold']) }),
  z.strictObject({ mode: z.literal('move'), to: point }),
  z.strictObject({ mode: z.literal('attack'), target: thing }),
]);
export const partyCommands = [
  z.strictObject({ kind: z.literal('control'), slot }),
  z.strictObject({
    kind: z.literal('order'),
    slots: z
      .array(slot)
      .min(1)
      .max(PARTY_LIMIT - 1),
    order,
  }),
  z.strictObject({ kind: z.literal('give'), thing, slot }),
  z.strictObject({ kind: z.literal('equip'), thing }),
  z.strictObject({
    kind: z.literal('cast'),
    caster: slot.optional(),
    spell: z.number().int().nonnegative(),
    target: thing,
  }),
  z.strictObject({ kind: z.literal('activate'), thing:z.number().int().min(0).max(8095), target: thing }),
  z.strictObject({kind:z.literal('pack'),copy:z.number().int().min(0).max(3999),operation:z.enum(['give','drop','wear']),slot:slot.optional()}),
] as const;
export type PartyCommand = z.infer<(typeof partyCommands)[number]>;
export type PartyOrder = z.infer<typeof order>;
