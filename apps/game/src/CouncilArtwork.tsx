import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import {
  advisorFrame,
  drawAdvisor,
  frameWidth,
  frameHeight,
  restingPose,
  settleAdvisor,
  prepareCourt,
  preparedCourt,
  type AdvisorAtlas,
  type AdvisorPose,
  type Court,
  type Introduction,
  type PaintedCourt,
} from './council-art';

export function usePaintedCourt(court: Court) {
  const [ready, setReady] = useState<{ court: Court; scene?: PaintedCourt } | undefined>(() => {
    const scene = preparedCourt(court);
    return scene && { court, scene };
  });
  useEffect(() => {
    if (ready?.court === court) return;
    let cancelled = false;
    void prepareCourt(court).then((scene) => {
      if (!cancelled) setReady({ court, scene });
    });
    return () => {
      cancelled = true;
    };
  }, [court, ready]);
  return ready?.court === court ? ready : undefined;
}

function position(x: number, y: number, width: number, height: number): CSSProperties {
  return {
    left: x / 6.4 + '%',
    top: y / 4.8 + '%',
    width: width / 6.4 + '%',
    height: height / 4.8 + '%',
  };
}

function Cel({
  sheet,
  atlas,
  index,
  label,
  style,
  voice,
  intro,
  paused,
  flameMs,
}: {
  sheet: HTMLImageElement;
  atlas?: AdvisorAtlas;
  index: number;
  label?: string;
  style: CSSProperties;
  voice?: string;
  intro?: Introduction;
  paused: boolean;
  flameMs?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const pose = useRef<AdvisorPose | undefined>(undefined);
  const width = flameMs ? 192 : frameWidth;
  const height = flameMs ? 384 : frameHeight;
  useLayoutEffect(() => {
    const canvas = ref.current!;
    const context = canvas.getContext('2d')!;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const from = pose.current;
    const start = performance.now();
    let last = -1;
    let request = 0;
    function draw(now: number) {
      const ms = Math.max(0, now - start);
      const still = paused || motion.matches;
      if (!still && !document.hidden) request = requestAnimationFrame(draw);
      if (atlas) {
        let next = restingPose;
        if (!still) {
          next = intro
            ? advisorFrame(index, intro.elapsedMs(), voice ?? '')
            : advisorFrame(index, ms);
          if (from) next = settleAdvisor(from, next, ms);
        }
        drawAdvisor(context, sheet, atlas, next, pose.current);
        pose.current = next;
        return;
      }
      if (!flameMs) return;
      const frame = still ? 0 : (Math.floor(ms / flameMs) + index * 3) % 8;
      if (last === frame) return;
      last = frame;
      canvas.dataset.frame = String(frame);
      // Integer texel coordinates keep each pose registered even on fractional CSS pixels.
      context.clearRect(0, 0, width, height);
      context.drawImage(
        sheet,
        (frame % 4) * width,
        Math.floor(frame / 4) * height,
        width,
        height,
        0,
        0,
        width,
        height,
      );
    }
    function sync() {
      cancelAnimationFrame(request);
      draw(performance.now());
    }
    sync();
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      cancelAnimationFrame(request);
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [sheet, atlas, height, width, index, voice, intro, paused, flameMs]);
  return (
    <canvas
      aria-hidden="true"
      ref={ref}
      width={width}
      height={height}
      className={flameMs ? 'original-council-figure torch' : 'original-council-figure'}
      data-advisor-role={label}
      data-speaking={intro ? true : undefined}
      style={style}
    />
  );
}

export function CouncilArtwork({
  scene,
  roles,
  speaker,
  paused,
  flameMs,
}: {
  scene: PaintedCourt;
  roles: { label: string }[];
  speaker: Introduction | null;
  paused: boolean;
  flameMs: number;
}) {
  const torch = scene.torch;
  return (
    <div className="painted-council" aria-hidden="true">
      <img className="original-council-background" src={scene.room.src} alt="" draggable={false} />
      {torch &&
        [38, 602].map((x, i) => (
          <div className="council-brazier" style={position(x - 39, 219, 78, 156)} key={x}>
            <Cel
              sheet={torch}
              index={i}
              style={{ width: '100%', height: '100%' }}
              flameMs={flameMs}
              paused={paused}
            />
          </div>
        ))}
      {scene.actors.map(({ cx, foot, span }, index) => (
        <i
          key={cx}
          className="council-cast-shadow"
          data-hem={index === 2 && scene.court !== 'dwarf' ? true : undefined}
          style={position(cx - span, foot - 15, span * 2, 26)}
        />
      ))}
      {scene.actors.map(({ sheet, file, atlas, x, y, width, height }) => (
        <i
          key={'shadow-' + file}
          className="council-figure-shadow"
          style={{
            ...position(x, y, width, height),
            backgroundImage: 'url("' + sheet.src + '")',
            backgroundSize:
              (atlas.width / frameWidth) * 100 + '% ' + (atlas.height / frameHeight) * 100 + '%',
          }}
        />
      ))}
      {scene.actors.map(({ sheet, file, atlas, x, y, width, height }, index) => {
        const intro = speaker?.index === index && !paused ? speaker : undefined;
        return (
          <Cel
            key={file}
            index={index}
            label={roles[index]!.label}
            sheet={sheet}
            atlas={atlas}
            style={position(x, y, width, height)}
            intro={intro}
            voice={intro && scene.voice[intro.recording]}
            paused={paused}
          />
        );
      })}
    </div>
  );
}
