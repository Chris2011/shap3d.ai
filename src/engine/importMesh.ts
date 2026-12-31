import * as THREE from 'three';
import type { MaterialDef, Model } from '../core/document';
import { Entities, type Definition } from '../core/model';
import { colorsOfFace } from '../core/plainColor';
import { t } from '../i18n';
import { keepShapes, readShapes } from './importShapes';
import { runMeshJob } from '../scripting/meshJobs';
import { unpackInto } from '../scripting/preparedMesh';
import { firstOfCopies } from './importCopies';
import { drawableOf, importedGlow, importedImage, importedMaps, importedShine, importedTile, leadingMap, secondMap } from './importTexture';
import { buildRig, keepHidden, markSkin, readMotions, readMovingParts, readRig, type ImportedMotion } from './importRig';
import { readCameras, type ImportedCamera } from './importCameras';
import { readLights, type ImportedLight } from './importLights';
import { readSun, type ImportedSun } from './importSun';
import { readLooks, type MaterialLook } from './importLooks';
import { dropCollisionBodies } from './importCollision';
import { dropCoarserLevels } from './importLevels';
import { drawLines } from './importLines';
import { simplifyToLimit, triangleCount, uvAttribute, uvMatrix } from './meshSimplify';

/**
 * Turns a loaded three.js scene (Collada, glTF, OBJ, STL) into our entities: one group per named node, copies as one
 * component, materials with colour, opacity and picture, front/back faces merged. The input must already be Z-up in metres
 * (pass `conv` to rotate/scale it).
 */
export interface ImportResult {
  triangles: number;
  groups: number;
  materials: number;
  skipped: number;
  /** coarser levels of detail left out, as they lie on a finer one */
  coarser: number;
  /** collision bodies of game files left out */
  collision: number;
  /** edges made of the file's lines, and those over the limit – known once built */
  lines: number;
  linesSkipped: number;
  /** the triangles the file had when it was made coarser to fit the limit – 0 when it was not */
  simplifiedFrom: number;
  /** puts the materials and groups into the model (inside its undo step); returns what holds them */
  build: () => Entities;
  /** the bones of the figure in it – 0: none */
  bones: number;
  /** the motions its bones or parts got keys from – the first one plays, the others are clips */
  motions: ImportedMotion[];
  /** the file's cameras, in the model's coordinates – the import makes scenes of them, and cameras of the timeline of those that move */
  cameras: ImportedCamera[];
  /** its lamps, in the model's coordinates – they go on the timeline, the Animation plugin shows them */
  lights: ImportedLight[];
  /** null: the file has none, or the model holds something already – its sun stays */
  sun: ImportedSun | null;
  /** its materials that change over time, by their names in the model */
  looks: Map<string, MaterialLook>;
}
const MAX_TRIANGLES = 200_000;
/** with the copies of components, which only the graphics card draws again */
const MAX_DRAWN = 2_000_000;
/** more nodes than these come in as one: different ones, and all with the copies */
const MAX_NODES = 400;
const MAX_PLACED = 2000;
/** what glTF's loader calls a mesh the file gives no name: the name is the one of the node around it */
const NUMBERED = /^mesh_\d+(_\d+)?(_instance_\d+)?$/;
const WHITE = new THREE.Color(1, 1, 1);
/** the picture is read this small, and this many corners of a mesh are looked at: a mean colour needs no more */
const SAMPLE_SIZE = 64;
const MAX_SAMPLES = 20_000;

/**
 * The mean colour (linear) of a texture at the corners of some triangles; null when it has no readable picture.
 * shortcut: only the first mesh using a material is looked at, a material shared by many meshes could differ – count them all if that shows.
 */
const meanTextureColor = (map: THREE.Texture, geometry: THREE.BufferGeometry, start: number, count: number) => {
  const uv = uvAttribute(geometry, map);
  const image = drawableOf(map);
  if (!uv || !image) {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SAMPLE_SIZE;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  let pixels: Uint8ClampedArray;
  try {
    context.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    pixels = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;
  } catch {
    // compressed textures cannot be drawn, a picture from elsewhere cannot be read back
    return null;
  }
  const matrix = uvMatrix(map);
  const index = geometry.getIndex();
  const point = new THREE.Vector2();
  const sum = new THREE.Color(0, 0, 0);
  const color = new THREE.Color();
  const step = Math.max(1, Math.ceil(count / MAX_SAMPLES));
  let weight = 0;
  for (let i = start; i < start + count; i += step) {
    point.fromBufferAttribute(uv, index ? index.getX(i) : i).applyMatrix3(matrix);
    const u = point.x - Math.floor(point.x);
    const v = point.y - Math.floor(point.y);
    const x = Math.min(SAMPLE_SIZE - 1, Math.floor(u * SAMPLE_SIZE));
    const y = Math.min(SAMPLE_SIZE - 1, Math.floor((map.flipY ? 1 - v : v) * SAMPLE_SIZE));
    const at = (y * SAMPLE_SIZE + x) * 4;
    // see-through pixels hold no colour; means are taken in linear light, or they come out too dark
    const alpha = pixels[at + 3] / 255;
    color.setRGB(pixels[at] / 255, pixels[at + 1] / 255, pixels[at + 2] / 255, THREE.SRGBColorSpace);
    sum.r += color.r * alpha;
    sum.g += color.g * alpha;
    sum.b += color.b * alpha;
    weight += alpha;
  }
  return weight ? sum.multiplyScalar(1 / weight) : null;
};

/** corner normals this close to the face's own (cosine) are only the face's */
const FLAT_COS = 0.999;

/** x, y, z of the normals of one mesh's triangles, if they tell soft edges from hard ones: files without smoothing (STL) shade every face flat */
const tellsSoft = (normals: number[], positions: number[]) => {
  const [a, b, c, normal] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < normals.length; i += 9) {
    a.fromArray(positions, i);
    b.fromArray(positions, i + 3).sub(a);
    c.fromArray(positions, i + 6).sub(a);
    b.cross(c).normalize();
    // a triangle without area has no normal of its own
    if (b.lengthSq() > 0.5 && [0, 3, 6].some((corner) => Math.abs(normal.fromArray(normals, i + corner).dot(b)) < FLAT_COS)) {
      return true;
    }
  }
  return false;
};

/** a corner the file gives no direction */
const NO_NORMAL = [NaN, NaN, NaN];
/** a corner no picture lies on */
const NO_PLACE = [NaN, NaN];
/** a tint this bright (linear) changes nothing to be seen */
const ALMOST_WHITE = 0.995;

/** the timeline of the model's animation (the animation plugin's data animation.scene), or the one a new one starts with */
export const timelineOf = (model: Model) => {
  const stored = model.pluginData?.animation as
    | {
        fps: number;
        start: number;
        end: number;
        cameras: unknown[];
        shots: unknown[];
        sun: { tracks: object };
        lights: unknown[];
        materials: object;
      }
    | undefined;
  return stored ?? { fps: 24, start: 1, end: 1, cameras: [], shots: [], sun: { tracks: {} }, lights: [], materials: {} };
};

export const sceneToEntities = async (
  obj: THREE.Object3D,
  model: Model,
  conv: THREE.Matrix4,
  baseName: string,
  /** colours per corner tint pictures – otherwise a picture takes their place */
  { tints: tintsPictures = false } = {},
): Promise<ImportResult> => {
  obj.updateMatrixWorld(true);
  const isEmpty = !model.root.faces.size && !model.root.instances.size && !Object.keys(timelineOf(model).sun.tracks).length;
  /** a node's name as the file has it: glTF's loader takes out its spaces, numbers equal ones and keeps the file's own aside; Collada's gives null for none */
  const titleOf = ({ name, userData }: THREE.Object3D) =>
    typeof userData.name === 'string' && name.startsWith(THREE.PropertyBinding.sanitizeNodeName(userData.name))
      ? userData.name
      : (name ?? '');
  const collision = dropCollisionBodies(obj, titleOf);
  const coarser = dropCoarserLevels(obj, titleOf);
  const shapes = readShapes(obj, conv);
  const hasShapes = (list: THREE.Mesh[] = []) => list.some(({ uuid }) => shapes.has(uuid));
  // a figure: its meshes lie side by side in one group with the bones, which move them – not in the tree of the file
  const rig = readRig(obj, conv, titleOf);
  if (rig) {
    rig.moving = readMotions(obj, conv, rig, shapes, timelineOf(model));
  }
  const moving = rig ? rig.moving : readMovingParts(obj, conv, shapes, timelineOf(model));
  const motions = moving?.motions ?? [];
  const meshes: THREE.Mesh[] = [];
  const lines: THREE.Line[] = [];
  obj.traverse((object) => {
    // shortcut: lines beside a figure stay out – its parts are skins and their bones
    if ((object as THREE.Line).isLine && !rig) {
      lines.push(object as THREE.Line);
    }
    if ((object as THREE.Mesh).isMesh) {
      meshes.push(object as THREE.Mesh);
    }
  });

  // one group per node that owns geometry (SketchUp/Collada: a node per group or component), in the groups of the
  // named nodes above it, as the file nests them
  const owner = (mesh: THREE.Object3D) =>
    (mesh.name && !NUMBERED.test(mesh.name)) || moving?.nodes.has(mesh) ? mesh : mesh.parent && mesh.parent !== obj ? mesh.parent : mesh;
  const owners = new Map<THREE.Object3D, THREE.Mesh[]>();
  for (const mesh of meshes) {
    const object = owner(mesh);
    (owners.get(object) ?? owners.set(object, []).get(object)!).push(mesh);
  }
  const linesOf = new Map<THREE.Object3D, THREE.Line[]>();
  for (const line of lines) {
    const object = owner(line);
    (linesOf.get(object) ?? linesOf.set(object, []).get(object)!).push(line);
  }
  const nodes = new Set<THREE.Object3D>([...owners.keys(), ...linesOf.keys()]);
  for (const object of rig ? [] : [...nodes]) {
    for (let above = object.parent; above && above !== obj; above = above.parent) {
      if (above.name || moving?.nodes.has(above)) {
        nodes.add(above);
      }
    }
  }
  /** the file's own values of a node (glTF extras, FBX user properties) – they become the group's attributes */
  const ownValues = (node: THREE.Object3D) =>
    Object.entries(node.userData ?? {}).filter(
      ([key, value]) => ['string', 'number', 'boolean'].includes(typeof value) && !(key === 'name' && value === titleOf(node)),
    );
  /** the group a node's group lies in – null: the import's own */
  const parentOf = (node: THREE.Object3D) => {
    if (rig) {
      return null;
    }
    for (let above = node.parent; above && above !== obj; above = above.parent) {
      if (nodes.has(above)) {
        return above;
      }
    }
    return null;
  };
  // a node with nothing of its own around a single one is no group of its own – files wrap parts in such chains
  for (let dropped = true; dropped;) {
    dropped = false;
    const children = new Map<THREE.Object3D, number>();
    for (const node of nodes) {
      const above = parentOf(node);
      if (above) {
        children.set(above, (children.get(above) ?? 0) + 1);
      }
    }
    for (const node of nodes) {
      if (
        !owners.has(node) &&
        !linesOf.has(node) &&
        (children.get(node) ?? 0) <= 1 &&
        !ownValues(node).length &&
        !moving?.nodes.has(node)
      ) {
        nodes.delete(node);
        dropped = true;
      }
    }
  }
  const firstOf = rig
    ? new Map([...nodes].map((node) => [node, node]))
    : firstOfCopies(
        obj,
        nodes,
        (node) => [...(owners.get(node) ?? []), ...(linesOf.get(node) ?? [])],
        parentOf,
        (node) =>
          // what moves or has shapes is no copy: its data is its own
          moving?.nodes.has(node) || hasShapes(owners.get(node)) ? node.uuid : ownValues(node),
      );
  const firsts = [...nodes].filter((node) => firstOf.get(node) === node);
  const useGroups =
    !!rig || ((nodes.size > 1 || !!moving?.nodes.size || !!shapes.size) && firsts.length <= MAX_NODES && nodes.size <= MAX_PLACED);
  // a copy costs no faces: only the first of each counts, unless so many copies are drawn that it matters
  const single = useGroups ? firsts.flatMap((node) => owners.get(node) ?? []) : meshes;
  const countOf = (list: THREE.Mesh[]) => list.reduce((sum, mesh) => sum + triangleCount(mesh.geometry), 0);
  const drawn = countOf(meshes);
  const limit = drawn > MAX_DRAWN ? Math.min(MAX_TRIANGLES, (MAX_DRAWN * countOf(single)) / drawn) : MAX_TRIANGLES;
  const simplifiedFrom = (await simplifyToLimit(single, limit)) && drawn;

  /** the materials that change over time */
  const changing = readLooks(obj, motions[0]?.clip, timelineOf(model));
  // materials: three.js material → model material name
  const matName = new Map<string, string | undefined>();
  /** materials the model does not have yet – added in its undo step */
  const newMaterials: MaterialDef[] = [];
  /** those that show a picture */
  const pictured = new Set<string>();
  const known = () => [...model.materials, ...newMaterials];
  const materialFor = (
    mat: THREE.Material | undefined,
    geometry: THREE.BufferGeometry,
    start: number,
    count: number,
    matrix: THREE.Matrix4,
  ): string | undefined => {
    if (!mat) {
      return undefined;
    }
    if (matName.has(mat.uuid)) {
      return matName.get(mat.uuid);
    }
    const baseColor = (mat as THREE.MeshStandardMaterial).color as THREE.Color | undefined;
    const map = (mat as THREE.MeshStandardMaterial).map;
    const mask = (mat as THREE.MeshStandardMaterial).alphaMap;
    const leading = leadingMap(mat);
    const hex = baseColor ? '#' + baseColor.getHexString(THREE.SRGBColorSpace) : '#cccccc';
    // loaders hand out an unnamed white material when the file has none (STL, OBJ without .mtl) – use the default face colour
    if (!mat.name && hex === '#ffffff' && !leading && !mat.transparent && !changing.has(mat.uuid)) {
      matName.set(mat.uuid, undefined);
      return undefined;
    }
    // the mean colour of the picture where this mesh uses it: the swatch, and the colour when the picture cannot be kept
    const seen = map ? meanTextureColor(map, geometry, start, count) : null;
    // without a readable picture a neutral tone stands in for white
    const color = seen
      ? '#' + seen.multiply(baseColor ?? WHITE).getHexString(THREE.SRGBColorSpace)
      : map && hex === '#ffffff'
        ? '#c8c4bc'
        : hex;
    const opacity = mat.transparent ? THREE.MathUtils.clamp(mat.opacity, 0.05, 1) : 1;
    const picture = map
      ? importedImage(map, geometry, start, count, matrix, mat.transparent || mat.alphaTest > 0 || !!mask, { tint: baseColor, mask })
      : null;
    const laid = map ? picture : leading && importedTile(leading, geometry, start, count, matrix);
    const title = (mat.name || `${baseName} Material`).trim();
    // the same picture is the same material, whatever part of it each mesh shows; one that changes over time is its own,
    // else what has the material already would change with it
    const looksSame = (material: MaterialDef) =>
      !changing.has(mat.uuid) &&
      material.image === picture?.image &&
      (!!picture || material.color.toLowerCase() === color) &&
      Math.abs(material.opacity - opacity) <= 0.01;
    let name = title;
    for (let number = 2; known().some((material) => material.name === name && !looksSame(material)); number++) {
      name = `${title} ${number}`;
    }
    if (!known().some((material) => material.name === name)) {
      const wet = (mat as THREE.MeshPhysicalMaterial).clearcoat;
      // the other pictures lie as the colour picture, which may be missing
      const maps = laid ? importedMaps(mat) : {};
      newMaterials.push({
        name,
        color,
        opacity,
        ...(maps.maps || picture ? laid : {}),
        ...importedShine(mat),
        ...maps,
        ...(wet > 0 && { wet }),
        ...importedGlow(mat, { ...picture, ...maps }),
      });
    }
    if (laid) {
      pictured.add(name);
    }
    matName.set(mat.uuid, name);
    return name;
  };

  let triangles = 0,
    skipped = 0;
  const materialNames: string[] = [];
  /** where each plain colour is in materialNames – a scan has thousands */
  const colorAt = new Map<string, number>();
  /** a plain colour ("#rrggbb", no material needed) as an index into materialNames */
  const colorIndex = (hex: string) => {
    let at = colorAt.get(hex);
    if (at === undefined) {
      at = materialNames.push(hex) - 1;
      colorAt.set(hex, at);
    }
    return at;
  };
  /** the triangles of some meshes as flat arrays – faces are made of them in a worker */
  const collect = (list: THREE.Mesh[]) => {
    const positions: number[] = [];
    const materials: number[] = [];
    /** the normals of the meshes that say which edges are soft, by their first triangle */
    const shadings: [number, number[]][] = [];
    const normal = new THREE.Vector3();
    const uvs: number[] = [];
    /** a second set of them, if any material has pictures that lie otherwise */
    const uvs2: number[] | null = list.some(({ material }) => [material].flat().some((mat) => mat && secondMap(mat))) ? [] : null;
    /** the corner colours of the triangles that have more than one, by their number */
    const tints = new Map<number, number[]>();
    const tint = [new THREE.Color(), new THREE.Color(), new THREE.Color()];
    const place = new THREE.Vector2();
    /** where a corner lies in a picture as the file lays it on – ours start at the bottom, so a map that is not flipped turns over */
    const placeOn = (map: THREE.Texture, uv: THREE.BufferAttribute, at: number) => {
      place.fromBufferAttribute(uv, at).applyMatrix3(uvMatrix(map));
      return [place.x, map.flipY ? place.y : 1 - place.y];
    };
    const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (const mesh of list) {
      const geometry = mesh.geometry as THREE.BufferGeometry;
      const pos = geometry.getAttribute('position');
      if (!pos) {
        continue;
      }
      const index = geometry.getIndex();
      const count = index ? index.count : pos.count;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const groups = geometry.groups.length ? geometry.groups : [{ start: 0, count, materialIndex: 0 }];
      const matrix = conv.clone().multiply(mesh.matrixWorld);
      const flip = matrix.determinant() < 0;
      const shading = geometry.getAttribute('normal');
      const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
      const first = materials.length;
      const normals: number[] = [];
      for (const group of groups) {
        const mat = mats[group.materialIndex ?? 0] as THREE.MeshStandardMaterial | undefined;
        // colours per corner (scans, PLY, OBJ with colours): each triangle keeps them, and their mean as a plain colour
        const painted = mat?.vertexColors ? (geometry.getAttribute('color') as THREE.BufferAttribute | undefined) : undefined;
        const colors = mat?.map ? undefined : painted;
        const name = colors ? undefined : materialFor(mat, geometry, group.start, group.count, matrix);
        let material = name ? materialNames.indexOf(name) : -1;
        if (name && material < 0) {
          material = materialNames.push(name) - 1;
        }
        const map = name && pictured.has(name) ? leadingMap(mat!) : null;
        const uv = map && uvAttribute(geometry, map);
        const map2 = uvs2 && uv ? secondMap(mat!) : null;
        const uv2 = map2 && uvAttribute(geometry, map2);
        /** the corners' colours over the picture (its material's own colour is in the picture already) */
        const over = tintsPictures && uv && map === mat!.map ? painted : undefined;
        for (let i = group.start; i + 2 < group.start + group.count; i += 3) {
          if (triangles >= MAX_TRIANGLES) {
            skipped++;
            continue;
          }
          for (let k = 0; k < 3; k++) {
            const corner = i + (flip ? 2 - k : k);
            corners[k].fromBufferAttribute(pos, index ? index.getX(corner) : corner).applyMatrix4(matrix);
            positions.push(corners[k].x, corners[k].y, corners[k].z);
            if (colors) {
              tint[k].fromBufferAttribute(colors, index ? index.getX(corner) : corner).multiply(mat!.color ?? WHITE);
            } else if (over) {
              tint[k].fromBufferAttribute(over, index ? index.getX(corner) : corner);
            }
            const at = index ? index.getX(corner) : corner;
            if (shading) {
              normal.fromBufferAttribute(shading, at).applyNormalMatrix(normalMatrix);
              // 0 0 0, as many programs write into an STL file, says nothing: NaN leaves the edges to their angle
              normals.push(...(normal.lengthSq() > 0 ? normal.toArray() : NO_NORMAL));
            }
            uvs.push(...(uv ? placeOn(map, uv, at) : NO_PLACE));
            uvs2?.push(...(uv2 ? placeOn(map2, uv2, at) : NO_PLACE));
          }
          if (colors) {
            const own = colorsOfFace(tint);
            if (own.colors) {
              tints.set(materials.length, own.colors);
            }
            material = colorIndex(own.material);
          } else if (over && tint.some((color) => Math.min(...color.toArray()) < ALMOST_WHITE)) {
            tints.set(
              materials.length,
              tint.flatMap((color) => color.toArray().map((part) => THREE.MathUtils.clamp(part, 0, 1))),
            );
          }
          materials.push(material);
          triangles++;
        }
      }
      if (tellsSoft(normals, positions.slice(first * 9))) {
        shadings.push([first, normals]);
      }
    }
    const colors = tints.size ? new Float32Array(materials.length * 9).fill(NaN) : undefined;
    tints.forEach((values, triangle) => colors!.set(values, triangle * 9));
    const normals = shadings.length ? new Float32Array(materials.length * 9).fill(NaN) : undefined;
    shadings.forEach(([first, values]) => normals!.set(values, first * 9));
    return {
      bends: !!rig || hasShapes(list),
      positions: Float64Array.from(positions),
      materials: Int32Array.from(materials),
      uvs: Float32Array.from(uvs),
      ...(uvs2 && { uvs2: Float32Array.from(uvs2) }),
      ...(colors && { colors }),
      ...(normals && { normals }),
    };
  };

  const parts = useGroups ? firsts.map((node) => [node, owners.get(node) ?? []] as const) : [[null, meshes] as const];
  const collected = parts.map(([, list]) => collect(list));
  if (useGroups) {
    const own = new Map(firsts.map((node, number) => [node, collected[number].materials.length]));
    triangles = [...nodes].reduce((sum, node) => sum + own.get(firstOf.get(node)!)!, 0);
  }
  const prepared = await runMeshJob({ kind: 'triangles', materialNames, groups: collected });
  let groups = 0;
  let edges = 0;
  let linesSkipped = 0;
  const draw = (entities: Entities, list: THREE.Line[]) => {
    const { drawn: made, left } = drawLines(entities, list, conv);
    edges += made;
    linesSkipped += left;
  };
  const build = () => {
    model.materials.push(...newMaterials);
    const root = new Entities();
    if (!useGroups) {
      unpackInto(root, prepared[0]);
      draw(root, lines);
      return root;
    }
    // each node's own faces where the scene has them, and the box of all that lies in it
    const own = new Map<THREE.Object3D, Entities>();
    const boxes = new Map<THREE.Object3D, THREE.Box3>();
    parts.forEach(([node], number) => {
      const entities = new Entities();
      unpackInto(entities, prepared[number]);
      draw(entities, linesOf.get(node!) ?? []);
      own.set(node!, entities);
    });
    /** what moves the first of some copies to where the copy `node` lies, in the model's coordinates */
    const fromFirst = (node: THREE.Object3D) =>
      conv
        .clone()
        .multiply(node.matrixWorld)
        .multiply(conv.clone().multiply(firstOf.get(node)!.matrixWorld).invert());
    const point = new THREE.Vector3();
    for (const node of nodes) {
      const box = new THREE.Box3();
      const first = firstOf.get(node)!;
      const move = first === node ? null : fromFirst(node);
      for (const { position } of own.get(first)!.vertices.values()) {
        box.expandByPoint(move ? point.copy(position).applyMatrix4(move) : position);
      }
      for (let at: THREE.Object3D | null = node; at; at = parentOf(at)) {
        (boxes.get(at) ?? boxes.set(at, new THREE.Box3()).get(at)!).union(box);
      }
    }
    // where each group lies in the model: a node turned in the file keeps its turn and its own origin (its pivot), so
    // a slanted part has slanted axes; any other stands on its own origin at the centre of its geometry; a copy as the
    // first of its kind, moved (turned, scaled, mirrored) to its place
    const frames = new Map<THREE.Object3D, THREE.Matrix4>();
    const frameOf = (node: THREE.Object3D): THREE.Matrix4 => {
      if (rig) {
        return new THREE.Matrix4();
      }
      let frame = frames.get(node);
      const first = firstOf.get(node)!;
      if (!frame && first !== node) {
        frame = fromFirst(node).multiply(frameOf(first));
        frames.set(node, frame);
      }
      if (!frame) {
        const position = new THREE.Vector3(),
          turn = new THREE.Quaternion(),
          size = new THREE.Vector3();
        node.matrixWorld.decompose(position, turn, size);
        // shortcut: a mirrored node is only moved – its turn alone would not put it back
        if (Math.abs(turn.w) < 1 - 1e-9 && node.matrixWorld.determinant() > 0) {
          // the turn seen in the model's axes (a y-up file's turn about its y is one about our z), the origin where the
          // file's lies
          const axes = new THREE.Quaternion();
          conv.decompose(new THREE.Vector3(), axes, new THREE.Vector3());
          turn.premultiply(axes).multiply(axes.clone().invert());
          frame = new THREE.Matrix4().compose(position.applyMatrix4(conv), turn, new THREE.Vector3(1, 1, 1));
        } else {
          const box = boxes.get(node)!;
          const pivot = box.getCenter(new THREE.Vector3());
          frame = new THREE.Matrix4().makeTranslation(pivot.x, pivot.y, box.min.z);
        }
        frames.set(node, frame);
      }
      return frame;
    };
    const copied = new Set([...nodes].filter((node) => firstOf.get(node) !== node).map((node) => firstOf.get(node)!));
    const made = new Map<THREE.Object3D, Definition>();
    /** what the copies of the first `node` share */
    const definitionOf = (node: THREE.Object3D): Definition => {
      let def = made.get(node);
      if (!def) {
        const entities = own.get(node)!;
        const into = frameOf(node).clone().invert();
        for (const vertex of entities.vertices.values()) {
          vertex.position.applyMatrix4(into);
        }
        entities.invalidateHash();
        def = model.newDefinition(model.uniqueDefName(titleOf(node) || `${baseName} ${t('import.part')}`), copied.has(node), entities);
        const attributes = ownValues(node);
        if (attributes.length) {
          def.attributes = Object.fromEntries(attributes.map(([key, value]) => [key, String(value)]));
        }
        made.set(node, def);
      }
      return def;
    };
    const figure = rig && buildRig(model, root, rig, baseName);
    for (const node of nodes) {
      if (boxes.get(node)!.isEmpty()) {
        continue;
      }
      groups++;
      const above = parentOf(node);
      // what lies in a copy lies in its first already
      if (above && firstOf.get(above) !== above) {
        continue;
      }
      const place = above ? frameOf(above).clone().invert().multiply(frameOf(node)) : frameOf(node).clone();
      const into = above ? definitionOf(above).entities : (figure ?? root);
      const placed = into.addInstance(definitionOf(firstOf.get(node)!), place, titleOf(node));
      if (rig) {
        markSkin(placed, rig, owners.get(node) ?? []);
      }
      // beside a figure the parts lie side by side, not in the tree of the file: one moves with all it lay in
      if (rig || moving?.nodes.has(node)) {
        moving?.keep(placed, node, above, frameOf(node), above ? frameOf(above) : undefined);
      }
      const { start } = timelineOf(model);
      keepShapes(placed, owners.get(node) ?? [], shapes, frameOf(node), motions, start);
      keepHidden(placed, node, above, motions, start);
    }
    return root;
  };
  return {
    triangles,
    get groups() {
      return groups;
    },
    get lines() {
      return edges;
    },
    get linesSkipped() {
      return linesSkipped;
    },
    materials: newMaterials.length,
    skipped,
    coarser,
    collision,
    simplifiedFrom,
    build,
    bones: rig?.bones.length ?? 0,
    motions: rig || useGroups ? motions : [],
    cameras: readCameras(obj, conv, motions[0]?.clip, timelineOf(model)),
    looks: new Map([...changing].flatMap(([uuid, look]) => (matName.get(uuid) ? [[matName.get(uuid)!, look]] : []))),
    lights: readLights(obj, conv, motions[0]?.clip, timelineOf(model)),
    sun: isEmpty ? readSun(obj, conv, motions[0]?.clip, timelineOf(model), model.settings) : null,
  };
};
