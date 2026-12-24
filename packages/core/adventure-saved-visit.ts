/** Scene dispatch for campaign authority. Inspection and tutorial contracts stay explicit. */
import {
  createVisitEntrance,
  replayVisitEntrance,
  exportVisitEntrance,
  visitEntranceResult,
  type VisitEntranceState,
} from './adventure-entrance';
import {
  createDungeon,
  replayDungeon,
  exportDungeon,
  dungeonResult,
  issueDungeon,
  stepDungeon,
  type DungeonWorld,
  type DungeonState,
} from './adventure-dungeon';
import { issueAdventure, stepAdventure, type AdventureWorld } from './adventure-exploration';
import type { AdventureRunSession15 } from './adventure-campaign-state15';
export type SavedVisitWorld = AdventureWorld | DungeonWorld;
export type SavedVisitState = VisitEntranceState | DungeonState;
type Party = AdventureRunSession15['participant'];
type Policy = AdventureRunSession15['hpPolicy'];
const dungeonWorld = (w: SavedVisitWorld): w is DungeonWorld => 'exploration' in w;
export const isDungeonVisit = (s: SavedVisitState): s is DungeonState => 'exploration' in s;
export const createSavedVisit = (w: SavedVisitWorld, p: Party, h: Policy): SavedVisitState =>
  dungeonWorld(w) ? createDungeon(w, p, h) : createVisitEntrance(w, p, h);
export const replaySavedVisit = (
  r: unknown,
  w: SavedVisitWorld,
  p: Party,
  h: Policy,
): SavedVisitState =>
  dungeonWorld(w) ? replayDungeon(r, w, p, h) : replayVisitEntrance(r, w, p, h);
export const exportSavedVisit = (s: SavedVisitState) =>
  isDungeonVisit(s) ? exportDungeon(s) : exportVisitEntrance(s);
export const savedVisitResult = (s: SavedVisitState) =>
  isDungeonVisit(s) ? dungeonResult(s) : visitEntranceResult(s);
export const endSavedVisit = (s: SavedVisitState, w: SavedVisitWorld): SavedVisitState => {
  if (s.phase === 'ended') return s;
  if (isDungeonVisit(s) && dungeonWorld(w))
    return s.inputs.length >= 8192
      ? stepDungeon(s, w)
      : issueDungeon(s, w, { kind: 'finish' }).state;
  if (!isDungeonVisit(s) && !dungeonWorld(w))
    return s.inputs.length >= (s.tower ? 8192 : 2048)
      ? stepAdventure(s, w)
      : issueAdventure(s, w, { kind: 'finish' }).state;
  throw Error('Mismatched saved Adventure scene.');
};
