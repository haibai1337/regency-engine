/** Presentation metadata, deliberately independent of encounter eligibility and combat state. */
export interface RosterFile {
  file: string;
  bytes: number;
  sha256: string;
}

export interface RosterClip extends RosterFile {
  /** Original archive/member identity, never an illustration ID or military ID. */
  id: string;
  action: string;
  view: string;
  frames: number;
  frameMs: number;
  frameW: number;
  frameH: number;
  width: number;
  height: number;
  padding: number;
  columns: number;
  scale: number;
  pivot: number;
  baseline: number;
  paletteSha256: string;
  /** Frame-major, upright, no borders. Marker removed before remapping. */
  indices: RosterFile;
}

export interface RosterProfile {
  id: string;
  icon: number;
  title: string;
  nativeType: number;
  artStem: string;
  link: number;
  linkedStem: string | null;
  formation: { rows: number; columns: number };
  /** Actual action + stored direction to a clip's archive/member identity. */
  clips: Record<string, string>;
}

export interface RosterManifest {
  version: 1;
  profiles: RosterProfile[];
  clips: Record<string, RosterClip>;
  /** Matched medium members for offline art registration, keyed by selected LOWRES ID. */
  details: Record<string, RosterClip>;
  palette: RosterFile;
  shading: RosterFile;
  palettes: Record<string, number[]>;
  matrix: RosterFile;
}
