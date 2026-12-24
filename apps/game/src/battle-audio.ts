import type { CombatEvent } from '../../../packages/core/tactical-combat';
import { tacticalMagicProfile } from '../../../packages/core/tactical-magic';
import type { ReviewMetrics } from '../../../packages/rendering/battlefield-view';
import type { OriginalAudio } from './audio';

type BattleFrame = Pick<
  NonNullable<ReviewMetrics['combat']>,
  'version' | 'scene' | 'tick' | 'events' | 'commandCount'
> & {
  result?: { winner: 'home' | 'away' | null };
};

/** Historical battle projectile families (AIBTLCAP / AIFIREBL). Keep both
 * archive and loose-file identities. The two missile samples live apart. */
function magicSample(spell: number, variant: number) {
  const profile = tacticalMagicProfile(spell);
  if (spell === 137 || spell === 145) return variant % 2 ? 'WAVE/1021.WAV' : 'WAVE00/1020.WAV';
  if (spell === 151 || [94, 254, 255].includes(spell)) return `WAVE/${1000 + (variant % 3)}.WAV`;
  if (spell === 159 || profile?.element === 'cold') return `WAVE00/${1024 + (variant % 2)}.WAV`;
  if (spell === 175 || profile?.element === 'fire') return 'WAVE/8290.WAV';
  if ([157, 160, 168, 190].includes(spell)) return `WAVE/${1050 + (variant % 2)}.WAV`;
  return 'WAVE00/2200.WAV';
}

function cue(e: CombatEvent, variant: number) {
  const wave = (base: number, count = 1) => `WAVE/${base + (variant % count)}.WAV`;
  if (e.kind === 'withdrawal' && e.detail.startsWith('Deployed from reserves'))
    return { kind: 'horn', id: wave(8200) };
  if (e.kind === 'casualty' && e.damage && (e.fromFigures ?? 1) > (e.toFigures ?? 0))
    return { kind: 'loss', id: wave(10159, 5) };
  if (e.kind !== 'attack' || e.strike?.collateral || e.detail.startsWith('Friendly fire')) return;
  // Early review contracts only provide an action name in their event text.
  const method =
    e.strike?.method ??
    (e.detail.startsWith('shoot')
      ? 'shoot'
      : e.detail.startsWith('Magic Missile')
        ? 'magic'
        : e.detail.includes('charge')
          ? 'charge'
          : 'melee');
  switch (method) {
    case 'charge':
      return { kind: 'charge', id: 'WAVE00/8080.WAV' };
    case 'shoot':
      return { kind: 'volley', id: wave(10180, 4) };
    case 'magic':
      return { kind: 'magic', id: magicSample(e.strike?.magic ?? 137, variant) };
    case 'melee': {
      const id = e.damage
        ? wave(variant % 8 < 4 ? 10000 : 10010, 4)
        : wave(variant % 4 < 2 ? 10038 : 10045, 2);
      return { kind: 'melee', id };
    }
  }
}

/** Listen to completed actions, never orders or predictions. Consume a rolling
 * window once, including events appended while paused at the same tick. */
export class BattleAudioDirector {
  readonly release: () => void;
  private last?: BattleFrame;
  private nextCue = new Map<string, number>();
  private variant = 0;
  constructor(private audio: OriginalAudio) {
    this.release = audio.enterBattle();
  }

  update(frame: BattleFrame, paused: boolean, now = performance.now()) {
    const previous = this.last;
    this.last = frame;
    const reset =
      !previous ||
      frame.scene !== previous.scene ||
      frame.version !== previous.version ||
      frame.tick < previous.tick ||
      frame.commandCount < previous.commandCount ||
      (!frame.result && !!previous.result);
    if (reset) {
      this.nextCue.clear();
      this.variant = 0;
    }
    if (frame.result) {
      // Reloading a finished report or reaching a review limit is silent.
      if (reset || !frame.result.winner) this.audio.battleScore('silent', true);
      else if (!previous.result) {
        const victory = frame.result.winner === 'home';
        this.audio.battleScore(victory ? 'victory' : 'defeat', false, frame.tick);
        const voice = (victory ? 32000 : 32014) + (frame.tick % 3);
        this.audio.recording(`WAVE/${voice}.WAV`, 'battle-result');
      }
      return;
    }
    this.audio.battleScore('battle', paused);
    if (reset || (frame.tick === previous.tick && frame.commandCount === previous.commandCount))
      return;
    let remaining = 3;
    for (const e of frame.events) {
      if (
        e.tick < previous.tick ||
        (e.tick === previous.tick &&
          previous.events.some(
            (p) =>
              p.tick === e.tick &&
              p.kind === e.kind &&
              p.actor === e.actor &&
              p.target === e.target &&
              p.detail === e.detail,
          ))
      )
        continue;
      const sample = cue(e, this.variant);
      if (!sample || (this.nextCue.get(sample.kind) ?? 0) > now) continue;
      // Keep high-speed replays intelligible and avoid flooding the browser
      // with simultaneous samples when a formation is hit.
      this.nextCue.set(sample.kind, now + (sample.kind === 'loss' ? 1000 : 250));
      this.variant++;
      this.audio.recording(sample.id, 'battle-' + sample.kind);
      if (!--remaining) break;
    }
  }
}
