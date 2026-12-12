import type { Editor } from '../../../engine/editor';
import type { Pt } from '../../../scripting/api';
import type { S3dPlugin } from '../../types';
import { TerrainTool } from './tool';
import S3dTerrainPanel from './S3dTerrainPanel.vue';
import german from './i18n/de.json';
import english from './i18n/en.json';
import spanish from './i18n/es.json';
import french from './i18n/fr.json';
import arabic from './i18n/ar.json';
import { TERRAIN_TOOL, session, discardTerrain } from './session';
import type { Point3 } from './contours';
import { canStamp, stampIntoTerrain, terrainStamp } from './stampCommand';
import { canDrape, drapeOntoTerrain, terrainDrape } from './drapeCommand';
import { RaiseTool, canRaise, startRaise, terrainRaise } from './raiseCommand';
import { canRefine, refineTerrain, terrainRefine } from './refineCommand';
import { FlipTool, canFlip, startFlip, terrainFlip } from './flipCommand';
import {
  PlateauTool,
  QuakeTool,
  canChangeGround,
  startPlateau,
  startQuake,
  terrainPlateau,
  terrainQuake,
  terrainSlope,
} from './groundCommands';
import { terrainFromMesh } from './meshCommand';
import { canMask, canUnmask, maskTerrain, terrainMask, unmaskTerrain } from './maskCommand';
import { RoadTool, startRoad, terrainRoad } from './roadCommand';
import { PlanTool, canUnplan, removePlan, startPlan, terrainEmbed } from './planCommand';
import { ScatterTool, canScatter, startScatter, terrainScatter } from './scatterCommand';
import { FlyTool, canView, isTopView, startFlight, terrainView, toggleTopView } from './viewCommands';
import { canPhoto, startPhoto, terrainPhoto } from './photoCommand';
import { PLACE_TOOL, PlaceTool, terrainAt } from './placeCommand';
import { canMap, startMap, terrainMap } from './mapCommand';
import { startBuildings, terrainBuildings } from './buildingsCommand';
import { FormTool, canForm, canResize, importCloud, startForm, terrainFromLines, terrainFromPoints } from './formCommand';
import { t } from '../../../i18n';
import {
  newTerrain,
  generateHills,
  bakeTerrain,
  terrainOf,
  terrainFromJSON,
  setTerrain,
  useGridWriter,
  TERRAIN_FORMAT,
  TERRAIN_PLUGIN,
} from './terrainData';

/** the selected group that is a terrain made by this plugin, if any */
const selectedTerrain = (editor: Editor) =>
  editor.selected().some((entityRef) => {
    if (entityRef.kind !== 'instance') {
      return false;
    }
    const instance = editor.entities.instances.get(entityRef.id);
    return !!instance && !!terrainOf(instance.definition);
  });

const onlyLines = (editor: Editor) => {
  const selected = editor.selected();
  return selected.length >= 2 && selected.every((entityRef) => entityRef.kind === 'edge');
};

/**
 * Built-in plugin: the terrain sandbox – sculpt landscapes with a brush (raise, lower, smooth,
 * flatten, roughen), grass/earth/rock/snow painted by height and slope, water, and s3d.terrain().
 * Everything is registered through the plugin API; the height grid is kept on the group
 * (`pluginData.terrain`), so terrains stay in the model even while the plugin is switched off.
 */
const terrainPlugin: S3dPlugin = {
  id: TERRAIN_PLUGIN,
  name: 'terrain.plugin.name',
  version: '1.23.0',
  author: 'Shap3D.ai',
  icon: 'terrain',
  description: 'terrain.plugin.description',
  messages: { de: german.messages, en: english.messages, fr: french.messages, es: spanish.messages, ar: arabic.messages },

  activate(context) {
    const start = (editor: Editor) => editor.setTool(TERRAIN_TOOL);

    // the height grid as a data format other plugins can use (the noise plugin builds on it), written through the
    // context so they hear when a terrain was sculpted
    context.data.formats.register({ ...TERRAIN_FORMAT, validate: (value) => !!terrainFromJSON(value) });
    context.onDispose(useGridWriter((definition, json) => context.data.set(definition, json)));

    context.tools.register({ id: 'sandbox', name: 'terrain.plugin.name', icon: 'terrain', create: (editor) => new TerrainTool(editor) });

    context.commands.register({
      id: 'open',
      label: 'terrain.plugin.command',
      group: 'edit',
      icon: 'terrain',
      keywords: 'gelände berge landschaft terrain sandkiste hügel sandbox mountains landscape hills', // i18n-ignore
      run: start,
    });

    // the floating sculpt window (shows itself while a session or the "new terrain" chooser is open)
    context.ui.addWindow(S3dTerrainPanel);

    context.ui.addContextMenuEntry({ label: 'terrain.plugin.editEntry', when: selectedTerrain, run: start });
    context.ui.addContextMenuEntry({ label: 'terrain.contours.entry', when: onlyLines, run: startForm });
    context.ui.addContextMenuEntry({
      label: 'terrain.stamp.flareEntry',
      when: canStamp,
      run: (editor) => stampIntoTerrain(editor, 'flare'),
    });
    context.ui.addContextMenuEntry({
      label: 'terrain.stamp.blendEntry',
      when: canStamp,
      run: (editor) => stampIntoTerrain(editor, 'blend'),
    });
    context.commands.register({
      id: 'stamp',
      label: 'terrain.stamp.command',
      group: 'edit',
      icon: 'terrain',
      keywords: 'stempeln stamp plateau böschung flare blend fundament gelände terrain', // i18n-ignore
      enabled: canStamp,
      run: (editor) => stampIntoTerrain(editor, 'flare'),
    });
    context.ui.addContextMenuEntry({ label: 'terrain.drape.entry', when: canDrape, run: drapeOntoTerrain });
    context.tools.register({ id: 'road', name: 'terrain.road.command', icon: 'terrain', create: (editor) => new RoadTool(editor) });
    // a road needs what draping does: a terrain and edges
    context.ui.addContextMenuEntry({ label: 'terrain.road.entry', when: canDrape, run: startRoad });
    context.commands.register({
      id: 'road',
      label: 'terrain.road.command',
      group: 'edit',
      icon: 'terrain',
      keywords: 'straße weg fahrbahn böschung bankett road path street gelände terrain', // i18n-ignore
      enabled: canDrape,
      run: startRoad,
    });
    context.ui.addContextMenuEntry({ label: 'terrain.mask.entry', when: canMask, run: maskTerrain });
    context.ui.addContextMenuEntry({ label: 'terrain.mask.removeEntry', when: canUnmask, run: unmaskTerrain });
    context.tools.register({ id: 'plan', name: 'terrain.plan.command', icon: 'terrain', create: (editor) => new PlanTool(editor) });
    // a plan needs what bounding does: a terrain and something over it
    context.ui.addContextMenuEntry({ label: 'terrain.plan.entry', when: canMask, run: startPlan });
    context.ui.addContextMenuEntry({ label: 'terrain.plan.removeEntry', when: canUnplan, run: removePlan });
    context.commands.register({
      id: 'plan',
      label: 'terrain.plan.command',
      group: 'edit',
      icon: 'terrain',
      keywords: 'lageplan einbetten prägen plan flächen grundstück embed imprint site plan gelände terrain', // i18n-ignore
      enabled: canMask,
      run: startPlan,
    });
    context.commands.register({
      id: 'mask',
      label: 'terrain.mask.command',
      group: 'edit',
      icon: 'terrain',
      keywords: 'maske begrenzen umriss grundstück zuschneiden mask outline boundary clip gelände terrain', // i18n-ignore
      enabled: canMask,
      run: maskTerrain,
    });
    context.tools.register({ id: 'raise', name: 'terrain.raise.command', icon: 'terrain', create: (editor) => new RaiseTool(editor) });
    context.ui.addContextMenuEntry({ label: 'terrain.raise.entry', when: canRaise, run: startRaise });
    context.ui.addContextMenuEntry({ label: 'terrain.refine.entry', when: canRefine, run: refineTerrain });
    context.tools.register({ id: 'flip', name: 'terrain.flip.command', icon: 'terrain', create: (editor) => new FlipTool(editor) });
    context.ui.addContextMenuEntry({ label: 'terrain.flip.entry', when: canFlip, run: startFlip });
    context.tools.register({
      id: 'plateau',
      name: 'terrain.plateau.command',
      icon: 'terrain',
      create: (editor) => new PlateauTool(editor),
    });
    context.ui.addContextMenuEntry({ label: 'terrain.plateau.entry', when: canChangeGround, run: startPlateau });
    context.commands.register({
      id: 'plateau',
      label: 'terrain.plateau.command',
      group: 'edit',
      icon: 'terrain',
      keywords: 'plateau ebene rechteck bauplatz eben level pad gelände terrain', // i18n-ignore
      enabled: canChangeGround,
      run: startPlateau,
    });
    context.tools.register({ id: 'quake', name: 'terrain.quake.command', icon: 'terrain', create: (editor) => new QuakeTool(editor) });
    context.ui.addContextMenuEntry({ label: 'terrain.quake.entry', when: canChangeGround, run: startQuake });
    context.tools.register({
      id: 'scatter',
      name: 'terrain.scatter.command',
      icon: 'terrain',
      create: (editor) => new ScatterTool(editor),
    });
    context.ui.addContextMenuEntry({ label: 'terrain.scatter.entry', when: canScatter, run: startScatter });
    context.tools.register({ id: 'place', name: 'terrain.place.command', icon: 'terrain', create: (editor) => new PlaceTool(editor) });
    context.commands.register({
      id: 'place',
      label: 'terrain.place.command',
      group: 'edit',
      icon: 'terrain',
      keywords:
        'ort hinzufügen geo koordinaten breite länge karte höhen add location geolocation coordinates map elevation gelände terrain', // i18n-ignore
      run: (editor) => editor.setTool(PLACE_TOOL),
    });
    context.ui.addContextMenuEntry({ label: 'terrain.photo.entry', when: canPhoto, run: startPhoto });
    context.ui.addContextMenuEntry({ label: 'terrain.map.photoEntry', when: canMap, run: (editor) => startMap(editor, 'photo') });
    context.ui.addContextMenuEntry({ label: 'terrain.map.mapEntry', when: canMap, run: (editor) => startMap(editor, 'map') });
    context.ui.addContextMenuEntry({ label: 'terrain.buildings.entry', when: canMap, run: startBuildings });
    context.commands.register({
      id: 'photo',
      label: 'terrain.photo.command',
      group: 'edit',
      icon: 'terrain',
      keywords: 'luftbild foto bild material übertragen drapieren aerial photo image drape material gelände terrain', // i18n-ignore
      enabled: canPhoto,
      run: startPhoto,
    });
    context.ui.addContextMenuEntry({ label: 'terrain.view.topEntry', when: canView, run: toggleTopView });
    context.commands.register({
      id: 'topView',
      label: 'terrain.view.top',
      group: 'camera',
      icon: 'terrain',
      keywords: 'draufsicht von oben lageplan parallel plan top view gelände terrain', // i18n-ignore
      enabled: canView,
      checked: isTopView,
      run: toggleTopView,
    });
    context.tools.register({ id: 'fly', name: 'terrain.view.fly', icon: 'terrain', create: (editor) => new FlyTool(editor) });
    context.ui.addContextMenuEntry({ label: 'terrain.view.flyEntry', when: (editor) => canView(editor) && !isTopView(), run: startFlight });
    context.commands.register({
      id: 'fly',
      label: 'terrain.view.fly',
      group: 'camera',
      icon: 'terrain',
      keywords: 'rundflug umkreisen drehen fly around orbit turntable gelände terrain', // i18n-ignore
      enabled: canView,
      run: startFlight,
    });
    context.commands.register({
      id: 'scatter',
      label: 'terrain.scatter.command',
      group: 'edit',
      icon: 'terrain',
      keywords: 'streuen bäume pflanzen wald pinsel scatter trees plants brush gelände terrain', // i18n-ignore
      enabled: canScatter,
      run: startScatter,
    });
    context.commands.register({
      id: 'quake',
      label: 'terrain.quake.command',
      group: 'edit',
      icon: 'terrain',
      keywords: 'zufall beben variation rau quake random noise gelände terrain', // i18n-ignore
      enabled: canChangeGround,
      run: startQuake,
    });
    context.tools.register({ id: 'form', name: 'terrain.form.command', icon: 'terrain', create: (editor) => new FormTool(editor) });
    context.ui.addContextMenuEntry({
      label: 'terrain.form.entry',
      when: (editor) => editor.selected().length > 0 && canForm(editor) && !onlyLines(editor) && !canResize(editor),
      run: startForm,
    });
    context.ui.addContextMenuEntry({ label: 'terrain.form.gridEntry', when: canResize, run: startForm });
    context.files.registerImporter({ extensions: ['xyz', 'pts'], label: 'terrain.form.cloud', import: importCloud });
    context.commands.register({
      id: 'fromMesh',
      label: 'terrain.form.command',
      group: 'edit',
      icon: 'terrain',
      keywords: 'gelände aus auswahl rastergröße punktwolke hilfspunkte netz mesh tin scan import terrain from mesh dreiecke', // i18n-ignore
      enabled: canForm,
      run: startForm,
    });
    context.commands.register({
      id: 'flip',
      label: 'terrain.flip.command',
      group: 'edit',
      icon: 'terrain',
      keywords: 'kante drehen flip edge diagonale dreieck sattel grat gelände terrain', // i18n-ignore
      enabled: canFlip,
      run: startFlip,
    });
    context.commands.register({
      id: 'refine',
      label: 'terrain.refine.command',
      group: 'edit',
      icon: 'terrain',
      keywords: 'details hinzufügen feiner raster verfeinern add detail refine gelände terrain', // i18n-ignore
      enabled: canRefine,
      run: refineTerrain,
    });
    context.commands.register({
      id: 'raise',
      label: 'terrain.raise.command',
      group: 'edit',
      icon: 'terrain',
      keywords: 'heben senken exakt smoove hügel mulde raise lower gelände terrain', // i18n-ignore
      enabled: canRaise,
      run: startRaise,
    });
    context.commands.register({
      id: 'drape',
      label: 'terrain.drape.command',
      group: 'edit',
      icon: 'terrain',
      keywords: 'projizieren drape auflegen weg pfad grundstück linien gelände terrain', // i18n-ignore
      enabled: canDrape,
      run: drapeOntoTerrain,
    });
    context.commands.register({
      id: 'fromContours',
      label: 'terrain.contours.command',
      group: 'edit',
      icon: 'terrain',
      keywords: 'höhenlinien konturen contours from contours tin gelände terrain', // i18n-ignore
      enabled: onlyLines,
      run: startForm,
    });
    context.ui.addContextMenuEntry({
      label: 'terrain.plugin.fromFaceEntry',
      when: (editor) => {
        const selection = editor.selected();
        return !selectedTerrain(editor) && selection.length === 1 && selection[0].kind === 'face';
      },
      run: start,
    });

    context.script.extend(
      'terrain',
      (
        api,
        corner: Pt,
        width: number | string,
        depth: number | string,
        opts: {
          hills?: number | string;
          scale?: number | string;
          seed?: number;
          rock?: number | string;
          snow?: number | string;
          water?: number | string;
          skirt?: boolean;
          cell?: number | string;
          name?: string;
        } = {},
      ) => {
        const [x, y, z] = Array.isArray(corner) ? corner : [corner.x, corner.y, corner.z];
        const widthValue = api.length(width),
          depthValue = api.length(depth);
        const data = newTerrain(widthValue, depthValue, opts.cell != null ? api.length(opts.cell) : undefined);
        const hills = opts.hills != null ? api.length(opts.hills) : Math.max(widthValue, depthValue) * 0.1;
        if (hills > 0) {
          generateHills(data, { height: hills, scale: opts.scale != null ? api.length(opts.scale) : undefined, seed: opts.seed });
        }
        data.layers.rockHeight = opts.rock != null ? api.length(opts.rock) : Math.max(1, hills * 0.7);
        if (opts.snow != null) {
          data.layers.snowHeight = api.length(opts.snow);
        }
        if (opts.water != null) {
          data.water = api.length(opts.water);
        }
        if (opts.skirt === false) {
          data.skirt = false;
        }
        const group = api.group(
          opts.name ?? 'Gelände', // i18n-ignore – default name (s3d API)
          (inner) => {
            bakeTerrain(inner.ents, data, api.editor.model);
          },
        );
        setTerrain(group.inst.definition, data);
        return group.move([x, y, z]);
      },
      {
        category: 'Körper', // i18n-ignore – API category
        title: 'terrain.plugin.apiTitle',
        signature: 's3d.terrain(ecke, breite, tiefe, { hills, scale, seed, rock, snow, water, skirt })',
        returns: 'api.returns.gruppe',
        description: 'terrain.plugin.apiDescription',
        example: 's3d.terrain([0, 0, 0], 30, 20, { hills: 5, snow: 4.5, water: 0.4, seed: 3 });',
      },
    );

    context.script.extend(
      'terrainFromContours',
      (api, lines: Pt[][], opts: { cell?: number | string; skirt?: boolean; name?: string } = {}) => {
        const points = (lines ?? []).map((line) =>
          (line ?? []).map((point): Point3 => (Array.isArray(point) ? [point[0], point[1], point[2]] : [point.x, point.y, point.z])),
        );
        const made = terrainFromLines(points, opts.cell != null ? api.length(opts.cell) : undefined);
        if (!made) {
          throw new Error(t('terrain.contours.needLines'));
        }
        if (opts.skirt === false) {
          made.data.skirt = false;
        }
        const group = api.group(
          opts.name ?? 'Gelände', // i18n-ignore – default name (s3d API)
          (inner) => {
            bakeTerrain(inner.ents, made.data, api.editor.model);
          },
        );
        setTerrain(group.inst.definition, made.data);
        return group.move(made.corner);
      },
      {
        category: 'Körper', // i18n-ignore – API category
        title: 'terrain.contours.apiTitle',
        signature: 's3d.terrainFromContours([[p1, p2, …], …], { cell, skirt, name })',
        returns: 'api.returns.gruppe',
        description: 'terrain.contours.apiDescription',
        example:
          'const ring = (r, z) => Array.from({ length: 25 }, (_, i) => [10 + r * Math.cos(i * Math.PI / 12), 10 + r * Math.sin(i * Math.PI / 12), z]);\ns3d.terrainFromContours([ring(10, 0), ring(7, 1), ring(4, 2), ring(1.5, 3)]);',
      },
    );

    context.script.extend('terrainStamp', terrainStamp, {
      category: 'Körper', // i18n-ignore – API category
      title: 'terrain.stamp.apiTitle',
      signature: "s3d.terrainStamp(terrain, groupOrOutline, { offset, mode: 'flare' | 'blend', height })",
      returns: 'api.returns.gruppe',
      description: 'terrain.stamp.apiDescription',
      example:
        "const land = s3d.terrain([0, 0, 0], 30, 20, { hills: 3, seed: 2 });\nconst house = s3d.box([12, 8, 1.2], 6, 5, 3);\ns3d.terrainStamp(land, house, { offset: 3, mode: 'blend' });",
    });

    context.script.extend('terrainDrape', terrainDrape, {
      category: 'Körper', // i18n-ignore – API category
      title: 'terrain.drape.apiTitle',
      signature: 's3d.terrainDrape(terrain, [[p1, p2, …], …])',
      returns: 'api.returns.punkte',
      description: 'terrain.drape.apiDescription',
      example:
        'const land = s3d.terrain([0, 0, 0], 30, 20, { hills: 4, seed: 5 });\nconst path = Array.from({ length: 13 }, (_, i) => [2 + i * 2.2, 10 + 6 * Math.sin(i / 2), 0]);\ns3d.terrainDrape(land, [path]);',
    });

    context.script.extend('terrainRaise', terrainRaise, {
      category: 'Körper', // i18n-ignore – API category
      title: 'terrain.raise.apiTitle',
      signature: 's3d.terrainRaise(terrain, point, amount, { radius })',
      returns: 'api.returns.gruppe',
      description: 'terrain.raise.apiDescription',
      example:
        'const land = s3d.terrain([0, 0, 0], 30, 20, { hills: 0 });\ns3d.terrainRaise(land, [10, 10, 0], 4, { radius: 6 });\ns3d.terrainRaise(land, [22, 8, 0], -2, { radius: 4 });',
    });

    context.script.extend('terrainRefine', terrainRefine, {
      category: 'Körper', // i18n-ignore – API category
      title: 'terrain.refine.apiTitle',
      signature: 's3d.terrainRefine(terrain, { at, radius })',
      returns: 'api.returns.gruppe',
      description: 'terrain.refine.apiDescription',
      example:
        'const land = s3d.terrain([0, 0, 0], 30, 20, { hills: 3, cell: 2 });\ns3d.terrainRefine(land);\ns3d.terrainRaise(land, [15, 10, 0], 1.5, { radius: 2 });',
    });

    context.script.extend('terrainFlip', terrainFlip, {
      category: 'Körper', // i18n-ignore – API category
      title: 'terrain.flip.apiTitle',
      signature: 's3d.terrainFlip(terrain, point | [p1, p2, …])',
      returns: 'api.returns.gruppe',
      description: 'terrain.flip.apiDescription',
      example:
        'const land = s3d.terrain([0, 0, 0], 4, 4, { hills: 0, cell: 2, skirt: false });\ns3d.terrainRaise(land, [2, 2, 0], 1, { radius: 0.5 });\ns3d.terrainFlip(land, [[1, 1, 0], [3, 3, 0]]);',
    });

    context.script.extend('terrainFromMesh', terrainFromMesh, {
      category: 'Körper', // i18n-ignore – API category
      title: 'terrain.mesh.apiTitle',
      signature: 's3d.terrainFromMesh(group, { cell, skirt, name })',
      returns: 'api.returns.gruppe',
      description: 'terrain.mesh.apiDescription',
      example: 'const hill = s3d.cone([10, 10, 0], 8, 3);\nconst land = s3d.terrainFromMesh(hill, { cell: 0.5 });\nhill.hide();',
    });

    context.script.extend('terrainFromPoints', terrainFromPoints, {
      category: 'Körper', // i18n-ignore – API category
      title: 'terrain.form.apiTitle',
      signature: 's3d.terrainFromPoints([p1, p2, …], { cell, skirt, name })',
      returns: 'api.returns.gruppe',
      description: 'terrain.form.apiDescription',
      example:
        'const points = Array.from({ length: 400 }, (_, i) => {\n  const x = (i * 7.3) % 30, y = (i * 3.7) % 20;\n  return [x, y, Math.sin(x / 4) + Math.cos(y / 5)];\n});\ns3d.terrainFromPoints(points, { cell: 0.5 });',
    });

    context.script.extend('terrainMask', terrainMask, {
      category: 'Körper', // i18n-ignore – API category
      title: 'terrain.mask.apiTitle',
      signature: 's3d.terrainMask(terrain, [p1, p2, …] | [[p1, …], …] | group | null)',
      returns: 'api.returns.gruppe',
      description: 'terrain.mask.apiDescription',
      example:
        'const land = s3d.terrain([0, 0, 0], 30, 20, { hills: 3, seed: 4 });\ns3d.terrainMask(land, [[3, 3, 0], [26, 1, 0], [28, 12, 0], [16, 18, 0], [5, 15, 0]]);',
    });

    context.script.extend('terrainRoad', terrainRoad, {
      category: 'Körper', // i18n-ignore – API category
      title: 'terrain.road.apiTitle',
      signature: 's3d.terrainRoad(terrain, [p1, p2, …], { width, side, material, name })',
      returns: 'api.returns.gruppe',
      description: 'terrain.road.apiDescription',
      example:
        'const land = s3d.terrain([0, 0, 0], 60, 40, { hills: 5, seed: 5 });\nconst path = Array.from({ length: 41 }, (_, i) => [i * 1.5, 20 + 10 * Math.sin(i / 8), 0]);\ns3d.terrainRoad(land, path, { width: 4, side: 3 });',
    });

    context.script.extend('terrainPlateau', terrainPlateau, {
      category: 'Körper', // i18n-ignore – API category
      title: 'terrain.plateau.apiTitle',
      signature: "s3d.terrainPlateau(terrain, corner, opposite, { height, side, mode: 'flare' | 'blend' })",
      returns: 'api.returns.gruppe',
      description: 'terrain.plateau.apiDescription',
      example:
        'const land = s3d.terrain([0, 0, 0], 40, 30, { hills: 5, seed: 3 });\ns3d.terrainPlateau(land, [12, 10, 0], [26, 20, 0], { side: 4 });',
    });
    context.script.extend('terrainQuake', terrainQuake, {
      category: 'Körper', // i18n-ignore – API category
      title: 'terrain.quake.apiTitle',
      signature: 's3d.terrainQuake(terrain, amount, { size, seed })',
      returns: 'api.returns.gruppe',
      description: 'terrain.quake.apiDescription',
      example: 'const land = s3d.terrain([0, 0, 0], 40, 30, { hills: 0 });\ns3d.terrainQuake(land, 0.8, { size: 6, seed: 2 });',
    });

    context.script.extend('terrainEmbed', terrainEmbed, {
      category: 'Körper', // i18n-ignore – API category
      title: 'terrain.plan.apiTitle',
      signature: 's3d.terrainEmbed(terrain, group | null, { join })',
      returns: 'api.returns.gruppe',
      description: 'terrain.plan.apiDescription',
      example:
        "const land = s3d.terrain([0, 0, 0], 40, 30, { hills: 4, seed: 3 });\nconst plan = s3d.group('Plan', (g) => {\n  g.rect([5, 5, 10], 12, 8).material('Asphalt');\n  g.rect([17, 5, 10], 10, 8).material('Sand');\n});\ns3d.terrainEmbed(land, plan);\nplan.hide();",
    });

    context.script.extend('terrainSlope', terrainSlope, {
      category: 'Körper', // i18n-ignore – API category
      title: 'terrain.slope.apiTitle',
      signature: 's3d.terrainSlope(terrain, from, to, { width, side, fence })',
      returns: 'api.returns.gruppe',
      description: 'terrain.slope.apiDescription',
      example:
        'const land = s3d.terrain([0, 0, 0], 40, 30, { hills: 3, seed: 3 });\ns3d.terrainSlope(land, [8, 15, 0.5], [32, 15, 4], { width: 6, side: 3, fence: [[0, 18, 0], [40, 18, 0]] });',
    });

    context.script.extend('terrainScatter', terrainScatter, {
      category: 'Körper', // i18n-ignore – API category
      title: 'terrain.scatter.apiTitle',
      signature: 's3d.terrainScatter(terrain, group | [groups] | null, { at, radius, spacing, seed })',
      returns: 'api.returns.gruppe',
      description: 'terrain.scatter.apiDescription',
      example:
        'const land = s3d.terrain([0, 0, 0], 60, 40, { hills: 5, seed: 3 });\ns3d.terrainScatter(land, null, { at: [20, 20, 0], radius: 12, spacing: 3 });',
    });

    context.script.extend('terrainView', terrainView, {
      category: 'Körper', // i18n-ignore – API category
      title: 'terrain.view.apiTitle',
      signature: "s3d.terrainView(terrain, { view: 'top' | 'around', angle })",
      returns: 'api.returns.gruppe',
      description: 'terrain.view.apiDescription',
      example:
        "const land = s3d.terrain([0, 0, 0], 60, 40, { hills: 6, seed: 2 });\ns3d.terrainView(land, { view: 'around', angle: 135 });",
    });

    context.script.extend('terrainPhoto', terrainPhoto, {
      category: 'Körper', // i18n-ignore – API category
      title: 'terrain.photo.apiTitle',
      signature: 's3d.terrainPhoto(terrain, source)',
      returns: 'api.returns.gruppe',
      description: 'terrain.photo.apiDescription',
      example: "const land = s3d.terrain([0, 0, 0], 60, 40, { hills: 4, seed: 2 });\ns3d.terrainPhoto(land, 'Gras');",
    });

    context.script.extend('terrainAt', terrainAt, {
      category: 'Körper', // i18n-ignore – API category
      title: 'terrain.place.apiTitle',
      signature: "s3d.terrainAt(lat, lon, { size, name }) · s3d.terrainAt('address', { size, name })",
      returns: 'api.returns.gruppe',
      description: 'terrain.place.apiDescription',
      example:
        "// the Zugspitze, 3 km round\ns3d.terrainAt(47.4211, 10.9863, { size: 3000 });\n// or by its address\ns3d.terrainAt('Marienplatz, München', { size: 500 });",
    });

    context.script.extend('terrainMap', terrainMap, {
      category: 'Körper', // i18n-ignore – API category
      title: 'terrain.map.apiTitle',
      signature: "s3d.terrainMap(terrain, 'photo' | 'map')",
      returns: 'api.returns.gruppe',
      description: 'terrain.map.apiDescription',
      example: "const land = s3d.terrainAt(47.4211, 10.9863, { size: 3000 });\ns3d.terrainMap(land, 'photo');",
    });

    context.script.extend('terrainBuildings', terrainBuildings, {
      category: 'Körper', // i18n-ignore – API category
      title: 'terrain.buildings.apiTitle',
      signature: 's3d.terrainBuildings(terrain)',
      returns: 'api.returns.gruppe',
      description: 'terrain.buildings.apiDescription',
      example: 'const land = s3d.terrainAt(48.1374, 11.5755, { size: 600 });\ns3d.terrainBuildings(land);',
    });

    // switching the plugin off in the middle of sculpting drops the unsaved session
    context.onDispose(() => {
      if (session()) {
        discardTerrain();
      }
    });
  },
};

export default terrainPlugin;
