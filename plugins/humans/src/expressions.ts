// Facial expressions on a human's skeleton: a few of its own, an .mhpose from the library (or its text) or unit weights,
// mixed from MakeHuman's face pose units and stored as a pose of the rig – keyed at a frame if asked.
import type { ScriptApi } from '../../../src/scripting/api';
import { unpack } from './data';
import { expressionPose, faceBones, parseMhpose, readFaceUnits, type FaceUnits } from './face';
import { libraryState, storedText } from './library';
import { putPose, skeletonOf } from './poses';
import { pluginContext, t } from './runtime';
import { lipSyncFrames, VISEMES } from './visemes';
import { withArkit } from './arkit';

/** expressions of the plugin's own, as unit weights */
export const EXPRESSIONS: Record<string, Record<string, number>> = {
  neutral: {},
  smile: { MouthLeftPullUp: 0.8, MouthRightPullUp: 0.8, LeftCheekUp: 0.5, RightCheekUp: 0.5, LeftLowerLidUp: 0.3, RightLowerLidUp: 0.3 },
  laugh: {
    MouthLeftPullUp: 1,
    MouthRightPullUp: 1,
    LeftCheekUp: 0.8,
    RightCheekUp: 0.8,
    JawDrop: 0.5,
    LeftLowerLidUp: 0.5,
    RightLowerLidUp: 0.5,
  },
  surprised: {
    LeftOuterBrowUp: 0.8,
    RightOuterBrowUp: 0.8,
    LeftInnerBrowUp: 0.8,
    RightInnerBrowUp: 0.8,
    LeftUpperLidOpen: 0.7,
    RightUpperLidOpen: 0.7,
    JawDrop: 0.5,
  },
  angry: {
    LeftBrowDown: 1,
    RightBrowDown: 1,
    NoseWrinkler: 0.5,
    LeftLowerLidUp: 0.4,
    RightLowerLidUp: 0.4,
    UpperLipUp: 0.3,
    MouthLeftPullSide: 0.3,
    MouthRightPullSide: 0.3,
  },
  sad: {
    LeftInnerBrowUp: 0.9,
    RightInnerBrowUp: 0.9,
    MouthLeftPullDown: 0.7,
    MouthRightPullDown: 0.7,
    LeftUpperLidClosed: 0.3,
    RightUpperLidClosed: 0.3,
    lowerLipUp: 0.3,
  },
  kiss: { LipsKiss: 1 },
  wink: { LeftUpperLidClosed: 1, LeftLowerLidUp: 0.4, LeftCheekUp: 0.4, MouthLeftPullUp: 0.4 },
};

let face: FaceUnits | null = null;
let failed: Error | null = null;
let loading: Promise<FaceUnits> | null = null;
export const loadFace = () =>
  (loading ??= (async () => {
    const blob = pluginContext().assets.blob('face.s3dh');
    if (!blob) {
      throw new Error(t('humans.errors.noData'));
    }
    return (face = readFaceUnits(new TextDecoder().decode(await unpack(blob))));
  })().catch((error: Error) => {
    failed = error;
    throw error;
  }));

const ready = new Map<string, string>();
/** library assets with an .mhpose – expressions */
export const expressionsInLibrary = () =>
  libraryState().stored.filter((entry) => Object.keys(entry.files).some((name) => name.toLowerCase().endsWith('.mhpose')));
/** reads a library expression, so a script finds it ready */
export const prepareExpression = async (id: string) => {
  await loadFace();
  if (ready.has(id) || EXPRESSIONS[id]) {
    return;
  }
  const entry = libraryState().stored.find((other) => other.id === id);
  const path = entry && Object.entries(entry.files).find(([name]) => name.toLowerCase().endsWith('.mhpose'))?.[1];
  const text = path && (await storedText(path));
  if (!entry || !text) {
    throw new Error(t('humans.errors.notInLibrary'));
  }
  ready.set(id, text);
};

/** the units and a script waits for them (retryAfter) */
export const faceNow = () => {
  if (failed) {
    throw failed;
  }
  if (!face) {
    const error = new Error(t('humans.errors.loading')) as Error & { retryAfter?: Promise<unknown> };
    error.retryAfter = loadFace();
    throw error;
  }
  return face;
};

/**
 * s3d.humanExpression – a facial expression for the human of instance `id` with a skeleton: one of the plugin's
 * (smile, laugh, surprised, angry, sad, kiss, wink, neutral), a library id, the text of an .mhpose, or unit weights
 * ({ LeftBrowDown: 0.5, … }); `strength` scales it, `name` names the stored pose, `frame` keys it. Returns the name.
 */
export const humanExpression = (
  api: ScriptApi,
  id: number,
  source: string | Record<string, number>,
  options: { strength?: number; name?: string; frame?: number } = {},
): string => {
  const { instance, bones } = skeletonOf(api, id);
  const units = faceNow();
  let weights: Record<string, number>;
  let title = '';
  if (typeof source === 'object' && source) {
    weights = withArkit(source);
  } else if (EXPRESSIONS[String(source)]) {
    weights = EXPRESSIONS[String(source)];
    title = String(source);
  } else if (/^\s*\{/.test(String(source))) {
    ({ name: title, weights } = parseMhpose(String(source), units));
  } else {
    const text = ready.get(String(source));
    if (!text) {
      const error = new Error(t('humans.errors.loading')) as Error & { retryAfter?: Promise<unknown> };
      error.retryAfter = prepareExpression(String(source));
      throw error;
    }
    ({ name: title, weights } = parseMhpose(text, units));
    title = libraryState().stored.find((entry) => entry.id === source)?.title ?? title;
  }
  const name = String(options.name ?? (title || 'Expression')); // i18n-ignore – a default pose name
  putPose(instance, bones, name, [facePose(units, bones, weights, options.strength ?? 1)], options.frame);
  return name;
};

/** every face bone turned by the weights – those they leave go back to rest */
const facePose = (units: FaceUnits, bones: Map<string, unknown>, weights: Record<string, number>, strength: number) => {
  const turns = expressionPose(units, weights, strength);
  return Object.fromEntries(
    faceBones(units)
      .filter((bone) => bones.has(bone))
      .map((bone) => [bone, turns[bone] ?? { rx: 0, ry: 0, rz: 0 }]),
  );
};

/**
 * s3d.humanSpeak – lip sync: the human of instance `id` with a skeleton speaks `text` from `frame` (1) on, `rate`
 * sounds a second (12) at the scene's frame rate, its mouth keyed at every frame; `strength` scales the shapes.
 * Returns the last keyed frame.
 */
export const humanSpeak = (
  api: ScriptApi,
  id: number,
  text: string,
  options: { frame?: number; rate?: number; strength?: number } = {},
): number => {
  const { instance, bones } = skeletonOf(api, id);
  const units = faceNow();
  const fps = (api as unknown as { animateScene?: () => { fps: number } }).animateScene?.().fps ?? 24;
  const frames = lipSyncFrames(String(text ?? ''), fps, options.rate ?? 12);
  const poses = new Map(Object.keys(VISEMES).map((viseme) => [viseme, facePose(units, bones, VISEMES[viseme], options.strength ?? 1)]));
  const frame = Math.round(options.frame ?? 1);
  putPose(
    instance,
    bones,
    '',
    frames.map((viseme) => poses.get(viseme)!),
    frame,
  );
  return frame + frames.length - 1;
};
