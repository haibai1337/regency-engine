import {
  DEFAULT_CAMPAIGN_EVENTS, empireTarget15, isBirthright15Campaign,
  type CampaignDifficulty, type CampaignEventOptions, type RulesetId,
  type SelectionMode, type StoredCampaign,
} from '../../../packages/core';

// The launch draft lives for this session. Device preferences and saves have their own owners.
export interface CampaignSetup {
  domain15: boolean;
  management: 'basic' | 'advanced' | 'expert';
  ruleset: RulesetId;
  selectionMode: SelectionMode;
  seed: string;
  victoryTarget: 300 | 400 | 500;
  difficulty: CampaignDifficulty;
  eventOptions: CampaignEventOptions;
  unrestrictedDiplomacy: boolean;
  gorgonAnuireDiplomacy: boolean;
  expireIdleWars: boolean;
  allowLandedVassalIncorporation: boolean;
  allowProvinceBids: boolean;
}

export function newCampaignSetup(domain15: boolean, selectionMode: SelectionMode = 'CLASSIC'): CampaignSetup {
  return {
    domain15, management: 'basic', ruleset: 'ENHANCED', selectionMode, seed: '1997',
    victoryTarget: 400, difficulty: 'medium', eventOptions: { ...DEFAULT_CAMPAIGN_EVENTS },
    unrestrictedDiplomacy: false, gorgonAnuireDiplomacy: false, expireIdleWars: false,
    allowLandedVassalIncorporation: false, allowProvinceBids: false,
  };
}

export function currentCampaignSetup(state: StoredCampaign, selectionMode: SelectionMode = 'CLASSIC'): CampaignSetup {
  const modern = isBirthright15Campaign(state);
  return {
    domain15: modern,
    management: modern ? state.playerManagement15?.mode ?? 'expert' : 'basic',
    ruleset: state.ruleset,
    selectionMode: state.selectionMode ?? selectionMode,
    seed: String(state.seed),
    victoryTarget: modern ? empireTarget15(state.difficulty) : state.victoryTarget ?? 400,
    difficulty: state.difficulty,
    eventOptions: state.eventOptions,
    unrestrictedDiplomacy: state.unrestrictedDiplomacy,
    gorgonAnuireDiplomacy: modern && state.gorgonAnuireDiplomacy,
    expireIdleWars: modern && state.expireIdleWarsFrom !== undefined,
    allowLandedVassalIncorporation: !!state.allowLandedVassalIncorporation,
    allowProvinceBids: modern && !!state.domainRules.allowProvinceBids,
  };
}

export function validCampaignSeed(seed: string) {
  const value = Number(seed);
  return seed.trim() !== '' && Number.isInteger(value) && value >= 0 && value <= 4294967295;
}

export const managementLabels = {
  basic: 'Basic · automatic', advanced: 'Advanced · guided', expert: 'Expert · manual',
};

export const campaignVersion = (modern: boolean) => modern ? 'Birthright 1.5' : 'Birthright HD · Legacy';

export function difficultyLabel(level: CampaignDifficulty, modern: boolean) {
  const label = { easy: 'Easy', medium: 'Medium', hard: 'Hard' }[level];
  return modern ? `${label} · ${empireTarget15(level)} points` : label;
}
