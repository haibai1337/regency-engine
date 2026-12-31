import type { CharacterEditValues } from './character-editor-state';
export const baseArmor15 = (v: CharacterEditValues, bonus: number) =>
  v.stowedArmor || v.inventory.some(i => i.slot === 'armor') ? 0 : bonus;

import gear from '../world-data/ava-gear.json' with { type: 'json' };
import { avatarRecordOwner, sharedCampaignModel } from '../world-data/mieres-models';

// The private fixture and the CD import expose the same verified AVA columns.
const records = gear as unknown as Record<number, [string,number,number,number,number,number,number,string]>;
const armor:Record<number,[string,number]> = {
  0:['Unarmored',10],2:['Breastplate',6],5:['Field plate',2],6:['Full plate',1],7:['Half plate',4],
  9:['Improved mail',6],10:['Plate mail',3],12:['Scale mail',6],14:['Leather',8],17:['Chain mail',5],
};
const weapons:Record<number,[string,number,number,number]> = {
  0:['Natural',0,0,0],6:['Rapier',1,6,1],7:['Sabre',1,6,1],9:['Footman’s mace',1,6,1],
  10:['Morningstar',2,4,0],11:['Broad sword',2,4,0],12:['Short sword',1,6,0],13:['Dagger',1,4,0],
  15:['Battle axe',1,8,0],17:['Sledgehammer',1,6,1],26:['Quarterstaff',1,6,0],
};
export function adventureGear(id:string, avatarId:number) {
  const row=records[avatarId];
  if (!row || row[0]!==avatarRecordOwner(id,avatarId)) throw Error('Unqualified personal AVA for '+id);
  const [,nativeArmor,nativeWeapon,ac,n,d,b,avatarHash]=row;
  const [armorName,base]=armor[nativeArmor]!, [weaponName,count,sides,bonus]=weapons[nativeWeapon]!;
  const nativeDescendingAC=ac || base;
  return {avatarHash, armorName, weaponName, equipment:{
    policy:sharedCampaignModel(id)?'HD-shared-equipment-v1' as const:
      avatarId===1028?'Liliene-native-equipment-v1' as const:'AVA-equipment-v1' as const,
    nativeArmor, nativeWeapon, nativeDescendingAC, nativeArmorBonus:10-nativeDescendingAC,
    weaponDamage:n && d ? {count:n,sides:d,bonus:b}:{count,sides,bonus},
  }};
}
