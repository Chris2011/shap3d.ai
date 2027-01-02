import * as THREE from 'three';
import * as Vue from 'vue';
import { defineComponent, h, onMounted, onBeforeUnmount, shallowRef, watch } from 'vue';
import { Tool, type Editor } from '../engine/editor';
import { PointTool } from '../tools/base';
import { COMMANDS, runCommand, download, importFile } from '../engine/commands';
import { TOOL_INFO, TOOL_SHORTCUTS, PLUGIN_TOOLS } from '../engine/setup';
import { addPanel, openPanel, showPanel, PANEL_INFO } from '../components/panelState';
import { registerIcon } from '../components/iconRegistry';
import { PLUGIN_EXTENSIONS, ScriptApi, runScript } from '../scripting/api';
import { runMeshJob } from '../scripting/meshJobs';
import { isPreparedMesh, unpackInto, type PreparedMesh } from '../scripting/preparedMesh';
import { API_CATALOG } from '../scripting/catalog';
import { PLUGIN_EXAMPLES } from '../scripting/examples';
import { registerImporter } from './fileFormats';
import { newId, type Entities, type Instance } from '../core/model';
import { buildMesh } from '../scripting/mesh';
import { registerScriptLanguage, registerBeforeRun } from '../scripting/languages';
import { useScripts } from '../composables/useScripts';
import { putPluginFile, getPluginFile, removePluginFile, clearPluginFiles, listPluginFiles, type PluginAssets } from './assetStore';
import {
  addContextMenuEntry,
  addMode,
  addPluginWindow,
  addStatusBarItem,
  addTopBarButton,
  addWorkspace,
  modeState,
  switchView,
  workspaceState,
} from './uiExtensions';
import { renderViewImage, renderViewLines } from '../engine/viewRender';
import { sceneExtras } from '../engine/scenes';
import { drillHolesAt } from '../engine/commands/holes';
import { registerShaderResolver, registerSurfaceShader } from '../engine/surfaceShaders';
import { swatchStyle } from '../utils/materialSwatch';
import { registerCodeFormat } from '../scripting/codeExport';
import { argumentKey, registerCompletionValues, registerLanguageCompletions } from '../scripting/completion';
import type { Disposer, PluginContext, PluginMesh, PluginMeshOptions, PluginPanel } from './types';
import { dataFormat, onDataChange, readData, readFormat, registerDataFormat, writeData, writeFormat } from './pluginData';
import { t, localize, copyLocalized, addMessages, addLanguage, setLanguage, language, languages } from '../i18n';

const MIME_TYPES: Record<string, string> = {
  js: 'text/javascript',
  mjs: 'text/javascript',
  wasm: 'application/wasm',
  json: 'application/json',
  css: 'text/css',
  svg: 'image/svg+xml',
  png: 'image/png',
};

/** Removes `item` from `list` (no-op when it is gone already). */
const removeFrom = <T>(list: T[], item: T) => {
  const index = list.indexOf(item);
  if (index >= 0) {
    list.splice(index, 1);
  }
};

/** Wraps a plain-DOM `mount` function into a Vue component. */
const domPanel = (mount: NonNullable<PluginPanel['mount']>) =>
  defineComponent({
    setup() {
      const element = shallowRef<HTMLElement | null>(null);
      let cleanup: void | Disposer;
      onMounted(() => {
        if (element.value) {
          cleanup = mount(element.value);
        }
      });
      onBeforeUnmount(() => {
        if (typeof cleanup === 'function') {
          cleanup();
        }
      });
      return () => h('div', { ref: element, class: 's3d-plugin-panel' });
    },
  });

/** Builds a plugin mesh into `entities` in its own coordinates (scaled to metres); a prepared one is only put in. */
const buildPluginMesh = (entities: Entities, mesh: PluginMesh | PreparedMesh, options: PluginMeshOptions = {}) =>
  isPreparedMesh(mesh)
    ? unpackInto(entities, mesh)
    : buildMesh(
        entities,
        {
          verts: mesh.vertices.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
          faces: mesh.faces,
          materials: mesh.faceMaterials,
          uvs: mesh.faceUvs,
        },
        { fit: false, yUp: false, scale: options.scale ?? 1, smooth: options.smooth ?? 20 },
      );

/** Turns plugin meshes into faces in one worker, so big ones do not stop the app. */
// shortcut: texture coordinates (faceUvs) are not packed for the worker – add them to the job when a plugin needs them prepared
const preparePluginMeshes = (list: { mesh: PluginMesh; options?: PluginMeshOptions }[]): Promise<PreparedMesh[]> => {
  const materialNames = [...new Set(list.flatMap(({ mesh }) => (mesh.faceMaterials ?? []).filter((name): name is string => !!name)))];
  const materialIndex = new Map(materialNames.map((name, index) => [name, index]));
  return runMeshJob({
    kind: 'meshes',
    materialNames,
    meshes: list.map(({ mesh, options = {} }) => ({
      positions: Float64Array.from(mesh.vertices.flat()),
      faceSizes: Int32Array.from(mesh.faces, (face) => face.length),
      faceIndices: Int32Array.from(mesh.faces.flat()),
      faceMaterials: Int32Array.from(mesh.faces, (_, index) => materialIndex.get(mesh.faceMaterials?.[index] ?? '') ?? -1),
      scale: options.scale ?? 1,
      smooth: options.smooth ?? 20,
    })),
  });
};

/**
 * Builds the API object a plugin receives in `activate`. Every registration is recorded in
 * `disposers`, so switching the plugin off removes all of it again (in reverse order).
 */
export const createPluginContext = (
  editor: Editor,
  plugin: { id: string; name: string },
  disposers: Disposer[],
  assets: PluginAssets = {},
): PluginContext => {
  const track = (disposer: Disposer) => {
    disposers.push(disposer);
    return disposer;
  };
  const qualified = (id: string) => `${plugin.id}.${id}`;
  // object URLs for package files, created on first use and revoked when the plugin stops
  const assetUrls = new Map<string, string>();
  track(() => {
    for (const url of assetUrls.values()) {
      URL.revokeObjectURL(url);
    }
    assetUrls.clear();
  });
  const normalise = (path: string) => path.replace(/^\.?\//, '');

  return {
    plugin: { id: plugin.id, name: plugin.name },
    editor,
    THREE,
    vue: Vue,
    newId,
    classes: { Tool, PointTool },

    commands: {
      register: (command) => {
        const id = qualified(command.id);
        if (COMMANDS.some((existing) => existing.id === id)) {
          throw new Error(t('plugins.errors.commandExists', { id }));
        }
        const entry = {
          ...command,
          id,
          group: command.group ?? 'plugins',
          run: (target: Editor) => {
            Promise.resolve(command.run(target)).catch((error) => target.toast(`${localize(plugin.name)}: ${error?.message ?? error}`));
          },
        };
        copyLocalized(command, entry, ['label']); // a key or a getter follows the language
        COMMANDS.push(entry);
        return track(() => removeFrom(COMMANDS, entry));
      },
      // a short id is the plugin's own command – or, when it has none of that name, the app's (e.g. "export-glb")
      run: (id) => runCommand(editor, id.includes('.') || !COMMANDS.some((command) => command.id === qualified(id)) ? id : qualified(id)),
    },

    tools: {
      register: (tool) => {
        const id = qualified(tool.id);
        if (editor.tools.has(id)) {
          throw new Error(t('plugins.errors.toolExists', { id }));
        }
        const instance = tool.create(editor);
        instance.id = id;
        editor.register(instance);
        TOOL_INFO[id] = copyLocalized(tool, { id, name: tool.name, icon: tool.icon ?? 'plugin', key: tool.key?.toUpperCase() }, ['name']);
        PLUGIN_TOOLS.push(id);
        const key = tool.key?.toLowerCase();
        const ownsKey = !!key && !TOOL_SHORTCUTS[key];
        if (ownsKey) {
          TOOL_SHORTCUTS[key!] = id;
        }
        return track(() => {
          delete TOOL_INFO[id];
          removeFrom(PLUGIN_TOOLS, id);
          editor.unregister(id);
          if (ownsKey) {
            delete TOOL_SHORTCUTS[key!];
          }
        });
      },
    },

    panels: {
      register: (panel) => {
        const component = panel.component ?? (panel.mount ? domPanel(panel.mount) : null);
        if (!component) {
          throw new Error(t('plugins.errors.panelNeedsComponent', { id: panel.id }));
        }
        const id = qualified(panel.id);
        const info = copyLocalized(
          panel,
          {
            id,
            label: panel.label,
            icon: panel.icon ?? 'plugin',
            width: panel.width ?? 300,
            flush: panel.flush,
            component,
            // every panel shows as a tile where it belongs – only one opened from the Materials panel has none
            tile: !panel.inMaterials,
            inMode: !!panel.inMode,
            inMaterials: !!panel.inMaterials,
          },
          ['label'],
        );
        track(addPanel(info, panel.tile === 'first'));
        // a tile is found in the palette like the built-in panels; without one a menu/palette entry opens the panel
        if (panel.tile || panel.inMode || panel.inMaterials) {
          return () => {};
        }
        const command = {
          id: `${id}.open`,
          label: '',
          group: 'plugins',
          icon: panel.icon ?? 'plugin',
          keywords: 'panel',
          run: () => showPanel(id),
        };
        Object.defineProperty(command, 'label', { get: () => `${info.label}…`, enumerable: true });
        COMMANDS.push(command);
        return track(() => removeFrom(COMMANDS, command));
      },
      open: (id) => {
        const own = id.includes('.') ? id : qualified(id);
        // a short id the plugin has no panel for may name one of the app's ("mesh", "materials")
        showPanel(own !== id && !PANEL_INFO.some((panel) => panel.id === own) && PANEL_INFO.some((panel) => panel.id === id) ? id : own);
      },
      close: (id) => {
        if (!id || openPanel.value === (id.includes('.') ? id : qualified(id))) {
          openPanel.value = null;
        }
      },
    },

    icons: { register: (name, svgContent) => track(registerIcon(name, svgContent)) },

    script: {
      extend: (name, implementation, info = {}) => {
        const prototype = ScriptApi.prototype as unknown as Record<string, unknown>;
        if (name in prototype) {
          throw new Error(t('plugins.errors.scriptExists', { name }));
        }
        prototype[name] = function (this: ScriptApi, ...args: unknown[]) {
          return implementation(this, ...args);
        };
        PLUGIN_EXTENSIONS.add(name);
        const entry = {
          id: qualified(name),
          plugin: plugin.id,
          category: info.category ?? 'Plugins',
          title: '',
          returns: info.returns,
          returnsKey: info.returns,
          signature: info.signature ?? `s3d.${name}(…)`,
          desc: '',
          example: info.example ?? '',
        };
        // title and description may be keys (translated) – read them when the reference is shown
        Object.defineProperty(entry, 'title', {
          get: () => (info.title ? localize(info.title) : `${name} (${localize(plugin.name)})`),
          enumerable: true,
        });
        Object.defineProperty(entry, 'desc', {
          get: () => (info.description ? localize(info.description) : t('plugins.providedBy', { name: localize(plugin.name) })),
          enumerable: true,
        });
        if (info.returns) {
          Object.defineProperty(entry, 'returns', { get: () => localize(info.returns), enumerable: true });
        }
        API_CATALOG.push(entry);
        return track(() => {
          delete prototype[name];
          removeFrom(API_CATALOG, entry);
        });
      },
      // synchronous by design: plugins read the result right away (e.g. the room planner's runPlace) –
      // big builds go through runScriptAsync instead (AI chat, script editor)
      run: (code) => runScript(editor, code, plugin.name),
      addExample: (example) => {
        const entry = {
          id: qualified(example.id),
          lang: example.language ?? 'js',
          code: example.code,
          plugin: '',
          name: '',
          description: '',
        };
        // the texts may be keys (translated) – read them when the list is shown
        Object.defineProperty(entry, 'plugin', { get: () => localize(plugin.name), enumerable: true });
        Object.defineProperty(entry, 'name', { get: () => localize(example.name), enumerable: true });
        Object.defineProperty(entry, 'description', {
          get: () => (example.description ? localize(example.description) : ''),
          enumerable: true,
        });
        PLUGIN_EXAMPLES.push(entry);
        return track(() => removeFrom(PLUGIN_EXAMPLES, entry));
      },
      registerLanguage: (scriptLanguage) => track(registerScriptLanguage(scriptLanguage)),
      openInEditor: (scriptLanguage, code) => {
        useScripts().open({ lang: scriptLanguage, code });
        showPanel('scripts');
      },
      beforeRun: (prepare) => track(registerBeforeRun(prepare)),
      completeValues: (option, values) => track(registerCompletionValues(option, values)),
      completeArgument: (method, index, values) => track(registerCompletionValues(argumentKey(method, index), values)),
      registerCompletions: (scriptLanguage, provider) => track(registerLanguageCompletions(scriptLanguage, provider)),
    },

    assets: {
      list: () => Object.keys(assets),
      blob: (path) => assets[normalise(path)],
      url: (path) => {
        const key = normalise(path);
        const blob = assets[key];
        if (!blob) {
          throw new Error(t('plugins.errors.assetMissing', { path: key }));
        }
        // modules and WebAssembly only load with the right MIME type – don't rely on what the file picker set
        const type = MIME_TYPES[key.split('.').pop()!.toLowerCase()] ?? blob.type;
        if (!assetUrls.has(key)) {
          assetUrls.set(key, URL.createObjectURL(blob.type === type ? blob : new Blob([blob], { type })));
        }
        return assetUrls.get(key)!;
      },
    },

    meshes: {
      prepare: async (mesh, options) => (await preparePluginMeshes([{ mesh, options }]))[0],
      prepareAll: preparePluginMeshes,
      build: (entities, mesh, options) => buildPluginMesh(entities, mesh, options),
      add: (mesh, options = {}) => {
        const name = options.name ?? plugin.name;
        editor.commit(name, () => {
          const scriptApi = new ScriptApi(editor, editor.entities);
          for (const [materialName, material] of Object.entries(options.materials ?? {})) {
            scriptApi.ensureMaterial(materialName, material.color, material.opacity ?? 1);
          }
          scriptApi.group(name, (api) => {
            buildPluginMesh(api.ents, mesh, options);
          });
        });
        editor.invalidate();
      },
    },

    materials: {
      ensure: (name, material) => {
        const existing = editor.model.materials.find((candidate) => candidate.name === name);
        if (existing) {
          return existing.name;
        }
        new ScriptApi(editor).ensureMaterial(name, material.color, material.opacity ?? 1);
        const created = editor.model.materials.find((candidate) => candidate.name === name)!;
        if (material.shader) {
          created.shader = material.shader;
          created.shaderParams = material.params ? { ...material.params } : undefined;
        }
        if (material.size) {
          created.textureSize = material.size;
        }
        return name;
      },
      registerShader: (shader) => {
        const id = qualified(shader.id);
        const unregister = registerSurfaceShader({ ...shader, id });
        // models opened before the plugin came on show the pattern now, and again only the colour when it goes
        editor.invalidate();
        track(() => {
          unregister();
          editor.invalidate();
        });
        return id;
      },
      resolveShaders: (prefix, resolve) => {
        const unregister = registerShaderResolver(qualified(prefix), (id) => {
          const shader = resolve(id.slice(plugin.id.length + 1));
          return shader && { ...shader, id };
        });
        editor.invalidate();
        return track(() => {
          unregister();
          editor.invalidate();
        });
      },
      preview: (material) =>
        swatchStyle({
          color: material.color,
          opacity: material.opacity,
          shader: material.shader,
          shaderParams: material.params,
          textureSize: material.size,
        }).background,
    },

    code: { registerFormat: (format) => track(registerCodeFormat(format)) },

    files: {
      importFile: (file, options) => importFile(editor, file, options),
      registerImporter: (importer) =>
        track(registerImporter(importer.extensions, { label: importer.label, import: importer.import, loadScene: importer.loadScene })),
      registerExporter: (exporter) => {
        const id = `export-${qualified(exporter.id)}`;
        const entry = {
          id,
          label: '',
          group: 'file',
          icon: 'export',
          run: async (target: Editor) => {
            try {
              const options = exporter.options?.length ? await target.askOptions(localize(exporter.label), exporter.options) : {};
              if (options) {
                download(
                  exporter.fileName(target),
                  await exporter.export(target, options),
                  exporter.mimeType ?? 'application/octet-stream',
                );
              }
            } catch (error: any) {
              target.toast(`${localize(plugin.name)}: ${error?.message ?? error}`);
            }
          },
        };
        Object.defineProperty(entry, 'label', { get: () => t('plugins.exportAs', { format: localize(exporter.label) }), enumerable: true });
        COMMANDS.push(entry);
        return track(() => removeFrom(COMMANDS, entry));
      },
    },

    overlay: {
      draw: (draw) => {
        const drawer = (overlay: Parameters<typeof draw>[0]) => draw(overlay, editor);
        editor.viewer.overlay.drawers.push(drawer);
        editor.redraw();
        return track(() => {
          removeFrom(editor.viewer.overlay.drawers, drawer);
          editor.redraw();
        });
      },
    },

    events: {
      onToolChange: (listener) => {
        editor.onToolChange.push(listener);
        return track(() => removeFrom(editor.onToolChange, listener));
      },
      onNewModel: (listener) => {
        editor.onNewModel.push(listener);
        return track(() => removeFrom(editor.onNewModel, listener));
      },
      onDataChange: (listener) => track(onDataChange(editor, listener)),
      onOpenInstance: (listener) => {
        editor.onOpenInstance.push(listener);
        return track(() => removeFrom(editor.onOpenInstance, listener));
      },
      onUndoStep: (listener) => {
        // before the data changes are announced, so what the listener writes is announced in the same step
        editor.settling.unshift(listener);
        return track(() => {
          const index = editor.settling.indexOf(listener);
          if (index >= 0) {
            editor.settling.splice(index, 1);
          }
        });
      },
    },

    net: {
      fetch: async (url) => {
        const direct = await fetch(url).catch(() => null);
        if (direct?.ok) {
          return direct;
        }
        // no CORS headers (or no answer): through the app's local service, which only lets listed servers through
        const relayed = await fetch(`/__asset_proxy?url=${encodeURIComponent(url)}`).catch(() => null);
        if (relayed?.ok) {
          return relayed;
        }
        throw new Error(t('plugins.errors.netFailed', { url }));
      },
    },

    storage: {
      get: (key, fallback) => {
        try {
          const stored = localStorage.getItem(`s3d:plugin:${plugin.id}:${key}`);
          return stored == null ? fallback : JSON.parse(stored);
        } catch {
          return fallback;
        }
      },
      set: (key, value) => {
        try {
          localStorage.setItem(`s3d:plugin:${plugin.id}:${key}`, JSON.stringify(value));
        } catch {
          /* storage full or blocked */
        }
      },
      files: {
        list: () => listPluginFiles(plugin.id),
        get: (path) => getPluginFile(plugin.id, normalise(path)),
        put: async (path, file) => {
          await putPluginFile(plugin.id, normalise(path), file);
        },
        remove: async (path) => {
          await removePluginFile(plugin.id, normalise(path));
        },
        clear: async () => {
          await clearPluginFiles(plugin.id);
        },
      },
    },

    solids: {
      drill: (target, holes) => {
        const problem = drillHolesAt(editor, target, holes);
        return problem ? t(problem) : null;
      },
    },

    ui: {
      toast: (message) => editor.toast(message),
      prompt: (title, value = '') => editor.prompt(title, value),
      confirm: (title) => editor.confirm(title),
      addContextMenuEntry: (entry) => track(addContextMenuEntry(entry)),
      addWindow: (component) => track(addPluginWindow(component)),
      addTopBarButton: (button) => track(addTopBarButton(button)),
      addStatusBarItem: (item) => track(addStatusBarItem(item)),
    },

    workspaces: {
      register: (workspace) => track(addWorkspace({ ...workspace, id: qualified(workspace.id) })),
      open: (id) => switchView(editor, id ? (id.includes('.') ? id : qualified(id)) : null),
      active: () => workspaceState.active,
    },

    modes: {
      register: (mode) => {
        // the plugin's own tools and panels may be given by their short ids
        const full = (id: string, known: (candidate: string) => boolean) =>
          !id.includes('.') && known(qualified(id)) ? qualified(id) : id;
        return track(
          addMode(editor, {
            ...mode,
            id: qualified(mode.id),
            tools: mode.tools.map((tool) => full(tool, (candidate) => editor.hasTool(candidate))),
            panels: mode.panels?.map((panel) => full(panel, (candidate) => PANEL_INFO.some((info) => info.id === candidate))),
          }),
        );
      },
      open: (id) => switchView(editor, id ? (id.includes('.') ? id : qualified(id)) : null),
      active: () => modeState.active,
    },

    lighting: (() => {
      const lighting = () => editor.viewer.pluginLighting;
      // switching between lit and plain faces or shadows on and off builds the view again; moving lights only draws it
      const state = () => `${lighting().active()}/${lighting().casts()}`;
      const changed = (was: string) => {
        if (state() !== was) {
          editor.invalidate();
        }
        editor.redraw();
      };
      track(() => {
        const was = state();
        lighting().setLights(plugin.id, []);
        lighting().setAtmosphere(plugin.id, null);
        lighting().setSun(plugin.id, null);
        changed(was);
        editor.invalidate();
      });
      return {
        set: (lights) => {
          const was = state();
          lighting().setLights(plugin.id, lights);
          changed(was);
        },
        atmosphere: (atmosphere) => {
          lighting().setAtmosphere(plugin.id, atmosphere);
          // daylight and fog are applied while the view is built
          editor.invalidate();
        },
        sun: (sun) => {
          const was = state();
          lighting().setSun(plugin.id, sun);
          // moving the sun needs no new build – lit faces on or off do
          editor.viewer.applyLighting();
          changed(was);
        },
      };
    })(),

    display: (() => {
      const placed = new Set<Instance>();
      const looked = new Set<Instance>();
      const skinned = new Set<Instance>();
      const materials = new Set<string>();
      let edgesHidden = false;
      // the plugin's places and looks go back when it stops
      track(() => {
        if (edgesHidden && editor.viewer.edgesForDisplay(true)) {
          editor.invalidate();
        }
        for (const instance of placed) {
          editor.viewer.placeForDisplay(instance, null);
        }
        placed.clear();
        for (const instance of looked) {
          editor.viewer.lookForDisplay(instance, null);
        }
        looked.clear();
        for (const instance of skinned) {
          editor.viewer.skinForDisplay(instance, null);
        }
        skinned.clear();
        let rebuild = false;
        for (const name of materials) {
          rebuild = editor.viewer.materialForDisplay(name, null) || rebuild;
        }
        materials.clear();
        if (rebuild) {
          editor.invalidate();
        }
      });
      return {
        edges: (shown) => {
          edgesHidden = !shown;
          if (editor.viewer.edgesForDisplay(shown)) {
            editor.invalidate();
          }
        },
        place: (instance, matrix) => {
          if (matrix) {
            placed.add(instance);
          } else {
            placed.delete(instance);
          }
          editor.viewer.placeForDisplay(instance, matrix);
        },
        look: (instance, look) => {
          if (look) {
            looked.add(instance);
          } else {
            looked.delete(instance);
          }
          editor.viewer.lookForDisplay(instance, look);
        },
        skin: (instance, skin) => {
          if (skin) {
            skinned.add(instance);
          } else {
            skinned.delete(instance);
          }
          editor.viewer.skinForDisplay(instance, skin);
        },
        material: (name, look) => {
          if (look) {
            materials.add(name);
          } else {
            materials.delete(name);
          }
          if (editor.viewer.materialForDisplay(name, look)) {
            editor.invalidate();
          }
        },
        motion: (source) => {
          editor.viewer.motionSources.add(source);
          return track(() => editor.viewer.motionSources.delete(source));
        },
        scenes: (extra) => {
          sceneExtras.set(plugin.id, extra);
          return track(() => sceneExtras.delete(plugin.id));
        },
      };
    })(),

    render: {
      image: (request) => renderViewImage(editor, request),
      lines: (request) => renderViewLines(editor, request),
      pass: (draw) => {
        editor.viewer.renderPasses.add(draw);
        editor.redraw();
        return track(() => {
          editor.viewer.renderPasses.delete(draw);
          editor.redraw();
        });
      },
    },

    data: {
      getModel: () => readData(editor, plugin.id, null) as any,
      setModel: (value) => writeData(editor, plugin.id, null, value),
      get: (target) => readData(editor, plugin.id, target) as any,
      set: (target, value) => writeData(editor, plugin.id, target, value),
      formats: {
        register: (format) => track(registerDataFormat(format)),
        get: (id) => {
          const format = dataFormat(id);
          return format && { id: format.id, key: format.key, version: format.version, label: format.label };
        },
      },
      read: (format, target) => readFormat(editor, format, target) as any,
      write: (format, target, value) => writeFormat(editor, format, target, value),
    },

    i18n: {
      t,
      language: () => language.value,
      languages: () => languages.map((entry) => ({ ...entry })),
      addMessages: (code, messages) => track(addMessages(code, messages, plugin.id)),
      addLanguage: (info, messages) => track(addLanguage(info, messages, plugin.id)),
      setLanguage,
      onChange: (listener) => track(watch(language, () => listener(language.value))),
    },

    onDispose: (disposer) => {
      track(disposer);
    },
  };
};
