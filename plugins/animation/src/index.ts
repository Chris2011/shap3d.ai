// Animation for Shap3D.ai – keyframes over time, like Blender's, for making films of the model.
// - keys on groups and components (place, turn, scale, visibility, colour, opacity), material colours, cameras
//   (position, target, lens), the sun and lights; the I key and auto-keying
// - a timeline under the 3D view: playing, scrubbing, frame rate and range, a dope sheet and a graph editor with
//   constant, linear, Bézier and eased curves and handles to drag
// - paths (a group follows another group's edges), look-at, parents through the group hierarchy, cameras with shots
// - rendering at a fixed frame rate as a video (MediaRecorder) or a PNG sequence – the model is not changed
// - rigs: bones are groups inside each other, joints with limits, a Pose tool, stored and mirrored poses
// Scripts: s3d.animate(), s3d.animateKeys(), s3d.animatePath(), s3d.animateLookAt(), s3d.animateCamera(), …
import type { Instance } from '../../../src/core/model';
import type { S3dPlugin } from '../../../src/plugins/types';
import { watch } from 'vue';
import S3dAnimExplode from './S3dAnimExplode.vue';
import S3dAnimGuide from './S3dAnimGuide.vue';
import S3dAnimPanel from './S3dAnimPanel.vue';
import S3dAnimRendering from './S3dAnimRendering.vue';
import S3dAnimTimeline from './S3dAnimTimeline.vue';
import { OBJECT_FORMAT, SCENE_FORMAT, validObjectAnimation, validSceneAnimation } from './data';
import { DEMOS } from './demos';
import { drawAnimation } from './drawing';
import { sceneExplode } from './explode';
import { applyExplode, captureExplode, refreshExplode, resetExplode, showExplode } from './exploding';
import { addCamera, keySelected, selectedInstances } from './keying';
import { GUIDE_PANEL, JOINT_TOOL_ID, MODE, PANEL, POSE_TOOL_ID } from './names';
import { connect, exportedMotion, jumpTo, setFrame, setLookThrough, togglePlay } from './player';
import { applyRecipe } from './recipes';
import { cancelRender, renderAnimation } from './render';
import { keyWhatIsMeant } from './rig';
import { createJointTool, createPoseTool } from './rigTools';
import { MESSAGES, useRuntime } from './runtime';
import {
  onScriptRequest,
  scriptAnimate,
  scriptBone,
  scriptCamera,
  scriptClear,
  scriptClip,
  scriptKeys,
  scriptLight,
  scriptLookAt,
  scriptMaterial,
  scriptPath,
  scriptPlay,
  scriptRender,
  scriptRigPose,
  scriptSample,
  scriptIk,
  scriptShape,
  scriptSkin,
  scriptScene,
  scriptExplode,
  scriptShot,
  scriptSun,
  takeScriptRequest,
} from './script';
import { useAnimationState } from './state';
import { injectStyles } from './styles';
// its icon – docs/icon.svg, which the plugin catalog and portal show too
import ICON from '../docs/icon.svg?raw';

/** is the user typing into a field (the I key is a letter then)? */
const typing = (event: KeyboardEvent) => {
  const target = event.target as HTMLElement | null;
  return (
    !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
  );
};

/** a bone: a slim diamond with a ring at its joint */
const JOINT_ICON =
  '<path d="M6 18l3-6 9-6-6 9z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="6" cy="18" r="2.2" fill="currentColor"/>';
/** a figure with a raised arm */
/** four parts of a block pulled apart from its middle, with arrows outwards */
const EXPLODE_ICON =
  '<rect x="3" y="3" width="6" height="6" rx="1" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="15" y="3" width="6" height="6" rx="1" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="3" y="15" width="6" height="6" rx="1" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="15" y="15" width="6" height="6" rx="1" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 12l-1.6-1.6M12 12l1.6-1.6M12 12l-1.6 1.6M12 12l1.6 1.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>';

const POSE_ICON =
  '<circle cx="12" cy="5" r="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 8v7M12 15l-3 6M12 15l3 6M12 10l-5 2M12 10l5-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>';

const plugin: S3dPlugin = {
  id: 'animation',
  name: 'animation.plugin.name',
  version: '1.12.0',
  author: 'Shap3D.ai',
  icon: ICON,
  description: 'animation.plugin.description',
  messages: MESSAGES,

  activate(context) {
    useRuntime(context);
    const state = useAnimationState();
    context.onDispose(injectStyles());
    context.icons.register('animation', ICON);
    context.icons.register('animation-joint', JOINT_ICON);
    context.icons.register('animation-pose', POSE_ICON);
    context.icons.register('animation-explode', EXPLODE_ICON);

    // the formats of the animation, so other plugins can read and write it without this one
    context.data.formats.register({ ...OBJECT_FORMAT, label: 'animation.plugin.name', validate: validObjectAnimation });
    context.data.formats.register({ ...SCENE_FORMAT, label: 'animation.plugin.name', validate: validSceneAnimation });

    context.panels.register({
      id: PANEL,
      label: 'animation.panel.title',
      icon: 'animation',
      width: 320,
      component: S3dAnimPanel,
      tile: 'last',
      inMode: true,
    });
    context.panels.register({
      id: GUIDE_PANEL,
      label: 'animation.guide.title',
      icon: 'animation',
      width: 320,
      component: S3dAnimGuide,
      tile: 'last',
      inMode: true,
    });
    // the exploded view works outside the animation mode too: a tile there, in the animation mode's bar and a command (menu Plugins, palette)
    context.panels.register({
      id: 'explode',
      label: 'animation.explode.title',
      icon: 'animation-explode',
      width: 300,
      component: S3dAnimExplode,
    });
    // after an edit the parts are shown apart from where they are now; when an undo brought back copies, they go back
    context.onDispose(
      watch(
        () => context.editor.ui.revision,
        () => refreshExplode(context),
      ),
    );
    context.onDispose(() => resetExplode(context));
    // apps before 0.41.0 do not have it
    context.display.scenes?.({ capture: captureExplode, apply: (value) => applyExplode(context, value) });
    context.tools.register({
      id: 'joint',
      name: 'animation.tools.joint',
      icon: 'animation-joint',
      create: (editor) => createJointTool(editor),
    });
    context.tools.register({
      id: 'pose',
      name: 'animation.tools.pose',
      icon: 'animation-pose',
      create: (editor) => createPoseTool(editor),
    });
    context.ui.addWindow(S3dAnimTimeline);
    context.ui.addWindow(S3dAnimRendering);

    // the animation mode: the 3D view with the timeline, the tools that move things and only the panels it needs
    context.modes.register({
      id: MODE,
      label: 'animation.mode',
      icon: 'animation',
      tools: ['select', POSE_TOOL_ID, JOINT_TOOL_ID, 'move', 'rotate', 'scale', 'line', 'arc2', 'eraser', 'orbit', 'pan', 'zoom', 'tape'],
      panels: [`animation.${GUIDE_PANEL}`, `animation.${PANEL}`, 'animation.explode', 'entityinfo', 'outliner'],
      // the first time the guide, then the Animation panel
      enter: () => {
        state.timeline = true;
        const seen = context.storage.get('guideSeen', false);
        context.panels.open(seen ? PANEL : GUIDE_PANEL);
        context.storage.set('guideSeen', true);
      },
      leave: () => {
        state.timeline = false;
      },
    });
    context.overlay.draw((overlay) => drawAnimation(overlay));
    context.onDispose(connect());
    context.onDispose(cancelRender);

    // I keys the selected groups – else the bones just posed, else the camera (only while something is animated or in the mode)
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || typing(event) || context.editor.ui.dialog || context.workspaces.active()) {
        return;
      }
      if (event.key.toLowerCase() !== 'i' || event.shiftKey) {
        return;
      }
      if (context.editor.tool.busy()) {
        return;
      }
      event.preventDefault();
      keyWhatIsMeant();
    };
    window.addEventListener('keydown', onKey);
    context.onDispose(() => window.removeEventListener('keydown', onKey));

    // apps before 0.36.0 do not have it
    context.display.motion?.(exportedMotion());

    // what a script asked for once it is done: a frame, playing, the camera, a render
    onScriptRequest(() => {
      const request = takeScriptRequest();
      if (request.frame !== undefined) {
        setFrame(request.frame, { camera: request.lookThrough ?? state.lookThrough });
      }
      if (request.lookThrough !== undefined) {
        setLookThrough(request.lookThrough);
      }
      if (request.play) {
        togglePlay();
      }
      if (request.render) {
        const editor = context.editor;
        void renderAnimation({
          kind: request.render,
          width: request.width ?? editor.viewer.width,
          height: request.height ?? editor.viewer.height,
          overlay: true,
        });
      }
    });

    for (const demo of DEMOS) {
      context.script.addExample({
        id: demo.id,
        name: `animation.demos.${demo.id}.name`,
        description: `animation.demos.${demo.id}.description`,
        code: demo.code,
      });
    }
    const extend = (name: string, implementation: Parameters<typeof context.script.extend>[1], signature: string, example: string) =>
      context.script.extend(name, implementation, {
        category: 'Plugins',
        signature,
        description: `animation.script.${name}`,
        example,
      });
    extend(
      'animate',
      scriptAnimate,
      's3d.animate(group, { frame, at: [x, y, z], rotate: [rx, ry, rz], scale, visible, color, opacity, interp, here, pivot })',
      'const box = s3d.box([0, 0, 0], 1, 1, 1);\ns3d.animate(box, { frame: 1, at: [0.5, 0.5, 0.5] });\ns3d.animate(box, { frame: 48, at: [4, 0.5, 0.5], rotate: [0, 0, 180] });',
    );
    extend(
      'animateKeys',
      scriptKeys,
      "s3d.animateKeys(group | 'sun' | { camera } | { light } | { material }, channel, [[frame, value, interp?], …], { interp, cycle })",
      "s3d.animateKeys(wheel, 'ry', [[1, 0], [25, 360]], { interp: 'linear', cycle: true });",
    );
    extend(
      'animatePath',
      scriptPath,
      "s3d.animatePath(group, pathGroup, { from, to, follow, axis: '+x' | '-x' | '+y' | '-y', interp })",
      "const road = s3d.group('Road', () => s3d.polyline([[0, 0, 0], [5, 2, 0], [10, 0, 0]]));\ns3d.animatePath(car, road, { from: 1, to: 96 });",
    );
    extend(
      'animateLookAt',
      scriptLookAt,
      's3d.animateLookAt(group, target | null, { axis })',
      "s3d.animateLookAt(head, ball, { axis: '-y' });",
    );
    extend(
      'animateCamera',
      scriptCamera,
      's3d.animateCamera({ name, frame, position, target, lens, lookAt, path, follow, interp })',
      "s3d.animateCamera({ name: 'Wide', frame: 1, position: [-8, -8, 5], target: [0, 0, 1], lens: 35 });",
    );
    extend(
      'explode',
      (_api: unknown, group: { inst?: Instance } | undefined, amount = 1, options: { scene?: string } = {}) => {
        if (!group?.inst) {
          throw new Error(context.i18n.t('animation.explode.noGroup'));
        }
        if (options.scene !== undefined) {
          const scene = context.editor.model.scenes.find((candidate) => candidate.name === options.scene);
          if (!scene) {
            throw new Error(context.i18n.t('animation.explode.noScene', { name: options.scene }));
          }
          const kept = sceneExplode({ amount: Number(amount), parts: [...group.inst.definition.entities.instances.keys()] });
          scene.pluginData = { ...scene.pluginData, animation: kept };
          return group;
        }
        context.editor.select([{ kind: 'instance', id: group.inst.id }]);
        // after the script's step – its end puts shown parts back
        requestAnimationFrame(() => showExplode(context, Number(amount)));
        return group;
      },
      's3d.explode(group, amount, { scene })',
      "const box = s3d.group('Box', () => { s3d.box([0, 0, 0], 1, 1, 0.5); s3d.box([0, 0, 0.5], 1, 1, 0.1); });\ns3d.explode(box, 0.6);\ns3d.scene('Apart', { view: 'iso' });\ns3d.explode(box, 1, { scene: 'Apart' });",
    );
    extend(
      'animateExplode',
      scriptExplode,
      's3d.animateExplode(group, { frame, to, amount })',
      "const box = s3d.group('Box', () => { s3d.box([0, 0, 0], 1, 1, 0.5); s3d.box([0, 0, 0.5], 1, 1, 0.1); });\ns3d.animateExplode(box, { frame: 1, to: 25 });\ns3d.animateExplode(box, { frame: 49, to: 73, amount: 0 });",
    );
    extend('animateShot', scriptShot, 's3d.animateShot({ frame, camera, name })', "s3d.animateShot({ frame: 49, camera: 'Close-up' });");
    extend(
      'animateSun',
      scriptSun,
      's3d.animateSun({ frame, hour, daylight, interp })',
      's3d.animateSun({ frame: 1, hour: 7 });\ns3d.animateSun({ frame: 120, hour: 19 });',
    );
    extend(
      'animateLight',
      scriptLight,
      "s3d.animateLight({ name, kind: 'point' | 'spot', frame, position, target, intensity, color, range, angle, shadow })",
      "s3d.animateLight({ name: 'Lamp', frame: 1, position: [0, 0, 3], intensity: 0 });\ns3d.animateLight({ name: 'Lamp', frame: 24, intensity: 2 });\ns3d.animateLight({ name: 'Spot', kind: 'spot', frame: 1, position: [0, 0, 5], angle: 10 });\ns3d.animateLight({ name: 'Spot', frame: 24, angle: 45 });",
    );
    extend(
      'animateMaterial',
      scriptMaterial,
      's3d.animateMaterial(name, { frame, color, opacity, interp })',
      "s3d.animateMaterial('Glas', { frame: 1, opacity: 0.1 });\ns3d.animateMaterial('Glas', { frame: 48, opacity: 0.8 });",
    );
    extend('animateScene', scriptScene, 's3d.animateScene({ fps, start, end })', 's3d.animateScene({ fps: 30, start: 1, end: 150 });');
    extend(
      'animatePlay',
      scriptPlay,
      's3d.animatePlay({ frame, play, lookThrough })',
      's3d.animatePlay({ frame: 1, play: true, lookThrough: true });',
    );
    extend(
      'animateRender',
      scriptRender,
      "s3d.animateRender({ kind: 'video' | 'png', width, height })",
      "s3d.animateRender({ kind: 'video', width: 1280, height: 720 });",
    );
    extend(
      'animateBone',
      scriptBone,
      "s3d.animateBone(group, { head: [x, y, z], tail: [x, y, z], name, limits: { rx: [min, max], ry, rz }, axes: [rx, ry, rz], side: 'L' | 'R', mirror })",
      "s3d.animateBone(shin, { head: [0.1, 0, 0.5], tail: [0.1, 0, 0.08], name: 'shin.L', limits: { rx: [0, 140], ry: [0, 0], rz: [0, 0] } });",
    );
    extend(
      'animatePose',
      scriptRigPose,
      's3d.animatePose(rig, name, { bones: { boneName: [rx, ry, rz] }, frame, interp })',
      "s3d.animatePose(puppet, 'Wave', { bones: { 'upperarm.L': [0, 0, 150] } });\ns3d.animatePose(puppet, 'Wave', { frame: 24 });",
    );
    extend(
      'animateSample',
      scriptSample,
      's3d.animateSample(rig)',
      "const { fps, frames } = s3d.animateSample('Puppet');\nconsole.log(fps, frames.length, Object.keys(frames[0]).join(', '));",
    );
    extend(
      'animateIk',
      scriptIk,
      's3d.animateIk(rig, name, { tip, length, target, pole, weight, frame, interp, remove })',
      "s3d.animateIk(puppet, 'arm.L', { tip: 'forearm.L', length: 2, target: 'Hand target', pole: 'Elbow pole' });\ns3d.animateIk(puppet, 'arm.L', { weight: 0, frame: 1 });\ns3d.animateIk(puppet, 'arm.L', { weight: 1, frame: 24 });",
    );
    extend(
      'animateShape',
      scriptShape,
      's3d.animateShape(group, name, { move, amount, frame, interp, remove })',
      "s3d.animateShape(face, 'Smile', { move: (x, y, z) => [x * 1.1, y, z + Math.abs(x) * 0.2] });\ns3d.animateShape(face, 'Smile', { amount: 0, frame: 1 });\ns3d.animateShape(face, 'Smile', { amount: 1, frame: 24 });",
    );
    extend(
      'animateClip',
      scriptClip,
      's3d.animateClip(group, name?, { add, copy, rename, remove, blend, frames, onward })',
      "const { clips, shown } = s3d.animateClip('Fox');\nconsole.log(shown, clips.join(', '));\ns3d.animateClip('Fox', clips.at(-1));\ns3d.animateClip('Fox', 'Sleep', { add: true });\ns3d.animateClip('Fox', 'Walk', { blend: 'Run', frames: 12 });",
    );
    extend('animateSkin', scriptSkin, 's3d.animateSkin(group, on)', 's3d.animateSkin(sleeve);');
    extend('animateClear', scriptClear, 's3d.animateClear(group?)', 's3d.animateClear();');

    const keywords = 'animation keyframe timeline film video movie camera blender animieren schlüsselbild zeitleiste'; // i18n-ignore – search words
    context.commands.register({
      id: 'play',
      label: 'animation.commands.play',
      icon: 'animation',
      keywords,
      run: () => togglePlay(),
    });
    context.commands.register({ id: 'start', label: 'animation.commands.start', icon: 'animation', run: () => jumpTo('start') });
    context.commands.register({
      id: 'timeline',
      label: 'animation.commands.timeline',
      icon: 'animation',
      keywords,
      checked: () => state.timeline,
      run: () => {
        state.timeline = !state.timeline;
      },
    });
    context.commands.register({
      id: 'open',
      label: 'animation.commands.open',
      icon: 'animation',
      keywords,
      run: () => {
        context.modes.open(MODE);
        context.panels.open(PANEL);
      },
    });
    context.commands.register({
      id: 'guide',
      label: 'animation.commands.guide',
      icon: 'animation',
      keywords: 'guide tutorial help how animation anleitung hilfe', // i18n-ignore – search words
      run: () => {
        context.modes.open(MODE);
        context.panels.open(GUIDE_PANEL);
      },
    });
    context.commands.register({
      id: 'key',
      label: 'animation.commands.key',
      icon: 'animation',
      shortcut: 'I',
      run: () => keyWhatIsMeant(),
    });
    context.commands.register({
      id: 'autokey',
      label: 'animation.commands.autoKey',
      icon: 'animation',
      checked: () => state.autoKey,
      run: () => {
        state.autoKey = !state.autoKey;
      },
    });
    context.commands.register({ id: 'camera', label: 'animation.commands.camera', icon: 'animation', run: () => void addCamera() });
    context.commands.register({
      id: 'look',
      label: 'animation.commands.lookThrough',
      icon: 'animation',
      checked: () => state.lookThrough,
      run: () => setLookThrough(!state.lookThrough),
    });
    context.commands.register({
      id: 'render',
      label: 'animation.commands.render',
      icon: 'animation',
      keywords,
      run: () => void renderAnimation({ kind: 'video', width: 1280, height: 720, overlay: true }),
    });
    // shows the frame a screenshot asked for, the timeline and the panel – for the README pictures
    context.commands.register({
      id: 'shot',
      label: 'animation.commands.shot',
      icon: 'animation',
      run: () => {
        state.timeline = true;
        context.panels.open(PANEL);
        // a camera the script looks through wins over the screenshot's own
        setFrame(state.frame, { camera: state.lookThrough });
      },
    });

    // groups selected: key them or give them a ready-made movement from the context menu
    const groupsSelected = () => selectedInstances().length > 0;
    context.ui.addContextMenuEntry({ label: 'animation.commands.key', when: groupsSelected, run: () => void keySelected() });
    context.ui.addContextMenuEntry({
      label: 'animation.recipes.spin.name',
      when: groupsSelected,
      run: () => applyRecipe('spin', selectedInstances()),
    });
  },
};

export default plugin;
