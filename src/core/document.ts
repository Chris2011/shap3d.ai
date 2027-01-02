import * as THREE from 'three';
import { Definition, Entities, ensureIdAbove, newId, type DefinitionRegistry, type Instance } from './model';
import { t } from '../i18n';
import { isVariableName, type ModelVariable } from './variables';

export interface MaterialDef {
  name: string;
  color: string;
  opacity: number;
  texture?: string;
  /** width (m) one texture tile covers – the height follows the image's proportions */
  textureSize?: number;
  /** the user's own image (data URL, saved with the model) – drawn as it is, instead of a procedural texture */
  image?: string;
  /** height / width of the image, so the tile keeps its proportions */
  imageAspect?: number;
  /** where the texture starts on a face (m along the face's axes) */
  textureOffset?: [number, number];
  /** turn of the texture on a face (degrees) */
  textureRotation?: number;
  /** 'top': laid on from straight above, like an aerial photo – its x/y the model's, whatever a face leans */
  projection?: 'top';
  /** a surface shader registered by a plugin (e.g. "shaders.wood") – drawn instead of colour and texture while the plugin is on */
  shader?: string;
  /** the shader's parameters (numbers, colours as "#rrggbb") – missing ones take the shader's defaults */
  shaderParams?: Record<string, number | string>;
  /** physically based: 0 (mirror) … 1 (matt), default 0.8 */
  roughness?: number;
  /** physically based: 0 (not metal) … 1 (metal), default 0 */
  metalness?: number;
  /** physically based: pictures (data URLs, saved with the model) laid out like the texture */
  maps?: Partial<Record<MaterialMapKind, string>>;
  /** those of them that lie by the faces' second texture coordinates (Face.uv2), as a file brought them */
  uv2Maps?: MaterialMapKind[];
  /** 0 (missing) … 1: light goes into it – skin, wax, leaves – seen on the finer quality levels of the view */
  subsurface?: number;
  /** 0 (missing) … 1: pores, fine creases and changing gloss of skin, seen on the finer quality levels */
  pores?: number;
  /** 0 (missing) … 1: a clear wet or lacquered layer over it that mirrors the light – eyes, varnish, car paint */
  wet?: number;
  /** 0 (missing): it shines by itself, this strong – 1 as bright as its colour or picture, more for lamps; it does not light others */
  glow?: number;
  /** the colour it glows in ("#rrggbb") – missing: as it looks itself, or as `maps.glow` has it */
  glowColor?: string;
  /** strips with a picture of hairs, root at its top: they shine like hair and look denser on the finer quality levels */
  hair?: boolean;
  /** kg/m³ – gives solids their mass in Entity Info; missing = unknown */
  density?: number;
  /** the pattern where a section cuts a body of it (engine/hatches.ts) – missing = the model's (`settings.sectionHatch`) */
  hatch?: string;
}
export type MaterialMapKind = 'normal' | 'roughness' | 'metalness' | 'ao' | 'glow';
/** an HDR or EXR picture as light, reflections and sky (saved with the model) */
export interface ModelEnvironment {
  name: string;
  /** data URL */
  data: string;
}
/** a copy that shares nothing with the original */
export const copyMaterial = (material: MaterialDef): MaterialDef => {
  const copy = { ...material };
  if (material.shaderParams) {
    copy.shaderParams = { ...material.shaderParams };
  }
  if (material.maps) {
    copy.maps = { ...material.maps };
  }
  if (material.uv2Maps) {
    copy.uv2Maps = [...material.uv2Maps];
  }
  if (material.textureOffset) {
    copy.textureOffset = [material.textureOffset[0], material.textureOffset[1]];
  }
  return copy;
};
export interface Tag {
  name: string;
  visible: boolean;
  color: string;
}
export interface Guide {
  id: number;
  kind: 'line' | 'point';
  point: THREE.Vector3;
  direction?: THREE.Vector3;
}
export interface Dimension {
  id: number;
  start: THREE.Vector3;
  end: THREE.Vector3;
  offset: THREE.Vector3;
}
export interface Label {
  id: number;
  point: THREE.Vector3;
  /** `<>` in it shows the measured value of `source` */
  text: string;
  offset: THREE.Vector3;
  /** the edge or face it was placed on (below the instances of `path`) */
  source?: { kind: 'edge' | 'face'; path: number[]; id: number };
  /** the value last measured – shown if the edge or face is gone */
  lastValue?: string;
}
export interface SectionPlane {
  id: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  active: boolean;
  name: string;
  /** only groups and components with one of these tags are cut; missing or empty = everything */
  tags?: string[];
  /** how far behind the cut the model is shown (m); missing = all of it */
  depth?: number;
}
/** Version tag of the saved model files (.shap3d.json, autosave). */
export const MODEL_FORMAT = 'shap3d/2';

export interface CameraState {
  position: number[];
  target: number[];
  fov: number;
  ortho: boolean;
  /** reflected ceiling plan: the view from below, mirrored so it lines up with the plan from above */
  reflected?: boolean;
}
export interface Scene {
  id: number;
  name: string;
  camera: CameraState;
  style?: Partial<StyleSettings>;
  hiddenTags?: string[];
  /** small JPEG of the view (data URL) – shown when hovering the scene tab */
  thumbnail?: string;
  /** what plugins keep with the scene, by plugin id (see engine/scenes.ts) – plain JSON, kept while the plugin is off */
  pluginData?: Record<string, unknown>;
}

export type Units = 'mm' | 'cm' | 'm' | 'in' | 'ft';
export type FaceStyle = 'wireframe' | 'hiddenline' | 'shaded' | 'textured' | 'monochrome';

export interface StyleSettings {
  faceStyle: FaceStyle;
  xray: boolean;
  backEdges: boolean;
  edges: boolean;
  profiles: boolean;
  frontColor: string;
  backColor: string;
  skyColor: string;
  groundColor: string;
  sky: boolean;
  ground: boolean;
  edgeColor: string;
  /** ambient occlusion: corners and contact points darken */
  ao: boolean;
  /** reach of the occlusion in metres */
  aoDistance: number;
  /** strength of the occlusion (1 = normal, 0 … 2) */
  aoIntensity: number;
  aoColor: string;
}

/** drawing axes: their origin and the red and green directions (blue is across both), in model coordinates */
export interface DrawingAxes {
  origin: number[];
  x: number[];
  y: number[];
}

export interface ModelSettings {
  units: Units;
  precision: number;
  axes: boolean;
  guides: boolean;
  sectionPlanes: boolean;
  sectionCuts: boolean;
  shadows: boolean;
  shadowHour: number; // 0..24
  shadowMonth: number; // 1..12
  /** where the model stands, for the sun: degrees north (negative: south) */
  latitude: number;
  /** degrees from the green axis clockwise to north, seen from above */
  north: number;
  /** the environment also shows as the sky */
  environmentBackground: boolean;
  environmentIntensity: number;
  /** closed things cut by a section plane show a surface instead of a hole */
  sectionFill: boolean;
  /** the pattern on filled cuts (engine/hatches.ts) and how wide one tile of it is (m) */
  sectionHatch: string;
  sectionHatchSize: number;
  hiddenGeometry: boolean;
  /** tabs for the scenes above the viewport */
  sceneTabs: boolean;
  style: StyleSettings;
  /** red, green and blue turned onto a face (see engine/drawingAxes.ts); missing = the model axes */
  drawingAxes?: DrawingAxes;
  /** the entry of this model in the project overview (browser storage); copies of the file share it */
  projectId?: string;
}

export const DEFAULT_STYLE: StyleSettings = {
  faceStyle: 'textured',
  xray: false,
  backEdges: false,
  edges: true,
  profiles: true,
  frontColor: '#ffffff',
  backColor: '#b9c9d3',
  skyColor: '#c4d3de',
  groundColor: '#ccccc9',
  sky: true,
  ground: true,
  edgeColor: '#000000',
  ao: false,
  aoDistance: 0.5,
  aoIntensity: 1,
  aoColor: '#000000',
};

// i18n-ignore-start – material names are model content
export const DEFAULT_MATERIALS: MaterialDef[] = [
  { name: 'Ziegel', color: '#b5523b', opacity: 1 },
  { name: 'Beton', color: '#a7a39b', opacity: 1 },
  { name: 'Holz hell', color: '#d8b07a', opacity: 1 },
  { name: 'Holz dunkel', color: '#7a4b2a', opacity: 1 },
  { name: 'Glas', color: '#9fd3e6', opacity: 0.35 },
  { name: 'Rasen', color: '#6aa84f', opacity: 1 },
  { name: 'Wasser', color: '#3d85c6', opacity: 0.6 },
  { name: 'Metall', color: '#8f9aa5', opacity: 1 },
  { name: 'Dach rot', color: '#a83a2a', opacity: 1 },
  { name: 'Putz weiß', color: '#f1eee6', opacity: 1 },
  { name: 'Stein grau', color: '#6f6f6f', opacity: 1 },
  { name: 'Sand', color: '#e3cf9c', opacity: 1 },
  { name: 'Rot', color: '#e53935', opacity: 1 },
  { name: 'Orange', color: '#fb8c00', opacity: 1 },
  { name: 'Gelb', color: '#fdd835', opacity: 1 },
  { name: 'Grün', color: '#43a047', opacity: 1 },
  { name: 'Blau', color: '#1e88e5', opacity: 1 },
  { name: 'Violett', color: '#8e24aa', opacity: 1 },
  { name: 'Schwarz', color: '#222222', opacity: 1 },
  { name: 'Weiß', color: '#ffffff', opacity: 1 },
];
// i18n-ignore-end

export class Model implements DefinitionRegistry {
  root = new Entities();
  definitions = new Map<number, Definition>();
  materials: MaterialDef[] = DEFAULT_MATERIALS.map((material) => ({ ...material }));
  tags: Tag[] = [{ name: 'Untagged', visible: true, color: '#888888' }];
  guides: Guide[] = [];
  dimensions: Dimension[] = [];
  labels: Label[] = [];
  environment?: ModelEnvironment;
  sections: SectionPlane[] = [];
  /** named values usable as `#name` wherever a length is typed */
  variables: ModelVariable[] = [];
  scenes: Scene[] = [];
  settings: ModelSettings = {
    units: 'mm',
    precision: 2,
    axes: true,
    guides: true,
    sectionPlanes: true,
    sectionCuts: true,
    shadows: false,
    shadowHour: 13.5,
    shadowMonth: 6,
    latitude: 48,
    north: 0,
    environmentBackground: true,
    environmentIntensity: 1,
    sectionFill: true,
    sectionHatch: 'solid',
    sectionHatchSize: 0.1,
    hiddenGeometry: false,
    sceneTabs: true,
    style: { ...DEFAULT_STYLE },
  };
  name = t('names.untitled');

  material(name?: string): MaterialDef | undefined {
    if (!name) {
      return undefined;
    }
    const material = this.materials.find((x) => x.name === name);
    if (material) {
      return material;
    }
    // plain colours ("#rrggbb") work as anonymous materials, e.g. for imported illustrations
    return /^#[0-9a-f]{6}$/i.test(name) ? { name, color: name, opacity: 1 } : undefined;
  }
  hiddenTags(): Set<string> {
    return new Set(this.tags.filter((tag) => !tag.visible).map((tag) => tag.name));
  }

  newDefinition(name: string, isComponent: boolean, entities = new Entities()): Definition {
    const definition = new Definition(name, isComponent, entities);
    this.definitions.set(definition.id, definition);
    return definition;
  }
  cloneDefinition(source: Definition): Definition {
    const definition = new Definition(source.name, source.isComponent, source.entities.clone(this));
    definition.faceMe = source.faceMe;
    definition.snaps = source.snaps?.map((point) => [...point]);
    definition.attributes = source.attributes && { ...source.attributes };
    definition.description = source.description;
    if (source.pluginData) {
      definition.pluginData = JSON.parse(JSON.stringify(source.pluginData));
    }
    if (source.shape) {
      definition.shape = JSON.parse(JSON.stringify(source.shape));
    }
    if (source.procedure) {
      definition.procedure = JSON.parse(JSON.stringify(source.procedure));
    }
    this.definitions.set(definition.id, definition);
    return definition;
  }
  uniqueDefName(base: string) {
    let i = 1;
    const names = new Set([...this.definitions.values()].map((definition) => definition.name));
    while (names.has(`${base}#${i}`)) {
      i++;
    }
    return `${base}#${i}`;
  }

  /**
   * Definitions (groups/components) that no instance refers to any more; `groups`: only what no component to place needs
   * either – but for those in `dropped`.
   */
  unusedDefinitions(groups = false, dropped?: Set<number>): number[] {
    const used = new Set<number>();
    const walk = (entities: Entities) => {
      for (const instance of entities.instances.values()) {
        if (!used.has(instance.definition.id)) {
          used.add(instance.definition.id);
          walk(instance.definition.entities);
        }
      }
    };
    walk(this.root);
    if (groups) {
      for (const definition of this.definitions.values()) {
        if (definition.isComponent && !used.has(definition.id) && !dropped?.has(definition.id)) {
          used.add(definition.id);
          walk(definition.entities);
        }
      }
    }
    return [...this.definitions.keys()].filter((id) => !used.has(id));
  }

  /** Remove definitions that are not referenced anymore; `groups`: components stay but for the `dropped`, they can be placed again. */
  purge(groups = false, dropped?: Set<number>) {
    for (const id of this.unusedDefinitions(groups, dropped)) {
      this.definitions.delete(id);
    }
  }

  /**
   * The components of copied groups, for pasting: gone from the model meanwhile, or copied in another one, they come
   * (back) into it. Changes `entities`, which must not be part of the model.
   */
  adopt(entities: Entities, inComponent = false) {
    for (const instance of entities.instances.values()) {
      const { definition } = instance;
      const known = this.definitions.get(definition.id);
      if (known === definition) {
        continue;
      }
      if (known && definition.isComponent && known.isComponent && known.name === definition.name) {
        instance.definition = known;
        continue;
      }
      // pasting copies groups, except those inside a component, which is placed as it is
      const needed = definition.isComponent || inComponent;
      this.adopt(definition.entities, needed && !known);
      if (needed && known) {
        // another model's component may have the id of one here
        instance.definition = this.cloneDefinition(definition);
      } else if (needed) {
        this.definitions.set(definition.id, definition);
      }
    }
  }

  bounds(): THREE.Box3 {
    return this.root.bounds(new THREE.Box3(), new THREE.Matrix4(), this.hiddenTags());
  }

  /**
   * data plugins keep on the model itself, by plugin id (e.g. the sheets of the layout plugin) –
   * plain JSON, saved with the model and kept while the plugin is off
   */
  pluginData?: Record<string, unknown>;

  clear() {
    this.root = new Entities();
    this.definitions.clear();
    this.guides = [];
    this.dimensions = [];
    this.labels = [];
    this.environment = undefined;
    this.sections = [];
    this.variables = [];
    this.pluginData = undefined;
  }

  // ---------------- serialization ----------------
  toJSON(): any {
    const round = (value: number) => +value.toFixed(6);
    const toArray = (vector: THREE.Vector3) => [vector.x, vector.y, vector.z];
    const entitiesToJSON = (entities: Entities) => ({
      vertices: [...entities.vertices.values()].map((vertex) => ({ id: vertex.id, position: toArray(vertex.position).map(round) })),
      edges: [...entities.edges.values()].map((edge) => ({
        id: edge.id,
        start: edge.start,
        end: edge.end,
        soft: edge.soft || undefined,
        hidden: edge.hidden || undefined,
        tag: edge.tag,
      })),
      // loops are copied: edits split them in place, which would otherwise corrupt older undo snapshots
      faces: [...entities.faces.values()].map((face) => ({
        id: face.id,
        outer: [...face.outer],
        holes: face.holes.length ? face.holes.map((hole) => [...hole]) : undefined,
        material: face.material,
        backMaterial: face.backMaterial,
        tag: face.tag,
        hidden: face.hidden || undefined,
        uv: face.uv?.map((value) => Math.round(value * 1e5) / 1e5),
        uv2: face.uv2?.map((value) => Math.round(value * 1e5) / 1e5),
        colors: face.colors?.map((value) => Math.round(value * 1e4) / 1e4),
      })),
      instances: [...entities.instances.values()].map((instance) => ({
        id: instance.id,
        definition: instance.definition.id,
        matrix: instance.matrix.toArray().map(round),
        name: instance.name,
        material: instance.material,
        tag: instance.tag,
        hidden: instance.hidden || undefined,
        locked: instance.locked || undefined,
        hole: instance.hole || undefined,
        pluginData: instance.pluginData ? JSON.parse(JSON.stringify(instance.pluginData)) : undefined,
        procedureRole: instance.procedureRole,
      })),
    });
    return {
      format: MODEL_FORMAT,
      name: this.name,
      // copies, not references – undo snapshots must not change when the model changes later
      settings: JSON.parse(JSON.stringify(this.settings)),
      materials: this.materials.map(copyMaterial),
      environment: this.environment && { ...this.environment },
      tags: this.tags.map((tag) => ({ ...tag })),
      definitions: [...this.definitions.values()].map((definition) => ({
        id: definition.id,
        name: definition.name,
        isComponent: definition.isComponent,
        faceMe: definition.faceMe || undefined,
        snaps: definition.snaps?.length ? definition.snaps.map((point) => [...point]) : undefined,
        description: definition.description || undefined,
        attributes: definition.attributes && Object.keys(definition.attributes).length ? { ...definition.attributes } : undefined,
        pluginData: definition.pluginData ? JSON.parse(JSON.stringify(definition.pluginData)) : undefined,
        shape: definition.shape,
        procedure: definition.procedure ? JSON.parse(JSON.stringify(definition.procedure)) : undefined,
        entities: entitiesToJSON(definition.entities),
      })),
      root: entitiesToJSON(this.root),
      pluginData: this.pluginData ? JSON.parse(JSON.stringify(this.pluginData)) : undefined,
      guides: this.guides.map((guide) => ({
        id: guide.id,
        kind: guide.kind,
        point: toArray(guide.point),
        direction: guide.direction ? toArray(guide.direction) : undefined,
      })),
      dimensions: this.dimensions.map((dimension) => ({
        id: dimension.id,
        start: toArray(dimension.start),
        end: toArray(dimension.end),
        offset: toArray(dimension.offset),
      })),
      labels: this.labels.map((label) => ({
        id: label.id,
        point: toArray(label.point),
        text: label.text,
        offset: toArray(label.offset),
        source: label.source ? { ...label.source, path: [...label.source.path] } : undefined,
        lastValue: label.lastValue,
      })),
      variables: this.variables.length ? this.variables.map((variable) => ({ ...variable })) : undefined,
      sections: this.sections.map((section) => ({
        id: section.id,
        point: toArray(section.point),
        normal: toArray(section.normal),
        active: section.active,
        name: section.name,
        tags: section.tags?.length ? [...section.tags] : undefined,
        depth: section.depth || undefined,
      })),
      scenes: JSON.parse(
        JSON.stringify(
          this.scenes.map((scene) => ({
            ...scene,
            camera: { position: scene.camera.position, target: scene.camera.target, fov: scene.camera.fov, ortho: scene.camera.ortho },
          })),
        ),
      ),
    };
  }

  static fromJSON(json: any): Model {
    const model = new Model();
    model.load(json);
    return model;
  }

  load(json: any) {
    if (json?.format !== MODEL_FORMAT) {
      throw new Error(t('errors.unknownFileFormat'));
    }
    this.clear();
    let maxId = 0;
    const seen = (id: number) => {
      if (id > maxId) {
        maxId = id;
      }
      return id;
    };
    const toVector = (values: number[]) => new THREE.Vector3(values[0], values[1], values[2]);
    this.name = json.name ?? t('names.untitled');
    this.settings = {
      ...this.settings,
      ...json.settings,
      style: { ...DEFAULT_STYLE, ...json.settings?.style },
      // a model without an entry must not keep the one of the model loaded before
      projectId: json.settings?.projectId,
      drawingAxes: json.settings?.drawingAxes,
    };
    this.pluginData = json.pluginData ? JSON.parse(JSON.stringify(json.pluginData)) : undefined;
    this.environment = json.environment && { name: String(json.environment.name), data: String(json.environment.data) };
    if (json.materials) {
      this.materials = json.materials.map(copyMaterial);
    }
    if (json.tags) {
      this.tags = json.tags.map((tag: Tag) => ({ ...tag }));
    }
    const definitions = new Map<number, Definition>();
    for (const stored of json.definitions ?? []) {
      const definition = new Definition(stored.name, !!stored.isComponent);
      definition.faceMe = !!stored.faceMe;
      definition.snaps = stored.snaps?.map((point: number[]) => [Number(point[0]), Number(point[1]), Number(point[2])]);
      definition.description = typeof stored.description === 'string' && stored.description ? stored.description : undefined;
      definition.attributes =
        stored.attributes && Object.fromEntries(Object.entries(stored.attributes).map(([key, value]) => [key, String(value)]));
      if (stored.pluginData) {
        definition.pluginData = JSON.parse(JSON.stringify(stored.pluginData));
      } else if (stored.terrain) {
        definition.pluginData = { terrain: stored.terrain };
      } // files from before the terrain plugin
      if (stored.shape) {
        definition.shape = stored.shape;
      }
      if (stored.procedure) {
        definition.procedure = JSON.parse(JSON.stringify(stored.procedure));
      }
      (definition as any).id = seen(stored.id);
      definitions.set(stored.id, definition);
      this.definitions.set(stored.id, definition);
    }
    const fill = (entities: Entities, stored: any) => {
      for (const vertex of stored.vertices) {
        entities.rawVertex(toVector(vertex.position), seen(vertex.id));
      }
      for (const edge of stored.edges) {
        entities.createEdgeRaw(
          edge.start,
          edge.end,
          { soft: edge.soft || undefined, hidden: edge.hidden || undefined, tag: edge.tag },
          seen(edge.id),
        );
      }
      for (const face of stored.faces) {
        entities.createFaceRaw(
          face.outer,
          face.holes ?? [],
          {
            material: face.material,
            backMaterial: face.backMaterial,
            tag: face.tag,
            hidden: face.hidden || undefined,
            uv: Array.isArray(face.uv) && face.uv.every(Number.isFinite) ? face.uv : undefined,
            uv2: Array.isArray(face.uv2) && face.uv2.every(Number.isFinite) ? face.uv2 : undefined,
            colors: Array.isArray(face.colors) && face.colors.every(Number.isFinite) ? face.colors : undefined,
          },
          seen(face.id),
        );
      }
      for (const instance of stored.instances) {
        const definition = definitions.get(instance.definition);
        if (!definition) {
          continue;
        }
        const loaded: Instance = {
          id: seen(instance.id),
          definition: definition,
          matrix: new THREE.Matrix4().fromArray(instance.matrix),
          name: instance.name ?? '',
          material: instance.material,
          tag: instance.tag,
          hidden: !!instance.hidden,
          locked: !!instance.locked,
          hole: instance.hole || undefined,
          procedureRole: instance.procedureRole,
        };
        if (instance.pluginData) {
          loaded.pluginData = JSON.parse(JSON.stringify(instance.pluginData));
        }
        entities.instances.set(loaded.id, loaded);
      }
    };
    for (const stored of json.definitions ?? []) {
      fill(definitions.get(stored.id)!.entities, stored.entities);
    }
    fill(this.root, json.root);
    this.guides = (json.guides ?? []).map((guide: any): Guide => ({
      id: seen(guide.id),
      kind: guide.kind,
      point: toVector(guide.point),
      direction: guide.direction ? toVector(guide.direction) : undefined,
    }));
    this.dimensions = (json.dimensions ?? []).map((dimension: any): Dimension => ({
      id: seen(dimension.id),
      start: toVector(dimension.start),
      end: toVector(dimension.end),
      offset: toVector(dimension.offset),
    }));
    this.labels = (json.labels ?? []).map((label: any): Label => ({
      id: seen(label.id),
      point: toVector(label.point),
      text: label.text,
      source: label.source ? { ...label.source, path: [...label.source.path] } : undefined,
      lastValue: label.lastValue,
      offset: toVector(label.offset),
    }));
    this.variables = (Array.isArray(json.variables) ? json.variables : [])
      .filter((variable: any) => isVariableName(String(variable?.name)))
      .map((variable: any): ModelVariable => ({ name: String(variable.name), value: String(variable.value ?? '') }));
    this.sections = (json.sections ?? []).map((section: any): SectionPlane => ({
      id: seen(section.id),
      point: toVector(section.point),
      normal: toVector(section.normal),
      active: !!section.active,
      name: section.name ?? t('names.section'),
      tags: Array.isArray(section.tags) && section.tags.length ? section.tags.map(String) : undefined,
      depth: Number(section.depth) > 0 ? Number(section.depth) : undefined,
    }));
    this.scenes = (json.scenes ?? []).map((scene: any): Scene => ({
      ...scene,
      camera: { position: scene.camera.position, target: scene.camera.target, fov: scene.camera.fov, ortho: scene.camera.ortho },
    }));
    ensureIdAbove(maxId);
  }
}

export { newId };
