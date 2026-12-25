import * as THREE from 'three';

/** a matrix as place, turn and size. three.js' own `decompose` calls the size of what is scaled to nothing 1; that has no turn: it gets `flat` */
export const matrixParts = (matrix: THREE.Matrix4, flat = new THREE.Quaternion()) => {
  const [place, turn, scale] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
  matrix.decompose(place, turn, scale);
  if (Math.abs(matrix.determinant()) < 1e-24) {
    turn.copy(flat);
    [0, 1, 2].forEach((axis) => scale.setComponent(axis, new THREE.Vector3().setFromMatrixColumn(matrix, axis).length()));
  }
  return { place, turn, scale };
};
