/** Browser controls only. Saved expeditions record the resulting semantic commands. */
export const adventureKeys = {
  forward: 'W', back: 'S', left: 'A', right: 'D', run: 'Shift',
  use: 'Q', defend: 'E', jump: 'Space', crouch: 'C', retreat: 'R',
  party: ['1','2','3','4'], regroup:'G', camera: 'V', centre: 'Home',
} as const;

export function adventureKey(key: string) {
  return key === ' ' ? 'Space' : key.length === 1 ? key.toUpperCase() : key;
}

export const adventureMovement = new Set<string>([
  adventureKeys.forward, adventureKeys.back, adventureKeys.left, adventureKeys.right, adventureKeys.run,
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Insert', 'Delete', 'PageUp', 'PageDown',
]);
