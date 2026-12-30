import * as THREE from 'three';

/**
 * Ted's hat for winter: red felt that rises from a fur cuff, bends over and hangs down at one side with a fur bobble at
 * its end. Measured from the mesh of his head, in the frame where he looks along +z; its origin is the middle of the cuff.
 */

/** half the width and half the depth of the head with its hair where the cuff sits */
const RIM = { x: 0.212, z: 0.25 };
/** the middle of the hat from the cuff to its tip: up, the bend, down at his left */
const PATH = new THREE.CatmullRomCurve3(
  [
    [0, 0, 0],
    [-0.005, 0.1, -0.005],
    [0.015, 0.19, -0.01],
    [0.085, 0.255, 0.005],
    [0.175, 0.225, 0.035],
    [0.235, 0.13, 0.06],
    [0.255, 0.03, 0.075],
  ].map(([x, y, z]) => new THREE.Vector3(x, y, z)),
);
/** how wide it is along that way, as a share of the cuff */
const WIDTHS = [1, 0.95, 0.76, 0.5, 0.34, 0.22, 0.1];
const COLOURS = { felt: '#a01019', shine: '#ff6f61', fur: '#f4f0e8', furShade: '#b9b2a6' };

const { lerp, seededRandom, smoothstep } = THREE.MathUtils;
const bell = (value: number, width: number) => Math.exp(-((value / width) ** 2));

/** the felt: rings along the path, with soft folds and a crease where it bends */
const feltShape = () => {
  const RINGS = 64;
  const ROUND = 56;
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  const front = new THREE.Vector3(0, 0, 1);
  for (let ring = 0; ring <= RINGS; ring++) {
    const share = ring / RINGS;
    const middle = PATH.getPoint(share);
    const along = PATH.getTangent(share);
    const side = along.clone().cross(front).normalize();
    const depth = side.clone().cross(along);
    const step = Math.min(share * (WIDTHS.length - 1), WIDTHS.length - 1.001);
    const width = lerp(WIDTHS[Math.floor(step)], WIDTHS[Math.floor(step) + 1], step % 1);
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

/** the hat, hidden until asked for; `drawHatOverHair` has to be called for each copy of it */
export const winterHat = () => {
  const hat = new THREE.Group();
  hat.name = 'hat';
  const felt = new THREE.Mesh(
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
  felt.name = 'felt';
  const furry = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  const ring = new THREE.TorusGeometry(1, 0.13, 14, 160);
  ring.rotateX(Math.PI / 2);
  // the ring's own height is scaled apart from its width: it is as thick as it is high
  ring.scale(RIM.x + 0.012, 0.3, RIM.z + 0.012);
  ring.computeVertexNormals();
  const cuff = new THREE.Mesh(fur(ring, 5200, 0.017), furry);
  cuff.position.y = 0.012;
  const ball = new THREE.SphereGeometry(0.05, 28, 20);
  const bobble = new THREE.Mesh(fur(ball, 1700, 0.02), furry);
  bobble.position.copy(PATH.getPoint(1)).add(new THREE.Vector3(0.004, -0.035, 0.004));
  hat.add(felt, cuff, bobble);
  for (const piece of hat.children) {
    piece.renderOrder = 2;
  }
  felt.renderOrder = 1;
  hat.visible = false;
  return hat;
};

/** single strands of his hair would reach through any hat: it is drawn after him, as if nothing were there yet */
export const drawHatOverHair = (hat: THREE.Object3D) => {
  hat.getObjectByName('felt')!.onBeforeRender = (renderer) => renderer.clearDepth();
};
