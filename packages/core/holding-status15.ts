/** Shared active holding state; original levels and political/military causes stay separate. */
export type HoldingStatus15 = {
  level: number;
  destroyed?: boolean;
  contested?: boolean;
  suppression15?: { political: string | null; military: number };
};
export const holdingContact15 = (h: HoldingStatus15) =>
  !h.destroyed &&
  !h.contested &&
  !h.suppression15?.political &&
  (h.level === 0 || (h.suppression15?.military ?? 0) < h.level);
export const activeHoldingLevel15 = (h: HoldingStatus15) =>
  holdingContact15(h) ? Math.max(0, h.level - (h.suppression15?.military ?? 0)) : 0;
