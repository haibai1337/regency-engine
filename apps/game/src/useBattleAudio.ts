import { useLayoutEffect, useRef, useState } from 'react';
import type { ReviewMetrics } from '../../../packages/rendering/battlefield-view';
import { OriginalAudio, originalAudio } from './audio';
import { BattleAudioDirector } from './battle-audio';
import { loadOriginalAssets } from './original-assets';
import { loadSettings } from './storage';

export function useBattleAudio(
  metrics: ReviewMetrics | undefined,
  context: 'review' | 'campaign',
  ready = true,
) {
  const active = !!metrics?.combat;
  const director = useRef<BattleAudioDirector | undefined>(undefined);
  const [sound, setSound] = useState({
    muted: true,
    locked: true,
    error: '',
    toggleMute: () => {},
  });
  useLayoutEffect(() => {
    if (!active) return;
    // The development review runs outside App and has no music owner or
    // user-gesture listener. The campaign already supplies both.
    const standalone = context === 'review';
    const audio = standalone ? new OriginalAudio() : originalAudio;
    const scene = new BattleAudioDirector(audio);
    director.current = scene;
    let closed = false,
      loading = standalone,
      failure = '';
    const update = () => {
      const { muted, battleLocked, error } = audio.status;
      const locked = loading || !!failure || battleLocked;
      setSound({
        muted: locked || muted,
        locked,
        error:
          failure ||
          (loading
            ? 'Loading battle audio'
            : battleLocked
              ? 'Sound is disabled in Options.'
              : error),
        toggleMute: audio.toggleBattleMute,
      });
    };
    const unsubscribe = audio.subscribe(update);
    update();
    if (standalone) {
      window.addEventListener('pointerdown', audio.unlock, true);
      window.addEventListener('keydown', audio.unlock, true);
      if (navigator.userActivation?.hasBeenActive) audio.unlock();
      void loadOriginalAssets()
        .then((pack) => {
          if (closed) return;
          loading = false;
          audio.configure(pack, loadSettings(), 'campaign');
        })
        .catch(() => {
          if (closed) return;
          loading = false;
          failure =
            'Battle audio is unavailable. Check the original asset import and sound settings.';
          update();
        });
    }
    return () => {
      closed = true;
      unsubscribe();
      director.current = undefined;
      if (standalone) {
        window.removeEventListener('pointerdown', audio.unlock, true);
        window.removeEventListener('keydown', audio.unlock, true);
        audio.destroy();
      } else scene.release();
    };
  }, [active, context]);
  useLayoutEffect(() => {
    // A campaign first initializes its field at tick zero, then restores the
    // saved replay. Establish the audio cursor from the restored frame.
    if (ready && metrics?.combat) director.current?.update(metrics.combat, metrics.paused);
  }, [metrics, context, ready]);
  return sound;
}
