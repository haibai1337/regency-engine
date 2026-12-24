import registry from '../../../packages/import-tools/character-inquiry-voices.json';

/** Identity-checked source lookup. Unknown identities/types deliberately remain silent. */
export function characterInquiryResource(
  id: string,
  avatarId: unknown,
  nativeType: number | undefined,
  variant: number,
) {
  const character = registry.characters.find(
    (c) => c.id === id && c.avatarId === avatarId && c.nativeType === nativeType,
  );
  if (
    character?.availability !== 'available' ||
    character.voice === null ||
    !Number.isInteger(variant) ||
    variant < 0 ||
    variant > 2
  )
    return undefined;
  const sample = registry.voices[character.voice]?.samples[variant];
  return sample?.available && 'id' in sample ? sample.id : undefined;
}
