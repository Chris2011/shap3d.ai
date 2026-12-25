import * as THREE from 'three';
import type { CameraState } from '../core/document';
import type { Timeline } from './importRig';
import { changes, channelTracks, sampleMoving } from './importSamples';

export interface ImportedCamera extends CameraState {
  name: string;
  /** where it is frame by frame – a camera that rests, or one without perspective (the timeline has none), has none */
  states?: CameraState[];
}

const partsOf = ({ position, target, fov }: CameraState) => [...position, ...target, fov];

/**
 * The scene's cameras placed by `conv`: each looks at the middle of the model, as far along its view as that lies. They move
 * as in `playing`, the motion the timeline gets, or as in the first one they move in.
 */
export const readCameras = (
  scene: THREE.Object3D,
  conv: THREE.Matrix4,
  playing: THREE.AnimationClip | undefined,
  { fps }: Timeline,
): ImportedCamera[] => {
  const cameras: (THREE.PerspectiveCamera | THREE.OrthographicCamera)[] = [];
  scene.traverse((object) => {
    if ((object as THREE.Camera).isCamera) {
      cameras.push(object as THREE.PerspectiveCamera);
    }
  });
  if (!cameras.length) {
    return [];
  }
  const centre = new THREE.Box3().setFromObject(scene).applyMatrix4(conv).getCenter(new THREE.Vector3());
  const standOf = (camera: THREE.Object3D) => {
    const world = conv.clone().multiply(camera.matrixWorld);
    return {
      position: new THREE.Vector3().setFromMatrixPosition(world),
      direction: new THREE.Vector3(0, 0, -1).transformDirection(world),
    };
  };
  // the same all the way, so the target does not wander along the view
  const distances = cameras.map((camera) => {
    const { position, direction } = standOf(camera);
    return Math.max(1, centre.clone().sub(position).dot(direction));
  });
  const stateOf = (object: THREE.Object3D, number: number): CameraState => {
    const { position, direction } = standOf(object);
    const camera = object as THREE.PerspectiveCamera;
    return {
      position: position.toArray(),
      target: position.addScaledVector(direction, distances[number]).toArray(),
      fov: camera.isPerspectiveCamera ? camera.fov : 35,
      ortho: !camera.isPerspectiveCamera,
    };
  };
  const moving = sampleMoving(scene, cameras, playing, fps, stateOf, partsOf);
  return cameras.map((camera, number) => {
    const rest = stateOf(camera, number);
    const states = moving?.[number];
    return {
      name: camera.name,
      ...rest,
      ...(states && !rest.ortho && changes(states.map(partsOf), partsOf(rest)) && { states }),
    };
  });
};

/** the camera's keys as the animation plugin has them, moved by `shift`: place, target and lens (mm on a film 24 mm tall) */
export const cameraTracks = (states: CameraState[], shift: THREE.Vector3, start: number) => {
  const moved = [...shift.toArray(), ...shift.toArray()];
  const frames = states.map(({ position, target, fov }) => [
    ...[...position, ...target].map((part, k) => part + moved[k]),
    12 / Math.tan(THREE.MathUtils.degToRad(fov / 2)),
  ]);
  return channelTracks(['x', 'y', 'z', 'tx', 'ty', 'tz', 'lens'], frames, start, (channel) => (channel < 6 ? 1e-3 : 0.01));
};
