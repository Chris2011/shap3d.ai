// Humans for Shap3D.ai (a rebuild of MPFB, step 1): a whole person in one click from MakeHuman's CC0 base mesh and
// macro targets – gender, age, muscle, weight, height, proportions and origin on sliders, a random one, and
// s3d.human() / s3d.humanRebuild() for scripts. No MakeHuman code – its data formats only.
import type { S3dPlugin } from '../../../src/plugins/types';
import S3dHumansPanel from './S3dHumansPanel.vue';
import { human, humanRebuild, loadHumanData } from './build';
import { MESSAGES, useRuntime } from './runtime';
import { injectStyles } from './styles';
// its icon – docs/icon.svg, which the plugin catalog and portal show too
import PLUGIN_ICON from '../docs/icon.svg?raw';

const humansPlugin: S3dPlugin = {
  id: 'humans',
  name: 'humans.plugin.name',
  version: '1.0.0',
  author: 'Shap3D.ai',
  icon: PLUGIN_ICON,
  description: 'humans.plugin.description',
  messages: MESSAGES,

  activate(context) {
    useRuntime(context);
    context.onDispose(injectStyles());
    // the body data is read now, so the first human comes without waiting
    loadHumanData().catch(() => {});
    context.panels.register({ id: 'panel', label: 'humans.plugin.name', component: S3dHumansPanel, icon: 'person' });
    context.script.extend('human', human, {
      category: 'Plugins',
      signature: 's3d.human({ gender, age | years, muscle, weight, height, proportions, african, asian, caucasian }, { at, name })',
      description: 'humans.script.human',
      example: 's3d.human({ gender: 1, years: 40, muscle: 0.7, height: 0.8 }, { at: [0, 0, 0] });',
    });
    context.script.extend('humanRebuild', humanRebuild, {
      category: 'Plugins',
      signature: 's3d.humanRebuild(instanceId, { gender, age | years, … })',
      description: 'humans.script.rebuild',
      example: 'const person = s3d.human({});\ns3d.humanRebuild(person.inst.id, { weight: 0.8 });',
    });
  },
};

export default humansPlugin;
