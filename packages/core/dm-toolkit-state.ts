import { z } from 'zod';

export const realmControlMode = z.enum(['player', 'dm', 'computer']);
export type RealmControlMode = z.infer<typeof realmControlMode>;
export const dmToolkitSchema = z.strictObject({
  version: z.literal(1),
  controls: z
    .array(z.strictObject({ realmId: z.string().min(1).max(80), mode: realmControlMode }))
    .refine(
      (rows) => new Set(rows.map((r) => r.realmId)).size === rows.length,
      'Duplicate realm control assignment',
    ),
  focusRealm: z.string().min(1).max(80).optional(),
});
export type DMToolkit = z.infer<typeof dmToolkitSchema>;
export type ToolkitState = {
  dmToolkit?: DMToolkit;
  courtActions15?: { state: { toolkit?: DMToolkit } };
};
export const toolkitState = (s: ToolkitState) => s.courtActions15?.state.toolkit ?? s.dmToolkit;
export const toolkitControl = (s: ToolkitState, realmId: string) =>
  toolkitState(s)?.controls.find((c) => c.realmId === realmId)?.mode;
/** Original DM action privileges never apply to automatic AI decisions or Maintenance. */
export const dmControls = (s: ToolkitState, realmId: string, a?: { reference: string }) =>
  toolkitControl(s, realmId) === 'dm' && a?.reference !== 'strategic-npc-v1';
