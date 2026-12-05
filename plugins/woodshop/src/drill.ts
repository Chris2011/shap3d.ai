// Drilling into a board: the holes' circles drawn on the board's face and pushed in (through when the depth reaches the
// board's thickness) – one undo step. Pocket holes go in slanted, through the app's drill (context.solids): the board
// becomes a subtract procedure. The settings for the next holes live here too.
import { reactive } from 'vue';
import type { Vector3 } from 'three';
import type { Entities, Face, Instance } from '../../../src/core/model';
import type { PluginContext } from '../../../src/plugins/types';
import { boardOf } from './collect';
import { DEFAULT_DRILL, holeCentres, holeOutline, pocketHole, POCKET, rowDirection, type DrillSettings, type Vec } from './drilling';
import { THREE, t } from './runtime';

let settings: DrillSettings | null = null;
/** the settings for the next holes – made on first use (the package's `vue` is the app's only once the plugin runs) */
export const useDrillSettings = () => (settings ??= reactive({ ...DEFAULT_DRILL }));

const vec = (point: Vector3): Vec => [point.x, point.y, point.z];
const point = ([x, y, z]: Vec) => new THREE.Vector3(x, y, z);

/** the board (group) a pick lies in: the last group of its path, when it is marked as a board */
export const boardAt = (context: PluginContext, path: Instance[]) => {
  const instance = path[path.length - 1];
  return instance && boardOf(context, instance) ? instance : undefined;
};

/** the board's length and width axes (its own coordinates): its longest and its middle side */
export const boardAxes = (entities: Entities): [Vec, Vec] => {
  const size = entities.bounds().getSize(new THREE.Vector3()).toArray();
  const order = [0, 1, 2].sort((a, b) => size[b] - size[a]);
  const axis = (index: number): Vec => [index === 0 ? 1 : 0, index === 1 ? 1 : 0, index === 2 ? 1 : 0];
  return [axis(order[0]), axis(order[1])];
};

/** how deep the board is behind a point of a face: the nearest face facing the other way behind it */
export const thicknessAt = (entities: Entities, at: Vector3, normal: Vector3) => {
  const inward = normal.clone().negate();
  let nearest = Infinity;
  for (const face of entities.faces.values()) {
    if (entities.faceNormal(face).dot(normal) > -0.999) {
      continue;
    }
    const distance = entities.positionOf(face.outer[0]).clone().sub(at).dot(inward);
    if (distance > 1e-6 && distance < nearest && entities.pointInFace(face, at.clone().addScaledVector(inward, distance), false)) {
      nearest = distance;
    }
  }
  return nearest;
};

/** the holes a click at `at` (on face `faceId`, the board's own coordinates) would make: each one's outline, and whether all fit */
export const plannedHoles = (entities: Entities, faceId: number, at: Vector3, drill: DrillSettings) => {
  const face = entities.faces.get(faceId);
  if (!face) {
    return null;
  }
  const normal = entities.faceNormal(face);
  const [length, width] = boardAxes(entities);
  if (drill.pocket) {
    return plannedPockets(entities, face, normal, at, drill, length, width);
  }
  const direction = rowDirection(vec(normal), drill.along === 'length' ? length : width, drill.along === 'length' ? width : length);
  const outlines = holeCentres(vec(at), direction, drill.count, drill.spacing).map((centre) =>
    holeOutline(centre, vec(normal), drill.diameter / 2).map(point),
  );
  const fits = outlines.every((outline) => outline.every((corner) => entities.pointInFace(face, corner, false)));
  return { normal, outlines, fits };
};

/**
 * Pocket holes from a wide face of the board towards its nearer end, the row across the board: their mouths' circles,
 * whether they fit (on the face, a wide face) and the holes themselves
 */
const plannedPockets = (entities: Entities, face: Face, normal: Vector3, at: Vector3, drill: DrillSettings, length: Vec, width: Vec) => {
  const along = point(length);
  const wide = Math.abs(normal.dot(along.clone().cross(point(width)))) > 0.99;
  const bounds = entities.bounds();
  const [low, high, here] = [bounds.min.dot(along), bounds.max.dot(along), at.dot(along)];
  const toEnd: Vec = high - here < here - low ? length : [-length[0], -length[1], -length[2]];
  const thickness = thicknessAt(entities, at, normal);
  const pockets = holeCentres(vec(at), rowDirection(vec(normal), width, length), drill.count, drill.spacing).map((centre) =>
    pocketHole(centre, vec(normal), toEnd, Math.min(high - here, here - low), thickness),
  );
  const outlines = pockets.map(({ mouth }) => holeOutline(mouth, vec(normal), POCKET.bore / 2).map(point));
  const fits =
    wide && Number.isFinite(thickness) && outlines.every((outline) => outline.every((corner) => entities.pointInFace(face, corner, false)));
  return { normal, outlines, fits, pockets };
};

/** drills the holes into the board `board` (its faces are `entities`) – one undo step; returns why not when they do not fit */
export const drillHoles = (
  context: PluginContext,
  entities: Entities,
  faceId: number,
  at: Vector3,
  drill: DrillSettings,
  board?: Instance,
) => {
  const planned = plannedHoles(entities, faceId, at, drill);
  if (!planned || !planned.fits) {
    return t('woodshop.drill.noRoom');
  }
  if ('pockets' in planned) {
    return board
      ? context.solids.drill(
          board,
          planned.pockets.map((pocket) => ({
            origin: point(pocket.origin),
            axis: point(pocket.axis),
            spec: {
              diameter: POCKET.pilot,
              depth: pocket.depth,
              head: 'counterbore',
              headDiameter: POCKET.bore,
              headDepth: pocket.boreDepth,
            },
          })),
        )
      : t('woodshop.drill.failed');
  }
  const { normal, outlines } = planned;
  try {
    context.editor.commit('woodshop.undo.drill', () => {
      for (const outline of outlines) {
        const centre = outline[0].clone().lerp(outline[outline.length / 2], 0.5);
        const depth = Math.min(drill.depth, thicknessAt(entities, centre, normal));
        entities.addLoop(outline);
        const ids = outline.map((corner) => entities.findVertex(corner));
        const inside = [...entities.faces.values()].find(
          (face: Face) =>
            !face.holes.length &&
            ids.every((id) => id !== undefined && face.outer.includes(id)) &&
            entities.faceNormal(face).dot(normal) > 0.999,
        );
        // throwing undoes the holes drilled so far in this step
        if (!inside || !Number.isFinite(depth)) {
          throw new Error(t('woodshop.drill.failed'));
        }
        entities.pushPull(inside.id, -depth);
      }
    });
    return null;
  } catch (error) {
    return (error as Error).message;
  }
};
