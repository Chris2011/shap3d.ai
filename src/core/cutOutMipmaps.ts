/**
 * Smaller versions of a picture with holes – hair, leaves, lace – for seeing it from afar. Made the usual way the edges
 * blur away: a lone hair becomes a pale grey that is cut off altogether, and the tree goes bald. Here every part of the
 * picture keeps as much filled as it has in full size, and what is see-through lends no colour to what is not.
 */
export interface Pixels {
  width: number;
  height: number;
  /** red, green, blue, opacity – 0 … 255 each */
  data: Uint8ClampedArray;
}

/** below this a pixel is cut out (the materials' alphaTest) */
const CUT = 128;
/** the picture is looked at in so many parts each way – a thin strand beside a full one keeps its own share */
const PARTS = 8;

const halved = ({ width, height, data }: Pixels): Pixels => {
  const [w, h] = [Math.max(1, width >> 1), Math.max(1, height >> 1)];
  const half = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let opacity = 0;
      for (let k = 0; k < 4; k++) {
        const at = (Math.min(height - 1, y * 2 + (k >> 1)) * width + Math.min(width - 1, x * 2 + (k & 1))) * 4;
        // a trace for empty places too, so an empty part keeps a colour
        const weight = data[at + 3] + 0.01;
        r += data[at] * weight;
        g += data[at + 1] * weight;
        b += data[at + 2] * weight;
        opacity += weight;
      }
      const to = (y * w + x) * 4;
      half[to] = r / opacity;
      half[to + 1] = g / opacity;
      half[to + 2] = b / opacity;
      half[to + 3] = opacity / 4;
    }
  }
  return { width: w, height: h, data: half };
};

/** every part's rows and columns in a picture */
const partsOf = ({ width, height }: Pixels) =>
  Array.from({ length: PARTS * PARTS }, (_, k) => {
    const [column, row] = [k % PARTS, Math.floor(k / PARTS)];
    return {
      left: Math.floor((column * width) / PARTS),
      right: Math.floor(((column + 1) * width) / PARTS),
      top: Math.floor((row * height) / PARTS),
      bottom: Math.floor(((row + 1) * height) / PARTS),
    };
  });

/** the opacities of each part */
const opacitiesOf = (picture: Pixels) =>
  partsOf(picture).map(({ left, right, top, bottom }) => {
    const list: number[] = [];
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        list.push(picture.data[(y * picture.width + x) * 4 + 3]);
      }
    }
    return list;
  });

/** the picture's smaller versions, each half as wide, down to one pixel – null for a picture without holes */
export const cutOutMipmaps = (picture: Pixels): Pixels[] | null => {
  const filled = opacitiesOf(picture).map((list) => (list.length ? list.filter((value) => value >= CUT).length / list.length : 0));
  if (filled.every((share) => share === 1)) {
    return null;
  }
  const levels: Pixels[] = [];
  let plain = picture;
  while (plain.width > 1 || plain.height > 1) {
    plain = halved(plain);
    const level = { ...plain, data: plain.data.slice() };
    // a part smaller than a pixel or two has no share to keep any more
    if (Math.min(plain.width, plain.height) >= PARTS * 2) {
      const opacities = opacitiesOf(plain);
      partsOf(plain).forEach(({ left, right, top, bottom }, part) => {
        // the opacity that so many pixels reach as were filled in full size goes onto the cut
        const sorted = [...opacities[part]].sort((a, b) => b - a);
        const reached = sorted[Math.min(sorted.length - 1, Math.round(filled[part] * sorted.length) - 1)];
        if (!filled[part] || !reached) {
          return;
        }
        const by = Math.max(1, (CUT + 1) / reached);
        for (let y = top; y < bottom; y++) {
          for (let x = left; x < right; x++) {
            level.data[(y * plain.width + x) * 4 + 3] *= by;
          }
        }
      });
    }
    levels.push(level);
  }
  return levels;
};
