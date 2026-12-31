// HD choices of shared class artwork and starting gear. The AVA owner only
// identifies a resource in the existing manifest, never the campaign actor.
const models = {
  'mieres-governor-regent': { avatarId: 1001, owner: 'anuire-regent-069' },
  'mieres-mhistecai-regent': { avatarId: 1067, owner: 'anuire-regent-080' },
  'mieres-eloele-regent': { avatarId: 1069, owner: 'anuire-regent-082' },
  'mieres-vos-regent': { avatarId: 1076, owner: 'anuire-regent-088' },
  'mieres-nesirie-regent': { avatarId: 1031, owner: 'anuire-regent-039' },
  'kiergard-markgraf-regent': { avatarId: 1051, owner: 'anuire-regent-049' },
  'kiergard-mournsinger-regent': { avatarId: 1040, owner: 'anuire-regent-041' },
  'kiergard-slave-drivers-regent': { avatarId: 1057, owner: 'anuire-regent-063' },
  'kiergard-sayer-regent': { avatarId: 1025, owner: 'anuire-regent-055' },
} as const;

export function sharedCampaignModel(id: string) {
  return Object.hasOwn(models, id) ? models[id as keyof typeof models] : undefined;
}

export function avatarRecordOwner(id: string, avatarId: number) {
  const model = sharedCampaignModel(id);
  return model?.avatarId === avatarId ? model.owner : id;
}
