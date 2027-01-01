import { z } from 'zod';
import { CLASSES35 } from './character-rules35.ts';

const text = z.string().trim().min(1).max(160);
const integer = z.number().int().safe();
const score = integer.nonnegative();
const spell = z.strictObject({ id: text, level: score.max(9), classId: text });
export const editorItemSchema = z.strictObject({
  id: text,
  originalItemId: integer.positive().nullable(),
  instanceId:text.optional(),
  quick:score.min(1).max(6).optional(),
  name: text,
  slot: z.string().max(80).nullable(),
  charges: score.nullable(),
  armorBonus: integer,
  attackBonus: integer,
  damageBonus: integer,
  saveBonus: integer,
  casterBonus: integer,
});
/** HD campaign values. Source records and reviewed overlay fingerprints remain immutable. */
export const characterEditValuesSchema = z
  .strictObject({
    name: text,
    title: z.string().max(160),
    portrait: z
      .string()
      .regex(/^UI\/[A-Za-z0-9_]+\.PCX$/)
      .nullable(),
    race: text,
    culture: z.string().max(160),
    alignment: text,
    heightened: z.strictObject({
      key: z.enum(['strength','dexterity','constitution','intelligence','wisdom','charisma']),
      amount: integer.min(1).max(6),
    }).optional(),
    abilities: z.strictObject({
      strength: score,
      dexterity: score,
      constitution: score,
      intelligence: score,
      wisdom: score,
      charisma: score,
    }),
    classes: z
      .array(
        z.strictObject({
          classId: text.refine((c) => Object.hasOwn(CLASSES35, c), 'Unknown class'),
          level: integer.positive().max(100),
        }),
      )
      .max(32)
      .refine((cs) => cs.reduce((n, c) => n + c.level, 0) <= 200, 'At most 200 allocated levels'),
    maximumHP: score.positive().nullable(),
    currentHP: integer.nullable(),
    armorClass: integer.nullable(),
    stowedArmor: z.boolean().optional(),
    stowedWeapon: z.boolean().optional(),
    skills: z.record(text, z.number().finite().nonnegative().multipleOf(0.5)),
    feats: z.array(z.strictObject({ id: text, target: z.string().max(160).nullable() })).max(500),
    bloodline: z.strictObject({
      score,
      derivation: text,
      grade: text,
      abilities: z.array(text).max(500),
    }),
    inventory: z.array(editorItemSchema).max(1000),
    inventoryOverride: z.boolean(),
    spellbook: z.array(spell).max(1000),
    knownSpells: z.array(spell).max(1000),
    preparedSpells: z.array(spell.extend({ count: integer.positive() })).max(1000),
    realmSpells: z.array(text).max(500),
    effectiveWizardLevel: score.nullable(),
    effectiveMartialLevel: score.nullable(),
    innateCasterLevel: score.nullable(),
    sourceMagic: z.boolean().nullable(),
    templeMagic: z.boolean().nullable(),
    allowOverrides: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (new Set(v.inventory.map((i) => i.id)).size !== v.inventory.length)
      ctx.addIssue({
        code: 'custom',
        path: ['inventory'],
        message: 'Item copy IDs must be unique',
      });
    if (new Set(v.classes.map((c) => c.classId)).size !== v.classes.length)
      ctx.addIssue({ code: 'custom', path: ['classes'], message: 'Combine duplicate class rows' });
  });
export type CharacterEditValues = z.infer<typeof characterEditValuesSchema>;
export const CHARACTER_EDITOR_REVISION_LIMIT = 2000;
export const characterEditorSchema = z.strictObject({
  version: z.literal(1),
  revisions: z
    .array(
      z.strictObject({
        characterId: text,
        values: characterEditValuesSchema.nullable(),
        combatPowerDelta: z.number().finite().optional(),
      }),
    )
    .max(CHARACTER_EDITOR_REVISION_LIMIT),
});
export type CharacterEditorState = { characterEditor?: z.infer<typeof characterEditorSchema> };
export const characterEditCommandSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('ApplyCharacterEdit'),
    characterId: text,
    values: characterEditValuesSchema,
  }),
  z.strictObject({ type: z.literal('ResetCharacterEdit'), characterId: text }),
]);
export type CharacterEditCommand = z.infer<typeof characterEditCommandSchema>;
export function characterEdit(state: CharacterEditorState | undefined, id: string) {
  return (
    [...(state?.characterEditor?.revisions ?? [])].reverse().find((r) => r.characterId === id)
      ?.values ?? null
  );
}
/** Event-local views prevent later edits from changing historical quote/replay semantics. */
export function characterEditorAtRevision(state: CharacterEditorState, revision = 0) {
  if (
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    revision > (state.characterEditor?.revisions.length ?? 0)
  )
    throw Error('Invalid character editor revision');
  return state.characterEditor
    ? { version: 1 as const, revisions: state.characterEditor.revisions.slice(0, revision) }
    : undefined;
}
