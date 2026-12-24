/** Bounded read-only parser of AI table facts. Does not compile/evaluate historical C/C++. */
import { createHash } from 'node:crypto';
import { decodeCampaignBlocks } from './campaign.ts';
import { originalNPCAISchema, type OriginalNPCAI } from '../world-data/original-npc-ai.ts';
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
function cdProfiles(bytes: Uint8Array) {
  const block = decodeCampaignBlocks(bytes).blocks.find((b) => b.name === 'ai');
  if (!block || block.stride !== 56 || block.count !== 35)
    throw Error('Unsupported original NPC profile block');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const realms = Array.from({ length: block.count }, (_, index) => {
    const offset = block.offset + index * 56;
    return {
      index,
      initialMode: view.getUint8(offset),
      fickleness: view.getUint8(offset + 2),
      modeChoices: Array.from({ length: 10 }, (_, i) => ({
        mode: view.getUint8(offset + 4 + i),
        weight: view.getUint8(offset + 14 + i),
      })),
      triggers: Array.from({ length: 8 }, (_, i) => ({
        tests: view.getUint16(offset + 24 + i * 4, true),
        mode: view.getUint8(offset + 26 + i * 4),
        chance: view.getUint8(offset + 27 + i * 4),
      })),
    };
  });
  return { block, realms, view };
}

// Engine dispatch keys only. No weights, choices or cutoff data come from this list.
const actionKeys = [
  'ACTION_NONE',
  'ACTION_MOVE_BORDER_FOE',
  'ACTION_MOVE_FILL_FOE',
  'ACTION_MOVE_REINFORCE_FOE',
  'ACTION_MOVE_UNOCCUP_FOE',
  'ACTION_MOVE_BORDER_OWN',
  'ACTION_MOVE_FILL_OWN',
  'ACTION_MOVE_REINFORCE_OWN',
  'ACTION_MOVE_UNOCCUP_OWN',
  'ACTION_MOVE_RETREAT',
  'ACTION_MOVE_ATTACK_FOE',
  'ACTION_MOVE_ATTACK_OWN',
  'ACTION_AGITATE_FOE',
  'ACTION_AGITATE_OWN',
  'ACTION_BUILDROAD',
  'ACTION_CONTEST_LAW',
  'ACTION_CONTEST_GLD',
  'ACTION_CONTEST_TMP',
  'ACTION_CONTEST_SRC',
  'ACTION_CREATE_LAW',
  'ACTION_CREATE_GLD',
  'ACTION_CREATE_TMP',
  'ACTION_CREATE_SRC',
  'ACTION_DECLAREWAR_UNOCCUP',
  'ACTION_DECLAREWAR_WEAK',
  'ACTION_DECLAREWAR_DIFTERRAIN',
  'ACTION_DECLAREWAR_BACKSTAB',
  'ACTION_DIPLMCY_ALLY',
  'ACTION_DIPLMCY_DMD_PROV',
  'ACTION_DIPLMCY_DMD_HOLD',
  'ACTION_DIPLMCY_DMD_TRIB',
  'ACTION_ESPIONAGE_ASSASSIN',
  'ACTION_FORTIFY',
  'ACTION_LEYLINE',
  'ACTION_INVESTITURE',
  'ACTION_LIEUTENANT',
  'ACTION_LTACT_',
  'ACTION_MUSTER_INF',
  'ACTION_MUSTER_EIN',
  'ACTION_MUSTER_BOW',
  'ACTION_MUSTER_IRR',
  'ACTION_MUSTER_PIK',
  'ACTION_MUSTER_LVY',
  'ACTION_MUSTER_SCT',
  'ACTION_MUSTER_KNT',
  'ACTION_MUSTER_CAV',
  'ACTION_MUSTER_MINF',
  'ACTION_MUSTER_MBOW',
  'ACTION_MUSTER_MIRR',
  'ACTION_MUSTER_MPIK',
  'ACTION_MUSTER_MCAV',
  'ACTION_MUSTER_EINF',
  'ACTION_MUSTER_EBOW',
  'ACTION_MUSTER_ECAV',
  'ACTION_MUSTER_DINF',
  'ACTION_MUSTER_DBOW',
  'ACTION_MUSTER_GINF',
  'ACTION_MUSTER_GBOW',
  'ACTION_MUSTER_GCAV',
  'ACTION_MUSTER_NINF',
  'ACTION_MUSTER_NIRR',
  'ACTION_MUSTER_CHPY',
  'ACTION_MUSTER_CSKL',
  'ACTION_MUSTER_CSPD',
  'ACTION_RSPELL_BLESSLAND',
  'ACTION_RSPELL_BLIGHT',
  'ACTION_RSPELL_WARDING',
  'ACTION_RSPELL_DEMAGOGUE',
  'ACTION_RSPELL_RAZE',
  'ACTION_RSPELL_STRONGHOLD',
  'ACTION_RSPELL_SUMMONING',
  'ACTION_RSPELL_BLESSARMY',
  'ACTION_RSPELL_DEATHPLAGUE',
  'ACTION_RSPELL_LEGIONOFTHEDEAD',
  'ACTION_RSPELL_MASSDESTRUCTION',
  'ACTION_RULE_PROV',
  'ACTION_RULE_LAW',
  'ACTION_RULE_GLD',
  'ACTION_RULE_TMP',
  'ACTION_RULE_SRC',
  'ACTION_TRADEROUTE',
  'ACTION_PASS',
];
const testKeys = [
  'TEST_INVADED',
  'TEST_SCREWED',
  'TEST_BUILDUP',
  'TEST_ADJACENT',
  'TEST_HATED',
  'TEST_ALLY',
  'TEST_NOT_ALLY',
  'TEST_HATED_ATWAR',
  'TEST_ALLY_ATWAR',
  'TEST_NOUNITS',
  'TEST_ECONBIGGER',
  'TEST_ECONSMALLER',
  'TEST_ECONMUCHSMALLR',
  'TEST_BROKE',
  'TEST_REBELLION',
  'TEST_OCCUPIED',
];
const modeKeys = [
  'MODE_ENTRENCH',
  'MODE_ECON_FTR',
  'MODE_ECON_THF',
  'MODE_ECON_PRST',
  'MODE_ECON_WIZ',
  'MODE_BUILD_FTR',
  'MODE_BUILD_THF',
  'MODE_BUILD_PRST',
  'MODE_BUILD_WIZ',
  'MODE_CTRL_FTR',
  'MODE_CTRL_THF',
  'MODE_CTRL_PRST',
  'MODE_CTRL_WIZ',
  'MODE_DEFEND',
  'MODE_RAID',
  'MODE_WAR_MIN_FTR',
  'MODE_WAR_MED_FTR',
  'MODE_WAR_MAX_FTR',
  'MODE_WAR_WIZ',
  'MODE_IRR_ANY',
  'MODE_IRR_FTR',
  'MODE_IRR_THF',
  'MODE_IRR_PRST',
  'MODE_IRR_WIZ',
  'MODE_ELF_ENTRENCH',
  'MODE_BUILD_ELF',
  'MODE_DEFEND_ELF',
  'MODE_RAID_ELF',
  'MODE_WAR_ELF',
  'MODE_DWARF_ENTRENCH',
  'MODE_BUILD_DWARF',
  'MODE_DEFEND_DWARF',
  'MODE_RAID_DWARF',
  'MODE_WAR_DWARF',
  'MODE_GOBBO_ENTRENCH',
  'MODE_BUILD_GOBBO',
  'MODE_DEFEND_GOBBO',
  'MODE_RAID_GOBBO',
  'MODE_WAR_GOBBO',
  'MODE_BUILD_SPIDER',
  'MODE_RAID_SPIDER',
  'MODE_WAR_SPIDER',
  'MODE_BUILD_GORGON',
  'MODE_RAID_GORGON',
  'MODE_WAR_GORGON',
  'MODE_DEFEND_GORGON',
  'MODE_SCREW_BACK_BIGGER',
  'MODE_SCREW_BACK_SMALLER',
  'MODE_INVEST',
];

/** BIRTHV10 stores 49 pointers in logical order. The vectors themselves are not
 * consecutive in that order. Keep repeated and descending thresholds verbatim. */
export function readDiscNPCStrategy(bytes: Uint8Array, exe: Buffer): OriginalNPCAI {
  const { realms } = cdProfiles(bytes);
  const modes = modeKeys.map((name, id) => {
    const start = exe.readUInt32LE(0x164ce4 + id * 4) - 0x41e000;
    const entries = [];
    for (let p = start; p < start + 200; p += 2) {
      if (p < 0x164704 || p + 2 > 0x164ce4) throw Error('Invalid BIRTHV10 mode pointer');
      const cutoff = exe.readUInt8(p);
      entries.push({ cutoff, action: exe.readUInt8(p + 1) });
      if (cutoff === 99) break;
    }
    return { id, name, entries };
  });
  if (modes.reduce((count, m) => count + m.entries.length, 0) !== 726)
    throw Error('Incomplete BIRTHV10 AI action vectors');
  const data = {
    format: 'birthright-hd-original-npc-ai',
    version: 1,
    evidence: 'original-cd',
    sources: [
      { file: 'RLMSTART.DAT', sha256: createHash('sha256').update(bytes).digest('hex') },
      { file: 'WINBR.EXE[0:1693696]', sha256: createHash('sha256').update(exe).digest('hex') },
    ],
    actions: actionKeys.map((name, id) => ({ id, name })),
    tests: testKeys.map((name, bit) => ({ name, bit })),
    modes,
    realms,
  };
  return originalNPCAISchema.parse({ ...data, fingerprint: hash(JSON.stringify(data)) });
}

/** Confirm stronger on-disc profile evidence. Metadata does not change the selector fingerprint:
 * all effective behavior parameters must match before the evidence can be attached. */
export function verifyOriginalNPCProfiles(
  ai: OriginalNPCAI,
  bytes: Uint8Array,
  expectedHash: string,
): OriginalNPCAI {
  if (createHash('sha256').update(bytes).digest('hex') !== expectedHash)
    throw Error('Original NPC profile source mismatch');
  const { block, realms, view } = cdProfiles(bytes);
  const records = ai.realms.map((profile) => {
    const offset = block.offset + profile.index * block.stride;
    const actual = realms[profile.index];
    if (JSON.stringify(profile) !== JSON.stringify(actual))
      throw Error(`CD/historical NPC profile mismatch at realm ${profile.index}`);
    return {
      index: profile.index,
      offset,
      currentAction: view.getUint8(offset + 1),
      oldEnemy: view.getUint8(offset + 3),
      rawBytes: [...bytes.subarray(offset, offset + 56)],
    };
  });
  return originalNPCAISchema.parse({
    ...ai,
    profileEvidence: {
      kind: 'original-cd-template',
      sourceSha256: expectedHash,
      blockOffset: block.offset,
      stride: 56,
      count: 35,
      matchesHistoricalDefaults: true,
      records,
    },
  });
}
