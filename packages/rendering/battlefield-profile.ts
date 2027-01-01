// Optional observer installed by the campaign browser test. No timings in combat state.
export interface BattleLoadProbe {
  span(name: string, since: number): void;
  rendered(canvas: HTMLCanvasElement, enhanced: boolean, varied: boolean, camera: number[]): void;
}

export function battleProbe() {
  return (globalThis as { battleLoadProbe?: BattleLoadProbe }).battleLoadProbe;
}
