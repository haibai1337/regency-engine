export type MapOverlay = 'political' | 'military' | 'economic' | 'magical';
/** Temporary presentation only; never part of the simulation or save. */
export type RoadPreview15 = {
  from: string;
  to: string;
  status: 'existing' | 'proposed' | 'available' | 'unavailable';
}[];
export interface MapView {
  realmMagic?: import('./realm-magic15').RealmMagicView15;
  magicCovered?: boolean;
  magicViewportWidth?: number;
  observeOnly?: boolean;
  selected: string;
  selectedStack?: string;
  /** Present only while a map roster is open. IDs come from the campaign's paid march quotes. */
  marchTargets?: readonly string[];
  overlay: MapOverlay;
  labels: boolean;
  showUnits?: boolean;
  showHoldings?: boolean;
  animateMarches?: boolean;
  presentation?: 'relief' | 'original';
  realmTint?: boolean;
  roadPreview?: RoadPreview15;
}
export interface MapCallbacks {
  magicShield?(realmId: string): Promise<HTMLCanvasElement | undefined>;
  selectArmy?(id: string): void;
  inspectCharacter?(deploymentId: string): void;
  inspectArmy?(armyId: string): void;
  select(id: string, onSite?: boolean): void;
  stackAnchor?(x: number, y: number, destinations: readonly [number, number][]): void;
  hover(id: string | null): void;
  ready(): void;
  error(message: string): void;
}
