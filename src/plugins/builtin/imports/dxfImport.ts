// Importing a DXF drawing: its lines as edges in a new group at the origin, each layer a tag, each mesh,
// each text and the filled areas of a layer a group in it – one undo step. Closed flat outlines become faces (ready to
// push/pull), as when drawing them. Each block becomes a component, placed where the drawing inserts it – change one
// door and every door changes.
import * as THREE from 'three';
import type { Editor } from '../../../engine/editor';
import type { Definition, Entities } from '../../../core/model';
import { t } from '../../../i18n';
import { runMeshJob } from '../../../scripting/meshJobs';
import { unpackInto, type PreparedMesh } from '../../../scripting/preparedMesh';
import { loadFont } from '../text3d/fonts';
import { buildText } from '../text3d/text';
import { decodeDxf, parseDxf, planeAxes, type DxfBlock, type DxfInsert, type DxfMesh, type DxfText, type Point3 } from './dxfParse';

/** above this many segments edges are not joined into faces – finding faces among that many takes long */
const FACE_LIMIT = 5000;
/** above this many triangles the app gets slow */
const TRIANGLE_LIMIT = 200_000;
/** letters of all texts together – each is a face with its curves */
const LETTER_LIMIT = 5000;
/** has the signs of drawings too: ², Ø, °, ± */
const FONT = 'roboto';
/** the size a font has for capitals of height 1 */
const CAPITAL = 1 / 0.711;
/** texts lie this far above their plane, in heights of a capital: in a floor's own face they would flicker */
const TEXT_LIFT = 0.02;
/** filled areas lie above their outlines' own faces by this share of their size, but at most so far (metres) – below the texts */
const FILL_LIFT = { share: 0.0002, most: 0.001 };
/** for texts that are black or white, as the background asks: seen on both */
const TEXT_COLOR = '#808080';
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
    drawing = parseDxf(decodeDxf(await file.arrayBuffer()));
  } catch {
    throw new Error(t('imports.errors.dxfUnreadable', { name: file.name }));
  }
  if (![drawing.segments, drawing.meshes, drawing.fills, drawing.texts, drawing.inserts].some((list) => list.length)) {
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
  const placement = (insert: Pick<DxfInsert, 'at' | 'up' | 'rotation' | 'scale'>, base: number[]) =>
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
  /** blocks that are one mesh and no more, by it: its faces lie in the component itself, not in a group in there */
  const plain = new Map<DxfMesh, DxfBlock>();
  for (const block of Object.values(drawing.blocks)) {
    if (
      block.meshes.length === 1 &&
      block.meshes[0].layer === '0' &&
      ![block.segments, block.fills, block.texts].some((list) => list.length)
    ) {
      plain.set(block.meshes[0], block);
    }
  }
  /** the meshes' faces, each measured from its lowest corner, plain ones from the block's base (metres) */
  const built = new Map<DxfMesh, { mesh: PreparedMesh; origin: THREE.Vector3 }>();
  if (meshes.length) {
    const origins = meshes.map((mesh) => {
      const block = plain.get(mesh);
      return block ? point(block.base) : new THREE.Box3().setFromPoints(mesh.corners.map(point)).min;
    });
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
  /** the texts that come in */
  const written = new Set<DxfText>();
  let letters = 0;
  for (const text of [drawing, ...Object.values(drawing.blocks)].flatMap((block) => block.texts)) {
    letters += text.lines.join('').length;
    if (letters > LETTER_LIMIT) {
      drawing.skipped.TEXT = (drawing.skipped.TEXT ?? 0) + 1;
    } else {
      written.add(text);
    }
  }
  const font = written.size ? await loadFont(FONT) : null;
  /** a text as flat faces, its point at the origin */
  const writeText = (entities: Entities, { lines, height, across, first, pitch, color }: DxfText) => {
    const size = height * scale * CAPITAL;
    lines.forEach((line, row) => {
      const ends = across ? font!.shapes(line, size).flatMap((shape) => shape.getPoints(2).map(({ x }) => x)) : [];
      const width = ends.reduce((most, x) => Math.max(most, x), 0);
      buildText(entities, line, { size, depth: 0, font: FONT, at: { x: -across * width, y: (first - row * pitch) * scale } });
    });
    for (const face of entities.faces.values()) {
      face.material = face.backMaterial = color ?? TEXT_COLOR;
    }
    // small letters would vanish under their outlines
    entities.edges.forEach((edge) => (edge.soft = true));
  };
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
          const group = plain.has(mesh) ? null : model.newDefinition(model.uniqueDefName(title), false);
          const inside = group?.entities ?? entities;
          faceCount += unpackInto(inside, faces);
          // CAD programs do not care which way a face looks: its colour is on both sides
          for (const face of inside.faces.values()) {
            face.backMaterial ??= face.material;
          }
          if (!group) {
            continue;
          }
          const at = origin.clone().sub(point(base));
          entities.addInstance(group, new THREE.Matrix4().makeTranslation(at), title).tag = tagOf(mesh.layer);
        }
      }
      const filled = block.fills.flatMap(({ areas }) => areas.flatMap(({ outer }) => outer.map(point)));
      const fillSize = new THREE.Box3().setFromPoints(filled).getSize(new THREE.Vector3()).length();
      block.fills.forEach(({ layer, areas }, k) => {
        const title = layer === '0' ? 'Hatch' : layer; // i18n-ignore – fallback name
        const group = model.newDefinition(model.uniqueDefName(title), false);
        const { entities: inside } = group;
        const corner = (at: Point3) => inside.addVertex(point(at).sub(point(base)));
        for (const { outer, holes, color } of areas) {
          const rings = holes.map((hole) => hole.map(corner));
          inside.createFaceRaw(outer.map(corner), rings, { material: color, backMaterial: color });
        }
        faceCount += inside.faces.size;
        // a hatch has no lines of its own around it
        inside.edges.forEach((edge) => (edge.hidden = true));
        const [face] = inside.faces.values();
        if (!face) {
          return;
        }
        const away = inside.faceNormal(face);
        // towards who looks at the plan; one layer over the other, as the drawing has them
        const lift = Math.min(FILL_LIFT.most, fillSize * FILL_LIFT.share) * (away.z < 0 ? -1 : 1) * (1 + k / block.fills.length);
        entities.addInstance(group, new THREE.Matrix4().makeTranslation(away.multiplyScalar(lift)), title).tag = tagOf(layer);
      });
      for (const text of block.texts.filter((one) => written.has(one))) {
        const title = text.lines.join(' ').trim().slice(0, 40);
        const group = model.newDefinition(model.uniqueDefName(title), false);
        writeText(group.entities, text);
        const lifted = placement(text, base).multiply(new THREE.Matrix4().makeTranslation(0, 0, text.height * scale * TEXT_LIFT));
        entities.addInstance(group, lifted, title).tag = tagOf(text.layer);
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
