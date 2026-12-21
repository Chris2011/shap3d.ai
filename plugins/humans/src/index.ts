// Humans for Shap3D.ai (a rebuild of MPFB, steps 1–2): a whole person in one click from MakeHuman's CC0 base mesh and
// targets – gender, age, muscle, weight, height, proportions and origin on sliders, a random one, 313 detail sliders
// of face, body and limbs, MakeHuman's .mhm files, and s3d.human() / s3d.humanRebuild() / s3d.humanMhm() for scripts. No MakeHuman code – its data formats only.
import type { S3dPlugin } from '../../../src/plugins/types';
import S3dHumansPanel from './S3dHumansPanel.vue';
import {
  human,
  humanHair,
  humanLook,
  humanMhm,
  humanMuscles,
  humanProxy,
  humanRebuild,
  humanRig,
  humanTarget,
  humanToMhm,
  humanWear,
  loadHumanData,
} from './build';
import { animationFormat } from './skeleton';
import { humanAnatomy } from './anatomy';
import { humanPose } from './poses';
import { humanExpression, humanSpeak } from './expressions';
import { humanHairSwing } from './hairSwing';
import { humanIk } from './ikTargets';
import { ANATOMY_TOOL_ID, createAnatomyTool } from './anatomyTool';
import { humanFbx, humanGlb } from './exportGlb';
import { bindSkins, forgetSkins } from './skins';
import { humanLibrary } from './library';
import { MESSAGES, useRuntime } from './runtime';
import { injectStyles } from './styles';
// its icon – docs/icon.svg, which the plugin catalog and portal show too
import PLUGIN_ICON from '../docs/icon.svg?raw';

const humansPlugin: S3dPlugin = {
  id: 'humans',
  name: 'humans.plugin.name',
  version: '1.25.0',
  author: 'Shap3D.ai',
  icon: PLUGIN_ICON,
  description: 'humans.plugin.description',
  messages: MESSAGES,

  activate(context) {
    useRuntime(context);
    context.onDispose(injectStyles());
    // the body data is read now, so the first human comes without waiting
    loadHumanData().catch(() => {});
    // the skeleton is written in the Animation plugin's format; the body bends with it whenever the model changes
    context.onDispose(context.data.formats.register(animationFormat));
    context.onDispose(context.vue.watch(() => context.editor.ui.revision, bindSkins));
    context.onDispose(forgetSkins);
    bindSkins();
    context.panels.register({ id: 'panel', label: 'humans.plugin.name', component: S3dHumansPanel, icon: 'person' });
    context.tools.register({ id: 'anatomy', name: 'humans.anatomy.tool', icon: 'person', create: createAnatomyTool });
    context.commands.register({
      id: 'anatomy',
      label: 'humans.anatomy.tool',
      icon: 'person',
      run: () => context.editor.setTool(ANATOMY_TOOL_ID),
    });
    context.script.extend('human', human, {
      category: 'Plugins',
      signature:
        's3d.human({ gender, age | years, muscle, weight, height, proportions, african, asian, caucasian, modifiers, rig }, { at, name })',
      description: 'humans.script.human',
      example: 's3d.human({ gender: 1, years: 40, muscle: 0.7, height: 0.8 }, { at: [0, 0, 0] });',
    });
    context.script.extend('humanRebuild', humanRebuild, {
      category: 'Plugins',
      signature: 's3d.humanRebuild(instanceId, { gender, age | years, …, modifiers })',
      description: 'humans.script.rebuild',
      example: 'const person = s3d.human({});\ns3d.humanRebuild(person.inst.id, { weight: 0.8 });',
    });
    context.script.extend('humanMhm', humanMhm, {
      category: 'Plugins',
      signature: 's3d.humanMhm(text, { at, name })',
      description: 'humans.script.mhm',
      example: "s3d.humanMhm('version v1.1.1\\nmodifier macrodetails/Gender 1.000000\\nmodifier head/head-age-decr|incr 0.500000');",
    });
    context.script.extend('humanToMhm', humanToMhm, {
      category: 'Plugins',
      signature: 's3d.humanToMhm(instanceId)',
      description: 'humans.script.toMhm',
      example: 'const person = s3d.human({ years: 60 });\nconsole.log(s3d.humanToMhm(person.inst.id));',
    });
    context.script.extend('humanLibrary', humanLibrary, {
      category: 'Plugins',
      signature: "s3d.humanLibrary(kind?: 'clothes' | 'hair' | 'skin' | 'target' | 'pose' | 'model' | …)",
      description: 'humans.script.library',
      example: "for (const asset of s3d.humanLibrary('hair')) console.log(asset.title, asset.license, asset.author);",
    });
    context.script.extend('humanLook', humanLook, {
      category: 'Plugins',
      signature:
        "s3d.humanLook(instanceId, { skin, eyes: 'blue' | 'green' | 'grey' | 'hazel' | 'amber' | 'dark' | 'brown' | libraryId, makeup: [{ id, strength }] })",
      description: 'humans.script.look',
      example: "const person = s3d.human({ years: 30 });\ns3d.humanLook(person.inst.id, { eyes: 'green' });",
    });
    context.script.extend('humanWear', humanWear, {
      category: 'Plugins',
      signature: 's3d.humanWear(instanceId, [libraryId, …])',
      description: 'humans.script.wear',
      example:
        "const person = s3d.human({ years: 30 });\ns3d.humanWear(person.inst.id, s3d.humanLibrary('hair').slice(0, 1).map((asset) => asset.id));",
    });
    context.script.extend('humanRig', humanRig, {
      category: 'Plugins',
      signature: 's3d.humanRig(instanceId, on = true)',
      description: 'humans.script.rig',
      example:
        "const person = s3d.human({ years: 30, rig: true });\ns3d.animatePose(person, 'Wave', { bones: { 'upperarm01.L': [0, 0, -70] }, frame: 1 });",
    });
    context.script.extend('humanMuscles', humanMuscles, {
      category: 'Plugins',
      signature: 's3d.humanMuscles(instanceId, on = true)',
      description: 'humans.script.muscles',
      returns: '{ ta, english, region, side, from, to, length }[]',
      example:
        'const person = s3d.human({ years: 30, rig: true });\nfor (const muscle of s3d.humanMuscles(person.inst.id)) console.log(muscle.ta, muscle.side, muscle.length);',
    });
    context.script.extend('humanFbx', humanFbx, {
      category: 'Plugins',
      signature: 's3d.humanFbx(instanceId)',
      description: 'humans.script.fbx',
      returns: 'number',
      example: 'const person = s3d.human({ years: 30, rig: true });\ns3d.humanFbx(person.inst.id);',
    });
    context.script.extend('humanGlb', humanGlb, {
      category: 'Plugins',
      signature: 's3d.humanGlb(instanceId)',
      description: 'humans.script.glb',
      returns: 'number',
      example:
        "const person = s3d.human({ years: 30, rig: true });\ns3d.humanExpression(person.inst.id, 'smile', { frame: 1 });\ns3d.humanGlb(person.inst.id);",
    });
    context.script.extend('humanAnatomy', humanAnatomy, {
      category: 'Plugins',
      signature:
        "s3d.humanAnatomy(region?: 'skull' | 'ear' | 'hyoid' | 'spine' | 'thorax' | 'shoulder' | 'arm' | 'hand' | 'pelvis' | 'leg' | 'foot')",
      description: 'humans.script.anatomy',
      example:
        "const { bones, joints } = s3d.humanAnatomy('leg');\nfor (const joint of joints) console.log(joint.ta, joint.kind, JSON.stringify(joint.limits ?? {}));",
    });
    context.script.extend('humanPose', humanPose, {
      category: 'Plugins',
      signature: 's3d.humanPose(instanceId, libraryId | bvhText, { name, frame, all, at })',
      description: 'humans.script.pose',
      example:
        "const person = s3d.human({ years: 30, rig: true });\nconst pose = s3d.humanLibrary('pose')[0];\nif (pose) s3d.humanPose(person.inst.id, pose.id, { frame: 1 });",
    });
    context.script.extend('humanExpression', humanExpression, {
      category: 'Plugins',
      signature:
        "s3d.humanExpression(instanceId, 'smile' | 'laugh' | 'surprised' | 'angry' | 'sad' | 'kiss' | 'wink' | 'neutral' | libraryId | mhposeText | { unit: weight }, { strength, name, frame })",
      description: 'humans.script.expression',
      example:
        "const person = s3d.human({ years: 30, rig: true });\ns3d.humanExpression(person.inst.id, 'smile', { frame: 1 });\ns3d.humanExpression(person.inst.id, 'surprised', { frame: 24 });",
    });
    context.script.extend('humanIk', humanIk, {
      category: 'Plugins',
      signature: 's3d.humanIk(instanceId, on = true)',
      description: 'humans.script.ik',
      returns: '{ name, at }[]',
      example:
        "s3d.animateScene({ fps: 24, start: 1, end: 48 });\nconst person = s3d.human({ years: 30, rig: true });\nconst [hand] = s3d.humanIk(person.inst.id);\ns3d.animateKeys(hand.name, 'z', [[1, hand.at[2]], [48, hand.at[2] + 0.6]]);\ns3d.animatePlay({ frame: 48 });",
    });
    context.script.extend('humanSpeak', humanSpeak, {
      category: 'Plugins',
      signature: 's3d.humanSpeak(instanceId, text, { frame, rate, strength })',
      description: 'humans.script.speak',
      returns: 'number',
      example:
        "s3d.animateScene({ fps: 24, start: 1, end: 72 });\nconst person = s3d.human({ years: 30, rig: true });\nconst last = s3d.humanSpeak(person.inst.id, 'Hello, how are you?', { frame: 1 });\ns3d.animatePlay({ frame: 1 });",
    });
    context.script.extend('humanProxy', humanProxy, {
      category: 'Plugins',
      signature: 's3d.humanProxy(instanceId, libraryId | null)',
      description: 'humans.script.proxy',
      example: "const person = s3d.human({});\nconst low = s3d.humanLibrary('proxy')[0];\nif (low) s3d.humanProxy(person.inst.id, low.id);",
    });
    context.script.extend('humanHair', humanHair, {
      category: 'Plugins',
      signature:
        "s3d.humanHair(instanceId, { style: 'buzz' | 'short' | 'bob' | 'long' | 'curly' | 'ponytail' | 'bald', colour, length, curl, volume, fringe, beard: '' | 'stubble' | 'moustache' | 'goatee' | 'full', beardLength, brows } | null)",
      description: 'humans.script.hair',
      example:
        "const person = s3d.human({ gender: 0, years: 30 });\ns3d.humanHair(person.inst.id, { style: 'ponytail', colour: '#6a4126', length: 0.4, brows: 0.4 });\nconst man = s3d.human({ gender: 1, years: 40 }, { at: [1, 0, 0] });\ns3d.humanHair(man.inst.id, { style: 'short', beard: 'full', beardLength: 0.04, brows: 0.6 });",
    });
    context.script.extend('humanHairSwing', humanHairSwing, {
      category: 'Plugins',
      signature: 's3d.humanHairSwing(instanceId, { softness = 0.5 } | null)',
      description: 'humans.script.hairSwing',
      returns: 'number',
      example:
        "s3d.animateScene({ fps: 24, start: 1, end: 48 });\nconst person = s3d.human({ gender: 0, years: 25, rig: true, hair: { style: 'ponytail' } });\ns3d.animatePose(person, 'Left', { bones: { head: [0, 0, 50] }, frame: 1 });\ns3d.animatePose(person, 'Right', { bones: { head: [0, 0, -50] }, frame: 14 });\ns3d.humanHairSwing(person.inst.id, { softness: 0.6 });\ns3d.animatePlay({ frame: 1 });",
    });
    context.script.extend('humanTarget', humanTarget, {
      category: 'Plugins',
      signature: 's3d.humanTarget(instanceId, libraryId, amount = 1)',
      description: 'humans.script.target',
      returns: 'number',
      example:
        "const person = s3d.human({});\nconst shape = s3d.humanLibrary('target')[0];\nif (shape) s3d.humanTarget(person.inst.id, shape.id, 0.6);",
    });
  },
};

export default humansPlugin;
