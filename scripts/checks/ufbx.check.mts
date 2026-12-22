// Self-check of reading FBX with ufbx – our own FBX export read back. Run with: node scripts/checks/ufbx.check.mts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { fbxOfScene } from '../../src/plugins/builtin/imports/fbxExport.ts';
import { readFbx, ufbxFrom } from '../../src/plugins/builtin/imports/ufbxScene.ts';

const ufbx = await ufbxFrom(readFileSync(new URL('../../src/plugins/builtin/imports/ufbx/ufbx.wasm', import.meta.url)));

const material = (name: string, color: string, opacity = 1) => {
  const made = new THREE.MeshStandardMaterial({ color, opacity, transparent: opacity < 1, roughness: 0.3 });
  made.name = name;
  return made;
};
const red = material('Red', '#ff0000');
const glass = material('Glass', '#336699', 0.25);
const pictured = material('Picture', '#ffffff');
pictured.map = new THREE.Texture();
// a 1 × 1 PNG
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const box = (size: number, look: THREE.Material) => new THREE.Mesh(new THREE.BoxGeometry(size, size, size).toNonIndexed(), look);

// z up in metres, as the app has it: moved, turned, one part mirrored and stretched
const root = new THREE.Group();
root.name = 'House';
root.add(box(1, red), box(0.5, glass));
const inner = new THREE.Group();
inner.name = 'Inner';
inner.userData = { Material: 'Eiche, geölt', Preis: '12.50' };
inner.position.set(-0.5, 0.25, 4);
inner.rotation.set(-1, 0.3, 0.2);
inner.scale.set(-1, 2, 0.5);
inner.add(box(0.8, pictured));
root.add(inner);
root.updateMatrixWorld(true);

const bytes = fbxOfScene(root, () => `data:image/png;base64,${PNG}`);
const pictures: string[] = [];
const read = readFbx(ufbx, bytes.buffer as ArrayBuffer, new THREE.LoadingManager(), (url, name, done) => {
  pictures.push(name || url);
  done();
  return new THREE.Texture();
});
/** the mesh of the node called `name` – it lies in the node's group */
const named = (name: string) =>
  read.getObjectByName(name)!.children.find((child) => (child as THREE.Mesh).isMesh) as THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial[]
  >;
// the tree stays: Inner hangs in House
assert.equal(read.getObjectByName('Inner')!.parent, read.getObjectByName('House'));

// a group's attributes go out as user properties and come back as they were
assert.deepEqual(read.getObjectByName('Inner')!.userData, { Material: 'Eiche, geölt', Preis: '12.50' });

// two materials on one mesh, by colour, opacity and roughness
const house = named('House');
assert.deepEqual(house.material.map((made) => [made.name, made.color.getHexString(THREE.SRGBColorSpace), made.opacity]).sort(), [
  ['Glass', '336699', 0.25],
  ['Red', 'ff0000', 1],
]);
assert.ok(Math.abs(house.material[0].roughness - 0.3) < 0.05, `roughness ${house.material[0].roughness}`);
assert.equal(house.geometry.groups.length, 2);
assert.equal(house.geometry.attributes.position.count, 72);
// the picture is embedded and comes back
const box3 = named('Inner').material as unknown as THREE.MeshStandardMaterial;
assert.ok(box3.map, 'picture');
assert.equal(pictures.length, 1);
assert.ok(named('Inner').geometry.attributes.uv, 'texture coordinates');

// every corner where it was: our z up in metres, ufbx hands y up in metres
const before = (inner.children[0] as THREE.Mesh).geometry.attributes.position;
const after = named('Inner').geometry.attributes.position;
assert.equal(after.count, before.count);
const wanted = Array.from({ length: before.count }, (_, k) => {
  const { x, y, z } = new THREE.Vector3().fromBufferAttribute(before, k).applyMatrix4(inner.matrixWorld);
  return new THREE.Vector3(x, z, -y);
});
for (let k = 0; k < after.count; k++) {
  const point = new THREE.Vector3().fromBufferAttribute(after, k).applyMatrix4(named('Inner').matrixWorld);
  assert.ok(
    wanted.some((corner) => corner.distanceTo(point) < 1e-4),
    `corner ${k} at ${point.toArray()}`,
  );
}

// a file from elsewhere: Ted (made by Tripo), its picture embedded
const ted = readFileSync(new URL('../../src/plugins/builtin/ted/ted.fbx', import.meta.url));
let tedTriangles = 0,
  tedPictures = 0;
const tedScene = readFbx(
  ufbx,
  ted.buffer.slice(ted.byteOffset, ted.byteOffset + ted.byteLength),
  new THREE.LoadingManager(),
  (url, _name, done) => {
    tedPictures += url.startsWith('blob:') ? 1 : 0;
    done();
    return new THREE.Texture();
  },
);
tedScene.traverse((object) => {
  tedTriangles += (object as THREE.Mesh).isMesh ? (object as THREE.Mesh).geometry.attributes.position.count / 3 : 0;
});
assert.equal(tedTriangles, 8625);
assert.equal(tedPictures, 1, 'the embedded picture');
const tedSize = new THREE.Box3().setFromObject(tedScene).getSize(new THREE.Vector3());
assert.ok(Math.abs(tedSize.y - 1) < 0.01, `Ted stands ${tedSize.y} m`);

// a node's user properties (3ds Max, Blender custom properties) come along as plain values – a written ASCII file
const ascii = `; FBX 7.4.0 project file
FBXHeaderExtension:  {
	FBXHeaderVersion: 1003
	FBXVersion: 7400
}
Objects:  {
	Geometry: 1, "Geometry::Plate", "Mesh" {
		Vertices: *9 { a: 0,0,0,1,0,0,0,1,0 }
		PolygonVertexIndex: *3 { a: 0,1,-3 }
	}
	NodeAttribute: 3, "NodeAttribute::Eye", "Camera" {
		Properties70:  {
			P: "FieldOfView", "FieldOfView", "", "A",50
		}
		TypeFlags: "Camera"
	}
	Model: 4, "Model::Eye", "Camera" {
		Version: 232
		Properties70:  {
			P: "Lcl Translation", "Lcl Translation", "", "A",-300,0,0
		}
	}
	Model: 2, "Model::Plate", "Mesh" {
		Version: 232
		Properties70:  {
			P: "Lcl Translation", "Lcl Translation", "", "A",0,0,0
			P: "built", "int", "Integer", "A+U",1990
			P: "note", "KString", "", "A+U", "old oak"
			P: "weight", "double", "Number", "A+U",12.5
		}
	}
}
Connections:  {
	C: "OO",2,0
	C: "OO",1,2
	C: "OO",4,0
	C: "OO",3,4
}
`;
const plate = readFbx(ufbx, new TextEncoder().encode(ascii).buffer, new THREE.LoadingManager());
assert.deepEqual(plate.getObjectByName('Plate')!.userData, { built: '1990', note: 'old oak', weight: '12.5' });
// a camera: 3 m out along −x (centimetres in the file), looking along +x as FBX cameras do – three.js' look along −z
plate.updateMatrixWorld(true);
const eye = plate.getObjectByName('Eye')!.children.find((child) => (child as THREE.Camera).isCamera) as THREE.PerspectiveCamera;
assert.ok(eye, 'camera');
assert.ok(new THREE.Vector3().setFromMatrixPosition(eye.matrixWorld).distanceTo(new THREE.Vector3(-3, 0, 0)) < 1e-6);
const view = new THREE.Vector3(0, 0, -1).transformDirection(eye.matrixWorld);
assert.ok(view.distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-6, `looks along ${view.toArray()}`);
assert.ok(eye.fov > 1 && eye.fov < 90, `fov ${eye.fov}`);

// scenes go out as cameras and come back: 10 m in front at eye height, looking at the middle; one from straight above
const withCameras = fbxOfScene(root, () => undefined, [
  { name: 'Gate', position: [0, -10, 1.5], target: [0, 0, 1.5], fov: 40, ortho: false },
  { name: 'Plan', position: [0, 0, 20], target: [0, 0, 0], fov: 30, ortho: false },
]);
const back = readFbx(
  ufbx,
  withCameras.buffer as ArrayBuffer,
  new THREE.LoadingManager(),
  (_url, _name, done) => (done(), new THREE.Texture()),
);
back.updateMatrixWorld(true);
const cameraOf = (name: string) =>
  back.getObjectByName(name)!.children.find((child) => (child as THREE.Camera).isCamera) as THREE.PerspectiveCamera;
const along = (camera: THREE.Camera) => new THREE.Vector3(0, 0, -1).transformDirection(camera.matrixWorld);
// y up in metres: our (0, −10, 1.5) is (0, 1.5, 10), looking along our +y is along −z
const gate = cameraOf('Gate');
assert.ok(new THREE.Vector3().setFromMatrixPosition(gate.matrixWorld).distanceTo(new THREE.Vector3(0, 1.5, 10)) < 1e-6, 'gate stands');
assert.ok(along(gate).distanceTo(new THREE.Vector3(0, 0, -1)) < 1e-6, `gate looks along ${along(gate).toArray()}`);
assert.ok(Math.abs(gate.fov - 40) < 1e-3, `gate sees ${gate.fov}°`);
assert.ok(along(cameraOf('Plan')).distanceTo(new THREE.Vector3(0, -1, 0)) < 1e-6, 'plan looks down');

// a component placed twice is one mesh in the file – both groups get it, each with its own material
const twice = new THREE.Group();
twice.name = 'Twice';
const { geometry: shared } = box(1, red);
for (const [name, look] of [
  ['Left', red],
  ['Right', glass],
] as const) {
  const group = new THREE.Group();
  group.name = name;
  group.position.x = name === 'Left' ? 0 : 5;
  group.add(new THREE.Mesh(shared, look));
  twice.add(group);
}
const pair = readFbx(ufbx, fbxOfScene(twice, () => undefined).buffer as ArrayBuffer, new THREE.LoadingManager());
pair.updateMatrixWorld(true);
for (const [name, look, x] of [
  ['Left', 'Red', 0],
  ['Right', 'Glass', 5],
] as const) {
  const mesh = pair.getObjectByName(name)!.children.find((child) => (child as THREE.Mesh).isMesh) as THREE.Mesh;
  assert.equal(([mesh.material].flat()[0] as THREE.Material).name, look, `${name}: own material`);
  const middle = new THREE.Box3().setFromObject(mesh).getCenter(new THREE.Vector3());
  assert.ok(middle.distanceTo(new THREE.Vector3(x, 0, 0)) < 1e-4, `${name} at ${middle.toArray()}`);
}

// whole faces: an L of six corners is one face in the file, read back it covers the same three squares
const outline = new THREE.Shape(
  [
    [0, 0],
    [2, 0],
    [2, 1],
    [1, 1],
    [1, 2],
    [0, 2],
  ].map(([x, y]) => new THREE.Vector2(x, y)),
);
const angled = new THREE.ShapeGeometry(outline).toNonIndexed();
const cornerAt = outline.getPoints().map(({ x, y }) => {
  const { position } = angled.attributes;
  return Array.from({ length: position.count }, (_, k) => k).find((k) => position.getX(k) === x && position.getY(k) === y)!;
});
const plan = new THREE.Group();
plan.name = 'Plan';
plan.add(new THREE.Mesh(angled, red));
const wholeFile = fbxOfScene(
  plan,
  () => undefined,
  [],
  () => [cornerAt],
);
// the array of the face's corners: its letter i and its length
const indexAt = new TextDecoder('latin1').decode(wholeFile).indexOf('PolygonVertexIndex') + 'PolygonVertexIndex'.length;
assert.equal(new DataView(wholeFile.buffer).getUint32(indexAt + 1, true), 6, 'one face of six corners');
const planBack = readFbx(ufbx, wholeFile.buffer as ArrayBuffer, new THREE.LoadingManager());
let area = 0;
planBack.traverse((object) => {
  if ((object as THREE.Mesh).isMesh) {
    const { position } = (object as THREE.Mesh).geometry.attributes;
    for (let k = 0; k < position.count; k += 3) {
      const [a, b, c] = [k, k + 1, k + 2].map((at) =>
        new THREE.Vector3().fromBufferAttribute(position, at).applyMatrix4(object.matrixWorld),
      );
      area += new THREE.Triangle(a, b, c).getArea();
    }
  }
});
assert.ok(Math.abs(area - 3) < 1e-4, `the L covers ${area}`);

// a broken file says why
assert.throws(() => readFbx(ufbx, new Uint8Array([1, 2, 3, 4]).buffer, new THREE.LoadingManager()), /./);
console.log('ufbx: ok');
