import {
  applyCommand,
  freezeData,
  sameData,
  diffData,
  canAdvanceOther15,
  hasForeignDevelopment15,
  createBirthright15Campaign,
  deserializeCampaign,
  serializeCampaign,
  developmentOrderQuote15,
  actionOpportunities15,
  economicForecast15,
  references35,
  autoplayCommand15,
  isBirthright15Campaign,
  type StoredCampaign,
  type Campaign,
  type Scenario,
  type CharacterOverlays35,
  type Birthright15Campaign,
  type PlayerCommand15,
  type CharacterEditCommand,
  type AdventureHealthCommand15,
  type AdventureRunCommand15,
  type DevelopmentOrder15,
  type RegencyAuthorization15,
  type Birthright15NewGameOptions,
  type DataPatch,
} from '../../../packages/core';
import { autosaveDue } from './autosave-policy';

export type PlayerWork15 =
  | { kind: 'init'; scenario: Scenario; overlays: CharacterOverlays35 | null }
  | {
      kind: 'create';
      realmId: string;
      options: Birthright15NewGameOptions;
      mode: 'basic' | 'advanced' | 'expert';
    }
  | { kind: 'load'; text: string }
  | { kind: 'command'; state: Birthright15Campaign; command: PlayerCommand15 | CharacterEditCommand | AdventureHealthCommand15 | AdventureRunCommand15 }
  | { kind: 'autoplay'; state: StoredCampaign }
  | {
      kind: 'quote';
      state: Birthright15Campaign;
      authorization: RegencyAuthorization15;
      order: DevelopmentOrder15;
    }
  | { kind: 'forecast'; state: Birthright15Campaign; realmId?: string };
export type PlayerWorkResult15 = {
  state?: Birthright15Campaign;
  saveText?: string;
  legacyState?: Campaign;
  quote?: ReturnType<typeof developmentOrderQuote15>;
  opportunities?: ReturnType<typeof actionOpportunities15>;
  forecast?: ReturnType<typeof economicForecast15>;
};
/** `token` names the state of this reply. When the request named the previous state by its token
 * (`reuse`), `patch` carries only the difference from it instead of `result.state`. */
export type PlayerReply15 = {
  id: number;
  result?: PlayerWorkResult15;
  error?: string;
  token?: number;
  patch?: { data: DataPatch | undefined };
  resend?: true;
};
let scenario: Scenario, overlays: CharacterOverlays35;
/** The last state this worker replied with: deeply frozen, so its validated Court replay is
 * reused when the page names it by token or sends the identical state back as a copy. */
let last: Birthright15Campaign | undefined;
let lastToken = 0;
const received = (state: Birthright15Campaign) =>
  last && sameData(state, last) ? last : freezeData(state);
self.onmessage = (event: MessageEvent<{ id: number; work: PlayerWork15; reuse?: number }>) => {
  const { id, work, reuse } = event.data;
  // The state the page holds, when it named this worker's last reply instead of posting a copy.
  let base: Birthright15Campaign | undefined;
  if (reuse !== undefined) {
    if (!last || reuse !== lastToken) {
      self.postMessage({ id, resend: true } satisfies PlayerReply15);
      return;
    }
    base = last;
    (work as { state?: unknown }).state = last;
  }
  try {
    let state: Birthright15Campaign | undefined;
    // New/loaded campaigns always carry their save text; other replies only when an autosave
    // is due (end of the player's round or a one-off checkpoint), to skip needless serialization.
    let saveDue = work.kind === 'create' || work.kind === 'load';
    if (work.kind === 'init') {
      scenario = freezeData(work.scenario);
      overlays = freezeData(work.overlays ?? { characters: null, handlers: null });
    } else if (work.kind === 'create') {
      state = createBirthright15Campaign(scenario, work.realmId, overlays, work.options, work.mode);
    } else if (work.kind === 'load') {
      state = deserializeCampaign(work.text, scenario, {
        domainRules: 'birthright-1.5',
        expectedOverlays: references35(overlays),
        overlayContent: overlays,
        // Frozen here, so the load's own complete replay also serves the first command.
        immutable: true,
      });
    } else if (work.kind === 'autoplay') {
      if (isBirthright15Campaign(work.state)) {
        const input = received(work.state);
        // Return after one decision/action so Pause and Take Control can latch before the
        // next decision. The normal NPC continuation below can still batch its bookkeeping.
        const result = applyCommand(input, scenario, input.playerRealm, autoplayCommand15(input, scenario), overlays);
        if (!result.ok) throw Error(result.error.detail);
        state = result.state;
        saveDue = autosaveDue(input, state, scenario);
      } else {
        const result = applyCommand(work.state, scenario, work.state.playerRealm, { type: 'AutoplayStep', delegationVersion: 1 });
        if (!result.ok) throw Error(result.error.detail ?? result.error.code);
        const saveText = autosaveDue(work.state, result.state, scenario)
          ? serializeCampaign(result.state)
          : undefined;
        self.postMessage({ id, result: { legacyState: result.state, saveText } });
        return;
      }
    } else if (work.kind === 'command') {
      const input = received(work.state);
      const result = applyCommand(input, scenario, input.playerRealm, work.command, overlays);
      if (!result.ok) throw Error(result.error.detail);
      state = result.state;
      // Original-style free/internal continuation: no UI round trip or save between bookkeeping
      // steps. Every step still passes applyCommand; stop for players and visible developments.
      if (work.command.type === 'AdvanceOther15') {
        let running: Birthright15Campaign = result.state;
        for (
          let i = 1;
          i < 6 &&
          canAdvanceOther15(running, scenario) &&
          !hasForeignDevelopment15(input, running);
          i++
        ) {
          const next = applyCommand(
            running,
            scenario,
            running.playerRealm,
            { type: 'AdvanceOther15' },
            overlays,
          );
          if (!next.ok) throw Error(next.error.detail);
          running = next.state;
        }
        state = running;
      }
      saveDue = autosaveDue(input, state, scenario, work.command.type);
    } else if (work.kind === 'quote') {
      const input = received(work.state);
      const quote = developmentOrderQuote15(
        input,
        scenario,
        overlays,
        work.authorization,
        work.order,
      );
      const opportunities = actionOpportunities15(
        input,
        scenario,
        overlays,
        work.authorization.realmId,
        work.authorization.characterId,
      );
      self.postMessage({ id, result: { quote, opportunities } });
      return;
    } else if (work.kind === 'forecast') {
      const input = received(work.state);
      const forecast = economicForecast15(
        input,
        scenario,
        work.realmId ?? input.playerRealm,
        {
          overlays,
        },
      );
      self.postMessage({ id, result: { forecast } });
      return;
    }
    if (!state) {
      self.postMessage({ id, result: {} } satisfies PlayerReply15);
      return;
    }
    last = freezeData(state);
    const token = ++lastToken,
      saved = saveDue ? { saveText: serializeCampaign(state) } : {};
    self.postMessage(
      (base
        ? { id, token, result: saved, patch: { data: diffData(base, state) } }
        : { id, token, result: { state, ...saved } }) satisfies PlayerReply15,
    );
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
};
if (import.meta.env.MODE === 'engine') self.postMessage({ id: 0 } satisfies PlayerReply15);
