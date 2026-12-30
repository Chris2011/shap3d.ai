// Importing a DXF drawing: its lines as edges in a new group at the origin, each layer a tag, each mesh a group in it – one undo step. Closed
// flat outlines become faces (ready to push/pull), as when drawing them. Each block becomes a component, placed where the
// drawing inserts it – change one door and every door changes.
import * as THREE from 'three';
import type { Editor } from '../../../engine/editor';
import type { Definition, Entities } from '../../../core/model';
import { t } from '../../../i18n';
import { runMeshJob } from '../../../scripting/meshJobs';
import { unpackInto, type PreparedMesh } from '../../../scripting/preparedMesh';
import { parseDxf, planeAxes, type DxfBlock, type DxfInsert, type DxfMesh, type Point3 } from './dxfParse';

/** above this many segments edges are not joined into faces – finding faces among that many takes long */
const FACE_LIMIT = 5000;
/** above this many triangles the app gets slow */
const TRIANGLE_LIMIT = 200_000;
/** blocks inside blocks inside … – deeper than this is a loop in the file */
const MAX_NESTING = 20;

/** a colour for a new tag whose layer has none, from its name – the same layer gets the same colour each time */
const tagColour = (name: string) => {
  let hash = 0;
  for (const character of name) {
    hash = (hash * 31 + character.charCodeAt(0)) | 0;
  }
  return '#' + new THREE.Color().setHSL((Math.abs(hash) % 360) / 360, 0.5, 0.55).getHexString();
};

export const importDxf = async (file: File, editor: Editor) => {
  let drawing;
  try {
    drawing = parseDxf(await file.text());
  } catch {
    throw new Error(t('imports.errors.dxfUnreadable', { name: file.name }));
  }
  if (!drawing.segments.length && !drawing.meshes.length && !drawing.inserts.length) {
    throw new Error(t('imports.errors.dxfEmpty'));
  }
  // a drawing without a unit is taken as millimetres, as most CAD drawings are
  const scale = drawing.unit ?? 0.001;
  const point = ([x, y, z]: number[]) => new THREE.Vector3(x * scale, y * scale, z * scale);
  const segmentCount = [drawing.segments, ...Object.values(drawing.blocks).map((block) => block.segments)].reduce(
    (sum, segments) => sum + segments.length,
    0,
  );
  const detectFaces = segmentCount <= FACE_LIMIT;
  const layers = new Set<string>();
  /** layer "0" is every drawing's default – no tag for it, unless it is hidden */
  const tagOf = (layer: string) => {
    if (layer === '0' && !drawing.layers.get(layer)?.isHidden) {
      return undefined;
    }
    layers.add(layer);
    return layer;
  };
  const axesOf = (up: Point3 = [0, 0, 1]) => {
    const [x, y, z] = planeAxes(up).map((axis) => new THREE.Vector3(...axis));
    return [x, y, z] as const;
  };
  /** where an insert puts its block: scaled, turned about z, put into its plane and moved to its point */
  const placement = (insert: DxfInsert, base: number[]) =>
    new THREE.Matrix4().compose(
      point(insert.at).sub(point(base)),
      new THREE.Quaternion()
        .setFromRotationMatrix(new THREE.Matrix4().makeBasis(...axesOf(insert.up)))
        .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (insert.rotation * Math.PI) / 180)),
      new THREE.Vector3(...insert.scale),
    );
  const meshes = [drawing, ...Object.values(drawing.blocks)].flatMap((block) => block.meshes);
  const triangles = meshes.reduce((sum, { corners }) => sum + corners.length / 3, 0);
  if (triangles > TRIANGLE_LIMIT) {
    throw new Error(t('mesh.tooMany', { count: triangles }));
  }
  /** the meshes' faces, each measured from its lowest corner (metres) */
  const built = new Map<DxfMesh, { mesh: PreparedMesh; origin: THREE.Vector3 }>();
  if (meshes.length) {
    const origins = meshes.map(({ corners }) => new THREE.Box3().setFromPoints(corners.map(point)).min);
    const colors = [...new Set(meshes.flatMap((mesh) => mesh.colors))].filter((color) => color !== null);
    const prepared = await runMeshJob({
      kind: 'triangles',
      materialNames: colors,
      groups: meshes.map(({ corners, colors: own }, k) => ({
        positions: Float64Array.from(corners.flatMap((corner) => point(corner).sub(origins[k]).toArray())),
        materials: Int32Array.from(own, (color) => (color === null ? -1 : colors.indexOf(color))),
        uvs: new Float32Array(corners.length * 2).fill(NaN),
      })),
    });
    meshes.forEach((mesh, k) => built.set(mesh, { mesh: prepared[k], origin: origins[k] }));
  }
  let faceCount = 0;
  /** the blocks made into components, by name */
  const components = new Map<string, Definition>();
  editor.commit('imports.undo.dxf', () => {
    const model = editor.model;
    /** lines and inserts into `entities`, measured from `base` (a block's base point) */
    const fill = (entities: Entities, block: Omit<DxfBlock, 'base'>, base: number[], depth: number) => {
      for (const { start, end, layer } of block.segments) {
        const edges = entities.addLine(point(start).sub(point(base)), point(end).sub(point(base)), { detectFaces });
        const tag = tagOf(layer);
        if (tag) {
          edges.forEach((edge) => (edge.tag = tag));
        }
      }
      for (const mesh of block.meshes) {
        const { mesh: faces, origin } = built.get(mesh)!;
        if (faces.faceCount) {
          const title = mesh.layer === '0' ? 'Mesh' : mesh.layer; // i18n-ignore – fallback name
          const group = model.newDefinition(model.uniqueDefName(title), false);
          faceCount += unpackInto(group.entities, faces);
          // CAD programs do not care which way a face looks: its colour is on both sides
          for (const face of group.entities.faces.values()) {
            face.backMaterial ??= face.material;
          }
          const at = origin.clone().sub(point(base));
          entities.addInstance(group, new THREE.Matrix4().makeTranslation(at), title).tag = tagOf(mesh.layer);
        }
      }
      for (const insert of block.inserts) {
        const component = componentOf(insert.block, depth + 1);
        if (component) {
          entities.addInstance(component, placement(insert, base), component.name).tag = tagOf(insert.layer);
        }
      }
    };
    /** the block as a component, made once – null for a missing one or one nested too deep */
    const componentOf = (name: string, depth: number): Definition | null => {
      const block = drawing.blocks[name];
      if (!block || depth > MAX_NESTING) {
        return null;
      }
      let component = components.get(name);
      if (!component) {
        // the block's own name, as the drawing calls it – numbered only when the model has one of that name
        const taken = [...model.definitions.values()].some((definition) => definition.name === name);
        component = model.newDefinition(taken ? model.uniqueDefName(name) : name, true);
        components.set(name, component);
        fill(component.entities, block, block.base, depth);
      }
      return component;
    };
    const name = model.uniqueDefName(file.name.replace(/\.[^.]+$/, '') || 'DXF'); // i18n-ignore – fallback name
    const definition = model.newDefinition(name, false);
    fill(definition.entities, drawing, [0, 0, 0], 0);
    for (const layer of layers) {
      if (!model.tags.some((tag) => tag.name === layer)) {
        const { color = null, isHidden = false } = drawing.layers.get(layer.toLowerCase()) ?? {};
        model.tags.push({ name: layer, visible: !isHidden, color: color ?? tagColour(layer) });
      }
    }
    const instance = editor.entities.addInstance(definition, new THREE.Matrix4(), name);
    editor.select([{ kind: 'instance', id: instance.id }]);
  });
  editor.zoomExtents();
  const skipped = Object.entries(drawing.skipped).map(([type, count]) => `${count} × ${type}`);
  editor.toast(
    t('imports.dxfDone', { name: file.name, count: segmentCount, layers: layers.size }) +
      (faceCount ? ` ${t('imports.dxfFaces', { count: faceCount })}` : '') +
      (components.size ? ` ${t('imports.dxfBlocks', { count: components.size })}` : '') +
      (drawing.unit ? '' : ` ${t('imports.dxfNoUnit')}`) +
      (skipped.length ? ` ${t('imports.errors.skipped', { list: skipped.slice(0, 4).join(', ') })}` : ''),
  );
};
