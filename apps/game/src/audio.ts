import { assetUrl, type OriginalAssets } from './original-assets';
export interface AudioPreferences {
  musicEnabled: boolean;
  musicVolume: number;
  effectsVolume: number;
  muted: boolean;
  campaignTrack: string;
}
export type AudioEffect = keyof OriginalAssets['effects'];
export type BattleScore = 'battle' | 'victory' | 'defeat' | 'silent';
interface BattleSound {
  score: BattleScore;
  variant: number;
  paused: boolean;
  muted: boolean;
  previous: HTMLAudioElement | null;
  ambience?: HTMLAudioElement;
}
/** Presentation-only audio; one music element, independent channel preferences and master mute. */
export class OriginalAudio {
  private music: HTMLAudioElement | null = null;
  private battle?: BattleSound;
  private effects = new Set<HTMLAudioElement>();
  private listeners = new Set<() => void>();
  private pack: OriginalAssets | null = null;
  private prefs: AudioPreferences = {
    musicEnabled: true,
    musicVolume: 0.45,
    effectsVolume: 0.6,
    muted: false,
    campaignTrack: 'default',
  };
  private scene: 'menu' | 'campaign' = 'menu';
  private unlocked = false;
  private current = '';
  private request = 0;
  private starting = false;
  private error = '';
  private sceneSuspended = 0;
  /** Keep the realm element at its exact playback position during an encounter. */
  enterBattle() {
    const scene: BattleSound = {
      score: 'silent',
      variant: 0,
      paused: true,
      muted: false,
      previous: this.music,
    };
    this.battle = scene;
    this.detachMusic();
    return () => {
      if (this.battle !== scene) return;
      this.stopBattleEffects();
      this.detachMusic();
      this.battle = undefined;
      this.music = scene.previous;
      if (this.music) {
        this.current = this.music.dataset.track ?? '';
        document.body.append(this.music);
      }
      this.sync();
      this.emit();
    };
  }
  private detachMusic() {
    this.request++;
    this.starting = false;
    this.music?.pause();
    this.music?.remove();
    this.music = null;
    this.current = '';
    this.error = '';
  }
  battleScore(score: BattleScore, paused: boolean, variant = 0) {
    const b = this.battle;
    if (!b || (b.score === score && b.paused === paused && b.variant === variant)) return;
    if (b.score !== score) this.stopBattleEffects();
    Object.assign(b, { score, paused, variant });
    this.sync();
    this.emit();
  }
  toggleBattleMute = () => {
    if (!this.battle || this.battleLocked) return;
    this.battle.muted = !this.battle.muted;
    this.unlock();
  };
  private get battleLocked() {
    return (
      this.prefs.muted ||
      (!this.prefs.effectsVolume && (!this.prefs.musicEnabled || !this.prefs.musicVolume))
    );
  }
  private get muted() {
    return this.prefs.muted || !!this.battle?.muted;
  }
  private stopBattleEffects() {
    const b = this.battle;
    if (b?.ambience) {
      b.ambience.pause();
      b.ambience.remove();
      b.ambience = undefined;
    }
    for (const effect of this.effects) {
      if (!effect.dataset.effect?.startsWith('battle-')) continue;
      effect.pause();
      effect.remove();
      this.effects.delete(effect);
    }
  }
  /** The crowd loop is independent of the four transient effects slots. */
  private syncAmbience() {
    const b = this.battle;
    if (!b || b.score !== 'battle') return;
    if (b.paused || this.muted || !this.prefs.effectsVolume || this.sceneSuspended) {
      b.ambience?.pause();
      return;
    }
    if (!b.ambience) {
      const id = 'WAVELOOP/50000.WAV',
        url = assetUrl(this.pack, id);
      if (!url) return;
      const loop = new Audio(url);
      loop.loop = true;
      loop.dataset.testid = 'original-effect';
      loop.dataset.effect = 'battle-ambience';
      loop.dataset.recording = id;
      document.body.append(loop);
      b.ambience = loop;
    }
    const loop = b.ambience;
    loop.volume = 0.35 * this.prefs.effectsVolume;
    // Autoplay rejection can be retried by the next user gesture.
    if (loop.paused) void loop.play().catch(() => {});
  }
  suspendMusic() {
    this.sceneSuspended++;
    this.sync();
    let released = false;
    return () => {
      if (!released) {
        released = true;
        this.sceneSuspended--;
        this.sync();
      }
    };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private emit = () => {
    for (const listener of this.listeners) listener();
  };
  configure(pack: OriginalAssets | null, prefs: AudioPreferences, scene: 'menu' | 'campaign') {
    this.pack = pack;
    this.prefs = prefs;
    this.scene = scene;
    this.sync();
    this.emit();
  }
  unlock = () => {
    this.unlocked = true;
    this.sync();
    this.emit();
  };
  private audible() {
    return (
      this.sceneSuspended === 0 &&
      this.prefs.musicEnabled &&
      !this.muted &&
      this.prefs.musicVolume > 0
    );
  }
  private sync() {
    for (const effect of this.effects) effect.volume = this.muted ? 0 : this.prefs.effectsVolume;
    if (!this.unlocked || !this.pack) return;
    this.syncAmbience();
    const b = this.battle,
      musicMap = this.pack.music;
    if (b?.score === 'silent') {
      this.detachMusic();
      return;
    }
    const id =
      b?.score === 'battle'
        ? musicMap.battle
        : b?.score === 'victory'
          ? musicMap.victory?.[b.variant % musicMap.victory.length]
          : b?.score === 'defeat'
            ? musicMap.combatDefeat
            : this.scene === 'menu'
              ? this.pack.music.menu
              : this.prefs.campaignTrack === 'default'
                ? this.pack.music.campaign
                : this.prefs.campaignTrack;
    const url = id && assetUrl(this.pack, id);
    if (!id || !url) {
      this.detachMusic();
      this.error = `Original recording ${id ?? b?.score} is unavailable. Run the original asset import.`;
      return;
    }
    if (!this.music) {
      const music = new Audio();
      this.music = music;
      music.preload = 'auto';
      music.hidden = true;
      music.dataset.testid = 'original-music';
      music.addEventListener('playing', this.emit);
      music.addEventListener('pause', this.emit);
      music.addEventListener('error', () => {
        if (this.music !== music) return;
        this.starting = false;
        this.error = `Unable to load original ${this.current}. Check the asset import and retry playback.`;
        this.emit();
      });
      document.body.append(music);
    }
    const music = this.music;
    music.loop = !b || b.score === 'battle';
    if (id !== this.current) {
      this.request++;
      this.starting = false;
      music.pause();
      this.current = id;
      this.error = '';
      music.src = url;
      music.dataset.track = id;
      music.load();
    }
    music.volume = this.muted || !this.prefs.musicEnabled ? 0 : this.prefs.musicVolume;
    if (!this.audible()) {
      this.request++;
      this.starting = false;
      music.pause();
      return;
    }
    // Same recording does not mean it is playing: resume after mute, zero volume,
    // an explicit Off setting, or a browser autoplay rejection.
    if (!music.paused || this.starting || (!music.loop && music.ended)) return;
    if (music.error) music.load();
    this.starting = true;
    const request = ++this.request;
    void music
      .play()
      .then(() => {
        if (request !== this.request) return;
        this.starting = false;
        this.error = '';
        if (!this.audible()) music.pause();
        this.emit();
      })
      .catch((error: unknown) => {
        if (request !== this.request) return;
        this.starting = false;
        if (error instanceof DOMException && error.name === 'AbortError') return;
        this.error =
          error instanceof DOMException && error.name === 'NotAllowedError'
            ? 'Playback is waiting for a click or key press. Use Resume playback to try again.'
            : `Unable to play original ${id}. Check the imported recording and retry playback.`;
        this.emit();
      });
  }
  effect(kind: AudioEffect) {
    const id = this.pack?.effects[kind];
    return id ? this.recording(id, kind) : undefined;
  }
  /** Original scene cues share the existing effects channel and live mute/volume controls. */
  recording(id: string, kind = 'cinematic', onFinished?: () => void) {
    if (!this.unlocked || !this.pack || this.muted || this.prefs.effectsVolume === 0) return;
    const url = id ? assetUrl(this.pack, id) : undefined;
    if (!url) return;
    if (this.effects.size >= 4) {
      const old = this.effects.values().next().value;
      if (old) {
        old.pause();
        old.remove();
        this.effects.delete(old);
      }
    }
    const audio = new Audio(url);
    audio.volume = this.prefs.effectsVolume;
    audio.dataset.testid = 'original-effect';
    audio.dataset.effect = kind;
    audio.dataset.recording = id;
    document.body.append(audio);
    this.effects.add(audio);
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      audio.pause();
      this.effects.delete(audio);
      audio.remove();
    };
    const finish = () => {
      if (finished) return;
      done();
      onFinished?.();
    };
    audio.addEventListener('ended', finish, { once: true });
    audio.addEventListener('error', finish, { once: true });
    void audio
      .play()
      .then(() => {
        if (finished || !this.effects.has(audio)) audio.pause();
      })
      .catch(finish);
    // A listener can sample the actual voice position without starting another player.
    return Object.assign(done, {
      elapsedMs: () => (finished || audio.paused || !audio.volume ? 0 : audio.currentTime * 1000),
    });
  }
  get status() {
    return {
      unlocked: this.unlocked,
      track: this.current,
      playing: !!this.music && !this.music.paused,
      volume: this.music?.volume ?? 0,
      muted: this.muted,
      battleLocked: this.battleLocked,
      musicEnabled: this.prefs.musicEnabled,
      error: this.error,
    };
  }
  destroy() {
    this.stopBattleEffects();
    this.battle = undefined;
    this.detachMusic();
    for (const effect of this.effects) {
      effect.pause();
      effect.remove();
    }
    this.effects.clear();
    this.unlocked = false;
    this.emit();
  }
}
export const originalAudio = new OriginalAudio();
