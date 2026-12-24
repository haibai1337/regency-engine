import { z } from 'zod';

export const provenanceSchema = z.object({
  status: z.enum([
    'VERIFIED_ORIGINAL',
    'VERIFIED_TABLETOP',
    'INFERRED',
    'ENHANCED_DESIGN',
    'TEMPORARY_PLACEHOLDER',
    'UNKNOWN',
  ]),
  source: z.string(),
  note: z.string(),
});
