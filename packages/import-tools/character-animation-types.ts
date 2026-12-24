// Shared by the private importer, both renderers and the character authoring tools.
export const characterManifest = '6e2a6508b03e06efc61d02087a07430a3812900d44f5ac0a3f997296ac1009cf';

export type CharacterEntry = {
  id: string; source: string; sha256: string; offset: number; packedSize: number;
  frames: number; width: number; height: number; frameMs: number;
};
export type CharacterSource = {
  id: string; avatarId: number; nativeType: number; member: string; sha256: string; artStem: string;
};
type Clip = CharacterEntry & { start: number; bytes: number; pivot: number; scale: number; baseline: number };
export type CharacterPack = {
  version: 1;
  registry: string;
  archives: Record<string, string>;
  people: Record<string, CharacterSource & { family: string }>;
  families: Record<string, { file: string; bytes: number; sha256: string; clips: Record<string, Clip> }>;
};
