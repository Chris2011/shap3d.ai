// Matching a photo: the photo over the 3D view, its lines and points to drag, and the camera that follows them. The
// photo stays shown – to trace over it – until the camera moves; the lines only while the match tool is on.
// Photo and lines are saved with the model (plugin data), so opening it and undo bring them back.
import { reactive } from 'vue';
import type { Editor } from '../../../src/engine/editor';
import type { Overlay } from '../../../src/engine/overlay';
import { solveMatch, type Line2, type MatchCamera, type MatchInput, type Point2 } from './matchMath';
import { pluginContext } from './runtime';

/** longest side of the photo kept in the model (px) – larger ones are scaled down, the file stays small */
const PHOTO_LIMIT = 2048;

/** what the model keeps */
interface SavedMatch {
  /** data URL */
  image: string;
  input: MatchInput;
}

export interface PhotoMatch {
  image: HTMLImageElement;
  input: MatchInput;
  camera: MatchCamera | null;
  /** the camera as it was set, to notice when the user moves it */
  applied: number[] | null;
}

/** what the panel shows */
let shared: { loaded: boolean; length: number; opacity: number; solved: boolean } | null = null;
/** made on first use – at import the plugin does not have the app's Vue yet */
export const useMatchState = () => (shared ??= reactive({ loaded: false, length: 1, opacity: 0.5, solved: false }));
let photo: PhotoMatch | null = null;
/** the photo being matched, if any */
export const currentPhoto = () => photo;

/** lines that make a box corner in the middle of the photo – a start to drag onto the real edges */
const startingInput = (width: number, height: number): MatchInput => {
  const at = (x: number, y: number): Point2 => [x * width, y * height];
  const line = (a: Point2, b: Point2): Line2 => [a, b];
  return {
    red: [line(at(0, -0.05), at(0.3, 0)), line(at(0, 0.3), at(0.3, 0.2))],
    green: [line(at(0, -0.05), at(-0.3, 0)), line(at(0, 0.3), at(-0.3, 0.2))],
    origin: at(0, 0.3),
    lengthPoint: at(0.15, 0.25),
    length: useMatchState().length,
  };
};

/** the handles to drag, with their colours – the same point arrays as in the input, changed in place */
export const handlesOf = (input: MatchInput) => [
  ...input.red.flat().map((point) => ({ point, colour: '#d6336c' })),
  ...input.green.flat().map((point) => ({ point, colour: '#2f9e44' })),
  { point: input.origin, colour: '#f59f00' },
  { point: input.lengthPoint, colour: '#1c7ed6' },
];

/** photo pixels (from its centre) ↔ view pixels: fitted into the view, centred, turned by the camera's roll */
const layout = (editor: Editor) => {
  const [width, height] = [editor.viewer.width, editor.viewer.height];
  const image = photo!.image;
  const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
  const roll = photo!.camera?.roll ?? 0;
  const [cos, sin] = [Math.cos(roll), Math.sin(roll)];
  return {
    width,
    height,
    scale,
    roll,
    toView: ([x, y]: Point2): Point2 => [width / 2 + scale * (x * cos - y * sin), height / 2 + scale * (x * sin + y * cos)],
    toPhoto: ([x, y]: Point2): Point2 => {
      const [dx, dy] = [(x - width / 2) / scale, (y - height / 2) / scale];
      return [dx * cos + dy * sin, -dx * sin + dy * cos];
    },
  };
};

const cameraKey = (editor: Editor) => {
  const state = editor.viewer.rig.getState();
  return [...state.position, ...state.target, state.fov];
};

/** works out the camera from the lines and sets it – false when the lines give none */
export const applyMatch = (editor: Editor) => {
  if (!photo) {
    return false;
  }
  photo.input.length = useMatchState().length;
  photo.camera = solveMatch(photo.input);
  useMatchState().solved = !!photo.camera;
  if (photo.camera) {
    const { position, forward, focal } = photo.camera;
    const { height, scale } = layout(editor);
    const fov = (2 * Math.atan(height / (2 * focal * scale)) * 180) / Math.PI;
    const target = position.map((value, index) => value + forward[index] * 10);
    editor.viewer.rig.applyState({ position, target, fov, ortho: false }, false);
    photo.applied = cameraKey(editor);
  }
  editor.redraw();
  return !!photo.camera;
};

/** keeps photo and lines in the model – one undo step (after loading, a drag, a new length, removing) */
export const saveMatch = (editor: Editor) => {
  const saved: SavedMatch | undefined = photo ? { image: photo.image.src, input: structuredClone(photo.input) } : undefined;
  editor.commit('photogrammetry.undo.match', () => pluginContext().data.setModel(saved));
};

const decoded = async (url: string) => {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
};

export const loadPhoto = async (editor: Editor, file: Blob) => {
  const original = URL.createObjectURL(file);
  let image: HTMLImageElement;
  try {
    const picture = await decoded(original);
    // drawn again – at most PHOTO_LIMIT – as the data URL the model keeps
    const scale = Math.min(1, PHOTO_LIMIT / Math.max(picture.naturalWidth, picture.naturalHeight));
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [Math.round(picture.naturalWidth * scale), Math.round(picture.naturalHeight * scale)];
    canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
    image = await decoded(canvas.toDataURL('image/jpeg', 0.9));
  } finally {
    URL.revokeObjectURL(original);
  }
  photo = { image, input: startingInput(image.naturalWidth, image.naturalHeight), camera: null, applied: null };
  useMatchState().loaded = true;
  applyMatch(editor);
  saveMatch(editor);
};

const forgetPhoto = (editor: Editor) => {
  photo = null;
  Object.assign(useMatchState(), { loaded: false, solved: false });
  editor.redraw();
};

export const removePhoto = (editor: Editor) => {
  forgetPhoto(editor);
  saveMatch(editor);
};

/** the photo the model is decoding now – so it is decoded once */
let decoding = '';

/**
 * Follows what the model keeps: another model opened, an undo or redo. Changed lines hide the photo until the match
 * tool sets the camera again.
 */
export const syncWithModel = (editor: Editor) => {
  const saved = pluginContext().data.getModel<SavedMatch>();
  const state = useMatchState();
  if (!saved) {
    if (photo) {
      forgetPhoto(editor);
    }
    return;
  }
  if (photo?.image.src === saved.image) {
    if (JSON.stringify(saved.input) !== JSON.stringify(photo.input)) {
      photo.input = structuredClone(saved.input);
      photo.camera = solveMatch(photo.input);
      photo.applied = null;
      Object.assign(state, { length: saved.input.length, solved: !!photo.camera });
    }
    return;
  }
  if (decoding === saved.image) {
    return;
  }
  decoding = saved.image;
  decoded(saved.image)
    .then((image) => {
      if (decoding !== saved.image) {
        return;
      }
      photo = { image, input: structuredClone(saved.input), camera: solveMatch(saved.input), applied: null };
      Object.assign(state, { loaded: true, length: saved.input.length, solved: !!photo.camera });
      editor.redraw();
    })
    .catch(() => undefined)
    .finally(() => {
      if (decoding === saved.image) {
        decoding = '';
      }
    });
};

/** draws the photo while the camera is where the match set it */
export const drawPhoto = (overlay: Overlay, editor: Editor) => {
  syncWithModel(editor);
  if (!photo?.applied || cameraKey(editor).some((value, index) => Math.abs(value - photo!.applied![index]) > 1e-6)) {
    return;
  }
  const { toView, scale, roll } = layout(editor);
  const context = overlay.context;
  const [x, y] = toView([0, 0]);
  context.save();
  context.globalAlpha = useMatchState().opacity;
  context.translate(x, y);
  context.rotate(roll);
  context.drawImage(
    photo.image,
    (-photo.image.naturalWidth * scale) / 2,
    (-photo.image.naturalHeight * scale) / 2,
    photo.image.naturalWidth * scale,
    photo.image.naturalHeight * scale,
  );
  context.restore();
};

/** the lines through to where they meet the photo's edge, and the handles – for the match tool */
export const drawHandles = (overlay: Overlay, editor: Editor, active: Point2 | null) => {
  if (!photo) {
    return;
  }
  const { toView } = layout(editor);
  const context = overlay.context;
  for (const { point, colour } of handlesOf(photo.input)) {
    const [x, y] = toView(point);
    context.beginPath();
    context.arc(x, y, point === active ? 7 : 5, 0, Math.PI * 2);
    context.fillStyle = colour;
    context.fill();
    context.strokeStyle = '#fff';
    context.lineWidth = 1.5;
    context.stroke();
  }
  const lines: [Line2, string][] = [
    ...photo.input.red.map((line) => [line, '#d6336c'] as [Line2, string]),
    ...photo.input.green.map((line) => [line, '#2f9e44'] as [Line2, string]),
  ];
  for (const [[a, b], colour] of lines) {
    const [[ax, ay], [bx, by]] = [toView(a), toView(b)];
    // drawn on past the handles, so it shows where it heads
    const [dx, dy] = [bx - ax, by - ay];
    context.beginPath();
    context.moveTo(ax - dx * 3, ay - dy * 3);
    context.lineTo(bx + dx * 3, by + dy * 3);
    context.strokeStyle = colour;
    context.lineWidth = 1.5;
    context.setLineDash([6, 4]);
    context.stroke();
    context.setLineDash([]);
  }
};

/** the handle under a view point (within 10 px) */
export const handleAt = (editor: Editor, view: Point2) => {
  if (!photo) {
    return null;
  }
  const { toView } = layout(editor);
  let best: Point2 | null = null;
  let bestDistance = 10;
  for (const { point } of handlesOf(photo.input)) {
    const [x, y] = toView(point);
    const distance = Math.hypot(x - view[0], y - view[1]);
    if (distance < bestDistance) {
      [best, bestDistance] = [point, distance];
    }
  }
  return best;
};

/** moves a handle to a view point and sets the camera again */
export const dragHandle = (editor: Editor, handle: Point2, view: Point2) => {
  const [x, y] = layout(editor).toPhoto(view);
  handle[0] = x;
  handle[1] = y;
  applyMatch(editor);
};
