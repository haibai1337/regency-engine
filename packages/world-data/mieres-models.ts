// HD choices of shared class artwork and starting gear. The AVA owner only
// identifies a resource in the existing manifest, never the campaign actor.
const models = {
  'mieres-governor-regent': { avatarId: 1001, owner: 'anuire-regent-069' },
  'mieres-mhistecai-regent': { avatarId: 1067, owner: 'anuire-regent-080' },
  'mieres-eloele-regent': { avatarId: 1069, owner: 'anuire-regent-082' },
  'mieres-vos-regent': { avatarId: 1076, owner: 'anuire-regent-088' },
  'mieres-nesirie-regent': { avatarId: 1031, owner: 'anuire-regent-039' },
} as const;

export function mieresModel(id: string) {
  return Object.hasOwn(models, id) ? models[id as keyof typeof models] : undefined;
}

export function avatarRecordOwner(id: string, avatarId: number) {
  const model = mieresModel(id);
  return model?.avatarId === avatarId ? model.owner : id;
}
