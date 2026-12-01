import * as THREE from 'three';

/**
 * Lettering for the room - section signs, the suggestion box's plate, the note
 * on an empty shelf - drawn on a canvas once and cached by its content.
 *
 * Not drei's `Text`: that fetches its default font from a Google CDN on first
 * render, so every label in the room was blank offline. The app's serif is a
 * stack of system faces (Iowan, Palatino, Georgia), so a canvas can use it
 * immediately with nothing to download, and the room's lettering matches the
 * interface's.
 */

const SERIF = "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, 'Times New Roman', serif";

export type PlaqueStyle = 'sign' | 'brass' | 'card';

const CACHE = new Map<string, THREE.CanvasTexture>();

/** Largest font size, from `max` down, at which `text` fits in `width`. */
const fit = (
  context: CanvasRenderingContext2D,
  text: string,
  width: number,
  max: number,
  weight: string,
  spacing: number,
): number => {
  let size = max;
  for (; size > 10; size -= 2) {
    context.font = `${weight} ${size}px ${SERIF}`;
    const measured =
      context.measureText(text).width + spacing * size * Math.max(0, text.length - 1);
    if (measured <= width) break;
  }
  return size;
};

/** Canvas `letterSpacing` is not everywhere yet; spacing letters by hand is. */
const drawSpaced = (
  context: CanvasRenderingContext2D,
  text: string,
  centreX: number,
  y: number,
  spacing: number,
) => {
  if (spacing === 0) {
    context.textAlign = 'center';
    context.fillText(text, centreX, y);
    return;
  }
  const size = Number.parseFloat(context.font.split('px')[0]!.split(' ').pop()!);
  const gap = spacing * size;
  const widths = [...text].map((char) => context.measureText(char).width);
  const total = widths.reduce((sum, w) => sum + w, 0) + gap * (text.length - 1);
  let x = centreX - total / 2;
  context.textAlign = 'left';
  [...text].forEach((char, index) => {
    context.fillText(char, x, y);
    x += widths[index]! + gap;
  });
};

const roundedRect = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) => {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
};

/**
 * A plaque. `aspect` is width over height of the surface it will be stretched
 * onto, so the lettering is never squashed.
 *
 * - `sign`: dark board, brass rule, brass capitals. Section signs.
 * - `brass`: a brass plate with the lettering cut into it. Small labels.
 * - `card`: cream card, a heading and a line of body text. Notes.
 */
export const plaqueTexture = (
  style: PlaqueStyle,
  title: string,
  aspect: number,
  body?: string,
): THREE.CanvasTexture => {
  const key = `${style}|${aspect.toFixed(3)}|${title}|${body ?? ''}`;
  const cached = CACHE.get(key);
  if (cached) return cached;

  const width = 1024;
  const height = Math.max(64, Math.round(width / aspect));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.textBaseline = 'middle';

  if (style === 'sign') {
    const board = context.createLinearGradient(0, 0, 0, height);
    board.addColorStop(0, '#2e2117');
    board.addColorStop(1, '#1c140d');
    context.fillStyle = board;
    context.fillRect(0, 0, width, height);
    context.strokeStyle = '#b8914a';
    context.lineWidth = Math.max(3, height * 0.035);
    const inset = height * 0.12;
    roundedRect(context, inset, inset, width - inset * 2, height - inset * 2, height * 0.06);
    context.stroke();

    const label = title.toUpperCase();
    const spacing = 0.16;
    const size = fit(context, label, width - inset * 4, height * 0.5, '600', spacing);
    context.font = `600 ${size}px ${SERIF}`;
    context.fillStyle = '#e3c27c';
    drawSpaced(context, label, width / 2, height / 2 + size * 0.04, spacing);
  } else if (style === 'brass') {
    const plate = context.createLinearGradient(0, 0, width, height);
    plate.addColorStop(0, '#d9b467');
    plate.addColorStop(0.5, '#b8904a');
    plate.addColorStop(1, '#d3ad60');
    context.fillStyle = plate;
    context.fillRect(0, 0, width, height);
    context.strokeStyle = 'rgba(70,45,15,0.6)';
    context.lineWidth = Math.max(2, height * 0.04);
    context.strokeRect(height * 0.08, height * 0.08, width - height * 0.16, height - height * 0.16);

    const lines = [title, body].filter((line): line is string => Boolean(line));
    const lineHeight = height / (lines.length + 0.6);
    lines.forEach((line, index) => {
      const size = fit(
        context,
        line,
        width * 0.84,
        lineHeight * (index === 0 ? 0.62 : 0.48),
        '600',
        0.04,
      );
      context.font = `600 ${size}px ${SERIF}`;
      const y = lineHeight * (index + 0.8);
      // Cut into the metal: a dark stroke with a highlight just below it.
      context.fillStyle = 'rgba(255,240,200,0.45)';
      drawSpaced(context, line, width / 2, y + 2, 0.04);
      context.fillStyle = '#3a2610';
      drawSpaced(context, line, width / 2, y, 0.04);
    });
  } else {
    context.fillStyle = '#efe4cc';
    context.fillRect(0, 0, width, height);
    context.strokeStyle = 'rgba(120,90,60,0.35)';
    context.lineWidth = 3;
    context.strokeRect(14, 14, width - 28, height - 28);

    const titleSize = fit(context, title, width * 0.84, height * 0.16, '600', 0);
    context.font = `600 ${titleSize}px ${SERIF}`;
    context.fillStyle = '#3b2a1d';
    context.textAlign = 'center';
    context.fillText(title, width / 2, height * (body ? 0.32 : 0.5));

    if (body) {
      const bodySize = Math.round(titleSize * 0.62);
      context.font = `400 ${bodySize}px ${SERIF}`;
      context.fillStyle = '#6b5540';
      // Greedy word wrap: notes are a sentence or two.
      const words = body.split(/\s+/);
      const rows: string[] = [];
      let row = '';
      for (const word of words) {
        const next = row ? `${row} ${word}` : word;
        if (context.measureText(next).width > width * 0.8 && row) {
          rows.push(row);
          row = word;
        } else row = next;
      }
      if (row) rows.push(row);
      rows.forEach((line, index) => {
        context.fillText(line, width / 2, height * 0.55 + index * bodySize * 1.3);
      });
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  CACHE.set(key, texture);
  return texture;
};
