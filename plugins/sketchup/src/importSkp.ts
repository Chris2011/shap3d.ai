import { parseSkp, type Definition as SkpDefinition, type SkpModel } from 'openskp';
import type { Vector3 } from 'three';
import type { Editor } from '../../../src/engine/editor';
import type { Definition, Entities } from '../../../src/core/model';
import type { MaterialDef } from '../../../src/core/document';
import { pluginContext, t, THREE } from './runtime';
import { hexColor, INCH, matrixFromSkp } from './units';

/**
 * SketchUp file to model: every edge and face as SketchUp has it (faces with their holes, soft and hidden edges),
 * groups and components with their placements, materials with their textures, tags and the model's dimensions.
 * All of it comes in as one group at SketchUp's own position, so the axes match. One undo step.
 */

/** SketchUp's default tag – the app's "Untagged" */
const DEFAULT_LAYERS = new Set(['Layer0', 'Untagged']);

/** a data URL for texture bytes – PNG or JPEG, as SketchUp stores them */
const dataUrl = (bytes: Uint8Array) => {
  const type = bytes[0] === 0x89 && bytes[1] === 0x50 ? 'image/png' : bytes[0] === 0xff && bytes[1] === 0xd8 ? 'image/jpeg' : null;
  if (!type) {
    return null;
  }
  let binary = '';
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  return `data:${type};base64,${btoa(binary)}`;
};

/** the normal a loop of points turns around (Newell) */
const loopNormal = (points: Vector3[]) => {
  const normal = new THREE.Vector3();
  points.forEach((point, index) => {
    const next = points[(index + 1) % points.length];
    normal.x += (point.y - next.y) * (point.z + next.z);
    normal.y += (point.z - next.z) * (point.x + next.x);
    normal.z += (point.x - next.x) * (point.y + next.y);
  });
  return normal;
};

const readFile = async (file: File): Promise<SkpModel> => {
  try {
    return parseSkp(await file.arrayBuffer());
  } catch (error) {
    console.error(error);
    throw new Error(t('sketchup.errors.unreadable', { name: file.name }));
  }
};

export const importSkp = async (file: File, editor: Editor) => {
  // shortcut: read on the main thread – a file of many MB keeps the app busy for a moment; a worker as in the IFC plugin when that hurts
  const skp = await readFile(file);
  const model = editor.model;
  const { newId } = pluginContext();
  let faces = 0,
    edges = 0;

  editor.commit('sketchup.undo.import', () => {
    // materials: one model material per SketchUp material – an existing one of the same name only when it looks the same
    const materialNames = new Map<number, string>();
    for (const material of skp.materials) {
      if (material.id == null) {
        continue;
      }
      const texture = material.texture?.data ? dataUrl(material.texture.data) : null;
      const wanted: MaterialDef = {
        name: material.name || 'Material', // i18n-ignore – fallback name
        color: hexColor(material.color),
        opacity: THREE.MathUtils.clamp(material.transparency, 0.05, 1),
      };
      if (texture && material.texture) {
        wanted.image = texture;
        wanted.textureSize = material.texture.width * INCH;
        wanted.imageAspect = material.texture.width > 0 ? material.texture.height / material.texture.width : 1;
      }
      let name = wanted.name,
        counter = 2;
      let same = model.materials.find((existing) => existing.name === name);
      while (same && (same.color !== wanted.color || same.image !== wanted.image || Math.abs(same.opacity - wanted.opacity) > 0.01)) {
        name = `${wanted.name} ${counter++}`;
        same = model.materials.find((existing) => existing.name === name);
      }
      if (!same) {
        model.materials.push({ ...wanted, name });
      }
      materialNames.set(material.id, name);
    }
    const materialOf = (id: number | null | undefined) => (id == null ? undefined : materialNames.get(id));

    // tags
    for (const layer of skp.layers) {
      if (!DEFAULT_LAYERS.has(layer.name) && !model.tags.some((tag) => tag.name === layer.name)) {
        model.tags.push({ name: layer.name, visible: !layer.hidden, color: hexColor(layer.color) });
      }
    }
    const tagOf = (layer: string | undefined) => (layer && !DEFAULT_LAYERS.has(layer) ? layer : undefined);

    /** a SketchUp definition's own geometry into `entities` */
    const fill = (source: SkpDefinition, entities: Entities) => {
      const vertexIds = new Map<number, number>();
      for (const vertex of source.vertices) {
        vertexIds.set(vertex.id, entities.addVertex(new THREE.Vector3(vertex.x * INCH, vertex.y * INCH, vertex.z * INCH)));
      }
      const sourceEdges = new Map(source.edges.map((edge) => [edge.id, edge]));
      for (const edge of source.edges) {
        const start = vertexIds.get(edge.v1Id),
          end = vertexIds.get(edge.v2Id);
        if (start == null || end == null || start === end) {
          continue;
        }
        entities.createEdgeRaw(start, end, {
          soft: edge.soft || edge.smooth || undefined,
          hidden: edge.hidden || undefined,
          tag: tagOf(edge.layer),
        });
        edges++;
      }
      for (const face of source.faces) {
        const loops = face.loops.map((loop) =>
          loop
            .map(({ edgeId, orientation }) => {
              const edge = sourceEdges.get(edgeId);
              return edge && vertexIds.get(orientation > 0 ? edge.v1Id : edge.v2Id);
            })
            .filter((vertex): vertex is number => vertex != null),
        );
        const [outer, ...holes] = loops;
        if (!outer || outer.length < 3) {
          continue;
        }
        // the outline goes round the face's normal – turned when the file has it the other way
        const normal = new THREE.Vector3(...face.normal);
        if (loopNormal(outer.map((vertex) => entities.positionOf(vertex))).dot(normal) < 0) {
          outer.reverse();
          holes.forEach((hole) => hole.reverse());
        }
        const created = entities.createFaceRaw(outer, holes, {
          material: materialOf(face.materialId),
          backMaterial: materialOf(face.backMaterialId),
          tag: tagOf(face.layer),
          hidden: face.hidden || undefined,
        });
        if (created) {
          faces++;
        }
      }
    };

    /** SketchUp's own name while it is free – a round trip keeps it – else the app's numbered one */
    const definitionName = (wanted: string) =>
      [...model.definitions.values()].some((definition) => definition.name === wanted) ? model.uniqueDefName(wanted) : wanted;

    /** each SketchUp definition once – its copies share it, as in SketchUp */
    const built = new Map<number, Definition>();
    const definitionFor = (id: number, path: Set<number>): Definition | null => {
      const known = built.get(id);
      if (known) {
        return known;
      }
      const source = skp.definitions.get(id);
      if (!source || path.has(id)) {
        return null;
      }
      const definition = model.newDefinition(definitionName(source.name || 'Component'), !source.isGroup); // i18n-ignore – fallback name
      definition.faceMe = source.alwaysFacesCamera;
      built.set(id, definition);
      fill(source, definition.entities);
      place(source, definition.entities, new Set([...path, id]));
      return definition;
    };
    /** the groups and components placed in a SketchUp definition */
    const place = (source: SkpDefinition, entities: Entities, path: Set<number>) => {
      for (const placed of source.instances) {
        const definition = definitionFor(placed.refIdx, path);
        if (!definition) {
          continue;
        }
        const instance = entities.addInstance(definition, new THREE.Matrix4().fromArray(matrixFromSkp(placed.matrix)), placed.name);
        instance.material = materialOf(placed.materialId);
        instance.tag = tagOf(placed.layer);
        instance.hidden = placed.hidden || undefined;
      }
    };

    const name = definitionName(file.name.replace(/\.[^.]+$/, '') || 'SketchUp'); // i18n-ignore – fallback name
    const top = model.newDefinition(name, false);
    fill(skp.root, top.entities);
    place(skp.root, top.entities, new Set());
    if (!top.entities.faces.size && !top.entities.edges.size && !top.entities.instances.size) {
      throw new Error(t('sketchup.errors.empty'));
    }
    const instance = editor.entities.addInstance(top, new THREE.Matrix4(), name);

    // the model's dimensions – they lie in the group, which stays at SketchUp's origin
    const dimensions = skp.dimensions.length ? skp.dimensions : skp.root.dimensions;
    for (const dimension of dimensions) {
      if (!dimension.a || !dimension.b || dimension.hidden) {
        continue;
      }
      const point = ([x, y, z]: [number, number, number]) => new THREE.Vector3(x * INCH, y * INCH, z * INCH);
      model.dimensions.push({
        id: newId(),
        start: point(dimension.a),
        end: point(dimension.b),
        offset: dimension.offsetVector ? point(dimension.offsetVector) : new THREE.Vector3(),
      });
    }
    editor.select([{ kind: 'instance', id: instance.id }]);
  });

  editor.toast(
    t('sketchup.imported', { file: file.name, version: skp.version.replace(/[{}]/g, ''), faces, edges, components: skp.definitions.size }) +
      (skp.unreadRootEntities ? ` – ${t('sketchup.errors.partly', { count: skp.unreadRootEntities })}` : ''),
  );
  editor.zoomExtents();
};
