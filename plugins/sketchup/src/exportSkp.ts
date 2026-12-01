import { create, type ComponentDefinitionBuilder, type SkpBuilder } from 'openskp';
type AddInstanceOptions = NonNullable<Parameters<SkpBuilder['addInstance']>[1]> & { matrix3x3?: number[] };
import type { Vector3 } from 'three';
import type { Editor } from '../../../src/engine/editor';
import type { Definition, Entities, Instance } from '../../../src/core/model';
import { INCH, matrixToSkp, rgbOf } from './units';

/**
 * The model as a SketchUp file (SketchUp 2017 format – opens in SketchUp 2017 and later): faces with their holes,
 * loose edges, groups and components (copies share their definition), materials – a picture as texture –, tags
 * and dimensions. Hidden tags stay hidden.
 */

type Point = [number, number, number];
const toPoint = (vector: Vector3): Point => [vector.x / INCH, vector.y / INCH, vector.z / INCH];
/** something that takes faces, lines and instances: the file itself or a definition in it */
type Target = SkpBuilder | ComponentDefinitionBuilder;

const imageBytes = (dataUrl: string) => {
  const match = /^data:image\/(png|jpe?g);base64,(.*)$/i.exec(dataUrl);
  if (!match) {
    return null;
  }
  return Uint8Array.from(atob(match[2]), (character) => character.charCodeAt(0));
};

export const exportSkp = (editor: Editor): Blob => {
  const model = editor.model;
  const builder = create();

  const materials = new Map<string, number>();
  for (const material of model.materials) {
    const bytes = material.image ? imageBytes(material.image) : null;
    const opacity = material.opacity < 1 ? material.opacity : undefined;
    if (bytes) {
      const width = (material.textureSize ?? 1) / INCH;
      materials.set(
        material.name,
        builder.addTextureMaterial(material.name, bytes, undefined, width * (material.imageAspect ?? 1), width, opacity),
      );
    } else {
      // shortcut: a procedural texture or shader goes as its colour only – baking it into a picture when SketchUp should show it
      materials.set(material.name, builder.addMaterial(material.name, rgbOf(material.color), opacity));
    }
  }
  const layers = new Map<string, number>();
  for (const tag of model.tags) {
    if (tag.name !== 'Untagged') {
      layers.set(tag.name, builder.addLayer(tag.name, { color: rgbOf(tag.color), hidden: !tag.visible }));
    }
  }
  const material = (name: string | undefined) => (name ? materials.get(name) : undefined);
  const layer = (name: string | undefined) => (name ? layers.get(name) : undefined);

  /** faces and loose edges of `entities` into `target` */
  const writeGeometry = (entities: Entities, target: Target) => {
    const inFace = new Set<number>();
    for (const face of entities.faces.values()) {
      entities.faceEdges(face).forEach((edge) => inFace.add(edge.id));
      const points = (loop: number[]) => loop.map((vertex) => toPoint(entities.positionOf(vertex)));
      try {
        target.addFace(points(face.outer), {
          holes: face.holes.map(points),
          material: material(face.material),
          backMaterial: material(face.backMaterial),
          layer: layer(face.tag),
          hidden: face.hidden,
          autoTriangulate: true,
        });
      } catch (error) {
        // a face SketchUp cannot take (e.g. its outline crosses itself) – the rest of the model still goes
        console.warn(error);
      }
    }
    for (const edge of entities.edges.values()) {
      if (!inFace.has(edge.id)) {
        target.addPolyline([toPoint(entities.positionOf(edge.start)), toPoint(entities.positionOf(edge.end))], {
          softEdges: edge.soft,
          smoothEdges: edge.soft,
          hiddenEdges: edge.hidden,
        });
      }
    }
  };

  // matrix3x3 is in openskp's writer, not in its types
  const placement = (instance: Instance): AddInstanceOptions => ({
    ...matrixToSkp(instance.matrix),
    name: instance.name || undefined,
    material: material(instance.material),
    layer: layer(instance.tag),
    hidden: instance.hidden,
  });

  /** a definition's geometry and the groups and components in it – those are written already */
  const writeContents = (definition: Definition, target: ComponentDefinitionBuilder) => {
    writeGeometry(definition.entities, target);
    for (const child of definition.entities.instances.values()) {
      const childBuilder = written.get(child.definition)!;
      if (child.definition.isComponent) {
        target.addInstance(childBuilder, placement(child));
      } else {
        target.addGroupInstance(childBuilder, placement(child));
      }
    }
  };

  // every definition before anything is placed in the file (openskp's rule) – children before their parents
  const written = new Map<Definition, ComponentDefinitionBuilder>();
  const define = (definition: Definition) => {
    if (written.has(definition)) {
      return;
    }
    [...definition.entities.instances.values()].forEach((child) => define(child.definition));
    written.set(
      definition,
      builder.addComponentDefinition(definition.name, (target) => writeContents(definition, target)),
    );
  };
  const topLevel = [...model.root.instances.values()];
  // a group placed once at the top level is written as a group right where it is
  const groupsHere = topLevel.filter(
    (instance) => !instance.definition.isComponent && topLevel.filter((other) => other.definition === instance.definition).length === 1,
  );
  for (const instance of topLevel) {
    if (groupsHere.includes(instance)) {
      [...instance.definition.entities.instances.values()].forEach((child) => define(child.definition));
      builder.addGroup((target) => writeContents(instance.definition, target), placement(instance));
    } else {
      define(instance.definition);
    }
  }

  writeGeometry(model.root, builder);
  for (const instance of topLevel) {
    if (!groupsHere.includes(instance)) {
      builder.addInstance(written.get(instance.definition)!, placement(instance));
    }
  }
  for (const dimension of model.dimensions) {
    builder.addDimension(toPoint(dimension.start), toPoint(dimension.end), toPoint(dimension.offset));
  }
  const bytes = builder.toBytes();
  return new Blob([bytes.slice().buffer], { type: 'application/vnd.sketchup.skp' });
};
