import * as THREE from 'three';
import type { Editor } from '../editor';
import { SMOOTH_MIN_COS, pictureTint, shownColors, type Entities, type Instance } from '../../core/model';
import { glowLook, mapTexture, mapTile, textureAxes, textureTile, tileUv } from '../../core/textures';
import { materialShader, bakeSurface, type BakeFace } from '../surfaceShaders';
import { MAP_SLOTS } from '../importTexture';
import type { MaterialMapKind } from '../../core/document';

/**
 * The faces of a geometry built here, each as the numbers of its corners in order – for formats that know more than
 * triangles. A face with holes stands there as its triangles.
 */
export const polygonsOf = new WeakMap<THREE.BufferGeometry, number[][]>();

/** the instance a group built here stands for */
export const instanceOf = new WeakMap<THREE.Object3D, Instance>();

/** the one mesh of all faces with colours of their own per corner */
const GRADIENTS = '__gradients';

/**
 * Build a plain three.js scene of the model (for exporters). Textures come along with texture coordinates, shader materials baked into pictures.
 * Faces with colours per corner get them as vertex colours, which multiply a picture – without `gradients` their plain colour, for formats that know none.
 * With `lines` the edges without faces come along as line segments.
 */
export const modelToThree = (editor: Editor, { gradients = true, lines = false } = {}): THREE.Group => {
  const root = new THREE.Group();
  root.name = editor.model.name;
  const mats = new Map<string, THREE.MeshStandardMaterial>();
  const makeMat = (name: string | undefined, fallback: string, map?: THREE.Texture, isBaked = false) => {
    const material = editor.model.material(name);
    // a shader draws its pattern in place of the pictures
    const maps = isBaked ? undefined : material?.maps;
    const pictures = Object.fromEntries(
      Object.entries(MAP_SLOTS).flatMap(([kind, slot]) => {
        const texture = maps && kind !== 'glow' ? mapTexture(material, kind as MaterialMapKind) : undefined;
        return texture ? [[slot, texture]] : [];
      }),
    );
    const wet = Math.min(1, material?.wet ?? 0);
    const made = new (wet ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({
      vertexColors: name === GRADIENTS,
      // a texture already carries the colour
      color: map ? '#ffffff' : (material?.color ?? fallback),
      map: map ?? null,
      transparent: (material?.opacity ?? 1) < 1,
      opacity: material?.opacity ?? 1,
      side: THREE.DoubleSide,
      // see-through parts are cut out as in the view – a JPEG has none
      alphaTest: map && !isBaked && material?.image && !material.image.startsWith('data:image/jpeg') ? 0.5 : 0,
      // the picture times the value, which is 1 where only the picture is given
      roughness: material?.roughness ?? (maps?.roughness ? 1 : 0.8),
      metalness: material?.metalness ?? (maps?.metalness ? 1 : 0),
      ...pictures,
      ...(wet && { clearcoat: wet, clearcoatRoughness: 0.03 }),
      ...glowLook(material && { ...material, maps }, map),
    });
    made.name = name === GRADIENTS ? 'Vertex colours' : (name ?? 'Standard'); // i18n-ignore – name in the file
    return made;
  };
  const getMat = (name: string | undefined, fallback: string, map?: THREE.Texture) => {
    const key = name ?? '__default';
    let cached = mats.get(key);
    if (!cached) {
      cached = makeMat(name, fallback, map);
      mats.set(key, cached);
    }
    return cached;
  };
  const lineMaterial = new THREE.MeshBasicMaterial({ name: 'Lines', color: '#000000' }); // i18n-ignore – name in the file
  // a definition placed many times is baked once
  const baked = new Map<Entities, Map<string, { material: THREE.MeshStandardMaterial; uvs: number[] } | null>>();
  const hidden = editor.model.hiddenTags();
  const frontColor = editor.model.settings.style.frontColor;
  /** the faces of `ents`, one mesh per material; `inherit` colours the unpainted ones */
  const meshesOf = (ents: Entities, inherit?: string) => {
    const meshes: (THREE.Mesh | THREE.LineSegments)[] = [];
    const byMat = new Map<string, (BakeFace & { uv2?: number[]; colors?: number[] })[]>();
    // per material the normal of each corner: across soft edges smoothed as the view shows them, else the face's own
    const normalsByMat = new Map<string, number[]>();
    const polygonsByMat = new Map<string, number[][]>();
    const faceLooks = new Map<number, { normal: THREE.Vector3; area: number }>();
    for (const face of ents.faces.values()) {
      if (face.hidden || (face.tag && hidden.has(face.tag))) {
        continue;
      }
      const colors = gradients ? shownColors(face) : undefined;
      const key = colors ? GRADIENTS : (face.material ?? inherit ?? '__default');
      const tri = ents.faceTriangles(face);
      const tint = colors ?? (gradients && editor.model.material(face.material)?.image ? pictureTint(face) : undefined);
      const corners = [...face.outer, ...face.holes.flat()];
      const pts = corners.map((vertex) => ents.positionOf(vertex));
      const normal = ents.faceNormal(face);
      const smooth = ents.faceEdges(face).some((edge) => edge.soft)
        ? corners.map((vertex) => ents.smoothNormal(face, vertex, SMOOTH_MIN_COS, faceLooks))
        : null;
      const faces = byMat.get(key) ?? [];
      faces.push({
        points: tri.map((i) => pts[i]),
        normal,
        ...(face.uv ? { uv: tri.flatMap((i) => [face.uv![i * 2], face.uv![i * 2 + 1]]) } : {}),
        ...(face.uv2 ? { uv2: tri.flatMap((i) => [face.uv2![i * 2], face.uv2![i * 2 + 1]]) } : {}),
        ...(tint && { colors: tri.flatMap((i) => tint.slice(i * 3, i * 3 + 3)) }),
      });
      byMat.set(key, faces);
      const normals = normalsByMat.get(key) ?? normalsByMat.set(key, []).get(key)!;
      const start = normals.length / 3;
      // a loop that runs through a corner twice, or a corner no triangle uses: only the triangles are sure
      const outline = face.outer.map((_, i) => tri.indexOf(i));
      const whole = !face.holes.length && new Set(face.outer).size === outline.length && !outline.includes(-1);
      const polygons = polygonsByMat.get(key) ?? polygonsByMat.set(key, []).get(key)!;
      if (whole) {
        polygons.push(outline.map((at) => start + at));
      } else {
        for (let at = 0; at < tri.length; at += 3) {
          polygons.push([start + at, start + at + 1, start + at + 2]);
        }
      }
      for (const i of tri) {
        const { x, y, z } = smooth?.[i] ?? normal;
        normals.push(x, y, z);
      }
    }
    for (const [materialKey, faces] of byMat) {
      const name = materialKey === '__default' ? undefined : materialKey;
      const definition = editor.model.material(name);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
          faces.flatMap((face) => face.points.flatMap((point) => [point.x, point.y, point.z])),
          3,
        ),
      );
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normalsByMat.get(materialKey)!, 3));
      if (faces.some(({ colors }) => colors)) {
        const tints = faces.flatMap(({ colors, points }) => colors ?? new Array<number>(points.length * 3).fill(1));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(tints, 3));
      }
      polygonsOf.set(geometry, polygonsByMat.get(materialKey)!);
      let material: THREE.MeshStandardMaterial | undefined;
      const shader = materialShader(definition);
      const picture = shader ? undefined : textureTile(definition);
      // the further pictures of a material lie as its colour picture would, without one too
      const tile = picture ?? (!shader && definition && Object.keys(definition.maps ?? {}).length ? mapTile(definition) : undefined);
      if (shader && definition) {
        let perLevel = baked.get(ents);
        if (!perLevel) {
          perLevel = new Map();
          baked.set(ents, perLevel);
        }
        if (!perLevel.has(materialKey)) {
          const surface = bakeSurface(shader, definition, faces);
          perLevel.set(materialKey, surface && { material: makeMat(name, frontColor, surface.texture, true), uvs: surface.uvs });
        }
        const surface = perLevel.get(materialKey);
        if (surface) {
          material = surface.material;
          geometry.setAttribute('uv', new THREE.Float32BufferAttribute(surface.uvs, 2));
        }
      } else if (tile) {
        material = getMat(name, frontColor, picture?.map);
        const places = faces.map((face) => {
          const { basisU, basisV } = textureAxes(definition, face.normal);
          return face.uv ?? face.points.flatMap((point) => tileUv(tile, point, basisU, basisV));
        });
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(places.flat(), 2));
        if (definition?.uv2Maps) {
          const second = faces.flatMap(({ uv2 }, number) => uv2 ?? places[number]);
          geometry.setAttribute('uv1', new THREE.Float32BufferAttribute(second, 2));
        }
      }
      meshes.push(new THREE.Mesh(geometry, material ?? getMat(name, name === GRADIENTS ? '#ffffff' : frontColor)));
    }
    const loose = lines
      ? [...ents.edges.values()].filter(
          (edge) => !edge.hidden && !edge.soft && !(edge.tag && hidden.has(edge.tag)) && !ents.facesOfEdge(edge.id).length,
        )
      : [];
    if (loose.length) {
      const ends = loose.flatMap(({ start, end }) => [ents.positionOf(start), ents.positionOf(end)]);
      meshes.push(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ends), lineMaterial));
    }
    return meshes;
  };
  // a definition placed many times is built once per inherited material: its copies share the geometry, exporters write it once
  const built = new Map<Entities, Map<string | undefined, ReturnType<typeof meshesOf>>>();
  const build = (ents: Entities, parent: THREE.Object3D, inherit?: string) => {
    const perMaterial = built.get(ents) ?? built.set(ents, new Map()).get(ents)!;
    const meshes = perMaterial.get(inherit) ?? perMaterial.set(inherit, meshesOf(ents, inherit)).get(inherit)!;
    for (const mesh of meshes) {
      parent.add(mesh.clone());
    }
    for (const instance of ents.instances.values()) {
      if (instance.hidden || (instance.tag && hidden.has(instance.tag))) {
        continue;
      }
      const group = new THREE.Group();
      group.name = instance.name || instance.definition.name;
      instanceOf.set(group, instance);
      // glTF writes them as extras, FBX as user properties – the import makes them attributes again
      group.userData = { ...instance.definition.attributes };
      group.matrixAutoUpdate = false;
      group.matrix.copy(instance.matrix);
      instance.matrix.decompose(group.position, group.quaternion, group.scale);
      group.matrixAutoUpdate = true;
      parent.add(group);
      build(instance.definition.entities, group, instance.material ?? inherit);
    }
  };
  build(editor.model.root, root);
  // SketchUp is Z-up; most formats expect Y-up
  const yup = new THREE.Group();
  yup.rotation.x = -Math.PI / 2;
  yup.add(root);
  const wrap = new THREE.Group();
  wrap.add(yup);
  wrap.updateMatrixWorld(true);
  return wrap;
};

/** names what is drawn after the group it lies in, a number behind equal names – OBJ knows no groups, only named objects */
export const nameByGroup = (scene: THREE.Object3D) => {
  const taken = new Map<string, number>();
  scene.traverse((group) => {
    const drawn = group.children.filter((child) => 'geometry' in child);
    if (group.name && drawn.length) {
      const number = (taken.get(group.name) ?? 0) + 1;
      taken.set(group.name, number);
      drawn.forEach((child) => (child.name = number > 1 ? `${group.name}#${number}` : group.name));
    }
  });
  return scene;
};

/**
 * an OBJ text with the vertex colours of its scene (`v x y z r g b`) – the exporter writes them for loose points only.
 * Those over a picture stay out: programs disagree whether they tint it or say the same once more.
 */
export const withColors = (text: string, scene: THREE.Object3D) => {
  const tints: string[] = [];
  const color = new THREE.Color();
  // the points stand in the text mesh by mesh, as the exporter goes through the scene
  scene.traverse((object) => {
    if ((object as THREE.Mesh).isMesh || (object as THREE.Line).isLine) {
      const { geometry, material } = object as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      const { position } = geometry.attributes;
      const colors = material.map ? undefined : geometry.attributes.color;
      for (let k = 0; k < position.count; k++) {
        const { r, g, b } = colors ? color.fromBufferAttribute(colors, k).convertLinearToSRGB() : color;
        tints.push(colors ? ` ${[r, g, b].map((part) => +part.toFixed(4)).join(' ')}` : '');
      }
    }
  });
  let point = 0;
  return tints.some(Boolean) ? text.replace(/^v .*$/gm, (line) => line + tints[point++]) : text;
};
