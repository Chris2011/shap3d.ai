// Self-check of reading FBX with ufbx – our own FBX export read back. Run with: node scripts/checks/ufbx.check.mts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { readMotions, readMovingParts, readRig } from '../../src/engine/importRig.ts';
import { uvMatrix } from '../../src/engine/meshSimplify.ts';
import { readShapes } from '../../src/engine/importShapes.ts';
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

// lamps go out and come back: a spot 3 m up that shines down, and a point
const none = () => new Map();
const lamps = readFbx(
  ufbx,
  fbxOfScene(root, () => undefined, [], undefined, {
    fps: 24,
    frames: 1,
    clips: [{ from: 0, count: 1 }],
    joints: none(),
    places: none(),
    skins: none(),
    hidden: none(),
    looks: none(),
    materials: none(),
    camera: null,
    lights: [
      {
        name: 'Spot',
        states: [{ kind: 'spot', position: [1, 2, 3], direction: [0, 0, -1], color: '#ff8000', intensity: 2, angle: 40, penumbra: 0.5 }],
      },
      { name: 'Bulb', states: [{ kind: 'point', position: [0, 0, 1], intensity: 0.5 }] },
    ],
  }).buffer as ArrayBuffer,
  new THREE.LoadingManager(),
);
lamps.updateMatrixWorld(true);
const lampOf = (name: string) =>
  lamps.getObjectByName(name)!.children.find((child) => (child as THREE.Light).isLight) as THREE.SpotLight & THREE.PointLight;
const spot = lampOf('Spot');
assert.ok(spot.isSpotLight && lampOf('Bulb').isPointLight, 'kinds');
assert.ok(new THREE.Vector3().setFromMatrixPosition(spot.matrixWorld).distanceTo(new THREE.Vector3(1, 3, -2)) < 1e-6, 'spot stands');
const shines = new THREE.Vector3(0, 0, -1).transformDirection(spot.matrixWorld);
assert.ok(shines.distanceTo(new THREE.Vector3(0, -1, 0)) < 1e-6, `spot shines along ${shines.toArray()}`);
assert.ok(Math.abs(THREE.MathUtils.radToDeg(spot.angle) - 40) < 1e-3 && Math.abs(spot.penumbra - 0.5) < 1e-3, 'cone');
assert.ok(Math.abs(spot.intensity - 60) < 1e-3 && Math.abs(lampOf('Bulb').intensity - 15) < 1e-3, 'strengths');
assert.equal(spot.color.getHexString(), 'ff8000');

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

// a skin: a flat arm of two bones, the forearm turned up by 90° in the file (centimetres). The mesh node stands 5 m up –
// only the point no bone holds goes with it. At the elbow the weights 1 and 3 are shares of a quarter and three
const MOVED = (x: number) => `1,0,0,0,0,1,0,0,0,0,1,0,${x},0,0,1`;
const cluster = (id: number, points: string, weights: string, x: number) => `Deformer: ${id}, "SubDeformer::", "Cluster" {
		Version: 100
		Indexes: *${points.split(',').length} { a: ${points} }
		Weights: *${points.split(',').length} { a: ${weights} }
		Transform: *16 { a: ${MOVED(-x)} }
		TransformLink: *16 { a: ${MOVED(x)} }
	}`;
const limb = (id: number, name: string, at: string, turn: number) => `Model: ${id}, "Model::${name}", "LimbNode" {
		Version: 232
		Properties70:  {
			P: "Lcl Translation", "Lcl Translation", "", "A",${at}
			P: "Lcl Rotation", "Lcl Rotation", "", "A",0,0,${turn}
		}
	}
	NodeAttribute: ${id + 1}, "NodeAttribute::${name}", "LimbNode" {
		TypeFlags: "Skeleton"
	}`;
/** a take of 1 s, from half a second on, that turns the upper arm evenly */
const SECOND = 46186158000;
const take = (id: number, name: string, degrees: number) => `AnimationStack: ${id}, "AnimStack::${name}", "" {
		Properties70:  {
			P: "LocalStart", "KTime", "Time", "",${SECOND / 2}
			P: "LocalStop", "KTime", "Time", "",${SECOND * 1.5}
		}
	}
	AnimationLayer: ${id + 1}, "AnimLayer::Base", "" {
	}
	AnimationCurveNode: ${id + 2}, "AnimCurveNode::R", "" {
		Properties70:  {
			P: "d|X", "Number", "", "A",0
			P: "d|Y", "Number", "", "A",0
			P: "d|Z", "Number", "", "A",0
		}
	}
	AnimationCurve: ${id + 3}, "AnimCurve::", "" {
		Default: 0
		KeyVer: 4008
		KeyTime: *2 { a: ${SECOND / 2},${SECOND * 1.5} }
		KeyValueFloat: *2 { a: 0,${degrees} }
		KeyAttrFlags: *1 { a: 4 }
		KeyAttrDataFloat: *4 { a: 0,0,0,0 }
		KeyAttrRefCount: *1 { a: 2 }
	}`;
const armFile = `; FBX 7.4.0 project file
FBXHeaderExtension:  {
	FBXHeaderVersion: 1003
	FBXVersion: 7400
}
Objects:  {
	Geometry: 1, "Geometry::Arm", "Mesh" {
		Vertices: *18 { a: 0,-10,0,0,10,0,100,-10,0,100,10,0,200,-10,0,200,10,0 }
		PolygonVertexIndex: *8 { a: 0,2,3,-2,2,4,5,-4 }
	}
	Model: 2, "Model::Sleeve", "Mesh" {
		Version: 232
		Properties70:  {
			P: "Lcl Translation", "Lcl Translation", "", "A",0,500,0
		}
	}
	${limb(10, 'arm.L', '0,0,0', 0)}
	${limb(20, 'forearm.L', '100,0,0', 90)}
	Deformer: 3, "Deformer::Skin", "Skin" {
		Version: 101
	}
	AnimationStack: 50, "AnimStack::Take 001", "" {
	}
	${take(60, 'Wave', 90)}
	${take(70, 'Rest', 45)}
	${cluster(4, '1,2,3', '1,1,1', 0)}
	${cluster(5, '2,3,4,5', '3,3,1,1', 100)}
}
Connections:  {
	C: "OO",2,0
	C: "OO",1,2
	C: "OO",10,0
	C: "OO",11,10
	C: "OO",20,10
	C: "OO",21,20
	C: "OO",3,1
	C: "OO",4,3
	C: "OO",5,3
	C: "OO",10,4
	C: "OO",20,5
	${[60, 70]
    .map(
      (id) => `C: "OO",${id + 1},${id}
	C: "OO",${id + 2},${id + 1}
	C: "OP",${id + 2},10, "Lcl Rotation"
	C: "OP",${id + 3},${id + 2}, "d|Z"`,
    )
    .join('\n\t')}
}
`;
const armScene = readFbx(ufbx, new TextEncoder().encode(armFile).buffer, new THREE.LoadingManager());
const armRig = readRig(armScene, new THREE.Matrix4(), ({ name }) => name)!;
assert.deepEqual(
  armRig.bones.map(({ name, parent, head }) => [name, parent, head.map((part) => +part.toFixed(6))]),
  [
    ['arm.L', -1, [0, 0, 0]],
    ['forearm.L', 0, [1, 0, 0]],
  ],
);
const [[, sleeve]] = armRig.skins;
const held = new Set<string>();
for (let k = 0; k < sleeve.points.length / 3; k++) {
  const rounded = (list: ArrayLike<number>, digits: number) => Array.from(list, (part) => +part.toFixed(digits) + 0).join();
  const shares = [0, 0];
  for (let n = 0; n < 4; n++) {
    shares[sleeve.joints[k * 4 + n]] += sleeve.shares[k * 4 + n];
  }
  held.add(`${rounded(sleeve.points.subarray(k * 3, k * 3 + 3), 4)} | ${shares}`);
}
assert.deepEqual(
  [...held].sort(),
  ['0,4.9,0 | 0,0', '0,0.1,0 | 255,0', '1.075,-0.025,0 | 64,191', '0.925,0.025,0 | 64,191', '1.1,1,0 | 0,255', '0.9,1,0 | 0,255'].sort(),
);

// its motions: the takes that move something, each from its own start on; the empty one does not count
const { motions: takes } = readMotions(armScene, new THREE.Matrix4(), armRig, new Map(), { fps: 24, start: 1 });
assert.deepEqual(
  takes.map(({ name, end }) => [name, end]),
  [
    ['Wave', 25],
    ['Rest', 25],
  ],
);
const [wave, turnedLess] = takes;
const [upperKeys, foreKeys] = wave.tracks;
assert.deepEqual(Object.keys(upperKeys), ['rz']);
assert.deepEqual(foreKeys, {}, 'the forearm goes with it');
assert.deepEqual([upperKeys.rz.keys.length, upperKeys.rz.keys[0].value], [2, 0]);
assert.ok(Math.abs(upperKeys.rz.keys[1].value - 90) < 0.01, `turned by ${upperKeys.rz.keys[1].value}`);
assert.ok(Math.abs(turnedLess.tracks[0].rz.keys.at(-1)!.value - 45) < 0.01, `turned by ${turnedLess.tracks[0].rz.keys.at(-1)!.value}`);

// the same take on the mesh node of a file without a skin: that node moves by itself
const plainFile = armFile.replace('C: "OO",3,1', '').replaceAll(',10, "Lcl Rotation"', ',2, "Lcl Rotation"');
const plainScene = readFbx(ufbx, new TextEncoder().encode(plainFile).buffer, new THREE.LoadingManager());
assert.equal(
  readRig(plainScene, new THREE.Matrix4(), ({ name }) => name),
  null,
);
const turning = readMovingParts(plainScene, new THREE.Matrix4(), new Map(), { fps: 24, start: 1 })!;
assert.deepEqual([turning.motions[0].name, turning.motions[0].end, [...turning.nodes].map(({ name }) => name)], ['Wave', 25, ['Sleeve']]);

// shapes: "Bend" lifts the hand's two points by 40 cm, with an in-between shape at half strength that lifts them by 10 cm
// and pushes them out by 10 cm; it stands at a quarter and the take brings it to the full strength
const shape = (id: number, name: string, offset: string) => `Geometry: ${id}, "Geometry::${name}", "Shape" {
		Version: 100
		Indexes: *2 { a: 4,5 }
		Vertices: *6 { a: ${offset},${offset} }
		Normals: *6 { a: 0,0,0,0,0,0 }
	}`;
const shapedFile = armFile
  .replace(
    'AnimationStack: 50,',
    `${shape(80, 'Half', '10,0,10')}
	${shape(81, 'Full', '0,0,40')}
	Deformer: 82, "Deformer::Shapes", "BlendShape" {
		Version: 100
	}
	Deformer: 83, "SubDeformer::Bend", "BlendShapeChannel" {
		Version: 100
		DeformPercent: 25
		FullWeights: *2 { a: 50,100 }
		Properties70:  {
			P: "DeformPercent", "Number", "", "A",25
		}
	}
	AnimationCurveNode: 84, "AnimCurveNode::DeformPercent", "" {
		Properties70:  {
			P: "d|DeformPercent", "Number", "", "A",25
		}
	}
	AnimationCurve: 85, "AnimCurve::", "" {
		Default: 25
		KeyVer: 4008
		KeyTime: *2 { a: ${SECOND / 2},${SECOND * 1.5} }
		KeyValueFloat: *2 { a: 0,100 }
		KeyAttrFlags: *1 { a: 4 }
		KeyAttrDataFloat: *4 { a: 0,0,0,0 }
		KeyAttrRefCount: *1 { a: 2 }
	}
	AnimationStack: 50,`,
  )
  .replace(
    'C: "OO",3,1',
    `C: "OO",3,1
	C: "OO",82,1
	C: "OO",83,82
	C: "OO",80,83
	C: "OO",81,83
	C: "OO",84,61
	C: "OP",84,83, "DeformPercent"
	C: "OP",85,84, "d|DeformPercent"`,
  );
/** how far a shape moves the points it moves */
const offsetsOf = (offsets: Float32Array) => {
  const seen = new Set<string>();
  for (let k = 0; k < offsets.length; k += 3) {
    seen.add(Array.from(offsets.subarray(k, k + 3), (part) => +part.toFixed(4) + 0).join());
  }
  return [...seen].sort();
};
for (const [skinned, content, moves] of [
  // the forearm is turned up: what goes out along the arm goes up
  [true, shapedFile, ['0,0.1,0.1', '0,0,0.4']],
  [false, shapedFile.replace('C: "OO",3,1\n', ''), ['0.1,0,0.1', '0,0,0.4']],
] as const) {
  const scene = readFbx(ufbx, new TextEncoder().encode(content).buffer, new THREE.LoadingManager());
  const found = readShapes(scene, new THREE.Matrix4());
  assert.equal(found.size, 1);
  const [[uuid, { list }]] = found;
  assert.deepEqual(
    list.map(({ name, amount }) => [name, amount]),
    [
      ['Bend 50 %', 0.5],
      ['Bend', 0],
    ],
  );
  list.forEach(({ offsets }, k) => assert.deepEqual(offsetsOf(offsets), ['0,0,0', moves[k]]));
  const rig = readRig(scene, new THREE.Matrix4(), ({ name }) => name);
  assert.equal(!!rig, skinned);
  const timeline = { fps: 24, start: 1 };
  const [motion] = (
    rig ? readMotions(scene, new THREE.Matrix4(), rig, found, timeline) : readMovingParts(scene, new THREE.Matrix4(), found, timeline)!
  ).motions;
  // up to the half the in-between shape comes, then it goes as the full one comes
  const strengths = motion.strengths.get(uuid)!;
  assert.deepEqual(
    [0, 6, 12, 18, 24].map((frame) => strengths[frame].map((strength) => +strength.toFixed(4))),
    [
      [0, 0],
      [0.5, 0],
      [1, 0],
      [0.5, 0.5],
      [0, 1],
    ],
  );
}

// a shape the take leaves alone keeps its strength while the figure moves
const restingScene = readFbx(ufbx, new TextEncoder().encode(shapedFile.replace('C: "OO",84,61\n', '')).buffer, new THREE.LoadingManager());
const restingShapes = readShapes(restingScene, new THREE.Matrix4());
const restingRig = readRig(restingScene, new THREE.Matrix4(), ({ name }) => name)!;
const [resting] = readMotions(restingScene, new THREE.Matrix4(), restingRig, restingShapes, { fps: 24, start: 1 }).motions;
const [[, restingStrengths]] = resting.strengths;
assert.ok(
  restingStrengths.every(([half, full]) => half === 0.5 && full === 0),
  `stands at ${restingStrengths[0]}`,
);

// colours per corner go out and come back beside a plain material, which keeps its own look
const vertexColours = material('Vertex', '#ffffff');
vertexColours.vertexColors = true;
const patch = new THREE.BufferGeometry();
patch.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
patch.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
const tints = [1, 0, 0, 0, 0.5, 0, 0, 0, 0.2];
patch.setAttribute('color', new THREE.Float32BufferAttribute(tints, 3));
const painted = new THREE.Group();
painted.name = 'Painted';
painted.add(new THREE.Mesh(patch, vertexColours), box(1, red));
const paintedFile = fbxOfScene(painted, () => undefined).buffer as ArrayBuffer;
const paintedBack = readFbx(ufbx, paintedFile, new THREE.LoadingManager())
  .getObjectByName('Painted')!
  .children.find((child) => (child as THREE.Mesh).isMesh) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial[]>;
assert.deepEqual(paintedBack.material.map(({ name, vertexColors }) => [name, vertexColors]).sort(), [
  ['Red', false],
  ['Vertex', true],
]);
const { start } = paintedBack.geometry.groups[paintedBack.material.findIndex(({ vertexColors }) => vertexColors)];
const cameBack = Array.from(paintedBack.geometry.attributes.color.array).slice(start * 3, start * 3 + 9);
assert.ok(
  cameBack.every((part, k) => Math.abs(part - tints[k]) < 1e-4),
  `colours ${cameBack}`,
);

// the further pictures of a material: normal, roughness and metalness, the last two with their channel
const physical = material('Physical', '#ffffff');
[physical.normalMap, physical.roughnessMap] = [new THREE.Texture(), new THREE.Texture()];
physical.metalnessMap = physical.roughnessMap;
physical.metalness = 0.6;
// it glows in its own picture, which is one in the file too
physical.emissive.set('#ffffff');
physical.emissiveIntensity = 2.5;
[physical.map, physical.alphaTest] = [new THREE.Texture(), 0.5];
physical.emissiveMap = physical.map;
const asked: (number | undefined)[] = [];
const plated = new THREE.Group();
plated.name = 'Plated';
plated.add(box(1, physical));
const platedFile = fbxOfScene(plated, (_texture, channel) => {
  asked.push(channel);
  return `data:image/png;base64,${PNG}`;
});
const readPlated = (file: Uint8Array) =>
  readFbx(ufbx, file.buffer as ArrayBuffer, new THREE.LoadingManager(), (_url, _name, done) => {
    done();
    return new THREE.Texture();
  })
    .getObjectByName('Plated')!
    .children.find((child) => (child as THREE.Mesh).isMesh) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
const platedBack = readPlated(platedFile);
assert.equal(platedBack.material.alphaMap, null, 'the holes are the picture’s own');
// a picture of its own for the holes: what was the metalness, under a name of the same length
const masked = Buffer.from(Buffer.from(platedFile).toString('latin1').replaceAll('ReflectionFactor', 'TransparentColor'), 'latin1');
assert.ok(readPlated(new Uint8Array(masked)).material.alphaMap, 'a mask');
assert.deepEqual(asked, [undefined, undefined, 1, 2, undefined]);
assert.ok(platedBack.material.emissiveMap && platedBack.material.emissiveMap === platedBack.material.map, 'glows as it looks');
assert.deepEqual([platedBack.material.emissive.getHexString(), platedBack.material.emissiveIntensity], ['ffffff', 2.5]);
// a plain glow keeps its colour and strength, the rest does not glow
const ember = material('Ember', '#200000');
ember.emissive.set('#ff8000');
ember.emissiveIntensity = 3;
const embers = new THREE.Group();
embers.name = 'Plated';
embers.add(box(1, ember));
const emberBack = readPlated(fbxOfScene(embers, () => undefined as never)).material;
assert.deepEqual([emberBack.emissive.getHexString(), emberBack.emissiveIntensity], ['ff8000', 3]);
assert.equal(house.material[0].emissive.getHex() * house.material[0].emissiveIntensity, 0);
assert.deepEqual([platedBack.material.alphaTest, platedBack.material.opacity], [0.5, 1], 'holes of the picture');
const { normalMap, roughnessMap, metalnessMap, metalness } = platedBack.material;
assert.ok(Math.abs(metalness - 0.6) < 1e-3, `metalness ${metalness}`);
assert.deepEqual([!!normalMap, !!roughnessMap, !!metalnessMap], [true, true, true], 'pictures');

// pictures on the second texture coordinates: the set goes into the file, and each picture says which is its own
const veneer = material('Veneer', '#ffffff');
[veneer.map, veneer.normalMap, veneer.emissiveMap] = [new THREE.Texture(), new THREE.Texture(), new THREE.Texture()];
veneer.emissive.set('#ffffff');
veneer.normalMap.channel = veneer.emissiveMap.channel = 1;
const twoSets = box(1, veneer);
const { uv } = twoSets.geometry.attributes;
twoSets.geometry.setAttribute(
  'uv1',
  new THREE.BufferAttribute(
    Float32Array.from(uv.array, (value) => value * 0.25 + 0.5),
    2,
  ),
);
const veneered = new THREE.Group();
veneered.name = 'Plated';
// beside it a mesh with one set, whose second then is its first
const oneSet = box(1, material('Plain', '#808080'));
veneered.add(twoSets, oneSet);
const veneerBack = readPlated(fbxOfScene(veneered, () => `data:image/png;base64,${PNG}`));
const veneerLook = [veneerBack.material].flat()[0];
assert.deepEqual([veneerLook.map!.channel, veneerLook.normalMap!.channel, veneerLook.emissiveMap!.channel], [0, 1, 1]);
const [setA, setB] = [veneerBack.geometry.attributes.uv, veneerBack.geometry.attributes.uv1];
assert.equal(setB.count, setA.count);
const halves = [0, 0];
for (let corner = 0; corner < setA.count; corner++) {
  const [a, b] = [setA.getX(corner), setB.getX(corner)];
  assert.ok(Math.abs(b - a * 0.25 - 0.5) < 1e-6 || Math.abs(b - a) < 1e-6, `${a} ${b}`);
  halves[Math.abs(b - a * 0.25 - 0.5) < 1e-6 ? 0 : 1]++;
}
assert.deepEqual(halves, [36, 36]);

// a picture that repeats: Autodesk's programs write how often, Blender the size of one
const repeating = (creator: string) => `; FBX 7.4.0 project file
FBXHeaderExtension:  {
  FBXVersion: 7400
  Creator: "${creator}"
}
Objects:  {
  Geometry: 1, "Geometry::Plated", "Mesh" {
    Vertices: *9 { a: 0,0,0,1,0,0,0,1,0 }
    PolygonVertexIndex: *3 { a: 0,1,-3 }
    LayerElementUV: 0 {
      Name: "map1"
      MappingInformationType: "ByPolygonVertex"
      ReferenceInformationType: "Direct"
      UV: *6 { a: 0,0,1,0,0,1 }
    }
    LayerElementMaterial: 0 {
      MappingInformationType: "AllSame"
      ReferenceInformationType: "IndexToDirect"
      Materials: *1 { a: 0 }
    }
    Layer: 0 {
      LayerElement:  { Type: "LayerElementUV"
        TypedIndex: 0 }
      LayerElement:  { Type: "LayerElementMaterial"
        TypedIndex: 0 }
    }
  }
  Model: 2, "Model::Plated", "Mesh" { }
  Material: 3, "Material::Tiles", "" { ShadingModel: "phong" }
  Texture: 4, "Texture::Tiles", "" {
    Properties70:  {
      P: "Translation", "Vector", "", "A",0.25,0,0
      P: "Scaling", "Vector", "", "A",4,2,1
    }
    RelativeFilename: "tiles.png"
  }
}
Connections:  {
  C: "OO",1,2
  C: "OO",2,0
  C: "OO",3,2
  C: "OP",4,3, "DiffuseColor"
}
`;
const placeOf = (creator: string) => {
  const scene = readFbx(
    ufbx,
    new TextEncoder().encode(repeating(creator)).slice().buffer,
    new THREE.LoadingManager(),
    (_url, _name, done) => {
      done();
      return new THREE.Texture();
    },
  );
  let map: THREE.Texture | null = null;
  scene.traverse((node) => {
    map ??= [(node as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material].flat()[0]?.map ?? null;
  });
  return new THREE.Vector2(1, 1).applyMatrix3(uvMatrix(map!)).toArray();
};
assert.deepEqual(placeOf('FBX SDK/FBX Plugins version 2020.3'), [4.25, 2]);
assert.deepEqual(placeOf('Blender (stable FBX IO) - 4.2.0'), [(1 - 0.25) / 4, 0.5]);

// what a hidden node hides, and the levels of detail that lie at one place: only the finest comes in
const parted = (creator: string) => {
  const model = (id: number, name: string, kind: string, props = '') =>
    `Model: ${id}, "Model::${name}", "${kind}" { Properties70:  { ${props} } }\n`;
  const hidden = 'P: "Visibility", "Visibility", "", "A",0';
  const alone = 'P: "Visibility Inheritance", "Visibility Inheritance", "", "",0';
  const links = [
    [2, 0],
    [3, 2],
    [4, 2],
    [5, 0],
    [6, 5],
    [7, 5],
    [8, 7],
    [9, 0],
    [10, 5],
    [1, 3],
    [1, 4],
    [1, 6],
    [1, 8],
    [1, 9],
  ];
  return `; FBX 7.4.0 project file
FBXHeaderExtension:  {
  FBXVersion: 7400
  Creator: "${creator}"
}
Objects:  {
  Geometry: 1, "Geometry::Part", "Mesh" {
    Vertices: *9 { a: 0,0,0,1,0,0,0,1,0 }
    PolygonVertexIndex: *3 { a: 0,1,-3 }
  }
  ${model(2, 'Hidden', 'Null', hidden)}${model(3, 'Below', 'Mesh')}${model(4, 'BelowAlone', 'Mesh', alone)}
  ${model(5, 'Levels', 'LodGroup')}${model(6, 'Fine', 'Mesh')}${model(7, 'Coarse', 'Null')}${model(8, 'CoarsePart', 'Mesh')}
  ${model(9, 'Free', 'Mesh')}
  NodeAttribute: 10, "NodeAttribute::Levels", "LodGroup" { TypeFlags: "LodGroup" }
}
Connections:  {
${links.map(([from, to]) => `  C: "OO",${from},${to}`).join('\n')}
}
`;
};
const partsShown = (creator: string) => {
  const names: string[] = [];
  const scene = readFbx(ufbx, new TextEncoder().encode(parted(creator)).slice().buffer, new THREE.LoadingManager());
  scene.traverse((node) => {
    if ((node as THREE.Mesh).isMesh) {
      names.push(node.parent!.name);
    }
  });
  return [scene.userData.leftOut, ...names.sort()];
};
assert.deepEqual(partsShown('FBX SDK/FBX Plugins version 2020.3'), [{ hidden: 1, coarser: 1, unread: 0 }, 'BelowAlone', 'Fine', 'Free']);
assert.deepEqual(partsShown('Blender (stable FBX IO) - 4.2.0'), [
  { hidden: 0, coarser: 1, unread: 0 },
  'Below',
  'BelowAlone',
  'Fine',
  'Free',
]);

// lines: a drawn one, a curve (a quarter circle), an edge without a face in a mesh – all in metres where the mesh lies
const drawing = `; FBX 7.4.0 project file
FBXHeaderExtension:  {
  FBXVersion: 7400
}
GlobalSettings:  {
  Version: 1000
  Properties70:  {
    P: "UnitScaleFactor", "double", "Number", "",1
  }
}
Objects:  {
  Geometry: 1, "Geometry::Drawn", "Line" {
    Points: *9 { a: 0,0,0,100,0,0,100,200,0 }
    PointsIndex: *3 { a: 0,1,-3 }
  }
  Geometry: 2, "Geometry::Bent", "NurbsCurve" {
    NurbsCurveVersion: 100
    Order: 3
    Dimension: 3
    Form: "Open"
    Rational: 1
    Points: *12 { a: 100,0,0,1,100,100,0,0.70710678118,0,100,0,1 }
    KnotVector: *6 { a: 0,0,0,1,1,1 }
  }
  Geometry: 3, "Geometry::Edged", "Mesh" {
    Vertices: *12 { a: 0,0,0,100,0,0,0,100,0,0,0,300 }
    PolygonVertexIndex: *5 { a: 0,1,-3,0,-4 }
  }
  Model: 4, "Model::Drawn", "Line" { }
  Model: 5, "Model::Bent", "NurbsCurve" { }
  Model: 6, "Model::Edged", "Mesh" { }
  Geometry: 7, "Geometry::Cut", "TrimNurbsSurface" { }
  Model: 8, "Model::Cut", "TrimNurbsSurface" { }
}
Connections:  {
  C: "OO",4,0
  C: "OO",5,0
  C: "OO",6,0
  C: "OO",1,4
  C: "OO",2,5
  C: "OO",3,6
  C: "OO",8,0
  C: "OO",7,8
}
`;
/** per node with lines the ends of each, in the scene */
const linesOf = (scene: THREE.Object3D) => {
  const found: Record<string, number[][]> = {};
  scene.traverse((object) => {
    if ((object as THREE.LineSegments).isLineSegments) {
      const { position } = (object as THREE.LineSegments).geometry.attributes;
      found[object.parent!.name] = Array.from({ length: position.count }, (_, k) =>
        new THREE.Vector3()
          .fromBufferAttribute(position, k)
          .applyMatrix4(object.matrixWorld)
          .toArray()
          .map((part) => +part.toFixed(4) + 0),
      );
    }
  });
  return found;
};
const drawnScene = readFbx(ufbx, new TextEncoder().encode(drawing).slice().buffer, new THREE.LoadingManager());
assert.deepEqual(drawnScene.userData.leftOut, { hidden: 0, coarser: 0, unread: 1 });
const curves = linesOf(drawnScene);
assert.deepEqual(curves.Drawn, [
  [0, 0, 0],
  [1, 0, 0],
  [1, 0, 0],
  [1, 2, 0],
]);
assert.deepEqual(curves.Edged, [
  [0, 0, 0],
  [0, 0, 3],
]);
assert.equal(curves.Bent.length, 16);
assert.ok(curves.Bent.every(([x, y]) => Math.abs(Math.hypot(x, y) - 1) < 1e-3));

// ours: beside a mesh, and alone (no material then); z up becomes y up
const edged = new THREE.Group();
const segment = (...ends: number[]) =>
  new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(ends, 3)));
const [beside, lonely] = ['Beside', 'Lonely'].map((name) => Object.assign(new THREE.Group(), { name }));
beside.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), new THREE.MeshStandardMaterial()), segment(0, 0, 0, 0, 0, 2));
lonely.add(segment(1, 0, 0, 1, 3, 0, 1, 3, 0, 2, 3, 0));
edged.add(beside, lonely);
const reread = readFbx(ufbx, fbxOfScene(edged, () => undefined).slice().buffer as ArrayBuffer, new THREE.LoadingManager());
assert.deepEqual(linesOf(reread), {
  Beside: [
    [0, 0, 0],
    [0, 2, 0],
  ],
  Lonely: [
    [1, 0, 0],
    [1, 0, -3],
    [1, 0, -3],
    [2, 0, -3],
  ],
});

// a NURBS surface: a quarter of a cylinder of radius 1 m, 2 m high, in its material
const barrel = `; FBX 7.4.0 project file
FBXHeaderExtension:  {
  FBXVersion: 7400
}
Objects:  {
  Geometry: 1, "Geometry::Barrel", "NurbsSurface" {
    Type: "NurbsSurface"
    NurbsSurfaceOrder: 3,2
    Dimensions: 3,2
    Step: 6,1
    Form: "Open","Open"
    FlipNormals: 0
    Points: *24 { a: 100,0,0,1,100,0,100,0.70710678118,0,0,100,1,100,200,0,1,100,200,100,0.70710678118,0,200,100,1 }
    KnotVectorU: *6 { a: 0,0,0,1,1,1 }
    KnotVectorV: *4 { a: 0,0,1,1 }
  }
  Model: 2, "Model::Barrel", "NurbsSurface" { }
  Material: 3, "Material::Wood", "" { }
}
Connections:  {
  C: "OO",2,0
  C: "OO",1,2
  C: "OO",3,2
}
`;
for (const flip of [0, 1]) {
  const found: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] = [];
  readFbx(
    ufbx,
    new TextEncoder().encode(barrel.replace('FlipNormals: 0', `FlipNormals: ${flip}`)).slice().buffer,
    new THREE.LoadingManager(),
  ).traverse((object) => (object as THREE.Mesh).isMesh && found.push(object as (typeof found)[0]));
  assert.deepEqual(
    found.map((mesh) => [mesh.parent!.name, mesh.material.name]),
    [['Barrel', 'Wood']],
  );
  const { position, normal } = found[0].geometry.attributes;
  assert.equal(position.count, 6 * 2 * 3, 'as many steps as the file says');
  for (let k = 0; k < position.count; k++) {
    const point = new THREE.Vector3().fromBufferAttribute(position, k).applyMatrix4(found[0].matrixWorld);
    assert.ok(Math.abs(Math.hypot(point.x, point.z) - 1) < 1e-3 && (Math.abs(point.y) < 1e-6 || Math.abs(point.y - 2) < 1e-6));
  }
  // the corners run round as the normals say
  const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(position, k));
  const round = b.sub(a).cross(c.sub(a)).normalize();
  assert.ok(round.dot(new THREE.Vector3().fromBufferAttribute(normal, 0)) > 0.9);
}

// a broken file says why
assert.throws(() => readFbx(ufbx, new Uint8Array([1, 2, 3, 4]).buffer, new THREE.LoadingManager()), /./);
console.log('ufbx: ok');
