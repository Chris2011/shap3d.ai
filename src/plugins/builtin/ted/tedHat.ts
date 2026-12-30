import * as THREE from 'three';

/**
 * Ted's hat for winter: red felt that rises from a fur cuff, bends over and hangs down at one side with a fur bobble at
 * its end. The hanging part has weight: a chain of points in the world that lags behind the head, swings and settles.
 * Measured from the mesh of his head, in the frame where he looks along +z; its origin is the middle of the cuff.
 */

/** half the width and half the depth of the head where the cuff sits – his hair is pressed flat below the felt */
const RIM = { x: 0.165, z: 0.2 };
/** the middle of the hat from the cuff to its tip: up, the bend, down at his left */
const PATH = new THREE.CatmullRomCurve3(
  [
    [0, 0, 0],
    [0, 0.08, -0.008],
    [0.008, 0.155, -0.014],
    [0.062, 0.212, -0.004],
    [0.135, 0.185, 0.022],
    [0.186, 0.1, 0.045],
    [0.206, 0.005, 0.055],
  ].map(([x, y, z]) => new THREE.Vector3(x, y, z)),
);
/** how wide it is along that way, as a share of the cuff */
const WIDTHS = [1, 1.02, 0.9, 0.6, 0.42, 0.29, 0.14];
/** where along the way the joints of the hanging part sit; before the first the felt lies on his head */
const JOINTS = [0.45, 0.59, 0.73, 0.87, 1];
const BOBBLE = 0.043;
const COLOURS = { felt: '#a01019', shine: '#ff6f61', fur: '#f4f0e8', furShade: '#b9b2a6' };

const { lerp, seededRandom, smoothstep } = THREE.MathUtils;
/** the hat's width at a place along the way */
const widthAt = (share: number) => {
  const step = Math.min(share * (WIDTHS.length - 1), WIDTHS.length - 1.001);
  return lerp(WIDTHS[Math.floor(step)], WIDTHS[Math.floor(step) + 1], step % 1);
};
const bell = (value: number, width: number) => Math.exp(-((value / width) ** 2));

/** the felt: rings along the path, with soft folds and a crease where it bends */
const feltShape = () => {
  const RINGS = 64;
  const ROUND = 56;
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  const skinIndex: number[] = [];
  const skinWeight: number[] = [];
  const front = new THREE.Vector3(0, 0, 1);
  for (let ring = 0; ring <= RINGS; ring++) {
    const share = ring / RINGS;
    const middle = PATH.getPoint(share);
    const along = PATH.getTangent(share);
    const side = along.clone().cross(front).normalize();
    const depth = side.clone().cross(along);
    const width = widthAt(share);
    const joint = Math.max(0, JOINTS.filter((at) => at <= share).length - 1);
    const next = JOINTS[Math.min(joint + 1, JOINTS.length - 1)];
    const over = share < JOINTS[0] || next === JOINTS[joint] ? 0 : (share - JOINTS[joint]) / (next - JOINTS[joint]);
    // oval like the head at the cuff, round at the tip
    const deep = lerp(RIM.z, RIM.x, smoothstep(share, 0, 0.5));
    for (let turn = 0; turn <= ROUND; turn++) {
      const angle = (turn / ROUND) * Math.PI * 2;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      const folds = 0.035 * Math.sin(angle * 3 + share * 7) * smoothstep(share, 0.08, 0.35);
      // the inner side of the bend is pressed together
      const crease = 0.09 * Math.sin(share * 62) * bell(share - 0.44, 0.13) * Math.max(0, 0.35 + cos * 0.65);
      const radius = width * (1 + folds + crease);
      const point = middle
        .clone()
        .addScaledVector(side, cos * radius * RIM.x)
        .addScaledVector(depth, sin * radius * deep);
      positions.push(point.x, point.y, point.z);
      // it bends evenly from one joint to the next
      skinIndex.push(joint, Math.min(joint + 1, JOINTS.length - 1), 0, 0);
      skinWeight.push(1 - over, over, 0, 0);
      uvs.push((turn / ROUND) * 6, share * 8);
      if (ring < RINGS && turn < ROUND) {
        const at = ring * (ROUND + 1) + turn;
        index.push(at, at + ROUND + 1, at + 1, at + 1, at + ROUND + 1, at + ROUND + 2);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
};

/** the grain of felt, as heights: fine fibres in every direction */
const feltGrain = () => {
  const SIZE = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#808080';
  context.fillRect(0, 0, SIZE, SIZE);
  seededRandom(7);
  for (let fibre = 0; fibre < 5000; fibre++) {
    const [x, y, way] = [seededRandom() * SIZE, seededRandom() * SIZE, seededRandom() * Math.PI];
    context.strokeStyle = seededRandom() < 0.5 ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.22)';
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + Math.cos(way) * 9, y + Math.sin(way) * 9);
    context.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
};

/** fur on a round body: tufts that stand out of it, bent a little at random, dark at their roots */
const fur = (body: THREE.BufferGeometry, count: number, length: number) => {
  const [position, normal] = [body.getAttribute('position'), body.getAttribute('normal')];
  const [root, tip] = [new THREE.Color(COLOURS.furShade), new THREE.Color(COLOURS.fur)];
  const positions: number[] = [];
  const normals: number[] = [];
  const colours: number[] = [];
  const add = (point: THREE.Vector3, out: THREE.Vector3, colour: THREE.Color) => {
    positions.push(point.x, point.y, point.z);
    normals.push(out.x, out.y, out.z);
    colours.push(colour.r, colour.g, colour.b);
  };
  const index = body.getIndex()!;
  // the body itself, in the shade between the tufts
  for (let corner = 0; corner < index.count; corner++) {
    const vertex = index.getX(corner);
    add(new THREE.Vector3().fromBufferAttribute(position, vertex), new THREE.Vector3().fromBufferAttribute(normal, vertex), root);
  }
  const some = (size: number) => new THREE.Vector3(seededRandom() - 0.5, seededRandom() - 0.5, seededRandom() - 0.5).multiplyScalar(size);
  seededRandom(11);
  for (let tuft = 0; tuft < count; tuft++) {
    const vertex = Math.floor(seededRandom() * position.count);
    const out = new THREE.Vector3().fromBufferAttribute(normal, vertex);
    const foot = new THREE.Vector3().fromBufferAttribute(position, vertex).add(some(length * 0.9));
    const way = out
      .clone()
      .add(some(1.5))
      .normalize()
      .multiplyScalar(length * (0.6 + seededRandom() * 0.6));
    const across = way.clone().cross(some(1)).normalize();
    const beside = way.clone().cross(across).normalize();
    const feet = [0, 1, 2].map((k) => {
      const angle = (k / 3) * Math.PI * 2;
      return foot
        .clone()
        .addScaledVector(across, Math.cos(angle) * length * 0.14)
        .addScaledVector(beside, Math.sin(angle) * length * 0.14);
    });
    const end = foot.clone().add(way);
    const light = tip.clone().multiplyScalar(0.9 + seededRandom() * 0.15);
    const middle = root.clone().lerp(light, 0.55);
    for (let k = 0; k < 3; k++) {
      add(feet[k], out, middle);
      add(feet[(k + 1) % 3], out, middle);
      add(end, out, light);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  return geometry;
};

/** the hat, hidden until asked for */
export const winterHat = () => {
  const hat = new THREE.Group();
  hat.name = 'hat';
  const joints = JOINTS.map((share, index) => {
    const bone = new THREE.Bone();
    bone.name = `hatJoint${index}`;
    bone.position.copy(PATH.getPoint(share));
    bone.updateMatrixWorld();
    return bone;
  });
  const felt = new THREE.SkinnedMesh(
    feltShape(),
    new THREE.MeshPhysicalMaterial({
      color: COLOURS.felt,
      roughness: 0.95,
      sheen: 0.2,
      sheenRoughness: 0.5,
      sheenColor: COLOURS.shine,
      bumpMap: feltGrain(),
      bumpScale: 1.5,
      side: THREE.DoubleSide,
    }),
  );
  felt.bind(new THREE.Skeleton(joints));
  // it never leaves the picture, and its box is that of the hat at rest
  felt.frustumCulled = false;
  const furry = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  const ring = new THREE.TorusGeometry(1, 0.13, 14, 140);
  ring.rotateX(Math.PI / 2);
  // the ring's own height is scaled apart from its width: it is as thick as it is high
  ring.scale(RIM.x + 0.01, 0.24, RIM.z + 0.01);
  ring.computeVertexNormals();
  const cuff = new THREE.Mesh(fur(ring, 4600, 0.014), furry);
  cuff.position.y = 0.008;
  const ball = new THREE.SphereGeometry(BOBBLE, 28, 20);
  const bobble = new THREE.Mesh(fur(ball, 1700, 0.017), furry);
  bobble.position.set(0.002, -BOBBLE * 0.75, 0.002);
  joints.at(-1)!.add(bobble);
  hat.add(...joints, felt, cuff);
  hat.visible = false;
  return hat;
};

/** his hair pressed flat below the hat, so no strand reaches through it; `at` is where the hat sits */
export const tuckHair = (geometry: THREE.BufferGeometry, at: THREE.Vector3) => {
  if (geometry.userData.tucked) {
    return;
  }
  geometry.userData.tucked = true;
  const position = geometry.getAttribute('position');
  const TOP = 0.06;
  for (let vertex = 0; vertex < position.count; vertex++) {
    const point = new THREE.Vector3().fromBufferAttribute(position, vertex).sub(at);
    const under = smoothstep(point.y, -0.04, 0);
    if (!under) {
      continue;
    }
    point.y = Math.min(point.y, TOP + (point.y - TOP) * 0.1);
    // the crown rises almost straight: the way's height is the height above the cuff
    const share = (Math.max(0, point.y) / 0.155) * (2 / (WIDTHS.length - 1));
    const middle = PATH.getPoint(Math.min(share, 0.4));
    const [x, z] = [point.x - middle.x, point.z - middle.z];
    const out = Math.hypot(x / RIM.x, z / RIM.z) / (widthAt(share) * lerp(0.92, 0.6, smoothstep(point.y, 0, 0.04)));
    if (out > 1) {
      const flat = lerp(1, 1 / out, under);
      point.set(middle.x + x * flat, point.y, middle.z + z * flat);
    }
    position.setXYZ(vertex, ...point.add(at).toArray());
  }
  position.needsUpdate = true;
};

const STEP = 1 / 120;
const GRAVITY = 11;
/** what is left of the speed after a second: felt and fur are slowed by the air */
const DRAG = 0.05;
/** how strongly each joint is drawn back to the hat's own shape: stiff at the bend, loose at the tip */
const STIFF = [0, 260, 110, 60, 36];

/**
 * The hanging part of a hat moves: called with the time in seconds before each picture. Points in the world, pulled by
 * their weight and by the felt's stiffness, held at their distances and kept off the cuff; the joints follow them.
 */
export const hatSwing = (hat: THREE.Object3D) => {
  const joints = JOINTS.map((_, index) => hat.getObjectByName(`hatJoint${index}`)!);
  const rest = JOINTS.map((share) => PATH.getPoint(share));
  const lengths = rest.map((point, index) => (index ? point.distanceTo(rest[index - 1]) : 0));
  const now = rest.map(() => new THREE.Vector3());
  const before = rest.map(() => new THREE.Vector3());
  const goal = new THREE.Vector3();
  const inside = new THREE.Matrix4();
  let last = -1;

  const up = new THREE.Vector3();

  const step = () => {
    for (let index = 1; index < now.length; index++) {
      const point = now[index];
      const speed = point
        .clone()
        .sub(before[index])
        .multiplyScalar(DRAG ** STEP);
      before[index].copy(point);
      goal.copy(rest[index]).applyMatrix4(hat.matrixWorld);
      // the shape at rest is that of the hat hanging upright: the felt bears its weight there, and turns with the head
      goal.addScaledVector(up, GRAVITY / STIFF[index]);
      point
        .add(speed)
        .addScaledVector(goal.sub(before[index]), STIFF[index] * STEP * STEP)
        .setY(point.y - GRAVITY * STEP * STEP);
    }
    now[0].copy(rest[0]).applyMatrix4(hat.matrixWorld);
    for (let round = 0; round < 4; round++) {
      for (let index = 1; index < now.length; index++) {
        const way = now[index].clone().sub(now[index - 1]);
        // too long: positive, back to the joint before; too short: negative, away from it
        way.setLength(way.length() - lengths[index]);
        now[index].addScaledVector(way, index === 1 ? -1 : -0.5);
        if (index > 1) {
          now[index - 1].addScaledVector(way, 0.5);
        }
      }
    }
    // the bobble lies against the cuff, it does not sink in
    const tip = now.at(-1)!;
    const local = tip.clone().applyMatrix4(inside);
    const reach = Math.hypot(local.x / (RIM.x + BOBBLE * 0.9), local.z / (RIM.z + BOBBLE * 0.9));
    if (reach < 1 && local.y < 0.1) {
      tip.copy(local.set(local.x / reach, local.y, local.z / reach).applyMatrix4(hat.matrixWorld));
    }
  };

  return (seconds: number) => {
    hat.updateWorldMatrix(true, false);
    inside.copy(hat.matrixWorld).invert();
    up.setFromMatrixColumn(hat.matrixWorld, 1);
    let steps = Math.round(Math.min(0.1, seconds - last) / STEP);
    if (last < 0) {
      now.forEach((point, index) => before[index].copy(point.copy(rest[index]).applyMatrix4(hat.matrixWorld)));
      // hung already when he first shows
      steps = 240;
    }
    last = last < 0 ? seconds : last + Math.max(steps * STEP, seconds - last - 0.1);
    for (let count = 0; count < steps; count++) {
      step();
    }
    const places = now.map((point) => point.clone().applyMatrix4(inside));
    // the first joint belongs to the crown and stays
    joints.slice(1).forEach((joint, above) => {
      const index = above + 1;
      joint.position.copy(places[index]);
      const was = rest[index].clone().sub(rest[above]).normalize();
      joint.quaternion.setFromUnitVectors(was, places[index].clone().sub(places[above]).normalize());
    });
  };
};
