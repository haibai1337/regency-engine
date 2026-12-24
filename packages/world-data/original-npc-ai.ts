import { z } from 'zod';
const n = z.number().int().nonnegative();
/** The installed game accepts only the tables extracted from the disc. */
export const originalNPCAISchema = z
  .object({
    format: z.literal('birthright-hd-original-npc-ai'),
    version: z.literal(1),
    evidence: import.meta.env?.MODE === 'engine'
      ? z.literal('original-cd') : z.enum(['modified-historical-source', 'original-cd']),
    commit: z.never().optional(),
    fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    sources: z
      .array(z.object({ file: z.string(), sha256: z.string().regex(/^[a-f0-9]{64}$/) }))
      .length(2),
    profileEvidence: z
      .object({
        kind: z.literal('original-cd-template'),
        sourceSha256: z.string().regex(/^[a-f0-9]{64}$/),
        blockOffset: n,
        stride: z.literal(56),
        count: z.literal(35),
        matchesHistoricalDefaults: z.literal(true),
        records: z
          .array(
            z.object({
              index: n.max(34),
              offset: n,
              currentAction: n.max(81),
              oldEnemy: n.max(34),
              rawBytes: z.array(n.max(255)).length(56),
            }),
          )
          .length(35),
      })
      .optional(),
    actions: z.array(z.object({ id: n, name: z.string().regex(/^ACTION_[A-Z0-9_]+$/) })).length(82),
    tests: z
      .array(z.object({ name: z.string().regex(/^TEST_[A-Z0-9_]+$/), bit: n.max(15) }))
      .length(16),
    modes: z
      .array(
        z.object({
          id: n,
          name: z.string().regex(/^MODE_[A-Z0-9_]+$/),
          entries: z
            .array(z.object({ cutoff: n.max(99), action: n.max(81) }))
            .min(1)
            .max(100),
        }),
      )
      .length(49),
    realms: z
      .array(
        z.object({
          index: n.max(34),
          initialMode: n.max(99),
          fickleness: n.max(100),
          modeChoices: z.array(z.object({ mode: n.max(48), weight: n.max(255) })).length(10),
          triggers: z
            .array(z.object({ tests: n.max(65535), mode: n.max(48), chance: n.max(100) }))
            .length(8),
        }),
      )
      .length(35),
  })
  .superRefine((data, ctx) => {
    if (
      (data.evidence === 'original-cd'
        ? data.commit !== undefined || data.profileEvidence !== undefined ||
          data.sources[0]?.file !== 'RLMSTART.DAT' || data.sources[1]?.file !== 'WINBR.EXE[0:1693696]'
        : !data.commit) ||
      data.actions.some((a, i) => a.id !== i) ||
      data.modes.some((m, i) => m.id !== i || m.entries.at(-1)?.cutoff !== 99) ||
      data.realms.some(
        (r, i) =>
          r.index !== i ||
          (i > 0 && r.initialMode > 48) ||
          r.modeChoices.reduce((n, c) => n + c.weight, 0) <= 0,
      ) ||
      new Set(data.tests.map((t) => t.bit)).size !== 16
    )
      ctx.addIssue({ code: 'custom', message: 'Original AI table ordering/coverage mismatch' });
  });
export type OriginalNPCAI = z.infer<typeof originalNPCAISchema>;
