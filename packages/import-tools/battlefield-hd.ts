import trial from './battlefield-hd-trials.json';
import type { BattlefieldPack } from './battlefield';

/** A single opt-in review candidate, outside the approved strategic-art selections. */
export const archerTrial = trial;

export function validateArcherTrial(pack: BattlefieldPack, frames: number, frameMs: number) {
  const source = pack.resources[trial.sourceId];
  if (
    trial.version !== 1 ||
    trial.nativeType !== 628 ||
    trial.automaticAdoption ||
    trial.status !== 'candidate' ||
    !/^battlefield\/archer-v1\/[\w-]+\.png$/.test(trial.file) ||
    trial.bytes > 4_000_000 ||
    !/^[0-9a-f]{64}$/.test(trial.sha256) ||
    source?.sha256 !== trial.sourceSha256 ||
    source.source !== trial.sourceContainer ||
    source.offset !== trial.sourceOffset ||
    source.bytes !== trial.sourceBytes ||
    source.packedSize !== trial.sourcePackedBytes ||
    source.width !== trial.sourceStoredSize[0] ||
    source.height !== trial.sourceStoredSize[1] ||
    pack.resources[trial.paletteId]?.sha256 !== trial.paletteSha256 ||
    frames !== trial.frames ||
    frameMs !== trial.frameMs ||
    trial.frames !== 17 ||
    trial.grid.join() !== '6,3' ||
    trial.sheetSize.join() !== '1774,887' ||
    trial.outputSize !== 256 ||
    trial.scale !== 12 ||
    trial.pivot !== 162 ||
    trial.rowBaselines.length !== 3 ||
    trial.rowBaselines.some((y) => y < 270 || y > 290)
  )
    throw Error('Archer trial source/layout contract mismatch');
  return trial;
}

/** Integer cell boundaries cover the master once; last cell is deliberately unused. */
export function archerTrialCell(index: number) {
  if (!Number.isInteger(index) || index < 0 || index >= trial.frames)
    throw Error('Archer trial frame out of bounds');
  const column = index % 6,
    row = Math.floor(index / 6);
  const x = Math.round((column * trial.sheetSize[0]!) / 6);
  const y = Math.round((row * trial.sheetSize[1]!) / 3);
  const width = Math.round(((column + 1) * trial.sheetSize[0]!) / 6) - x;
  const height = Math.round(((row + 1) * trial.sheetSize[1]!) / 3) - y;
  return { x, y, width, height, baseline: (trial.rowBaselines[row]! / height) * trial.outputSize };
}
