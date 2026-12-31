import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  hasBrakeKey,
  lampLit,
  stations,
  voyageNotes,
  type SeawardState,
} from '../../../packages/core/seaward';
import { below, grid } from '../../../packages/core/seaward-world';
import type { AdventureView } from '../../../packages/rendering/adventure-view';
import { adventureKeys } from '../../../packages/rendering/adventure-keys';
import { originalAudio } from './audio';
import { MerraLetter } from './SeawardLetters';

type Metrics = ReturnType<AdventureView['metrics']>;
const beats = [0, 340, 680, 1680, 2020];
const cues: Record<string, string> = {
  bell: 'WAVE/2001.WAV',
  boot: 'WAVE/9010.WAV',
  gate: 'WAVE00/8223.WAV',
  crane: 'WAVE00/8223.WAV',
  door: 'WAVE/2010.WAV',
  bolt: 'WAVE/9010.WAV',
  winch: 'WAVE/2010.WAV',
  pilot: 'WAVE/9010.WAV',
  skiff: 'WAVE/2010.WAV',
};
export function SeawardOverlay({
  metrics,
  view,
  busy,
  retry,
  error,
}: {
  metrics: Metrics;
  view: AdventureView;
  busy: boolean;
  retry: () => void;
  error: string;
}) {
  const { reading, station, paused, state } = metrics;
  const h = state!.seaward!,
    p = state!.position;
  const cold = below(p.x),
    pos = grid(p);
  const knock =
    !paused && !h.freed && (cold ? pos.x >= 10 || pos.y >= 7 : pos.x >= 1 && pos.y === 1);
  const recent = h.log.at(-1);
  const [beat, beatAt] = useState(-1);
  const panel = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!reading) return;
    const cue = cues[reading.id];
    const stop = cue ? originalAudio.recording(cue, 'harbour') : undefined;
    return () => {
      stop?.();
    };
  }, [reading]);
  useEffect(() => {
    if (paused) return;
    let stop: (() => void) | undefined;
    const ambient = window.setInterval(
      () => {
        if (!document.hidden)
          stop = originalAudio.recording(cold ? 'WAVE/7035.WAV' : 'WAVE00/8223.WAV', 'harbour');
      },
      cold ? 6100 : 9800,
    );
    return () => {
      window.clearInterval(ambient);
      stop?.();
    };
  }, [paused, cold]);
  useEffect(() => {
    if (!knock) return;
    let active = true;
    const timers: number[] = [];
    const play = () => {
      timers.length = 0;
      beats.forEach((delay, i) =>
        timers.push(
          window.setTimeout(() => {
            if (!active || document.hidden) return;
            beatAt(i);
            originalAudio.recording('WAVE00/8220.WAV', 'harbour-tap');
          }, delay),
        ),
      );
      timers.push(window.setTimeout(() => beatAt(-1), 2440));
    };
    play();
    const loop = window.setInterval(play, 6500);
    return () => {
      active = false;
      timers.forEach(window.clearTimeout);
      window.clearInterval(loop);
    };
  }, [knock]);
  useLayoutEffect(() => {
    const d = panel.current;
    if (!d || !reading) return;
    d.showModal();
    return () => d.close();
  }, [reading]);
  const close = (answer = false) => {
    if (busy || (error && h.result)) return;
    panel.current?.close();
    view.closeReading(answer);
  };
  return (
    <>
      {knock && (
        <div className="sea-signal" aria-label="Three knocks, a pause, two knocks">
          {cold ? 'Iron on iron' : 'Under the boards'}
          {beats.map((v, i) => (
            <i className={beat === i ? 'lit' : ''} key={v} />
          ))}
        </div>
      )}
      {!paused && cold && recent?.id === 'prints' && pos.y === 5 && pos.x >= 11 && pos.x <= 14 && (
        <div role="status" className="sea-tracks">
          {recent.text}
        </div>
      )}
      {!paused && station && !metrics.melee && !metrics.pickup && (
        <button className="sea-action" onClick={() => view.interact()}>
          {adventureKeys.use} ·{' '}
          {station === 'bolt' && h.result
            ? 'Broken tackle'
            : station === 'bolt' && h.checked
              ? 'Pull red lever · final'
              : station === 'pilot' && lampLit(h)
                ? 'The pilot lamp'
                : station === 'skiff' && hasBrakeKey(h)
                  ? 'The bread basket'
                  : stations[station].label}
        </button>
      )}
      {reading && (
        <dialog
          ref={panel}
          className={
            'sea-note ' +
            ([
              'captain',
              'merra',
              'ferryman',
              'baker',
              'pilot',
              'terrace',
              'skiff',
              'flour',
              'tom',
              'gate',
              'chest',
              'boot',
              'crane',
              'bell',
              'bolt',
              'boat',
              'freight',
              'check',
            ].includes(reading.id)
              ? 'sea-vision'
              : '')
          }
          aria-label="Seaward encounter"
          onCancel={(e) => {
            e.preventDefault();
            close();
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key.toUpperCase() === adventureKeys.use && !e.repeat && !h.question) close();
          }}
        >
          <h2>{reading.title}</h2>
          <p>{reading.text}</p>
          {h.question === 'can-answer' && (
            <button onClick={() => close(true)}>Grain. And who pulled the ship?</button>
          )}
          {h.result && error ? (
            <>
              <p role="alert">{error}</p>
              <button disabled={busy} onClick={retry}>
                Retry save
              </button>
            </>
          ) : (
            <button disabled={busy} onClick={() => close()}>
              {busy ? 'Saving…' : h.question ? 'Say nothing' : 'Continue'}
            </button>
          )}
        </dialog>
      )}
    </>
  );
}

export function SeaJournal({ h }: { h: SeawardState }) {
  return (
    <section className="sea-notebook" aria-label="Voyage journal">
      <h2>Voyage journal</h2>
      <details className="sea-recap">
        <summary>The story so far</summary>
        {voyageNotes(h).map((text) => (
          <p key={text}>{text}</p>
        ))}
      </details>
      <details>
        <summary>Letter from Seaward</summary>
        <MerraLetter />
      </details>
      {h.log
        .slice()
        .reverse()
        .map((n) => (
          <details key={n.id}>
            <summary>{n.title}</summary>
            <p>{n.text}</p>
          </details>
        ))}
    </section>
  );
}
