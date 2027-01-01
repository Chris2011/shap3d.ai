import * as THREE from 'three';
import { PluginLighting } from './pluginLighting';
import { pluginSunState, SUNLIGHT, sunDirection } from './sun';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { acceleratedRaycast, MeshBVH } from 'three-mesh-bvh';
import {
  SMOOTH_MIN_COS,
  Entities,
  hasInputs,
  isProcedureInput,
  pictureTint,
  shownColors,
  type Instance,
  type EntityRef,
  smoothKnown,
} from '../core/model';
import type { Model } from '../core/document';
import { CameraRig } from './camera';
import { Overlay } from './overlay';
import {
  defaultTextureSize,
  glowLook,
  isPbrMaterial,
  mapTexture,
  mapTile,
  releaseImageTextures,
  textureTile,
  textureAxes,
  tileUv,
  onImageTextureLoad,
  type TextureTile,
} from '../core/textures';
import type { MaterialDef } from '../core/document';
import { loadEnvironment, type LoadedEnvironment } from './environment';
import { applySurface, materialShader, shaderHasRoughness, shaderSize, surfaceSetup, type SurfaceSetup } from './surfaceShaders';
import { theme, onThemeChange } from '../theme';
import { meshView } from './meshView';
import { measureView } from './measureView';
import { GroundGrid } from './gridView';
import { AmbientOcclusion } from './ambientOcclusion';
import { applyHair, moreStrands } from './hairShading';
import { applySkin, thickness, type SkinLook } from './skinShading';
import { shapedNormals } from './shapedNormals';
import type { MotionSource } from './exportMotion';
import { QUALITY_LOOKS, viewQuality, type QualityLook, type ViewQuality } from './viewQuality';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { drawingAxesMatrix } from './drawingAxes';
import { sectionScope, cutsPath } from './sectionScope';
import { mostUsedMaterial } from '../core/solidMeasure';
import { cutHatch, hatchTexture, type HatchId } from './hatches';

/**
 * Night scene: the model's sky/ground colours are pushed towards a night sky, faces get moonlight and
 * dark edges turn light so the geometry stays readable. The model's own style settings stay untouched.
 */
const NIGHT_SKY = new THREE.Color('#0a1424'),
  NIGHT_GROUND = new THREE.Color('#0d1116');
// near white: the lines lie on the night's darker faces and must stand out from them
const NIGHT_EDGE = '#f0f4f8',
  MOON = new THREE.Color('#b9c8ff');
const tmpSky = new THREE.Color(),
  tmpGround = new THREE.Color();
const tmpPoint = new THREE.Vector3(),
  tmpRim = new THREE.Vector3(),
  tmpUp = new THREE.Vector3();
const tmpSphere = new THREE.Sphere(),
  tmpMatrix = new THREE.Matrix4();
/** BVHs for the occlusion test of overlay labels, dropped together with their geometry */
/** a tree for fast picking per shape – front, back and copies of a component have the same positions (`indirect` keeps the triangle order) */
const shapeTrees = new WeakMap<THREE.BufferAttribute | THREE.InterleavedBufferAttribute, MeshBVH>();
const shapeTree = (geometry: THREE.BufferGeometry) => {
  const position = geometry.getAttribute('position');
  let tree = shapeTrees.get(position);
  if (!tree) {
    tree = new MeshBVH(geometry, { indirect: true });
    shapeTrees.set(position, tree);
  }
  return tree;
};
/** pixels of the profile lines – the outlines drawn around bodies; edges inside are 1 */
const PROFILE_WIDTH = 1.2;
/** Edge colours that would vanish on a night background are replaced. */
const nightEdge = (color: string) => (new THREE.Color(color).getHSL({ h: 0, s: 0, l: 0 }).l < 0.35 ? NIGHT_EDGE : color);

export interface PickContext {
  path: Instance[];
  entities: Entities;
  world: THREE.Matrix4;
}
export interface EdgeRec {
  start: THREE.Vector3;
  end: THREE.Vector3;
  edgeId: number;
  context: PickContext;
  /** its ends in the entities' own coordinates – start and end follow when the group is shown elsewhere */
  local: [THREE.Vector3, THREE.Vector3];
}
export interface VertRec {
  position: THREE.Vector3;
  vertexId: number;
  context: PickContext;
  /** in the entities' own coordinates */
  local: THREE.Vector3;
}
export interface FaceHit {
  point: THREE.Vector3;
  faceId: number;
  context: PickContext;
  normal: THREE.Vector3;
  distance: number;
}

export interface ViewState {
  activePath: Instance[];
  selection: Map<string, EntityRef>;
  hover: EntityRef | null;
}

const SEL_COLOR = 0x1d4ed8;

const stippleMat = new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(SEL_COLOR) } },
  vertexShader: `#include <common>\n#include <clipping_planes_pars_vertex>\nvoid main(){ vec4 mvPosition = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mvPosition;\n#include <clipping_planes_vertex>\n}`,
  fragmentShader: `uniform vec3 color;\n#include <clipping_planes_pars_fragment>\nvoid main(){\n#include <clipping_planes_fragment>\n vec2 c = floor(mod(gl_FragCoord.xy, 3.0)); if(mod(c.x + c.y, 3.0) > 0.5) discard; gl_FragColor = vec4(color,1.0); }`,
  side: THREE.DoubleSide,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
  depthWrite: false,
  clipping: true,
});

/**
 * How far faces are pushed back in depth, so their edges lie in front of them. Edges are lines a few pixels wide: a face
 * seen at a slant changes its depth across those pixels, and with a smaller push it covered part of the line – edges
 * flickered and went missing while the view turned. The factor scales with that slant; 4 shows the lines whole (measured: up to 15 % more edge pixels than 1) without letting edges behind thin parts through.
 */
const FACE_OFFSET_FACTOR = 4;
const FACE_OFFSET_UNITS = 4;

/** SketchUp-style face shading: camera-relative light, mixed in sRGB like "Light 80 / Dark 45". */
export const shadeUniforms = { lightDir: { value: new THREE.Vector3(0, -1, 0) }, dark: { value: 0.45 }, light: { value: 0.8 } };
const makeShadeMaterial = (opts: {
  side: THREE.Side;
  transparent: boolean;
  opacity: number;
  depthWrite: boolean;
  clippingPlanes: THREE.Plane[];
  map?: THREE.Texture;
  tinted?: boolean;
  surface?: SurfaceSetup;
}) => {
  const surface = opts.surface;
  const material = new THREE.ShaderMaterial({
    uniforms: { ...shadeUniforms, ...surface?.uniforms, opacity: { value: opts.opacity }, map: { value: opts.map ?? null } },
    defines: opts.map ? { USE_SU_MAP: '', ...(opts.tinted && { USE_SU_TINT: '' }) } : surface ? { USE_S3D_SURFACE: '' } : {},
    vertexColors: true,
    side: opts.side,
    transparent: opts.transparent,
    depthWrite: opts.depthWrite,
    polygonOffset: true,
    polygonOffsetFactor: FACE_OFFSET_FACTOR,
    polygonOffsetUnits: FACE_OFFSET_UNITS,
    clipping: true,
    clippingPlanes: opts.clippingPlanes,
    vertexShader: `#include <common>
#include <color_pars_vertex>
#include <clipping_planes_pars_vertex>
varying vec3 vN; varying vec2 vSuUv;
${surface?.vertexHeader ?? ''}
void main(){
  #include <color_vertex>
  #ifdef USE_SU_MAP
  vSuUv = uv;
  #endif
  ${surface?.vertexMain ?? ''}
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <clipping_planes_vertex>
}`,
    fragmentShader: `uniform vec3 lightDir; uniform float dark; uniform float light; uniform float opacity; uniform sampler2D map;
varying vec3 vN; varying vec2 vSuUv;
#include <color_pars_fragment>
#include <clipping_planes_pars_fragment>
${surface?.fragmentHeader ?? ''}
vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main(){
  #include <clipping_planes_fragment>
  vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
  ${surface?.reliefCall ? `n = ${surface.reliefCall('vS3dWorld', 'n')};` : ''}
  float f = clamp(dark + light * max(dot(n, lightDir), 0.0), 0.0, 1.0);
  #ifdef USE_SU_MAP
  vec4 texel = texture2D(map, vSuUv);
  // a picture's see-through parts are cut out – leaves, hair cards, lace
  if (texel.a < 0.5) discard;
  vec3 base = texel.rgb;
  #ifdef USE_SU_TINT
  base *= vColor.rgb;
  #endif
  #elif defined(USE_S3D_SURFACE)
  vec3 base = ${surface?.surfaceCall('vColor.rgb') ?? 'vColor.rgb'};
  #else
  vec3 base = vColor.rgb;
  #endif
  gl_FragColor = vec4(toSRGB(base) * f, opacity);
}`,
  });
  if (surface) {
    material.customProgramCacheKey = () => `s3d-shade-surface:${surface.key}`;
  }
  return material;
};

interface ProfileRec {
  start: THREE.Vector3;
  end: THREE.Vector3;
  normals: THREE.Vector3[];
  faded: boolean;
  /** the built group the edge belongs to – it moves with it when its instance is shown elsewhere (display places) */
  built?: { group: THREE.Group; world: THREE.Matrix4; path: Instance[] };
}

/** Full quality first, then cheaper settings – weak or software GPUs sometimes refuse antialias/preserveDrawingBuffer. */
const createRenderer = (canvas: HTMLCanvasElement): THREE.WebGLRenderer => {
  const tries: THREE.WebGLRendererParameters[] = [
    // a computer with two graphics cards is asked for the strong one – the browser and the system decide
    { antialias: true, preserveDrawingBuffer: true, stencil: true, powerPreference: 'high-performance' },
    { antialias: false, preserveDrawingBuffer: true, stencil: true, powerPreference: 'high-performance' },
    { antialias: false, preserveDrawingBuffer: false, stencil: true, powerPreference: 'low-power', failIfMajorPerformanceCaveat: false },
  ];
  let last: unknown;
  for (const params of tries) {
    try {
      return new THREE.WebGLRenderer({ canvas, ...params });
    } catch (error) {
      last = error;
    }
  }
  throw new WebGLUnavailableError(String((last as Error)?.message ?? last));
};

/** strength of the studio's light on the finer quality levels */
const STUDIO_LIGHT = 0.55;

/** an instance shown for now in another colour (CSS), see-through (0 … 1, multiplies with its own) or hidden */
export interface DisplayLook {
  color?: string;
  opacity?: number;
  hidden?: boolean;
}

/**
 * an instance's points bent by bones for now (skinning): each point moves with its bones as they are shown against
 * where the model has them, weighted – the model stays in its rest pose
 */
export interface DisplaySkin {
  /** the bones – instances anywhere in the model */
  bones: Instance[];
  /** per vertex id of the instance's own entities: [bone index, weight] pairs, weights summing to 1; points without stay */
  weights: Map<number, [number, number][]>;
  /**
   * corrective shapes – a muscle swelling as it shortens: how far each vertex (by id) is moved at
   * rest before it is bent, times `amount`, which is asked each time with how every bone has moved from its rest (a
   * matrix per bone, in the instance's coordinates)
   */
  shapes?: {
    /** as exports call it */ name?: string;
    offsets: Map<number, [number, number, number]>;
    amount: (moved: THREE.Matrix4[]) => number;
  }[];
}

/** how an instance marked as a hole is shown */
const HOLE_LOOK: DisplayLook = { color: '#8c98a4', opacity: 0.45 };

/** a material shown for now in another colour (CSS) or opacity (0 … 1) wherever it is used */
export interface DisplayMaterialLook {
  color?: string;
  opacity?: number;
}

/** what a face material needs, so an instance can get its own later */
interface FaceMaterialSetup {
  map?: THREE.Texture;
  /** the picture is multiplied by the corners' colours */
  tinted?: boolean;
  surface?: SurfaceSetup;
  /** physically based: its values and pictures */
  pbr?: MaterialDef;
  /** light goes into it (finer quality levels) */
  skin?: SkinLook;
  transparent: boolean;
  opacity: number;
}
/** one level of the model as it is drawn */
interface EntityParts {
  faces: {
    geometry: THREE.BufferGeometry;
    material: THREE.Material;
    setup: FaceMaterialSetup;
    /** the face of each triangle */
    triangles: number[];
    /** each triangle's material (for materials shown in another colour) */
    materials: (string | undefined)[];
    castShadow: boolean;
    base: { opacity: number; transparent: boolean; depthWrite: boolean };
  }[];
  lines: { geometry: LineSegmentsGeometry; material: LineMaterial } | null;
  /** what most of its faces show – a cut through it takes this material's pattern */
  material: string | undefined;
}

/** meshes with fewer triangle corners are picked without a tree */
const PICK_TREE_CORNERS = 15000;

export class WebGLUnavailableError extends Error {
  override name = 'WebGLUnavailableError';
}

export class Viewer {
  renderer: THREE.WebGLRenderer;
  rig = new CameraRig();
  scene = new THREE.Scene();
  bgScene = new THREE.Scene();
  bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  bgMat: THREE.ShaderMaterial;
  content = new THREE.Group();
  helpers = new THREE.Group();
  highlight = new THREE.Group();
  ambient = new THREE.AmbientLight(0xffffff, 0.75);
  /** lights and atmosphere plugins bring (a level's lamps, fog, darkness) */
  pluginLighting = new PluginLighting();
  /** every built group with the instances above it and the place it was built at – for places shown for now */
  private builtGroups: {
    group: THREE.Group;
    path: Instance[];
    world: THREE.Matrix4;
    context: PickContext;
    shown: Entities;
    faceMe: boolean;
    /** the shown shape's box in its own coordinates, null when empty */
    sphere: THREE.Sphere | null;
    /** made when something is picked near this group – models have many */
    records?: { edges: EdgeRec[]; verts: VertRec[] };
  }[] = [];
  /** geometry and materials per level of the model and look – instances that look the same share them */
  /** drawn by plugins over each frame (`render.pass`) – one that throws is taken out */
  /** plugins that move the model over time, for exports (engine/exportMotion.ts) */
  motionSources = new Set<MotionSource>();
  /** the skins as they are shown */
  shownSkins(): ReadonlyMap<Instance, DisplaySkin> {
    return this.displaySkins;
  }
  renderPasses = new Set<(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) => void>();
  private sharedParts = new Map<Entities, Map<string, EntityParts>>();
  private spheres = new Map<Entities, THREE.Sphere>();
  private recordFilter: { hiddenTags: Set<string>; showHidden: boolean } = { hiddenTags: new Set(), showHidden: false };
  /** edge and vertex records are behind a display place that changed – brought up to date before they are used */
  /** instances shown at another place for now (a test run's moving enemies) – the model is not changed */
  private displayPlaces = new Map<Instance, THREE.Matrix4>();
  private displaySkins = new Map<Instance, DisplaySkin>();
  /** set when a place or a skin changed – the skins are bent again before the next frame */
  private skinsStale = false;
  /** instances and materials shown in another look for now – the model is not changed */
  private displayLooks = new Map<Instance, DisplayLook>();
  private displayMaterials = new Map<string, DisplayMaterialLook>();
  /** edges left out for now, over the model's style (which is saved with it, so a view must not change it) */
  private displayNoEdges = false;
  sun = new THREE.DirectionalLight(0xffffff, 1.5);
  shadowGround: THREE.Mesh;
  grid = new GroundGrid();
  private ambientOcclusion: AmbientOcclusion | null = null;
  overlay: Overlay;
  model!: Model;
  pickMeshes: THREE.Mesh[] = [];
  clipPlanes: THREE.Plane[] = [];
  /** the section cuts among the clip planes – the planes of a view depth get no fill */
  private cutPlanes: THREE.Plane[] = [];
  /** groups a section limited to tags does not cut */
  private uncut = new Set<PickContext>();
  needsRender = true;
  width = 1;
  height = 1;
  frontMats: THREE.Material[] = [];
  onFrame: (() => void) | null = null;
  /** image textures arrive after the first frame that shows them */
  private stopImageListener = onImageTextureLoad(() => {
    this.needsRender = true;
  });

  constructor(
    public canvas: HTMLCanvasElement,
    overlayCanvas: HTMLCanvasElement,
    /** `alone`: a view of its own beside the app's (the benchmark's) – drawn only when told to, one pixel per point, the app's pictures left alone */
    private alone = false,
  ) {
    this.renderer = createRenderer(canvas);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.autoClear = false;
    this.renderer.localClippingEnabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.overlay = new Overlay(overlayCanvas, this);

    this.bgMat = new THREE.ShaderMaterial({
      uniforms: {
        invProj: { value: new THREE.Matrix4() },
        camWorld: { value: new THREE.Matrix4() },
        sky: { value: new THREE.Color() },
        ground: { value: new THREE.Color() },
        horizon: { value: new THREE.Color('#e9ecee') },
        useSky: { value: 1 },
        useGround: { value: 1 },
        bg: { value: new THREE.Color('#ffffff') },
        ortho: { value: 0 },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `uniform mat4 invProj; uniform mat4 camWorld; uniform vec3 sky; uniform vec3 ground; uniform vec3 horizon; uniform vec3 bg; uniform float useSky; uniform float useGround; uniform float ortho; varying vec2 vUv;
        void main(){
          vec4 a = invProj * vec4(vUv, -1.0, 1.0); a /= a.w; vec4 b = invProj * vec4(vUv, 1.0, 1.0); b /= b.w;
          vec3 d = normalize((camWorld * vec4(b.xyz - a.xyz, 0.0)).xyz);
          float z = d.z; vec3 col = bg;
          if(z >= 0.0){ if(useSky > 0.5){ float t = pow(clamp(z,0.0,1.0), 0.55); col = mix(horizon, sky, t); } }
          else { if(useGround > 0.5){ col = ground; } }
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
      depthWrite: false,
      depthTest: false,
    });
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const mesh = new THREE.Mesh(tri, this.bgMat);
    mesh.frustumCulled = false;
    this.bgScene.add(mesh);

    this.sun.castShadow = true;
    this.scene.add(this.ambient, this.sun, this.sun.target, this.content, this.helpers, this.highlight, this.pluginLighting.group);
    this.shadowGround = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), new THREE.ShadowMaterial({ opacity: 0.25 }));
    this.shadowGround.receiveShadow = true;
    this.shadowGround.position.z = -0.001;
    this.shadowGround.renderOrder = -1;
    this.scene.add(this.shadowGround, this.grid.mesh);
    this.rig.onChange = () => {
      this.needsRender = true;
      // the reflected ceiling plan mirrors the 3D picture only; the overlay with its texts stays readable
      this.canvas.style.transform = this.rig.reflected ? 'scaleX(-1)' : '';
    };
    onThemeChange(() => {
      this.needsRender = true;
    });
    this.buildAxes();
    this.setQuality(alone ? 'standard' : viewQuality.value);
    const loop = () => {
      if (this.disposed) {
        return;
      }
      this.raf = requestAnimationFrame(loop);
      if (this.rig.update()) {
        this.needsRender = true;
      }
      this.onFrame?.();
      if (this.needsRender) {
        this.render();
      }
    };
    if (!alone) {
      loop();
    }
  }

  private look: QualityLook = QUALITY_LOOKS.standard;
  /** how deep the sun's shadow map reaches (metres) – skin asks for the sun a little nearer to it */
  private sunRange = { value: 1 };
  /** what a material has of skin, where the level shows it */
  private skinLook(material: MaterialDef | undefined): SkinLook | undefined {
    return this.look.studio && (material?.subsurface || material?.pores)
      ? { subsurface: material.subsurface ?? 0, pores: material.pores ?? 0 }
      : undefined;
  }
  /** how well the view is drawn – its faces take it on with the next build */
  setQuality(quality: ViewQuality) {
    this.look = QUALITY_LOOKS[quality];
    this.renderer.setPixelRatio(Math.max(this.look.pixels, this.alone ? 1 : Math.min(window.devicePixelRatio, 2)));
    // holds back what is brighter than white and leaves the colours below it as they are
    this.renderer.toneMapping = this.look.studio ? THREE.NeutralToneMapping : THREE.NoToneMapping;
    const { shadow } = this.sun;
    const size = Math.min(this.look.shadowMap, this.renderer.capabilities.maxTextureSize);
    shadow.mapSize.set(size, size);
    shadow.radius = this.look.shadowSoftness;
    shadow.map?.dispose();
    shadow.map = null;
    this.needsRender = true;
  }

  /** the light of a photo studio for views without an environment of their own – made once, when first needed */
  private studioLight: THREE.WebGLRenderTarget | null = null;
  private studio() {
    if (!this.studioLight) {
      const room = new RoomEnvironment();
      const generator = new THREE.PMREMGenerator(this.renderer);
      this.studioLight = generator.fromScene(room, 0.04);
      generator.dispose();
      room.dispose();
    }
    return this.studioLight.texture;
  }

  /** shows what another view of the same model shows for now: places, looks and bent skins */
  showLike(other: Viewer) {
    this.displayPlaces = new Map(other.displayPlaces);
    this.displayLooks = new Map(other.displayLooks);
    this.displayMaterials = new Map(other.displayMaterials);
    this.displaySkins = new Map(other.displaySkins);
  }

  private raf = 0;
  private disposed = false;
  /** Stop the frame loop and hand the GL context back – otherwise every remount (e.g. HMR) leaks a live context. */
  dispose() {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.stopImageListener();
    cancelAnimationFrame(this.raf);
    this.ambientOcclusion?.dispose();
    this.studioLight?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  axes = new THREE.Group();
  private buildAxes() {
    const AXIS_LENGTH = 2000;
    const makeAxis = (dir: THREE.Vector3, color: number) => {
      const pos = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), dir.clone().multiplyScalar(AXIS_LENGTH)]);
      const neg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), dir.clone().multiplyScalar(-AXIS_LENGTH)]);
      const solidLine = new THREE.Line(pos, new THREE.LineBasicMaterial({ color }));
      const dashedLine = new THREE.Line(
        neg,
        new THREE.LineDashedMaterial({ color, dashSize: 0.04, gapSize: 0.12, transparent: true, opacity: 0.9 }),
      );
      dashedLine.computeLineDistances();
      this.axes.add(solidLine, dashedLine);
    };
    makeAxis(new THREE.Vector3(1, 0, 0), 0xd00000);
    makeAxis(new THREE.Vector3(0, 1, 0), 0x00a000);
    makeAxis(new THREE.Vector3(0, 0, 1), 0x0000d0);
    this.scene.add(this.axes);
  }

  resize(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    this.rig.setAspect(width / Math.max(height, 1));
    this.overlay.resize(width, height);
    for (const material of this.lineMats) {
      material.resolution.set(width, height);
    }
    this.needsRender = true;
  }

  private lineMats: LineMaterial[] = [];
  private lineMat(color: number, width: number, opts: Partial<LineMaterial> = {}) {
    const material = new LineMaterial({ color, linewidth: width, ...opts } as any);
    material.resolution.set(this.width, this.height);
    material.clippingPlanes = this.clipPlanes;
    this.lineMats.push(material);
    return material;
  }

  // ------------------------------------------------------------ build
  rebuild(state: ViewState) {
    const model = this.model;
    // dispose old
    this.content.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.geometry) {
        mesh.geometry.dispose();
      }
      const mat = (mesh as any).material;
      if (mat && !Array.isArray(mat) && mat.userData?.owned) {
        mat.dispose();
      }
    });
    this.content.clear();
    // parts a display look has replaced on all its meshes are no longer in the view
    for (const partsOfEntities of this.sharedParts.values()) {
      for (const parts of partsOfEntities.values()) {
        for (const part of parts.faces) {
          part.geometry.dispose();
          part.material.dispose();
        }
      }
    }
    this.sharedParts.clear();
    this.spheres.clear();
    this.builtGroups = [];
    this.lineMats = this.lineMats.filter((material) => !material.userData.owned);
    this.backEdgeMat = null;
    this.pickMeshes = [];
    this.profiles = [];
    this.profileKey = '';
    this.faceMe = [];

    // section planes
    const scope = sectionScope(model.sections, model.settings.sectionCuts);
    this.clipPlanes.length = 0;
    this.clipPlanes.push(...scope.planes);
    this.cutPlanes = scope.cuts;
    this.uncut.clear();

    const hiddenTags = model.hiddenTags();
    const activeKey = state.activePath.map((instance) => instance.id).join('/');
    const showHidden = model.settings.hiddenGeometry;
    // a procedure that is open shows its inputs instead of its result
    const openEntities = new Set(state.activePath.map((instance) => instance.definition.entities));
    const noGeometry = new Entities();
    this.recordFilter = { hiddenTags, showHidden };

    const walk = (ents: Entities, path: Instance[], world: THREE.Matrix4, inheritMat: string | undefined) => {
      const key = path.map((instance) => instance.id).join('/');
      const inContext = key.startsWith(activeKey);
      const faded = activeKey !== '' && !inContext;
      const context: PickContext = { path, entities: ents, world };
      const faceMe = path.length ? path[path.length - 1].definition.faceMe : false;
      const firstProfile = this.profiles.length;
      // a procedure that is open – or rolled back in the History panel – shows its inputs instead of its result
      const procedureHere = path[path.length - 1]?.definition.procedure;
      const openProcedure = !!procedureHere && hasInputs(procedureHere) && (openEntities.has(ents) || !!procedureHere.suppressed);
      const grp = this.buildEntities(openProcedure ? noGeometry : ents, context, inheritMat, faded, hiddenTags, showHidden, faceMe);
      const built = {
        group: grp,
        path,
        world: world.clone(),
        context,
        shown: openProcedure ? noGeometry : ents,
        faceMe,
        sphere: this.partsSphere(openProcedure ? noGeometry : ents),
      };
      this.builtGroups.push(built);
      for (let index = firstProfile; index < this.profiles.length; index++) {
        this.profiles[index].built = built;
      }
      if (faceMe) {
        this.faceMe.push({ group: grp, world: world.clone() });
      }
      for (const inst of ents.instances.values()) {
        if (inst.procedureRole) {
          if (isProcedureInput(inst) !== openProcedure) {
            continue;
          }
        } else if ((inst.hidden && !showHidden) || (inst.tag && hiddenTags.has(inst.tag))) {
          continue;
        }
        walk(inst.definition.entities, [...path, inst], world.clone().multiply(inst.matrix), inst.material ?? inheritMat);
      }
    };
    walk(model.root, [], new THREE.Matrix4(), undefined);
    if (this.clipPlanes.length) {
      for (const built of this.builtGroups) {
        if (!cutsPath(scope, built.path)) {
          this.showUncut(built);
        }
      }
    }

    this.applyLighting();
    this.scene.fog = this.pluginLighting.fog();
    this.axes.visible = model.settings.axes;
    // the axis lines lie along the drawing axes
    this.axes.matrixAutoUpdate = false;
    this.axes.matrix.copy(drawingAxesMatrix());
    this.axes.matrixWorldNeedsUpdate = true;

    this.applyDisplayPlaces();
    this.applyDisplayLooks();
    this.skinsStale = this.displaySkins.size > 0;
    this.content.updateMatrixWorld(true);
    if (!this.alone) {
      releaseImageTextures(
        new Set(
          model.materials.flatMap((material) => [...(material.image ? [material.image] : []), ...Object.values(material.maps ?? {})]),
        ),
      );
    }
    this.applyEnvironment(state);
    this.buildGuides();
    this.rebuildHighlight(state);
    this.needsRender = true;
  }

  private loadedEnvironment: LoadedEnvironment | null = null;
  /** the stored picture `loadedEnvironment` was made from */
  private environmentData: string | undefined;

  /** the model's environment as light, reflections and sky; a new picture is read in the background and builds the view again */
  private applyEnvironment(state: ViewState) {
    const { environment, settings } = this.model;
    if (environment?.data !== this.environmentData) {
      const wanted = (this.environmentData = environment?.data);
      this.loadedEnvironment?.dispose();
      this.loadedEnvironment = null;
      if (environment) {
        loadEnvironment(this.renderer, environment)
          .then((loaded) => {
            if (wanted !== this.environmentData) {
              loaded.dispose();
              return;
            }
            this.loadedEnvironment = loaded;
            this.rebuild(state);
          })
          .catch((error) => console.error('Environment:', error));
      }
    }
    const loaded = this.loadedEnvironment;
    this.scene.environment = loaded?.lighting.texture ?? (this.look.studio ? this.studio() : null);
    this.lightEnvironment();
    this.scene.background = loaded && settings.environmentBackground ? loaded.background : null;
    this.scene.backgroundIntensity = settings.environmentIntensity;
    // the pictures have Y up, the model Z
    this.scene.environmentRotation.set(Math.PI / 2, 0, 0);
    this.scene.backgroundRotation.set(Math.PI / 2, 0, 0);
  }

  /** how bright the environment is – the studio's light dims with the day, a picture's is set with the model */
  private lightEnvironment() {
    const daylight = this.pluginLighting.daylight() * (0.25 + 0.75 * (this.pluginLighting.sun?.daylight ?? 1));
    this.scene.environmentIntensity = this.loadedEnvironment
      ? this.model.settings.environmentIntensity
      : STUDIO_LIGHT * daylight * (theme.night ? 0.3 : 1);
  }

  /**
   * the sun (from the model's shadow settings or a plugin's sun), the room light and the shadows – done while the
   * view is built and again when a plugin moves its sun, which needs no new build
   */
  applyLighting() {
    const model = this.model;
    const style = model.settings.style;
    // a plugin's sun (an animation's sunset) – else the model's
    const pluginSun = this.pluginLighting.sun;
    const { latitude, north } = model.settings;
    const { direction: sunDir, strength } = pluginSun
      ? pluginSunState(model.settings, pluginSun)
      : { direction: sunDirection(model.settings.shadowHour, model.settings.shadowMonth, latitude, north), strength: 1 };
    const box = model.bounds();
    const center = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
    // the finer shadows keep closely to the model – a person gets the whole map, not a spot in it
    const fine = this.look.studio;
    const reach = box.isEmpty() ? 0 : box.getBoundingSphere(new THREE.Sphere()).radius;
    const radius = fine ? Math.max(0.5, reach * 1.05) : Math.max(10, reach * 1.5);
    this.sun.position.copy(center).addScaledVector(sunDir, radius * 2);
    this.sun.target.position.copy(center);
    const camera = this.sun.shadow.camera as THREE.OrthographicCamera;
    camera.left = -radius;
    camera.right = radius;
    camera.top = radius;
    camera.bottom = -radius;
    camera.near = 0.1;
    camera.far = radius * (fine ? 12 : 5);
    camera.updateProjectionMatrix();
    this.sunRange.value = camera.far - camera.near;
    // enough also for a coarse round shape not to show its triangles where the light passes it by
    this.sun.shadow.normalBias = fine ? Math.min(0.02, radius * 0.012) : 0.02;
    this.sun.shadow.bias = fine ? -0.0001 : -0.0005;
    // the model's sun shadows – or the shadows of lights a plugin brought
    this.renderer.shadowMap.enabled = model.settings.shadows || this.pluginLighting.casts();
    this.sun.castShadow = model.settings.shadows;
    this.shadowGround.visible = model.settings.shadows && style.ground;
    // three.js divides Lambert irradiance by π – these values give SketchUp-like light/dark (≈ 80/45)
    if (model.settings.shadows) {
      this.ambient.intensity = 1.45;
      this.sun.intensity = SUNLIGHT;
    } else {
      this.ambient.intensity = 1.85;
      this.sun.intensity = 1.55;
    }
    // the studio brings most of the light that comes from all around
    if (this.look.studio && !this.loadedEnvironment) {
      this.ambient.intensity *= 0.1;
    }
    if (theme.night) {
      this.ambient.intensity *= 0.4;
      this.sun.intensity *= 0.55;
      this.sun.color.copy(MOON);
      this.ambient.color.copy(MOON);
    } else {
      this.sun.color.set(0xffffff);
      this.ambient.color.set(0xffffff);
    }
    // a plugin's atmosphere: less daylight (night, a dark house) and fog
    const daylight = this.pluginLighting.daylight();
    this.ambient.intensity *= daylight * (0.25 + 0.75 * (pluginSun?.daylight ?? 1));
    this.sun.intensity *= daylight * strength;
    this.lightEnvironment();
    this.needsRender = true;
  }

  private colorOf(name: string | undefined, fallback: string): { color: THREE.Color; opacity: number } {
    // "#rrggbb" names are handled by Model.material()
    const material = this.model.material(name);
    // a material's opacity shown for now decides which mesh its faces go into (opaque or see-through)
    const shown = material ? this.displayMaterials.get(material.name)?.opacity : undefined;
    return material
      ? { color: new THREE.Color(material.color), opacity: shown ?? material.opacity }
      : { color: new THREE.Color(fallback), opacity: 1 };
  }

  private buildEntities(
    ents: Entities,
    context: PickContext,
    inheritMat: string | undefined,
    faded: boolean,
    hiddenTags: Set<string>,
    showHidden: boolean,
    faceMe = false,
  ): THREE.Group {
    const style = this.model.settings.style;
    const group = new THREE.Group();
    group.matrixAutoUpdate = false;
    group.matrix.copy(context.world);
    group.updateMatrixWorld(true);
    // copies of a component with the same look share geometry and materials
    const partsKey = `${faded ? 1 : 0}|${inheritMat ?? ''}`;
    const partsOfEntities = this.sharedParts.get(ents) ?? this.sharedParts.set(ents, new Map()).get(ents)!;
    let parts = partsOfEntities.get(partsKey);
    if (!parts) {
      parts = this.buildParts(ents, inheritMat, faded, hiddenTags, showHidden);
      partsOfEntities.set(partsKey, parts);
    }
    for (const part of parts.faces) {
      const mesh = new THREE.Mesh(part.geometry, part.material);
      mesh.raycast = acceleratedRaycast;
      mesh.userData.ctx = context;
      mesh.userData.tri = part.triangles;
      mesh.userData.materials = part.materials;
      mesh.userData.bodyMaterial = parts.material;
      // what display looks start from
      mesh.userData.faded = faded;
      mesh.userData.shared = true;
      mesh.userData.setup = part.setup;
      mesh.userData.base = part.base;
      mesh.castShadow = part.castShadow;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      this.pickMeshes.push(mesh);
      mesh.visible = style.faceStyle !== 'wireframe';
    }
    // ---- edges drawn sharp between faces at an angle, as the model's profiles
    if (style.profiles && !this.displayNoEdges && style.faceStyle !== 'wireframe') {
      for (const edge of ents.edges.values()) {
        if ((edge.hidden && !showHidden) || (edge.tag && hiddenTags.has(edge.tag)) || (edge.soft && !showHidden)) {
          continue;
        }
        const faces = ents.facesOfEdge(edge.id).filter((face) => !((face.hidden && !showHidden) || (face.tag && hiddenTags.has(face.tag))));
        if (faces.length) {
          this.profiles.push({
            start: ents.positionOf(edge.start).clone().applyMatrix4(context.world),
            end: ents.positionOf(edge.end).clone().applyMatrix4(context.world),
            normals: faces.slice(0, 2).map((face) => ents.faceNormal(face).transformDirection(context.world)),
            faded,
          });
        }
      }
    }
    if (meshView.on && !faceMe) {
      this.buildMeshView(ents, group, faded, showHidden, hiddenTags);
    }
    if (parts.lines) {
      const lines = new LineSegments2(parts.lines.geometry, parts.lines.material);
      lines.matrixAutoUpdate = false;
      group.add(lines);
      // back edges (K): the same edges once more, dashed, only where something lies in front of them
      if (style.backEdges && !style.xray && style.faceStyle !== 'wireframe' && !faded) {
        const back = new LineSegments2(parts.lines.geometry, this.backEdgeMaterial());
        back.computeLineDistances();
        back.matrixAutoUpdate = false;
        group.add(back);
      }
    }
    this.content.add(group);
    return group;
  }

  /** one dashed material for all back edges of a build – drawn only behind faces (GreaterDepth), never hiding anything */
  private backEdgeMat: LineMaterial | null = null;
  private backEdgeMaterial() {
    if (!this.backEdgeMat) {
      const style = this.model.settings.style;
      const color = new THREE.Color(theme.night ? nightEdge(style.edgeColor) : style.edgeColor).getHex();
      this.backEdgeMat = this.lineMat(color, 1, {
        dashed: true,
        dashSize: 0.06,
        gapSize: 0.05,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        depthFunc: THREE.GreaterDepth,
      } as Partial<LineMaterial>);
      this.backEdgeMat.userData.owned = true;
    }
    return this.backEdgeMat;
  }

  /** A material for faces. */
  private faceMaterial(setup: FaceMaterialSetup, side: THREE.Side) {
    const style = this.model.settings.style;
    const unlit = style.faceStyle === 'hiddenline';
    let material: THREE.Material;
    // lit materials with shadows – and while plugins bring lights or an atmosphere, so they fall on the faces
    if (unlit || this.model.settings.shadows || this.pluginLighting.active() || setup.pbr || this.loadedEnvironment || this.look.studio) {
      // the environment only lights physically based materials
      const physical = !unlit && (setup.pbr || this.loadedEnvironment || this.look.studio);
      const wet = physical ? (setup.pbr?.wet ?? 0) : 0;
      // a wet layer needs the costlier physical material – only where it is wanted
      const Mat: any = unlit
        ? THREE.MeshBasicMaterial
        : wet > 0
          ? THREE.MeshPhysicalMaterial
          : physical
            ? THREE.MeshStandardMaterial
            : THREE.MeshLambertMaterial;
      const maps = setup.pbr?.maps;
      const physicalParameters = physical
        ? {
            ...(wet > 0 ? { clearcoat: Math.min(1, wet), clearcoatRoughness: 0.03 } : {}),
            roughness: setup.pbr?.roughness ?? (maps?.roughness ? 1 : setup.skin ? 0.5 : 0.8),
            metalness: setup.pbr?.metalness ?? (maps?.metalness ? 1 : 0),
            ...(maps?.normal ? { normalMap: mapTexture(setup.pbr, 'normal') } : {}),
            ...(maps?.roughness ? { roughnessMap: mapTexture(setup.pbr, 'roughness') } : {}),
            ...(maps?.metalness ? { metalnessMap: mapTexture(setup.pbr, 'metalness') } : {}),
            ...(maps?.ao ? { aoMap: mapTexture(setup.pbr, 'ao') } : {}),
            ...glowLook(setup.pbr, setup.map),
          }
        : {};
      material = new Mat({
        vertexColors: !setup.map || !!setup.tinted,
        map: setup.map ?? null,
        // a picture's see-through parts are cut out, as in the plain shading
        ...(setup.map ? { alphaTest: 0.5 } : {}),
        polygonOffset: true,
        polygonOffsetFactor: FACE_OFFSET_FACTOR,
        polygonOffsetUnits: FACE_OFFSET_UNITS,
        transparent: setup.transparent,
        opacity: setup.opacity,
        depthWrite: !setup.transparent,
        clippingPlanes: this.clipPlanes,
        side,
        // a drawing on white paper stays white
        toneMapped: !unlit,
        ...physicalParameters,
      });
      if (setup.surface) {
        applySurface(material as any, setup.surface);
      } else if (setup.skin && physical) {
        applySkin(material as THREE.MeshStandardMaterial, setup.skin, this.sunRange);
      } else if (setup.pbr?.hair && setup.map && this.look.studio) {
        applyHair(material as THREE.MeshStandardMaterial);
      }
    } else {
      material = makeShadeMaterial({
        side,
        transparent: setup.transparent,
        opacity: setup.opacity,
        depthWrite: !setup.transparent,
        clippingPlanes: this.clipPlanes,
        map: setup.map,
        tinted: setup.tinted,
        surface: setup.surface,
      });
    }
    material.userData.owned = true;
    return material;
  }

  /** The geometry and materials of one level of the model – for every instance that looks the same. */
  private buildParts(
    ents: Entities,
    inheritMat: string | undefined,
    faded: boolean,
    hiddenTags: Set<string>,
    showHidden: boolean,
  ): EntityParts {
    const style = this.model.settings.style;
    const parts: EntityParts = { faces: [], lines: null, material: mostUsedMaterial(ents, inheritMat) };
    const fadeCol = (color: THREE.Color) => (faded ? color.clone().lerp(new THREE.Color(1, 1, 1), 0.6) : color);

    // ---- faces
    type Bucket = {
      positions: number[];
      normals: number[];
      uvs: number[];
      /** the second set, where the material has pictures that lie by it */
      uvs2: number[];
      frontColors: number[];
      backColors: number[];
      triangles: number[];
      opacities: number[];
      /** the model vertex of each corner – what skinning moves */
      vertices: number[];
      /** each triangle's material on its front and its back (for materials shown in another colour) */
      frontMaterials: (string | undefined)[];
      backMaterials: (string | undefined)[];
      map?: THREE.Texture;
      tinted?: boolean;
      surface?: SurfaceSetup;
      pbr?: MaterialDef;
      skin?: SkinLook;
    };
    const bucket = (): Bucket => ({
      positions: [],
      normals: [],
      uvs: [],
      uvs2: [],
      frontColors: [],
      backColors: [],
      triangles: [],
      opacities: [],
      vertices: [],
      frontMaterials: [],
      backMaterials: [],
    });
    const opaque = bucket(),
      trans = bucket();
    const textured = new Map<string, Bucket>();
    const mono = style.faceStyle === 'monochrome' || style.faceStyle === 'hiddenline';
    // a pattern made for walls is one colour on a small part: without a size of its own, it fits what it is on
    const halfSize = this.partsSphere(ents)?.radius ?? Infinity;
    const faceLooks = smoothKnown();
    const fittedMaterials = new Map<MaterialDef, MaterialDef>();
    const fitted = (material: MaterialDef) => {
      let result = fittedMaterials.get(material);
      if (!result) {
        const shader = materialShader(material);
        const usual = shader ? shaderSize(material, shader) : defaultTextureSize(material);
        result = material.textureSize === undefined && halfSize < usual ? { ...material, textureSize: halfSize } : material;
        fittedMaterials.set(material, result);
      }
      return result;
    };
    for (const face of ents.faces.values()) {
      if ((face.hidden && !showHidden) || (face.tag && hiddenTags.has(face.tag))) {
        continue;
      }
      const tri = ents.displayTriangles(face);
      if (!tri.length) {
        continue;
      }
      const pts = [...face.outer, ...face.holes.flat()].map((vertex) => ents.positionOf(vertex));
      const normal = ents.faceNormal(face);
      const corners = [...face.outer, ...face.holes.flat()];
      const cornerNormals = ents.faceEdges(face).some((edge) => edge.soft)
        ? corners.map((vertex) => ents.smoothNormal(face, vertex, SMOOTH_MIN_COS, faceLooks))
        : null;
      const frontLook = mono
        ? { color: new THREE.Color(style.frontColor), opacity: 1 }
        : this.colorOf(face.material ?? inheritMat, style.frontColor);
      const backLook = mono
        ? { color: new THREE.Color(style.backColor), opacity: 1 }
        : face.backMaterial
          ? this.colorOf(face.backMaterial, style.backColor)
          : face.material || inheritMat
            ? frontLook
            : { color: new THREE.Color(style.backColor), opacity: 1 };
      // textured materials get their own mesh with planar UVs (texture size in meters, like SketchUp)
      const mdef = !mono && !faded && style.faceStyle === 'textured' ? this.model.material(face.material ?? inheritMat) : undefined;
      let target = frontLook.opacity < 1 ? trans : opaque;
      let texU: THREE.Vector3 | null = null,
        texV: THREE.Vector3 | null = null,
        tile: TextureTile | undefined;
      const shader = materialShader(mdef);
      const pictureColors = mdef?.image ? pictureTint(face) : undefined;
      const variant = (frontLook.opacity < 1 ? ':t' : '') + (pictureColors ? ':c' : '');
      if (mdef && shader) {
        // shader materials: their own mesh too, the shader draws the pattern from the positions
        const key = 'shader:' + mdef.name + (frontLook.opacity < 1 ? ':t' : '');
        let shaderBucket = textured.get(key);
        if (!shaderBucket) {
          shaderBucket = bucket();
          shaderBucket.surface = surfaceSetup(shader, fitted(mdef));
          // its own roughness and a glow need a physically based material; the material's pictures need texture coordinates, which shaders have none of
          if (shaderHasRoughness(shader) || mdef.glow) {
            shaderBucket.pbr = { ...mdef, maps: undefined };
          }
          textured.set(key, shaderBucket);
        }
        target = shaderBucket;
      } else if (mdef && (isPbrMaterial(mdef) || this.skinLook(mdef) || (mdef.hair && this.look.studio))) {
        const key = 'pbr:' + mdef.name + variant;
        let pbrBucket = textured.get(key);
        const colorTile = textureTile(fitted(mdef));
        if (!pbrBucket) {
          pbrBucket = bucket();
          pbrBucket.map = colorTile?.map;
          pbrBucket.tinted = !!pictureColors;
          pbrBucket.pbr = mdef;
          pbrBucket.skin = this.skinLook(mdef);
          textured.set(key, pbrBucket);
        }
        target = pbrBucket;
        tile = colorTile ?? ({ ...mapTile(fitted(mdef)), map: undefined } as unknown as TextureTile);
        const basis = textureAxes(mdef, normal);
        texU = basis.basisU;
        texV = basis.basisV;
      } else if ((tile = textureTile(mdef && fitted(mdef)))) {
        const key = mdef!.name + variant;
        let textureBucket = textured.get(key);
        if (!textureBucket) {
          textureBucket = bucket();
          textureBucket.map = tile.map;
          textureBucket.tinted = !!pictureColors;
          textured.set(key, textureBucket);
        }
        target = textureBucket;
        const basis = textureAxes(mdef, normal);
        texU = basis.basisU;
        texV = basis.basisV;
      }
      const color = fadeCol(frontLook.color),
        backColor = fadeCol(backLook.color);
      // a gradient of its own (a file's colours per corner) – seen from behind too, unless the back is painted
      const gradient = mono ? undefined : (shownColors(face) ?? pictureColors);
      const cornerColors = gradient && corners.map((_, corner) => fadeCol(new THREE.Color().fromArray(gradient, corner * 3)));
      for (let i = 0; i < tri.length; i += 3) {
        for (let k = 0; k < 3; k++) {
          const point = pts[tri[i + k]];
          target.positions.push(point.x, point.y, point.z);
          target.vertices.push(corners[tri[i + k]]);
          const shading = cornerNormals?.[tri[i + k]] ?? normal;
          target.normals.push(shading.x, shading.y, shading.z);
          const front = cornerColors?.[tri[i + k]] ?? color;
          const back = ((pictureColors || !face.backMaterial) && cornerColors?.[tri[i + k]]) || backColor;
          target.frontColors.push(front.r, front.g, front.b);
          target.backColors.push(back.r, back.g, back.b);
          if (tile && texU && texV) {
            const corner = tri[i + k];
            // the face's own texture coordinates (from a file or a plugin), else laid on flat
            const place = face.uv ? [face.uv[corner * 2], face.uv[corner * 2 + 1]] : tileUv(tile, point, texU, texV);
            target.uvs.push(...place);
            if (target.pbr?.uv2Maps) {
              target.uvs2.push(...(face.uv2 ? [face.uv2[corner * 2], face.uv2[corner * 2 + 1]] : place));
            }
          }
        }
        target.triangles.push(face.id);
        target.opacities.push(frontLook.opacity);
        target.frontMaterials.push(mono ? undefined : (face.material ?? inheritMat));
        target.backMaterials.push(
          mono ? undefined : (face.backMaterial ?? (face.material || inheritMat ? (face.material ?? inheritMat) : undefined)),
        );
      }
    }
    const xray = style.xray || faded;
    const mkMesh = (data: Bucket, transparent: boolean, opacity: number) => {
      if (!data.positions.length) {
        return;
      }
      if (data.pbr?.hair && data.map && this.look.strands > 1) {
        moreStrands(data, this.look.strands);
      }
      const position = new THREE.Float32BufferAttribute(data.positions, 3);
      const normal = new THREE.Float32BufferAttribute(data.normals, 3);
      const uv = data.uvs.length ? new THREE.Float32BufferAttribute(data.uvs, 2) : null;
      // more hair strands have the first set only
      const uv2 = data.uvs2.length === data.uvs.length ? new THREE.Float32BufferAttribute(data.uvs2, 2) : uv;
      const setup: FaceMaterialSetup = {
        map: data.map,
        tinted: data.tinted,
        surface: data.surface,
        pbr: data.pbr,
        skin: data.skin,
        transparent: transparent || xray,
        opacity: xray ? Math.min(opacity, 0.5) : opacity,
      };
      const thick = data.skin ? new THREE.Float32BufferAttribute(thickness(data.positions, data.normals, data.vertices), 1) : null;
      const addSide = (side: THREE.Side, colors: number[], materials: (string | undefined)[]) => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', position);
        geometry.setAttribute('normal', normal);
        if (uv) {
          geometry.setAttribute('uv', uv);
          if (data.pbr?.uv2Maps) {
            geometry.setAttribute('uv1', uv2!);
          }
        }
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        if (thick) {
          // a bent skin gets positions of its own – these stay, so pores do not swim
          geometry.setAttribute('s3dRest', position);
          geometry.setAttribute('s3dThick', thick);
        }
        geometry.userData.vertices = data.vertices;
        const material = this.faceMaterial(setup, side);
        parts.faces.push({
          geometry,
          material,
          setup,
          triangles: data.triangles,
          materials,
          castShadow: !transparent,
          base: { opacity: material.opacity, transparent: material.transparent, depthWrite: material.depthWrite },
        });
      };
      addSide(THREE.FrontSide, data.frontColors, data.frontMaterials);
      addSide(THREE.BackSide, data.backColors, data.backMaterials);
    };
    mkMesh(opaque, false, 1);
    for (const textureBucket of textured.values()) {
      const opacity = textureBucket.opacities.reduce((lowest, value) => Math.min(lowest, value), 1);
      mkMesh(textureBucket, opacity < 1, opacity);
    }
    if (trans.positions.length) {
      mkMesh(
        trans,
        true,
        trans.opacities.reduce((lowest, value) => Math.min(lowest, value), 1),
      );
    }

    // ---- edges
    const linePositions: number[] = [];
    const showEdges = (style.edges && !this.displayNoEdges) || style.faceStyle === 'wireframe';
    for (const edge of ents.edges.values()) {
      if ((edge.hidden && !showHidden) || (edge.tag && hiddenTags.has(edge.tag)) || (edge.soft && !showHidden)) {
        continue;
      }
      // without edges shown, those without faces (loose lines) are still drawn
      if (
        !showEdges &&
        ents.facesOfEdge(edge.id).some((face) => !((face.hidden && !showHidden) || (face.tag && hiddenTags.has(face.tag))))
      ) {
        continue;
      }
      const start = ents.positionOf(edge.start),
        end = ents.positionOf(edge.end);
      linePositions.push(start.x, start.y, start.z, end.x, end.y, end.z);
    }
    if (linePositions.length) {
      const geometry = new LineSegmentsGeometry();
      geometry.setPositions(linePositions);
      const col = faded
        ? theme.night
          ? 0x4a5563
          : 0xb4b4b4
        : new THREE.Color(theme.night ? nightEdge(style.edgeColor) : style.edgeColor).getHex();
      const material = this.lineMat(col, 1, faded ? ({ transparent: true, opacity: 0.6 } as any) : {});
      material.userData.owned = true;
      parts.lines = { geometry, material };
    }
    return parts;
  }

  /** Polygon view overlay for one entities level (local coordinates – the group carries the world matrix). */
  private buildMeshView(ents: Entities, group: THREE.Group, faded: boolean, showHidden: boolean, hiddenTags: Set<string>) {
    const accent = theme.night ? 0x5fd4e6 : 0x0e8ca0;
    const visibleFace = (face: { hidden?: boolean; tag?: string }) =>
      !((face.hidden && !showHidden) || (face.tag && hiddenTags.has(face.tag)));
    // triangulation lines (only the inner diagonals – polygon borders are already edges)
    if (meshView.triangles) {
      const triPositions: number[] = [];
      for (const face of ents.faces.values()) {
        if (!visibleFace(face)) {
          continue;
        }
        const ids = [...face.outer, ...face.holes.flat()];
        const triangles = ents.displayTriangles(face);
        const border = new Set<string>();
        // the border runs between the corners the triangles use – a point left out on a straight side is passed over
        const used = new Set(triangles.map((index) => ids[index]));
        const loops = [face.outer, ...face.holes].map((loop) => loop.filter((vertex) => used.has(vertex)));
        for (const loop of loops) {
          for (let i = 0; i < loop.length; i++) {
            const vertexA = loop[i],
              vertexB = loop[(i + 1) % loop.length];
            border.add(vertexA < vertexB ? `${vertexA}_${vertexB}` : `${vertexB}_${vertexA}`);
          }
        }
        const seen = new Set<string>();
        for (let i = 0; i < triangles.length; i += 3) {
          for (let k = 0; k < 3; k++) {
            const vertexA = ids[triangles[i + k]],
              vertexB = ids[triangles[i + ((k + 1) % 3)]];
            const key = vertexA < vertexB ? `${vertexA}_${vertexB}` : `${vertexB}_${vertexA}`;
            if (border.has(key) || seen.has(key)) {
              continue;
            }
            seen.add(key);
            const start = ents.positionOf(vertexA),
              end = ents.positionOf(vertexB);
            triPositions.push(start.x, start.y, start.z, end.x, end.y, end.z);
          }
        }
      }
      if (triPositions.length) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(triPositions, 3));
        const material = new THREE.LineBasicMaterial({ color: accent, transparent: true, opacity: faded ? 0.15 : 0.45, depthTest: true });
        material.userData.owned = true;
        const lines = new THREE.LineSegments(geometry, material);
        lines.matrixAutoUpdate = false;
        lines.renderOrder = 3;
        group.add(lines);
      }
    }
    // softened edges (normally invisible) as dashed lines
    if (meshView.soft) {
      const softPositions: number[] = [];
      for (const edge of ents.edges.values()) {
        if (edge.soft) {
          const start = ents.positionOf(edge.start),
            end = ents.positionOf(edge.end);
          softPositions.push(start.x, start.y, start.z, end.x, end.y, end.z);
        }
      }
      if (softPositions.length) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(softPositions, 3));
        const material = new THREE.LineBasicMaterial({
          color: theme.night ? 0xc3cedb : 0x3a4148,
          transparent: true,
          opacity: faded ? 0.2 : 0.75,
        });
        material.userData.owned = true;
        const lines = new THREE.LineSegments(geometry, material);
        lines.matrixAutoUpdate = false;
        lines.renderOrder = 3;
        group.add(lines);
      }
    }
    // corner points
    if (meshView.points && ents.vertices.size) {
      const pointPositions: number[] = [];
      for (const vertex of ents.vertices.values()) {
        pointPositions.push(vertex.position.x, vertex.position.y, vertex.position.z);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(pointPositions, 3));
      const material = new THREE.PointsMaterial({
        color: accent,
        size: 5,
        sizeAttenuation: false,
        transparent: faded,
        opacity: faded ? 0.3 : 1,
      });
      material.userData.owned = true;
      const pts = new THREE.Points(geometry, material);
      pts.matrixAutoUpdate = false;
      pts.renderOrder = 4;
      group.add(pts);
    }
  }

  faceMe: { group: THREE.Group; world: THREE.Matrix4 }[] = [];
  /** Turn face-me components so their front (−Y) looks at the camera, rotating about their own Z axis. */
  /** leaves the edges of faces out of the view, or brings them back; true when that changes what has to be built */
  edgesForDisplay(shown: boolean) {
    const changed = this.displayNoEdges === shown;
    this.displayNoEdges = !shown;
    return changed;
  }

  /**
   * Shows an instance at another place for now (its matrix in its parent, null: back to its own) – the model is not
   * changed and the view is not built again; the place stays shown until it is taken back.
   */
  placeForDisplay(instance: Instance, matrix: THREE.Matrix4 | null) {
    if (matrix) {
      this.displayPlaces.set(instance, matrix.clone());
    } else {
      this.displayPlaces.delete(instance);
    }
    if (this.heldPlaces) {
      this.heldPlaces.add(instance);
    } else {
      this.applyDisplayPlaces(new Set([instance]));
    }
    this.displayRevision++;
    this.skinsStale = this.displaySkins.size > 0;
    this.needsRender = true;
  }

  private heldPlaces: Set<Instance> | null = null;
  /** for work that places groups many times before the view is drawn: they are put there once, at its end */
  placeAtOnce<T>(work: () => T) {
    const held = (this.heldPlaces = new Set());
    try {
      return work();
    } finally {
      this.heldPlaces = null;
      this.applyDisplayPlaces(held);
    }
  }

  /** bends an instance's points with bones for now (null: back to its own shape) – see DisplaySkin */
  skinForDisplay(instance: Instance, skin: DisplaySkin | null) {
    if (skin) {
      this.displaySkins.set(instance, skin);
    } else {
      this.displaySkins.delete(instance);
      // its meshes go back to the shared shape at the next build
      this.invalidateSkin(instance);
    }
    this.skinsStale = true;
    this.displayRevision++;
    this.needsRender = true;
  }

  private invalidateSkin(instance: Instance) {
    for (const built of this.builtGroups) {
      if (built.path[built.path.length - 1] !== instance) {
        continue;
      }
      for (const child of built.group.children) {
        const mesh = child as THREE.Mesh;
        const shared = mesh.userData.restGeometry as THREE.BufferGeometry | undefined;
        if (shared) {
          mesh.geometry.dispose();
          mesh.geometry = shared;
          delete mesh.userData.restGeometry;
        }
        if (child instanceof LineSegments2) {
          child.visible = true;
        }
      }
    }
  }

  /** the path of groups to every instance in the model (outermost first, itself last) – one walk */
  instancePaths() {
    const paths = new Map<Instance, Instance[]>();
    const walk = (entities: Entities, path: Instance[]) => {
      for (const child of entities.instances.values()) {
        const own = [...path, child];
        paths.set(child, own);
        walk(child.definition.entities, own);
      }
    };
    walk(this.model.root, []);
    return paths;
  }

  /** per skin: its weighted vertices packed – a dense number per vertex id, and the bones and weights as flat lists */
  private packedSkins = new WeakMap<
    DisplaySkin,
    {
      index: Map<number, number>;
      starts: Int32Array;
      bones: Int32Array;
      weights: Float32Array;
      shapes: { vertices: Int32Array; offsets: Float32Array; amount: (moved: THREE.Matrix4[]) => number }[];
    }
  >();
  private packSkin(skin: DisplaySkin) {
    let packed = this.packedSkins.get(skin);
    if (!packed) {
      const index = new Map<number, number>();
      const starts: number[] = [];
      const bones: number[] = [];
      const weights: number[] = [];
      const vertices = new Set([...skin.weights.keys(), ...(skin.shapes ?? []).flatMap(({ offsets }) => [...offsets.keys()])]);
      for (const vertex of vertices) {
        const list = skin.weights.get(vertex) ?? [];
        starts.push(bones.length);
        index.set(vertex, index.size);
        for (const [bone, weight] of list) {
          bones.push(bone);
          weights.push(weight);
        }
      }
      starts.push(bones.length);
      const shapes = (skin.shapes ?? []).map(({ offsets, amount }) => {
        return {
          vertices: Int32Array.from(offsets.keys(), (vertex) => index.get(vertex)!),
          offsets: Float32Array.from([...offsets.values()].flat()),
          amount,
        };
      });
      packed = { index, starts: Int32Array.from(starts), bones: Int32Array.from(bones), weights: Float32Array.from(weights), shapes };
      this.packedSkins.set(skin, packed);
    }
    return packed;
  }

  /** how each bone is shown against its rest, in the own coordinates of the instance they bend; null: it is not in the model */
  bonesMoved(instance: Instance, bones: Instance[], paths: Map<Instance, Instance[]>) {
    const skinPath = paths.get(instance);
    if (!skinPath) {
      return null;
    }
    const restWorld = (path: Instance[]) => path.reduce((matrix, step) => matrix.multiply(step.matrix), new THREE.Matrix4());
    const shownWorld = (path: Instance[]) => path.reduce((matrix, step) => matrix.multiply(this.shownMatrix(step)), new THREE.Matrix4());
    const toOwn = shownWorld(skinPath).invert();
    const fromOwn = restWorld(skinPath);
    return bones.map((bone) => {
      const path = paths.get(bone);
      return path ? toOwn.clone().multiply(shownWorld(path)).multiply(restWorld(path).invert()).multiply(fromOwn) : new THREE.Matrix4();
    });
  }

  /**
   * every skin bent to where its bones are shown: per bone shown × rest⁻¹ in the skin's own coordinates, mixed per
   * vertex once by its weights, then applied to the corners of its meshes
   */
  private applySkins() {
    this.skinsStale = false;
    const paths = this.instancePaths();
    for (const [instance, skin] of this.displaySkins) {
      const moved = this.bonesMoved(instance, skin.bones, paths);
      if (!moved) {
        continue;
      }
      const bends = moved.map((matrix) => matrix.elements);
      // each vertex's matrix: its bones' mixed by weight (the 12 numbers of a 3 × 4 matrix)
      const packed = this.packSkin(skin);
      const mixed = new Float32Array(packed.index.size * 12);
      const ROWS = [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14];
      for (let vertex = 0; vertex < packed.index.size; vertex++) {
        // moved by shapes alone
        if (packed.starts[vertex] === packed.starts[vertex + 1]) {
          mixed[vertex * 12] = mixed[vertex * 12 + 4] = mixed[vertex * 12 + 8] = 1;
        }
        for (let at = packed.starts[vertex]; at < packed.starts[vertex + 1]; at++) {
          const bend = bends[packed.bones[at]] ?? bends[0];
          const weight = packed.weights[at];
          for (let k = 0; k < 12; k++) {
            mixed[vertex * 12 + k] += bend[ROWS[k]] * weight;
          }
        }
      }
      // how far the shapes move each vertex at rest, before it is bent
      const lift = new Float32Array(packed.index.size * 3);
      let lifted = false;
      for (const shape of packed.shapes) {
        const amount = shape.amount(moved);
        if (!amount) {
          continue;
        }
        lifted = true;
        shape.vertices.forEach((vertex, k) => {
          for (let axis = 0; axis < 3; axis++) {
            lift[vertex * 3 + axis] += shape.offsets[k * 3 + axis] * amount;
          }
        });
      }
      for (const built of this.builtGroups) {
        if (built.path[built.path.length - 1] !== instance) {
          continue;
        }
        const turned = lifted ? this.liftedNormals(built.group, packed.index, lift) : undefined;
        // front and back share their points: bend each set once
        const done = new Map<THREE.BufferAttribute, { position: THREE.BufferAttribute; normal: THREE.BufferAttribute }>();
        for (const child of built.group.children) {
          if (child instanceof LineSegments2) {
            // shortcut: edges are not bent, so they are hidden on a skin; bend them too if skins with hard edges matter
            child.visible = false;
            continue;
          }
          const mesh = child as THREE.Mesh;
          const vertices = mesh.geometry?.userData.vertices as number[] | undefined;
          if (!vertices) {
            continue;
          }
          const rest = (mesh.userData.restGeometry as THREE.BufferGeometry | undefined) ?? mesh.geometry;
          const restPosition = rest.getAttribute('position') as THREE.BufferAttribute;
          const restNormal = rest.getAttribute('normal') as THREE.BufferAttribute;
          let bent = done.get(restPosition);
          if (!bent) {
            const position = (
              mesh.userData.restGeometry ? mesh.geometry.getAttribute('position') : restPosition.clone()
            ) as THREE.BufferAttribute;
            const normal = (
              mesh.userData.restGeometry ? mesh.geometry.getAttribute('normal') : restNormal.clone()
            ) as THREE.BufferAttribute;
            const from = restPosition.array,
              fromNormal = turned?.get(restPosition) ?? restNormal.array,
              to = position.array as Float32Array,
              toNormal = normal.array as Float32Array;
            const dense = this.denseCorners(vertices, packed.index);
            for (let corner = 0; corner < dense.length; corner++) {
              const vertex = dense[corner];
              if (vertex < 0) {
                continue;
              }
              const m = vertex * 12;
              const c = corner * 3;
              const x = from[c] + lift[vertex * 3],
                y = from[c + 1] + lift[vertex * 3 + 1],
                z = from[c + 2] + lift[vertex * 3 + 2];
              to[corner * 3] = mixed[m] * x + mixed[m + 3] * y + mixed[m + 6] * z + mixed[m + 9];
              to[corner * 3 + 1] = mixed[m + 1] * x + mixed[m + 4] * y + mixed[m + 7] * z + mixed[m + 10];
              to[corner * 3 + 2] = mixed[m + 2] * x + mixed[m + 5] * y + mixed[m + 8] * z + mixed[m + 11];
              const nx = fromNormal[c],
                ny = fromNormal[c + 1],
                nz = fromNormal[c + 2];
              const ux = mixed[m] * nx + mixed[m + 3] * ny + mixed[m + 6] * nz;
              const uy = mixed[m + 1] * nx + mixed[m + 4] * ny + mixed[m + 7] * nz;
              const uz = mixed[m + 2] * nx + mixed[m + 5] * ny + mixed[m + 8] * nz;
              const size = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
              toNormal[corner * 3] = ux / size;
              toNormal[corner * 3 + 1] = uy / size;
              toNormal[corner * 3 + 2] = uz / size;
            }
            position.needsUpdate = true;
            normal.needsUpdate = true;
            bent = { position, normal };
            done.set(restPosition, bent);
          }
          if (!mesh.userData.restGeometry) {
            // its own geometry: copies of a component without the skin keep the shared one
            const own = mesh.geometry.clone();
            own.setAttribute('position', bent.position);
            own.setAttribute('normal', bent.normal);
            own.userData = { ...mesh.geometry.userData, skinned: true };
            mesh.userData.restGeometry = mesh.geometry;
            mesh.geometry = own;
          }
          // a bent skin reaches beyond its rest bounds – it is not culled instead of measured every frame
          mesh.frustumCulled = false;
        }
      }
    }
    this.highlightStale = true;
  }

  /** by the first points of a level: its meshes made ready for `shapedNormals` */
  private normalTurners = new WeakMap<THREE.BufferAttribute, ReturnType<typeof shapedNormals>>();
  /** the normals at rest of a level whose vertices are lifted by shapes, by the points of its meshes */
  private liftedNormals(group: THREE.Group, index: Map<number, number>, lift: Float32Array) {
    const parts = new Map<THREE.BufferAttribute, { normals: ArrayLike<number>; vertices: number[] }>();
    for (const child of group.children) {
      const { geometry, userData } = child as THREE.Mesh;
      if (geometry?.userData.vertices) {
        const rest = (userData.restGeometry as THREE.BufferGeometry | undefined) ?? geometry;
        parts.set(rest.getAttribute('position') as THREE.BufferAttribute, {
          normals: rest.getAttribute('normal').array,
          vertices: geometry.userData.vertices,
        });
      }
    }
    const [first] = parts.keys();
    if (!first) {
      return undefined;
    }
    let turn = this.normalTurners.get(first);
    if (!turn) {
      turn = shapedNormals([...parts].map(([position, { normals }]) => ({ positions: position.array, normals })));
      this.normalTurners.set(first, turn);
    }
    const points = [...parts].map(([position, { vertices }]) => {
      const dense = this.denseCorners(vertices, index);
      const lifted = new Float32Array(position.array);
      for (let corner = 0; corner < dense.length; corner++) {
        const vertex = dense[corner];
        if (vertex >= 0) {
          lifted[corner * 3] += lift[vertex * 3];
          lifted[corner * 3 + 1] += lift[vertex * 3 + 1];
          lifted[corner * 3 + 2] += lift[vertex * 3 + 2];
        }
      }
      return lifted;
    });
    const normals = turn(points);
    return new Map([...parts.keys()].map((position, k) => [position, normals[k]]));
  }

  /** each corner's dense vertex number in a packed skin (−1: not weighted) – worked out once per mesh and skin */
  private cornerIndex = new WeakMap<number[], { of: Map<number, number>; dense: Int32Array }>();
  private denseCorners(vertices: number[], index: Map<number, number>) {
    let cached = this.cornerIndex.get(vertices);
    if (!cached || cached.of !== index) {
      cached = { of: index, dense: Int32Array.from(vertices, (vertex) => index.get(vertex) ?? -1) };
      this.cornerIndex.set(vertices, cached);
    }
    return cached.dense;
  }
  /** bumped when a display place changes – the profile edges follow then */
  private displayRevision = 0;

  /**
   * Shows an instance (and everything in it) in another colour, see-through or hidden for now – null gives it its
   * own look back. Applied to the built meshes, so the view is not built again.
   */
  /** the look an instance is shown with for now (`lookForDisplay`), or null */
  shownLook(instance: Instance): DisplayLook | null {
    return this.displayLooks.get(instance) ?? null;
  }
  lookForDisplay(instance: Instance, look: DisplayLook | null) {
    if (look) {
      this.displayLooks.set(instance, { ...look });
    } else if (!this.displayLooks.delete(instance)) {
      return;
    }
    this.applyDisplayLooks();
    this.highlightStale = true;
    this.needsRender = true;
  }

  /** the look a material is shown with for now (`materialForDisplay`), or null */
  shownMaterial(name: string): DisplayMaterialLook | null {
    return this.displayMaterials.get(name) ?? null;
  }

  /**
   * Shows a material in another colour or opacity for now, wherever it is used – null gives it its own back. Returns
   * true when the view has to be built again (its opacity changed: faces may go into another mesh); a colour alone
   * is put onto the built meshes.
   */
  materialForDisplay(name: string, look: DisplayMaterialLook | null): boolean {
    const before = this.displayMaterials.get(name);
    if (look) {
      this.displayMaterials.set(name, { ...look });
    } else if (!this.displayMaterials.delete(name)) {
      return false;
    }
    if (before?.opacity !== look?.opacity) {
      return true;
    }
    this.applyDisplayLooks();
    this.needsRender = true;
    return false;
  }

  /** the looks shown for now on the built meshes: colours, opacity and hidden groups – from what the build made */
  private applyDisplayLooks() {
    const materialColors = new Map<string, THREE.Color>();
    for (const [name, look] of this.displayMaterials) {
      if (look.color) {
        materialColors.set(name, new THREE.Color(look.color));
      }
    }
    const white = new THREE.Color(1, 1, 1);
    for (const built of this.builtGroups) {
      // a hole shows see-through grey unless a plugin shows it otherwise
      const looks = built.path
        .map((instance) => this.displayLooks.get(instance) ?? (instance.hole ? HOLE_LOOK : undefined))
        .filter((look) => !!look);
      if (!looks.length && !materialColors.size && !built.group.userData.looked) {
        continue;
      }
      built.group.userData.looked = looks.length > 0 || materialColors.size > 0;
      built.group.visible = !looks.some((look) => look.hidden);
      // the innermost colour wins, opacities multiply
      const tintColor = [...looks].reverse().find((look) => look.color)?.color;
      const tint = tintColor ? new THREE.Color(tintColor) : null;
      const opacity = Math.min(
        1,
        Math.max(
          0,
          looks.reduce((product, look) => product * (look.opacity ?? 1), 1),
        ),
      );
      for (const child of built.group.children) {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh || !mesh.userData.tri) {
          continue;
        }
        this.ownFaceMesh(mesh);
        const faded = (color: THREE.Color) => (mesh.userData.faded ? color.clone().lerp(white, 0.6) : color);
        const attribute = mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
        const colors = attribute.array as Float32Array;
        colors.set(mesh.userData.baseColors);
        // a picture keeps its look, tinted or not
        const { tinted } = mesh.userData.setup as FaceMaterialSetup;
        if (tint && !tinted) {
          const shown = faded(tint);
          for (let index = 0; index < colors.length; index += 3) {
            colors[index] = shown.r;
            colors[index + 1] = shown.g;
            colors[index + 2] = shown.b;
          }
        } else if (materialColors.size && !tinted) {
          (mesh.userData.materials as (string | undefined)[]).forEach((name, triangle) => {
            const color = name !== undefined ? materialColors.get(name) : undefined;
            if (color) {
              const shown = faded(color);
              for (let corner = 0; corner < 3; corner++) {
                colors.set([shown.r, shown.g, shown.b], (triangle * 3 + corner) * 3);
              }
            }
          });
        }
        attribute.needsUpdate = true;
        const material = mesh.material as THREE.Material;
        const base = mesh.userData.base as { opacity: number; transparent: boolean; depthWrite: boolean };
        const transparent = base.transparent || opacity < 1;
        if (material.transparent !== transparent) {
          material.needsUpdate = true;
        }
        material.transparent = transparent;
        material.opacity = base.opacity * opacity;
        material.depthWrite = opacity < 1 ? false : base.depthWrite;
        if ('uniforms' in material && (material as THREE.ShaderMaterial).uniforms.opacity) {
          (material as THREE.ShaderMaterial).uniforms.opacity.value = material.opacity;
        }
      }
    }
  }

  /** a group the section does not cut: its faces and lines get their own materials without planes */
  private showUncut(built: Viewer['builtGroups'][number]) {
    this.uncut.add(built.context);
    for (const child of built.group.children) {
      const object = child as THREE.Mesh;
      if (object.userData.tri) {
        this.ownFaceMesh(object);
        (object.material as THREE.Material).clippingPlanes = [];
        object.userData.uncut = true;
      } else if (object.material && !Array.isArray(object.material) && object.material.clippingPlanes === this.clipPlanes) {
        const material = object.material.clone();
        material.clippingPlanes = [];
        material.userData.owned = true;
        if (material instanceof LineMaterial) {
          this.lineMats.push(material);
        }
        object.material = material;
      }
    }
  }

  /** whether a section plane cuts this point away – groups the section does not cut keep all of theirs */
  private cutAway(point: THREE.Vector3, context?: PickContext) {
    return !(context && this.uncut.has(context)) && this.clipPlanes.some((plane) => plane.distanceToPoint(point) < -1e-6);
  }

  /** a mesh about to look different from the other instances: its own colours and material – its shape stays shared */
  private ownFaceMesh(mesh: THREE.Mesh) {
    if (!mesh.userData.shared) {
      return;
    }
    mesh.userData.shared = false;
    const geometry = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(mesh.geometry.attributes)) {
      geometry.setAttribute(name, name === 'color' ? (attribute as THREE.BufferAttribute).clone() : attribute);
    }
    geometry.boundingSphere = mesh.geometry.boundingSphere;
    mesh.userData.baseColors = (mesh.geometry.getAttribute('color').array as Float32Array).slice();
    mesh.geometry = geometry;
    mesh.material = this.faceMaterial(mesh.userData.setup, (mesh.material as THREE.Material).side);
  }

  /** the box around a level's points as a sphere, shared by its instances */
  private partsSphere(ents: Entities) {
    if (!ents.vertices.size) {
      return null;
    }
    let sphere = this.spheres.get(ents);
    if (!sphere) {
      const box = new THREE.Box3();
      for (const vertex of ents.vertices.values()) {
        box.expandByPoint(vertex.position);
      }
      sphere = box.getBoundingSphere(new THREE.Sphere());
      this.spheres.set(ents, sphere);
    }
    return sphere;
  }

  /** Edge and vertex records of one built group, where it is shown now. */
  private groupRecords(built: Viewer['builtGroups'][number]) {
    if (built.records) {
      return built.records;
    }
    const { hiddenTags, showHidden } = this.recordFilter;
    const { shown, context } = built;
    const records: { edges: EdgeRec[]; verts: VertRec[] } = { edges: [], verts: [] };
    for (const edge of shown.edges.values()) {
      if ((edge.hidden && !showHidden) || (edge.tag && hiddenTags.has(edge.tag))) {
        continue;
      }
      const start = shown.positionOf(edge.start),
        end = shown.positionOf(edge.end);
      records.edges.push({
        start: start.clone().applyMatrix4(context.world),
        end: end.clone().applyMatrix4(context.world),
        edgeId: edge.id,
        context,
        local: [start, end],
      });
    }
    for (const vertex of shown.vertices.values()) {
      records.verts.push({
        position: vertex.position.clone().applyMatrix4(context.world),
        vertexId: vertex.id,
        context,
        local: vertex.position,
      });
    }
    built.records = records;
    return records;
  }

  /** whether a group can have anything within `tolPx` of a screen point – most of a big scene does not */
  private groupNear(built: Viewer['builtGroups'][number], x: number, y: number, tolPx: number) {
    if (!built.sphere) {
      return false;
    }
    const center = tmpPoint.copy(built.sphere.center).applyMatrix4(built.context.world);
    const radius = built.sphere.radius * built.context.world.getMaxScaleOnAxis();
    const camera = this.rig.camera as THREE.Camera;
    // the eye in or close to it: no sensible circle on the screen
    if (!this.rig.isOrtho && center.distanceTo(camera.position) < radius * 1.5) {
      return true;
    }
    const projected = this.project(center);
    if (!projected.visible) {
      return true;
    }
    const rim = this.project(tmpRim.copy(center).addScaledVector(tmpUp.setFromMatrixColumn(camera.matrixWorld, 1), radius));
    const radiusPx = Math.hypot(rim.x - projected.x, rim.y - projected.y) * 1.3; // perspective makes it a little larger
    return Math.hypot(projected.x - x, projected.y - y) <= radiusPx + tolPx;
  }

  /** the snap points of everything shown, where it is shown now; `vertexId` is the point's place in its definition */
  snapRecords() {
    const records: VertRec[] = [];
    for (const { path, context } of this.builtGroups) {
      path[path.length - 1]?.definition.snaps?.forEach((point, index) => {
        const local = new THREE.Vector3(point[0], point[1], point[2]);
        records.push({ position: local.clone().applyMatrix4(context.world), vertexId: index, context, local });
      });
    }
    return records;
  }

  /** the edge and vertex records (for picking and snapping) of the groups near a screen point */
  recordsNear(x: number, y: number, tolPx: number) {
    const edges: EdgeRec[][] = [];
    const verts: VertRec[][] = [];
    for (const built of this.builtGroups) {
      if (!built.faceMe && this.groupNear(built, x, y, tolPx)) {
        const records = this.groupRecords(built);
        edges.push(records.edges);
        verts.push(records.verts);
      }
    }
    return { edges: edges.flat(), verts: verts.flat() };
  }

  /** the edge and vertex records of everything shown, where it is shown now */
  pickRecords() {
    const edges: EdgeRec[][] = [];
    const verts: VertRec[][] = [];
    for (const built of this.builtGroups) {
      if (!built.faceMe) {
        const records = this.groupRecords(built);
        edges.push(records.edges);
        verts.push(records.verts);
      }
    }
    return { edges: edges.flat(), verts: verts.flat() };
  }

  /** an instance's matrix in its parent as the view shows it – its display place, else the model's */
  shownMatrix(instance: Instance) {
    return this.displayPlaces.get(instance) ?? instance.matrix;
  }

  /**
   * puts the groups below the instances shown elsewhere there (only those below one of `only`, when given): every instance
   * on the way down counts with the place it is shown at, so a group inside a moved group moves along and adds its own
   */
  private applyDisplayPlaces(only?: Set<Instance>) {
    for (const built of this.builtGroups) {
      if (!built.path.some((instance) => (only ?? this.displayPlaces).has(instance))) {
        continue;
      }
      const world = new THREE.Matrix4();
      for (const instance of built.path) {
        world.multiply(this.shownMatrix(instance));
      }
      built.group.matrix.copy(world);
      built.group.updateMatrixWorld(true);
      // picks in the group (faces, edges, vertices) are where it is shown
      built.context.world.copy(world);
      built.records = undefined;
    }
    this.highlightStale = true;
  }

  private updateFaceMe() {
    if (!this.faceMe.length) {
      return;
    }
    const eye = (this.rig.camera as THREE.Camera).position;
    const fwd = this.rig.forward();
    for (const figure of this.faceMe) {
      const anchor = new THREE.Vector3().setFromMatrixPosition(figure.world);
      const front = new THREE.Vector3(0, -1, 0).transformDirection(figure.world);
      front.z = 0;
      const want = this.rig.isOrtho ? fwd.clone().negate() : eye.clone().sub(anchor);
      want.z = 0;
      if (front.lengthSq() < 1e-9 || want.lengthSq() < 1e-9) {
        continue;
      }
      front.normalize();
      want.normalize();
      const ang = Math.atan2(front.x * want.y - front.y * want.x, front.dot(want));
      figure.group.matrix.copy(figure.world).multiply(new THREE.Matrix4().makeRotationZ(ang));
      figure.group.updateMatrixWorld(true);
    }
  }
  profiles: ProfileRec[] = [];
  profileKey = '';
  profileLines: LineSegments2 | null = null;
  /** Thick silhouette ("profile") edges depend on the view: recompute when the camera moved. */
  private updateProfiles() {
    const cam = this.rig.camera as THREE.PerspectiveCamera;
    const key =
      cam.matrixWorld.elements.map((value) => value.toFixed(4)).join(',') +
      this.rig.isOrtho +
      this.profiles.length +
      '/' +
      this.displayRevision;
    if (key === this.profileKey) {
      return;
    }
    this.profileKey = key;
    if (this.profileLines) {
      this.profileLines.geometry.dispose();
      this.scene.remove(this.profileLines);
      this.profileLines = null;
    }
    const style = this.model?.settings.style;
    if (!style?.profiles || this.displayNoEdges || !this.profiles.length) {
      return;
    }
    const eye = cam.position;
    const fwd = this.rig.forward();
    const pos: number[] = [];
    // edges of groups shown elsewhere (display places) move with them: by the group's matrix against the built one
    const shifts = new Map<THREE.Group, THREE.Matrix4 | null>();
    const shiftOf = (built: NonNullable<ProfileRec['built']>) => {
      if (!shifts.has(built.group)) {
        const moved = !built.group.matrix.equals(built.world);
        shifts.set(built.group, moved ? built.group.matrix.clone().multiply(built.world.clone().invert()) : null);
      }
      return shifts.get(built.group)!;
    };
    for (const profile of this.profiles) {
      // a bent skin has no profile lines – they would stay in its rest shape
      if (profile.faded || (profile.built && this.displaySkins.has(profile.built.path[profile.built.path.length - 1]))) {
        continue;
      }
      const shift = profile.built && this.displayPlaces.size ? shiftOf(profile.built) : null;
      const start = shift ? profile.start.clone().applyMatrix4(shift) : profile.start;
      const end = shift ? profile.end.clone().applyMatrix4(shift) : profile.end;
      const normals = shift ? profile.normals.map((normal) => normal.clone().transformDirection(shift)) : profile.normals;
      const mid = start.clone().add(end).multiplyScalar(0.5);
      const toEye = this.rig.isOrtho ? fwd.clone().negate() : eye.clone().sub(mid);
      const facing = normals.map((normal) => normal.dot(toEye) > 0);
      if (facing.length === 1 || facing[0] !== facing[1]) {
        pos.push(start.x, start.y, start.z, end.x, end.y, end.z);
      }
    }
    if (!pos.length) {
      return;
    }
    const lineGeometry = new LineSegmentsGeometry();
    lineGeometry.setPositions(pos);
    if (!this.profileMat) {
      this.profileMat = this.lineMat(0x000000, PROFILE_WIDTH);
    }
    // the night colour here too: profiles are rebuilt while the view turns, a black frame in between flickered
    this.profileMat.color.set(theme.night ? nightEdge(style.edgeColor) : style.edgeColor);
    this.profileMat.clippingPlanes = this.clipPlanes;
    this.profileLines = new LineSegments2(lineGeometry, this.profileMat);
    this.profileLines.renderOrder = 2;
    this.scene.add(this.profileLines);
  }
  private profileMat: LineMaterial | null = null;

  guideGroup = new THREE.Group();
  private buildGuides() {
    this.guideGroup.traverse((object) => {
      const line = object as THREE.Line;
      line.geometry?.dispose();
    });
    this.guideGroup.clear();
    if (!this.model.settings.guides) {
      return;
    }
    const mat = new THREE.LineDashedMaterial({ color: 0x555555, dashSize: 0.12, gapSize: 0.08, transparent: true, opacity: 0.85 });
    for (const guide of this.model.guides) {
      if (guide.kind !== 'line' || !guide.direction) {
        continue;
      }
      const geo = new THREE.BufferGeometry().setFromPoints([
        guide.point.clone().addScaledVector(guide.direction, -500),
        guide.point.clone().addScaledVector(guide.direction, 500),
      ]);
      const line = new THREE.Line(geo, mat);
      line.computeLineDistances();
      this.guideGroup.add(line);
    }
    if (!this.guideGroup.parent) {
      this.scene.add(this.guideGroup);
    }
  }

  /** the selection the outline was last drawn for – drawn again when a display place moves what it outlines */
  private highlightState: ViewState | null = null;
  private highlightStale = false;
  rebuildHighlight(state: ViewState) {
    this.highlight.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.geometry) {
        mesh.geometry.dispose();
      }
    });
    this.highlight.clear();
    this.lineMats = this.lineMats.filter((material) => !material.userData.hl);
    const ctxEnts = state.activePath.length ? state.activePath[state.activePath.length - 1].definition.entities : this.model.root;
    this.highlightState = state;
    this.highlightStale = false;
    // groups shown elsewhere (display places) are outlined where they are shown
    const world = new THREE.Matrix4();
    for (const instance of state.activePath) {
      world.multiply(this.shownMatrix(instance));
    }
    const pos: number[] = [];
    const linePositions: number[] = [];
    const hoverPositions: number[] = [];
    const boxes: THREE.Box3[] = [];
    const addFace = (faceId: number) => {
      const face = ctxEnts.faces.get(faceId);
      if (!face) {
        return;
      }
      const tri = ctxEnts.displayTriangles(face);
      const pts = [...face.outer, ...face.holes.flat()].map((vertex) => ctxEnts.positionOf(vertex));
      for (const i of tri) {
        const point = pts[i];
        pos.push(point.x, point.y, point.z);
      }
    };
    for (const selectedRef of state.selection.values()) {
      if (selectedRef.kind === 'face') {
        addFace(selectedRef.id);
      }
      if (selectedRef.kind === 'edge') {
        const edge = ctxEnts.edges.get(selectedRef.id);
        if (edge) {
          const start = ctxEnts.positionOf(edge.start),
            end = ctxEnts.positionOf(edge.end);
          linePositions.push(start.x, start.y, start.z, end.x, end.y, end.z);
        }
      }
      if (selectedRef.kind === 'instance') {
        const instance = ctxEnts.instances.get(selectedRef.id);
        if (instance) {
          boxes.push(instance.definition.entities.bounds(new THREE.Box3(), this.shownMatrix(instance).clone()));
        }
      }
    }
    const entityRef = state.hover;
    if (entityRef && !state.selection.has(`${entityRef.kind}:${entityRef.id}`)) {
      if (entityRef.kind === 'edge') {
        const edge = ctxEnts.edges.get(entityRef.id);
        if (edge) {
          const start = ctxEnts.positionOf(edge.start),
            end = ctxEnts.positionOf(edge.end);
          hoverPositions.push(start.x, start.y, start.z, end.x, end.y, end.z);
        }
      }
      if (entityRef.kind === 'face') {
        addFace(entityRef.id);
      } // pre-selection shows the same dotted face as SketchUp Web
      if (entityRef.kind === 'instance') {
        const instance = ctxEnts.instances.get(entityRef.id);
        if (instance) {
          const box = instance.definition.entities.bounds(new THREE.Box3(), this.shownMatrix(instance).clone());
          this.boxLines(box, hoverPositions);
        }
      }
    }
    for (const box of boxes) {
      this.boxLines(box, linePositions);
    }
    const group = new THREE.Group();
    group.matrixAutoUpdate = false;
    group.matrix.copy(world);
    if (pos.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      stippleMat.clippingPlanes = this.clipPlanes;
      const mesh = new THREE.Mesh(geo, stippleMat);
      mesh.renderOrder = 10;
      group.add(mesh);
    }
    if (linePositions.length) {
      const geo = new LineSegmentsGeometry();
      geo.setPositions(linePositions);
      const material = this.lineMat(SEL_COLOR, 2.2, { depthTest: true } as any);
      material.userData.hl = true;
      const lines = new LineSegments2(geo, material);
      lines.renderOrder = 5;
      group.add(lines);
    }
    if (hoverPositions.length) {
      const geo = new LineSegmentsGeometry();
      geo.setPositions(hoverPositions);
      const material = this.lineMat(SEL_COLOR, 2.0);
      material.userData.hl = true;
      const lines = new LineSegments2(geo, material);
      lines.renderOrder = 4;
      group.add(lines);
    }
    this.highlight.add(group);
    group.updateMatrixWorld(true);
    this.needsRender = true;
  }

  boxLines(box: THREE.Box3, out: number[]) {
    if (box.isEmpty()) {
      return;
    }
    const { min: boxMin, max: boxMax } = box;
    const corners = [
      [boxMin.x, boxMin.y, boxMin.z],
      [boxMax.x, boxMin.y, boxMin.z],
      [boxMax.x, boxMax.y, boxMin.z],
      [boxMin.x, boxMax.y, boxMin.z],
      [boxMin.x, boxMin.y, boxMax.z],
      [boxMax.x, boxMin.y, boxMax.z],
      [boxMax.x, boxMax.y, boxMax.z],
      [boxMin.x, boxMax.y, boxMax.z],
    ];
    const boxEdges = [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [4, 5],
      [5, 6],
      [6, 7],
      [7, 4],
      [0, 4],
      [1, 5],
      [2, 6],
      [3, 7],
    ];
    for (const [i, j] of boxEdges) {
      out.push(...corners[i], ...corners[j]);
    }
  }

  // ------------------------------------------------------------ render
  render() {
    this.needsRender = false;
    if (this.skinsStale) {
      this.applySkins();
    }
    if (this.highlightStale && this.highlightState) {
      this.rebuildHighlight(this.highlightState);
    }
    const style = this.model?.settings.style;
    const cam = this.rig.camera as THREE.PerspectiveCamera;
    cam.updateMatrixWorld();
    this.bgMat.uniforms.invProj.value.copy(cam.projectionMatrixInverse);
    this.bgMat.uniforms.camWorld.value.copy(cam.matrixWorld);
    if (style) {
      tmpSky.set(style.skyColor);
      tmpGround.set(style.groundColor);
      // blended in linear space – a light model colour only leaves a faint tint
      if (theme.night) {
        tmpSky.lerp(NIGHT_SKY, 0.97);
        tmpGround.lerp(NIGHT_GROUND, 0.96);
      }
      this.bgMat.uniforms.horizon.value.set(theme.night ? '#1b2636' : '#e9ecee');
      this.bgMat.uniforms.bg.value.set(theme.night ? '#0d1116' : '#ffffff');
      this.bgMat.uniforms.sky.value.copy(tmpSky);
      this.bgMat.uniforms.ground.value.copy(tmpGround);
      this.bgMat.uniforms.useSky.value = style.sky ? 1 : 0;
      this.bgMat.uniforms.useGround.value = style.ground ? 1 : 0;
    }
    // a plugin's atmosphere has a plain background (its fog's colour) – the sky would shine through the fog
    const background = this.pluginLighting.background();
    if (background) {
      this.bgMat.uniforms.bg.value.set(background);
      this.bgMat.uniforms.useSky.value = 0;
      this.bgMat.uniforms.useGround.value = 0;
    }
    // camera-relative light like SketchUp's default (no sun shading)
    const viewDir = this.rig.forward().negate();
    const rightDir = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const upDir = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    // measured in SketchUp Web: brightness = 0.45 + 0.8 · (n · view direction)
    shadeUniforms.lightDir.value.copy(viewDir.normalize());
    void rightDir;
    void upDir;
    // moonlight: same direction, much dimmer
    // at night the faces stay a mid grey – bright enough against the sky, dark enough for the light edges on them
    shadeUniforms.dark.value = theme.night ? 0.14 : 0.45;
    shadeUniforms.light.value = theme.night ? 0.4 : 0.8;
    if (this.profileMat && style) {
      this.profileMat.color.set(theme.night ? nightEdge(style.edgeColor) : style.edgeColor);
    }
    if (this.model) {
      this.updateFaceMe();
      this.updateProfiles();
    }
    this.grid.mesh.visible = measureView.grid && !!this.model;
    if (this.grid.mesh.visible) {
      this.grid.update(cam, this.rig.isOrtho, this.rig.target, this.model.settings.units, theme.night, measureView.gridAxes);
    }
    this.renderer.clear();
    this.renderer.render(this.bgScene, this.bgCam);
    this.renderer.render(this.scene, cam);
    this.renderSectionFills(cam);
    const darkCorners = style?.ao || (this.look.studio && style?.faceStyle !== 'hiddenline');
    if (style && darkCorners && style.faceStyle !== 'wireframe' && !style.xray) {
      this.renderOcclusion(cam);
    }
    for (const pass of this.renderPasses) {
      try {
        pass(this.renderer, this.scene, cam);
      } catch (error) {
        this.renderPasses.delete(pass);
        console.error(error);
      }
    }
    this.overlay.draw();
  }

  /**
   * Fills where section planes cut closed things: seen through the cut, a closed body shows more backs than fronts. Those
   * pixels are counted in the stencil buffer, and the plane is drawn where the count is not zero – once for the bodies of
   * each pattern.
   */
  private renderSectionFills(cam: THREE.Camera) {
    const style = this.model?.settings.style;
    if (!style || !this.clipPlanes.length || !this.model.settings.sectionFill || style.xray || style.faceStyle === 'wireframe') {
      return;
    }
    const layer = 6;
    const meshes = this.pickMeshes.filter((mesh) => {
      const material = mesh.material as THREE.Material;
      return (
        material.side === THREE.FrontSide && !material.transparent && !mesh.userData.uncut && mesh.visible && mesh.parent?.visible !== false
      );
    });
    const savedLayers = cam.layers.mask;
    const savedOverride = this.scene.overrideMaterial;
    const savedBackground = this.scene.background;
    this.scene.background = null;
    const byHatch = new Map<HatchId, THREE.Mesh[]>();
    const hatchOfMaterial = new Map<string | undefined, HatchId>();
    for (const mesh of meshes) {
      const name: string | undefined = mesh.userData.bodyMaterial;
      const id = hatchOfMaterial.get(name) ?? cutHatch(this.model.material(name), this.model.settings.sectionHatch);
      hatchOfMaterial.set(name, id);
      const bodies = byHatch.get(id);
      if (bodies) {
        bodies.push(mesh);
      } else {
        byHatch.set(id, [mesh]);
      }
    }
    cam.layers.set(layer);
    const count = (side: THREE.Side, operation: THREE.StencilOp, clippingPlanes: THREE.Plane[]) =>
      new THREE.MeshBasicMaterial({
        side,
        colorWrite: false,
        depthWrite: false,
        depthTest: false,
        stencilWrite: true,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilFail: operation,
        stencilZFail: operation,
        stencilZPass: operation,
        clippingPlanes,
      });
    const box = this.model.bounds();
    const size = box.isEmpty() ? 100 : box.getBoundingSphere(new THREE.Sphere()).radius * 4;
    const capGeometry = new THREE.PlaneGeometry(size, size);
    const fill = (plane: THREE.Plane, hatch: THREE.Texture | null) => {
      this.renderer.clearStencil();
      const others = this.clipPlanes.filter((other) => other !== plane);
      const backs = count(THREE.BackSide, THREE.IncrementWrapStencilOp, this.clipPlanes);
      const fronts = count(THREE.FrontSide, THREE.DecrementWrapStencilOp, this.clipPlanes);
      for (const material of [backs, fronts]) {
        this.scene.overrideMaterial = material;
        this.renderer.render(this.scene, cam);
        material.dispose();
      }
      this.scene.overrideMaterial = savedOverride;
      const capMaterial = new THREE.MeshBasicMaterial({
        color: theme.night ? 0x59616b : hatch ? 0xb4bac0 : 0x8a9199,
        map: hatch,
        side: THREE.DoubleSide,
        stencilWrite: true,
        stencilRef: 0,
        stencilFunc: THREE.NotEqualStencilFunc,
        clippingPlanes: others,
      });
      const cap = new THREE.Mesh(capGeometry, capMaterial);
      // on the plane, around the point of the model closest to the middle
      const center = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
      cap.position.copy(plane.projectPoint(center, new THREE.Vector3()));
      cap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), plane.normal);
      if (hatch) {
        // the pattern holds still on the plane: its tiles start where the model's origin lies on it, not at the cap's corner
        const tile = Math.max(this.model.settings.sectionHatchSize, 0.001);
        const fromOrigin = cap.position
          .clone()
          .sub(plane.projectPoint(new THREE.Vector3(), new THREE.Vector3()))
          .applyQuaternion(cap.quaternion.clone().invert());
        hatch.repeat.set(size / tile, size / tile);
        hatch.offset.set((fromOrigin.x - size / 2) / tile, (fromOrigin.y - size / 2) / tile);
      }
      cap.layers.set(layer);
      cap.updateMatrixWorld(true);
      this.renderer.render(cap, cam);
      capMaterial.dispose();
    };
    for (const [id, bodies] of byHatch) {
      bodies.forEach((mesh) => mesh.layers.enable(layer));
      for (const plane of this.cutPlanes) {
        fill(plane, hatchTexture(id));
      }
      bodies.forEach((mesh) => mesh.layers.disable(layer));
    }
    capGeometry.dispose();
    this.renderer.clearStencil();
    this.scene.background = savedBackground;
    this.scene.overrideMaterial = savedOverride;
    cam.layers.mask = savedLayers;
  }

  /** darkens corners and contact points over the frame – opaque faces cast it, glass does not */
  private renderOcclusion(cam: THREE.Camera) {
    const style = this.model.settings.style;
    const meshes: THREE.Object3D[] = this.pickMeshes.filter((mesh) => !(mesh.material as THREE.Material).transparent);
    // the ground catches occlusion from what stands on it, seen from above (shown only with shadows otherwise)
    const groundVisible = this.shadowGround.visible;
    if (style.ground && !this.pluginLighting.background() && (cam.position.z > 0 || this.rig.isOrtho)) {
      meshes.push(this.shadowGround);
      this.shadowGround.visible = true;
    }
    this.ambientOcclusion ??= new AmbientOcclusion();
    try {
      this.ambientOcclusion.render(this.renderer, this.scene, cam, meshes, this.clipPlanes, {
        distance: style.aoDistance,
        // of the finer levels' own accord it only grounds things; asked for in the style it is as strong as set there
        intensity: style.aoIntensity * (style.ao ? 1 : 0.5),
        color: style.aoColor,
      });
    } finally {
      this.shadowGround.visible = groundVisible;
    }
  }

  // ------------------------------------------------------------ picking helpers
  ndc(x: number, y: number) {
    // a reflected view shows the picture mirrored: the cursor at x looks at the rendered pixel at width - x
    const renderedX = this.rig.reflected ? this.width - x : x;
    return new THREE.Vector2((renderedX / this.width) * 2 - 1, -(y / this.height) * 2 + 1);
  }
  ray(x: number, y: number): THREE.Ray {
    return this.rig.ray(this.ndc(x, y));
  }

  project(point: THREE.Vector3): { x: number; y: number; z: number; visible: boolean } {
    const projected = point.clone().project(this.rig.camera);
    const renderedX = ((projected.x + 1) / 2) * this.width;
    return {
      x: this.rig.reflected ? this.width - renderedX : renderedX,
      y: ((1 - projected.y) / 2) * this.height,
      z: projected.z,
      visible: projected.z > -1 && projected.z < 1,
    };
  }

  pickFace(x: number, y: number, filter?: (context: PickContext, faceId: number) => boolean): FaceHit | null {
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(this.ndc(x, y), this.rig.camera);
    const vis = this.pickMeshes.filter((mesh) => mesh.visible && mesh.parent?.visible !== false);
    for (const mesh of vis) {
      // big meshes get a tree, small ones are quick to test anyway
      // a bent skin changes its points every frame – a tree would be stale
      if (mesh.geometry.getAttribute('position').count >= PICK_TREE_CORNERS && !mesh.geometry.userData.skinned) {
        mesh.geometry.boundsTree = shapeTree(mesh.geometry);
      }
    }
    const hits = raycaster.intersectObjects(vis, false);
    for (const hit of hits) {
      const mesh = hit.object as THREE.Mesh;
      if (this.cutAway(hit.point, mesh.userData.ctx)) {
        continue;
      }
      const faceId = mesh.userData.tri[Math.floor(hit.faceIndex!)];
      if (faceId == null) {
        continue;
      }
      const context: PickContext = mesh.userData.ctx;
      if (filter && !filter(context, faceId)) {
        continue;
      }
      const face = context.entities.faces.get(faceId);
      if (!face) {
        continue;
      }
      const normal = context.entities.faceNormal(face).transformDirection(context.world);
      return { point: hit.point.clone(), faceId: faceId, context: context, normal: normal, distance: hit.distance };
    }
    return null;
  }

  /** Distance along view ray to the nearest face (for occlusion tests). */
  faceDepth(x: number, y: number): number {
    const hit = this.pickFace(x, y);
    return hit ? hit.distance : Infinity;
  }

  isOccluded(point: THREE.Vector3, x: number, y: number): boolean {
    if (this.model.settings.style.xray || this.model.settings.style.faceStyle === 'wireframe') {
      return false;
    }
    const camPos = (this.rig.camera as THREE.Camera).position;
    let depth: number;
    if (this.rig.isOrtho) {
      const ray = this.ray(x, y);
      depth = point.clone().sub(ray.origin).dot(ray.direction);
    } else {
      depth = point.distanceTo(camPos);
    }
    const faceDistance = this.faceDepth(x, y);
    return faceDistance < depth - Math.max(0.002, depth * 0.002);
  }

  /**
   * Whether opaque faces hide a world point from the camera – overlay ticks, labels and dimensions behind
   * geometry are skipped. Uses a BVH per mesh (built lazily, `indirect` keeps the triangle order for picking).
   */
  isHidden(point: THREE.Vector3, ignore?: THREE.Object3D): boolean {
    const style = this.model?.settings.style;
    if (!style || style.xray || style.faceStyle === 'wireframe' || !this.pickMeshes.length) {
      return false;
    }
    const forward = this.rig.forward();
    // parallel projection also shows what lies behind the eye, so its rays start far in front of the point
    const origin = this.rig.isOrtho ? point.clone().addScaledVector(forward, -1e4) : (this.rig.camera as THREE.Camera).position.clone();
    const depth = point.distanceTo(origin);
    if (depth < 1e-9) {
      return false;
    }
    const ray = new THREE.Ray(origin, point.clone().sub(origin).divideScalar(depth));
    const limit =
      depth - Math.max(0.002, (this.rig.isOrtho ? point.distanceTo((this.rig.camera as THREE.Camera).position) : depth) * 0.002);
    for (const mesh of this.pickMeshes) {
      const material = mesh.material as THREE.Material;
      if (!mesh.visible || mesh.parent?.visible === false || material.transparent) {
        continue;
      }
      if (ignore) {
        let inside = false;
        mesh.traverseAncestors((ancestor) => {
          if (ancestor === ignore) {
            inside = true;
          }
        });
        if (inside) {
          continue;
        }
      }
      const geometry = mesh.geometry;
      if (!geometry.boundingSphere) {
        geometry.computeBoundingSphere();
      }
      if (!ray.intersectsSphere(tmpSphere.copy(geometry.boundingSphere!).applyMatrix4(mesh.matrixWorld))) {
        continue;
      }
      const bvh = shapeTree(geometry);
      const toLocal = tmpMatrix.copy(mesh.matrixWorld).invert();
      const localRay = ray.clone().applyMatrix4(toLocal);
      // with active section cuts the first hit may be cut away, so all hits are checked
      const hits = this.clipPlanes.length ? bvh.raycast(localRay, material) : [bvh.raycastFirst(localRay, material)];
      for (const hit of hits) {
        if (!hit) {
          continue;
        }
        const hitPoint = hit.point.clone().applyMatrix4(mesh.matrixWorld);
        if (hitPoint.distanceTo(origin) >= limit) {
          continue;
        }
        if (this.cutAway(hitPoint, mesh.userData.ctx)) {
          continue;
        }
        return true;
      }
    }
    return false;
  }

  pickEdge(
    x: number,
    y: number,
    tolPx = 6,
    filter?: (edgeRec: EdgeRec) => boolean,
  ): { rec: EdgeRec; point: THREE.Vector3; dist: number } | null {
    let best: { rec: EdgeRec; point: THREE.Vector3; dist: number } | null = null;
    const mouse = new THREE.Vector2(x, y);
    for (const edgeRec of this.recordsNear(x, y, tolPx).edges) {
      if (filter && !filter(edgeRec)) {
        continue;
      }
      const projStart = this.project(edgeRec.start),
        projEnd = this.project(edgeRec.end);
      if (!projStart.visible && !projEnd.visible) {
        continue;
      }
      const screenStart = new THREE.Vector2(projStart.x, projStart.y),
        screenEnd = new THREE.Vector2(projEnd.x, projEnd.y);
      const segment = screenEnd.clone().sub(screenStart);
      const lengthSq = segment.lengthSq();
      let param = lengthSq > 1e-9 ? mouse.clone().sub(screenStart).dot(segment) / lengthSq : 0;
      param = Math.max(0, Math.min(1, param));
      const distance = screenStart.clone().add(segment.multiplyScalar(param)).distanceTo(mouse);
      if (distance > tolPx || (best && distance >= best.dist)) {
        continue;
      }
      // 3D point on edge closest to the view ray
      const ray = this.ray(x, y);
      const dir = edgeRec.end.clone().sub(edgeRec.start);
      const offset = edgeRec.start.clone().sub(ray.origin);
      const edgeDot = dir.dot(dir),
        crossDot = dir.dot(ray.direction),
        rayDot = ray.direction.dot(ray.direction),
        edgeOffset = dir.dot(offset),
        rayOffset = ray.direction.dot(offset);
      const den = edgeDot * rayDot - crossDot * crossDot;
      let edgeParam = den > 1e-12 ? (crossDot * rayOffset - rayDot * edgeOffset) / den : param;
      edgeParam = Math.max(0, Math.min(1, edgeParam));
      const closest = edgeRec.start.clone().addScaledVector(dir, edgeParam);
      if (this.cutAway(closest, edgeRec.context)) {
        continue;
      }
      if (this.isHidden(closest)) {
        continue;
      }
      best = { rec: edgeRec, point: closest, dist: distance };
    }
    return best;
  }

  pickVertex(x: number, y: number, tolPx = 10, filter?: (vertex: VertRec) => boolean): { rec: VertRec; dist: number } | null {
    let best: { rec: VertRec; dist: number } | null = null;
    for (const vertex of this.recordsNear(x, y, tolPx).verts) {
      if (filter && !filter(vertex)) {
        continue;
      }
      const projected = this.project(vertex.position);
      if (!projected.visible) {
        continue;
      }
      const distance = Math.hypot(projected.x - x, projected.y - y);
      if (distance > tolPx || (best && distance >= best.dist)) {
        continue;
      }
      if (this.cutAway(vertex.position, vertex.context)) {
        continue;
      }
      // tested along the line of sight to the vertex itself, not under the cursor – near silhouettes the cursor ray hits other faces
      if (this.isHidden(vertex.position)) {
        continue;
      }
      best = { rec: vertex, dist: distance };
    }
    return best;
  }

  /** Screen-space size of one world unit at point p (for constant-size gizmos). */
  worldPerPixel(point: THREE.Vector3): number {
    if (this.rig.isOrtho) {
      return (this.rig.ortho.top - this.rig.ortho.bottom) / this.height;
    }
    const depth = point.clone().sub(this.rig.persp.position).dot(this.rig.forward());
    return (2 * Math.max(depth, 0.01) * Math.tan(THREE.MathUtils.degToRad(this.rig.persp.fov / 2))) / this.height;
  }

  snapshot(): string {
    this.render();
    return this.canvas.toDataURL('image/png');
  }
}
