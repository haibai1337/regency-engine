import { useEffect, useRef } from 'react';
import { statusTextCanvas, statusTextWidth, type StatusArt } from './character-status-art';

export function SierraText({
  art,
  text,
  selector = 2,
  color = 31,
  native = false,
  x,
  y,
  align = 'left',
  maxWidth,
  spaceWidth = 368,
  spaceHeight = 436,
  fit = false,
}: {
  art: StatusArt;
  text: string;
  selector?: number;
  color?: number;
  native?: boolean;
  x: number;
  y: number;
  align?: 'left' | 'right' | 'center';
  maxWidth?: number;
  spaceWidth?: number;
  spaceHeight?: number;
  fit?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  if (fit && maxWidth)
    while (selector > 0 && statusTextWidth(art, text, selector) > maxWidth) selector--;
  const width = statusTextWidth(art, text, selector);
  const height = art.fonts.get(selector)!.height;
  const displayWidth = Math.min(width, maxWidth ?? width);
  useEffect(() => {
    const canvas = ref.current!;
    const source = statusTextCanvas(art, text, selector, color, native);
    canvas.width = source.width;
    canvas.height = source.height;
    canvas.getContext('2d')!.drawImage(source, 0, 0);
  }, [art, text, selector, color, native]);
  return (
    <canvas
      ref={ref}
      aria-label={text}
      role="img"
      className="status-text"
      style={{
        left: `${((x - (align === 'right' ? displayWidth : align === 'center' ? displayWidth / 2 : 0)) / spaceWidth) * 100}%`,
        top: `${(y / spaceHeight) * 100}%`,
        width: `${(displayWidth / spaceWidth) * 100}%`,
        height: `${(height / spaceHeight) * 100}%`,
      }}
    />
  );
}

export function sierraParagraphLines(art: StatusArt, text: string, width: number, height: number) {
  for (const selector of [3, 2, 1, 0]) {
    const lines: string[] = [];
    let line = '';
    for (const word of text.split(/\s+/).filter(Boolean)) {
      if (line && statusTextWidth(art, line + ' ' + word, selector) > width) {
        lines.push(line);
        line = word;
      } else line += (line ? ' ' : '') + word;
    }
    if (line) lines.push(line);
    const step = art.fonts.get(selector)!.height + 1;
    if (lines.length * step <= height || selector === 0) return { lines, selector, step };
  }
  return { lines: [], selector: 3, step: 1 };
}

/** Shared native-font rectangle for Inventory descriptions and later contextual lists. */
export function SierraParagraph({
  art,
  text,
  x,
  y,
  width,
  height,
  color = 175,
  spaceWidth = 392,
  spaceHeight = 348,
}: {
  art: StatusArt;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: number;
  spaceWidth?: number;
  spaceHeight?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    const layout = sierraParagraphLines(art, text, width, height);
    layout.lines.forEach((line, index) =>
      ctx.drawImage(statusTextCanvas(art, line, layout.selector, color), 0, index * layout.step),
    );
  }, [art, text, width, height, color]);
  return (
    <canvas
      ref={ref}
      className="status-text"
      role="img"
      aria-label={text}
      style={{
        left: `${(x / spaceWidth) * 100}%`,
        top: `${(y / spaceHeight) * 100}%`,
        width: `${(width / spaceWidth) * 100}%`,
        height: `${(height / spaceHeight) * 100}%`,
      }}
    />
  );
}
