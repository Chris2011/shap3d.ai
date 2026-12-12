// The asset library's data: MakeHuman's community index (assets.json) as entries to search, and files from a zip or a
// folder – an asset pack, a MakeHuman installation, own work – grouped into assets with their licence and author.
// Pure: the tests run it in node.

/** what kind of asset – MakeHuman's types, skins and the parts of the body told apart from other clothes and materials */
export type AssetKind =
  | 'clothes'
  | 'hair'
  | 'eyebrows'
  | 'eyelashes'
  | 'eyes'
  | 'teeth'
  | 'tongue'
  | 'material'
  | 'skin'
  | 'target'
  | 'pose'
  | 'expression'
  | 'proxy'
  | 'rig'
  | 'model';
export const KINDS: AssetKind[] = [
  'clothes',
  'hair',
  'eyebrows',
  'eyelashes',
  'eyes',
  'teeth',
  'tongue',
  'skin',
  'material',
  'target',
  'pose',
  'expression',
  'proxy',
  'rig',
  'model',
];

export interface AssetEntry {
  /** "community-<nid>" or "local-<path of its main file>" */
  id: string;
  title: string;
  kind: AssetKind;
  category: string;
  author: string;
  /** "CC0", "CC-BY", "AGPL" … – empty when the files do not say */
  license: string;
  description: string;
  /** a picture of it (URL) – the community's render, else its thumbnail */
  picture?: string;
  /** its files by name: URLs for the community, paths in the library for local ones */
  files: Record<string, string>;
}

const https = (url: string) => url.replace(/^http:\/\//, 'https://');
const fileName = (url: string) => decodeURIComponent(url.split(/[/\\]/).pop() ?? url);
const kindOfType = (type: string, category: string): AssetKind | null => {
  const lower = category.toLowerCase();
  // the parts of the body by their category – "Hair", "Eyebrows", "Teeth" …
  const part = (['hair', 'eyebrows', 'eyelashes', 'teeth', 'tongue', 'eyes'] as const).find((name) => lower.includes(name.slice(0, -1)));
  if (type === 'clothes') {
    return part ?? 'clothes';
  }
  if (type === 'proxy' || type === 'rig' || type === 'pose' || type === 'expression' || type === 'target' || type === 'model') {
    return type;
  }
  if (type === 'skin') {
    return 'skin';
  }
  // a material of hair or eyes belongs with them
  return type === 'material' ? (part ?? 'material') : null;
};

/** the community index (assets.json – an object of assets by node id) as entries; Blender node setups left out */
export const entriesOf = (index: unknown): AssetEntry[] => {
  const entries: AssetEntry[] = [];
  for (const raw of Object.values((index ?? {}) as Record<string, Record<string, unknown>>)) {
    const type = String(raw?.type ?? '');
    const category = String(raw?.category ?? '');
    const kind = kindOfType(type, category);
    const links = (raw?.files ?? {}) as Record<string, unknown>;
    if (!kind || typeof links !== 'object') {
      continue;
    }
    const files: Record<string, string> = {};
    for (const link of Object.values(links)) {
      if (typeof link === 'string' && /^https?:\/\//.test(link)) {
        files[fileName(link)] = https(link);
      }
    }
    const picture = [links.render, links.thumb].find((link): link is string => typeof link === 'string' && /^https?:\/\//.test(link));
    entries.push({
      id: `community-${raw.nid}`,
      title: String(raw.title ?? '').trim() || fileName(Object.values(files)[0] ?? ''),
      kind,
      category,
      author: String(raw.username ?? ''),
      license: String(raw.license ?? ''),
      description: String(raw.description ?? ''),
      ...(picture ? { picture: https(picture) } : {}),
      files,
    });
  }
  return entries;
};

/** entries whose title, category, author or description hold every word of the query, of the kind if one is given */
export const searchEntries = (entries: AssetEntry[], query: string, kind?: AssetKind | '', limit = 60) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found: AssetEntry[] = [];
  for (const entry of entries) {
    if (kind && entry.kind !== kind) {
      continue;
    }
    const text = `${entry.title} ${entry.category} ${entry.author} ${entry.description}`.toLowerCase();
    if (words.every((word) => text.includes(word))) {
      found.push(entry);
      if (found.length >= limit) {
        break;
      }
    }
  }
  return found;
};

// ---------------------------------------------------------------- local files
/** the file types that make an asset of their own, and what kind; the rest (pictures, meshes) belong to one */
const MAIN: Record<string, AssetKind> = {
  '.mhclo': 'clothes',
  '.mhmat': 'material',
  '.target': 'target',
  '.proxy': 'proxy',
  '.mhskel': 'rig',
  '.bvh': 'pose',
  '.mhpose': 'expression',
  '.mhm': 'model',
};
const extensionOf = (path: string) => path.match(/\.[^./\\]+$/)?.[0].toLowerCase() ?? '';
/** what the folder a file lies in says about it – MakeHuman's data folders (hair, skins, eyebrows …) */
const kindFromFolders = (path: string, kind: AssetKind): AssetKind => {
  const folders = path.toLowerCase().split('/').slice(0, -1);
  for (const part of ['hair', 'eyebrows', 'eyelashes', 'teeth', 'tongue', 'eyes'] as const) {
    if (folders.includes(part)) {
      return part;
    }
  }
  if (kind === 'material' && folders.includes('skins')) {
    return 'skin';
  }
  if (kind === 'pose' && folders.includes('expressions')) {
    return 'expression';
  }
  return kind;
};

export interface LocalFile {
  /** its path in the zip or folder, with "/" */
  path: string;
  /** its text, for the files that make an asset (the others are not read) */
  text?: string;
}

/** a word after a key at the start of a line: "license CC-BY" → "CC-BY" */
const field = (text: string, key: string) => text.match(new RegExp(`^\\s*#?\\s*${key}\\s+(.+?)\\s*$`, 'im'))?.[1] ?? '';

/**
 * Local files as assets: one per main file (.mhclo, .mhmat, .target …), with the files it names (mesh, material,
 * pictures) and those of its folder with its own name (thumbnail, render). Licence, author and name come from the main
 * file's own lines, where it has them.
 */
export const assetsFromFiles = (files: LocalFile[]): AssetEntry[] => {
  const byFolder = new Map<string, LocalFile[]>();
  for (const file of files) {
    const folder = file.path.split('/').slice(0, -1).join('/');
    byFolder.set(folder, [...(byFolder.get(folder) ?? []), file]);
  }
  const entries: AssetEntry[] = [];
  for (const file of files) {
    const main = MAIN[extensionOf(file.path)];
    if (!main) {
      continue;
    }
    const folder = file.path.split('/').slice(0, -1).join('/');
    const name = fileName(file.path);
    const stem = name.replace(/\.[^.]+$/, '');
    const text = file.text ?? '';
    const neighbours = byFolder.get(folder) ?? [];
    const named = new Set(text.split(/\s+/).map((word) => fileName(word).toLowerCase()));
    const members = neighbours.filter((other) => {
      const otherName = fileName(other.path).toLowerCase();
      const ending = extensionOf(other.path);
      const sameName = otherName.replace(/\.[^.]+$/, '') === stem.toLowerCase();
      // named in it (its mesh, its material, a texture), or its pictures by its own name – and a mesh by its own name
      // for what carries one (clothes, proxies), never another asset's main file
      return (
        other === file ||
        (named.has(otherName) && (!MAIN[ending] || ending === '.mhmat')) ||
        (sameName && (/\.(thumb|png|jpe?g)$/.test(ending) || (ending === '.obj' && (main === 'clothes' || main === 'proxy'))))
      );
    });
    const picture = members.find(
      (member) => /\.(thumb|png|jpe?g)$/i.test(member.path) && fileName(member.path).toLowerCase().startsWith(stem.toLowerCase()),
    );
    entries.push({
      id: `local-${file.path}`,
      title: field(text, 'name') || stem,
      kind: kindFromFolders(file.path, main),
      category: folder.split('/').pop() ?? '',
      author: field(text, 'author'),
      license: field(text, 'license')
        .replace(/^cc[\s-]?by.*$/i, 'CC-BY')
        .replace(/^cc[\s-]?0.*$/i, 'CC0'),
      description: field(text, 'description'),
      ...(picture ? { picture: picture.path } : {}),
      files: Object.fromEntries(members.map((member) => [fileName(member.path), member.path])),
    });
  }
  return entries;
};

/** the files worth keeping of a zip or folder: MakeHuman's types and their pictures and meshes */
export const isAssetFile = (path: string) => /\.(mhclo|mhmat|target|proxy|mhskel|mhw|bvh|mhpose|mhm|obj|thumb|png|jpe?g|tif)$/i.test(path);
/** the main files, whose text assetsFromFiles reads */
export const isMainFile = (path: string) => !!MAIN[extensionOf(path)];
