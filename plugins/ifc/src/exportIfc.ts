import type { Matrix4, Vector3 } from 'three';
import type { Editor } from '../../../src/engine/editor';
import type { Definition, Entities } from '../../../src/core/model';
import { classOfType, exportClass2x3, exportType2x3, predefined2x3 } from './ifc2x3Classes';
import { exportClass, exportType, type ElementClass } from './ifcClasses';
import {
  ifcOf,
  isGuid,
  isSpatial,
  newGuid,
  placeOf,
  typeOf,
  type IfcData,
  type IfcPropertySets,
  type IfcTypeData,
  type IfcValue,
} from './ifcData';
import { THREE } from './runtime';

/**
 * The IFC4 and IFC 2x3 writer: walks the model and writes a STEP file (ISO 10303-21) by hand – no WebAssembly
 * needed. Groups with an IFC class keep it (and their GlobalId and property sets); the spatial
 * structure comes from groups classified as site, building, storey or space, and whatever is
 * outside of it lands in a default storey. Geometry is written as triangulated face sets in world
 * coordinates (metres, Z up), with a surface style and an IfcMaterial per model material. Copies of a
 * group share one set (IfcRepresentationMap) that each of them places (IfcMappedItem). IFC 2x3 has no
 * triangle sets: there every triangle is a face of its own in a brep or, where it is open, a surface model.
 */

// ------------------------------------------------------------ STEP values
const QUOTE = "'";

/** a STEP string: quotes doubled, backslashes doubled, everything outside ASCII as \X2\…\X0\ */
const stepString = (value: string | undefined) => {
  if (value == null) {
    return '$';
  }
  let result = '';
  for (const character of value) {
    const code = character.codePointAt(0)!;
    if (character === QUOTE) {
      result += "''";
    } else if (character === '\\') {
      result += '\\\\';
    } else if (code >= 32 && code < 127) {
      result += character;
    } else {
      const units = code > 0xffff ? [Math.floor((code - 0x10000) / 0x400) + 0xd800, ((code - 0x10000) % 0x400) + 0xdc00] : [code];
      result += '\\X2\\' + units.map((unit) => unit.toString(16).toUpperCase().padStart(4, '0')).join('') + '\\X0\\';
    }
  }
  return `${QUOTE}${result}${QUOTE}`;
};

/** a STEP real – always with a decimal point ("1.", "1.5E-05") */
const stepReal = (value: number) => {
  const rounded = Math.abs(value) < 1e-12 ? 0 : value;
  const [mantissa, exponent] = String(Number(rounded.toPrecision(12)))
    .toUpperCase()
    .split('E');
  return (mantissa.includes('.') ? mantissa : `${mantissa}.`) + (exponent ? `E${exponent}` : '');
};

const stepEnum = (value: string) => `.${value.toUpperCase().replace(/[^A-Z0-9_]/g, '')}.`;

const list = (items: (string | number)[]) => `(${items.join(',')})`;

const ref = (id: number) => `#${id}`;

/** a property value in its STEP type, e.g. IFCLABEL('REI30') or IFCBOOLEAN(.T.) */
const stepValue = ({ value, type }: IfcValue) => {
  if (value == null) {
    return '$';
  }
  if (typeof value === 'boolean' || type === 'IFCBOOLEAN' || type === 'IFCLOGICAL') {
    return `${type === 'IFCLOGICAL' ? 'IFCLOGICAL' : 'IFCBOOLEAN'}(${value === true || value === 'T' ? '.T.' : '.F.'})`;
  }
  if (typeof value === 'number') {
    const numericType =
      /^IFC[A-Z]+$/.test(type) && type !== 'IFCLABEL' && type !== 'IFCTEXT' && type !== 'IFCIDENTIFIER' ? type : 'IFCREAL';
    return `${numericType}(${numericType === 'IFCINTEGER' || numericType === 'IFCCOUNTMEASURE' ? Math.round(value) : stepReal(value)})`;
  }
  const textType = ['IFCTEXT', 'IFCIDENTIFIER', 'IFCLABEL'].includes(type) ? type : 'IFCLABEL';
  return `${textType}(${stepString(String(value))})`;
};

/** quantity entities and the attribute order they share: Name, Description, Unit, <value>, Formula */
const QUANTITY_TYPES = [
  'IFCQUANTITYLENGTH',
  'IFCQUANTITYAREA',
  'IFCQUANTITYVOLUME',
  'IFCQUANTITYCOUNT',
  'IFCQUANTITYWEIGHT',
  'IFCQUANTITYTIME',
];

// ------------------------------------------------------------ model walk
interface Triangles {
  points: Vector3[];
}

/** an element's body: its shape and representation in the file, and the material most of it has */
interface Body {
  shape: number | null;
  representation: number | null;
  mainMaterial?: string;
}

/** position, turn and size of a copy, or null where IFC's mapping cannot say them (mirrored, stretched, slanted) */
const mappingOf = (matrix: Matrix4) => {
  const axes = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;
  matrix.extractBasis(...axes);
  const scale = axes[0].length();
  const even = scale > 0 && axes.every((axis) => Math.abs(axis.length() / scale - 1) < 1e-6);
  axes.forEach((axis) => axis.normalize());
  const [x, y, z] = axes;
  // the third axis lies where the first two put it
  const square = Math.abs(x.dot(y)) < 1e-6 && x.clone().cross(y).distanceTo(z) < 1e-6;
  return even && square ? { axes, scale, position: new THREE.Vector3().setFromMatrixPosition(matrix) } : null;
};

export type IfcSchema = 'IFC4' | 'IFC2X3';

/** measures that came with IFC4 */
const NEW_MEASURES = /^IFC(AREADENSITY|NONNEGATIVELENGTH|SOUNDPOWERLEVEL|SOUNDPRESSURELEVEL|TEMPERATURERATEOFCHANGE)MEASURE$/;

/** Writes the whole model as an IFC file. */
export const exportIfc = (editor: Editor, application: string, schema: IfcSchema = 'IFC4'): string => {
  const old = schema === 'IFC2X3';
  const lines: string[] = [];
  const add = (entity: string) => {
    lines.push(`#${lines.length + 1}=${entity};`);
    return lines.length;
  };
  const usedGuids = new Set<string>();
  /** the stored GlobalId – unless another copy of the same group already used it */
  const guidFor = (data?: { guid?: string }) => {
    let guid = isGuid(data?.guid) && !usedGuids.has(data.guid) ? data.guid : newGuid();
    while (usedGuids.has(guid)) {
      guid = newGuid();
    }
    usedGuids.add(guid);
    return stepString(guid);
  };
  const model = editor.model;
  const rootData = { project: undefined as IfcData | undefined, projectName: model.name || 'Shap3D.ai' }; // i18n-ignore

  // IFC 2x3 wants to know who made each thing; no person is named
  const ownerHistory = () => {
    const name = stepString('Shap3D.ai'); // i18n-ignore
    const organization = ref(add(`IFCORGANIZATION($,${name},$,$,$)`));
    const person = ref(add(`IFCPERSON($,${name},$,$,$,$,$,$)`));
    const user = ref(add(`IFCPERSONANDORGANIZATION(${person},${organization},$)`));
    const version = stepString(application.split(' ').pop());
    const writer = ref(add(`IFCAPPLICATION(${organization},${version},${stepString(application)},${name})`));
    return ref(add(`IFCOWNERHISTORY(${user},${writer},$,.ADDED.,$,$,$,${Math.floor(Date.now() / 1000)})`));
  };
  const owner = old ? ownerHistory() : '$';

  // shared geometry context
  const origin = add('IFCCARTESIANPOINT((0.,0.,0.))');
  const axis = add(`IFCAXIS2PLACEMENT3D(${ref(origin)},$,$)`);
  const context = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${ref(axis)},$)`);
  const body = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${ref(context)},$,.MODEL_VIEW.,$)`);
  const units = add(
    `IFCUNITASSIGNMENT(${list([
      ref(add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)')),
      ref(add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)')),
      ref(add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)')),
      ref(add('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)')),
    ])})`,
  );
  // an imported model goes back to where it was in its file: everything hangs on the placement of the site
  const place = placeOf(model);
  const siteAxis = place ? add(`IFCAXIS2PLACEMENT3D(${ref(add(`IFCCARTESIANPOINT(${list(place.origin.map(stepReal))})`))},$,$)`) : axis;
  // IFC 2x3 cannot say it
  if (place?.map && !old) {
    const { eastings, northings, height, xAxis, scale, system } = place.map;
    const names = [system.name, system.description, system.geodeticDatum, system.verticalDatum, system.projection, system.zone];
    const target = add(`IFCPROJECTEDCRS(${names.map(stepString).join(',')},$)`);
    const numbers = [eastings, northings, height].map(stepReal).join(',');
    const turn = xAxis ? xAxis.map(stepReal).join(',') : '$,$';
    add(`IFCMAPCONVERSION(${ref(context)},${ref(target)},${numbers},${turn},${stepReal(scale)})`);
  }
  const placementIn = (parentPlacement: number | null) =>
    add(`IFCLOCALPLACEMENT(${parentPlacement ? `${ref(parentPlacement)},${ref(axis)}` : `$,${ref(siteAxis)}`})`);

  // surface styles per model material
  const styles = new Map<string, number>();
  const styleFor = (materialName: string | undefined) => {
    if (!materialName) {
      return null;
    }
    let style = styles.get(materialName);
    if (style == null) {
      const material = model.material(materialName);
      // as they are seen (sRGB), not the linear values three.js reckons with
      const color = new THREE.Color(material?.color ?? '#cccccc').getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
      const rgb = add(`IFCCOLOURRGB($,${stepReal(color.r)},${stepReal(color.g)},${stepReal(color.b)})`);
      const look = `${ref(rgb)},${stepReal(1 - (material?.opacity ?? 1))}`;
      const shading = add(old ? `IFCSURFACESTYLERENDERING(${look},$,$,$,$,$,$,.NOTDEFINED.)` : `IFCSURFACESTYLESHADING(${look})`);
      style = add(`IFCSURFACESTYLE(${stepString(materialName)},.BOTH.,(${ref(shading)}))`);
      if (old) {
        style = add(`IFCPRESENTATIONSTYLEASSIGNMENT((${ref(style)}))`);
      }
      styles.set(materialName, style);
    }
    return style;
  };

  /** collects the triangles of `entities` (and of nested groups without an IFC class), by material */
  const classifiedInside = new Map<Definition, boolean>();
  const hasClassified = (definition: Definition): boolean => {
    let found = classifiedInside.get(definition);
    if (found == null) {
      found = [...definition.entities.instances.values()].some((instance) => !!ifcOf(instance) || hasClassified(instance.definition));
      classifiedInside.set(definition, found);
    }
    return found;
  };
  const collectTriangles = (
    entities: Entities,
    matrix: Matrix4,
    inherited: string | undefined,
    byMaterial: Map<string, Triangles>,
    deep: boolean,
  ) => {
    // a mirrored group turns its triangles inside out
    const order = matrix.determinant() < 0 ? [0, 2, 1] : [0, 1, 2];
    for (const face of entities.faces.values()) {
      if (face.hidden) {
        continue;
      }
      const material = face.material ?? inherited ?? '';
      const target = byMaterial.get(material) ?? byMaterial.set(material, { points: [] }).get(material)!;
      const corners = [...face.outer, ...face.holes.flat()];
      const indices = entities.faceTriangles(face);
      for (let i = 0; i < indices.length; i += 3) {
        for (const corner of order) {
          target.points.push(
            entities
              .positionOf(corners[indices[i + corner]])
              .clone()
              .applyMatrix4(matrix),
          );
        }
      }
    }
    if (!deep) {
      return;
    }
    for (const instance of entities.instances.values()) {
      if (!instance.hidden && !ifcOf(instance) && !hasClassified(instance.definition)) {
        collectTriangles(
          instance.definition.entities,
          matrix.clone().multiply(instance.matrix),
          instance.material ?? inherited,
          byMaterial,
          true,
        );
      }
    }
  };

  /** the triangles as single faces: a brep if they close, so that other programs can take its volume, else a surface */
  const facesOf = (coordinates: string[], triangles: number[][]) => {
    const edges = new Map<string, number>();
    for (const corners of triangles) {
      corners.forEach((corner, i) => {
        const next = corners[(i + 1) % 3];
        const key = `${Math.min(corner, next)},${Math.max(corner, next)}`;
        edges.set(key, (edges.get(key) ?? 0) + (corner < next ? 1 : 1000));
      });
    }
    // every edge once in each direction
    const closed = [...edges.values()].every((sides) => sides === 1001);
    const points = coordinates.map((coordinate) => ref(add(`IFCCARTESIANPOINT(${coordinate})`)));
    const faces = triangles.map((corners) => {
      const loop = add(`IFCPOLYLOOP(${list(corners.map((corner) => points[corner - 1]))})`);
      return ref(add(`IFCFACE((${ref(add(`IFCFACEOUTERBOUND(${ref(loop)},.T.)`))}))`));
    });
    return closed
      ? add(`IFCFACETEDBREP(${ref(add(`IFCCLOSEDSHELL(${list(faces)})`))})`)
      : add(`IFCFACEBASEDSURFACEMODEL((${ref(add(`IFCCONNECTEDFACESET(${list(faces)})`))}))`);
  };
  /** the type of a representation that holds them */
  const MESH_TYPE = old ? 'SurfaceModel' : 'Tessellation'; // i18n-ignore – IFC names

  /** face sets from triangles, one per material, and the main material */
  const faceSetsOf = (byMaterial: Map<string, Triangles>) => {
    const items: number[] = [];
    let mainMaterial: string | undefined,
      mostTriangles = 0;
    for (const [material, triangles] of byMaterial) {
      if (!triangles.points.length) {
        continue;
      }
      const pointIndex = new Map<string, number>();
      const coordinates: string[] = [];
      const indices: number[][] = [];
      for (let i = 0; i < triangles.points.length; i += 3) {
        const corners = [0, 1, 2].map((corner) => {
          const point = triangles.points[i + corner];
          const key = `${point.x.toFixed(6)},${point.y.toFixed(6)},${point.z.toFixed(6)}`;
          let index = pointIndex.get(key);
          if (index == null) {
            coordinates.push(`(${stepReal(point.x)},${stepReal(point.y)},${stepReal(point.z)})`);
            index = coordinates.length;
            pointIndex.set(key, index);
          }
          return index;
        });
        if (new Set(corners).size === 3) {
          indices.push(corners);
        }
      }
      if (!indices.length) {
        continue;
      }
      const faceSet = old
        ? facesOf(coordinates, indices)
        : add(`IFCTRIANGULATEDFACESET(${ref(add(`IFCCARTESIANPOINTLIST3D(${list(coordinates)})`))},$,$,${list(indices.map(list))},$)`);
      const style = styleFor(material || undefined);
      if (style) {
        add(`IFCSTYLEDITEM(${ref(faceSet)},(${ref(style)}),$)`);
      }
      items.push(faceSet);
      if (material && triangles.points.length > mostTriangles) {
        mostTriangles = triangles.points.length;
        mainMaterial = material;
      }
    }
    return { items, mainMaterial };
  };
  const representationOf = (type: string, items: number[]) =>
    add(`IFCSHAPEREPRESENTATION(${ref(body)},'Body','${type}',${list(items.map(ref))})`);
  const bodyWith = (type: string, items: number[], mainMaterial: string | undefined): Body => {
    if (!items.length) {
      return { shape: null, representation: null, mainMaterial };
    }
    const representation = representationOf(type, items);
    return { shape: add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${ref(representation)}))`), representation, mainMaterial };
  };
  const bodyOf = (byMaterial: Map<string, Triangles>) => {
    const { items, mainMaterial } = faceSetsOf(byMaterial);
    return bodyWith(MESH_TYPE, items, mainMaterial);
  };

  /** how often each group is placed in the model */
  const uses = new Map<Definition, number>();
  const countUses = (entities: Entities) => {
    for (const instance of entities.instances.values()) {
      if (!instance.hidden) {
        uses.set(instance.definition, (uses.get(instance.definition) ?? 0) + 1);
        countUses(instance.definition.entities);
      }
    }
  };
  countUses(model.root);

  const point = ({ x, y, z }: Vector3) => list([x, y, z].map(stepReal));
  /** the geometry of groups with copies, by the material their bare faces get */
  const shared = new Map<Definition, Map<string, { map: number | null; mainMaterial?: string }>>();
  /** the body of a group and its unclassified sub-groups – its copies place the same geometry */
  const bodyOfGroup = (definition: Definition, world: Matrix4, material: string | undefined): Body => {
    const collect = (matrix: Matrix4) => {
      const geometry = new Map<string, Triangles>();
      collectTriangles(definition.entities, matrix, material, geometry, true);
      return geometry;
    };
    const mapping = uses.get(definition)! > 1 ? mappingOf(world) : null;
    if (!mapping) {
      return bodyOf(collect(world));
    }
    const byMaterial = shared.get(definition) ?? shared.set(definition, new Map()).get(definition)!;
    let source = byMaterial.get(material ?? '');
    if (!source) {
      const { items, mainMaterial } = faceSetsOf(collect(new THREE.Matrix4()));
      const map = items.length ? add(`IFCREPRESENTATIONMAP(${ref(axis)},${ref(representationOf(MESH_TYPE, items))})`) : null;
      source = { map, mainMaterial };
      byMaterial.set(material ?? '', source);
    }
    if (!source.map) {
      return bodyWith('MappedRepresentation', [], source.mainMaterial);
    }
    const [x, y, z] = mapping.axes.map((direction) => ref(add(`IFCDIRECTION(${point(direction)})`)));
    const position = ref(add(`IFCCARTESIANPOINT(${point(mapping.position)})`));
    const target = add(`IFCCARTESIANTRANSFORMATIONOPERATOR3D(${x},${y},${position},${stepReal(mapping.scale)},${z})`);
    return bodyWith('MappedRepresentation', [add(`IFCMAPPEDITEM(${ref(source.map)},${ref(target)})`)], source.mainMaterial);
  };

  // relations, written at the end
  const aggregates = new Map<number, number[]>();
  const contained = new Map<number, number[]>();
  const layers = new Map<string, number[]>();
  const materialUse = new Map<string, number[]>();
  /** the elements of each type – of one class each, as IFC wants it */
  const typeUse = new Map<string, { type: IfcTypeData; element: ElementClass; ids: number[] }>();
  const propertyUse: { element: number; data: IfcData }[] = [];
  const push = <K>(map: Map<K, number[]>, key: K, value: number) => (map.get(key) ?? map.set(key, []).get(key)!).push(value);

  // the spatial structure; the default site/building/storey are only made when something needs them
  const project = { id: 0, placement: 0 };
  const placements = new Map<number, number>();
  let defaultSite: number | null = null,
    defaultBuilding: number | null = null,
    defaultStorey: number | null = null;
  /** IFC 2x3 asks only whether a space is inside */
  const spaceKind = (predefined: string | undefined) => {
    if (old) {
      return predefined === 'INTERNAL' || predefined === 'EXTERNAL' ? stepEnum(predefined) : '.NOTDEFINED.';
    }
    return predefined ? stepEnum(predefined) : '$';
  };
  const spatial = (ifcClass: string, data: IfcData | undefined, name: string, parent: number, shape: number | null = null) => {
    const placement = placementIn(placements.get(parent) ?? null);
    const head = `${guidFor(data)},${owner},${stepString(name)},${stepString(data?.description)},${stepString(data?.objectType)},${ref(placement)}`;
    const longName = stepString(data?.longName);
    const entity =
      ifcClass === 'IfcSite'
        ? `IFCSITE(${head},$,${longName},.ELEMENT.,$,$,$,$,$)`
        : ifcClass === 'IfcBuilding'
          ? `IFCBUILDING(${head},$,${longName},.ELEMENT.,$,$,$)`
          : ifcClass === 'IfcBuildingStorey'
            ? `IFCBUILDINGSTOREY(${head},$,${longName},.ELEMENT.,$)`
            : `IFCSPACE(${head},${shape ? ref(shape) : '$'},${longName},.ELEMENT.,${spaceKind(data?.predefinedType)},$)`;
    const id = add(entity);
    placements.set(id, placement);
    push(aggregates, parent, id);
    if (data) {
      propertyUse.push({ element: id, data });
    }
    return id;
  };
  const siteFor = () => (defaultSite ??= spatial('IfcSite', undefined, 'Site', project.id)); // i18n-ignore – IFC default names
  const buildingFor = () => (defaultBuilding ??= spatial('IfcBuilding', undefined, 'Building', siteFor())); // i18n-ignore
  const storeyFor = () => (defaultStorey ??= spatial('IfcBuildingStorey', undefined, 'Storey', buildingFor())); // i18n-ignore
  /** where a spatial element of this class may go below `container` */
  const parentFor = (ifcClass: string, container: { id: number; class: string } | null) => {
    const containerClass = container?.class ?? 'IfcProject';
    if (ifcClass === 'IfcSite') {
      return containerClass === 'IfcSite' ? container!.id : project.id;
    }
    if (ifcClass === 'IfcBuilding') {
      return containerClass === 'IfcSite' || containerClass === 'IfcBuilding' ? container!.id : siteFor();
    }
    if (ifcClass === 'IfcBuildingStorey') {
      return containerClass === 'IfcBuilding' || containerClass === 'IfcBuildingStorey' ? container!.id : buildingFor();
    }
    return containerClass === 'IfcProject' ? storeyFor() : container!.id;
  };

  const element = (
    data: IfcData | undefined,
    name: string,
    { shape, representation, mainMaterial }: Body,
    container: { id: number; class: string } | null,
    parentElement: number | null,
    tag?: string,
  ) => {
    const target = old ? exportClass2x3(data?.class) : exportClass(data?.class);
    const containerId = parentElement ? null : container && container.class !== 'IfcProject' ? container.id : storeyFor();
    const placement = placementIn(placements.get(parentElement ?? containerId!) ?? null);
    const keepsClass = target.name === data?.class?.replace(/(StandardCase|ElementedCase)$/, '');
    // a class we cannot write keeps its name as ObjectType of the proxy
    let objectType = data?.objectType ?? (data?.class && !keepsClass ? data.class : undefined);
    let predefined = keepsClass ? data?.predefinedType : undefined;
    if (old) {
      // most classes of IFC 2x3 have no predefined type, or not this one
      const known = predefined2x3(target.source, predefined);
      if (predefined !== 'USERDEFINED' && (target.predefinedAt < 0 || known !== (predefined ?? known))) {
        objectType ??= predefined === 'NOTDEFINED' ? undefined : predefined;
      }
      predefined = known;
    }
    const attributes = [
      guidFor(data),
      owner,
      stepString(name),
      stepString(data?.description),
      stepString(objectType),
      ref(placement),
      shape ? ref(shape) : '$',
      '$',
    ];
    for (let i = attributes.length; i < target.attributes; i++) {
      attributes.push(i === target.predefinedAt && predefined ? stepEnum(predefined) : '$');
    }
    const id = add(`${target.name.toUpperCase()}(${attributes.join(',')})`);
    placements.set(id, placement);
    if (parentElement) {
      push(aggregates, parentElement, id);
    } else {
      push(contained, containerId!, id);
    }
    if (representation && tag && tag !== 'Untagged') {
      push(layers, tag, representation);
    }
    const material = data?.material ?? mainMaterial;
    if (material) {
      push(materialUse, material, id);
    }
    if (data) {
      propertyUse.push({ element: id, data });
    }
    const type = typeOf(model, data);
    if (type) {
      const ofType = classOfType(target, type.class);
      const key = `${data!.type}|${ofType.source}`;
      (typeUse.get(key) ?? typeUse.set(key, { type, element: ofType, ids: [] }).get(key)!).ids.push(id);
    }
    return id;
  };

  /** places the instances of `entities`: spatial groups nest, classified groups become elements */
  const walk = (
    entities: Entities,
    matrix: Matrix4,
    container: { id: number; class: string } | null,
    parentElement: number | null,
    inherited?: string,
  ) => {
    for (const instance of entities.instances.values()) {
      if (instance.hidden) {
        continue;
      }
      const definition = instance.definition;
      const data = ifcOf(instance);
      const world = matrix.clone().multiply(instance.matrix);
      const material = instance.material ?? inherited;
      const name = instance.name || definition.name;
      if (data?.class === 'IfcProject') {
        rootData.project ??= data;
        rootData.projectName = name;
        walkLoose(definition.entities, world, container, parentElement, material, name);
        walk(definition.entities, world, container, parentElement, material);
      } else if (parentElement && !data && !hasClassified(definition)) {
        // already part of the parent element's geometry
        continue;
      } else if (isSpatial(data?.class) && !parentElement) {
        const parent = parentFor(data!.class, container);
        // the faces lying directly in it: a space's own body, or a proxy element in a site/building/storey
        const own = new Map<string, Triangles>();
        collectTriangles(definition.entities, world, material, own, false);
        const isSpace = data!.class === 'IfcSpace';
        const id = spatial(data!.class, data, name, parent, isSpace ? bodyOf(own).shape : null);
        const here = { id, class: data!.class };
        if (!isSpace && [...own.values()].some((triangles) => triangles.points.length)) {
          element(undefined, name, bodyOf(own), here, null, instance.tag);
        }
        walk(definition.entities, world, here, null, material);
      } else if (data || !hasClassified(definition)) {
        // an element: its own faces plus unclassified sub-groups; classified sub-groups become its parts
        const id = element(data, name, bodyOfGroup(definition, world, material), container, parentElement, instance.tag);
        walk(definition.entities, world, container, id, material);
      } else {
        // an unclassified group around classified ones: its own faces become a proxy, the rest goes through
        walkLoose(definition.entities, world, container, parentElement, material, name);
        walk(definition.entities, world, container, parentElement, material);
      }
    }
  };
  /** the faces lying directly in `entities` (not in sub-groups) as one proxy element */
  const walkLoose = (
    entities: Entities,
    matrix: Matrix4,
    container: { id: number; class: string } | null,
    parentElement: number | null,
    inherited: string | undefined,
    name: string,
  ) => {
    const geometry = new Map<string, Triangles>();
    collectTriangles(entities, matrix, inherited, geometry, false);
    if ([...geometry.values()].some((triangles) => triangles.points.length)) {
      element(undefined, name, bodyOf(geometry), container, parentElement);
    }
  };

  // the project comes first so everything can refer to it; its attributes are filled in at the end
  project.id = add('PROJECT');
  walkLoose(model.root, new THREE.Matrix4(), null, null, undefined, rootData.projectName);
  walk(model.root, new THREE.Matrix4(), null, null);
  lines[project.id - 1] =
    `#${project.id}=IFCPROJECT(${guidFor(rootData.project)},${owner},${stepString(rootData.projectName)},${stepString(rootData.project?.description)},$,${stepString(
      rootData.project?.longName,
    )},$,(${ref(context)}),${ref(units)});`;
  if (rootData.project) {
    propertyUse.push({ element: project.id, data: rootData.project });
  }

  // relations
  for (const [parent, children] of aggregates) {
    add(`IFCRELAGGREGATES(${guidFor()},${owner},$,$,${ref(parent)},${list(children.map(ref))})`);
  }
  for (const [structure, elements] of contained) {
    add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${guidFor()},${owner},$,$,${list(elements.map(ref))},${ref(structure)})`);
  }
  for (const [name, elements] of materialUse) {
    const material = add(`IFCMATERIAL(${stepString(name)}${old ? '' : ',$,$'})`);
    add(`IFCRELASSOCIATESMATERIAL(${guidFor()},${owner},$,$,${list(elements.map(ref))},${ref(material)})`);
  }
  const writeSets = (sets: IfcPropertySets | undefined, quantities: boolean) => {
    const written: number[] = [];
    for (const [setName, values] of Object.entries(sets ?? {})) {
      const items: number[] = [];
      for (const [name, value] of Object.entries(values)) {
        if (!quantities) {
          items.push(
            add(
              `IFCPROPERTYSINGLEVALUE(${stepString(name)},$,${stepValue(old && NEW_MEASURES.test(value.type) ? { ...value, type: 'IFCREAL' } : value)},$)`,
            ),
          );
        } else if (QUANTITY_TYPES.includes(value.type) && typeof value.value === 'number') {
          const amount = value.type === 'IFCQUANTITYCOUNT' ? stepReal(Math.round(value.value)) : stepReal(value.value);
          items.push(add(`${value.type}(${stepString(name)},$,$,${amount}${old ? '' : ',$'})`));
        }
      }
      if (items.length) {
        written.push(
          add(
            quantities
              ? `IFCELEMENTQUANTITY(${guidFor()},${owner},${stepString(setName)},$,$,${list(items.map(ref))})`
              : `IFCPROPERTYSET(${guidFor()},${owner},${stepString(setName)},$,${list(items.map(ref))})`,
          ),
        );
      }
    }
    return written;
  };
  const writeAllSets = (data: { properties?: IfcPropertySets; quantities?: IfcPropertySets }) => [
    ...writeSets(data.properties, false),
    ...writeSets(data.quantities, true),
  ];
  for (const { element: id, data } of propertyUse) {
    for (const set of writeAllSets(data)) {
      add(`IFCRELDEFINESBYPROPERTIES(${guidFor()},${owner},$,$,(${ref(id)}),${ref(set)})`);
    }
  }
  for (const { type, element: elementClass, ids } of typeUse.values()) {
    // a value of another class (or of IFC 2x3's styles) means nothing here
    const predefined = type.class === `${elementClass.source}Type` ? type.predefinedType : undefined; // i18n-ignore – IFC class name
    const { name, elementType, rest } = old
      ? exportType2x3(elementClass, predefined)
      : exportType(elementClass, predefined && stepEnum(predefined));
    const sets = writeAllSets(type);
    const attributes = [
      guidFor(type),
      owner,
      stepString(type.name),
      stepString(type.description),
      '$',
      sets.length ? list(sets.map(ref)) : '$',
      '$',
      '$',
      // IFC asks for it where the predefined type is USERDEFINED
      ...(elementType
        ? [
            stepString(
              type.elementType ?? (predefined === 'USERDEFINED' ? type.name : rest.includes('.USERDEFINED.') ? predefined : undefined),
            ),
          ]
        : []),
      ...rest,
    ];
    const id = add(`${name.toUpperCase()}(${attributes.join(',')})`);
    add(`IFCRELDEFINESBYTYPE(${guidFor()},${owner},$,$,${list(ids.map(ref))},${ref(id)})`);
  }
  for (const [name, representations] of layers) {
    add(`IFCPRESENTATIONLAYERASSIGNMENT(${stepString(name)},$,${list(representations.map(ref))},$)`);
  }

  const timestamp = new Date().toISOString().slice(0, 19);
  const fileName = `${model.name || 'model'}.ifc`; // i18n-ignore
  return [
    'ISO-10303-21;',
    'HEADER;',
    `FILE_DESCRIPTION(('ViewDefinition [${old ? 'CoordinationView_V2.0' : 'ReferenceView_V1.2'}]'),'2;1');`,
    `FILE_NAME(${stepString(fileName)},'${timestamp}',(''),(''),${stepString(application)},${stepString(application)},'');`,
    `FILE_SCHEMA(('${schema}'));`,
    'ENDSEC;',
    'DATA;',
    ...lines,
    'ENDSEC;',
    'END-ISO-10303-21;',
    '',
  ].join('\n');
};
