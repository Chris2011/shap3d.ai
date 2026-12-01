/**
 * What the portal shows: the plugin catalog (plugins/index.json next to the page, written by the plugin release
 * workflow – or another one with ?catalog=<url>) and the app's address for the install links (config.json next to the
 * page, from the repository variable APP_URL – without one the buttons copy the plugin's address instead).
 */

/** a link address from a catalog: only web addresses – `javascript:` would run in the portal when clicked */
const webUrl = (value: unknown) => {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
};

export interface PortalPlugin {
  id: string;
  name: string;
  version: string;
  description: string;
  license?: string;
  author?: string;
  homepage?: string;
  minAppVersion?: string | null;
  source: 'official' | 'community';
  /** not released yet – built from the repository's main branch, a preview of its next version */
  preview: boolean;
  /** the plugin folder to install from, absolute */
  installUrl: string;
  /** the release's zip (official plugins) */
  zip?: string;
  /** a picture of it (absolute) – without one the card shows its icon or initials */
  thumbnail?: string;
  /** its icon, an SVG (absolute) – shown as a mask in the portal's colour */
  icon?: string;
  /** its README (absolute), shown on its page */
  readme?: string;
  /** where relative links and pictures in the README point (absolute) */
  readmeBase?: string;
}

export const catalogUrl = () => new URL(new URLSearchParams(location.search).get('catalog') ?? 'plugins/index.json', location.href).href;

export const loadCatalog = async (): Promise<{ plugins: PortalPlugin[]; updated?: string }> => {
  const url = catalogUrl();
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const data = (await response.json()) as { updated?: string; plugins?: Record<string, unknown>[] };
  return {
    updated: data.updated,
    plugins: (data.plugins ?? []).map((plugin) => ({
      id: String(plugin.id),
      name: String(plugin.name ?? plugin.id),
      version: String(plugin.version ?? ''),
      description: String(plugin.description ?? ''),
      license: plugin.license ? String(plugin.license) : undefined,
      author: plugin.author ? String(plugin.author) : undefined,
      homepage: webUrl(plugin.homepage),
      minAppVersion: plugin.minAppVersion ? String(plugin.minAppVersion) : null,
      source: plugin.source === 'community' ? 'community' : 'official',
      preview: plugin.preview === true,
      // folders in the catalog are relative to it; the newest version stays at latest/, so the app can update from there
      installUrl: new URL(String(plugin.latest ?? plugin.url), url).href,
      zip: webUrl(plugin.zip),
      thumbnail: plugin.thumbnail ? new URL(String(plugin.thumbnail), url).href : undefined,
      icon: plugin.icon ? new URL(String(plugin.icon), url).href : undefined,
      readme: plugin.readme ? new URL(String(plugin.readme), url).href : undefined,
      readmeBase: plugin.readmeBase ? new URL(String(plugin.readmeBase), url).href : undefined,
    })),
  };
};

/** the app's address – empty when the portal does not know it */
export const loadAppUrl = async (): Promise<string> => {
  try {
    const response = await fetch(new URL('config.json', location.href), { cache: 'no-cache' });
    return response.ok ? String(((await response.json()) as { appUrl?: string }).appUrl ?? '') : '';
  } catch {
    return '';
  }
};

/** the link that opens the app and installs a plugin there (it asks first) */
export const installLink = (appUrl: string, plugin: PortalPlugin) =>
  `${appUrl}${appUrl.includes('?') ? '&' : '?'}install=${encodeURIComponent(plugin.installUrl)}`;

/**
 * A plugin's README as safe HTML: Markdown rendered, relative links and pictures pointed into its folder
 * (`readmeBase`), and everything a README should not bring (scripts, event handlers …) taken out – community READMEs
 * come from elsewhere.
 */
export const readmeHtml = async (plugin: PortalPlugin): Promise<string> => {
  if (!plugin.readme) {
    return '';
  }
  const response = await fetch(plugin.readme, { cache: 'no-cache' });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const [{ marked }, { default: DOMPurify }] = await Promise.all([import('marked'), import('dompurify')]);
  const base = plugin.readmeBase ?? plugin.readme;
  const absolute = (href: string) => (/^([a-z]+:|#|\/\/)/i.test(href) ? href : new URL(href, base).href);
  const html = await marked.parse(await response.text(), {
    walkTokens: (token) => {
      if (token.type === 'link' || token.type === 'image') {
        token.href = absolute(token.href);
      }
    },
  });
  const clean = DOMPurify.sanitize(html);
  // links open outside the portal
  const template = document.createElement('template');
  template.innerHTML = clean;
  for (const link of template.content.querySelectorAll('a[href]')) {
    if (!link.getAttribute('href')!.startsWith('#')) {
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener');
    }
  }
  return template.innerHTML;
};
