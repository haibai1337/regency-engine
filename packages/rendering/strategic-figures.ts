import type { Scenario, StoredCampaign } from '../core/schema';
import identities from '../import-tools/strategic-art-identities.json';
import artwork from '../import-tools/strategic-figures.json';
import chimaera from '../import-tools/chimaera-figure.json';
import regents from '../import-tools/regent-figures.json';
import { stackCharacters } from '../core/army-stacks';
import { rulingRegent } from '../core/regents';

export interface FigureAtlas {
  file: string;
  width: number;
  height: number;
  frames: { name: string; x: number; y: number; width: number; height: number }[];
}
export const figureAtlases = artwork.atlases as FigureAtlas[];
export const originalCharacterFigureNames = [
  ...new Set([
    ...identities.regents.map((r) => r.resource),
    ...identities.characters.map((c) => c.resource),
    'FITRM1',
  ]),
];
type Character = NonNullable<StoredCampaign['characters']>[number];
type Army = StoredCampaign['armies'][number];

export type EnhancedCharacterFigure = Pick<typeof chimaera, 'id' | 'regentId'> & {
  runtime: Pick<typeof chimaera.runtime, 'file' | 'width' | 'height' | 'frame'>;
  atlas?: 'portraits';
};
export const regentFigures = new Map<string, EnhancedCharacterFigure>(
  regents.frames.map(({ regentId, frame }) => [regentId, {
    regentId,
    id: 'named-hd:' + regentId,
    atlas: 'portraits',
    runtime: { file: regents.file, width: regents.width, height: regents.height, frame },
  }]),
);
export function regentFigure(id: string | null | undefined, presentation: 'original' | 'relief') {
  return id && presentation === 'relief' ? regentFigures.get(id) : undefined;
}
/** Enhanced artwork is tied to the stable regent, never a shared AVA/resource/name. */
export function enhancedCharacterFigure(character: Character, presentation: 'original' | 'relief') {
  return presentation === 'relief' && character.regentId === chimaera.regentId
    ? chimaera
    : undefined;
}

/** The exact same first-unit/native-icon precedence as the existing map stack.
 * Shared imagery does not alter army composition or ownership. */
export function armyFigureResource(
  army: Army,
  scenario: Scenario,
  icons: readonly string[],
  troopIcons: Record<number, string> = {},
) {
  const unit = army.units[0],
    profile = scenario.units.find((u) => u.id === unit?.type);
  return (
    icons[unit?.nativeIcon ?? profile?.pc?.icon ?? 0] ||
    troopIcons[Number(profile?.original?.typeCode)] ||
    'A_INF'
  );
}
/** Native REGENT.icon overrides the placeholder unit icon. Never infer a
 * person's appearance from their class, race or name; raw identities stay intact. */
export function characterFigureResource(character: Character) {
  return (
    identities.regents.find((r) => r.id === character.regentId)?.resource ??
    identities.regents.find((r) => r.avatarId === character.typeCode)?.resource ??
    identities.characters.find((c) => c.typeCode === character.typeCode)?.resource ??
    'FITRM1'
  );
}
/** Sierra promotes special awnshegh, then regents, then lieutenants above troops. */
export function characterFigurePriority(state: StoredCampaign, c: Character, scenario: Scenario) {
  if (['AWNSH1', 'AWNSH2', 'AWNSH3'].includes(characterFigureResource(c))) return 1500;
  return c.role === 'regent' || c.regentId === rulingRegent(scenario, c.realmId, state)?.id
    ? 1000 : 500;
}
export function stackFigureCharacter(state: StoredCampaign, army: Army, scenario: Scenario) {
  return stackCharacters(state, army).sort((a, b) =>
    characterFigurePriority(state, b, scenario) - characterFigurePriority(state, a, scenario),
  )[0];
}
export function armyFigurePosition(center: readonly number[], _index: number): [number, number] {
  return [center[0]!, center[1]!];
}
export function characterFigurePosition(
  center: readonly number[],
  _index: number,
): [number, number] {
  return [center[0]!, center[1]!];
}
export function figureScreenExtent(
  role: 'army' | 'character',
  compact: boolean,
  mapScale = 1.1,
  resource = '',
  regentId?: string,
) {
  const prominence = role === 'character' && ['AWNSH1', 'AWNSH2', 'AWNSH3'].includes(resource) ? 1.3 : 1;
  const base = (role === 'army' ? (compact ? 30 : 34) : compact ? 38 : 42) * prominence;
  // Only Grimm's dedicated Relief art is shorter. DWVNM1 is shared by other figures.
  const stature = role === 'character' && regentId === 'anuire-regent-009' ? 0.84 : 1;
  // Grow with geography; a soft floor preserves presence on the overview and
  // the cap avoids covering an entire province on very large viewports.
  return Math.max(
    role === 'army' ? 8 : 10,
    stature * Math.min(role === 'army' ? 96 : 104, base * Math.pow(Math.max(0, mapScale) / 1.1, 0.8)),
  );
}
