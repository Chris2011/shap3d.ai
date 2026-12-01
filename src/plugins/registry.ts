import { filesFromUrl, isZipUrl, manifestAt, unzip } from './pluginSources';
import { reactive } from 'vue';
import { useStorage } from '@vueuse/core';
import type { Editor } from '../engine/editor';
import { createPluginContext } from './context';
import type { Disposer, S3dPlugin } from './types';
import { registerIcon } from '../components/iconRegistry';
import { t, addMessages } from '../i18n';
import { saveAssets, loadAssets, deleteAssets, clearPluginFiles, deleteFolderHandle, type PluginAssets } from './assetStore';
import gridExample from './examples/grid-generator.js?raw';
import coordinatesExample from './examples/cursor-coordinates.js?raw';
import partsListExample from './examples/parts-list.js?raw';

/** Bundled example plugins – offered in the plugin manager, installed like any user plugin. */
export const EXAMPLE_PLUGINS: { file: string; code: string }[] = [
  { file: 'grid-generator.js', code: gridExample },
  { file: 'cursor-coordinates.js', code: coordinatesExample },
  { file: 'parts-list.js', code: partsListExample },
];

/**
 * Plugins that ship with the app (part of this repository, written against the same plugin API).
 * Loaded on demand as their own chunk; on by default, can be switched off but not removed.
 */
const BUILTIN_PLUGINS: { id: string; load: () => Promise<{ default: S3dPlugin }> }[] = [
  { id: 'ai', load: () => import('./builtin/ai') },
  { id: 'terrain', load: () => import('./builtin/terrain') },
  { id: 'text3d', load: () => import('./builtin/text3d') },
  { id: 'render', load: () => import('./builtin/render') },
  { id: 'linework', load: () => import('./builtin/linework') },
  { id: 'imports', load: () => import('./builtin/imports') },
  { id: 'i18n', load: () => import('./builtin/i18n') },
  { id: 'ted', load: () => import('./builtin/ted') },
  // REST, Swagger UI and MCP need the dev server (builtin/remote/server) – not part of a production build
  ...(import.meta.env.DEV ? [{ id: 'remote', load: () => import('./builtin/remote') }] : []),
];

/** what a plugin package's package.json says about itself */
export interface PackageInfo {
  name: string;
  version: string;
  license: string;
  files: number;
  bytes: number;
  /** the plugin id its package.json names (`shap3d.id`), if it does */
  id?: string;
  /** the name of the bundle it came with (see readPluginPackages) */
  bundle?: string;
  /** the URL it was installed from (a folder on a web server or a zip) – "Update" looks there for a newer version */
  source?: string;
}

/** is version `a` newer than `b`? ("1.10.0" > "1.9.2"; missing parts count as 0) */
export const newerVersion = (a: string, b: string) => newerThan(a, b);
const newerThan = (a: string, b: string) => {
  const partsA = a.split(/[.+-]/).map((part) => parseInt(part, 10) || 0),
    partsB = b.split(/[.+-]/).map((part) => parseInt(part, 10) || 0);
  for (let index = 0; index < Math.max(partsA.length, partsB.length); index++) {
    if ((partsA[index] ?? 0) !== (partsB[index] ?? 0)) {
      return (partsA[index] ?? 0) > (partsB[index] ?? 0);
    }
  }
  return false;
};

interface StoredPlugin {
  id: string;
  code: string;
  enabled: boolean;
  package?: PackageInfo;
  /** fingerprint of the code and package files (see fingerprint) – missing for plugins installed before it existed */
  hash?: string;
}

/**
 * A fingerprint of a plugin's code and package files (53-bit, after cyrb53): a new build differs even when its
 * version stays the same. Not cryptographic – crypto.subtle is missing outside secure contexts (http on the LAN).
 */
export const fingerprint = async (code: string, assets: PluginAssets = {}) => {
  let first = 0xdeadbeef,
    second = 0x41c6ce57;
  const add = (bytes: Uint8Array) => {
    for (let index = 0; index < bytes.length; index++) {
      first = Math.imul(first ^ bytes[index], 2654435761);
      second = Math.imul(second ^ bytes[index], 1597334677);
    }
  };
  const encoder = new TextEncoder();
  add(encoder.encode(code));
  for (const path of Object.keys(assets).sort()) {
    add(encoder.encode(`\n${path}\n`));
    add(new Uint8Array(await assets[path].arrayBuffer()));
  }
  first = Math.imul(first ^ (first >>> 16), 2246822507) ^ Math.imul(second ^ (second >>> 13), 3266489909);
  second = Math.imul(second ^ (second >>> 16), 2246822507) ^ Math.imul(first ^ (first >>> 13), 3266489909);
  return (4294967296 * (2097151 & second) + (first >>> 0)).toString(36);
};

/** what installPlugin did: a new plugin, a replaced copy, or nothing (the same code and files are installed) */
export type InstallStatus = 'installed' | 'updated' | 'unchanged';

export interface PluginEntry {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  enabled: boolean;
  active: boolean;
  error: string | null;
  /** set for plugins installed from a package folder */
  package?: PackageInfo;
  /** part of the app – can be switched off, not removed */
  builtin?: boolean;
  /** the name of its icon for S3dIcon (see `S3dPlugin.icon`) */
  icon?: string;
}

/** installed plugins (source code kept in the browser, never sent anywhere) */
const stored = useStorage<StoredPlugin[]>('s3d:plugins', []);
/** on/off state of the built-in plugins (missing = on) */
const builtinEnabled = useStorage<Record<string, boolean>>('s3d:builtin-plugins', {});
/** what the plugin manager shows */
export const plugins = reactive<PluginEntry[]>([]);

const loaded = new Map<string, { plugin: S3dPlugin; disposers: Disposer[] }>();
let editorRef: Editor | null = null;

/** Evaluates plugin source as an ES module and returns its default export. */
const evaluate = async (code: string): Promise<S3dPlugin> => {
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  try {
    const module = await import(/* @vite-ignore */ url);
    const plugin = (module.default ?? module.plugin) as S3dPlugin | undefined;
    if (!plugin || typeof plugin !== 'object') {
      throw new Error(t('plugins.errors.noExport'));
    }
    if (!plugin.id || !/^[a-z0-9][a-z0-9-]*$/.test(plugin.id)) {
      throw new Error(t('plugins.errors.badId'));
    }
    if (!plugin.name) {
      throw new Error(t('plugins.errors.noName'));
    }
    if (typeof plugin.activate !== 'function') {
      throw new Error(t('plugins.errors.noActivate'));
    }
    return plugin;
  } finally {
    URL.revokeObjectURL(url);
  }
};

const entryOf = (id: string) => plugins.find((entry) => entry.id === id);

/** texts a plugin ships (S3dPlugin.messages) – kept while it is installed, also when it is switched off */
const pluginMessages = new Map<string, Disposer[]>();
const registerMessages = (plugin: S3dPlugin) => {
  pluginMessages.get(plugin.id)?.forEach((dispose) => dispose());
  pluginMessages.set(
    plugin.id,
    Object.entries(plugin.messages ?? {}).map(([language, messages]) => addMessages(language, messages, plugin.id)),
  );
};
const dropMessages = (id: string) => {
  pluginMessages.get(id)?.forEach((dispose) => dispose());
  pluginMessages.delete(id);
};

/** the plugin's icon as a name S3dIcon knows: its own SVG is registered as `plugin:<id>` */
const iconOf = (plugin: S3dPlugin) => {
  if (!plugin.icon) {
    return undefined;
  }
  if (!plugin.icon.includes('<')) {
    return plugin.icon;
  }
  registerIcon(`plugin:${plugin.id}`, plugin.icon);
  return `plugin:${plugin.id}`;
};

const describe = (plugin: S3dPlugin, enabled: boolean, packageInfo?: PackageInfo, builtin = false): PluginEntry => {
  registerMessages(plugin);
  return {
    icon: iconOf(plugin),
    id: plugin.id,
    name: plugin.name,
    version: plugin.version ?? packageInfo?.version ?? '',
    description: plugin.description ?? '',
    author: plugin.author ?? '',
    enabled,
    active: false,
    error: null,
    package: packageInfo,
    builtin,
  };
};

const isBuiltin = (id: string) => BUILTIN_PLUGINS.some((candidate) => candidate.id === id);
const loadBuiltin = async (id: string) => (await BUILTIN_PLUGINS.find((candidate) => candidate.id === id)!.load()).default;

const runDisposers = (disposers: Disposer[]) => {
  for (const disposer of disposers.reverse()) {
    try {
      disposer();
    } catch (error) {
      console.error(error);
    }
  }
  disposers.length = 0;
};

const activate = async (plugin: S3dPlugin) => {
  const entry = entryOf(plugin.id)!;
  registerMessages(plugin); // a re-evaluated plugin may bring new texts
  const disposers: Disposer[] = [];
  try {
    const assets = stored.value.find((item) => item.id === plugin.id)?.package ? await loadAssets(plugin.id) : {};
    await plugin.activate(createPluginContext(editorRef!, plugin, disposers, assets));
    loaded.set(plugin.id, { plugin, disposers });
    entry.active = true;
    entry.error = null;
  } catch (error: any) {
    runDisposers(disposers); // undo what was registered before the failure
    entry.active = false;
    entry.error = error?.message ?? String(error);
    console.error(`Plugin „${plugin.id}“:`, error);
  }
  editorRef?.invalidate();
};

const deactivate = (id: string) => {
  const running = loaded.get(id);
  if (!running) {
    return;
  }
  try {
    running.plugin.deactivate?.();
  } catch (error) {
    console.error(error);
  }
  runDisposers(running.disposers);
  loaded.delete(id);
  const entry = entryOf(id);
  if (entry) {
    entry.active = false;
  }
  editorRef?.invalidate();
};

let markReady: () => void = () => {};
/** resolves once the plugins from the last session are running (e.g. for the screenshot mode) */
export const pluginsReady = new Promise<void>((resolve) => {
  markReady = resolve;
});

/** Loads all installed plugins (call once after the editor exists). */
export const initPlugins = async (editor: Editor) => {
  if (editorRef) {
    return;
  } // already started (e.g. the app component was hot-reloaded)
  editorRef = editor;
  try {
    await startPlugins();
  } finally {
    markReady();
  }
};

const startPlugins = async () => {
  for (const builtin of BUILTIN_PLUGINS) {
    const enabled = builtinEnabled.value[builtin.id] !== false;
    try {
      const plugin = await builtin.load().then((module) => module.default);
      plugins.push(describe(plugin, enabled, undefined, true));
      if (enabled) {
        await activate(plugin);
      }
    } catch (error: any) {
      plugins.push({
        id: builtin.id,
        name: builtin.id,
        version: '',
        description: '',
        author: '',
        enabled,
        active: false,
        error: error?.message ?? String(error),
        builtin: true,
      });
    }
  }
  for (const item of stored.value) {
    if (isBuiltin(item.id)) {
      continue;
    } // an installed copy never replaces a built-in plugin
    try {
      const plugin = await evaluate(item.code);
      plugins.push(describe(plugin, item.enabled, item.package));
      if (item.enabled) {
        await activate(plugin);
      }
    } catch (error: any) {
      plugins.push({
        id: item.id,
        name: item.id,
        version: '',
        description: '',
        author: '',
        enabled: item.enabled,
        active: false,
        error: error?.message ?? String(error),
      });
    }
  }
};

/**
 * Installs (or updates) a plugin from its source code and switches it on. With `keepNewer` an installed copy of a
 * newer version stays (a bundle does not downgrade a plugin installed on its own); the result then says `kept`.
 * An installed copy is compared by its content, not only its version: a new build with the same version replaces it
 * (`status: 'updated'`), the very same code and files running already are left alone (`'unchanged'`).
 */
export const installPlugin = async (code: string, packageFiles?: { info: PackageInfo; assets: PluginAssets }, keepNewer = false) => {
  const plugin: S3dPlugin & { kept?: boolean; status?: InstallStatus; previousVersion?: string } = await evaluate(code);
  if (isBuiltin(plugin.id)) {
    throw new Error(t('plugins.errors.builtinReplace', { id: plugin.id }));
  }
  const installedVersion = entryOf(plugin.id)?.version ?? '';
  if (keepNewer && installedVersion && newerThan(installedVersion, plugin.version ?? packageFiles?.info.version ?? '')) {
    plugin.kept = true;
    return plugin;
  }
  const hash = await fingerprint(code, packageFiles?.assets);
  const existing = stored.value.find((item) => item.id === plugin.id);
  plugin.previousVersion = installedVersion;
  if (
    existing?.hash === hash &&
    existing.enabled &&
    entryOf(plugin.id)?.active &&
    JSON.stringify(existing.package ?? null) === JSON.stringify(packageFiles?.info ?? null)
  ) {
    plugin.status = 'unchanged';
    return plugin;
  }
  plugin.status = existing ? 'updated' : 'installed';
  if (existing) {
    deactivate(plugin.id);
  }
  if (packageFiles) {
    await saveAssets(plugin.id, packageFiles.assets);
  } else if (existing?.package) {
    await deleteAssets(plugin.id);
  }
  const item: StoredPlugin = { id: plugin.id, code, enabled: true, package: packageFiles?.info, hash };
  stored.value = existing ? stored.value.map((other) => (other.id === plugin.id ? item : other)) : [...stored.value, item];
  const entry = entryOf(plugin.id);
  if (entry) {
    Object.assign(entry, describe(plugin, true, item.package));
  } else {
    plugins.push(describe(plugin, true, item.package));
  }
  await activate(plugin);
  return plugin;
};

/** what installPlugin returns: the plugin, and whether it was installed, updated, left alone or kept */
export type InstalledPlugin = Awaited<ReturnType<typeof installPlugin>>;

/** a plugin package read from a folder, not yet installed */
export interface PluginPackage {
  code: string;
  info: PackageInfo;
  assets: PluginAssets;
}

/**
 * Reads a plugin package from the files of a folder (input with webkitdirectory or a directory
 * handle). The folder needs a package.json whose "shap3d.main" (or "main") names the plugin
 * module; every other file except node_modules is kept as an asset (context.assets).
 */
const pathOf = (file: File) => (file.webkitRelativePath || file.name).replace(/\\/g, '/');

/** the package.json nearest the top of the folder, read, and the folder path it lies in */
const topManifest = async (files: File[]) => {
  const manifests = files.filter((file) => pathOf(file).split('/').pop() === 'package.json' && !pathOf(file).includes('/node_modules/'));
  const manifestFile = manifests.sort((a, b) => pathOf(a).split('/').length - pathOf(b).split('/').length)[0];
  if (!manifestFile) {
    throw new Error(t('plugins.errors.noPackageJson'));
  }
  return { manifest: JSON.parse(await manifestFile.text()), base: pathOf(manifestFile).slice(0, -'package.json'.length) };
};

export const readPluginPackage = async (files: File[]): Promise<PluginPackage> => {
  const { manifest, base } = await topManifest(files);
  const mainPath = String(manifest.shap3d?.main ?? manifest.main ?? '').replace(/^\.?\//, '');
  if (!mainPath) {
    throw new Error(t('plugins.errors.noMain'));
  }
  const assets: PluginAssets = {};
  let mainCode: string | null = null;
  let bytes = 0;
  for (const file of files) {
    const path = pathOf(file);
    if (!path.startsWith(base)) {
      continue;
    }
    const relative = path.slice(base.length);
    if (relative === 'package.json' || relative.startsWith('node_modules/') || relative.includes('/node_modules/')) {
      continue;
    }
    if (relative === mainPath) {
      mainCode = await file.text();
      continue;
    }
    assets[relative] = file;
    bytes += file.size;
  }
  if (mainCode == null) {
    throw new Error(t('plugins.errors.mainMissing', { path: mainPath }));
  }
  // a plugin may need a newer app than this one
  const minApp = manifest.shap3d?.minAppVersion;
  if (minApp && newerThan(String(minApp), __APP_VERSION__)) {
    throw new Error(t('plugins.errors.needsNewerApp', { name: manifest.name ?? mainPath, version: String(minApp), app: __APP_VERSION__ }));
  }
  const info: PackageInfo = {
    name: manifest.name ?? '',
    version: manifest.version ?? '',
    license: manifest.license ?? '',
    files: Object.keys(assets).length,
    bytes,
    ...(manifest.shap3d?.id ? { id: String(manifest.shap3d.id) } : {}),
  };
  return { code: mainCode, info, assets };
};

/**
 * Reads the plugin packages in a folder: one, or – when its package.json lists folders in `shap3d.bundle` – the
 * package in each of them (a bundle, e.g. a level editor that brings the noise plugin along). The plugins of a bundle
 * are installed side by side: each can be switched off, removed and updated on its own, and none needs another.
 */
export const readPluginPackages = async (files: File[]): Promise<PluginPackage[]> => {
  const { manifest, base } = await topManifest(files);
  const bundle = manifest.shap3d?.bundle;
  if (!Array.isArray(bundle)) {
    return [await readPluginPackage(files)];
  }
  const packages: PluginPackage[] = [];
  for (const folder of bundle) {
    const prefix =
      base +
      String(folder)
        .replace(/^\.?\//, '')
        .replace(/\/?$/, '/');
    const inside = files.filter((file) => pathOf(file).startsWith(prefix));
    if (!inside.length) {
      throw new Error(t('plugins.errors.bundleFolderMissing', { folder }));
    }
    const pluginPackage = await readPluginPackage(inside);
    pluginPackage.info.bundle = manifest.name ?? '';
    packages.push(pluginPackage);
  }
  return packages;
};

/**
 * Installs the plugin packages of a folder (see readPluginPackages). A plugin of a bundle that is installed already
 * in a newer version keeps that version.
 */
export const installPluginPackages = async (source: File[] | PluginPackage[]) => {
  const packages = source.length && 'code' in source[0] ? (source as PluginPackage[]) : await readPluginPackages(source as File[]);
  const installed = [];
  for (const pluginPackage of packages) {
    installed.push(
      await installPlugin(pluginPackage.code, { info: pluginPackage.info, assets: pluginPackage.assets }, packages.length > 1),
    );
  }
  return installed;
};

/** Installs one plugin package (from the files of a folder, see readPluginPackage) – for a bundle, its last plugin. */
export const installPluginPackage = async (files: File[] | PluginPackage) => {
  const installed = await installPluginPackages(Array.isArray(files) ? files : [files]);
  return installed[installed.length - 1];
};

/** Installs the plugin packages in a zip (the file a plugin release ships). */
export const installPluginZip = async (zip: Blob) => installPluginPackages(await unzip(zip));

/**
 * Installs the plugin packages at a URL – a zip or a folder on a web server – and remembers the URL, so "Update"
 * looks there for newer versions.
 */
export const installPluginFromUrl = async (url: string) => {
  const packages = await readPluginPackages(await filesFromUrl(url));
  for (const pluginPackage of packages) {
    pluginPackage.info.source = url;
  }
  return installPluginPackages(packages);
};

/**
 * The newer version waiting at the URL a plugin was installed from – null when there is none, the plugin did not
 * come from a folder URL (a zip is not looked into), or the server cannot be reached.
 */
export const newerAtSource = async (id: string): Promise<string | null> => {
  const info = installedPackage(id)?.info;
  if (!info?.source || isZipUrl(info.source)) {
    return null;
  }
  try {
    const version = (await manifestAt(info.source)).version ?? '';
    return version && newerThan(version, info.version) ? version : null;
  } catch {
    return null;
  }
};

/** Code and package info of an installed package plugin (to compare with a newer folder). */
export const installedPackage = (id: string) => {
  const item = stored.value.find((candidate) => candidate.id === id);
  return item?.package ? { code: item.code, info: item.package, hash: item.hash } : undefined;
};

export const setPluginEnabled = async (id: string, enabled: boolean) => {
  if (isBuiltin(id)) {
    builtinEnabled.value = { ...builtinEnabled.value, [id]: enabled };
    const entry = entryOf(id);
    if (entry) {
      entry.enabled = enabled;
    }
    if (!enabled) {
      deactivate(id);
      return;
    }
    try {
      await activate(await loadBuiltin(id));
    } catch (error: any) {
      if (entry) {
        entry.error = error?.message ?? String(error);
      }
    }
    return;
  }
  const item = stored.value.find((candidate) => candidate.id === id);
  if (!item) {
    return;
  }
  item.enabled = enabled;
  stored.value = [...stored.value];
  const entry = entryOf(id);
  if (entry) {
    entry.enabled = enabled;
  }
  if (!enabled) {
    deactivate(id);
    return;
  }
  try {
    await activate(await evaluate(item.code));
  } catch (error: any) {
    if (entry) {
      entry.error = error?.message ?? String(error);
    }
  }
};

export const removePlugin = (id: string) => {
  if (isBuiltin(id)) {
    return;
  } // built-in plugins can only be switched off
  deactivate(id);
  dropMessages(id);
  if (stored.value.find((item) => item.id === id)?.package) {
    deleteAssets(id).catch((error) => console.error(error));
  }
  clearPluginFiles(id).catch((error) => console.error(error));
  deleteFolderHandle(id).catch((error) => console.error(error));
  stored.value = stored.value.filter((item) => item.id !== id);
  const index = plugins.findIndex((entry) => entry.id === id);
  if (index >= 0) {
    plugins.splice(index, 1);
  }
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith(`s3d:plugin:${id}:`)) {
      localStorage.removeItem(key);
    }
  }
};

// development: a hot-reloaded copy of this module first stops the plugins the previous copy started
// (Vite re-runs this module without calling dispose hooks when a dependency changes)
if (import.meta.hot) {
  const runtime = globalThis as { __s3dStopPlugins?: () => void };
  runtime.__s3dStopPlugins?.();
  runtime.__s3dStopPlugins = () => {
    for (const id of [...loaded.keys()]) {
      deactivate(id);
    }
    for (const id of [...pluginMessages.keys()]) {
      dropMessages(id);
    }
  };
}

/** Source of an installed plugin (for download / inspection). */
export const pluginSource = (id: string) => stored.value.find((item) => item.id === id)?.code ?? '';
