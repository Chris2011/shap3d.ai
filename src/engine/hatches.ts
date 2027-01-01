import * as THREE from 'three';

/**
 * Hatch patterns for section cuts: one tile each, repeated over the cut – drawn dark on white, so the cut's grey shows
 * through (the tile multiplies the colour). A tile is `size` metres wide in the model.
 */
export const HATCHES = ['solid', 'diagonal', 'cross', 'concrete', 'insulation', 'earth'] as const;
export type HatchId = (typeof HATCHES)[number];

/** pixels per tile – lines stay sharp enough up close, and the GPU's mipmaps soften them from far away */
const TILE = 64;
const LINE = '#262a30';

/** how each pattern is drawn on its tile; lines that leave the tile go on at its other side */
const DRAW: Record<Exclude<HatchId, 'solid'>, (context: CanvasRenderingContext2D) => void> = {
  diagonal: (context) => {
    for (const offset of [-TILE, 0, TILE]) {
      context.moveTo(offset, TILE);
      context.lineTo(offset + TILE, 0);
    }
  },
  cross: (context) => {
    DRAW.diagonal(context);
    for (const offset of [-TILE, 0, TILE]) {
      context.moveTo(offset, 0);
      context.lineTo(offset + TILE, TILE);
    }
  },
  // gravel and small stones, set by hand so every tile matches
  concrete: (context) => {
    for (const [x, y] of [
      [8, 10],
      [40, 6],
      [22, 30],
      [52, 36],
      [12, 50],
      [36, 54],
    ]) {
      context.moveTo(x + 1.6, y);
      context.arc(x, y, 1.6, 0, Math.PI * 2);
    }
    for (const [x, y, turn] of [
      [28, 14, 0.4],
      [10, 32, 2.1],
      [48, 54, 1.2],
    ]) {
      for (let corner = 0; corner <= 3; corner++) {
        const angle = turn + (corner * Math.PI * 2) / 3;
        context[corner ? 'lineTo' : 'moveTo'](x + Math.cos(angle) * 5, y + Math.sin(angle) * 5);
      }
    }
  },
  // the soft insulation's loops
  insulation: (context) => {
    for (let x = 0; x <= TILE; x += TILE / 4) {
      context.moveTo(x, TILE);
      context.bezierCurveTo(x - TILE / 4, TILE * 0.4, x + TILE / 2, TILE * 0.4, x + TILE / 4, TILE);
      context.moveTo(x + TILE / 8, 0);
      context.bezierCurveTo(x + TILE / 4, TILE * 0.25, x, TILE * 0.25, x + TILE / 8, 0);
    }
  },
  // soil: short strokes, three in a row
  earth: (context) => {
    for (const [x, y] of [
      [6, 18],
      [38, 50],
    ]) {
      for (let stroke = 0; stroke < 3; stroke++) {
        context.moveTo(x + stroke * 6, y + 8);
        context.lineTo(x + stroke * 6 + 8, y);
      }
    }
  },
};

const made = new Map<HatchId, THREE.CanvasTexture>();

/** the pattern's tile as a repeating texture (made once); `null` for a plain fill */
export const hatchTexture = (id: HatchId): THREE.CanvasTexture | null => {
  const draw = id === 'solid' ? undefined : DRAW[id];
  if (!draw) {
    return null;
  }
  let texture = made.get(id);
  if (!texture) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = TILE;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, TILE, TILE);
    context.strokeStyle = LINE;
    context.lineWidth = 2;
    context.lineCap = 'round';
    context.beginPath();
    draw(context);
    context.stroke();
    texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    made.set(id, texture);
  }
  return texture;
};

/** a pattern id from a saved model, or a plain fill for one this version does not know */
export const hatchOf = (id: string | undefined): HatchId => ((HATCHES as readonly string[]).includes(id ?? '') ? (id as HatchId) : 'solid');

/** the pattern a cut through a material shows: its own, or the one the model has for all */
export const cutHatch = (material: { hatch?: string } | undefined, ofModel: string | undefined): HatchId =>
  hatchOf(material?.hatch ?? ofModel);
